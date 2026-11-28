import { NOTIFICATION_PREVIEW_LENGTH } from '../config/notifications.js';
import type { NotificationRecord, NotificationRepository } from '../repositories/notificationTypes.js';
import type { CursorPage } from '../types/content.js';
import type { NotificationType, NotificationView } from '../types/notifications.js';
import { decodeCursor, encodeCursor } from '../utils/cursor.js';
import { AppError } from '../utils/errors.js';
import { imagePath } from './profileViews.js';

/**
 * What the like, comment and follow services call. Every method is best-effort: it never throws, so a notification
 * problem can never fail the action that caused it. Doing something to your own post or profile notifies nobody.
 */
export interface NotificationRecorder {
  recordLike(actorId: string, recipientId: string, postId: string): Promise<void>;
  recordComment(actorId: string, recipientId: string, postId: string, commentId: string): Promise<void>;
  recordFollow(actorId: string, recipientId: string): Promise<void>;
}

interface WarnLogger {
  warn(context: object, message: string): void;
}

export interface NotificationServiceOptions {
  logger?: WarnLogger;
  now?: () => Date;
}

/** The start of a post's text on one line, shortened with an ellipsis. Empty for a photo-only post. */
export function previewOf(content: string, max = NOTIFICATION_PREVIEW_LENGTH): string {
  const oneLine = content.replace(/\s+/g, ' ').trim();
  return oneLine.length <= max ? oneLine : `${oneLine.slice(0, max - 1).trimEnd()}…`;
}

export function toNotificationView(record: NotificationRecord): NotificationView {
  return {
    id: record.id,
    type: record.type,
    createdAt: record.createdAt.toISOString(),
    readAt: record.readAt ? record.readAt.toISOString() : null,
    isRead: record.readAt !== null,
    actor: {
      id: record.actor.id,
      username: record.actor.username,
      firstName: record.actor.firstName,
      lastName: record.actor.lastName,
      avatarUrl: imagePath(record.actor.id, 'avatar', record.actor.avatarUpdatedAt),
    },
    post: record.post ? { id: record.post.id, preview: previewOf(record.post.content) } : null,
    commentId: record.commentId,
  };
}

export class NotificationService implements NotificationRecorder {
  private readonly logger: WarnLogger | undefined;
  private readonly now: () => Date;

  constructor(
    private readonly notifications: NotificationRepository,
    options: NotificationServiceOptions = {},
  ) {
    this.logger = options.logger;
    this.now = options.now ?? (() => new Date());
  }

  /* ---- reading and managing: always about the signed-in user's own notifications ---- */

  async list(viewerId: string, cursor: string | undefined, limit: number): Promise<CursorPage<NotificationView>> {
    const page = await this.notifications.list(viewerId, decodeCursor(cursor), limit);
    return { items: page.items.map(toNotificationView), nextCursor: page.next ? encodeCursor(page.next) : null };
  }

  async unreadCount(viewerId: string): Promise<{ count: number }> {
    return { count: await this.notifications.countUnread(viewerId) };
  }

  /** Idempotent. Someone else's notification and a missing one look the same (404), so ids cannot be probed. */
  async markRead(viewerId: string, notificationId: string): Promise<NotificationView> {
    const record = await this.notifications.markRead(notificationId, viewerId, this.now());
    if (!record) throw AppError.notFound('Notification not found.');
    return toNotificationView(record);
  }

  async markAllRead(viewerId: string): Promise<{ updated: number }> {
    return { updated: await this.notifications.markAllRead(viewerId, this.now()) };
  }

  /* ---- creating (best-effort) ---- */

  recordLike(actorId: string, recipientId: string, postId: string): Promise<void> {
    return this.record({ recipientId, actorId, type: 'POST_LIKE', postId, commentId: null, dedupeKey: `like:${postId}:${actorId}` });
  }

  recordComment(actorId: string, recipientId: string, postId: string, commentId: string): Promise<void> {
    return this.record({ recipientId, actorId, type: 'POST_COMMENT', postId, commentId, dedupeKey: `comment:${commentId}` });
  }

  recordFollow(actorId: string, recipientId: string): Promise<void> {
    return this.record({ recipientId, actorId, type: 'FOLLOW', postId: null, commentId: null, dedupeKey: `follow:${recipientId}:${actorId}` });
  }

  private async record(notification: {
    recipientId: string;
    actorId: string;
    type: NotificationType;
    postId: string | null;
    commentId: string | null;
    dedupeKey: string;
  }): Promise<void> {
    if (notification.recipientId === notification.actorId) return;
    try {
      // false = already notified earlier (even if that one was read): deliberately not resurfaced.
      await this.notifications.create(notification);
    } catch (error) {
      // Only the error class is logged: driver messages can echo connection details.
      this.logger?.warn({ type: notification.type, errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Could not create a notification');
    }
  }
}
