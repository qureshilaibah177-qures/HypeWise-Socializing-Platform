import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Phase 8 stories against a REAL SQL Server, only when TEST_DATABASE_URL is set (a dedicated database with every migration
 * applied, including the Phase 8 one). Without it the suite is skipped, which is not a pass: the Prisma queries (the
 * visibility filter, groupBy, the image claim and the PostImage changes) were then NOT exercised. It removes every row it creates.
 */
const url = process.env['TEST_DATABASE_URL'];

describe.skipIf(!url)('Stories against SQL Server', () => {
  type Db = Awaited<ReturnType<typeof import('../src/db/prisma.js').createDatabaseClient>>;
  let database: Db;
  let users: import('../src/repositories/prismaUserRepository.js').PrismaUserRepository;
  let repo: import('../src/repositories/prismaStoryRepository.js').PrismaStoryRepository;
  let images: import('../src/repositories/prismaPostImageRepository.js').PrismaPostImageRepository;
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const { createDatabaseClient } = await import('../src/db/prisma.js');
    const { PrismaUserRepository } = await import('../src/repositories/prismaUserRepository.js');
    const { PrismaStoryRepository } = await import('../src/repositories/prismaStoryRepository.js');
    const { PrismaPostImageRepository } = await import('../src/repositories/prismaPostImageRepository.js');
    database = createDatabaseClient(url!);
    users = new PrismaUserRepository(database);
    repo = new PrismaStoryRepository(database);
    images = new PrismaPostImageRepository(database);
  });

  afterAll(async () => {
    const mine = { endsWith: `${suffix}@example.test` };
    await database.story.deleteMany({ where: { author: { email: mine } } });
    await database.postImage.deleteMany({ where: { owner: { email: mine } } });
    await database.follow.deleteMany({ where: { OR: [{ follower: { email: mine } }, { following: { email: mine } }] } });
    await database.user.deleteMany({ where: { email: mine } });
    await database.$disconnect();
  });

  const newUser = (tag: string) =>
    users.create({
      email: `${tag}.${suffix}@example.test`,
      username: `${tag}-${suffix}`,
      passwordHash: '$2b$04$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234',
      firstName: tag,
      lastName: 'Test',
    });
  const png = () => ({ contentType: 'image/png', data: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]) });
  const now = () => new Date();
  const later = (ms: number) => new Date(Date.now() + ms);

  async function story(authorId: string, createdAt = now(), expiresAt = later(3_600_000)) {
    const image = await images.stage(authorId, png());
    return repo.create({ authorId, imageId: image.id, caption: 'c', createdAt, expiresAt });
  }

  it('claims only the author\'s own unused image, once; a story image is no longer pending', async () => {
    const ada = await newUser('ada');
    const bob = await newUser('bob');
    const image = await images.stage(ada.id, png());
    expect(await repo.create({ authorId: bob.id, imageId: image.id, caption: null, createdAt: now(), expiresAt: later(1000) })).toBeNull();
    expect(await repo.create({ authorId: ada.id, imageId: image.id, caption: null, createdAt: now(), expiresAt: later(1000) })).not.toBeNull();
    expect(await repo.create({ authorId: ada.id, imageId: image.id, caption: null, createdAt: now(), expiresAt: later(1000) })).toBeNull();
    expect(await images.countPending(ada.id)).toBe(0);
    expect(await images.discardPending(image.id, ada.id)).toBe('attached');
    expect(await images.purgePending(later(60_000))).toBeGreaterThanOrEqual(0);
    expect(await images.read(image.id)).not.toBeNull();
  });

  it('serves a story image only while the story is active', async () => {
    const ada = await newUser('eve');
    const live = await story(ada.id);
    const expired = await story(ada.id, new Date(Date.now() - 7_200_000), new Date(Date.now() - 1000));
    expect(await images.read(live!.imageId)).not.toBeNull();
    expect(await images.read(expired!.imageId)).toBeNull();
  });

  it('applies expiry in the queries and shows active stories to every user', async () => {
    const author = await newUser('pat');
    const stranger = await newUser('sam');
    const active = await story(author.id);
    await story(author.id, new Date(Date.now() - 7_200_000), new Date(Date.now() - 1000));
    expect(await repo.findVisible(active!.id, stranger.id, now())).not.toBeNull();
    expect((await repo.forAuthor(author.id, stranger.id, now()))?.stories).toHaveLength(1);
    expect(await repo.findVisible(active!.id, stranger.id, later(7_200_000))).toBeNull();
  });

  it('builds the bar from people you follow, with your own first, and pages it', async () => {
    const viewer = await newUser('vic');
    const a = await newUser('amy');
    const b = await newUser('ben');
    await database.follow.createMany({ data: [{ followerId: viewer.id, followingId: a.id }, { followerId: viewer.id, followingId: b.id }] });
    await story(viewer.id);
    await story(a.id, new Date(Date.now() - 2000));
    await story(b.id, new Date(Date.now() - 1000));
    const first = await repo.feed(viewer.id, now(), null, 1);
    expect(first.groups.map((g) => g.author.username)).toEqual([`vic-${suffix}`, `ben-${suffix}`]);
    expect(first.next).not.toBeNull();
    const second = await repo.feed(viewer.id, now(), first.next, 1);
    expect(second.groups.map((g) => g.author.username)).toEqual([`amy-${suffix}`]);
    expect(second.next).toBeNull();
  });

  it('records one view per viewer, lists viewers newest first, and deletes the story with its image and views', async () => {
    const owner = await newUser('olu');
    const v1 = await newUser('vee');
    const v2 = await newUser('wil');
    const s = (await story(owner.id))!;
    await repo.recordView(s.id, v1.id, new Date(Date.now() - 1000));
    await repo.recordView(s.id, v1.id, now());
    await repo.recordView(s.id, v2.id, now());
    const page = await repo.viewers(s.id, null, 1);
    expect(page.items[0]?.viewer.username).toBe(`wil-${suffix}`);
    expect(page.next).not.toBeNull();
    expect((await repo.findVisible(s.id, owner.id, now()))?.viewCount).toBe(2);
    expect(await repo.delete(s.id, v1.id)).toBe(false);
    expect(await repo.delete(s.id, owner.id)).toBe(true);
    expect(await database.storyView.count({ where: { storyId: s.id } })).toBe(0);
    expect(await database.postImage.count({ where: { id: s.imageId } })).toBe(0);
  });

  it('purges expired stories with their images', async () => {
    const owner = await newUser('pru');
    const old = (await story(owner.id, new Date(Date.now() - 7_200_000), new Date(Date.now() - 1000)))!;
    expect(await repo.purgeExpired(now(), 100)).toBeGreaterThanOrEqual(1);
    expect(await database.story.count({ where: { id: old.id } })).toBe(0);
    expect(await database.postImage.count({ where: { id: old.imageId } })).toBe(0);
  });
});
