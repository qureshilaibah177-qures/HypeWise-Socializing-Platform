import type { PrismaClient } from '../generated/prisma/client.js';
import type { NotificationType } from '../types/notifications.js';
import type { CursorPosition, KeysetPage } from './contentTypes.js';
import type { NewNotification, NotificationRecord, NotificationRepository } from './notificationTypes.js';
import { isForeignKeyViolation } from './prismaPostRepository.js';
import { isUniqueViolation } from './prismaUserRepository.js';

const SELECT = {
  id: true,
  type: true,
  createdAt: true,
  readAt: true,
  commentId: true,
  actor: { select: { id: true, username: true, firstName: true, lastName: true, avatarUpdatedAt: true } },
  post: { select: { id: true, content: true } },
} as const;

interface Row {
  id: string;
  type: string;
  createdAt: Date;
  readAt: Date | null;
  commentId: string | null;
  actor: { id: string; username: string; firstName: string; lastName: string; avatarUpdatedAt: Date | null };
  post: { id: string; content: string } | null;
}

const toRecord = (row: Row): NotificationRecord => ({
  id: row.id,
  type: row.type as NotificationType,
  createdAt: row.createdAt,
  readAt: row.readAt,
  actor: { ...row.actor },
  post: row.post ? { id: row.post.id, content: row.post.content } : null,
  commentId: row.commentId,
});

/** Notifications caused by a deactivated account are hidden everywhere (list, count, mark), so the three always agree. */
const visibleTo = (recipientId: string) => ({ recipientId, actor: { isActive: true } });

function keyset(after: CursorPosition | null) {
  if (!after) return [];
  return [{ OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] }];
}

export class PrismaNotificationRepository implements NotificationRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(notification: NewNotification): Promise<boolean> {
    try {
      await this.db.notification.create({ data: notification, select: { id: true } });
      return true;
    } catch (error) {
      // The unique dedupeKey rejects a repeat: "already notified", not a failure.
      if (isUniqueViolation(error)) return false;
      // The post was deleted between the action and this insert: nothing to notify about.
      if (isForeignKeyViolation(error)) return false;
      throw error;
    }
  }

  async list(recipientId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<NotificationRecord>> {
    const rows = await this.db.notification.findMany({
      where: { AND: [visibleTo(recipientId), ...keyset(after)] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: SELECT,
    });
    const items = rows.slice(0, limit).map((row) => toRecord(row as Row));
    const last = items[items.length - 1];
    return { items, next: rows.length > limit && last ? { createdAt: last.createdAt, id: last.id } : null };
  }

  countUnread(recipientId: string): Promise<number> {
    return this.db.notification.count({ where: { ...visibleTo(recipientId), readAt: null } });
  }

  async markRead(id: string, recipientId: string, at: Date): Promise<NotificationRecord | null> {
    const where = { id, ...visibleTo(recipientId) };
    // Only unread rows change, so a second call keeps the first read time.
    await this.db.notification.updateMany({ where: { ...where, readAt: null }, data: { readAt: at } });
    const row = await this.db.notification.findFirst({ where, select: SELECT });
    return row ? toRecord(row as Row) : null;
  }

  async markAllRead(recipientId: string, at: Date): Promise<number> {
    const result = await this.db.notification.updateMany({ where: { ...visibleTo(recipientId), readAt: null }, data: { readAt: at } });
    return result.count;
  }
}
