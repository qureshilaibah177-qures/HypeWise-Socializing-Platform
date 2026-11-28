import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';
import { SOCKET_MAX_PAYLOAD_BYTES, SOCKET_PATH } from '../config/realtime.js';
import { handleConnection, type ConnectionOptions, type SocketLike } from './handleConnection.js';

interface WarnLogger {
  warn(context: object, message: string): void;
}

export interface SocketServerOptions extends Pick<ConnectionOptions, 'authenticate' | 'hub'> {
  /** Browser origins allowed to connect (the same list CORS uses). A request without an Origin header is refused. */
  allowedOrigins: readonly string[];
  path?: string;
  logger?: WarnLogger;
}

/**
 * Attaches the WebSocket endpoint to the existing HTTP server (no second port). Only the upgrade request is handled here;
 * everything else about a connection is in handleConnection.
 */
export function attachSocketServer(server: Server, options: SocketServerOptions): { close(): void } {
  const path = options.path ?? SOCKET_PATH;
  const wss = new WebSocketServer({ noServer: true, maxPayload: SOCKET_MAX_PAYLOAD_BYTES });

  server.on('upgrade', (request, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(request.url ?? '', 'http://localhost').pathname;
    } catch {
      pathname = '';
    }
    if (pathname !== path) {
      socket.destroy();
      return;
    }
    const origin = request.headers.origin;
    if (!origin || !options.allowedOrigins.includes(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      handleConnection(ws as unknown as SocketLike, { authenticate: options.authenticate, hub: options.hub });
    });
  });

  return {
    close() {
      for (const client of wss.clients) client.terminate();
      wss.close();
    },
  };
}
