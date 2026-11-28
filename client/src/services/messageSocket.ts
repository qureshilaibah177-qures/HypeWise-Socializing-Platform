import type { ServerFrame, SocketStatus } from '@/types/messages';
import { backoffDelay, CLOSE_UNAUTHENTICATED, parseServerFrame } from '@/utils/messageSocketRules';

/**
 * A handler the way the DOM declares it: it receives the event. Declared as a method type so a handler that only needs part of
 * the event (`{ data }`, `{ code }`) and a test fake that passes only that part are both accepted.
 */
type Handler<E> = { bivarianceHack(event: E): void }['bivarianceHack'];

/** The part of the browser WebSocket this uses (a native `WebSocket` satisfies it; tests pass a fake). */
export interface WebSocketLike {
  onopen: Handler<Event> | null;
  onmessage: Handler<{ data: unknown }> | null;
  onclose: Handler<{ code: number }> | null;
  onerror: Handler<Event> | null;
  send(data: string): void;
  close(): void;
}

export interface MessageSocketDeps {
  url: string;
  createSocket(url: string): WebSocketLike;
  /** The current access token, or null when there is none. */
  getToken(): string | null;
  /** Gets a new access token (rejects when the session is over). */
  refreshToken(): Promise<string>;
  onFrame(frame: ServerFrame): void;
  onStatus(status: SocketStatus): void;
  /** Called every time the socket becomes ready. After a reconnect, anything sent in the gap is fetched over REST. */
  onReady(): void;
  schedule?(fn: () => void, ms: number): () => void;
  random?(): number;
  pingEveryMs?: number;
}

const defaultSchedule = (fn: () => void, ms: number) => {
  const id = setTimeout(fn, ms);
  return () => clearTimeout(id);
};

/**
 * One connection that keeps itself alive: signs in with a first frame (the token is never in the URL), reconnects with backoff,
 * gets a new token when the server closes it for an expired one, and drops a connection that has gone silent. It only
 * delivers what the server pushes; sending goes over REST.
 */
export class MessageSocket {
  private socket: WebSocketLike | null = null;
  private stopped = true;
  private attempt = 0;
  private cancelRetry: (() => void) | null = null;
  private cancelPing: (() => void) | null = null;
  private heardSincePing = true;
  private readonly schedule: NonNullable<MessageSocketDeps['schedule']>;

  constructor(private readonly deps: MessageSocketDeps) {
    this.schedule = deps.schedule ?? defaultSchedule;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.cancelRetry?.();
    this.cancelPing?.();
    this.cancelRetry = this.cancelPing = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      try {
        socket.close();
      } catch {
        // Already closed.
      }
    }
    this.deps.onStatus('closed');
  }

  /** The browser came back online or the tab woke up: do not wait out the backoff. */
  reconnectNow(): void {
    if (this.stopped || this.socket) return;
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.connect();
  }

  private connect(): void {
    if (this.stopped || this.socket) return;
    this.deps.onStatus('connecting');
    let socket: WebSocketLike;
    try {
      socket = this.deps.createSocket(this.deps.url);
    } catch {
      this.retry();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      void this.signIn(socket);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      this.heardSincePing = true;
      const frame = parseServerFrame(event.data);
      if (!frame) return;
      if (frame.type === 'ready') {
        this.attempt = 0;
        this.deps.onStatus('open');
        this.startPing(socket);
        this.deps.onReady();
        return;
      }
      if (frame.type !== 'pong') this.deps.onFrame(frame);
    };
    socket.onerror = () => undefined; // onclose follows
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.cancelPing?.();
      this.cancelPing = null;
      this.deps.onStatus('closed');
      if (this.stopped) return;
      if (event.code === CLOSE_UNAUTHENTICATED) void this.renewAndReconnect();
      else this.retry();
    };
  }

  private async signIn(socket: WebSocketLike): Promise<void> {
    let token = this.deps.getToken();
    try {
      token ??= await this.deps.refreshToken();
    } catch {
      token = null;
    }
    if (this.socket !== socket) return;
    if (!token) {
      socket.close();
      return;
    }
    socket.send(JSON.stringify({ type: 'auth', token }));
  }

  /** The server closes a connection whose token expired (or was rejected): refresh once, then reconnect at once. */
  private async renewAndReconnect(): Promise<void> {
    try {
      await this.deps.refreshToken();
    } catch {
      this.retry();
      return;
    }
    if (this.stopped) return;
    this.connect();
  }

  private retry(): void {
    if (this.stopped) return;
    const delay = backoffDelay(this.attempt, this.deps.random);
    this.attempt += 1;
    this.cancelRetry?.();
    this.cancelRetry = this.schedule(() => {
      this.cancelRetry = null;
      this.connect();
    }, delay);
  }

  /** A connection that can be half-open (laptop sleep, dropped wifi) shows no close event: if nothing was heard since the last ping, drop it. */
  private startPing(socket: WebSocketLike): void {
    this.cancelPing?.();
    this.heardSincePing = true;
    const every = this.deps.pingEveryMs ?? 25_000;
    const tick = () => {
      if (this.socket !== socket) return;
      if (!this.heardSincePing) {
        socket.close();
        socket.onclose?.({ code: 1006 });
        return;
      }
      this.heardSincePing = false;
      try {
        socket.send(JSON.stringify({ type: 'ping' }));
      } catch {
        // onclose follows.
      }
      this.cancelPing = this.schedule(tick, every);
    };
    this.cancelPing = this.schedule(tick, every);
  }
}
