import { describe, expect, it } from 'vitest';
import { loadAuthConfig } from '../src/config/authConfig.js';
import { parseSqlServerUrl } from '../src/db/connectionString.js';
import { InMemoryLoginThrottle } from '../src/services/loginThrottle.js';
import { parseDuration } from '../src/utils/duration.js';
import { slugify, usernameBase, usernameCandidate } from '../src/utils/username.js';
import { testAuthConfig } from './helpers/testConfig.js';

describe('parseDuration', () => {
  it('converts units to seconds', () => {
    expect(parseDuration('15m')).toBe(900);
    expect(parseDuration('7d')).toBe(604800);
    expect(parseDuration('30s')).toBe(30);
    expect(parseDuration('2h')).toBe(7200);
  });
  it('rejects garbage', () => {
    expect(parseDuration('soon')).toBeNull();
    expect(parseDuration('')).toBeNull();
  });
});

describe('parseSqlServerUrl', () => {
  it('parses host, port, database and credentials', () => {
    const config = parseSqlServerUrl('sqlserver://localhost:1433;database=HypeWise;user=app;password=pw;encrypt=true;trustServerCertificate=true');
    expect(config).toMatchObject({ server: 'localhost', port: 1433, database: 'HypeWise', user: 'app', password: 'pw' });
    expect(config.options).toMatchObject({ encrypt: true, trustServerCertificate: true });
  });
  it('supports brace-wrapped passwords containing semicolons', () => {
    expect(parseSqlServerUrl('sqlserver://h:1433;database=d;user=u;password={a;b}').password).toBe('a;b');
  });
  it('supports named instances', () => {
    expect(parseSqlServerUrl('sqlserver://HOST\\SQLEXPRESS;database=d;user=u;password=p').options?.instanceName).toBe('SQLEXPRESS');
  });
  it('rejects integrated security and missing credentials without echoing values', () => {
    expect(() => parseSqlServerUrl('sqlserver://h:1433;database=d;integratedSecurity=true')).toThrow();
    expect(() => parseSqlServerUrl('sqlserver://h:1433;database=d;user=u;password=')).toThrow();
    try {
      parseSqlServerUrl('sqlserver://h:1433;database=d;user=u');
    } catch (error) {
      expect(String(error)).not.toContain('sqlserver://');
    }
  });
});

describe('loadAuthConfig', () => {
  it('loads with generated secrets and defaults', () => {
    const config = testAuthConfig();
    expect(config.accessTtlSeconds).toBe(900);
    expect(config.refreshTtlSeconds).toBe(604800);
    expect(config.cookie.path).toBe('/api/v1/auth');
  });
  it('rejects short, placeholder and identical secrets, and never prints them', () => {
    const base = { NODE_ENV: 'test' };
    expect(() => loadAuthConfig({ ...base, JWT_ACCESS_SECRET: 'short', JWT_REFRESH_SECRET: 'short2' })).toThrow();
    const same = 'x'.repeat(40);
    expect(() => loadAuthConfig({ ...base, JWT_ACCESS_SECRET: same, JWT_REFRESH_SECRET: same })).toThrow();
    const placeholder = 'CHANGE_ME_' + 'y'.repeat(40);
    try {
      loadAuthConfig({ ...base, JWT_ACCESS_SECRET: placeholder, JWT_REFRESH_SECRET: 'z'.repeat(40) });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(placeholder);
    }
  });
  it('requires secure cookies in production and secure with SameSite=none', () => {
    const secrets = { JWT_ACCESS_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40) };
    expect(() => loadAuthConfig({ ...secrets, NODE_ENV: 'production', COOKIE_SECURE: 'false', BCRYPT_SALT_ROUNDS: '12' })).toThrow();
    expect(() => loadAuthConfig({ ...secrets, NODE_ENV: 'development', COOKIE_SAMESITE: 'none', COOKIE_SECURE: 'false' })).toThrow();
  });
});

describe('username generation', () => {
  it('slugifies accents and symbols', () => {
    expect(slugify('José Núñez')).toBe('jose-nunez');
  });
  it('builds a base and falls back for non-latin names', () => {
    expect(usernameBase('Ada', 'Lovelace')).toBe('ada-lovelace');
    expect(usernameBase('李', '雷')).toBe('user');
  });
  it('keeps every candidate within 30 characters', () => {
    const base = usernameBase('a'.repeat(50), 'b'.repeat(50));
    for (let attempt = 0; attempt < 8; attempt += 1) expect(usernameCandidate(base, attempt, () => 123).length).toBeLessThanOrEqual(30);
  });
  it('uses the plain base first, then numeric suffixes', () => {
    expect(usernameCandidate('ada', 0)).toBe('ada');
    expect(usernameCandidate('ada', 1, () => 7)).toBe('ada-0007');
    expect(usernameCandidate('ada', 3, () => 7)).toBe('ada-000007');
  });
});

describe('InMemoryLoginThrottle', () => {
  it('locks after the maximum failures and releases after the window', () => {
    let now = 1_000_000;
    const throttle = new InMemoryLoginThrottle({ maxFailures: 3, windowMs: 60_000 }, () => now);
    for (let i = 0; i < 3; i += 1) {
      throttle.assertAllowed('a');
      throttle.recordFailure('a');
    }
    expect(() => throttle.assertAllowed('a')).toThrowError(/Too many failed/);
    expect(() => throttle.assertAllowed('b')).not.toThrow();
    now += 61_000;
    expect(() => throttle.assertAllowed('a')).not.toThrow();
  });
  it('reset clears the counter', () => {
    const throttle = new InMemoryLoginThrottle({ maxFailures: 1, windowMs: 60_000 });
    throttle.recordFailure('a');
    throttle.reset('a');
    expect(() => throttle.assertAllowed('a')).not.toThrow();
  });
});
