import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { AuthService } from '../src/services/authService.js';
import { createSocialServicesFrom } from '../src/services/createSocialServices.js';
import { InMemoryLoginThrottle } from '../src/services/loginThrottle.js';
import { TokenService } from '../src/services/tokenService.js';
import { createLogger } from '../src/utils/logger.js';
import { FakePasswordHasher, InMemoryRefreshTokenRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';
import { testAuthConfig } from './helpers/testConfig.js';

const ORIGIN = 'http://localhost:5173';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

function build() {
  const authConfig = testAuthConfig();
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const auth = new AuthService({
    users,
    refreshTokens: new InMemoryRefreshTokenRepository(),
    hasher: new FakePasswordHasher(),
    tokens: new TokenService(authConfig),
    throttle: new InMemoryLoginThrottle({ maxFailures: 10, windowMs: 60_000 }),
    settings: authConfig,
  });
  const social = createSocialServicesFrom(profiles, new InMemoryFollowRepository(profiles));
  const config = loadConfig({ NODE_ENV: 'test', CLIENT_URL: ORIGIN, LOG_LEVEL: 'silent' });
  const app = createApp(config, createLogger('silent'), { auth: { service: auth, config: authConfig }, social });
  return app;
}

async function signUp(app: ReturnType<typeof build>, firstName: string, lastName: string) {
  const response = await request(app)
    .post('/api/v1/auth/register')
    .set('Origin', ORIGIN)
    .send({ firstName, lastName, email: `${firstName}.${lastName}@example.com`.toLowerCase(), password: 'Passw0rd!' });
  expect(response.status).toBe(201);
  return { token: response.body.data.accessToken as string, username: response.body.data.user.username as string, id: response.body.data.user.id as string };
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('authentication on /users', () => {
  it('requires a signed-in user for profile, search and follow routes', async () => {
    const app = build();
    for (const [method, path] of [
      ['get', '/api/v1/users/me'],
      ['patch', '/api/v1/users/me'],
      ['get', '/api/v1/users/search?q=ada'],
      ['get', '/api/v1/users/ada'],
      ['post', '/api/v1/users/ada/follow'],
      ['delete', '/api/v1/users/ada/follow'],
      ['get', '/api/v1/users/ada/followers'],
      ['put', '/api/v1/users/me/avatar'],
    ] as const) {
      const response = await request(app)[method](path);
      expect(response.status).toBe(401);
    }
  });
});

describe('profile endpoints', () => {
  it('returns my profile, with email, in the success envelope and never cached', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const response = await request(app).get('/api/v1/users/me').set(bearer(ada.token));
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ username: 'ada-lovelace', isSelf: true, email: 'ada.lovelace@example.com' });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
  });

  it("returns another user's profile without their email", async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    await signUp(app, 'Grace', 'Hopper');
    const response = await request(app).get('/api/v1/users/grace-hopper').set(bearer(ada.token));
    expect(response.status).toBe(200);
    expect(response.body.data.email).toBeUndefined();
    expect(response.body.data.isSelf).toBe(false);
  });

  it('answers 404 for an unknown profile', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const response = await request(app).get('/api/v1/users/nobody-here').set(bearer(ada.token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('edits my own profile and validates the input', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const ok = await request(app).patch('/api/v1/users/me').set(bearer(ada.token)).send({ bio: 'Analyst', website: 'https://example.com' });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ bio: 'Analyst', website: 'https://example.com' });

    const bad = await request(app).patch('/api/v1/users/me').set(bearer(ada.token)).send({ website: 'javascript:alert(1)', username: 'AB' });
    expect(bad.status).toBe(422);
    const fields = bad.body.error.details.map((detail: { field: string }) => detail.field);
    expect(fields).toEqual(expect.arrayContaining(['body.website', 'body.username']));

    expect((await request(app).patch('/api/v1/users/me').set(bearer(ada.token)).send({ email: 'x@y.co' })).status).toBe(422);
  });

  it("answers 409 on the username field when it belongs to someone else, and cannot touch their profile", async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    const clash = await request(app).patch('/api/v1/users/me').set(bearer(ada.token)).send({ username: grace.username });
    expect(clash.status).toBe(409);
    expect(clash.body.error.details[0].field).toBe('username');
    const graceAfter = await request(app).get('/api/v1/users/me').set(bearer(grace.token));
    expect(graceAfter.body.data.username).toBe('grace-hopper');
  });
});

describe('images', () => {
  it('uploads an avatar as raw bytes, then serves it publicly with cross-origin headers', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const upload = await request(app).put('/api/v1/users/me/avatar').set(bearer(ada.token)).set('Content-Type', 'image/jpeg').send(JPEG);
    expect(upload.status).toBe(200);
    expect(upload.body.data.avatarUrl).toMatch(/^\/api\/v1\/users\/.+\/avatar\?v=\d+$/);

    // No Authorization header: image tags cannot send one.
    const image = await request(app).get(upload.body.data.avatarUrl as string);
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toBe('image/jpeg');
    expect(image.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(image.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(image.body as Buffer, JPEG)).toBe(0);
  });

  it('rejects a non-image content type, a mislabelled file and an oversized body', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const wrongType = await request(app).put('/api/v1/users/me/avatar').set(bearer(ada.token)).set('Content-Type', 'text/html').send('<script>1</script>');
    expect(wrongType.status).toBe(415);
    const mislabelled = await request(app).put('/api/v1/users/me/avatar').set(bearer(ada.token)).set('Content-Type', 'image/png').send(JPEG);
    expect(mislabelled.status).toBe(415);
    const big = Buffer.alloc(2 * 1024 * 1024 + 1024);
    JPEG.copy(big);
    const tooLarge = await request(app).put('/api/v1/users/me/avatar').set(bearer(ada.token)).set('Content-Type', 'image/jpeg').send(big);
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('removes an image, after which the public URL is 404', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const upload = await request(app).put('/api/v1/users/me/cover').set(bearer(ada.token)).set('Content-Type', 'image/jpeg').send(JPEG);
    expect(upload.body.data.coverUrl).toBeTruthy();
    const removed = await request(app).delete('/api/v1/users/me/cover').set(bearer(ada.token));
    expect(removed.status).toBe(200);
    expect(removed.body.data.coverUrl).toBeNull();
    expect((await request(app).get(`/api/v1/users/${ada.id}/cover`)).status).toBe(404);
  });

  it('rejects a malformed user id on the public image route', async () => {
    const app = build();
    expect((await request(app).get('/api/v1/users/not-a-uuid/avatar')).status).toBe(422);
  });
});

describe('follow endpoints', () => {
  it('follows, lists, and unfollows', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');

    const follow = await request(app).post('/api/v1/users/grace-hopper/follow').set(bearer(ada.token));
    expect(follow.status).toBe(200);
    expect(follow.body.data).toMatchObject({ isFollowing: true, followersCount: 1 });

    const again = await request(app).post('/api/v1/users/grace-hopper/follow').set(bearer(ada.token));
    expect(again.status).toBe(200);
    expect(again.body.data.followersCount).toBe(1);

    const followers = await request(app).get('/api/v1/users/grace-hopper/followers').set(bearer(grace.token));
    expect(followers.body.data.items.map((card: { username: string }) => card.username)).toEqual(['ada-lovelace']);
    expect(followers.body.data).toMatchObject({ total: 1, page: 1, hasMore: false });

    const following = await request(app).get('/api/v1/users/ada-lovelace/following').set(bearer(ada.token));
    expect(following.body.data.items[0]).toMatchObject({ username: 'grace-hopper', isFollowing: true });

    const unfollow = await request(app).delete('/api/v1/users/grace-hopper/follow').set(bearer(ada.token));
    expect(unfollow.body.data).toMatchObject({ isFollowing: false, followersCount: 0 });
  });

  it('rejects following yourself and following an unknown user', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    expect((await request(app).post('/api/v1/users/ada-lovelace/follow').set(bearer(ada.token))).status).toBe(400);
    expect((await request(app).post('/api/v1/users/nobody-here/follow').set(bearer(ada.token))).status).toBe(404);
  });

  it('has no way to act as another user: a body or query naming a follower is ignored', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    const alan = await signUp(app, 'Alan', 'Turing');
    await request(app).post(`/api/v1/users/alan-turing/follow?followerId=${grace.id}`).set(bearer(ada.token)).send({ followerId: grace.id });
    const graceView = await request(app).get('/api/v1/users/alan-turing').set(bearer(grace.token));
    expect(graceView.body.data.isFollowing).toBe(false);
    const adaView = await request(app).get('/api/v1/users/alan-turing').set(bearer(ada.token));
    expect(adaView.body.data.isFollowing).toBe(true);
    expect(alan.id).toBeTruthy();
  });

  it('validates pagination parameters', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    expect((await request(app).get('/api/v1/users/ada-lovelace/followers?pageSize=500').set(bearer(ada.token))).status).toBe(422);
    expect((await request(app).get('/api/v1/users/ada-lovelace/followers?page=0').set(bearer(ada.token))).status).toBe(422);
  });
});

describe('search endpoint', () => {
  it('finds users by name or username and paginates', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    await signUp(app, 'Grace', 'Hopper');
    await signUp(app, 'Adam', 'Smith');

    const byName = await request(app).get('/api/v1/users/search?q=grace').set(bearer(ada.token));
    expect(byName.status).toBe(200);
    expect(byName.body.data.items.map((card: { username: string }) => card.username)).toEqual(['grace-hopper']);

    const empty = await request(app).get('/api/v1/users/search?q=zzzz').set(bearer(ada.token));
    expect(empty.body.data).toMatchObject({ items: [], total: 0, hasMore: false });

    const paged = await request(app).get('/api/v1/users/search?q=ad&pageSize=1').set(bearer(ada.token));
    expect(paged.body.data.items).toHaveLength(1);
    expect(paged.body.data.hasMore).toBe(true);
  });

  it('rejects a missing or too-short query', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    expect((await request(app).get('/api/v1/users/search').set(bearer(ada.token))).status).toBe(422);
    expect((await request(app).get('/api/v1/users/search?q=a').set(bearer(ada.token))).status).toBe(422);
  });
});
