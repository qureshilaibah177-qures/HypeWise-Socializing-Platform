import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Phase 6 notifications against a REAL SQL Server, only when TEST_DATABASE_URL is set (a dedicated database that already
 * has every migration applied, including the Phase 6 one). Without it the suite is skipped, which is not a pass: it means
 * the Notification table, its unique key, its cascades and its queries were NOT exercised. It removes every row it creates.
 */
const url = process.env['TEST_DATABASE_URL'];

describe.skipIf(!url)('Notifications against SQL Server', () => {
  type Db = Awaited<ReturnType<typeof import('../src/db/prisma.js').createDatabaseClient>>;
  let database: Db;
  let users: import('../src/repositories/prismaUserRepository.js').PrismaUserRepository;
  let posts: import('../src/repositories/prismaPostRepository.js').PrismaPostRepository;
  let repo: import('../src/repositories/prismaNotificationRepository.js').PrismaNotificationRepository;
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const { createDatabaseClient } = await import('../src/db/prisma.js');
    const { PrismaUserRepository } = await import('../src/repositories/prismaUserRepository.js');
    const { PrismaPostRepository } = await import('../src/repositories/prismaPostRepository.js');
    const { PrismaNotificationRepository } = await import('../src/repositories/prismaNotificationRepository.js');
    database = createDatabaseClient(url!);
    users = new PrismaUserRepository(database);
    posts = new PrismaPostRepository(database);
    repo = new PrismaNotificationRepository(database);
  });

  afterAll(async () => {
    const mine = { endsWith: `${suffix}@example.test` };
    // Notifications first (actor link is NoAction), then posts, then users.
    await database.notification.deleteMany({ where: { OR: [{ actor: { email: mine } }, { recipient: { email: mine } }] } });
    await database.postLike.deleteMany({ where: { user: { email: mine } } });
    await database.post.deleteMany({ where: { author: { email: mine } } });
    await database.user.deleteMany({ where: { email: mine } });
    await database.$disconnect();
  });

  const newUser = (tag: string) =>
    users.create({
      email: `${tag}.${suffix}@example.test`,
      username: `${tag}-${suffix}`,
      passwordHash: '$2b$04$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234',
      firstName: 'Test',
      lastName: 'User',
    });

  const like = (recipientId: string, actorId: string, postId: string) =>
    repo.create({ recipientId, actorId, type: 'POST_LIKE', postId, commentId: null, dedupeKey: `like:${postId}:${actorId}` });

  it('stores a notification once per dedupeKey, even for simultaneous requests', async () => {
    const ada = await newUser('ada');
    const grace = await newUser('grace');
    const post = await posts.create(ada.id, 'hello', []);
    const results = await Promise.all([like(ada.id, grace.id, post.id), like(ada.id, grace.id, post.id), like(ada.id, grace.id, post.id)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await database.notification.count({ where: { recipientId: ada.id } })).toBe(1);
  });

  it('does not resurface a read notification when the same like is recorded again', async () => {
    const ada = await newUser('read');
    const grace = await newUser('readg');
    const post = await posts.create(ada.id, 'hello', []);
    expect(await like(ada.id, grace.id, post.id)).toBe(true);
    const [first] = (await repo.list(ada.id, null, 10)).items;
    await repo.markRead(first!.id, ada.id, new Date());
    expect(await like(ada.id, grace.id, post.id)).toBe(false);
    expect(await repo.countUnread(ada.id)).toBe(0);
  });

  it('removes a post\'s notifications with the post (cascade) and leaves follow notifications', async () => {
    const ada = await newUser('casc');
    const grace = await newUser('cascg');
    const post = await posts.create(ada.id, 'bye', []);
    await like(ada.id, grace.id, post.id);
    await repo.create({ recipientId: ada.id, actorId: grace.id, type: 'FOLLOW', postId: null, commentId: null, dedupeKey: `follow:${ada.id}:${grace.id}` });
    await database.post.delete({ where: { id: post.id } });
    const left = await database.notification.findMany({ where: { recipientId: ada.id } });
    expect(left.map((n) => n.type)).toEqual(['FOLLOW']);
  });

  it('returns false instead of throwing for a post that no longer exists', async () => {
    const ada = await newUser('gone');
    const grace = await newUser('goneg');
    const ghost = randomUUID();
    expect(await like(ada.id, grace.id, ghost)).toBe(false);
  });

  it('keeps unread counts and read-all separate between users', async () => {
    const ada = await newUser('iso');
    const bob = await newUser('isob');
    const grace = await newUser('isog');
    const adaPost = await posts.create(ada.id, 'a', []);
    const bobPost = await posts.create(bob.id, 'b', []);
    await like(ada.id, grace.id, adaPost.id);
    await like(bob.id, grace.id, bobPost.id);
    expect(await repo.markAllRead(ada.id, new Date())).toBe(1);
    expect(await repo.markAllRead(ada.id, new Date())).toBe(0);
    expect(await repo.countUnread(ada.id)).toBe(0);
    expect(await repo.countUnread(bob.id)).toBe(1);
  });

  it('refuses to mark another user\'s notification', async () => {
    const ada = await newUser('own');
    const grace = await newUser('ownq');
    const post = await posts.create(ada.id, 'x', []);
    await like(ada.id, grace.id, post.id);
    const [item] = (await repo.list(ada.id, null, 10)).items;
    expect(await repo.markRead(item!.id, grace.id, new Date())).toBeNull();
    expect(await repo.countUnread(ada.id)).toBe(1);
  });

  it('hides notifications from a deactivated actor in the list and the count', async () => {
    const ada = await newUser('hid');
    const grace = await newUser('hidg');
    const post = await posts.create(ada.id, 'x', []);
    await like(ada.id, grace.id, post.id);
    await database.user.update({ where: { id: grace.id }, data: { isActive: false } });
    expect((await repo.list(ada.id, null, 10)).items).toEqual([]);
    expect(await repo.countUnread(ada.id)).toBe(0);
    expect(await repo.markAllRead(ada.id, new Date())).toBe(0);
  });

  it('pages newest first with a keyset cursor: no duplicates, no gaps', async () => {
    const ada = await newUser('page');
    const post = await posts.create(ada.id, 'x', []);
    for (let i = 0; i < 12; i += 1) {
      const actor = await newUser(`pg${i}`);
      await like(ada.id, actor.id, post.id);
    }
    const ids: string[] = [];
    let after: { createdAt: Date; id: string } | null = null;
    for (let guard = 0; guard < 10; guard += 1) {
      const page = await repo.list(ada.id, after, 5);
      ids.push(...page.items.map((i) => i.id));
      if (!page.next) break;
      after = page.next;
    }
    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
  });
});
