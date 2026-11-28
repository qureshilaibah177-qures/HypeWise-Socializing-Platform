/** What happened. A plain string in the database (SQL Server has no native enums in Prisma); the code is the only writer. */
export const NOTIFICATION_TYPES = ['POST_LIKE', 'POST_COMMENT', 'FOLLOW'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationActorView {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  /** Server path of the avatar, or null. */
  avatarUrl: string | null;
}

/** The post a notification is about; null for a follow. `preview` is the start of the text, empty for a photo-only post. */
export interface NotificationPostView {
  id: string;
  preview: string;
}

export interface NotificationView {
  id: string;
  type: NotificationType;
  createdAt: string;
  readAt: string | null;
  isRead: boolean;
  actor: NotificationActorView;
  post: NotificationPostView | null;
  commentId: string | null;
}
