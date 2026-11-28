import {
  CLOSE_BAD_HANDSHAKE,
  CLOSE_UNAUTHENTICATED,
  SOCKET_AUTH_TIMEOUT_MS,
  SOCKET_FRAME_WINDOW_MS,
  SOCKET_HEARTBEAT_MS,
  SOCKET_MAX_FRAMES_PER_WINDOW,
  SOCKET_MAX_PAYLOAD_BYTES,
  SOCKET_MAX_TOKEN_LENGTH,
} from '../config/realtime.js';
import type { RealtimeHub, ServerFrame } from './realtimeHub.js';

/** The part of a `ws` WebSocket this code uses, so the handshake rules can be tested with a fake. */
export interface SocketLike {
  send(data: string): void;
  close(code: number, reason: string): void;
  terminate(): void;
  ping(): void;
  on(event: 'message', listener: (data: { toString(): string; length?: number }, isBinary: boolean) => void): unknown;
  on(event: 'pong' | 'close', listener: () => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

export interface Authenticated {
  userId: string;
  /** When the access token used for the handshake expires (ms since epoch). */
  expiresAtMs: number;
}

export interface ConnectionOptions {
  /** Verifies an access token and that the account is active. Throws when it is not valid. */
  authenticate(token: string): Promise<Authenticated>;
  hub: RealtimeHub;
  authTimeoutMs?: number;
  heartbeatMs?: number;
  maxFrames?: number;
  frameWindowMs?: number;
}

/**
 * One browser connection, from open to close. Rules:
 *  1. The first frame must be {"type":"auth","token":"<access token>"} within the timeout (the token travels in a frame, not in the URL,
 *     so it never reaches a log). Anything else, or no frame, closes the connection.
 *  2. After that the browser may only send {"type":"ping"}. Messages are sent over REST (validated, stored, then pushed from the hub).
 *  3. Frames are size-limited and rate-limited; a connection that does not answer pings is dropped.
 */
export function handleConnection(socket: SocketLike, options: ConnectionOptions): void {
  const { authenticate, hub } = options;
  const maxFrames = options.maxFrames ?? SOCKET_MAX_FRAMES_PER_WINDOW;
  const frameWindowMs = options.frameWindowMs ?? SOCKET_FRAME_WINDOW_MS;

  let state: 'waiting' | 'authenticating' | 'ready' | 'closed' = 'waiting';
  let unregister: (() => void) | null = null;
  let alive = true;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let windowStart = Date.now();
  let frames = 0;

  const send = (frame: ServerFrame) => {
    try {
      socket.send(JSON.stringify(frame));
    } catch {
      // The socket is closing.
    }
  };
  const authTimer = setTimeout(() => fail(CLOSE_UNAUTHENTICATED, 'Authentication timeout'), options.authTimeoutMs ?? SOCKET_AUTH_TIMEOUT_MS);

  function cleanup(): void {
    state = 'closed';
    clearTimeout(authTimer);
    if (heartbeat) clearInterval(heartbeat);
    unregister?.();
    unregister = null;
  }

  function fail(code: number, reason: string): void {
    if (state === 'closed') return;
    cleanup();
    try {
      socket.close(code, reason);
    } catch {
      socket.terminate();
    }
  }

  socket.on('close', cleanup);
  socket.on('error', cleanup);
  socket.on('pong', () => {
    alive = true;
  });

  socket.on('message', (data, isBinary) => {
    if (state === 'closed') return;
    const now = Date.now();
    if (now - windowStart > frameWindowMs) {
      windowStart = now;
      frames = 0;
    }
    frames += 1;
    if (frames > maxFrames) return fail(1008, 'Too many frames');
    if (isBinary) return fail(CLOSE_BAD_HANDSHAKE, 'Text frames only');
    const text = data.toString();
    if (text.length > SOCKET_MAX_PAYLOAD_BYTES) return fail(1009, 'Frame too large');

    let frame: unknown;
    try {
      frame = JSON.parse(text);
    } catch {
      return fail(CLOSE_BAD_HANDSHAKE, 'Invalid frame');
    }
    const type = typeof frame === 'object' && frame !== null ? (frame as { type?: unknown }).type : undefined;

    if (state === 'ready') {
      if (type === 'ping') send({ type: 'pong' });
      return; // anything else is ignored: the browser has nothing else to say
    }
    if (state === 'authenticating' || type !== 'auth') return fail(CLOSE_BAD_HANDSHAKE, 'Expected an auth frame');
    const token = (frame as { token?: unknown }).token;
    if (typeof token !== 'string' || token === '' || token.length > SOCKET_MAX_TOKEN_LENGTH) return fail(CLOSE_BAD_HANDSHAKE, 'Invalid auth frame');

    state = 'authenticating';
    authenticate(token).then(
      (who) => {
        if (state !== 'authenticating') return; // closed while verifying
        clearTimeout(authTimer);
        state = 'ready';
        unregister = hub.register(who.userId, socket, who.expiresAtMs);
        heartbeat = setInterval(() => {
          if (!alive) {
            socket.terminate();
            return;
          }
          alive = false;
          try {
            socket.ping();
          } catch {
            socket.terminate();
          }
        }, options.heartbeatMs ?? SOCKET_HEARTBEAT_MS);
        heartbeat.unref?.();
        send({ type: 'ready', expiresAt: who.expiresAtMs });
      },
      () => fail(CLOSE_UNAUTHENTICATED, 'Unauthorized'),
    );
  });
}
