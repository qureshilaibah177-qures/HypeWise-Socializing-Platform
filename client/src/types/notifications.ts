/** Mirrors the server's notification shapes (server/src/types/notifications.ts). */
import type { AuthorData } from './content';

/** The kinds the server sends today. The client still copes with a kind it does not know (see utils/notificationText.ts). */
export type KnownNotificationType = 'POST_LIKE' | 'POST_COMMENT' | 'FOLLOW';

export interface NotificationData {
  id: string;
  /** A string, not the union: an older client must not break when the server adds a new kind. */
  type: KnownNotificationType | (string & {});
  createdAt: string;
  readAt: string | null;
  isRead: boolean;
  actor: AuthorData;
  /** The post this is about; null for a follow. `preview` is empty for a photo-only post. */
  post: { id: string; preview: string } | null;
  commentId: string | null;
}

export interface UnreadCount {
  count: number;
}

export interface MarkedAllRead {
  updated: number;
}
