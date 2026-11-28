import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MessageService, previewOf, type MessageEvents } from '../src/services/messageService.js';
import { AppError } from '../src/utils/errors.js';
import type { MessageView } from '../src/types/messages.js';
import { InMemoryMessages } from './helpers/inMemoryMessages.js';
import { InMemoryUserRepository } from './helpers/inMemoryRepositories.js';
import { InMemoryFollowRepository, InMemoryProfileRepository } from './helpers/inMemorySocial.js';

async function setup() {
  const users = new InMemoryUserRepository();
  const profiles = new InMemoryProfileRepository(users);
  const follows = new InMemoryFollowRepository(profiles);
  const repo = new InMemoryMessages(users, follows);
  const created: { conversationId: string; senderId: string; recipientId: string; message: MessageView }[] = [];
  const reads: { conversationId: string; readerId: string }[] = [];
  const warnings: object[] = [];
  const events: MessageEvents = {
    messageCreated: (event) => void created.push(event),
    conversationRead: (event) => void reads.push(event),
  };
  let clock = Date.parse('2026-11-01T10:00:00.000Z');
  const service = new MessageService(repo, profiles, { events, logger: { warn: (context) => void warnings.push(context) }, now: () => new Date((clock += 1000)) });
  const make = (first: string, username: string) => users.create({ email: `${username}@example.com`, username, passwordHash: 'fake-hash:x', firstName: first, lastName: 'T' });
  const ada = await make('Ada', 'ada');
  const grace = await make('Grace', 'grace');
  const alan = await make('Alan', 'alan');
  await follows.follow(ada.id, grace.id); // ada follows grace
  return { users, follows, repo, service, created, reads, warnings, ada, grace, alan, make };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error('Expected the promise to reject');
}

/** ada opens a conversation with grace. */
async function chat(s: Ctx) {
  return (await s.service.open(s.ada.id, 'grace')).id;
}
const send = (s: Ctx, who: { id: string }, conversationId: string, body: string, clientId: string = randomUUID()) => s.service.send(who.id, conversationId, body, clientId);

describe('starting a conversation', () => {
  it('is get-or-create: both people get the same conversation, however it is opened', async () => {
    const s = await setup();
    const first = await s.service.open(s.ada.id, 'grace');
    const again = await s.service.open(s.ada.id, 'grace');
    const fromGrace = await s.service.open(s.grace.id, 'ada'); // grace is followed BY ada: either direction is enough
    expect(again.id).toBe(first.id);
    expect(fromGrace.id).toBe(first.id);
    expect(s.repo.conversations).toHaveLength(1);
    expect(first.other).toMatchObject({ username: 'grace', firstName: 'Grace', avatarUrl: null });
    expect(first.canMessage).toBe(true);
  });
  it('two people opening it at the same moment still give one conversation', async () => {
    const s = await setup();
    const [a, b] = await Promise.all([s.service.open(s.ada.id, 'grace'), s.service.open(s.grace.id, 'ada')]);
    expect(a.id).toBe(b.id);
    expect(s.repo.conversations).toHaveLength(1);
  });
  it('refuses yourself (400), an unknown or deactivated user (404) and a stranger (403)', async () => {
    const s = await setup();
    expect((await rejection(s.service.open(s.ada.id, 'ada'))).status).toBe(400);
    expect((await rejection(s.service.open(s.ada.id, 'nobody'))).status).toBe(404);
    const stranger = await rejection(s.service.open(s.ada.id, 'alan'));
    expect([stranger.status, stranger.code]).toEqual([403, 'FORBIDDEN']);
    s.users.users.get(s.grace.id)!.isActive = false;
    expect((await rejection(s.service.open(s.ada.id, 'grace'))).status).toBe(404);
  });
  it('a follow in either direction is enough', async () => {
    const s = await setup();
    await s.follows.follow(s.alan.id, s.ada.id); // alan follows ada
    expect((await s.service.open(s.ada.id, 'alan')).other.username).toBe('alan');
  });
  it('an empty conversation is not listed', async () => {
    const s = await setup();
    await chat(s);
    expect((await s.service.list(s.ada.id, undefined, 20)).items).toEqual([]);
    expect((await s.service.list(s.grace.id, undefined, 20)).items).toEqual([]);
  });
});

describe('sending', () => {
  it('stores the message in order, lists it with a preview, and tells the recipient\'s sockets after it is stored', async () => {
    const s = await setup();
    const id = await chat(s);
    const m1 = await send(s, s.ada, id, '  Hello Grace  ');
    const m2 = await send(s, s.ada, id, 'Second');
    expect(m1).toMatchObject({ body: 'Hello Grace', senderId: s.ada.id, conversationId: id });
    expect(Date.parse(m2.createdAt) > Date.parse(m1.createdAt)).toBe(true);
    expect(s.created.map((e) => [e.recipientId, e.senderId, e.message.body])).toEqual([
      [s.grace.id, s.ada.id, 'Hello Grace'],
      [s.grace.id, s.ada.id, 'Second'],
    ]);
    const [row] = (await s.service.list(s.grace.id, undefined, 20)).items;
    expect(row).toMatchObject({ id, unreadCount: 2, lastMessage: { preview: 'Second', senderId: s.ada.id }, other: { username: 'ada' } });
  });
  it('rejects blank text', async () => {
    const s = await setup();
    const id = await chat(s);
    expect((await rejection(send(s, s.ada, id, '   '))).status).toBe(422);
  });
  it('a retry with the same clientId stores nothing new, changes no unread count and announces nothing twice', async () => {
    const s = await setup();
    const id = await chat(s);
    const clientId = randomUUID();
    const first = await send(s, s.ada, id, 'Once', clientId);
    const retry = await send(s, s.ada, id, 'Once', clientId);
    expect(retry.id).toBe(first.id);
    expect(s.repo.messages).toHaveLength(1);
    expect(s.created).toHaveLength(1);
    expect((await s.service.get(s.grace.id, id)).unreadCount).toBe(1);
  });
  it('the same clientId sent twice at once is stored once', async () => {
    const s = await setup();
    const id = await chat(s);
    const clientId = randomUUID();
    const [a, b] = await Promise.all([send(s, s.ada, id, 'Dup', clientId), send(s, s.ada, id, 'Dup', clientId)]);
    expect(a.id).toBe(b.id);
    expect(s.repo.messages).toHaveLength(1);
    expect((await s.service.unreadCount(s.grace.id)).count).toBe(1);
  });
  it('reusing a clientId in another conversation is a conflict, not a silent overwrite', async () => {
    const s = await setup();
    const id = await chat(s);
    await s.follows.follow(s.ada.id, s.alan.id);
    const other = (await s.service.open(s.ada.id, 'alan')).id;
    const clientId = randomUUID();
    await send(s, s.ada, id, 'a', clientId);
    expect((await rejection(send(s, s.ada, other, 'b', clientId))).status).toBe(409);
  });
  it('many messages sent at once get distinct numbers 1..N, the right unread count and a stable order', async () => {
    const s = await setup();
    const id = await chat(s);
    await Promise.all(Array.from({ length: 12 }, (_, i) => send(s, i % 2 === 0 ? s.ada : s.grace, id, `m${i}`)));
    expect(s.repo.messages.map((m) => m.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect((await s.service.get(s.grace.id, id)).unreadCount).toBe(6);
    expect((await s.service.get(s.ada.id, id)).unreadCount).toBe(6);
    const page = await s.service.history(s.ada.id, id, undefined, 50);
    expect(page.items).toHaveLength(12);
  });
  it('a failing event publisher never fails the send', async () => {
    const s = await setup();
    const id = await chat(s);
    const throwing = new MessageService(s.repo, new InMemoryProfileRepository(s.users), {
      events: { messageCreated: () => { throw Object.assign(new Error('socket exploded'), { name: 'SocketError' }); }, conversationRead: () => undefined },
      logger: { warn: (context) => void s.warnings.push(context) },
    });
    const sent = await throwing.send(s.ada.id, id, 'still stored', randomUUID());
    expect(sent.body).toBe('still stored');
    expect(s.repo.messages).toHaveLength(1);
    expect(s.warnings).toEqual([{ errorName: 'SocketError' }]);
  });
});

describe('unread state', () => {
  it('replying does NOT clear older unread messages', async () => {
    const s = await setup();
    const id = await chat(s);
    await send(s, s.ada, id, 'one');
    await send(s, s.ada, id, 'two');
    expect((await s.service.get(s.grace.id, id)).unreadCount).toBe(2);
    await send(s, s.grace, id, 'reply'); // grace answers without marking read
    expect((await s.service.get(s.grace.id, id)).unreadCount).toBe(2);
    expect((await s.service.unreadCount(s.grace.id)).count).toBe(1);
    // ... and the reply is unread for ada, not for grace
    expect((await s.service.get(s.ada.id, id)).unreadCount).toBe(1);
  });
  it('marking read clears the caller\'s unread messages only, and says so only when something changed', async () => {
    const s = await setup();
    const id = await chat(s);
    await send(s, s.ada, id, 'one');
    await send(s, s.grace, id, 'back');
    const after = await s.service.markRead(s.grace.id, id);
    expect(after.unreadCount).toBe(0);
    expect((await s.service.get(s.ada.id, id)).unreadCount).toBe(1);
    expect(s.reads).toEqual([{ conversationId: id, readerId: s.grace.id }]);
    await s.service.markRead(s.grace.id, id);
    expect(s.reads).toHaveLength(1);
  });
  it('a message that arrives while "mark read" is running stays unread', async () => {
    const s = await setup();
    const id = await chat(s);
    await send(s, s.ada, id, 'one');
    s.repo.duringMarkRead = async () => {
      s.repo.duringMarkRead = null;
      await send(s, s.ada, id, 'two (arrives mid-read)');
    };
    const after = await s.service.markRead(s.grace.id, id);
    expect(after.unreadCount).toBe(1);
    expect((await s.service.unreadCount(s.grace.id)).count).toBe(1);
  });
  it('the badge counts conversations, not messages', async () => {
    const s = await setup();
    await s.follows.follow(s.alan.id, s.grace.id);
    const withAda = await chat(s);
    const withAlan = (await s.service.open(s.alan.id, 'grace')).id;
    await send(s, s.ada, withAda, 'a1');
    await send(s, s.ada, withAda, 'a2');
    await send(s, s.alan, withAlan, 'b1');
    expect((await s.service.unreadCount(s.grace.id)).count).toBe(2);
    await s.service.markRead(s.grace.id, withAda);
    expect((await s.service.unreadCount(s.grace.id)).count).toBe(1);
    expect((await s.service.unreadCount(s.ada.id)).count).toBe(0);
  });
  it('marking read twice or with nothing unread is harmless', async () => {
    const s = await setup();
    const id = await chat(s);
    expect((await s.service.markRead(s.ada.id, id)).unreadCount).toBe(0);
    expect(s.reads).toEqual([]);
  });
});

describe('membership and eligibility are rechecked on every call', () => {
  it('a non-participant gets the same 404 for get, history, send and read as for an unknown id', async () => {
    const s = await setup();
    const id = await chat(s);
    await send(s, s.ada, id, 'secret');
    for (const run of [
      () => s.service.get(s.alan.id, id),
      () => s.service.history(s.alan.id, id, undefined, 10),
      () => s.service.send(s.alan.id, id, 'x', randomUUID()),
      () => s.service.markRead(s.alan.id, id),
      () => s.service.get(s.ada.id, randomUUID()),
    ]) {
      const error = await rejection(run());
      expect([error.status, error.code, error.message]).toEqual([404, 'NOT_FOUND', 'Conversation not found.']);
    }
    expect(s.repo.messages).toHaveLength(1);
    expect((await s.service.list(s.alan.id, undefined, 20)).items).toEqual([]);
  });
  it('after an unfollow, history stays readable and listed (canMessage false) but sending is refused', async () => {
    const s = await setup();
    const id = await chat(s);
    await send(s, s.ada, id, 'before');
    await s.follows.unfollow(s.ada.id, s.grace.id);
    const refused = await rejection(send(s, s.grace, id, 'after'));
    expect([refused.status, refused.code]).toEqual([403, 'FORBIDDEN']);
    expect((await s.service.history(s.grace.id, id, undefined, 10)).items.map((m) => m.body)).toEqual(['before']);
    expect((await s.service.list(s.grace.id, undefined, 20)).items[0]!.canMessage).toBe(false);
    expect((await rejection(s.service.open(s.grace.id, 'ada'))).status).toBe(403);
    await s.follows.follow(s.grace.id, s.ada.id); // grace follows ada: allowed again
    expect((await send(s, s.grace, id, 'now fine')).body).toBe('now fine');
  });
  it('a deactivated counterpart hides the conversation everywhere: get, history, send, read, list and the badge', async () => {
    const s = await setup();
    const id = await chat(s);
    await send(s, s.ada, id, 'hi');
    s.users.users.get(s.ada.id)!.isActive = false;
    for (const run of [() => s.service.get(s.grace.id, id), () => s.service.history(s.grace.id, id, undefined, 10), () => send(s, s.grace, id, 'x'), () => s.service.markRead(s.grace.id, id)]) {
      expect((await rejection(run())).status).toBe(404);
    }
    expect((await s.service.list(s.grace.id, undefined, 20)).items).toEqual([]);
    expect((await s.service.unreadCount(s.grace.id)).count).toBe(0);
  });
});

describe('listing and paging', () => {
  it('lists the conversation with the latest activity first', async () => {
    const s = await setup();
    await s.follows.follow(s.ada.id, s.alan.id);
    const withGrace = await chat(s);
    const withAlan = (await s.service.open(s.ada.id, 'alan')).id;
    await send(s, s.ada, withGrace, 'older');
    await send(s, s.ada, withAlan, 'newer');
    expect((await s.service.list(s.ada.id, undefined, 20)).items.map((c) => c.id)).toEqual([withAlan, withGrace]);
    await send(s, s.ada, withGrace, 'bump');
    expect((await s.service.list(s.ada.id, undefined, 20)).items.map((c) => c.id)).toEqual([withGrace, withAlan]);
  });
  it('pages conversations with a cursor: no duplicates, no gaps', async () => {
    const s = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const user = await s.make(`U${i}`, `user-${i}`);
      await s.follows.follow(s.ada.id, user.id);
      const id = (await s.service.open(s.ada.id, user.username)).id;
      await send(s, s.ada, id, `m${i}`);
      ids.push(id);
    }
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 6; guard += 1) {
      const page = await s.service.list(s.ada.id, cursor, 2);
      seen.push(...page.items.map((c) => c.id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(seen).toEqual([...ids].reverse());
  });
  it('pages messages newest first with a cursor and ends with a null cursor', async () => {
    const s = await setup();
    const id = await chat(s);
    for (let i = 1; i <= 7; i += 1) await send(s, i % 2 ? s.ada : s.grace, id, `m${i}`);
    const first = await s.service.history(s.ada.id, id, undefined, 3);
    expect(first.items.map((m) => m.body)).toEqual(['m7', 'm6', 'm5']);
    const second = await s.service.history(s.ada.id, id, first.nextCursor!, 3);
    expect(second.items.map((m) => m.body)).toEqual(['m4', 'm3', 'm2']);
    const third = await s.service.history(s.ada.id, id, second.nextCursor!, 3);
    expect(third.items.map((m) => m.body)).toEqual(['m1']);
    expect(third.nextCursor).toBeNull();
  });
  it('rejects malformed cursors (422)', async () => {
    const s = await setup();
    const id = await chat(s);
    expect((await rejection(s.service.history(s.ada.id, id, 'not a cursor!', 10))).status).toBe(422);
    expect((await rejection(s.service.list(s.ada.id, 'zzz', 10))).status).toBe(422);
  });
  it('exposes only public information about the other person', async () => {
    const s = await setup();
    const id = await chat(s);
    await send(s, s.ada, id, 'hi');
    const json = JSON.stringify(await s.service.list(s.grace.id, undefined, 20));
    expect(json).not.toContain('example.com');
    expect(json).not.toContain('fake-hash');
  });
});

describe('previewOf', () => {
  it('collapses whitespace and shortens with an ellipsis', () => {
    expect(previewOf('  a\n\n b  ')).toBe('a b');
    const out = previewOf('word '.repeat(60));
    expect(out.length <= 100).toBe(true);
    expect(out.endsWith('\u2026')).toBe(true);
  });
});
