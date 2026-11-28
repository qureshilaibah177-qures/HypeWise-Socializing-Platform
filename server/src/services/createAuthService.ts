import type { AuthConfig } from '../config/authConfig.js';
import type { Database } from '../db/prisma.js';
import { PrismaRefreshTokenRepository } from '../repositories/prismaRefreshTokenRepository.js';
import { PrismaUserRepository } from '../repositories/prismaUserRepository.js';
import { AuthService, type SecurityLogger } from './authService.js';
import { InMemoryLoginThrottle } from './loginThrottle.js';
import { BcryptPasswordHasher } from './passwordService.js';
import { TokenService } from './tokenService.js';

/** Production wiring: Prisma repositories, bcrypt, JWT and the in-memory login throttle. */
export function createAuthService(options: { database: Database; config: AuthConfig; logger?: SecurityLogger }): AuthService {
  const { database, config, logger } = options;

  return new AuthService({
    users: new PrismaUserRepository(database),
    refreshTokens: new PrismaRefreshTokenRepository(database),
    hasher: new BcryptPasswordHasher(config.bcryptRounds),
    tokens: new TokenService(config),
    throttle: new InMemoryLoginThrottle({
      maxFailures: config.limits.maxLoginFailuresPerAccount,
      windowMs: config.limits.loginFailureWindowMs,
    }),
    settings: config,
    ...(logger ? { logger } : {}),
  });
}
