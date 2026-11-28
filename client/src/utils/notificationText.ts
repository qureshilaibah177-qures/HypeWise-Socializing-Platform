import type { NotificationData } from '@/types/notifications';

export function actorName(notification: NotificationData): string {
  const { firstName, lastName, username } = notification.actor;
  return `${firstName} ${lastName}`.trim() || username;
}

/** What the actor did, to follow their name: "Ada Lovelace" + "liked your post". Unknown kinds get a neutral line. */
export function actionText(notification: NotificationData): string {
  switch (notification.type) {
    case 'POST_LIKE':
      return 'liked your post';
    case 'POST_COMMENT':
      return 'commented on your post';
    case 'FOLLOW':
      return 'started following you';
    default:
      return 'has new activity for you';
  }
}

export const profilePath = (username: string): string => `/in/${encodeURIComponent(username)}`;
export const postPath = (postId: string): string => `/posts/${encodeURIComponent(postId)}`;

/**
 * Where opening a notification leads, or null when there is nowhere sensible to go.
 * Follow -> the follower's profile. Like -> the post. Comment -> the post with its comments open (no scrolling to the
 * comment: it may be on a page that is not loaded). Unknown kind -> the post if there is one, otherwise nowhere.
 */
export function notificationLink(notification: NotificationData): string | null {
  switch (notification.type) {
    case 'FOLLOW':
      return profilePath(notification.actor.username);
    case 'POST_LIKE':
      return notification.post ? postPath(notification.post.id) : null;
    case 'POST_COMMENT':
      return notification.post ? `${postPath(notification.post.id)}?comments=1` : null;
    default:
      return notification.post ? postPath(notification.post.id) : null;
  }
}

/** The post preview line, or null when there is none to show (follows, photo-only posts). */
export function previewText(notification: NotificationData): string | null {
  const text = notification.post?.preview.trim();
  return text ? text : null;
}

export const BADGE_MAX = 99;

/** The badge text: nothing for zero (or unknown), the number up to 99, then "99+". */
export function badgeLabel(count: number | undefined): string | null {
  if (count === undefined || !Number.isFinite(count) || count <= 0) return null;
  return count > BADGE_MAX ? `${BADGE_MAX}+` : String(Math.floor(count));
}

/** Accessible name for a link that carries a badge: "Notifications, 3 unread" or just "Notifications". */
export function labelWithCount(label: string, count: number | undefined): string {
  const badge = badgeLabel(count);
  return badge === null ? label : `${label}, ${badge} unread`;
}
