import { describe, expect, it } from 'vitest';
import { makeNotification, readOne } from '@/test/notificationFactories';
import { pagesOf } from '@/test/factories';
import type { NotificationData } from '@/types/notifications';
import {
  adjustCount,
  allNotifications,
  applyMarkAllRead,
  applyMarkRead,
  applyMarkUnread,
  findNotification,
  removeNotification,
  replaceNotification,
  restoreUnread,
  shouldRefreshList,
  unreadIds,
  type NotificationCacheState,
} from './notificationCache';

const NOW = '2026-11-02T09:00:00.000Z';

function state(unread = 2): NotificationCacheState {
  return {
    pages: pagesOf<NotificationData>(
      { items: [makeNotification({ id: 'a' }), readOne({ id: 'b' })], nextCursor: 'c1' },
      { items: [makeNotification({ id: 'c' })] },
    ),
    unread,
  };
}

describe('applyMarkRead', () => {
  it('marks an unread item read and lowers the count by one', () => {
    const { state: next, changed } = applyMarkRead(state(), 'a', NOW);
    expect(changed).toBe(true);
    expect(next.unread).toBe(1);
    expect(findNotification(next.pages, 'a')).toMatchObject({ isRead: true, readAt: NOW });
    expect(findNotification(next.pages, 'c')?.isRead).toBe(false);
  });

  it('never lowers the count twice for the same notification', () => {
    const first = applyMarkRead(state(), 'a', NOW);
    const second = applyMarkRead(first.state, 'a', '2026-11-02T09:00:05.000Z');
    expect(second.changed).toBe(false);
    expect(second.state).toBe(first.state);
    expect(second.state.unread).toBe(1);
    expect(findNotification(second.state.pages, 'a')?.readAt).toBe(NOW);
  });

  it('does nothing for an item that was already read or is not in the cache', () => {
    const s = state();
    expect(applyMarkRead(s, 'b', NOW)).toEqual({ state: s, changed: false });
    expect(applyMarkRead(s, 'nope', NOW)).toEqual({ state: s, changed: false });
    expect(applyMarkRead({ pages: undefined, unread: 3 }, 'a', NOW).changed).toBe(false);
  });

  it('leaves an unknown count unknown and never goes below zero', () => {
    expect(applyMarkRead(state(0), 'a', NOW).state.unread).toBe(0);
    const unknown: NotificationCacheState = { ...state(), unread: undefined };
    expect(applyMarkRead(unknown, 'a', NOW).state.unread).toBeUndefined();
  });

  it('keeps the identity of pages it did not touch', () => {
    const s = state();
    const { state: next } = applyMarkRead(s, 'a', NOW);
    expect(next.pages!.pages[1]).toBe(s.pages!.pages[1]);
  });
});

describe('applyMarkUnread (undoing a failed mark)', () => {
  it('puts the item back and raises the count once', () => {
    const marked = applyMarkRead(state(), 'a', NOW).state;
    const undone = applyMarkUnread(marked, 'a');
    expect(findNotification(undone.pages, 'a')).toMatchObject({ isRead: false, readAt: null });
    expect(undone.unread).toBe(2);
    expect(applyMarkUnread(undone, 'a')).toBe(undone);
  });
});

describe('applyMarkAllRead and restoreUnread', () => {
  it('marks every loaded item read and sets the count to zero; items keep their earlier read time', () => {
    const next = applyMarkAllRead(state(), NOW);
    expect(next.unread).toBe(0);
    expect(allNotifications(next.pages).every((item) => item.isRead)).toBe(true);
    expect(findNotification(next.pages, 'b')?.readAt).toBe('2026-11-01T11:00:00.000Z');
    expect(findNotification(next.pages, 'a')?.readAt).toBe(NOW);
  });

  it('restores exactly the items that were unread, and the earlier count', () => {
    const before = state(7);
    const ids = unreadIds(before.pages);
    expect(ids).toEqual(['a', 'c']);
    const restored = restoreUnread(applyMarkAllRead(before, NOW), ids, before.unread);
    expect(unreadIds(restored.pages)).toEqual(['a', 'c']);
    expect(findNotification(restored.pages, 'b')?.isRead).toBe(true);
    expect(restored.unread).toBe(7);
  });

  it('copes with nothing loaded', () => {
    expect(applyMarkAllRead({ pages: undefined, unread: 4 }, NOW)).toEqual({ pages: undefined, unread: 0 });
  });
});

describe('replace and remove', () => {
  it('replaces an item with the server copy', () => {
    const next = replaceNotification(state().pages, readOne({ id: 'a', readAt: '2026-11-01T12:00:00.000Z' }));
    expect(findNotification(next, 'a')?.readAt).toBe('2026-11-01T12:00:00.000Z');
  });
  it('removes an item and returns the same data when it is not there', () => {
    const s = state();
    expect(findNotification(removeNotification(s.pages, 'a'), 'a')).toBeUndefined();
    expect(removeNotification(s.pages, 'zzz')).toBe(s.pages);
  });
});

describe('small helpers', () => {
  it('adjustCount', () => {
    expect(adjustCount(5, -1)).toBe(4);
    expect(adjustCount(0, -1)).toBe(0);
    expect(adjustCount(undefined, 1)).toBeUndefined();
  });
  it('shouldRefreshList only when the count went up from a known value', () => {
    expect(shouldRefreshList(2, 3)).toBe(true);
    expect(shouldRefreshList(3, 3)).toBe(false);
    expect(shouldRefreshList(3, 2)).toBe(false);
    expect(shouldRefreshList(undefined, 5)).toBe(false);
    expect(shouldRefreshList(2, undefined)).toBe(false);
  });
});
