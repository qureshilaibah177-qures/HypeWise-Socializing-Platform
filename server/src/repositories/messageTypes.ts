import type { AuthorSummary, CursorPosition, KeysetPage } from './contentTypes.js';

/** Storage contract for conversations and messages. The Prisma implementation lives beside this file. */

/** Which side of the stored pair a user is. Internal to storage; it decides which counters belong to whom. */
export type Side = 'A' | 'B';

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  /** 1, 2, 3 ... within the conversation: the exact order. */
  number: number;
  body: string;
  clientId: string;
  createdAt: Date;
}

/** A conversation as seen by one participant. */
export interface ConversationRecord {
  id: string;
  /** The viewer's side. */
  side: Side;
  activityAt: Date;
  /** The other person (an active account: conversations with a deactivated one are never returned). */
  other: AuthorSummary;
  last: MessageRecord | null;
  unread: number;
  messageCount: number;
}

export interface NewMessage {
  conversationId: string;
  senderId: string;
  /** The sender's side, so the RECIPIENT's unread counter is the one that rises. */
  senderSide: Side;
  body: string;
  clientId: string;
  at: Date;
}

export interface MessageRepository {
  /** The one conversation between two people, created if needed (safe when both start it at once). */
  findOrCreate(userId: string, otherId: string): Promise<string>;
  /** Null unless the viewer is a participant AND the other account is active: not a participant, unknown and unavailable all look the same. */
  getForParticipant(conversationId: string, viewerId: string): Promise<ConversationRecord | null>;
  /** Conversations with at least one message, latest activity first. Those with a deactivated counterpart are left out. */
  list(viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<ConversationRecord>>;
  /** Of `otherIds`, the ids the viewer may message now: active accounts where either person follows the other. */
  messageableAmong(viewerId: string, otherIds: readonly string[]): Promise<Set<string>>;
  /**
   * Stores a message, numbers it, raises the recipient's unread counter and the conversation's activity, all in one transaction.
   * `created` is false when this sender already stored a message with this clientId (nothing changes then).
   */
  createMessage(input: NewMessage): Promise<{ message: MessageRecord; created: boolean }>;
  /** Newest first. `before` = the number of the last message already shown. `next` = the number to continue from, or null at the end. */
  listMessages(conversationId: string, before: number | null, limit: number): Promise<{ items: MessageRecord[]; next: number | null }>;
  /**
   * Marks everything the viewer has received so far as read. Messages that arrive while this runs stay unread.
   * @returns true if anything changed (false when there was nothing unread).
   */
  markRead(conversationId: string, viewerId: string): Promise<boolean>;
  /** Conversations with at least one unread message, among those `list` would show. */
  countUnreadConversations(viewerId: string): Promise<number>;
}
