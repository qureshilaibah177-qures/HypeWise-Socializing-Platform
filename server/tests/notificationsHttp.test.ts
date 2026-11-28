import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { AuthService } from '../src/services/authService.js';
import { createContentServicesFrom } from '../src/services/createContentServices.js';
import { createSocialServicesFrom } from '../src/services/createSocialServices.js';
import { ImageUrlSigner } from '../src/services/imageUrlSigner.js';
import { InMemoryLoginThrottle } from '../src/services/loginThrottle.js';
import { NotificationService } from '../src/services/notificationService.js';
import { TokenService } from '../src/services/tokenService.js';
import { createLogger } from '../src/utils/logger.js';
import { InMemoryContent } from './helpers/inMemoryContent.js';
import { InMemoryNotifications } from './helpers/inMemoryNotifications.js';
import { FakePasswordHasher, InMemoryRefreshTokenRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';
import { testAuthConfig } from './helpers/testConfig.js';

const ORIGIN = 'http://localhost:5173';
const MISSING = '11111111-1111-4111-8111-111111111111';
const API = '/api/v1/notifications';

function build(options: { failCreate?: boolean } = {}) {
  const authConfig = testAuthConfig();
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const store = new InMemoryContent(profiles, follows);
  const repo = new InMemoryNotifications(users, store);
  if (options.failCreate) repo.failCreate = new Error('boom');
  const logger = createLogger('silent');
  const notifications = new NotificationService(repo, { logger });
  const auth = new AuthService({
    users,
    refreshTokens: new InMemoryRefreshTokenRepository(),
    hasher: new FakePasswordHasher(),
    tokens: new TokenService(authConfig),
    throttle: new InMemoryLoginThrottle({ maxFailures: 10, windowMs: 60_000 }),
    settings: authConfig,
  });
  const social = createSocialServicesFrom(profiles, follows, notifications);
  const content = createContentServicesFrom(store, store.comments, profiles, store.images, new ImageUrlSigner(authConfig.accessSecret), notifications);
  const config = loadConfig({ NODE_ENV: 'test', CLIENT_URL: ORIGIN, LOG_LEVEL: 'silent' });
  return createApp(config, logger, { auth: { service: auth, config: authConfig }, social, content, notifications });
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

async function newPost(app: App, token: string, content = 'Hello') {
  const response = await request(app).post('/api/v1/posts').set(bearer(token)).send({ content });
  expect(response.status).toBe(201);
  return response.body.data as { id: string };
}

describe('authentication', () => {
  it('requires a signed-in user on every notification route', async () => {
    const app = build();
    for (const [method, path] of [
      ['get', API],
      ['get', `${API}/unread-count`],
      ['post', `${API}/read-all`],
      ['post', `${API}/${MISSING}/read`],
    ] as const) {
      const response = await request(app)[method](path);
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    }
  });
});

describe('notifications over HTTP', () => {
  it('are created by a like, a comment and a follow, and listed newest first with the data envelope', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada');
    const grace = await signUp(app, 'Grace');
    const post = await newPost(app, ada.token, 'Hello world');

    expect((await request(app).put(`/api/v1/posts/${post.id}/like`).set(bearer(grace.token))).status).toBe(200);
    expect((await request(app).post(`/api/v1/posts/${post.id}/comments`).set(bearer(grace.token)).send({ content: 'Nice' })).status).toBe(201);
    expect((await request(app).post(`/api/v1/users/${ada.username}/follow`).set(bearer(grace.token))).status).toBeLessThan(300);
    const response = await request(app).get(API).set(bearer(ada.token));
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    const { items, nextCursor } = response.body.data;
    expect(nextCursor).toBeNull();
    expect(items.map((i: { type: string }) => i.type).sort()).toEqual(['FOLLOW', 'POST_COMMENT', 'POST_LIKE']);
    const like = items.find((i: { type: string }) => i.type === 'POST_LIKE');
    expect(like).toMatchObject({ isRead: false, readAt: null, actor: { username: grace.username }, post: { id: post.id, preview: 'Hello world' } });
    expect(JSON.stringify(response.body)).not.toContain('@example.com');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');

    expect((await request(app).get(API).set(bearer(grace.token))).body.data.items).toEqual([]);
  });

  it('count unread, mark one read (repeatably) and mark all read', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada');
    const grace = await signUp(app, 'Grace');
    const post = await newPost(app, ada.token);
    await request(app).put(`/api/v1/posts/${post.id}/like`).set(bearer(grace.token));
    await request(app).post(`/api/v1/posts/${post.id}/comments`).set(bearer(grace.token)).send({ content: 'hi' });

    const count = await request(app).get(`${API}/unread-count`).set(bearer(ada.token));
    expect(count.status).toBe(200);
    expect(count.headers['cache-control']).toContain('no-store');
    expect(count.body).toEqual({ data: { count: 2 } });

    const first = (await request(app).get(API).set(bearer(ada.token))).body.data.items[0];
    const read = await request(app).post(`${API}/${first.id}/read`).set(bearer(ada.token));
    expect(read.status).toBe(200);
    expect(read.body.data).toMatchObject({ id: first.id, isRead: true });
    const again = await request(app).post(`${API}/${first.id}/read`).set(bearer(ada.token));
    expect(again.status).toBe(200);
    expect(again.body.data.readAt).toBe(read.body.data.readAt);
    expect((await request(app).get(`${API}/unread-count`).set(bearer(ada.token))).body.data.count).toBe(1);

    const all = await request(app).post(`${API}/read-all`).set(bearer(ada.token));
    expect(all.status).toBe(200);
    expect(all.body).toEqual({ data: { updated: 1 } });
    expect((await request(app).get(`${API}/unread-count`).set(bearer(ada.token))).body.data.count).toBe(0);
  });

  it('keep "read-all" and "unread-count" out of the :id route', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada');
    expect((await request(app).post(`${API}/read-all`).set(bearer(ada.token))).status).toBe(200);
    expect((await request(app).get(`${API}/unread-count`).set(bearer(ada.token))).status).toBe(200);
  });

  it('answer 404 for someone else\'s or an unknown notification, and 422 for a malformed id', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada');
    const grace = await signUp(app, 'Grace');
    const post = await newPost(app, ada.token);
    await request(app).put(`/api/v1/posts/${post.id}/like`).set(bearer(grace.token));
    const item = (await request(app).get(API).set(bearer(ada.token))).body.data.items[0];

    const others = await request(app).post(`${API}/${item.id}/read`).set(bearer(grace.token));
    expect(others.status).toBe(404);
    expect(others.body.error.code).toBe('NOT_FOUND');
    expect((await request(app).post(`${API}/${MISSING}/read`).set(bearer(ada.token))).status).toBe(404);
    const bad = await request(app).post(`${API}/not-a-uuid/read`).set(bearer(ada.token));
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect((await request(app).get(`${API}/unread-count`).set(bearer(ada.token))).body.data.count).toBe(1);
  });

  it('page with limit and cursor, and reject bad paging input', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada');
    const grace = await signUp(app, 'Grace');
    const post = await newPost(app, ada.token);
    for (let i = 0; i < 3; i += 1) await request(app).post(`/api/v1/posts/${post.id}/comments`).set(bearer(grace.token)).send({ content: `c${i}` });

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 5; guard += 1) {
      const url: string = cursor ? `${API}?limit=1&cursor=${encodeURIComponent(cursor)}` : `${API}?limit=1`;
      const page = await request(app).get(url).set(bearer(ada.token));
      expect(page.status).toBe(200);
      expect(page.body.data.items).toHaveLength(1);
      seen.push(page.body.data.items[0].id);
      cursor = page.body.data.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(3);
    expect(new Set(seen).size).toBe(3);

    for (const query of ['limit=0', 'limit=51', 'limit=abc', 'cursor=%%%']) {
      const response = await request(app).get(`${API}?${query}`).set(bearer(ada.token));
      expect(response.status, query).toBe(422);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('send rate-limit headers', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada');
    const response = await request(app).get(`${API}/unread-count`).set(bearer(ada.token));
    const names = Object.keys(response.headers).join(' ').toLowerCase();
    expect(names.includes('ratelimit')).toBe(true);
  });

  it('never break a like, comment or follow when storing the notification fails', async () => {
    const app = build({ failCreate: true });
    const ada = await signUp(app, 'Ada');
    const grace = await signUp(app, 'Grace');
    const post = await newPost(app, ada.token);
    expect((await request(app).put(`/api/v1/posts/${post.id}/like`).set(bearer(grace.token))).status).toBe(200);
    expect((await request(app).post(`/api/v1/posts/${post.id}/comments`).set(bearer(grace.token)).send({ content: 'hi' })).status).toBe(201);
   expect((await request(app).post(`/api/v1/users/${ada.username}/follow`).set(bearer(grace.token))).status).toBeLessThan(300);
    expect((await request(app).get(`${API}/unread-count`).set(bearer(ada.token))).body.data.count).toBe(0);
  });
});
