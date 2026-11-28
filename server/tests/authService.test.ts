import { describe, expect, it } from 'vitest';
import { AuthService, EMAIL_TAKEN_MESSAGE, INVALID_CREDENTIALS_MESSAGE } from '../src/services/authService.js';
import { InMemoryLoginThrottle } from '../src/services/loginThrottle.js';
import { TokenService } from '../src/services/tokenService.js';
import { AppError } from '../src/utils/errors.js';
import { FakePasswordHasher, InMemoryRefreshTokenRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { testAuthConfig } from './helpers/testConfig.js';

function setup(options: { maxFailures?: number; randomInt?: (max: number) => number } = {}) {
  const config = testAuthConfig();
  const clock = { now: new Date('2026-01-01T00:00:00Z') };
  const users = new InMemoryUserRepository();
  const refreshTokens = new InMemoryRefreshTokenRepository();
  const warnings: unknown[] = [];
  const service = new AuthService({
    users,
    refreshTokens,
    hasher: new FakePasswordHasher(),
    tokens: new TokenService(config, () => clock.now),
    throttle: new InMemoryLoginThrottle({ maxFailures: options.maxFailures ?? 5, windowMs: 60_000 }, () => clock.now.getTime()),
    settings: config,
    logger: { warn: (fields) => warnings.push(fields) },
    now: () => clock.now,
    ...(options.randomInt ? { randomInt: options.randomInt } : {}),
  });
  const advance = (seconds: number) => {
    clock.now = new Date(clock.now.getTime() + seconds * 1000);
  };
  return { service, users, refreshTokens, config, warnings, advance };
}

const ada = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', password: 'Passw0rd!' };

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error('Expected the promise to reject.');
}

describe('register', () => {
  it('creates the user with a generated username and a session', async () => {
    const { service, users } = setup();
    const result = await service.register(ada);
    expect(result.user).toMatchObject({ email: 'ada@example.com', username: 'ada-lovelace', firstName: 'Ada' });
    expect(result.persistent).toBe(false);
    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect([...users.users.values()][0]?.passwordHash).not.toBe(ada.password);
  });

  it('never exposes a password hash in the result', async () => {
    const { service } = setup();
    const serialized = JSON.stringify(await service.register(ada));
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('fake-hash');
  });

  it('answers a duplicate email with a 409 naming the email field', async () => {
    const { service } = setup();
    await service.register(ada);
    const error = await rejection(service.register(ada));
    expect(error.status).toBe(409);
    expect(error.message).toBe(EMAIL_TAKEN_MESSAGE);
    expect(error.details).toEqual([{ field: 'email', message: EMAIL_TAKEN_MESSAGE }]);
  });

  it('allocates a different username when the name collides', async () => {
    const { service } = setup({ randomInt: () => 42 });
    await service.register(ada);
    const second = await service.register({ ...ada, email: 'ada2@example.com' });
    expect(second.user.username).toBe('ada-lovelace-0042');
  });

  it('stores only the hash of the refresh token', async () => {
    const { service, refreshTokens } = setup();
    const result = await service.register(ada);
    const stored = [...refreshTokens.tokens.values()][0]!;
    expect(stored.tokenHash).toBe(TokenService.hashToken(result.refreshToken));
    expect(stored.tokenHash).not.toBe(result.refreshToken);
  });
});

describe('login', () => {
  it('signs in with correct credentials and honours "remember"', async () => {
    const { service, config } = setup();
    await service.register(ada);
    const session = await service.login({ email: ada.email, password: ada.password, remember: false });
    const persistent = await service.login({ email: ada.email, password: ada.password, remember: true });
    expect(session.persistent).toBe(false);
    expect(persistent.persistent).toBe(true);
    const sessionTtl = session.refreshExpiresAt.getTime() - new Date('2026-01-01T00:00:00Z').getTime();
    expect(sessionTtl).toBe(config.sessionTtlSeconds * 1000);
    expect(persistent.refreshExpiresAt.getTime() - new Date('2026-01-01T00:00:00Z').getTime()).toBe(config.refreshTtlSeconds * 1000);
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    const { service } = setup();
    await service.register(ada);
    const wrong = await rejection(service.login({ email: ada.email, password: 'nope-nope1', remember: false }));
    const unknown = await rejection(service.login({ email: 'ghost@example.com', password: 'nope-nope1', remember: false }));
    expect(wrong.status).toBe(401);
    expect(wrong.message).toBe(INVALID_CREDENTIALS_MESSAGE);
    expect(unknown.status).toBe(401);
    expect(unknown.message).toBe(wrong.message);
  });

  it('refuses a deactivated account with the same generic error', async () => {
    const { service, users } = setup();
    await service.register(ada);
    [...users.users.values()][0]!.isActive = false;
    const error = await rejection(service.login({ email: ada.email, password: ada.password, remember: false }));
    expect(error.message).toBe(INVALID_CREDENTIALS_MESSAGE);
  });

  it('locks the account after repeated failures, even for the right password, with Retry-After', async () => {
    const { service } = setup({ maxFailures: 3 });
    await service.register(ada);
    for (let i = 0; i < 3; i += 1) await rejection(service.login({ email: ada.email, password: 'wrong-pass1', remember: false }));
    const locked = await rejection(service.login({ email: ada.email, password: ada.password, remember: false }));
    expect(locked.status).toBe(429);
    expect(locked.headers?.['Retry-After']).toBeDefined();
  });

  it('a successful login resets the failure count', async () => {
    const { service } = setup({ maxFailures: 3 });
    await service.register(ada);
    for (let i = 0; i < 2; i += 1) await rejection(service.login({ email: ada.email, password: 'wrong-pass1', remember: false }));
    await service.login({ email: ada.email, password: ada.password, remember: false });
    for (let i = 0; i < 2; i += 1) await rejection(service.login({ email: ada.email, password: 'wrong-pass1', remember: false }));
    await expect(service.login({ email: ada.email, password: ada.password, remember: false })).resolves.toBeTruthy();
  });
});

describe('refresh rotation', () => {
  it('issues a new token pair and retires the old token', async () => {
    const { service, refreshTokens } = setup();
    const first = await service.register(ada);
    const second = await service.refresh(first.refreshToken);
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(second.user.email).toBe(ada.email);
    const old = await refreshTokens.findByHash(TokenService.hashToken(first.refreshToken));
    expect(old?.revokedAt).not.toBeNull();
    expect(old?.replacedById).not.toBeNull();
  });

  it('keeps a persistent session persistent', async () => {
    const { service } = setup();
    await service.register(ada);
    const login = await service.login({ email: ada.email, password: ada.password, remember: true });
    expect((await service.refresh(login.refreshToken)).persistent).toBe(true);
  });

  it('rejects a missing or malformed token with 401', async () => {
    const { service } = setup();
    expect((await rejection(service.refresh(undefined))).status).toBe(401);
    expect((await rejection(service.refresh('not-a-jwt'))).status).toBe(401);
  });

  it('treats a replay inside the grace window as a harmless race (409) and keeps the session', async () => {
    const { service } = setup();
    const first = await service.register(ada);
    const second = await service.refresh(first.refreshToken);
    const replay = await rejection(service.refresh(first.refreshToken));
    expect(replay.status).toBe(409);
    await expect(service.refresh(second.refreshToken)).resolves.toBeTruthy();
  });

  it('treats a replay after the grace window as theft: 401 and the whole session is revoked', async () => {
    const { service, warnings, advance, config } = setup();
    const first = await service.register(ada);
    const second = await service.refresh(first.refreshToken);
    advance(config.refreshReuseGraceSeconds + 1);
    const replay = await rejection(service.refresh(first.refreshToken));
    expect(replay.status).toBe(401);
    expect(warnings).toHaveLength(1);
    // The legitimate newest token is dead too: the thief and the user are both signed out.
    expect((await rejection(service.refresh(second.refreshToken))).status).toBe(401);
  });

  it('rejects an expired refresh token', async () => {
    const { service, advance, config } = setup();
    const first = await service.register(ada);
    advance(config.sessionTtlSeconds + 5);
    const error = await rejection(service.refresh(first.refreshToken));
    expect(error.status).toBe(401);
  });

  it('refuses to refresh for a deactivated account and revokes its session', async () => {
    const { service, users, refreshTokens } = setup();
    const first = await service.register(ada);
    [...users.users.values()][0]!.isActive = false;
    expect((await rejection(service.refresh(first.refreshToken))).status).toBe(401);
    expect([...refreshTokens.tokens.values()].every((token) => token.revokedAt !== null)).toBe(true);
  });

  it('does not accept an access token as a refresh token', async () => {
    const { service } = setup();
    const first = await service.register(ada);
    expect((await rejection(service.refresh(first.accessToken))).status).toBe(401);
  });
});

describe('logout', () => {
  it('revokes the session so its refresh token can no longer be used', async () => {
    const { service } = setup();
    const first = await service.register(ada);
    await service.logout(first.refreshToken);
    expect((await rejection(service.refresh(first.refreshToken))).status).toBe(401);
  });

  it('succeeds without a token or with garbage', async () => {
    const { service } = setup();
    await expect(service.logout(undefined)).resolves.toBeUndefined();
    await expect(service.logout('garbage')).resolves.toBeUndefined();
  });
});

describe('authenticate / getCurrentUser', () => {
  it('accepts a valid access token and returns the public user', async () => {
    const { service } = setup();
    const session = await service.register(ada);
    const context = await service.authenticate(session.accessToken);
    expect(context.userId).toBe(session.user.id);
    expect(await service.getCurrentUser(context.userId)).toEqual(session.user);
  });

  it('rejects a refresh token, garbage and a deactivated account', async () => {
    const { service, users } = setup();
    const session = await service.register(ada);
    expect((await rejection(service.authenticate(session.refreshToken))).status).toBe(401);
    expect((await rejection(service.authenticate('garbage'))).status).toBe(401);
    [...users.users.values()][0]!.isActive = false;
    expect((await rejection(service.authenticate(session.accessToken))).status).toBe(401);
  });

  it('rejects an expired access token', async () => {
    const { service, advance, config } = setup();
    const session = await service.register(ada);
    advance(config.accessTtlSeconds + 5);
    expect((await rejection(service.authenticate(session.accessToken))).status).toBe(401);
  });
});
