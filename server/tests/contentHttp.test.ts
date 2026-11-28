import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { AuthService } from '../src/services/authService.js';
import { createContentServicesFrom } from '../src/services/createContentServices.js';
import { ImageUrlSigner } from '../src/services/imageUrlSigner.js';
import { createSocialServicesFrom } from '../src/services/createSocialServices.js';
import { InMemoryLoginThrottle } from '../src/services/loginThrottle.js';
import { TokenService } from '../src/services/tokenService.js';
import { createLogger } from '../src/utils/logger.js';
import { InMemoryContent } from './helpers/inMemoryContent.js';
import { GIF, HTML, JPEG, PNG, SVG, WEBP, toBuffer } from './helpers/imageBytes.js';
import { FakePasswordHasher, InMemoryRefreshTokenRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';
import { testAuthConfig } from './helpers/testConfig.js';

const ORIGIN = 'http://localhost:5173';
const MISSING = '11111111-1111-4111-8111-111111111111';

function build() {
  const authConfig = testAuthConfig();
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const store = new InMemoryContent(profiles, follows);
  const auth = new AuthService({
    users,
    refreshTokens: new InMemoryRefreshTokenRepository(),
    hasher: new FakePasswordHasher(),
    tokens: new TokenService(authConfig),
    throttle: new InMemoryLoginThrottle({ maxFailures: 10, windowMs: 60_000 }),
    settings: authConfig,
  });
  const social = createSocialServicesFrom(profiles, follows);
  const content = createContentServicesFrom(store, store.comments, profiles, store.images, new ImageUrlSigner(authConfig.accessSecret));
  const config = loadConfig({ NODE_ENV: 'test', CLIENT_URL: ORIGIN, LOG_LEVEL: 'silent' });
  return createApp(config, createLogger('silent'), { auth: { service: auth, config: authConfig }, social, content });
}

type App = ReturnType<typeof build>;

async function signUp(app: App, firstName: string, lastName: string) {
  const response = await request(app)
    .post('/api/v1/auth/register')
    .set('Origin', ORIGIN)
    .send({ firstName, lastName, email: `${firstName}.${lastName}@example.com`.toLowerCase(), password: 'Passw0rd!' });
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
  it('requires a signed-in user on every content route', async () => {
    const app = build();
    for (const [method, path] of [
      ['post', '/api/v1/posts'],
      ['get', '/api/v1/posts/feed'],
      ['get', `/api/v1/posts/${MISSING}`],
      ['patch', `/api/v1/posts/${MISSING}`],
      ['delete', `/api/v1/posts/${MISSING}`],
      ['put', `/api/v1/posts/${MISSING}/like`],
      ['delete', `/api/v1/posts/${MISSING}/like`],
      ['get', `/api/v1/posts/${MISSING}/comments`],
      ['post', `/api/v1/posts/${MISSING}/comments`],
      ['patch', `/api/v1/comments/${MISSING}`],
      ['delete', `/api/v1/comments/${MISSING}`],
      ['get', '/api/v1/users/ada/posts'],
    ] as const) {
      const response = await request(app)[method](path);
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('rejects a tampered token', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const response = await request(app).get('/api/v1/posts/feed').set(bearer(`${token}x`));
    expect(response.status).toBe(401);
  });

  it('still serves Phase 3 public image routes without a token', async () => {
    const app = build();
    const response = await request(app).get(`/api/v1/users/${MISSING}/avatar`);
    expect(response.status).toBe(404);
  });
});

describe('posts', () => {
  it('creates a post (201), shows it in the feed and never caches', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const created = await request(app).post('/api/v1/posts').set(bearer(token)).send({ content: '  Hi there  ' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ content: 'Hi there', isMine: true, isEdited: false, likeCount: 0, commentCount: 0 });

    const feed = await request(app).get('/api/v1/posts/feed').set(bearer(token));
    expect(feed.status).toBe(200);
    expect(feed.headers['cache-control']).toMatch(/no-store/);
    expect(feed.body.data.items).toHaveLength(1);
    expect(feed.body.data.nextCursor).toBeNull();
  });

  it('answers an empty feed for a new user', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const feed = await request(app).get('/api/v1/posts/feed').set(bearer(token));
    expect(feed.body).toEqual({ data: { items: [], nextCursor: null } });
  });

  it('rejects empty, oversized and malformed bodies with 422 and field details', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    for (const body of [{ content: '' }, { content: '   ' }, { content: 'a'.repeat(2001) }, { content: 5 }, {}, { content: 'x', authorId: MISSING }]) {
      const response = await request(app).post('/api/v1/posts').set(bearer(token)).send(body);
      expect(response.status, JSON.stringify(body).slice(0, 40)).toBe(422);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect((await request(app).get('/api/v1/posts/feed').set(bearer(token))).body.data.items).toHaveLength(0);
  });

  it('validates ids, limits and cursors', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    expect((await request(app).get('/api/v1/posts/not-a-uuid').set(bearer(token))).status).toBe(422);
    expect((await request(app).get(`/api/v1/posts/${MISSING}`).set(bearer(token))).status).toBe(404);
    expect((await request(app).get('/api/v1/posts/feed?limit=0').set(bearer(token))).status).toBe(422);
    expect((await request(app).get('/api/v1/posts/feed?limit=51').set(bearer(token))).status).toBe(422);
    expect((await request(app).get('/api/v1/posts/feed?cursor=garbage!!').set(bearer(token))).status).toBe(422);
  });

  it('paginates the feed with nextCursor', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    for (let i = 1; i <= 5; i += 1) await newPost(app, token, `post ${i}`);
    const first = await request(app).get('/api/v1/posts/feed?limit=2').set(bearer(token));
    expect(first.body.data.items.map((p: { content: string }) => p.content)).toEqual(['post 5', 'post 4']);
    const second = await request(app).get(`/api/v1/posts/feed?limit=2&cursor=${first.body.data.nextCursor}`).set(bearer(token));
    expect(second.body.data.items.map((p: { content: string }) => p.content)).toEqual(['post 3', 'post 2']);
  });

  it('includes followed users\' posts in the feed and lists a user\'s posts on their profile', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    await newPost(app, grace.token, 'from grace');
    expect((await request(app).get('/api/v1/posts/feed').set(bearer(ada.token))).body.data.items).toHaveLength(0);

    await request(app).post(`/api/v1/users/${grace.username}/follow`).set(bearer(ada.token));
    expect((await request(app).get('/api/v1/posts/feed').set(bearer(ada.token))).body.data.items).toHaveLength(1);

    const profile = await request(app).get(`/api/v1/users/${grace.username}/posts`).set(bearer(ada.token));
    expect(profile.status).toBe(200);
    expect(profile.body.data).toMatchObject({ total: 1, nextCursor: null });
    expect((await request(app).get('/api/v1/users/nobody-here/posts').set(bearer(ada.token))).status).toBe(404);
  });

  it('lets the author edit and delete; a deleted post is gone everywhere', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const post = await newPost(app, token, 'v1');

    const edited = await request(app).patch(`/api/v1/posts/${post.id}`).set(bearer(token)).send({ content: 'v2' });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ content: 'v2', isEdited: true });

    const removed = await request(app).delete(`/api/v1/posts/${post.id}`).set(bearer(token));
    expect(removed.status).toBe(204);
    expect(removed.text).toBe('');
    expect((await request(app).get(`/api/v1/posts/${post.id}`).set(bearer(token))).status).toBe(404);
    expect((await request(app).get('/api/v1/posts/feed').set(bearer(token))).body.data.items).toHaveLength(0);
    expect((await request(app).delete(`/api/v1/posts/${post.id}`).set(bearer(token))).status).toBe(404);
  });
});

describe('authorization: another user\'s posts, comments and likes', () => {
  it('forbids editing or deleting another user\'s post (403) and leaves it unchanged', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    const post = await newPost(app, ada.token, 'ada only');

    const edit = await request(app).patch(`/api/v1/posts/${post.id}`).set(bearer(grace.token)).send({ content: 'hacked' });
    expect(edit.status).toBe(403);
    expect(edit.body.error.code).toBe('FORBIDDEN');
    expect((await request(app).delete(`/api/v1/posts/${post.id}`).set(bearer(grace.token))).status).toBe(403);

    const still = await request(app).get(`/api/v1/posts/${post.id}`).set(bearer(ada.token));
    expect(still.body.data).toMatchObject({ content: 'ada only', isEdited: false });
  });

  it('ignores an author id sent in the body: the post always belongs to the signed-in user', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    const response = await request(app).post('/api/v1/posts').set(bearer(grace.token)).send({ content: 'x', authorId: ada.username });
    expect(response.status).toBe(422);
  });

  it('forbids editing or deleting another user\'s comment, even by the post owner', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    const post = await newPost(app, ada.token);
    const comment = await request(app).post(`/api/v1/posts/${post.id}/comments`).set(bearer(grace.token)).send({ content: 'grace' });
    const commentId = comment.body.data.comment.id as string;

    expect((await request(app).patch(`/api/v1/comments/${commentId}`).set(bearer(ada.token)).send({ content: 'x' })).status).toBe(403);
    expect((await request(app).delete(`/api/v1/comments/${commentId}`).set(bearer(ada.token))).status).toBe(403);

    const list = await request(app).get(`/api/v1/posts/${post.id}/comments`).set(bearer(ada.token));
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0]).toMatchObject({ content: 'grace', isMine: false });
  });

  it('keeps likes per user: one user can neither add nor remove another\'s like', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    const post = await newPost(app, ada.token);

    const liked = await request(app).put(`/api/v1/posts/${post.id}/like`).set(bearer(grace.token));
    expect(liked.body.data).toMatchObject({ likeCount: 1, likedByViewer: true });
    const duplicate = await request(app).put(`/api/v1/posts/${post.id}/like`).set(bearer(grace.token));
    expect(duplicate.body.data).toMatchObject({ likeCount: 1 });

    const adaUnlike = await request(app).delete(`/api/v1/posts/${post.id}/like`).set(bearer(ada.token));
    expect(adaUnlike.body.data).toMatchObject({ likeCount: 1, likedByViewer: false });
    const adaView = await request(app).get(`/api/v1/posts/${post.id}`).set(bearer(ada.token));
    expect(adaView.body.data).toMatchObject({ likeCount: 1, likedByViewer: false });
    const graceView = await request(app).get(`/api/v1/posts/${post.id}`).set(bearer(grace.token));
    expect(graceView.body.data).toMatchObject({ likeCount: 1, likedByViewer: true });
  });
});

describe('comments', () => {
  it('creates, lists, edits and deletes with counts staying in sync', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const post = await newPost(app, token);

    const created = await request(app).post(`/api/v1/posts/${post.id}/comments`).set(bearer(token)).send({ content: ' first ' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ commentCount: 1, comment: { content: 'first', isMine: true, isEdited: false } });
    const id = created.body.data.comment.id as string;

    expect((await request(app).get(`/api/v1/posts/${post.id}`).set(bearer(token))).body.data.commentCount).toBe(1);

    const edited = await request(app).patch(`/api/v1/comments/${id}`).set(bearer(token)).send({ content: 'first (edited)' });
    expect(edited.body.data).toMatchObject({ content: 'first (edited)', isEdited: true });

    const removed = await request(app).delete(`/api/v1/comments/${id}`).set(bearer(token));
    expect(removed.status).toBe(200);
    expect(removed.body.data).toEqual({ postId: post.id, commentCount: 0 });
  });

  it('validates comment bodies and unknown posts/comments', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const post = await newPost(app, token);
    for (const content of ['', '  ', 'a'.repeat(1001)]) {
      expect((await request(app).post(`/api/v1/posts/${post.id}/comments`).set(bearer(token)).send({ content })).status).toBe(422);
    }
    expect((await request(app).post(`/api/v1/posts/${MISSING}/comments`).set(bearer(token)).send({ content: 'x' })).status).toBe(404);
    expect((await request(app).get(`/api/v1/posts/${MISSING}/comments`).set(bearer(token))).status).toBe(404);
    expect((await request(app).patch(`/api/v1/comments/${MISSING}`).set(bearer(token)).send({ content: 'x' })).status).toBe(404);
    expect((await request(app).delete('/api/v1/comments/not-a-uuid').set(bearer(token))).status).toBe(422);
  });

  it('removes comments together with a deleted post', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const post = await newPost(app, token);
    await request(app).post(`/api/v1/posts/${post.id}/comments`).set(bearer(token)).send({ content: 'c' });
    await request(app).delete(`/api/v1/posts/${post.id}`).set(bearer(token));
    expect((await request(app).get(`/api/v1/posts/${post.id}/comments`).set(bearer(token))).status).toBe(404);
  });
});

describe('post images over HTTP', () => {
  const upload = (app: App, token: string, bytes: Uint8Array, type = 'image/jpeg') =>
    request(app).post('/api/v1/post-images').set(bearer(token)).set('Content-Type', type).send(toBuffer(bytes));

  it('requires sign-in to upload or discard', async () => {
    const app = build();
    expect((await request(app).post('/api/v1/post-images').set('Content-Type', 'image/jpeg').send(toBuffer(JPEG()))).status).toBe(401);
    expect((await request(app).delete(`/api/v1/post-images/${MISSING}`)).status).toBe(401);
  });

  it('stores a valid image and returns only its id, type and size, never bytes or a path', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const response = await upload(app, token, PNG(100), 'image/png');
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ data: { id: expect.any(String), contentType: 'image/png', sizeBytes: 100 } });
    expect(response.headers['cache-control']).toContain('no-store');
  });

  it('rejects unsupported, mislabelled and non-image uploads (415)', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    expect((await upload(app, token, GIF(), 'image/gif')).status).toBe(415);
    expect((await upload(app, token, SVG(), 'image/svg+xml')).status).toBe(415);
    expect((await upload(app, token, HTML(), 'text/html')).status).toBe(415);
    expect((await upload(app, token, PNG(), 'image/jpeg')).status).toBe(415);
    const json = await request(app).post('/api/v1/post-images').set(bearer(token)).send({ not: 'an image' });
    expect(json.status).toBe(415);
  });

  it('rejects an image over 2 MB (413) without storing it', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const response = await upload(app, token, JPEG(2 * 1024 * 1024 + 1));
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('creates a post with images, serves them through the signed link, and rejects tampered links', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const id = (await upload(app, token, JPEG(80))).body.data.id as string;
    const created = await request(app).post('/api/v1/posts').set(bearer(token)).send({ content: '', imageIds: [id] });
    expect(created.status).toBe(201);
    const image = created.body.data.images[0] as { id: string; url: string };
    expect(image.id).toBe(id);

    const served = await request(app).get(image.url).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/jpeg');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(served.headers['content-security-policy']).toContain("default-src 'none'");
    expect((served.body as Buffer).length).toBe(80);

    const url = new URL(image.url, 'http://x');
    const badSig = `${url.pathname}?e=${url.searchParams.get('e')}&s=${'A'.repeat(43)}`;
    const noSig = url.pathname;
    const expired = `${url.pathname}?e=1&s=${url.searchParams.get('s')}`;
    for (const bad of [badSig, noSig, expired]) {
      const response = await request(app).get(bad);
      expect(response.status, bad).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    }
  });

  it('answers 404 for a valid link whose post was deleted', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const id = (await upload(app, token, JPEG())).body.data.id as string;
    const created = await request(app).post('/api/v1/posts').set(bearer(token)).send({ content: 'x', imageIds: [id] });
    const { url } = created.body.data.images[0] as { url: string };
    expect((await request(app).get(url)).status).toBe(200);
    expect((await request(app).delete(`/api/v1/posts/${created.body.data.id}`).set(bearer(token))).status).toBe(204);
    expect((await request(app).get(url)).status).toBe(404);
  });

  it('will not attach another user\'s upload or reuse an attached image (422)', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    const id = (await upload(app, ada.token, JPEG())).body.data.id as string;

    const stolen = await request(app).post('/api/v1/posts').set(bearer(grace.token)).send({ content: 'mine now', imageIds: [id] });
    expect(stolen.status).toBe(422);
    expect(stolen.body.error.details[0].field).toBe('body.imageIds');

    expect((await request(app).post('/api/v1/posts').set(bearer(ada.token)).send({ content: 'ok', imageIds: [id] })).status).toBe(201);
    const reuse = await request(app).post('/api/v1/posts').set(bearer(ada.token)).send({ content: 'again', imageIds: [id] });
    expect(reuse.status).toBe(422);
  });

  it('validates the request: empty post, five images, duplicates, bad ids', async () => {
    const app = build();
    const { token } = await signUp(app, 'Ada', 'Lovelace');
    const send = (body: object) => request(app).post('/api/v1/posts').set(bearer(token)).send(body);
    expect((await send({ content: '' })).status).toBe(422);
    expect((await send({ content: 'x', imageIds: [MISSING, MISSING] })).status).toBe(422);
    expect((await send({ content: 'x', imageIds: ['nope'] })).status).toBe(422);
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) ids.push((await upload(app, token, JPEG())).body.data.id as string);
    expect((await send({ content: 'x', imageIds: ids })).status).toBe(422);
  });

  it('edits images through PATCH: keeps them when omitted, replaces when given, forbids other users', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    const first = (await upload(app, ada.token, JPEG())).body.data.id as string;
    const created = await request(app).post('/api/v1/posts').set(bearer(ada.token)).send({ content: 'x', imageIds: [first] });
    const postId = created.body.data.id as string;

    const textOnly = await request(app).patch(`/api/v1/posts/${postId}`).set(bearer(ada.token)).send({ content: 'y' });
    expect(textOnly.status).toBe(200);
    expect(textOnly.body.data.images.map((i: { id: string }) => i.id)).toEqual([first]);

    const second = (await upload(app, ada.token, WEBP(), 'image/webp')).body.data.id as string;
    const swapped = await request(app).patch(`/api/v1/posts/${postId}`).set(bearer(ada.token)).send({ content: 'y', imageIds: [second] });
    expect(swapped.body.data.images.map((i: { id: string }) => i.id)).toEqual([second]);

    const foreign = await request(app).patch(`/api/v1/posts/${postId}`).set(bearer(grace.token)).send({ content: 'y', imageIds: [] });
    expect(foreign.status).toBe(403);
  });

  it('lets the owner discard an unattached upload, hides others\' uploads (404) and refuses attached ones (409)', async () => {
    const app = build();
    const ada = await signUp(app, 'Ada', 'Lovelace');
    const grace = await signUp(app, 'Grace', 'Hopper');
    const loose = (await upload(app, ada.token, JPEG())).body.data.id as string;
    expect((await request(app).delete(`/api/v1/post-images/${loose}`).set(bearer(grace.token))).status).toBe(404);
    expect((await request(app).delete(`/api/v1/post-images/${loose}`).set(bearer(ada.token))).status).toBe(204);
    expect((await request(app).delete(`/api/v1/post-images/${loose}`).set(bearer(ada.token))).status).toBe(404);

    const attached = (await upload(app, ada.token, JPEG())).body.data.id as string;
    await request(app).post('/api/v1/posts').set(bearer(ada.token)).send({ content: 'x', imageIds: [attached] });
    expect((await request(app).delete(`/api/v1/post-images/${attached}`).set(bearer(ada.token))).status).toBe(409);
  });

  it('includes images in the feed and the profile post list', async () => {
    const app = build();
    const { token, username } = await signUp(app, 'Ada', 'Lovelace');
    const id = (await upload(app, token, JPEG())).body.data.id as string;
    await request(app).post('/api/v1/posts').set(bearer(token)).send({ content: 'pic', imageIds: [id] });
    const feed = await request(app).get('/api/v1/posts/feed').set(bearer(token));
    expect(feed.body.data.items[0].images[0].id).toBe(id);
    const profile = await request(app).get(`/api/v1/users/${username}/posts`).set(bearer(token));
    expect(profile.body.data.items[0].images[0].id).toBe(id);
  });
});
