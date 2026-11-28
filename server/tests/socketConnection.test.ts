import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOSE_BAD_HANDSHAKE, CLOSE_UNAUTHENTICATED } from '../src/config/realtime.js';
import { handleConnection, type Authenticated, type SocketLike } from '../src/sockets/handleConnection.js';
import { RealtimeHub } from '../src/sockets/realtimeHub.js';

class FakeSocket implements SocketLike {
  sent: any[] = [];
  closed: { code: number; reason: string } | null = null;
  terminated = false;
  pings = 0;
  private handlers: Record<string, ((...a: any[]) => void)[]> = {};
  send(d: string) { this.sent.push(JSON.parse(d)); }
  close(code: number, reason: string) { this.closed = { code, reason }; this.emit('close'); }
  terminate() { this.terminated = true; this.emit('close'); }
  ping() { this.pings += 1; }
  on(event: string, l: (...a: any[]) => void) { (this.handlers[event] ??= []).push(l); return this; }
  emit(event: string, ...args: unknown[]) { for (const l of this.handlers[event] ?? []) l(...args); }
  frame(obj: unknown) { this.emit('message', { toString: () => (typeof obj === 'string' ? obj : JSON.stringify(obj)) }, false); }
}

const flush = () => vi.advanceTimersByTimeAsync(0);

function setup(authenticate: (t: string) => Promise<Authenticated>, extra: object = {}) {
  const hub = new RealtimeHub();
  const socket = new FakeSocket();
  handleConnection(socket, { authenticate, hub, ...extra });
  return { hub, socket };
}
const good = async (token: string): Promise<Authenticated> => {
  if (token !== 'good') throw new Error('bad');
  return { userId: 'u1', expiresAtMs: Date.now() + 60_000 };
};

describe('handleConnection', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('authenticates with a first auth frame and registers the user', async () => {
    const { hub, socket } = setup(good);
    socket.frame({ type: 'auth', token: 'good' });
    await flush();
    expect(socket.sent[0]).toMatchObject({ type: 'ready' });
    expect(hub.connectionCount('u1')).toBe(1);
  });

  it('rejects a bad token', async () => {
    const { hub, socket } = setup(good);
    socket.frame({ type: 'auth', token: 'nope' });
    await flush();
    expect(socket.closed?.code).toBe(CLOSE_UNAUTHENTICATED);
    expect(hub.connectionCount('u1')).toBe(0);
  });

  it('closes when no auth frame arrives in time', async () => {
    const { socket } = setup(good, { authTimeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(1001);
    expect(socket.closed?.code).toBe(CLOSE_UNAUTHENTICATED);
  });

  it('closes on a non-auth first frame, invalid JSON, binary, oversize and bad token shapes', async () => {
    for (const f of [{ type: 'ping' }, 'not json', { type: 'auth' }, { type: 'auth', token: 5 }, { type: 'auth', token: '' }, { type: 'auth', token: 'x'.repeat(3000) }]) {
      const { socket } = setup(good);
      socket.frame(f);
      await flush();
      expect(socket.closed).not.toBeNull();
    }
    const bin = setup(good).socket;
    bin.emit('message', { toString: () => '{}' }, true);
    expect(bin.closed?.code).toBe(CLOSE_BAD_HANDSHAKE);
    const big = setup(good).socket;
    big.frame('x'.repeat(5000));
    expect(big.closed?.code).toBe(1009);
  });

  it('does not accept a second auth frame while verifying or after ready', async () => {
    const { socket } = setup(good);
    socket.frame({ type: 'auth', token: 'good' });
    socket.frame({ type: 'auth', token: 'good' });
    expect(socket.closed?.code).toBe(CLOSE_BAD_HANDSHAKE);
  });

  it('answers ping with pong after ready and ignores other frames', async () => {
    const { socket } = setup(good);
    socket.frame({ type: 'auth', token: 'good' });
    await flush();
    socket.frame({ type: 'ping' });
    socket.frame({ type: 'send', body: 'hello' });
    expect(socket.sent.filter((f) => f.type === 'pong')).toHaveLength(1);
    expect(socket.closed).toBeNull();
  });

  it('rate-limits frames', async () => {
    const { socket } = setup(good, { maxFrames: 3 });
    socket.frame({ type: 'auth', token: 'good' });
    await flush();
    for (let i = 0; i < 5; i += 1) socket.frame({ type: 'ping' });
    expect(socket.closed?.code).toBe(1008);
  });

  it('unregisters on close', async () => {
    const { hub, socket } = setup(good);
    socket.frame({ type: 'auth', token: 'good' });
    await flush();
    socket.emit('close');
    expect(hub.connectionCount('u1')).toBe(0);
  });

  it('does not register if the socket closed while verifying', async () => {
    let release!: (a: Authenticated) => void;
    const { hub, socket } = setup(() => new Promise((r) => { release = r; }));
    socket.frame({ type: 'auth', token: 'good' });
    socket.emit('close');
    release({ userId: 'u1', expiresAtMs: Date.now() + 1000 });
    await flush();
    expect(hub.connectionCount('u1')).toBe(0);
  });

  it('a token that expires closes the connection; a reconnect with a fresh token succeeds', async () => {
    const hub = new RealtimeHub();
    let n = 0;
    const authenticate = async (): Promise<Authenticated> => ({ userId: 'u1', expiresAtMs: Date.now() + (n++ === 0 ? 1000 : 60_000) });
    const first = new FakeSocket();
    handleConnection(first, { authenticate, hub });
    first.frame({ type: 'auth', token: 't1' });
    await flush();
    await vi.advanceTimersByTimeAsync(1001);
    expect(first.closed?.code).toBe(CLOSE_UNAUTHENTICATED);
    const second = new FakeSocket();
    handleConnection(second, { authenticate, hub });
    second.frame({ type: 'auth', token: 't2' });
    await flush();
    expect(second.sent[0]).toMatchObject({ type: 'ready' });
    expect(hub.connectionCount('u1')).toBe(1);
  });

  it('terminates a connection that stops answering pings', async () => {
    const { socket } = setup(good, { heartbeatMs: 1000 });
    socket.frame({ type: 'auth', token: 'good' });
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(socket.pings).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(socket.terminated).toBe(true);
  });

  it('keeps a connection that answers pings', async () => {
    const { socket } = setup(good, { heartbeatMs: 1000 });
    socket.frame({ type: 'auth', token: 'good' });
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    socket.emit('pong');
    await vi.advanceTimersByTimeAsync(1000);
    expect(socket.terminated).toBe(false);
    expect(socket.pings).toBe(2);
  });
});
