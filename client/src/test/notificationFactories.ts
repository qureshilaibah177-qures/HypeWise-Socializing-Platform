import type { NotificationData } from '@/types/notifications';

const actor = { id: 'u2', username: 'grace-hopper', firstName: 'Grace', lastName: 'Hopper', avatarUrl: null };

export function makeNotification(overrides: Partial<NotificationData> = {}): NotificationData {
  return {
    id: 'n1',
    type: 'POST_LIKE',
    createdAt: '2026-11-01T10:00:00.000Z',
    readAt: null,
    isRead: false,
    actor,
    post: { id: 'p1', preview: 'Hello campus' },
    commentId: null,
    ...overrides,
  };
}

/** A notification that has been read. */
export const readOne = (overrides: Partial<NotificationData> = {}): NotificationData =>
  makeNotification({ isRead: true, readAt: '2026-11-01T11:00:00.000Z', ...overrides });
