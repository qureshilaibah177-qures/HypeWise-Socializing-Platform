import { describe, expect, it } from 'vitest';
import { createContentServicesFrom } from '../src/services/createContentServices.js';
import { ImageUrlSigner } from '../src/services/imageUrlSigner.js';
import { decodeCursor, encodeCursor } from '../src/utils/cursor.js';
import { AppError } from '../src/utils/errors.js';
import { InMemoryContent } from './helpers/inMemoryContent.js';
import { InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';

async function setup() {
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const store = new InMemoryContent(profiles, follows);
  const content = createContentServicesFrom(store, store.comments, profiles, store.images, new ImageUrlSigner('unit-test-secret-unit-test-secret-1234'));

  const make = (firstName: string, lastName: string, username: string) =>
    users.create({ email: `${username}@example.com`, username, passwordHash: 'fake-hash:secret', firstName, lastName });
  const ada = await make('Ada', 'Lovelace', 'ada-lovelace');
  const grace = await make('Grace', 'Hopper', 'grace-hopper');
  const alan = await make('Alan', 'Turing', 'alan-turing');
  return { users, follows, store, ...content, ada, grace, alan };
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

describe('creating posts', () => {
  it('stores the post with the author as the signed-in user, unedited, with zero counts', async () => {
    const { posts, ada } = await setup();
    const post = await posts.create(ada.id, 'Hello campus');
    expect(post).toMatchObject({ content: 'Hello campus', isEdited: false, isMine: true, likeCount: 0, commentCount: 0, likedByViewer: false });
    expect(post.author).toMatchObject({ id: ada.id, username: 'ada-lovelace' });
    expect(post.createdAt).toBe(post.updatedAt);
  });

  it('never exposes email or password data of the author', async () => {
    const { posts, ada } = await setup();
    const json = JSON.stringify(await posts.create(ada.id, 'x'));
    expect(json).not.toContain('example.com');
    expect(json).not.toContain('fake-hash');
  });
});

describe('the feed', () => {
  it('shows the user their own posts even with no follows (empty graph)', async () => {
    const { posts, ada } = await setup();
    await posts.create(ada.id, 'mine');
    const page = await posts.feed(ada.id, undefined, 10);
    expect(page.items.map((p) => p.content)).toEqual(['mine']);
  });

  it('is empty for a user with no posts and no follows', async () => {
    const { posts, ada } = await setup();
    expect(await posts.feed(ada.id, undefined, 10)).toEqual({ items: [], nextCursor: null });
  });

  it('includes followed users and excludes everyone else; newest first', async () => {
    const { posts, follows, ada, grace, alan } = await setup();
    await follows.follow(ada.id, grace.id);
    await posts.create(grace.id, 'grace 1');
    await posts.create(alan.id, 'alan (not followed)');
    await posts.create(ada.id, 'ada 1');
    await posts.create(grace.id, 'grace 2');
    const page = await posts.feed(ada.id, undefined, 10);
    expect(page.items.map((p) => p.content)).toEqual(['grace 2', 'ada 1', 'grace 1']);
  });

  it('stops showing a user after unfollowing, but keeps own posts', async () => {
    const { posts, follows, ada, grace } = await setup();
    await follows.follow(ada.id, grace.id);
    await posts.create(grace.id, 'g');
    await posts.create(ada.id, 'a');
    await follows.unfollow(ada.id, grace.id);
    expect((await posts.feed(ada.id, undefined, 10)).items.map((p) => p.content)).toEqual(['a']);
  });

  it('paginates with a cursor without duplicates or gaps', async () => {
    const { posts, ada } = await setup();
    for (let i = 1; i <= 7; i += 1) await posts.create(ada.id, `post ${i}`);
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await posts.feed(ada.id, cursor, 3);
      seen.push(...page.items.map((p) => p.content));
      cursor = page.nextCursor ?? undefined;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual(['post 7', 'post 6', 'post 5', 'post 4', 'post 3', 'post 2', 'post 1']);
  });

  it('is not disturbed by a post created between page loads (no duplicates)', async () => {
    const { posts, ada } = await setup();
    for (let i = 1; i <= 4; i += 1) await posts.create(ada.id, `p${i}`);
    const first = await posts.feed(ada.id, undefined, 2);
    await posts.create(ada.id, 'late');
    const second = await posts.feed(ada.id, first.nextCursor ?? undefined, 2);
    expect(second.items.map((p) => p.content)).toEqual(['p2', 'p1']);
  });

  it('rejects a malformed cursor with a validation error', async () => {
    const { posts, ada } = await setup();
    expect((await rejection(posts.feed(ada.id, 'not-a-cursor!!', 10))).status).toBe(422);
    expect((await rejection(posts.feed(ada.id, Buffer.from('abc.def').toString('base64url'), 10))).status).toBe(422);
  });

  it('hides posts of deactivated authors', async () => {
    const { posts, users, ada, grace } = await setup();
    await posts.create(grace.id, 'g');
    users.users.get(grace.id)!.isActive = false;
    expect((await posts.feed(grace.id, undefined, 10)).items).toEqual([]);
    expect((await posts.feed(ada.id, undefined, 10)).items).toEqual([]);
  });
});

describe('profile posts', () => {
  it('lists a user\'s posts with a total, regardless of follow state', async () => {
    const { posts, ada, grace } = await setup();
    await posts.create(grace.id, 'one');
    await posts.create(grace.id, 'two');
    const page = await posts.byUsername(ada.id, 'grace-hopper', undefined, 1);
    expect(page.items.map((p) => p.content)).toEqual(['two']);
    expect(page.total).toBe(2);
    expect(page.nextCursor).not.toBeNull();
  });

  it('returns an empty list (total 0) for a user with no posts and 404 for an unknown user', async () => {
    const { posts, ada, alan } = await setup();
    expect(await posts.byUsername(ada.id, 'alan-turing', undefined, 10)).toEqual({ items: [], nextCursor: null, total: 0 });
    void alan;
    expect((await rejection(posts.byUsername(ada.id, 'nobody', undefined, 10))).status).toBe(404);
  });
});

describe('editing and deleting posts', () => {
  it('lets the author edit, marks the post as edited and keeps createdAt', async () => {
    const { posts, ada } = await setup();
    const created = await posts.create(ada.id, 'before');
    const edited = await posts.update(ada.id, created.id, 'after');
    expect(edited).toMatchObject({ content: 'after', isEdited: true, createdAt: created.createdAt });
    expect(edited.updatedAt).not.toBe(created.createdAt);
  });

  it('does not mark a post edited when the text is unchanged', async () => {
    const { posts, ada } = await setup();
    const created = await posts.create(ada.id, 'same');
    expect((await posts.update(ada.id, created.id, 'same')).isEdited).toBe(false);
  });

  it('rejects editing and deleting another user\'s post with 403 and leaves it untouched', async () => {
    const { posts, ada, grace } = await setup();
    const post = await posts.create(ada.id, 'ada only');
    expect((await rejection(posts.update(grace.id, post.id, 'hacked'))).status).toBe(403);
    expect((await rejection(posts.delete(grace.id, post.id))).status).toBe(403);
    expect(await posts.get(ada.id, post.id)).toMatchObject({ content: 'ada only', isEdited: false });
  });

  it('answers 404 for unknown posts', async () => {
    const { posts, ada } = await setup();
    const missing = '11111111-1111-4111-8111-111111111111';
    expect((await rejection(posts.get(ada.id, missing))).status).toBe(404);
    expect((await rejection(posts.update(ada.id, missing, 'x'))).status).toBe(404);
    expect((await rejection(posts.delete(ada.id, missing))).status).toBe(404);
  });

  it('removes a deleted post from the feed, the profile list and direct lookup, together with its likes and comments', async () => {
    const { posts, comments, store, ada, grace } = await setup();
    const post = await posts.create(ada.id, 'bye');
    await posts.like(grace.id, post.id);
    await comments.create(grace.id, post.id, 'nice');
    await posts.delete(ada.id, post.id);

    expect((await posts.feed(ada.id, undefined, 10)).items).toEqual([]);
    expect((await posts.byUsername(grace.id, 'ada-lovelace', undefined, 10)).total).toBe(0);
    expect((await rejection(posts.get(ada.id, post.id))).status).toBe(404);
    expect((await rejection(comments.list(ada.id, post.id, undefined, 10))).status).toBe(404);
    expect(store.likeRows).toHaveLength(0);
    expect(store.commentRows.size).toBe(0);
  });
});

describe('likes', () => {
  it('likes once, ignores duplicates, and unlikes', async () => {
    const { posts, ada, grace } = await setup();
    const post = await posts.create(ada.id, 'p');
    const liked = await posts.like(grace.id, post.id);
    expect(liked).toMatchObject({ likeCount: 1, likedByViewer: true });
    expect(await posts.like(grace.id, post.id)).toMatchObject({ likeCount: 1, likedByViewer: true });
    expect(await posts.unlike(grace.id, post.id)).toMatchObject({ likeCount: 0, likedByViewer: false });
    expect(await posts.unlike(grace.id, post.id)).toMatchObject({ likeCount: 0, likedByViewer: false });
  });

  it('counts likes from several users and shows likedByViewer per viewer', async () => {
    const { posts, ada, grace, alan } = await setup();
    const post = await posts.create(ada.id, 'p');
    await posts.like(grace.id, post.id);
    await posts.like(alan.id, post.id);
    expect(await posts.get(ada.id, post.id)).toMatchObject({ likeCount: 2, likedByViewer: false });
    expect(await posts.get(grace.id, post.id)).toMatchObject({ likeCount: 2, likedByViewer: true });
  });

  it('lets a user like their own post', async () => {
    const { posts, ada } = await setup();
    const post = await posts.create(ada.id, 'p');
    expect(await posts.like(ada.id, post.id)).toMatchObject({ likeCount: 1, likedByViewer: true });
  });

  it('cannot affect another user\'s like: unliking only removes the caller\'s own like', async () => {
    const { posts, ada, grace, alan } = await setup();
    const post = await posts.create(ada.id, 'p');
    await posts.like(grace.id, post.id);
    const result = await posts.unlike(alan.id, post.id); // alan never liked it
    expect(result).toMatchObject({ likeCount: 1, likedByViewer: false });
    expect(await posts.get(grace.id, post.id)).toMatchObject({ likeCount: 1, likedByViewer: true });
  });

  it('answers 404 when liking or unliking a missing post', async () => {
    const { posts, ada } = await setup();
    const missing = '11111111-1111-4111-8111-111111111111';
    expect((await rejection(posts.like(ada.id, missing))).status).toBe(404);
    expect((await rejection(posts.unlike(ada.id, missing))).status).toBe(404);
  });
});

describe('comments', () => {
  it('creates a comment, returns the new count, and lists oldest first', async () => {
    const { posts, comments, ada, grace } = await setup();
    const post = await posts.create(ada.id, 'p');
    const first = await comments.create(grace.id, post.id, 'first');
    const second = await comments.create(ada.id, post.id, 'second');
    expect(first.commentCount).toBe(1);
    expect(second.commentCount).toBe(2);
    expect(first.comment).toMatchObject({ content: 'first', isMine: true, isEdited: false });
    const page = await comments.list(ada.id, post.id, undefined, 10);
    expect(page.items.map((c) => c.content)).toEqual(['first', 'second']);
    expect(page.items.map((c) => c.isMine)).toEqual([false, true]);
    expect((await posts.get(ada.id, post.id)).commentCount).toBe(2);
  });

  it('paginates comments forward without duplicates', async () => {
    const { posts, comments, ada } = await setup();
    const post = await posts.create(ada.id, 'p');
    for (let i = 1; i <= 5; i += 1) await comments.create(ada.id, post.id, `c${i}`);
    const a = await comments.list(ada.id, post.id, undefined, 2);
    const b = await comments.list(ada.id, post.id, a.nextCursor ?? undefined, 2);
    const c = await comments.list(ada.id, post.id, b.nextCursor ?? undefined, 2);
    expect([...a.items, ...b.items, ...c.items].map((x) => x.content)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
    expect(c.nextCursor).toBeNull();
  });

  it('answers 404 when commenting on or listing a missing post', async () => {
    const { comments, ada } = await setup();
    const missing = '11111111-1111-4111-8111-111111111111';
    expect((await rejection(comments.create(ada.id, missing, 'x'))).status).toBe(404);
    expect((await rejection(comments.list(ada.id, missing, undefined, 10))).status).toBe(404);
  });

  it('lets the author edit (marked edited) and delete; the count follows', async () => {
    const { posts, comments, ada, grace } = await setup();
    const post = await posts.create(ada.id, 'p');
    const { comment } = await comments.create(grace.id, post.id, 'typo');
    const edited = await comments.update(grace.id, comment.id, 'fixed');
    expect(edited).toMatchObject({ content: 'fixed', isEdited: true });
    expect(await comments.delete(grace.id, comment.id)).toEqual({ postId: post.id, commentCount: 0 });
    expect((await rejection(comments.update(grace.id, comment.id, 'again'))).status).toBe(404);
  });

  it('rejects editing or deleting someone else\'s comment with 403, including the post owner', async () => {
    const { posts, comments, ada, grace, alan } = await setup();
    const post = await posts.create(ada.id, 'p');
    const { comment } = await comments.create(grace.id, post.id, 'grace says');
    for (const intruder of [alan.id, ada.id]) {
      expect((await rejection(comments.update(intruder, comment.id, 'hacked'))).status).toBe(403);
      expect((await rejection(comments.delete(intruder, comment.id))).status).toBe(403);
    }
    expect((await comments.list(ada.id, post.id, undefined, 10)).items[0]).toMatchObject({ content: 'grace says', isEdited: false });
  });

  it('answers 404 for an unknown comment', async () => {
    const { comments, ada } = await setup();
    const missing = '11111111-1111-4111-8111-111111111111';
    expect((await rejection(comments.update(ada.id, missing, 'x'))).status).toBe(404);
    expect((await rejection(comments.delete(ada.id, missing))).status).toBe(404);
  });
});

describe('cursor helper', () => {
  it('round-trips and lower-cases the id', () => {
    const position = { createdAt: new Date(1_700_000_123_456), id: 'AAAAAAAA-1111-4111-8111-111111111111' };
    expect(decodeCursor(encodeCursor(position))).toEqual({ createdAt: position.createdAt, id: position.id.toLowerCase() });
  });
  it('treats missing as the first page and rejects junk', () => {
    expect(decodeCursor(undefined)).toBeNull();
    expect(decodeCursor('')).toBeNull();
    expect(() => decodeCursor('***')).toThrow(AppError);
    expect(() => decodeCursor(Buffer.from('12.not-a-uuid').toString('base64url'))).toThrow(AppError);
  });
});
