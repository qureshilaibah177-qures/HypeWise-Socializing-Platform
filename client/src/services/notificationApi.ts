import type { CursorPage } from '@/types/content';
import type { MarkedAllRead, NotificationData, UnreadCount } from '@/types/notifications';
import { api } from './api';

/** The server's default page size, sent explicitly so the list does not silently follow the posts' PAGE_SIZE. */
export const NOTIFICATION_PAGE_SIZE = 20;

export function notificationListPath(cursor: string | undefined): string {
  const params = new URLSearchParams({ limit: String(NOTIFICATION_PAGE_SIZE) });
  if (cursor) params.set('cursor', cursor);
  return `/notifications?${params.toString()}`;
}

export const notificationApi = {
  list: (cursor: string | undefined, signal?: AbortSignal) => api.get<CursorPage<NotificationData>>(notificationListPath(cursor), signal),
  unreadCount: (signal?: AbortSignal) => api.get<UnreadCount>('/notifications/unread-count', signal),
  markRead: (id: string) => api.post<NotificationData>(`/notifications/${encodeURIComponent(id)}/read`),
  markAllRead: () => api.post<MarkedAllRead>('/notifications/read-all'),
};
