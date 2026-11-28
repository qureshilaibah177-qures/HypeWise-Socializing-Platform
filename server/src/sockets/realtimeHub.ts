import { CLOSE_TOO_MANY_CONNECTIONS, CLOSE_UNAUTHENTICATED, SOCKET_MAX_CONNECTIONS_PER_USER } from '../config/realtime.js';
import type { MessageEvents } from '../services/messageService.js';

/** What the hub needs from a socket (a `ws` WebSocket fits; tests use a fake). */
export interface Connection {
  send(text: string): void;
  close(code: number, reason: string): void;
}

interface WarnLogger {
  warn(context: object, message: string): void;
}

export interface RealtimeHubOptions {
  maxConnectionsPerUser?: number;
  logger?: WarnLogger;
  now?: () => number;
}

/** Frames the server pushes to browsers. */
export type ServerFrame =
  | { type: 'ready'; expiresAt: number }
  | { type: 'pong' }
  | { type: 'message:new'; conversationId: string; message: unknown }
  | { type: 'conversation:read'; conversationId: string };

/**
 * Who is connected, by user, and delivery to them. It carries delivery only: messages are always stored first (MessageService),
 * and a browser that missed an event (offline, reconnecting) refetches over REST. Nothing here decides who may see what: the
 * service names the two participants, and the hub sends only to those two users' own connections.
 */
export class RealtimeHub implements MessageEvents {
  private readonly byUser = new Map<string, Map<Connection, ReturnType<typeof setTimeout>>>();
  private readonly max: number;
  private readonly logger: WarnLogger | undefined;
  private readonly now: () => number;

  constructor(options: RealtimeHubOptions = {}) {
    this.max = options.maxConnectionsPerUser ?? SOCKET_MAX_CONNECTIONS_PER_USER;
    this.logger = options.logger;
    this.now = options.now ?? Date.now;
  }

  /**
   * Adds an authenticated connection. It is closed by the hub when the access token it presented expires (the browser then
   * refreshes its token and reconnects), so a session that has ended stops receiving messages within one token lifetime.
   * @returns a function that removes the connection (call it when the socket closes).
   */
  register(userId: string, connection: Connection, expiresAtMs: number): () => void {
    const key = userId.toLowerCase();
    let connections = this.byUser.get(key);
    if (!connections) {
      connections = new Map();
      this.byUser.set(key, connections);
    }
    // Too many tabs: drop the oldest.
    while (connections.size >= this.max) {
      const oldest = connections.keys().next().value as Connection;
      this.remove(key, oldest);
      this.safeClose(oldest, CLOSE_TOO_MANY_CONNECTIONS, 'Too many connections');
    }
    const timer = setTimeout(() => {
      this.remove(key, connection);
      this.safeClose(connection, CLOSE_UNAUTHENTICATED, 'Token expired');
    }, Math.max(0, expiresAtMs - this.now()));
    timer.unref?.();
    connections.set(connection, timer);
    return () => this.remove(key, connection);
  }

  private remove(key: string, connection: Connection): void {
    const connections = this.byUser.get(key);
    const timer = connections?.get(connection);
    if (!connections || timer === undefined) return;
    clearTimeout(timer);
    connections.delete(connection);
    if (connections.size === 0) this.byUser.delete(key);
  }

  private safeClose(connection: Connection, code: number, reason: string): void {
    try {
      connection.close(code, reason);
    } catch {
      // Already closing.
    }
  }

  connectionCount(userId: string): number {
    return this.byUser.get(userId.toLowerCase())?.size ?? 0;
  }

  /** Sends one frame to every connection the user has. A broken connection never stops the others. */
  sendTo(userId: string, frame: ServerFrame): void {
    const connections = this.byUser.get(userId.toLowerCase());
    if (!connections) return;
    const text = JSON.stringify(frame);
    for (const connection of [...connections.keys()]) {
      try {
        connection.send(text);
      } catch (error) {
        this.logger?.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Could not send to a socket');
      }
    }
  }

  messageCreated(event: Parameters<MessageEvents['messageCreated']>[0]): void {
    const frame: ServerFrame = { type: 'message:new', conversationId: event.conversationId, message: event.message };
    this.sendTo(event.recipientId, frame);
    // The sender's other tabs show it too (the tab that sent it already has it; the browser matches by clientId).
    this.sendTo(event.senderId, frame);
  }

  conversationRead(event: Parameters<MessageEvents['conversationRead']>[0]): void {
    this.sendTo(event.readerId, { type: 'conversation:read', conversationId: event.conversationId });
  }

  /** Closes everything (server shutdown). */
  closeAll(code: number, reason: string): void {
    for (const [key, connections] of [...this.byUser]) {
      for (const connection of [...connections.keys()]) {
        this.remove(key, connection);
        this.safeClose(connection, code, reason);
      }
    }
  }
}
