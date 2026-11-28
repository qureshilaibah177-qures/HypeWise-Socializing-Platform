import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { AuthService } from '../src/services/authService.js';
import { InMemoryLoginThrottle } from '../src/services/loginThrottle.js';
import { TokenService } from '../src/services/tokenService.js';
import { createLogger } from '../src/utils/logger.js';
import { FakePasswordHasher, InMemoryRefreshTokenRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { testAuthConfig } from './helpers/testConfig.js';

const ORIGIN = 'http://localhost:5173';

function build(overrides: NodeJS.ProcessEnv = {}) {
  const authConfig = testAuthConfig(overrides);
  const service = new AuthService({
    users: new InMemoryUserRepository(),
    refreshTokens: new InMemoryRefreshTokenRepository(),
    hasher: new FakePasswordHasher(),
    tokens: new TokenService(authConfig),
    throttle: new InMemoryLoginThrottle({ maxFailures: authConfig.limits.maxLoginFailuresPerAccount, windowMs: 60_000 }),
    settings: authConfig,
  });
  const config = loadConfig({ NODE_ENV: 'test', CLIENT_URL: ORIGIN, LOG_LEVEL: 'silent' });
  const app = createApp(config, createLogger('silent'), { auth: { service, config: authConfig } });
  return { app, authConfig };
}

const body = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', password: 'Passw0rd!' };

function refreshCookie(response: { headers: Record<string, unknown> }): string {
  const header = response.headers['set-cookie'];
  const cookies: string[] = Array.isArray(header) ? (header as string[]) : typeof header === 'string' ? [header] : [];
  const found = cookies.find((cookie) => cookie.startsWith('hypewise_rt='));
  if (!found) throw new Error('No refresh cookie was set.');
  return found;
}

describe('POST /api/v1/auth/register', () => {
  it('returns 201 with user and access token, and the refresh token only in an HttpOnly cookie', async () => {
    const { app } = build();
    const response = await request(app).post('/api/v1/auth/register').set('Origin', ORIGIN).send(body);
    expect(response.status).toBe(201);
    expect(response.body.data.user).toMatchObject({ email: 'ada@example.com', username: 'ada-lovelace' });
    expect(typeof response.body.data.accessToken).toBe('string');
    expect(response.body.data.expiresIn).toBe(900);

    const cookie = refreshCookie(response);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/Expires=/i); // browser-session cookie

    const raw = JSON.stringify(response.body);
    expect(raw).not.toContain('passwordHash');
    expect(raw).not.toContain('refreshToken');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns 409 for a duplicate email', async () => {
    const { app } = build();
    await request(app).post('/api/v1/auth/register').set('Origin', ORIGIN).send(body);
    const response = await request(app).post('/api/v1/auth/register').set('Origin', ORIGIN).send(body);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
    expect(response.body.error.details[0].field).toBe('email');
  });

  it('returns 422 with field details for invalid input', async () => {
    const { app } = build();
    const response = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', ORIGIN)
      .send({ firstName: '', lastName: 'L', email: 'nope', password: 'short' });
    expect(response.status).toBe(422);
    const fields = response.body.error.details.map((detail: { field: string }) => detail.field);
    expect(fields).toEqual(expect.arrayContaining(['body.firstName', 'body.email', 'body.password']));
  });

  it('rejects a password over 72 bytes even when it is under 72 characters', async () => {
    const { app } = build();
    const response = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', ORIGIN)
      .send({ ...body, password: 'é1'.repeat(30) }); // 60 characters, 90 bytes
    expect(response.status).toBe(422);
  });

  it('rejects unknown fields', async () => {
    const { app } = build();
    const response = await request(app).post('/api/v1/auth/register').set('Origin', ORIGIN).send({ ...body, isActive: false });
    expect(response.status).toBe(422);
  });
});

describe('origin guard', () => {
  it('rejects cookie-based endpoints without a trusted Origin', async () => {
    const { app } = build();
    for (const path of ['register', 'login', 'refresh', 'logout']) {
      const missing = await request(app).post(`/api/v1/auth/${path}`).send({});
      expect(missing.status).toBe(403);
      const foreign = await request(app).post(`/api/v1/auth/${path}`).set('Origin', 'https://evil.example').send({});
      expect(foreign.status).toBe(403);
    }
  });
});

describe('login, refresh, me and logout flow', () => {
  it('runs the full cookie lifecycle', async () => {
    const { app } = build();
    await request(app).post('/api/v1/auth/register').set('Origin', ORIGIN).send(body);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'ADA@example.com ', password: body.password, remember: true });
    expect(login.status).toBe(200);
    const cookie = refreshCookie(login);
    expect(cookie).toMatch(/Expires=/i); // persistent

    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('ada@example.com');

    const refreshed = await request(app).post('/api/v1/auth/refresh').set('Origin', ORIGIN).set('Cookie', cookie.split(';')[0]!);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.accessToken).toBeTruthy();
    const nextCookie = refreshCookie(refreshed);
    expect(nextCookie.split(';')[0]).not.toBe(cookie.split(';')[0]);

    const logout = await request(app).post('/api/v1/auth/logout').set('Origin', ORIGIN).set('Cookie', nextCookie.split(';')[0]!);
    expect(logout.status).toBe(204);
    expect(refreshCookie(logout)).toMatch(/hypewise_rt=;/);

    const afterLogout = await request(app).post('/api/v1/auth/refresh').set('Origin', ORIGIN).set('Cookie', nextCookie.split(';')[0]!);
    expect(afterLogout.status).toBe(401);
  });

  it('returns a generic 401 for bad credentials', async () => {
    const { app } = build();
    await request(app).post('/api/v1/auth/register').set('Origin', ORIGIN).send(body);
    const response = await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: body.email, password: 'wrong-pass1' });
    expect(response.status).toBe(401);
    expect(response.body.error.message).toBe('Invalid email or password.');
  });

  it('refresh without a cookie is 401', async () => {
    const { app } = build();
    const response = await request(app).post('/api/v1/auth/refresh').set('Origin', ORIGIN);
    expect(response.status).toBe(401);
  });

  it('GET /me without or with a bad token is 401', async () => {
    const { app } = build();
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer nope')).status).toBe(401);
  });
});

describe('rate limiting', () => {
  it('answers 429 in the error envelope after too many credential requests from one IP', async () => {
    const { app } = build({ AUTH_RATE_LIMIT_MAX: '3' });
    let last = 0;
    for (let i = 0; i < 4; i += 1) {
      const response = await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: `u${i}@example.com`, password: 'x' });
      last = response.status;
      if (last === 429) expect(response.body.error.code).toBe('RATE_LIMITED');
    }
    expect(last).toBe(429);
  });

  it('locks one account after repeated failures regardless of IP limits', async () => {
    const { app } = build({ LOGIN_MAX_FAILURES: '3' });
    await request(app).post('/api/v1/auth/register').set('Origin', ORIGIN).send(body);
    for (let i = 0; i < 3; i += 1) {
      await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: body.email, password: 'wrong-pass1' });
    }
    const response = await request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: body.email, password: body.password });
    expect(response.status).toBe(429);
    expect(response.headers['retry-after']).toBeDefined();
  });
});
