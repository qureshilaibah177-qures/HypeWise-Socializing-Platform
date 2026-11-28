import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Phase 7 messaging against a REAL SQL Server, only when TEST_DATABASE_URL is set (a dedicated database with every
 * migration applied, including the Phase 7 one). Without it the suite is skipped, which is not a pass: the unique pair,
 * the numbering, the counters and the field-reference unread query were then NOT exercised. It removes every row it creates.
 */
const url = process.env['TEST_DATABASE_URL'];

describe.skipIf(!url)('Messaging against SQL Server', () => {
  type Db = Awaited<ReturnType<typeof import('../src/db/prisma.js').createDatabaseClient>>;
  let database: Db;
  let users: import('../src/repositories/prismaUserRepository.js').PrismaUserRepository;
  let repo: import('../src/repositories/prismaMessageRepository.js').PrismaMessageRepository;
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const { createDatabaseClient } = await import('../src/db/prisma.js');
    const { PrismaUserRepository } = await import('../src/repositories/prismaUserRepository.js');
    const { PrismaMessageRepository } = await import('../src/repositories/prismaMessageRepository.js');
    database = createDatabaseClient(url!);
    users = new PrismaUserRepository(database);
    repo = new PrismaMessageRepository(database);
  });

  afterAll(async () => {
    const mine = { endsWith: `${suffix}@example.test` };
    // Messages go with their conversation (cascade); conversations before users (NoAction links); follows before users.
    await database.conversation.deleteMany({ where: { OR: [{ userA: { email: mine } }, { userB: { email: mine } }] } });
    await database.follow.deleteMany({ where: { OR: [{ follower: { email: mine } }, { following: { email: mine } }] } });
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
  const follow = (followerId: string, followingId: string) => database.follow.create({ data: { followerId, followingId } });
  const send = async (conversationId: string, senderId: string, senderSide: 'A' | 'B', body = 'hi', clientId = randomUUID()) =>
    repo.createMessage({ conversationId, senderId, senderSide, body, clientId, at: new Date() });
  const sideOf = async (conversationId: string, userId: string) => (await repo.getForParticipant(conversationId, userId))!.side;

  it('two people opening a conversation at the same moment get one row', async () => {
    const a = await newUser('pairA');
    const b = await newUser('pairB');
    const ids = await Promise.all([repo.findOrCreate(a.id, b.id), repo.findOrCreate(b.id, a.id), repo.findOrCreate(a.id, b.id)]);
    expect(new Set(ids).size).toBe(1);
    expect(await database.conversation.count({ where: { id: ids[0] } })).toBe(1);
  });

  it('numbers concurrent messages 1..N without gaps or duplicates and counts unread for the recipient only', async () => {
    const a = await newUser('numA');
    const b = await newUser('numB');
    const id = await repo.findOrCreate(a.id, b.id);
    const aSide = await sideOf(id, a.id);
    const bSide = await sideOf(id, b.id);
    await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? send(id, a.id, aSide) : send(id, b.id, bSide))));
    const rows = await database.message.findMany({ where: { conversationId: id }, select: { number: true } });
    expect(rows.map((r) => r.number).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect((await repo.getForParticipant(id, b.id))!.unread).toBe(5);
    expect((await repo.getForParticipant(id, a.id))!.unread).toBe(5);
  });

  it('the same clientId sent at once is stored once and counted once', async () => {
    const a = await newUser('dupA');
    const b = await newUser('dupB');
    const id = await repo.findOrCreate(a.id, b.id);
    const side = await sideOf(id, a.id);
    const clientId = randomUUID();
    const results = await Promise.all([send(id, a.id, side, 'x', clientId), send(id, a.id, side, 'x', clientId), send(id, a.id, side, 'x', clientId)]);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(new Set(results.map((r) => r.message.id)).size).toBe(1);
    expect((await repo.getForParticipant(id, b.id))!.unread).toBe(1);
    expect(await database.message.count({ where: { conversationId: id } })).toBe(1);
  });

  it('replying does not clear older unread messages; mark read does, and only up to what was seen', async () => {
    const a = await newUser('unrA');
    const b = await newUser('unrB');
    const id = await repo.findOrCreate(a.id, b.id);
    const aSide = await sideOf(id, a.id);
    const bSide = await sideOf(id, b.id);
    await send(id, a.id, aSide);
    await send(id, a.id, aSide);
    await send(id, b.id, bSide); // b replies without reading
    expect((await repo.getForParticipant(id, b.id))!.unread).toBe(2);
    expect(await repo.countUnreadConversations(b.id)).toBe(1);
    expect(await repo.markRead(id, b.id)).toBe(true);
    expect(await repo.markRead(id, b.id)).toBe(false);
    expect((await repo.getForParticipant(id, b.id))!.unread).toBe(0);
    expect((await repo.getForParticipant(id, a.id))!.unread).toBe(1);
    await send(id, a.id, aSide);
    expect((await repo.getForParticipant(id, b.id))!.unread).toBe(1);
    expect(await repo.countUnreadConversations(b.id)).toBe(1);
    expect(await repo.countUnreadConversations(a.id)).toBe(1);
  });

  it('lists only conversations with messages, newest activity first, and pages without duplicates', async () => {
    const me = await newUser('lstMe');
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const other = await newUser(`lst${i}`);
      const id = await repo.findOrCreate(me.id, other.id);
      await send(id, me.id, await sideOf(id, me.id));
      ids.push(id);
    }
    const empty = await newUser('lstEmpty');
    await repo.findOrCreate(me.id, empty.id);
    const seen: string[] = [];
    let after: { createdAt: Date; id: string } | null = null;
    for (let guard = 0; guard < 6; guard += 1) {
      const page = await repo.list(me.id, after, 2);
      seen.push(...page.items.map((c) => c.id));
      if (!page.next) break;
      after = page.next;
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    expect(new Set(seen)).toEqual(new Set(ids));
  });

  it('membership is part of every lookup, and a deactivated counterpart hides the conversation', async () => {
    const a = await newUser('memA');
    const b = await newUser('memB');
    const outsider = await newUser('memX');
    const id = await repo.findOrCreate(a.id, b.id);
    await send(id, a.id, await sideOf(id, a.id));
    expect(await repo.getForParticipant(id, outsider.id)).toBeNull();
    expect(await repo.markRead(id, outsider.id)).toBe(false);
    await database.user.update({ where: { id: a.id }, data: { isActive: false } });
    expect(await repo.getForParticipant(id, b.id)).toBeNull();
    expect((await repo.list(b.id, null, 10)).items).toEqual([]);
    expect(await repo.countUnreadConversations(b.id)).toBe(0);
  });

  it('messageableAmong: either follow direction, active accounts only', async () => {
    const me = await newUser('eliMe');
    const iFollow = await newUser('eliA');
    const followsMe = await newUser('eliB');
    const stranger = await newUser('eliC');
    const gone = await newUser('eliD');
    await follow(me.id, iFollow.id);
    await follow(followsMe.id, me.id);
    await follow(me.id, gone.id);
    await database.user.update({ where: { id: gone.id }, data: { isActive: false } });
    const allowed = await repo.messageableAmong(me.id, [iFollow.id, followsMe.id, stranger.id, gone.id]);
    expect([...allowed].sort()).toEqual([iFollow.id, followsMe.id].map((id) => id.toLowerCase()).sort());
  });

  it('history pages newest first by number', async () => {
    const a = await newUser('hisA');
    const b = await newUser('hisB');
    const id = await repo.findOrCreate(a.id, b.id);
    const side = await sideOf(id, a.id);
    for (let i = 1; i <= 5; i += 1) await send(id, a.id, side, `m${i}`);
    const first = await repo.listMessages(id, null, 2);
    expect(first.items.map((m) => m.body)).toEqual(['m5', 'm4']);
    const second = await repo.listMessages(id, first.next, 2);
    expect(second.items.map((m) => m.body)).toEqual(['m3', 'm2']);
    expect((await repo.listMessages(id, second.next, 2)).next).toBeNull();
  });
});
