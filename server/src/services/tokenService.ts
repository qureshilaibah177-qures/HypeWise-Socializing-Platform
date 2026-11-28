import { createHash, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER, type AuthConfig } from '../config/authConfig.js';
import { AppError } from '../utils/errors.js';

const ALGORITHM = 'HS256' as const;

export interface IssuedAccessToken {
  token: string;
  expiresInSeconds: number;
}

export interface IssuedRefreshToken {
  token: string;
  /** SHA-256 of the token: the only form that is ever stored. */
  tokenHash: string;
}

export interface RefreshClaims {
  userId: string;
  familyId: string;
}

type TokenSettings = Pick<AuthConfig, 'accessSecret' | 'refreshSecret' | 'accessTtlSeconds'>;

/**
 * Signs and verifies the two JWT kinds. Access and refresh tokens use different secrets and carry a
 * `typ` claim, so one can never be accepted in place of the other. Algorithms are pinned to HS256.
 */
export class TokenService {
  constructor(
    private readonly settings: TokenSettings,
    private readonly now: () => Date = () => new Date(),
  ) {}

  static hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  signAccessToken(userId: string): IssuedAccessToken {
    const token = jwt.sign({ typ: 'access', iat: this.nowSeconds() }, this.settings.accessSecret, {
      algorithm: ALGORITHM,
      expiresIn: this.settings.accessTtlSeconds,
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      subject: userId,
    });
    return { token, expiresInSeconds: this.settings.accessTtlSeconds };
  }

  verifyAccessToken(token: string): { userId: string } {
    const payload = this.verify(token, this.settings.accessSecret, 'access');
    return { userId: payload.sub };
  }

  signRefreshToken(input: { userId: string; familyId: string; ttlSeconds: number }): IssuedRefreshToken {
    const token = jwt.sign({ typ: 'refresh', fam: input.familyId, iat: this.nowSeconds() }, this.settings.refreshSecret, {
      algorithm: ALGORITHM,
      expiresIn: input.ttlSeconds,
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      subject: input.userId,
      // Makes every token unique, so two refreshes in the same second never produce the same hash.
      jwtid: randomUUID(),
    });
    return { token, tokenHash: TokenService.hashToken(token) };
  }

  verifyRefreshToken(token: string): RefreshClaims {
    const payload = this.verify(token, this.settings.refreshSecret, 'refresh');
    if (typeof payload.fam !== 'string') throw AppError.unauthenticated();
    return { userId: payload.sub, familyId: payload.fam };
  }

  private nowSeconds(): number {
    return Math.floor(this.now().getTime() / 1000);
  }

  private verify(token: string, secret: string, expectedType: 'access' | 'refresh'): { sub: string; fam?: unknown } {
    let decoded: string | jwt.JwtPayload;
    try {
      decoded = jwt.verify(token, secret, {
        algorithms: [ALGORITHM],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
        clockTimestamp: this.nowSeconds(),
      });
    } catch (error) {
      // Expired, malformed, wrong signature or wrong claims: all look the same to the caller.
      if (error instanceof Error && error.name === 'TokenExpiredError') {
        throw AppError.unauthenticated('Your session has expired. Please sign in again.');
      }
      throw AppError.unauthenticated();
    }

    if (typeof decoded === 'string' || decoded['typ'] !== expectedType || typeof decoded.sub !== 'string') {
      throw AppError.unauthenticated();
    }
    return { sub: decoded.sub, fam: decoded['fam'] };
  }
}
