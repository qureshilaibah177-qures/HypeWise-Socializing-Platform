import { randomBytes } from 'node:crypto';
import { loadAuthConfig, type AuthConfig } from '../../src/config/authConfig.js';

/** Secrets are generated per run, so no secret-looking value is ever committed. */
export function testAuthConfig(overrides: NodeJS.ProcessEnv = {}): AuthConfig {
  return loadAuthConfig({
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
    JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
    BCRYPT_SALT_ROUNDS: '4',
    ...overrides,
  });
}
