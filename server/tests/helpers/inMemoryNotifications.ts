import { randomUUID } from 'node:crypto';
import type { CursorPosition, KeysetPage } from '../../src/repositories/contentTypes.js';
import type { NewNotification, NotificationRecord, NotificationRepository } from '../../src/repositories/notificationTypes.js';
import type { InMemoryContent } from './inMemoryContent.js';
import type { InMemoryUserRepository } from './inMemoryRepositories.js';

export interface NotificationRow extends NewNotification {
  id: string;
  createdAt: Date;
  readAt: Date | null;
}

/**
 * Test double for notifications. It mimics the database rules that matter: a unique dedupeKey, notifications going
 * away with their post (cascade), and only active actors being visible (list, count and mark agree).
 */
export class InMemoryNotifications implements NotificationRepository {
  readonly rows: NotificationRow[] = [];
  /** Set to make every create fail, to test that notification problems never break the action that caused them. */
  failCreate: Error | null = null;

  constructor(
    private readonly users: InMemoryUserRepository,
    private readonly content: InMemoryContent,
  ) {}

  async create(notification: NewNotification): Promise<boolean> {
    if (this.failCreate) throw this.failCreate;
    if (this.rows.some((row) => row.dedupeKey === notification.dedupeKey)) return false;
    if (notification.postId && !this.content.postRows.has(notification.postId)) return false;
    this.rows.push({ ...notification, id: randomUUID(), createdAt: this.content.tick(), readAt: null });
    return true;
  }

  /** Rows that still exist: a post's notifications are removed with the post. */
  private alive(): NotificationRow[] {
    return this.rows.filter((row) => !row.postId || this.content.postRows.has(row.postId));
  }

  private visible(recipientId: string): NotificationRow[] {
    return this.alive().filter((row) => row.recipientId === recipientId && this.users.users.get(row.actorId)?.isActive === true);
  }

  private record(row: NotificationRow): NotificationRecord {
    const actor = this.users.users.get(row.actorId)!;
    const post = row.postId ? this.content.postRows.get(row.postId) : undefined;
    return {
      id: row.id,
      type: row.type,
      createdAt: row.createdAt,
      readAt: row.readAt,
      actor: { id: actor.id, username: actor.username, firstName: actor.firstName, lastName: actor.lastName, avatarUpdatedAt: null },
      post: post ? { id: post.id, content: post.content } : null,
      commentId: row.commentId,
    };
  }

  async list(recipientId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<NotificationRecord>> {
    const sorted = this.visible(recipientId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1));
    const rest = after
      ? sorted.filter((row) => row.createdAt.getTime() < after.createdAt.getTime() || (row.createdAt.getTime() === after.createdAt.getTime() && row.id < after.id))
      : sorted;
    const items = rest.slice(0, limit).map((row) => this.record(row));
    const last = items[items.length - 1];
    return { items, next: rest.length > limit && last ? { createdAt: last.createdAt, id: last.id } : null };
  }

  async countUnread(recipientId: string): Promise<number> {
    return this.visible(recipientId).filter((row) => row.readAt === null).length;
  }

  async markRead(id: string, recipientId: string, at: Date): Promise<NotificationRecord | null> {
    const row = this.visible(recipientId).find((candidate) => candidate.id === id);
    if (!row) return null;
    if (row.readAt === null) row.readAt = at;
    return this.record(row);
  }

  async markAllRead(recipientId: string, at: Date): Promise<number> {
    const unread = this.visible(recipientId).filter((row) => row.readAt === null);
    for (const row of unread) row.readAt = at;
    return unread.length;
  }
}
