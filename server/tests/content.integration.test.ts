import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InvalidImagesError } from '../src/repositories/contentTypes.js';

/**
 * Phases 4 and 5 against a REAL SQL Server, only when TEST_DATABASE_URL is set (a dedicated database that already has
 * every migration applied: `npx prisma migrate deploy` with DATABASE_URL pointing at it).
 * Without it the suite is skipped, which is not a pass: it means posts, likes and comments were NOT exercised
 * against the database. Every row it creates is removed again, and it never touches other data.
 */
const url = process.env['TEST_DATABASE_URL'];

describe.skipIf(!url)('Posts, likes and comments against SQL Server', () => {
  type Db = Awaited<ReturnType<typeof import('../src/db/prisma.js').createDatabaseClient>>;
  let database: Db;
  let users: import('../src/repositories/prismaUserRepository.js').PrismaUserRepository;
  let posts: import('../src/repositories/prismaPostRepository.js').PrismaPostRepository;
  let comments: import('../src/repositories/prismaCommentRepository.js').PrismaCommentRepository;
  let follows: import('../src/repositories/prismaFollowRepository.js').PrismaFollowRepository;
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const { createDatabaseClient } = await import('../src/db/prisma.js');
    const { PrismaUserRepository } = await import('../src/repositories/prismaUserRepository.js');
    const { PrismaPostRepository } = await import('../src/repositories/prismaPostRepository.js');
    const { PrismaCommentRepository } = await import('../src/repositories/prismaCommentRepository.js');
    const { PrismaFollowRepository } = await import('../src/repositories/prismaFollowRepository.js');
    database = createDatabaseClient(url!);
    users = new PrismaUserRepository(database);
    posts = new PrismaPostRepository(database);
    comments = new PrismaCommentRepository(database);
    follows = new PrismaFollowRepository(database);
  });

  afterAll(async () => {
    const mine = { endsWith: `${suffix}@example.test` };
    // Foreign keys to users are NoAction, so dependants go first (deleting a post also removes its likes and comments).
    await database.postImage.deleteMany({ where: { owner: { email: mine } } });
    await database.postLike.deleteMany({ where: { user: { email: mine } } });
    await database.comment.deleteMany({ where: { author: { email: mine } } });
    await database.post.deleteMany({ where: { author: { email: mine } } });
    await database.follow.deleteMany({ where: { OR: [{ follower: { email: mine } }, { following: { email: mine } }] } });
    await database.user.deleteMany({ where: { email: mine } });
    await database.$disconnect();
  });

  const newUser = async (tag: string) =>
    users.create({
      email: `${tag}.${suffix}@example.test`,
      username: `${tag}-${suffix}`,
      passwordHash: '$2b$04$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234',
      firstName: 'Test',
      lastName: 'User',
    });

  /** Pages through a feed or list to the end, returning every id in order. */
  async function collect(
    fetchPage: (after: { createdAt: Date; id: string } | null) => Promise<{ items: { id: string }[]; next: { createdAt: Date; id: string } | null }>,
  ): Promise<string[]> {
    const ids: string[] = [];
    let after: { createdAt: Date; id: string } | null = null;
    for (let guard = 0; guard < 50; guard += 1) {
      const page = await fetchPage(after);
      ids.push(...page.items.map((item) => item.id));
      if (!page.next) return ids;
      after = page.next;
    }
    throw new Error('Pagination did not terminate');
  }

  it('stores text exactly (newlines, accents, emoji, 2,000 characters) and sets createdAt equal to updatedAt', async () => {
    const author = await newUser('text');
    const content = 'Line one\n\nZürich café \u{1F680} 李雷';
    const post = await posts.create(author.id, content, []);
    expect(post.content).toBe(content);
    expect(post.createdAt.getTime()).toBe(post.updatedAt.getTime());
    expect(post).toMatchObject({ likeCount: 0, commentCount: 0, likedByViewer: false });

    const longest = await posts.create(author.id, 'a'.repeat(2000), []);
    expect((await posts.findById(longest.id, author.id))?.content).toHaveLength(2000);
    await expect(posts.create(author.id, 'a'.repeat(2001), [])).rejects.toThrow();
  });

  it('marks an edit by moving updatedAt past createdAt', async () => {
    const author = await newUser('edit');
    const post = await posts.create(author.id, 'before', []);
    await new Promise((resolve) => setTimeout(resolve, 15));
    const edited = await posts.update(post.id, 'after');
    expect(edited?.content).toBe('after');
    expect(edited!.updatedAt.getTime()).toBeGreaterThan(edited!.createdAt.getTime());
    expect(edited!.createdAt.getTime()).toBe(post.createdAt.getTime());
    expect(await posts.update(randomUUID(), 'x')).toBeNull();
  });

  it('feed: own posts always appear; followed users appear; others and unfollowed users do not', async () => {
    const [viewer, friend, stranger] = [await newUser('viewer'), await newUser('friend'), await newUser('stranger')];
    const mine = await posts.create(viewer.id, 'mine', []);
    const theirs = await posts.create(friend.id, 'friend', []);
    await posts.create(stranger.id, 'stranger', []);

    expect((await posts.feed(viewer.id, null, 50)).items.map((p) => p.id)).toEqual([mine.id]);

    await follows.follow(viewer.id, friend.id);
    // Order is covered by the paging test; two posts made back to back can share a millisecond, so compare as sets here.
    expect((await posts.feed(viewer.id, null, 50)).items.map((p) => p.id).sort()).toEqual([theirs.id, mine.id].sort());

    await follows.unfollow(viewer.id, friend.id);
    expect((await posts.feed(viewer.id, null, 50)).items.map((p) => p.id)).toEqual([mine.id]);
  });

  it('feed: hides posts of a deactivated author', async () => {
    const viewer = await newUser('viewer2');
    const author = await newUser('gone');
    await follows.follow(viewer.id, author.id);
    const post = await posts.create(author.id, 'soon hidden', []);
    expect((await posts.feed(viewer.id, null, 50)).items.map((p) => p.id)).toContain(post.id);

    await database.user.update({ where: { id: author.id }, data: { isActive: false } });
    expect((await posts.feed(viewer.id, null, 50)).items.map((p) => p.id)).not.toContain(post.id);
    expect(await posts.findById(post.id, viewer.id)).toBeNull();
    expect(await posts.countByAuthor(author.id)).toBe(0);
  });

  it('keyset paging is exact even when many posts share one timestamp (uniqueidentifier tie-break)', async () => {
    const author = await newUser('ties');
    const sameInstant = new Date(Date.UTC(2026, 0, 1, 12, 0, 0, 0));
    const created: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      const row = await database.post.create({ data: { authorId: author.id, content: `tie ${i}`, createdAt: sameInstant, updatedAt: sameInstant }, select: { id: true } });
      created.push(row.id);
    }
    const newest = await posts.create(author.id, 'newest', []);

    const viaFeed = await collect((after) => posts.feed(author.id, after, 3));
    const viaProfile = await collect((after) => posts.byAuthor(author.id, author.id, after, 2));

    for (const ids of [viaFeed, viaProfile]) {
      expect(ids[0]).toBe(newest.id);
      expect(new Set(ids).size).toBe(ids.length); // no duplicates
      expect([...ids].sort()).toEqual([newest.id, ...created].sort()); // no gaps
    }
    expect(await posts.countByAuthor(author.id)).toBe(8);
  });

  it('likes: one per user, duplicates reported, unlike removes only the caller\'s, missing post is detected', async () => {
    const [owner, fan, other] = [await newUser('owner'), await newUser('fan'), await newUser('other')];
    const post = await posts.create(owner.id, 'like me', []);

    expect(await posts.like(post.id, fan.id)).toBe('created');
    expect(await posts.like(post.id, fan.id)).toBe('exists');
    expect(await posts.like(post.id, other.id)).toBe('created');

    expect(await posts.findById(post.id, fan.id)).toMatchObject({ likeCount: 2, likedByViewer: true });
    expect(await posts.findById(post.id, owner.id)).toMatchObject({ likeCount: 2, likedByViewer: false });

    expect(await posts.unlike(post.id, fan.id)).toBe(true);
    expect(await posts.unlike(post.id, fan.id)).toBe(false);
    expect(await posts.findById(post.id, other.id)).toMatchObject({ likeCount: 1, likedByViewer: true });

    expect(await posts.like(randomUUID(), fan.id)).toBe('missing');
  });

  it('likes: two simultaneous requests from the same user create exactly one like', async () => {
    const [owner, fan] = [await newUser('owner2'), await newUser('fan2')];
    const post = await posts.create(owner.id, 'race', []);
    const results = await Promise.all([posts.like(post.id, fan.id), posts.like(post.id, fan.id)]);
    expect([...results].sort()).toEqual(['created', 'exists']);
    expect(await database.postLike.count({ where: { postId: post.id } })).toBe(1);
  });

  it('comments: create, edit, count, delete; a missing post is detected', async () => {
    const [owner, guest] = [await newUser('owner3'), await newUser('guest3')];
    const post = await posts.create(owner.id, 'discuss', []);

    const first = await comments.create(post.id, guest.id, 'first');
    expect(first).toMatchObject({ content: 'first', postId: post.id });
    expect(first!.createdAt.getTime()).toBe(first!.updatedAt.getTime());
    expect(await comments.create(randomUUID(), guest.id, 'orphan')).toBeNull();

    await new Promise((resolve) => setTimeout(resolve, 15));
    const edited = await comments.update(first!.id, 'first (edited)');
    expect(edited!.updatedAt.getTime()).toBeGreaterThan(edited!.createdAt.getTime());

    expect(await comments.count(post.id)).toBe(1);
    expect((await posts.findById(post.id, owner.id))?.commentCount).toBe(1);

    expect(await comments.delete(first!.id)).toBe(true);
    expect(await comments.delete(first!.id)).toBe(false);
    expect(await comments.count(post.id)).toBe(0);
  });

  it('comments: oldest first with exact keyset paging, including identical timestamps', async () => {
    const [owner, guest] = [await newUser('owner4'), await newUser('guest4')];
    const post = await posts.create(owner.id, 'thread', []);
    const sameInstant = new Date(Date.UTC(2026, 0, 2, 9, 0, 0, 0));
    const created: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const row = await database.comment.create({ data: { postId: post.id, authorId: guest.id, content: `c${i}`, createdAt: sameInstant, updatedAt: sameInstant }, select: { id: true } });
      created.push(row.id);
    }
    const later = await comments.create(post.id, owner.id, 'later');

    const ids = await collect((after) => comments.list(post.id, after, 2));
    expect(ids[ids.length - 1]).toBe(later!.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...created, later!.id].sort());
  });

  it('deleting a post removes its likes and comments, and nothing else', async () => {
    const [owner, guest] = [await newUser('owner5'), await newUser('guest5')];
    const doomed = await posts.create(owner.id, 'doomed', []);
    const kept = await posts.create(owner.id, 'kept', []);
    await posts.like(doomed.id, guest.id);
    await posts.like(kept.id, guest.id);
    await comments.create(doomed.id, guest.id, 'bye');
    await comments.create(kept.id, guest.id, 'stay');

    expect(await posts.delete(doomed.id)).toBe(true);
    expect(await posts.delete(doomed.id)).toBe(false);

    expect(await database.postLike.count({ where: { postId: doomed.id } })).toBe(0);
    expect(await database.comment.count({ where: { postId: doomed.id } })).toBe(0);
    expect(await database.postLike.count({ where: { postId: kept.id } })).toBe(1);
    expect(await database.comment.count({ where: { postId: kept.id } })).toBe(1);
    expect((await posts.feed(owner.id, null, 50)).items.map((p) => p.id)).toEqual([kept.id]);
    expect(await posts.findById(doomed.id, owner.id)).toBeNull();
  });
  // ---- Phase 5: post images ------------------------------------------------------------------------------------

  const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
  let imageRepository: import('../src/repositories/prismaPostImageRepository.js').PrismaPostImageRepository;
  const stage = async (ownerId: string) => {
    if (!imageRepository) {
      const { PrismaPostImageRepository } = await import('../src/repositories/prismaPostImageRepository.js');
      imageRepository = new PrismaPostImageRepository(database);
    }
    return imageRepository.stage(ownerId, { contentType: 'image/jpeg', data: JPEG_BYTES });
  };

  it('images: stores bytes exactly, attaches in order, and lists references without bytes', async () => {
    const owner = await newUser('imgA');
    const [one, two] = [await stage(owner.id), await stage(owner.id)];
    const post = await posts.create(owner.id, '', [two.id, one.id]);
    expect(post.images.map((i) => i.id)).toEqual([two.id, one.id]);
    expect(post.images[0]).toEqual({ id: two.id, contentType: 'image/jpeg' });
    const stored = await imageRepository.read(two.id);
    expect(Array.from(stored!.data)).toEqual(Array.from(JPEG_BYTES));
    expect((await posts.feed(owner.id, null, 10)).items[0]?.images.map((i) => i.id)).toEqual([two.id, one.id]);
  });

  it('images: another user\'s upload is refused, no post is created, and the upload stays pending', async () => {
    const owner = await newUser('imgB');
    const thief = await newUser('imgC');
    const image = await stage(owner.id);
    await expect(posts.create(thief.id, 'stolen', [image.id])).rejects.toBeInstanceOf(InvalidImagesError);
    expect(await database.post.count({ where: { authorId: thief.id } })).toBe(0);
    const row = await database.postImage.findUnique({ where: { id: image.id } });
    expect(row).toMatchObject({ ownerId: owner.id, postId: null });
  });

  it('images: an image already attached cannot be attached to a second post', async () => {
    const owner = await newUser('imgD');
    const image = await stage(owner.id);
    const first = await posts.create(owner.id, 'first', [image.id]);
    await expect(posts.create(owner.id, 'second', [image.id])).rejects.toBeInstanceOf(InvalidImagesError);
    expect(await database.post.count({ where: { authorId: owner.id } })).toBe(1);
    expect((await database.postImage.findUnique({ where: { id: image.id } }))?.postId).toBe(first.id);
  });

  it('images: one invalid image rolls the whole create back (no post, valid image not attached)', async () => {
    const owner = await newUser('imgE');
    const other = await newUser('imgF');
    const mine = await stage(owner.id);
    const theirs = await stage(other.id);
    await expect(posts.create(owner.id, 'mixed', [mine.id, theirs.id])).rejects.toBeInstanceOf(InvalidImagesError);
    expect(await database.post.count({ where: { authorId: owner.id } })).toBe(0);
    expect((await database.postImage.findUnique({ where: { id: mine.id } }))?.postId).toBeNull();
  });

  it('images: two simultaneous posts claiming the same image - exactly one wins', async () => {
    const owner = await newUser('imgG');
    const image = await stage(owner.id);
    const results = await Promise.allSettled([posts.create(owner.id, 'a', [image.id]), posts.create(owner.id, 'b', [image.id])]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const loser = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(loser.reason).toBeInstanceOf(InvalidImagesError);
    expect(await database.post.count({ where: { authorId: owner.id } })).toBe(1);
    expect(await database.postImage.count({ where: { id: image.id, postId: { not: null } } })).toBe(1);
  });

  it('images: edit removes dropped images, adds new ones, reorders, and refuses foreign or already-used images', async () => {
    const owner = await newUser('imgH');
    const other = await newUser('imgI');
    const [a, b] = [await stage(owner.id), await stage(owner.id)];
    const post = await posts.create(owner.id, 'x', [a.id, b.id]);
    const c = await stage(owner.id);
    const edited = await posts.update(post.id, 'x', [c.id, b.id]);
    expect(edited?.images.map((i) => i.id)).toEqual([c.id, b.id]);
    expect(await database.postImage.count({ where: { id: a.id } })).toBe(0);

    const foreign = await stage(other.id);
    await expect(posts.update(post.id, 'y', [c.id, foreign.id])).rejects.toBeInstanceOf(InvalidImagesError);
    const otherPost = await posts.create(other.id, 'o', [await stage(other.id).then((i) => i.id)]);
    await expect(posts.update(post.id, 'y', [otherPost.images[0]!.id])).rejects.toBeInstanceOf(InvalidImagesError);
    // The failed edits changed nothing: still [c, b], text untouched.
    const after = await posts.findById(post.id, owner.id);
    expect(after?.images.map((i) => i.id)).toEqual([c.id, b.id]);
    expect(after?.content).toBe('x');
    expect((await posts.update(post.id, 'x', undefined))?.images).toHaveLength(2);
    expect((await posts.update(post.id, 'x', []))?.images).toHaveLength(0);
  });

  it('images: deleting a post removes its images in one transaction and nothing else', async () => {
    const owner = await newUser('imgJ');
    const doomed = await posts.create(owner.id, 'doomed', [(await stage(owner.id)).id, (await stage(owner.id)).id]);
    const kept = await posts.create(owner.id, 'kept', [(await stage(owner.id)).id]);
    const pending = await stage(owner.id);
    expect(await posts.delete(doomed.id)).toBe(true);
    expect(await database.postImage.count({ where: { postId: doomed.id } })).toBe(0);
    expect(await database.postImage.count({ where: { postId: kept.id } })).toBe(1);
    expect(await database.postImage.count({ where: { id: pending.id } })).toBe(1);
  });

  it('images: discard only removes the owner\'s unattached upload; purge removes only old unattached ones', async () => {
    const owner = await newUser('imgK');
    const other = await newUser('imgL');
    const loose = await stage(owner.id);
    expect(await imageRepository.discardPending(loose.id, other.id)).toBe('missing');
    expect(await imageRepository.discardPending(loose.id, owner.id)).toBe('deleted');
    const attached = await stage(owner.id);
    await posts.create(owner.id, 'x', [attached.id]);
    expect(await imageRepository.discardPending(attached.id, owner.id)).toBe('attached');
    const old = await stage(owner.id);
    await database.postImage.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 48 * 3600_000) } });
    await database.postImage.update({ where: { id: attached.id }, data: { createdAt: new Date(Date.now() - 48 * 3600_000) } });
    await imageRepository.purgePending(new Date(Date.now() - 24 * 3600_000));
    expect(await database.postImage.count({ where: { id: old.id } })).toBe(0);
    expect(await database.postImage.count({ where: { id: attached.id } })).toBe(1);
  });

  it('images: bytes are unreadable when the author is deactivated, readable while pending', async () => {
    const owner = await newUser('imgM');
    const loose = await stage(owner.id);
    expect(await imageRepository.read(loose.id)).not.toBeNull();
    const posted = await stage(owner.id);
    await posts.create(owner.id, 'x', [posted.id]);
    expect(await imageRepository.read(posted.id)).not.toBeNull();
    await database.user.update({ where: { id: owner.id }, data: { isActive: false } });
    expect(await imageRepository.read(posted.id)).toBeNull();
  });
});
