/**
 * Pure helpers that keep the cached notification list and the unread count in step with what the user just did.
 * They know nothing about React Query: they take and return plain values, so the rules (above all "marking an
 * already-read notification again must never lower the count a second time") are testable on their own.
 */
import type { NotificationData } from '@/types/notifications';
import type { InfiniteData } from './postCache';

export type NotificationPages = InfiniteData<NotificationData> | undefined;

export interface NotificationCacheState {
  pages: NotificationPages;
  /** undefined = not loaded yet. */
  unread: number | undefined;
}

export function allNotifications(data: NotificationPages): NotificationData[] {
  return data ? data.pages.flatMap((page) => page.items) : [];
}

export function findNotification(data: NotificationPages, id: string): NotificationData | undefined {
  return allNotifications(data).find((item) => item.id === id);
}

export function unreadIds(data: NotificationPages): string[] {
  return allNotifications(data)
    .filter((item) => !item.isRead)
    .map((item) => item.id);
}

/** Applies `fn` to one item. Pages without the item keep their identity; no item at all returns the same data. */
function mapOne(data: NotificationPages, id: string, fn: (item: NotificationData) => NotificationData | null): NotificationPages {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    if (!page.items.some((item) => item.id === id)) return page;
    changed = true;
    const items: NotificationData[] = [];
    for (const item of page.items) {
      if (item.id !== id) items.push(item);
      else {
        const next = fn(item);
        if (next) items.push(next);
      }
    }
    return { ...page, items };
  });
  return changed ? { ...data, pages } : data;
}

const asRead = (item: NotificationData, readAt: string): NotificationData => (item.isRead ? item : { ...item, isRead: true, readAt });
const asUnread = (item: NotificationData): NotificationData => (item.isRead ? { ...item, isRead: false, readAt: null } : item);

export const replaceNotification = (data: NotificationPages, next: NotificationData): NotificationPages => mapOne(data, next.id, () => next);
export const removeNotification = (data: NotificationPages, id: string): NotificationPages => mapOne(data, id, () => null);

/** Never goes below zero, and an unknown count stays unknown. */
export function adjustCount(count: number | undefined, delta: number): number | undefined {
  return count === undefined ? undefined : Math.max(0, count + delta);
}

/**
 * Marks one notification read. The count drops only when this call is what turned the item from unread to read:
 * a second click, a double submit or an item that is not in the cache changes nothing.
 */
export function applyMarkRead(state: NotificationCacheState, id: string, readAt: string): { state: NotificationCacheState; changed: boolean } {
  const item = findNotification(state.pages, id);
  if (!item || item.isRead) return { state, changed: false };
  return {
    state: { pages: mapOne(state.pages, id, (current) => asRead(current, readAt)), unread: adjustCount(state.unread, -1) },
    changed: true,
  };
}

/** Undoes applyMarkRead after a failed request. Only an item that is read right now is touched, so the count rises at most once. */
export function applyMarkUnread(state: NotificationCacheState, id: string): NotificationCacheState {
  const item = findNotification(state.pages, id);
  if (!item || !item.isRead) return state;
  return { pages: mapOne(state.pages, id, asUnread), unread: adjustCount(state.unread, 1) };
}

export function applyMarkAllRead(state: NotificationCacheState, readAt: string): NotificationCacheState {
  if (!state.pages) return { pages: state.pages, unread: 0 };
  return {
    pages: { ...state.pages, pages: state.pages.pages.map((page) => ({ ...page, items: page.items.map((item) => asRead(item, readAt)) })) },
    unread: 0,
  };
}

/** Undoes applyMarkAllRead: the items that were unread become unread again and the earlier count comes back. */
export function restoreUnread(state: NotificationCacheState, ids: readonly string[], previousCount: number | undefined): NotificationCacheState {
  const wanted = new Set(ids);
  const pages = state.pages
    ? { ...state.pages, pages: state.pages.pages.map((page) => ({ ...page, items: page.items.map((item) => (wanted.has(item.id) ? asUnread(item) : item)) })) }
    : state.pages;
  return { pages, unread: previousCount };
}

/** The poll saw a higher count than before: something new arrived, so the list on screen is out of date. */
export function shouldRefreshList(previous: number | undefined, next: number | undefined): boolean {
  return previous !== undefined && next !== undefined && next > previous;
}
