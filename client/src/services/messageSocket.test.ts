import { describe, expect, it } from 'vitest';
import type { ServerFrame, SocketStatus } from '@/types/messages';
import { MessageSocket, type WebSocketLike } from './messageSocket';

class FakeWs implements WebSocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: any[] = [];
  closed = false;
  send(d: string) { this.sent.push(JSON.parse(d)); }
  close() { this.closed = true; }
  open() { this.onopen?.(); }
  push(frame: unknown) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  drop(code = 1006) { this.onclose?.({ code }); }
}

const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(opts: { token?: string | null; refresh?: () => Promise<string> } = {}) {
  const sockets: FakeWs[] = [];
  const timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
  const statuses: SocketStatus[] = [];
  const frames: ServerFrame[] = [];
  let ready = 0;
  let token: string | null = opts.token === undefined ? 'tok' : opts.token;
  let refreshes = 0;
  const socket = new MessageSocket({
    url: 'ws://x/ws',
    createSocket: () => { const w = new FakeWs(); sockets.push(w); return w; },
    getToken: () => token,
    refreshToken: async () => { refreshes += 1; if (opts.refresh) return opts.refresh(); token = 'fresh'; return 'fresh'; },
    onFrame: (f) => frames.push(f),
    onStatus: (s) => statuses.push(s),
    onReady: () => { ready += 1; },
    schedule: (fn, ms) => { const t = { fn, ms, cancelled: false }; timers.push(t); return () => { t.cancelled = true; }; },
    random: () => 1,
  });
  const due = () => timers.filter((t) => !t.cancelled);
  return { socket, sockets, timers, statuses, frames, due, ready: () => ready, refreshes: () => refreshes };
}

describe('MessageSocket', () => {
  it('signs in with a first frame carrying the token, not in the URL', async () => {
    const h = setup();
    h.socket.start();
    h.sockets[0]!.open();
    await tick();
    expect(h.sockets[0]!.sent).toEqual([{ type: 'auth', token: 'tok' }]);
    expect(h.sockets[0]!.sent[0]).not.toBeUndefined();
    h.sockets[0]!.push({ type: 'ready', expiresAt: 1 });
    expect(h.statuses).toEqual(['connecting', 'open']);
    expect(h.ready()).toBe(1);
  });

  it('passes message frames on and swallows pongs and junk', () => {
    const h = setup();
    h.socket.start();
    const ws = h.sockets[0]!;
    ws.push({ type: 'ready', expiresAt: 1 });
    ws.push({ type: 'pong' });
    ws.onmessage?.({ data: 'junk' });
    ws.push({ type: 'conversation:read', conversationId: 'c' });
    expect(h.frames).toEqual([{ type: 'conversation:read', conversationId: 'c' }]);
  });

  it('reconnects with backoff after a drop, and refetches on the next ready', () => {
    const h = setup();
    h.socket.start();
    h.sockets[0]!.push({ type: 'ready', expiresAt: 1 });
    h.sockets[0]!.drop();
    const retry = h.due().pop()!;
    expect(retry.ms).toBe(1000);
    retry.fn();
    expect(h.sockets).toHaveLength(2);
    h.sockets[1]!.push({ type: 'ready', expiresAt: 1 });
    expect(h.ready()).toBe(2);
  });

  it('backs off further on repeated failures', () => {
    const h = setup();
    h.socket.start();
    h.sockets[0]!.drop();
    h.due().pop()!.fn();
    h.sockets[1]!.drop();
    expect(h.due().pop()!.ms).toBe(2000);
  });

  it('on an expired-token close (4401) it refreshes the token then reconnects with the new one', async () => {
    const h = setup();
    h.socket.start();
    h.sockets[0]!.push({ type: 'ready', expiresAt: 1 });
    h.sockets[0]!.drop(4401);
    await tick();
    expect(h.refreshes()).toBe(1);
    expect(h.sockets).toHaveLength(2);
    h.sockets[1]!.open();
    await tick();
    expect(h.sockets[1]!.sent[0]).toEqual({ type: 'auth', token: 'fresh' });
  });

  it('when the refresh fails it backs off instead of looping', async () => {
    const h = setup({ refresh: async () => { throw new Error('no'); } });
    h.socket.start();
    h.sockets[0]!.drop(4401);
    await tick();
    expect(h.sockets).toHaveLength(1);
    expect(h.due()).toHaveLength(1);
  });

  it('refreshes first when there is no token yet', async () => {
    const h = setup({ token: null });
    h.socket.start();
    h.sockets[0]!.open();
    await tick();
    expect(h.refreshes()).toBe(1);
    expect(h.sockets[0]!.sent[0]).toEqual({ type: 'auth', token: 'fresh' });
  });

  it('stop closes the socket and prevents reconnects', () => {
    const h = setup();
    h.socket.start();
    const ws = h.sockets[0]!;
    h.socket.stop();
    expect(ws.closed).toBe(true);
    ws.drop();
    expect(h.sockets).toHaveLength(1);
    expect(h.statuses[h.statuses.length - 1]).toBe('closed');
  });

  it('start twice does not open two sockets', () => {
    const h = setup();
    h.socket.start();
    h.socket.start();
    expect(h.sockets).toHaveLength(1);
  });

  it('reconnectNow skips the wait but not when already connected', () => {
    const h = setup();
    h.socket.start();
    h.socket.reconnectNow();
    expect(h.sockets).toHaveLength(1);
    h.sockets[0]!.drop();
    h.socket.reconnectNow();
    expect(h.sockets).toHaveLength(2);
  });

  it('a silent connection is dropped at the second ping and reconnects', () => {
    const h = setup();
    h.socket.start();
    h.sockets[0]!.push({ type: 'ready', expiresAt: 1 });
    const ping1 = h.due().pop()!;
    ping1.fn();
    expect(h.sockets[0]!.sent).toEqual([{ type: 'ping' }]);
    h.due().pop()!.fn(); // nothing heard since the ping
    expect(h.sockets[0]!.closed).toBe(true);
    expect(h.due().pop()!.ms).toBe(1000);
  });

  it('ignores events from a socket it has replaced', () => {
    const h = setup();
    h.socket.start();
    const old = h.sockets[0]!;
    old.drop();
    h.due().pop()!.fn();
    old.push({ type: 'conversation:read', conversationId: 'c' });
    expect(h.frames).toEqual([]);
  });
});
