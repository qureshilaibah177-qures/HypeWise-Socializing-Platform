import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOSE_TOO_MANY_CONNECTIONS, CLOSE_UNAUTHENTICATED } from '../src/config/realtime.js';
import { RealtimeHub, type Connection } from '../src/sockets/realtimeHub.js';

class FakeConn implements Connection {
  sent: unknown[] = [];
  closed: { code: number; reason: string } | null = null;
  throwOnSend = false;
  send(text: string): void {
    if (this.throwOnSend) throw new Error('broken');
    this.sent.push(JSON.parse(text));
  }
  close(code: number, reason: string): void {
    this.closed = { code, reason };
  }
}

const message = { id: 'm1', conversationId: 'c1', senderId: 'a', body: 'hi', createdAt: 't', clientId: 'x' };
const FAR = Date.now() + 3_600_000;

describe('RealtimeHub', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('delivers a new message to the recipient and to the sender\'s other tabs, nobody else', () => {
    const hub = new RealtimeHub();
    const recipient = new FakeConn(), senderTab = new FakeConn(), outsider = new FakeConn();
    hub.register('b', recipient, FAR);
    hub.register('a', senderTab, FAR);
    hub.register('c', outsider, FAR);
    hub.messageCreated({ conversationId: 'c1', senderId: 'a', recipientId: 'b', message } as never);
    expect(recipient.sent).toEqual([{ type: 'message:new', conversationId: 'c1', message }]);
    expect(senderTab.sent).toHaveLength(1);
    expect(outsider.sent).toEqual([]);
  });

  it('sends read events only to the reader\'s tabs', () => {
    const hub = new RealtimeHub();
    const reader = new FakeConn(), other = new FakeConn();
    hub.register('b', reader, FAR);
    hub.register('a', other, FAR);
    hub.conversationRead({ conversationId: 'c1', readerId: 'b' });
    expect(reader.sent).toEqual([{ type: 'conversation:read', conversationId: 'c1' }]);
    expect(other.sent).toEqual([]);
  });

  it('matches user ids case-insensitively', () => {
    const hub = new RealtimeHub();
    const conn = new FakeConn();
    hub.register('ABC', conn, FAR);
    hub.sendTo('abc', { type: 'pong' });
    expect(conn.sent).toHaveLength(1);
  });

  it('closes a connection when its token expires and stops delivering to it', () => {
    const hub = new RealtimeHub();
    const conn = new FakeConn();
    hub.register('b', conn, Date.now() + 1000);
    vi.advanceTimersByTime(999);
    expect(conn.closed).toBeNull();
    vi.advanceTimersByTime(2);
    expect(conn.closed?.code).toBe(CLOSE_UNAUTHENTICATED);
    expect(hub.connectionCount('b')).toBe(0);
    hub.messageCreated({ conversationId: 'c1', senderId: 'a', recipientId: 'b', message } as never);
    expect(conn.sent).toEqual([]);
  });

  it('closes immediately when the token is already expired', () => {
    const hub = new RealtimeHub();
    const conn = new FakeConn();
    hub.register('b', conn, Date.now() - 5);
    vi.advanceTimersByTime(0);
    expect(conn.closed?.code).toBe(CLOSE_UNAUTHENTICATED);
  });

  it('a reconnect with a new token works while the old connection is removed', () => {
    const hub = new RealtimeHub();
    const oldConn = new FakeConn(), fresh = new FakeConn();
    const unregister = hub.register('b', oldConn, FAR);
    unregister();
    hub.register('b', fresh, FAR);
    hub.messageCreated({ conversationId: 'c1', senderId: 'a', recipientId: 'b', message } as never);
    expect(oldConn.sent).toEqual([]);
    expect(fresh.sent).toHaveLength(1);
    expect(hub.connectionCount('b')).toBe(1);
  });

  it('caps connections per user by closing the oldest', () => {
    const hub = new RealtimeHub({ maxConnectionsPerUser: 2 });
    const [c1, c2, c3] = [new FakeConn(), new FakeConn(), new FakeConn()];
    hub.register('b', c1, FAR);
    hub.register('b', c2, FAR);
    hub.register('b', c3, FAR);
    expect(c1.closed?.code).toBe(CLOSE_TOO_MANY_CONNECTIONS);
    expect(c2.closed).toBeNull();
    expect(hub.connectionCount('b')).toBe(2);
  });

  it('a broken connection does not stop delivery to the others', () => {
    const warn = vi.fn();
    const hub = new RealtimeHub({ logger: { warn } });
    const bad = new FakeConn(), good = new FakeConn();
    bad.throwOnSend = true;
    hub.register('b', bad, FAR);
    hub.register('b', good, FAR);
    hub.sendTo('b', { type: 'pong' });
    expect(good.sent).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith({ errorName: 'Error' }, expect.any(String));
  });

  it('many concurrent messages are all delivered once, in call order', () => {
    const hub = new RealtimeHub();
    const conn = new FakeConn();
    hub.register('b', conn, FAR);
    for (let i = 0; i < 50; i += 1) {
      hub.messageCreated({ conversationId: 'c1', senderId: 'a', recipientId: 'b', message: { ...message, id: `m${i}` } } as never);
    }
    expect(conn.sent.map((f) => (f as { message: { id: string } }).message.id)).toEqual(Array.from({ length: 50 }, (_, i) => `m${i}`));
  });

  it('closeAll closes every connection', () => {
    const hub = new RealtimeHub();
    const a = new FakeConn(), b = new FakeConn();
    hub.register('a', a, FAR);
    hub.register('b', b, FAR);
    hub.closeAll(1001, 'bye');
    expect(a.closed?.code).toBe(1001);
    expect(b.closed?.code).toBe(1001);
    expect(hub.connectionCount('a')).toBe(0);
  });
});
