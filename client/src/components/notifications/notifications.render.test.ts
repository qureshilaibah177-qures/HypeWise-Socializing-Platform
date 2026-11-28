import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ApiClientError } from '@/services/api';
import { makePost } from '@/test/factories';
import { makeNotification, readOne } from '@/test/notificationFactories';
import { PostPageView, type PostPageViewProps } from '../posts/PostPageView';
import { NotificationBadge } from './NotificationBadge';
import { NotificationItemView, type NotificationItemViewProps } from './NotificationItemView';
import { NotificationListView, type NotificationListViewProps } from './NotificationListView';

const html = (element: ReactElement) => renderToStaticMarkup(createElement(MemoryRouter, null, element));
const noop = () => undefined;
const NOW = Date.parse('2026-11-01T10:30:00.000Z');

const item = (overrides: Partial<NotificationItemViewProps> = {}) =>
  html(createElement('ul', null, createElement(NotificationItemView, { notification: makeNotification(), now: NOW, onOpen: noop, onMarkRead: noop, ...overrides })));

function list(overrides: Partial<NotificationListViewProps> = {}) {
  return html(
    createElement(NotificationListView, {
      isPending: false,
      loadError: null,
      refreshFailed: false,
      loadMoreFailed: false,
      notifications: [makeNotification()],
      hasNextPage: false,
      isFetchingNextPage: false,
      now: NOW,
      onRetry: noop,
      onLoadMore: noop,
      onOpen: noop,
      onMarkRead: noop,
      ...overrides,
    }),
  );
}

describe('NotificationItemView', () => {
  it('shows the actor, the action, the post preview and the relative time', () => {
    const out = item();
    expect(out).toContain('Grace Hopper');
    expect(out).toContain('liked your post');
    expect(out).toContain('Hello campus');
    expect(out).toContain('30m');
    expect(out).toContain('dateTime="2026-11-01T10:00:00.000Z"');
  });

  it('an unread row is marked unread, tinted, and has a mark-as-read button', () => {
    const out = item();
    expect(out).toContain('data-unread="true"');
    expect(out).toContain('bg-accent-soft/50');
    expect(out).toContain('Mark the notification from Grace Hopper as read');
    expect(out).toContain('>Unread<');
  });

  it('a read row has no unread styling and no mark-as-read button', () => {
    const out = item({ notification: readOne() });
    expect(out).toContain('data-unread="false"');
    expect(out).not.toContain('bg-accent-soft/50');
    expect(out).not.toContain('as read');
    expect(out).not.toContain('>Unread<');
  });

  it('a like opens the post, a comment opens it with comments, a follow opens the profile', () => {
    expect(item({ notification: makeNotification({ type: 'POST_LIKE', post: { id: 'p7', preview: 'x' } }) })).toContain('href="/posts/p7"');
    expect(item({ notification: makeNotification({ type: 'POST_COMMENT', post: { id: 'p7', preview: 'x' }, commentId: 'c1' }) })).toContain('href="/posts/p7?comments=1"');
    const follow = item({ notification: makeNotification({ type: 'FOLLOW', post: null }) });
    expect(follow).toContain('href="/in/grace-hopper"');
    expect(follow).toContain('started following you');
    expect(follow).not.toContain('border-l-2');
  });

  it('omits the preview line for a photo-only post', () => {
    expect(item({ notification: makeNotification({ post: { id: 'p1', preview: '' } }) })).not.toContain('border-l-2');
  });

  it('an unknown kind renders the neutral line without crashing', () => {
    const out = item({ notification: makeNotification({ type: 'SOMETHING_NEW', post: null }) });
    expect(out).toContain('Grace Hopper');
    expect(out).toContain('has new activity for you');
    expect(out).not.toContain('href=');
  });

  it('escapes hostile text', () => {
    const out = item({ notification: makeNotification({ post: { id: 'p1', preview: '<img src=x onerror=alert(1)>' } }) });
    expect(out).not.toContain('<img src=x');
    expect(out).toContain('&lt;img');
  });
});

describe('NotificationListView', () => {
  it('shows a loading state', () => {
    const out = list({ isPending: true });
    expect(out).toContain('Loading notifications');
    expect(out).toContain('aria-busy="true"');
  });

  it('shows an error with a retry button', () => {
    const out = list({ loadError: 'Unable to reach the server.' });
    expect(out).toContain('Could not load notifications');
    expect(out).toContain('Unable to reach the server.');
    expect(out).toContain('Try again');
  });

  it('shows an empty state', () => {
    const out = list({ notifications: [] });
    expect(out).toContain('No notifications yet');
    expect(out).not.toContain('Show more');
  });

  it('lists notifications, with "Show more" only when there is another page', () => {
    expect(list()).not.toContain('Show more');
    const more = list({ hasNextPage: true, notifications: [makeNotification({ id: 'a' }), readOne({ id: 'b' })] });
    expect(more).toContain('Show more');
    expect(more.match(/<li /g)?.length).toBe(2);
  });

  it('keeps showing earlier notifications when a refresh or "Show more" fails', () => {
    const refresh = list({ refreshFailed: true });
    expect(refresh).toContain('Could not refresh');
    expect(refresh).toContain('Grace Hopper');
    const more = list({ loadMoreFailed: true, hasNextPage: true });
    expect(more).toContain('Could not load more notifications.');
    expect(more).toContain('Try again');
  });
});

describe('NotificationBadge', () => {
  const badge = (count: number | undefined, variant?: 'corner' | 'pill') => renderToStaticMarkup(createElement(NotificationBadge, { count, variant }));
  it('renders nothing for zero or an unknown count', () => {
    expect(badge(0)).toBe('');
    expect(badge(undefined)).toBe('');
  });
  it('shows the count, capped at 99+, and reads it out to screen readers', () => {
    expect(badge(3)).toContain('>3<');
    expect(badge(3)).toContain('3 unread notifications');
    expect(badge(150)).toContain('99+');
  });
  it('positions itself on an icon (corner) or at the end of a row (pill)', () => {
    expect(badge(1, 'corner')).toContain('absolute');
    expect(badge(1, 'pill')).toContain('ml-auto');
    expect(badge(1, 'pill')).not.toContain('absolute');
  });
});

describe('PostPageView', () => {
  const view = (overrides: Partial<PostPageViewProps> = {}) =>
    html(createElement(PostPageView, { isPending: false, post: undefined, error: null, onRetry: noop, renderPost: (p) => createElement('article', null, p.content), ...overrides }));

  it('shows a skeleton while loading', () => {
    expect(view({ isPending: true })).toContain('Loading content');
  });
  it('shows the post with a way back to the notifications', () => {
    const out = view({ post: makePost({ content: 'Opened from a notification' }) });
    expect(out).toContain('<article>Opened from a notification</article>');
    expect(out).toContain('href="/notifications"');
  });
  it('shows "not available" for a missing post (404) and for an invalid id (422)', () => {
    for (const status of [404, 422]) {
      const out = view({ error: new ApiClientError(status, 'NOT_FOUND', 'x') });
      expect(out).toContain('This post is not available');
      expect(out).toContain('href="/home"');
      expect(out).not.toContain('Try again');
    }
  });
  it('shows a retry for any other failure', () => {
    const out = view({ error: new ApiClientError(0, 'NETWORK_ERROR', 'Unable to reach the server.') });
    expect(out).toContain('Could not load this post');
    expect(out).toContain('Unable to reach the server.');
    expect(out).toContain('Try again');
  });
});
