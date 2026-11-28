import type { AuthorSummary, CursorPosition, KeysetPage } from './contentTypes.js';
import type { NotificationType } from '../types/notifications.js';

/** Storage contract for notifications. The Prisma implementation lives beside this file. */

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  createdAt: Date;
  readAt: Date | null;
  actor: AuthorSummary;
  /** The post's id and full text (the service shortens it); null for a follow. */
  post: { id: string; content: string } | null;
  commentId: string | null;
}

export interface NewNotification {
  recipientId: string;
  actorId: string;
  type: NotificationType;
  postId: string | null;
  commentId: string | null;
  /** Unique. A second notification with the same key is never stored (see schema.prisma). */
  dedupeKey: string;
}

export interface NotificationRepository {
  /** @returns false when a notification with this dedupeKey already exists (nothing is stored then). */
  create(notification: NewNotification): Promise<boolean>;
  /** Newest first. Only notifications whose actor is an active account are returned. */
  list(recipientId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<NotificationRecord>>;
  /** Unread notifications that `list` would show. */
  countUnread(recipientId: string): Promise<number>;
  /** Marks one of the recipient's notifications read (keeping an earlier read time). @returns it, or null when it is not theirs or does not exist. */
  markRead(id: string, recipientId: string, at: Date): Promise<NotificationRecord | null>;
  /** @returns how many notifications changed from unread to read. */
  markAllRead(recipientId: string, at: Date): Promise<number>;
}
