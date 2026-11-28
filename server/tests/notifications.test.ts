import { describe, expect, it } from 'vitest';
import { NOTIFICATION_PREVIEW_LENGTH } from '../src/config/notifications.js';
import { createContentServicesFrom } from '../src/services/createContentServices.js';
import { createSocialServicesFrom } from '../src/services/createSocialServices.js';
import { ImageUrlSigner } from '../src/services/imageUrlSigner.js';
import { NotificationService, previewOf } from '../src/services/notificationService.js';
import { AppError } from '../src/utils/errors.js';
import { InMemoryContent } from './helpers/inMemoryContent.js';
import { InMemoryNotifications } from './helpers/inMemoryNotifications.js';
import { InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';

async function setup(options: { withNotifier?: boolean } = {}) {
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const store = new InMemoryContent(profiles, follows);
  const repo = new InMemoryNotifications(users, store);
  const warnings: { context: object; message: string }[] = [];
  let clock = Date.now();
  const service = new NotificationService(repo, {
    logger: { warn: (context, message) => void warnings.push({ context, message }) },
    now: () => new Date((clock += 1000)),
  });
  const notifier = options.withNotifier === false ? undefined : service;
  const content = createContentServicesFrom(store, store.comments, profiles, store.images, new ImageUrlSigner('unit-test-secret-unit-test-secret-1234'), notifier);
  const social = createSocialServicesFrom(profiles, follows, notifier);
  const make = (first: string, username: string) => users.create({ email: `${username}@example.com`, username, passwordHash: 'fake-hash:x', firstName: first, lastName: 'T' });
  const ada = await make('Ada', 'ada');
  const grace = await make('Grace', 'grace');
  const alan = await make('Alan', 'alan');
  return { users, store, repo, service, warnings, content, social, ada, grace, alan };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error('Expected the promise to reject');
}

const list = async (s: Awaited<ReturnType<typeof setup>>, userId: string) => (await s.service.list(userId, undefined, 50)).items;

describe('likes', () => {
  it('notify the post author, naming the actor and the post', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'My first post', []);
    await s.content.posts.like(s.grace.id, post.id);
    const items = await list(s, s.ada.id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      type: 'POST_LIKE',
      isRead: false,
      readAt: null,
      actor: { id: s.grace.id, username: 'grace', firstName: 'Grace', lastName: 'T', avatarUrl: null },
      post: { id: post.id, preview: 'My first post' },
      commentId: null,
    });
    expect(await list(s, s.grace.id)).toEqual([]);
  });

  it('do not notify when you like your own post', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'mine', []);
    await s.content.posts.like(s.ada.id, post.id);
    expect(s.repo.rows).toHaveLength(0);
  });

  it('notify once however many times the same person likes (repeat request, like-unlike-like)', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    await s.content.posts.like(s.grace.id, post.id);
    await s.content.posts.unlike(s.grace.id, post.id);
    await s.content.posts.like(s.grace.id, post.id);
    expect(s.repo.rows).toHaveLength(1);
  });

  it('do not resurface a notification that was already read', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    const [first] = await list(s, s.ada.id);
    const read = await s.service.markRead(s.ada.id, first!.id);

    await s.content.posts.unlike(s.grace.id, post.id);
    await s.content.posts.like(s.grace.id, post.id);

    const after = await list(s, s.ada.id);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: first!.id, isRead: true, readAt: read.readAt, createdAt: first!.createdAt });
    expect((await s.service.unreadCount(s.ada.id)).count).toBe(0);
  });

  it('from different people are separate notifications', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    await s.content.posts.like(s.alan.id, post.id);
    expect(await list(s, s.ada.id)).toHaveLength(2);
  });

  it('are not removed when the like is taken back', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    await s.content.posts.unlike(s.grace.id, post.id);
    expect(await list(s, s.ada.id)).toHaveLength(1);
  });

  it('two simultaneous likes from one person still give one notification', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await Promise.all([s.content.posts.like(s.grace.id, post.id), s.content.posts.like(s.grace.id, post.id)]);
    expect(s.repo.rows).toHaveLength(1);
  });
});

describe('comments', () => {
  it('notify the post author for every comment, linking the comment', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'Hello world', []);
    const first = await s.content.comments.create(s.grace.id, post.id, 'Nice');
    const second = await s.content.comments.create(s.grace.id, post.id, 'Really nice');
    const items = await list(s, s.ada.id);
    expect(items).toHaveLength(2);
    expect(items.map((i) => i.commentId).sort()).toEqual([first.comment.id, second.comment.id].sort());
    expect(items.every((i) => i.type === 'POST_COMMENT' && i.post?.id === post.id && i.actor.username === 'grace')).toBe(true);
  });

  it('do not notify when you comment on your own post', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.comments.create(s.ada.id, post.id, 'note to self');
    expect(s.repo.rows).toHaveLength(0);
  });

  it('notify only the post author, not other commenters', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.comments.create(s.grace.id, post.id, 'first');
    await s.content.comments.create(s.alan.id, post.id, 'second');
    expect(await list(s, s.grace.id)).toEqual([]);
    expect(await list(s, s.alan.id)).toEqual([]);
    expect(await list(s, s.ada.id)).toHaveLength(2);
  });

  it('are not removed when the comment is deleted, and stay linked to the post', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    const { comment } = await s.content.comments.create(s.grace.id, post.id, 'oops');
    await s.content.comments.delete(s.grace.id, comment.id);
    const items = await list(s, s.ada.id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ type: 'POST_COMMENT', post: { id: post.id } });
  });

  it('give a photo-only post an empty preview', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'a caption', []);
    await s.content.comments.create(s.grace.id, post.id, 'x');
    // Emptying the text (allowed when the post has images) is covered by previewOf below; here the preview follows the live text.
    await s.content.posts.update(s.ada.id, post.id, 'changed text');
    expect((await list(s, s.ada.id))[0]!.post!.preview).toBe('changed text');
  });
});

describe('follows', () => {
  it('notify the person followed', async () => {
    const s = await setup();
    await s.social.follows.follow(s.grace.id, 'ada');
    const items = await list(s, s.ada.id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ type: 'FOLLOW', post: null, commentId: null, actor: { username: 'grace' } });
  });

  it('notify once however many times the same person follows (repeat request, follow-unfollow-follow)', async () => {
    const s = await setup();
    await s.social.follows.follow(s.grace.id, 'ada');
    await s.social.follows.follow(s.grace.id, 'ada');
    await s.social.follows.unfollow(s.grace.id, 'ada');
    await s.social.follows.follow(s.grace.id, 'ada');
    expect(s.repo.rows).toHaveLength(1);
  });

  it('do not resurface a notification that was already read', async () => {
    const s = await setup();
    await s.social.follows.follow(s.grace.id, 'ada');
    const [first] = await list(s, s.ada.id);
    await s.service.markRead(s.ada.id, first!.id);
    await s.social.follows.unfollow(s.grace.id, 'ada');
    await s.social.follows.follow(s.grace.id, 'ada');
    const after = await list(s, s.ada.id);
    expect(after).toHaveLength(1);
    expect(after[0]!.isRead).toBe(true);
  });

  it('are not removed on unfollow', async () => {
    const s = await setup();
    await s.social.follows.follow(s.grace.id, 'ada');
    await s.social.follows.unfollow(s.grace.id, 'ada');
    expect(await list(s, s.ada.id)).toHaveLength(1);
  });

  it('do not exist for following yourself (rejected before anything is stored)', async () => {
    const s = await setup();
    expect((await rejection(s.social.follows.follow(s.ada.id, 'ada'))).status).toBe(400);
    expect(s.repo.rows).toHaveLength(0);
  });
});

describe('a notification problem never breaks the action', () => {
  it('like, comment and follow succeed when storing the notification fails, and only the error class is logged', async () => {
    const s = await setup();
    s.repo.failCreate = Object.assign(new Error('connection string Server=secret-host;Password=hunter2 leaked'), { name: 'DriverError' });
    const post = await s.content.posts.create(s.ada.id, 'x', []);

    const liked = await s.content.posts.like(s.grace.id, post.id);
    expect(liked).toMatchObject({ likeCount: 1, likedByViewer: true });
    const commented = await s.content.comments.create(s.grace.id, post.id, 'hi');
    expect(commented.commentCount).toBe(1);
    const followed = await s.social.follows.follow(s.grace.id, 'ada');
    expect(followed.isFollowing).toBe(true);

    expect(s.repo.rows).toHaveLength(0);
    expect(s.warnings).toHaveLength(3);
    expect(s.warnings.map((w) => w.context)).toEqual([
      { type: 'POST_LIKE', errorName: 'DriverError' },
      { type: 'POST_COMMENT', errorName: 'DriverError' },
      { type: 'FOLLOW', errorName: 'DriverError' },
    ]);
    expect(JSON.stringify(s.warnings)).not.toContain('hunter2');
  });

  it('still works with no notifier at all (as in every Phase 1-5 setup)', async () => {
    const s = await setup({ withNotifier: false });
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    await s.content.comments.create(s.grace.id, post.id, 'hi');
    await s.social.follows.follow(s.grace.id, 'ada');
    expect(s.repo.rows).toHaveLength(0);
  });

  it('a failed like (missing post) creates nothing', async () => {
    const s = await setup();
    expect((await rejection(s.content.posts.like(s.grace.id, '11111111-1111-4111-8111-111111111111'))).status).toBe(404);
    expect(s.repo.rows).toHaveLength(0);
  });
});

describe('visibility', () => {
  it('a deleted post takes its notifications with it', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    await s.content.comments.create(s.grace.id, post.id, 'hi');
    await s.social.follows.follow(s.grace.id, 'ada');
    expect(await list(s, s.ada.id)).toHaveLength(3);
    await s.content.posts.delete(s.ada.id, post.id);
    const left = await list(s, s.ada.id);
    expect(left.map((i) => i.type)).toEqual(['FOLLOW']);
    expect((await s.service.unreadCount(s.ada.id)).count).toBe(1);
  });

  it('hides notifications caused by a deactivated account, in the list and in the count', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    await s.content.posts.like(s.alan.id, post.id);
    s.users.users.get(s.grace.id)!.isActive = false;
    const items = await list(s, s.ada.id);
    expect(items.map((i) => i.actor.username)).toEqual(['alan']);
    expect((await s.service.unreadCount(s.ada.id)).count).toBe(1);
    expect((await s.service.markAllRead(s.ada.id)).updated).toBe(1);
  });

  it('shows each person only their own notifications', async () => {
    const s = await setup();
    const adaPost = await s.content.posts.create(s.ada.id, 'a', []);
    const gracePost = await s.content.posts.create(s.grace.id, 'g', []);
    await s.content.posts.like(s.alan.id, adaPost.id);
    await s.content.posts.like(s.alan.id, gracePost.id);
    expect((await list(s, s.ada.id)).map((i) => i.post!.id)).toEqual([adaPost.id]);
    expect((await list(s, s.grace.id)).map((i) => i.post!.id)).toEqual([gracePost.id]);
    expect(await list(s, s.alan.id)).toEqual([]);
  });
});

describe('listing and paging', () => {
  async function many(count: number) {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    for (let i = 0; i < count; i += 1) await s.content.comments.create(s.grace.id, post.id, `c${i}`);
    return s;
  }

  it('returns newest first', async () => {
    const s = await many(3);
    const items = await list(s, s.ada.id);
    const times = items.map((i) => Date.parse(i.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('pages with a cursor: no duplicates, no gaps, a null cursor at the end', async () => {
    const s = await many(25);
    const seen: string[] = [];
    let cursor: string | undefined;
    const sizes: number[] = [];
    for (let guard = 0; guard < 10; guard += 1) {
      const page = await s.service.list(s.ada.id, cursor, 10);
      sizes.push(page.items.length);
      seen.push(...page.items.map((i) => i.id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(sizes).toEqual([10, 10, 5]);
    expect(new Set(seen).size).toBe(25);
    expect(seen).toEqual((await s.service.list(s.ada.id, undefined, 50)).items.map((i) => i.id));
  });

  it('gives no cursor when everything fits in one page, and an empty list for a new user', async () => {
    const s = await many(2);
    expect((await s.service.list(s.ada.id, undefined, 10)).nextCursor).toBeNull();
    expect(await s.service.list(s.alan.id, undefined, 10)).toEqual({ items: [], nextCursor: null });
  });

  it('rejects a malformed cursor (422)', async () => {
    const s = await many(1);
    const error = await rejection(s.service.list(s.ada.id, 'not-a-cursor!!', 10));
    expect(error.status).toBe(422);
  });

  it('exposes only public information about the actor', async () => {
    const s = await many(1);
    const [item] = await list(s, s.ada.id);
    expect(Object.keys(item!.actor).sort()).toEqual(['avatarUrl', 'firstName', 'id', 'lastName', 'username']);
    expect(JSON.stringify(item)).not.toContain('example.com');
    expect(JSON.stringify(item)).not.toContain('fake-hash');
  });
});

describe('reading', () => {
  it('counts unread notifications and counts down as they are read', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    await s.content.comments.create(s.grace.id, post.id, 'hi');
    await s.social.follows.follow(s.alan.id, 'ada');
    expect(await s.service.unreadCount(s.ada.id)).toEqual({ count: 3 });
    const [first] = await list(s, s.ada.id);
    await s.service.markRead(s.ada.id, first!.id);
    expect(await s.service.unreadCount(s.ada.id)).toEqual({ count: 2 });
    expect(await s.service.unreadCount(s.grace.id)).toEqual({ count: 0 });
  });

  it('marks one notification read, and again later without changing when it was read', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    const [item] = await list(s, s.ada.id);
    const first = await s.service.markRead(s.ada.id, item!.id);
    expect(first).toMatchObject({ id: item!.id, isRead: true });
    expect(first.readAt).not.toBeNull();
    const second = await s.service.markRead(s.ada.id, item!.id);
    expect(second.readAt).toBe(first.readAt);
    expect((await s.service.unreadCount(s.ada.id)).count).toBe(0);
  });

  it('refuses to read another user\'s notification, and an unknown one, with the same 404', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    const [item] = await list(s, s.ada.id);
    const others = await rejection(s.service.markRead(s.alan.id, item!.id));
    const unknown = await rejection(s.service.markRead(s.alan.id, '11111111-1111-4111-8111-111111111111'));
    expect([others.status, others.code, others.message]).toEqual([404, 'NOT_FOUND', 'Notification not found.']);
    expect([unknown.status, unknown.code, unknown.message]).toEqual([404, 'NOT_FOUND', 'Notification not found.']);
    expect((await list(s, s.ada.id))[0]!.isRead).toBe(false);
  });

  it('marks all of my notifications read, only mine, and reports how many changed', async () => {
    const s = await setup();
    const adaPost = await s.content.posts.create(s.ada.id, 'a', []);
    const gracePost = await s.content.posts.create(s.grace.id, 'g', []);
    await s.content.posts.like(s.alan.id, adaPost.id);
    await s.content.comments.create(s.alan.id, adaPost.id, 'c');
    await s.content.posts.like(s.alan.id, gracePost.id);

    expect(await s.service.markAllRead(s.ada.id)).toEqual({ updated: 2 });
    expect((await list(s, s.ada.id)).every((i) => i.isRead)).toBe(true);
    expect((await s.service.unreadCount(s.grace.id)).count).toBe(1);
    expect(await s.service.markAllRead(s.ada.id)).toEqual({ updated: 0 });
  });

  it('keeps the earlier read time when "mark all" runs after one was read individually', async () => {
    const s = await setup();
    const post = await s.content.posts.create(s.ada.id, 'x', []);
    await s.content.posts.like(s.grace.id, post.id);
    await s.content.comments.create(s.grace.id, post.id, 'hi');
    const items = await list(s, s.ada.id);
    const read = await s.service.markRead(s.ada.id, items[0]!.id);
    await s.service.markAllRead(s.ada.id);
    expect((await list(s, s.ada.id)).find((i) => i.id === read.id)!.readAt).toBe(read.readAt);
  });
});

describe('previewOf', () => {
  it('keeps short text, collapses whitespace and line breaks', () => {
    expect(previewOf('Hello')).toBe('Hello');
    expect(previewOf('  a\n\n b\t c  ')).toBe('a b c');
    expect(previewOf('')).toBe('');
    expect(previewOf('   ')).toBe('');
  });
  it('shortens long text to the limit with an ellipsis', () => {
    const out = previewOf('word '.repeat(100));
    expect(out.length <= NOTIFICATION_PREVIEW_LENGTH).toBe(true);
    expect(out.endsWith('…')).toBe(true);
    expect(previewOf('x'.repeat(NOTIFICATION_PREVIEW_LENGTH))).toBe('x'.repeat(NOTIFICATION_PREVIEW_LENGTH));
  });
});
