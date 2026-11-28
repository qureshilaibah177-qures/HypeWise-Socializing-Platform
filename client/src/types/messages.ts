/** Mirrors the server's messaging shapes (server/src/types/messages.ts). */
import type { AuthorData } from './content';

export interface MessageData {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  /** Made by the sender's browser; matches the stored message to the one shown while it was being sent. */
  clientId: string;
}

/** A message in the thread on screen: stored ones have no status; the others are only in this browser so far. */
export interface ThreadMessage extends MessageData {
  status?: 'sending' | 'failed';
}

export interface ConversationData {
  id: string;
  other: AuthorData;
  lastMessage: { id: string; senderId: string; preview: string; createdAt: string } | null;
  /** Messages from the other person the viewer has not read. */
  unreadCount: number;
  activityAt: string;
  /** False once neither follows the other: history stays readable, sending is refused. */
  canMessage: boolean;
}

export interface UnreadConversations {
  count: number;
}

/** What the server pushes over the socket. */
export type ServerFrame =
  | { type: 'ready'; expiresAt: number }
  | { type: 'pong' }
  | { type: 'message:new'; conversationId: string; message: MessageData }
  | { type: 'conversation:read'; conversationId: string };

export type SocketStatus = 'connecting' | 'open' | 'closed';
