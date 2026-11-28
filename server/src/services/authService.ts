import { randomUUID } from 'node:crypto';
import type { AuthConfig } from '../config/authConfig.js';
import { UniqueViolationError, type RefreshTokenRepository, type UserRecord, type UserRepository } from '../repositories/types.js';
import type { AuthContext, PublicUser } from '../types/auth.js';
import { AppError } from '../utils/errors.js';
import { usernameBase, usernameCandidate } from '../utils/username.js';
import type { LoginThrottle } from './loginThrottle.js';
import type { PasswordHasher } from './passwordService.js';
import { toPublicUser } from './publicUser.js';
import { TokenService } from './tokenService.js';

export const EMAIL_TAKEN_MESSAGE = 'An account with this email already exists.';
export const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password.';

const MAX_USERNAME_ATTEMPTS = 8;

export interface RegisterInput {
  firstName: string;
  lastName: string;
  /** Already trimmed and lower-cased by the request validator. */
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
  /** "Keep me signed in": a persistent cookie and the long refresh lifetime. */
  remember: boolean;
}

/** What the HTTP layer needs to answer a sign-in: the body parts, plus the refresh token for the cookie only. */
export interface AuthSessionResult {
  user: PublicUser;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  persistent: boolean;
}

export interface SecurityLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

export interface AuthServiceDeps {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  hasher: PasswordHasher;
  tokens: TokenService;
  throttle: LoginThrottle;
  settings: Pick<AuthConfig, 'refreshTtlSeconds' | 'sessionTtlSeconds' | 'refreshReuseGraceSeconds'>;
  logger?: SecurityLogger;
  now?: () => Date;
  /** Random integer in [0, max). Injectable so username collisions are testable. */
  randomInt?: (maxExclusive: number) => number;
}

export class AuthService {
  private readonly now: () => Date;

  constructor(private readonly deps: AuthServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async register(input: RegisterInput): Promise<AuthSessionResult> {
    const { users, hasher } = this.deps;

    if (await users.findByEmail(input.email)) throw this.emailTaken();

    const passwordHash = await hasher.hash(input.password);
    const user = await this.createUserWithUniqueUsername(input, passwordHash);
    // Registration has no "keep me signed in" choice, so it starts a browser-session sign-in.
    return this.startSession(user, false);
  }

  async login(input: LoginInput): Promise<AuthSessionResult> {
    const { users, hasher, throttle } = this.deps;
    const key = input.email;

    throttle.assertAllowed(key);

    const user = await users.findByEmail(input.email);
    if (!user) {
      await hasher.verifyDummy(input.password);
      throttle.recordFailure(key);
      throw this.invalidCredentials();
    }

    const passwordMatches = await hasher.verify(input.password, user.passwordHash);
    // A disabled account gets the same answer as a wrong password: nothing about its state is revealed.
    if (!passwordMatches || !user.isActive) {
      throttle.recordFailure(key);
      throw this.invalidCredentials();
    }

    throttle.reset(key);
    return this.startSession(user, input.remember);
  }

  /**
   * Exchanges a valid refresh token for a new access token and a rotated refresh token.
   * 401: the token is invalid, expired or was reused (reuse revokes the whole session).
   * 409: a concurrent request has just rotated this same token; the caller should retry once.
   */
  async refresh(rawToken: string | undefined): Promise<AuthSessionResult> {
    const { users, refreshTokens, tokens, settings } = this.deps;
    if (!rawToken) throw AppError.unauthenticated();

    const claims = tokens.verifyRefreshToken(rawToken);
    const record = await refreshTokens.findByHash(TokenService.hashToken(rawToken));
    if (!record || record.userId !== claims.userId || record.familyId !== claims.familyId) {
      throw AppError.unauthenticated();
    }

    const now = this.now();
    if (record.revokedAt) return this.rejectRevokedToken(record.familyId, record.userId, record.revokedAt, record.replacedById, now);
    if (record.expiresAt.getTime() <= now.getTime()) throw AppError.unauthenticated('Your session has expired. Please sign in again.');

    const user = await users.findById(record.userId);
    if (!user || !user.isActive) {
      await refreshTokens.revokeFamily(record.familyId, now);
      throw AppError.unauthenticated();
    }

    const ttlSeconds = record.persistent ? settings.refreshTtlSeconds : settings.sessionTtlSeconds;
    const issued = tokens.signRefreshToken({ userId: user.id, familyId: record.familyId, ttlSeconds });
    const refreshExpiresAt = new Date(now.getTime() + ttlSeconds * 1000);

    const next = await refreshTokens.rotate(
      record.id,
      { userId: user.id, familyId: record.familyId, tokenHash: issued.tokenHash, persistent: record.persistent, expiresAt: refreshExpiresAt },
      now,
    );
    // Another request retired this token between our read and our write: a benign race, not theft.
    if (!next) throw this.refreshRace();

    const access = tokens.signAccessToken(user.id);
    return {
      user: toPublicUser(user),
      accessToken: access.token,
      expiresIn: access.expiresInSeconds,
      refreshToken: issued.token,
      refreshExpiresAt,
      persistent: record.persistent,
    };
  }

  /** Ends the session the refresh token belongs to. Always succeeds: a missing or invalid token has nothing to revoke. */
  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    const { refreshTokens, tokens } = this.deps;

    try {
      tokens.verifyRefreshToken(rawToken);
    } catch {
      return;
    }
    const record = await refreshTokens.findByHash(TokenService.hashToken(rawToken));
    if (record) await refreshTokens.revokeFamily(record.familyId, this.now());
  }

  /** Verifies an access token and confirms the account still exists and is active. */
  async authenticate(accessToken: string): Promise<AuthContext> {
    const { userId } = this.deps.tokens.verifyAccessToken(accessToken);
    const user = await this.deps.users.findById(userId);
    if (!user || !user.isActive) throw AppError.unauthenticated();
    return { userId: user.id };
  }

  async getCurrentUser(userId: string): Promise<PublicUser> {
    const user = await this.deps.users.findById(userId);
    if (!user || !user.isActive) throw AppError.unauthenticated();
    return toPublicUser(user);
  }

  private async createUserWithUniqueUsername(input: RegisterInput, passwordHash: string): Promise<UserRecord> {
    const { users, randomInt } = this.deps;
    const base = usernameBase(input.firstName, input.lastName);

    for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS; attempt += 1) {
      const username = usernameCandidate(base, attempt, randomInt);
      if (await users.findByUsername(username)) continue;

      try {
        return await users.create({
          email: input.email,
          username,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
        });
      } catch (error) {
        if (!(error instanceof UniqueViolationError)) throw error;
        // The database is the final arbiter: if the email was taken in the meantime that is a 409,
        // otherwise someone just took this username and the next candidate is tried.
        if (await users.findByEmail(input.email)) throw this.emailTaken();
      }
    }
    throw new Error('Could not allocate a unique username.');
  }

  private async startSession(user: UserRecord, persistent: boolean): Promise<AuthSessionResult> {
    const { refreshTokens, tokens, settings } = this.deps;

    const familyId = randomUUID();
    const ttlSeconds = persistent ? settings.refreshTtlSeconds : settings.sessionTtlSeconds;
    const refreshExpiresAt = new Date(this.now().getTime() + ttlSeconds * 1000);
    const issued = tokens.signRefreshToken({ userId: user.id, familyId, ttlSeconds });

    await refreshTokens.create({ userId: user.id, familyId, tokenHash: issued.tokenHash, persistent, expiresAt: refreshExpiresAt });

    const access = tokens.signAccessToken(user.id);
    return {
      user: toPublicUser(user),
      accessToken: access.token,
      expiresIn: access.expiresInSeconds,
      refreshToken: issued.token,
      refreshExpiresAt,
      persistent,
    };
  }

  /**
   * A refresh token that was already retired is being presented again. Within the grace window after a
   * rotation this is two requests racing (409, session intact). Anything else means the token was copied:
   * the whole session family is revoked, which signs out the thief and the real user alike.
   */
  private async rejectRevokedToken(
    familyId: string,
    userId: string,
    revokedAt: Date,
    replacedById: string | null,
    now: Date,
  ): Promise<never> {
    const graceMs = this.deps.settings.refreshReuseGraceSeconds * 1000;
    const rotatedJustNow = replacedById !== null && now.getTime() - revokedAt.getTime() <= graceMs;
    if (rotatedJustNow) throw this.refreshRace();

    await this.deps.refreshTokens.revokeFamily(familyId, now);
    this.deps.logger?.warn({ userId, familyId }, 'Refresh token reuse detected; session revoked');
    throw AppError.unauthenticated();
  }

  private emailTaken(): AppError {
    return AppError.conflict(EMAIL_TAKEN_MESSAGE, [{ field: 'email', message: EMAIL_TAKEN_MESSAGE }]);
  }

  private invalidCredentials(): AppError {
    return AppError.unauthenticated(INVALID_CREDENTIALS_MESSAGE);
  }

  private refreshRace(): AppError {
    return AppError.conflict('Another request is already refreshing this session. Please retry.');
  }
}
