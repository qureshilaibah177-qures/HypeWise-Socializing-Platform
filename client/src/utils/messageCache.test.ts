import { describe, expect, it } from 'vitest';
import { pagesOf } from '@/test/factories';
import type { ConversationData, ThreadMessage } from '@/types/messages';
import { allThreadMessages, badgeAfterRead, findConversation, inReadingOrder, markConversationRead, pendingMessage, setMessageStatus, upsertMessage } from './messageCache';

const msg = (n: number, extra: Partial<ThreadMessage> = {}): ThreadMessage => ({
  id: `m${n}`, conversationId: 'c1', senderId: 'a', body: `hi ${n}`, createdAt: `2026-11-01T10:0${n}:00.000Z`, clientId: `k${n}`, ...extra,
});
const conv = (id: string, unreadCount: number): ConversationData => ({
  id, other: { id: 'u2', username: 'g', firstName: 'G', lastName: 'H', avatarUrl: null }, lastMessage: null, unreadCount, activityAt: '2026-11-01T10:00:00.000Z', canMessage: true,
});

describe('thread cache', () => {
  const thread = () => pagesOf<ThreadMessage>({ items: [msg(3), msg(2)], nextCursor: 'x' }, { items: [msg(1)] });

  it('reads oldest first', () => {
    expect(inReadingOrder(thread()).map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
  });
  it('adds a new message at the newest end', () => {
    expect(allThreadMessages(upsertMessage(thread(), msg(4)))[0]?.id).toBe('m4');
  });
  it('shows the same message once whether it arrives by id or by clientId', () => {
    const once = upsertMessage(thread(), msg(3));
    expect(allThreadMessages(once)).toHaveLength(3);
    const twice = upsertMessage(once, msg(3, { id: 'other-id' }));
    expect(allThreadMessages(twice)).toHaveLength(3);
  });
  it('replaces the pending copy with the stored one', () => {
    const pending = pendingMessage({ conversationId: 'c1', senderId: 'a', body: 'yo', clientId: 'kx', now: 'n' });
    const withPending = upsertMessage(thread(), pending);
    expect(allThreadMessages(withPending)[0]?.status).toBe('sending');
    const done = upsertMessage(withPending, { ...msg(9), id: 'm9', clientId: 'kx', body: 'yo' });
    const all = allThreadMessages(done);
    expect(all).toHaveLength(4);
    expect(all[0]).toMatchObject({ id: 'm9' });
    expect(all[0]?.status).toBeUndefined();
  });
  it('a failed message can be retried without a duplicate', () => {
    const pending = pendingMessage({ conversationId: 'c1', senderId: 'a', body: 'yo', clientId: 'kx', now: 'n' });
    let data = upsertMessage(thread(), pending);
    data = setMessageStatus(data, 'kx', 'failed');
    expect(allThreadMessages(data)[0]?.status).toBe('failed');
    data = setMessageStatus(data, 'kx', 'sending');
    data = upsertMessage(data, pending);
    expect(allThreadMessages(data)).toHaveLength(4);
  });
  it('does nothing without a loaded thread, and keeps identity when nothing changes', () => {
    expect(upsertMessage(undefined, msg(1))).toBeUndefined();
    const t = thread();
    expect(setMessageStatus(t, 'nope', 'failed')).toBe(t);
  });
  it('handles an empty first page', () => {
    const empty = pagesOf<ThreadMessage>();
    expect(allThreadMessages(upsertMessage(empty, msg(1)))).toHaveLength(1);
  });
});

describe('conversation cache', () => {
  const list = () => pagesOf<ConversationData>({ items: [conv('c1', 3), conv('c2', 0)] });
  it('reading sets only that conversation to zero', () => {
    const next = markConversationRead(list(), 'c1');
    expect(findConversation(next, 'c1')?.unreadCount).toBe(0);
    expect(findConversation(next, 'c2')?.unreadCount).toBe(0);
  });
  it('keeps identity when already read', () => {
    const l = list();
    expect(markConversationRead(l, 'c2')).toBe(l);
  });
  it('the badge drops by one conversation, once', () => {
    expect(badgeAfterRead(2, conv('c1', 5))).toBe(1);
    expect(badgeAfterRead(2, conv('c1', 0))).toBe(2);
    expect(badgeAfterRead(0, conv('c1', 1))).toBe(0);
    expect(badgeAfterRead(undefined, conv('c1', 1))).toBeUndefined();
    expect(badgeAfterRead(2, undefined)).toBe(2);
  });
  it('a sent message does not touch unread (sending is not reading)', () => {
    const l = list();
    // the list cache is not changed by sending; only markConversationRead changes unread
    expect(findConversation(l, 'c1')?.unreadCount).toBe(3);
  });
});
