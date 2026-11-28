import { z } from 'zod';
import type { ServerFrame } from '@/types/messages';

const message = z.object({
  id: z.string(),
  conversationId: z.string(),
  senderId: z.string(),
  body: z.string(),
  createdAt: z.string(),
  clientId: z.string(),
});

const frame = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), expiresAt: z.number() }),
  z.object({ type: z.literal('pong') }),
  z.object({ type: z.literal('message:new'), conversationId: z.string(), message }),
  z.object({ type: z.literal('conversation:read'), conversationId: z.string() }),
]);

/** A frame from the server, or null for anything malformed or of a kind this client does not know. */
export function parseServerFrame(text: unknown): ServerFrame | null {
  if (typeof text !== 'string') return null;
  try {
    const parsed = frame.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** http://host:5000 -> ws://host:5000/ws (https -> wss). */
export function socketUrl(base: string): string {
  const url = new URL(base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws';
  url.search = '';
  return url.toString();
}

/** Reconnect delay: 1 s, 2 s, 4 s ... capped at 30 s, with up to half of it shaved off at random so a restart does not bring every browser back at once. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt));
  return Math.round(base * (0.5 + random() * 0.5));
}

/** Close codes the server uses (server/src/config/realtime.ts). */
export const CLOSE_UNAUTHENTICATED = 4401;
export const CLOSE_BAD_HANDSHAKE = 4400;
