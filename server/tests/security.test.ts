import { Writable } from 'node:stream';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { BcryptPasswordHasher, MAX_PASSWORD_BYTES, utf8ByteLength } from '../src/services/passwordService.js';
import { TokenService } from '../src/services/tokenService.js';
import { createLogger } from '../src/utils/logger.js';
import { testAuthConfig } from './helpers/testConfig.js';

describe('BcryptPasswordHasher (real bcrypt, low cost)', () => {
  const hasher = new BcryptPasswordHasher(4);

  it('hashes, verifies and never stores the plain text', async () => {
    const hash = await hasher.hash('Passw0rd!');
    expect(hash).not.toContain('Passw0rd!');
    expect(hash.startsWith('$2')).toBe(true);
    expect(await hasher.verify('Passw0rd!', hash)).toBe(true);
    expect(await hasher.verify('passw0rd!', hash)).toBe(false);
  });

  it('refuses to hash a password over 72 bytes and never matches one', async () => {
    const long = 'a'.repeat(MAX_PASSWORD_BYTES + 1);
    expect(utf8ByteLength(long)).toBe(73);
    await expect(hasher.hash(long)).rejects.toThrow();
    const hash = await hasher.hash('a'.repeat(MAX_PASSWORD_BYTES));
    // Plain bcrypt would accept this through silent truncation; we must not.
    expect(await hasher.verify(long, hash)).toBe(false);
  });

  it('counts bytes, not characters', () => {
    expect(utf8ByteLength('é'.repeat(40))).toBe(80);
  });

  it('verifyDummy resolves without error', async () => {
    await expect(hasher.verifyDummy('whatever')).resolves.toBeUndefined();
  });
});

describe('TokenService', () => {
  const config = testAuthConfig();
  const clock = { now: new Date('2026-01-01T00:00:00Z') };
  const tokens = new TokenService(config, () => clock.now);

  it('round-trips an access token', () => {
    const { token } = tokens.signAccessToken('user-1');
    expect(tokens.verifyAccessToken(token)).toEqual({ userId: 'user-1' });
  });

  it('round-trips a refresh token with its family', () => {
    const { token, tokenHash } = tokens.signRefreshToken({ userId: 'user-1', familyId: 'fam-1', ttlSeconds: 60 });
    expect(tokens.verifyRefreshToken(token)).toEqual({ userId: 'user-1', familyId: 'fam-1' });
    expect(tokenHash).toBe(TokenService.hashToken(token));
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('produces a different refresh token on every call', () => {
    const a = tokens.signRefreshToken({ userId: 'u', familyId: 'f', ttlSeconds: 60 }).token;
    const b = tokens.signRefreshToken({ userId: 'u', familyId: 'f', ttlSeconds: 60 }).token;
    expect(a).not.toBe(b);
  });

  it('does not accept one token kind as the other', () => {
    const access = tokens.signAccessToken('u').token;
    const refresh = tokens.signRefreshToken({ userId: 'u', familyId: 'f', ttlSeconds: 60 }).token;
    expect(() => tokens.verifyRefreshToken(access)).toThrow();
    expect(() => tokens.verifyAccessToken(refresh)).toThrow();
  });

  it('rejects tokens signed with the wrong secret, alg none, and expired tokens', () => {
    const forged = jwt.sign({ typ: 'access' }, 'x'.repeat(40), { algorithm: 'HS256', subject: 'u', issuer: 'hypewise-api', audience: 'hypewise-client' });
    expect(() => tokens.verifyAccessToken(forged)).toThrow();

    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: 'u', typ: 'access' })).toString('base64url');
    expect(() => tokens.verifyAccessToken(`${header}.${payload}.`)).toThrow();

    const { token } = tokens.signAccessToken('u');
    clock.now = new Date(clock.now.getTime() + (config.accessTtlSeconds + 5) * 1000);
    expect(() => tokens.verifyAccessToken(token)).toThrow();
  });
});

describe('logger redaction', () => {
  it('replaces credentials, hashes, tokens and cookies', () => {
    const chunks: string[] = [];
    const sink = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      },
    });
    const logger = createLogger('info', sink);
    logger.info(
      {
        password: 'hunter2',
        user: { passwordHash: '$2b$secret-hash' },
        accessToken: 'access.jwt.value',
        refreshToken: 'refresh.jwt.value',
        tokenHash: 'abc123hash',
        req: { headers: { authorization: 'Bearer abc', cookie: 'hypewise_rt=refresh.jwt.value' } },
      },
      'sample',
    );
    const line = chunks.join('');
    for (const secret of ['hunter2', '$2b$secret-hash', 'access.jwt.value', 'refresh.jwt.value', 'abc123hash', 'Bearer abc']) {
      expect(line).not.toContain(secret);
    }
    expect(line).toContain('[redacted]');
  });
});
