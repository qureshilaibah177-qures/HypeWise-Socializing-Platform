import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { AuthService } from '../src/services/authService.js';
import { createSocialServicesFrom } from '../src/services/createSocialServices.js';
import { ImageUrlSigner } from '../src/services/imageUrlSigner.js';
import { InMemoryLoginThrottle } from '../src/services/loginThrottle.js';
import { StoryService } from '../src/services/storyService.js';
import { TokenService } from '../src/services/tokenService.js';
import { createLogger } from '../src/utils/logger.js';
import { FakePasswordHasher, InMemoryRefreshTokenRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';
import { InMemoryStories } from './helpers/inMemoryStories.js';
import { testAuthConfig } from './helpers/testConfig.js';

const ORIGIN = 'http://localhost:5173';
const MISSING = '11111111-1111-4111-8111-111111111111';
const API = '/api/v1/stories';

function build() {
  const authConfig = testAuthConfig();
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const repo = new InMemoryStories(users, follows);
  const logger = createLogger('silent');
  const stories = new StoryService(repo, profiles, new ImageUrlSigner('s'.repeat(32)), { logger });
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
  return { app: createApp(config, logger, { auth: { service: auth, config: authConfig }, social, stories }), repo, users };
}
type Built = ReturnType<typeof build>;

async function signUp(b: Built, firstName: string) {
  const response = await request(b.app)
    .post('/api/v1/auth/register')
    .set('Origin', ORIGIN)
    .send({ firstName, lastName: 'Tester', email: `${firstName}@example.com`.toLowerCase(), password: 'Passw0rd!' });
  expect(response.status).toBe(201);
  const id = response.body.data.user.id as string;
  return { id, token: response.body.data.accessToken as string, username: response.body.data.user.username as string };
}
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const follow = (b: Built, who: { token: string }, target: { username: string }) => request(b.app).post(`/api/v1/users/${target.username}/follow`).set(bearer(who.token));
const postStory = (b: Built, who: { id: string; token: string }, caption?: string) =>
  request(b.app).post(API).set(bearer(who.token)).send({ imageId: b.repo.addPendingImage(who.id), ...(caption ? { caption } : {}) });

describe('authentication', () => {
  it('requires a signed-in user on every story route', async () => {
    const b = build();
    for (const [method, path] of [
      ['get', API],
      ['post', API],
      ['get', `${API}/user/ada`],
      ['delete', `${API}/${MISSING}`],
      ['post', `${API}/${MISSING}/view`],
      ['get', `${API}/${MISSING}/viewers`],
    ] as const) {
      const response = await request(b.app)[method](path);
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    }
  });
});

describe('stories over HTTP', () => {
  it('create, bar, view, owner-only viewers, delete', async () => {
    const b = build();
    const ada = await signUp(b, 'Ada');
    const grace = await signUp(b, 'Grace');
    expect((await follow(b, grace, ada)).status).toBeLessThan(300);

    const created = await postStory(b, ada, 'Sunrise');
    expect(created.status).toBe(201);
    expect(created.headers['cache-control']).toContain('no-store');
    expect(created.body.data).toMatchObject({ caption: 'Sunrise', isMine: true, viewCount: 0 });
    const storyId = created.body.data.id as string;

    const bar = await request(b.app).get(API).set(bearer(grace.token));
    expect(bar.status).toBe(200);
    expect(bar.body.data.nextCursor).toBeNull();
    expect(bar.body.data.items[0]).toMatchObject({ author: { username: ada.username }, hasUnviewed: true, stories: [{ id: storyId, viewCount: null }] });
    expect(JSON.stringify(bar.body)).not.toContain('@example.com');

    expect((await request(b.app).post(`${API}/${storyId}/view`).set(bearer(grace.token))).status).toBe(204);
    expect((await request(b.app).post(`${API}/${storyId}/view`).set(bearer(grace.token))).status).toBe(204);

    const viewers = await request(b.app).get(`${API}/${storyId}/viewers`).set(bearer(ada.token));
    expect(viewers.status).toBe(200);
    expect(viewers.body.data.items).toHaveLength(1);
    expect(viewers.body.data.items[0].user.username).toBe(grace.username);
    // grace can see the story but is not its owner
    expect((await request(b.app).get(`${API}/${storyId}/viewers`).set(bearer(grace.token))).status).toBe(404);

    expect((await request(b.app).delete(`${API}/${storyId}`).set(bearer(grace.token))).status).toBe(404);
    expect((await request(b.app).delete(`${API}/${storyId}`).set(bearer(ada.token))).status).toBe(204);
    expect((await request(b.app).get(`${API}/user/${ada.username}`).set(bearer(grace.token))).status).toBe(404);
  });

  it('stories are public: a signed-in user who does not follow the author can open and view them', async () => {
    const b = build();
    const ada = await signUp(b, 'Ada');
    const alan = await signUp(b, 'Alan');
    const created = await postStory(b, ada);
    expect((await request(b.app).get(`${API}/user/${ada.username}`).set(bearer(alan.token))).status).toBe(200);
    expect((await request(b.app).post(`${API}/${created.body.data.id}/view`).set(bearer(alan.token))).status).toBe(204);
    // not in alan's bar (he does not follow ada), and the settings route no longer exists
    expect((await request(b.app).get(API).set(bearer(alan.token))).body.data.items).toEqual([]);
    expect((await request(b.app).get(`${API}/settings`).set(bearer(alan.token))).status).toBe(404);
    expect((await request(b.app).get(`${API}/user/nobody-here`).set(bearer(alan.token))).status).toBe(404);
  });

  it('validation: 422 for a bad body, id, query or caption; 422 for an image that is not yours', async () => {
    const b = build();
    const ada = await signUp(b, 'Ada');
    const grace = await signUp(b, 'Grace');
    expect((await request(b.app).post(API).set(bearer(ada.token)).send({})).status).toBe(422);
    expect((await request(b.app).post(API).set(bearer(ada.token)).send({ imageId: b.repo.addPendingImage(ada.id), caption: 'x'.repeat(201) })).status).toBe(422);
    expect((await request(b.app).post(API).set(bearer(ada.token)).send({ imageId: b.repo.addPendingImage(grace.id) })).status).toBe(422);
    expect((await request(b.app).delete(`${API}/not-a-uuid`).set(bearer(ada.token))).status).toBe(422);
    expect((await request(b.app).get(`${API}?limit=500`).set(bearer(ada.token))).status).toBe(422);
    expect((await request(b.app).post(`${API}/${MISSING}/view`).set(bearer(ada.token))).status).toBe(404);
  });
});
