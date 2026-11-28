import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { AuthService } from '../src/services/authService.js';
import { InMemoryLoginThrottle } from '../src/services/loginThrottle.js';
import { MessageService } from '../src/services/messageService.js';
import { TokenService } from '../src/services/tokenService.js';
import { createLogger } from '../src/utils/logger.js';
import { InMemoryMessages } from './helpers/inMemoryMessages.js';
import { FakePasswordHasher, InMemoryRefreshTokenRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';
import { createSocialServicesFrom } from '../src/services/createSocialServices.js';
import { testAuthConfig } from './helpers/testConfig.js';

const ORIGIN = 'http://localhost:5173';
const MISSING = '11111111-1111-4111-8111-111111111111';
const API = '/api/v1/conversations';

function build() {
  const authConfig = testAuthConfig();
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const logger = createLogger('silent');
  const messages = new MessageService(new InMemoryMessages(users, follows), profiles, { logger });
  const auth = new AuthService({
    users,
    refreshTokens: new InMemoryRefreshTokenRepository(),
    hasher: new FakePasswordHasher(),
    tokens: new TokenService(authConfig),
    throttle: new InMemoryLoginThrottle({ maxFailures: 10, windowMs: 60_000 }),
    settings: authConfig,
  });
  const social = createSocialServicesFrom(profiles, follows);
  const config = loadConfig({ NODE_ENV: 'test', CLIENT_URL: ORIGIN, LOG_LEVEL: 'silent' });
  return createApp(config, logger, { auth: { service: auth, config: authConfig }, social, messages });
}

type App = ReturnType<typeof build>;

async function signUp(app: App, firstName: string) {
  const response = await request(app)
    .post('/api/v1/auth/register')
    .set('Origin', ORIGIN)
    .send({ firstName, lastName: 'Tester', email: `${firstName}@example.com`.toLowerCase(), password: 'Passw0rd!' });
  expect(response.status).toBe(201);
  return { token: response.body.data.accessToken as string, username: response.body.data.user.username as string };
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const follow = (app: App, who: { token: string }, target: { username: string }) => request(app).post(`/api/v1/users/${target.username}/follow`).set(bearer(who.token));

async function twoFriends(app: App) {
  const ada = await signUp(app, 'Ada');
  const grace = await signUp(app, 'Grace');
  expect((await follow(app, ada, grace)).status).toBeLessThan(300);
  const opened = await request(app).post(API).set(bearer(ada.token)).send({ username: grace.username });
  expect(opened.status).toBe(200);
  return { ada, grace, id: opened.body.data.id as string };
}

describe('authentication', () => {
  it('requires a signed-in user on every messaging route', async () => {
    const app = build();
    for (const [method, path] of [
      ['get', API],
      ['get', `${API}/unread-count`],
      ['post', API],
      ['get', `${API}/${MISSING}`],
      ['get', `${API}/${MISSING}/messages`],
      ['post', `${API}/${MISSING}/messages`],
      ['post', `${API}/${MISSING}/read`],
    ] as const) {
      const response = await request(app)[method](path);
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    }
  });
});

describe('conversations over HTTP', () => {
  it('open, send, list, read history and mark read, with the data envelope and no-store headers', async () => {
    const app = build();
    const { ada, grace, id } = await twoFriends(app);

    const sent = await request(app).post(`${API}/${id}/messages`).set(bearer(ada.token)).send({ body: 'Hello Grace', clientId: randomUUID() });
    expect(sent.status).toBe(201);
    expect(sent.body.data).toMatchObject({ body: 'Hello Grace', conversationId: id });

    const list = await request(app).get(API).set(bearer(grace.token));
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toContain('no-store');
    expect(list.body.data.nextCursor).toBeNull();
    expect(list.body.data.items[0]).toMatchObject({ id, unreadCount: 1, canMessage: true, lastMessage: { preview: 'Hello Grace' }, other: { username: ada.username } });
    expect(JSON.stringify(list.body)).not.toContain('@example.com');

    expect((await request(app).get(`${API}/unread-count`).set(bearer(grace.token))).body).toEqual({ data: { count: 1 } });
    const history = await request(app).get(`${API}/${id}/messages`).set(bearer(grace.token));
    expect(history.status).toBe(200);
    expect(history.body.data.items.map((m: { body: string }) => m.body)).toEqual(['Hello Grace']);

    const read = await request(app).post(`${API}/${id}/read`).set(bearer(grace.token));
    expect(read.status).toBe(200);
    expect(read.body.data.unreadCount).toBe(0);
    expect((await request(app).get(`${API}/unread-count`).set(bearer(grace.token))).body.data.count).toBe(0);
  });

  it('a retry with the same clientId returns the same message', async () => {
    const app = build();
    const { ada, id } = await twoFriends(app);
    const clientId = randomUUID();
    const first = await request(app).post(`${API}/${id}/messages`).set(bearer(ada.token)).send({ body: 'Once', clientId });
    const retry = await request(app).post(`${API}/${id}/messages`).set(bearer(ada.token)).send({ body: 'Once', clientId });
    expect(retry.body.data.id).toBe(first.body.data.id);
    const history = await request(app).get(`${API}/${id}/messages`).set(bearer(ada.token));
    expect(history.body.data.items).toHaveLength(1);
  });

  it('keeps "unread-count" out of the :id route', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada');
    expect((await request(app).get(`${API}/unread-count`).set(bearer(ada.token))).status).toBe(200);
  });

  it('answers the same 404 for an outsider and for an unknown conversation, and 422 for a malformed id', async () => {
    const app = build();
    const { id } = await twoFriends(app);
    const outsider = await signUp(app, 'Alan');
    for (const [method, path, body] of [
      ['get', `${API}/${id}`, undefined],
      ['get', `${API}/${id}/messages`, undefined],
      ['post', `${API}/${id}/messages`, { body: 'x', clientId: randomUUID() }],
      ['post', `${API}/${id}/read`, undefined],
      ['get', `${API}/${MISSING}`, undefined],
    ] as const) {
      const response = await request(app)[method](path).set(bearer(outsider.token)).send(body);
      expect(response.status, `${method} ${path}`).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    }
    const bad = await request(app).get(`${API}/not-a-uuid`).set(bearer(outsider.token));
    expect(bad.status).toBe(422);
  });

  it('refuses to start a conversation with a stranger (403), yourself (400) or nobody (404)', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada');
    const alan = await signUp(app, 'Alan');
    const stranger = await request(app).post(API).set(bearer(ada.token)).send({ username: alan.username });
    expect([stranger.status, stranger.body.error.code]).toEqual([403, 'FORBIDDEN']);
    expect((await request(app).post(API).set(bearer(ada.token)).send({ username: ada.username })).status).toBe(400);
    expect((await request(app).post(API).set(bearer(ada.token)).send({ username: 'nobody-here' })).status).toBe(404);
  });

  it('refuses a send after the follow is gone (403) but still shows the history', async () => {
    const app = build();
    const { ada, grace, id } = await twoFriends(app);
    await request(app).post(`${API}/${id}/messages`).set(bearer(ada.token)).send({ body: 'before', clientId: randomUUID() });
    expect((await request(app).delete(`/api/v1/users/${grace.username}/follow`).set(bearer(ada.token))).status).toBeLessThan(300);
    const refused = await request(app).post(`${API}/${id}/messages`).set(bearer(grace.token)).send({ body: 'after', clientId: randomUUID() });
    expect([refused.status, refused.body.error.code]).toEqual([403, 'FORBIDDEN']);
    expect((await request(app).get(`${API}/${id}/messages`).set(bearer(grace.token))).body.data.items).toHaveLength(1);
  });

  it('validates the body and the paging input (422)', async () => {
    const app = build();
    const { ada, id } = await twoFriends(app);
    for (const body of [{ body: '', clientId: randomUUID() }, { body: 'x'.repeat(2001), clientId: randomUUID() }, { body: 'hi' }, { body: 'hi', clientId: 'nope' }, { clientId: randomUUID() }]) {
      const response = await request(app).post(`${API}/${id}/messages`).set(bearer(ada.token)).send(body);
      expect(response.status, JSON.stringify(body).slice(0, 40)).toBe(422);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
    for (const query of ['limit=0', 'limit=101', 'limit=abc', 'cursor=%%%']) expect((await request(app).get(`${API}/${id}/messages?${query}`).set(bearer(ada.token))).status, query).toBe(422);
    for (const query of ['limit=51', 'cursor=zzz']) expect((await request(app).get(`${API}?${query}`).set(bearer(ada.token))).status, query).toBe(422);
  });

  it('pages history with limit and cursor', async () => {
    const app = build();
    const { ada, id } = await twoFriends(app);
    for (let i = 1; i <= 3; i += 1) await request(app).post(`${API}/${id}/messages`).set(bearer(ada.token)).send({ body: `m${i}`, clientId: randomUUID() });
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 5; guard += 1) {
      const url: string = cursor ? `${API}/${id}/messages?limit=1&cursor=${encodeURIComponent(cursor)}` : `${API}/${id}/messages?limit=1`;
      const page = await request(app).get(url).set(bearer(ada.token));
      seen.push(page.body.data.items[0].body);
      cursor = page.body.data.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toEqual(['m3', 'm2', 'm1']);
  });

  it('sends rate-limit headers', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada');
    const response = await request(app).get(`${API}/unread-count`).set(bearer(ada.token));
    expect(Object.keys(response.headers).join(' ').toLowerCase().includes('ratelimit')).toBe(true);
  });
});
