import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makePost, pagesOf } from '@/test/factories';
import { makeNotification, readOne } from '@/test/notificationFactories';
import { setAccessToken } from '@/services/session';
import { ApiClientError } from '@/services/api';
import type { NotificationData } from '@/types/notifications';
import { allNotifications, findNotification, type NotificationPages } from '@/utils/notificationCache';
import { markAllReadOptions, markReadOptions, notificationKeys, shouldRetryNotificationQuery } from './useNotifications';
import { dropPost, postKeys, setCommentCount, syncPost } from './usePosts';

/** These run against a real QueryClient and the real mutation options, with only the network (fetch) replaced. */
const realFetch = globalThis.fetch;
let calls: { url: string; method: string }[] = [];
let handler: (url: string, method: string) => Response | Promise<Response>;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  calls = [];
  setAccessToken('tok');
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), method: init?.method ?? 'GET' };
    calls.push(call);
    return Promise.resolve(handler(call.url, call.method));
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  setAccessToken(null);
});

function setup(unread = 2) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(notificationKeys.list(), pagesOf<NotificationData>({ items: [makeNotification({ id: 'a' }), makeNotification({ id: 'b' }), readOne({ id: 'c' })] }));
  client.setQueryData(notificationKeys.unread(), unread);
  const pages = () => client.getQueryData<NotificationPages>(notificationKeys.list());
  const count = () => client.getQueryData<number>(notificationKeys.unread());
  return { client, pages, count };
}

const serverRead = (id: string) => readOne({ id, readAt: '2026-11-02T09:00:00.000Z' });

describe('useMarkRead behaviour', () => {
  it('marks the row read and lowers the badge once', async () => {
    const { client, pages, count } = setup();
    handler = () => json(200, { data: serverRead('a') });
    await new MutationObserver(client, markReadOptions(client)).mutate('a');
    expect(findNotification(pages(), 'a')?.isRead).toBe(true);
    expect(count()).toBe(1);
  });

  it('two clicks on the same row at the same time lower the badge once', async () => {
    const { client, pages, count } = setup();
    handler = () => json(200, { data: serverRead('a') });
    const first = new MutationObserver(client, markReadOptions(client));
    const second = new MutationObserver(client, markReadOptions(client));
    await Promise.all([first.mutate('a'), second.mutate('a')]);
    expect(count()).toBe(1);
    expect(findNotification(pages(), 'a')?.isRead).toBe(true);
    expect(findNotification(pages(), 'b')?.isRead).toBe(false);
  });

  it('marking a row that is already read changes nothing', async () => {
    const { client, count } = setup();
    handler = () => json(200, { data: serverRead('c') });
    await new MutationObserver(client, markReadOptions(client)).mutate('c');
    expect(count()).toBe(2);
  });

  it('takes the server\'s read time over the optimistic one', async () => {
    const { client, pages } = setup();
    handler = () => json(200, { data: serverRead('a') });
    await new MutationObserver(client, markReadOptions(client)).mutate('a');
    expect(findNotification(pages(), 'a')?.readAt).toBe('2026-11-02T09:00:00.000Z');
  });

  it('puts the row and the badge back when the request fails', async () => {
    const { client, pages, count } = setup();
    handler = () => json(500, { error: { code: 'INTERNAL', message: 'boom' } });
    await new MutationObserver(client, markReadOptions(client)).mutate('a').catch(() => undefined);
    expect(findNotification(pages(), 'a')?.isRead).toBe(false);
    expect(count()).toBe(2);
  });

  it('removes a row the server says no longer exists (404) and does not bring the count back up', async () => {
    const { client, pages, count } = setup();
    handler = () => json(404, { error: { code: 'NOT_FOUND', message: 'Notification not found.' } });
    await new MutationObserver(client, markReadOptions(client)).mutate('a').catch(() => undefined);
    expect(findNotification(pages(), 'a')).toBeUndefined();
    expect(count()).toBe(1);
  });
});

describe('useMarkAllRead behaviour', () => {
  it('marks every loaded row read and zeroes the badge', async () => {
    const { client, pages, count } = setup(5);
    handler = () => json(200, { data: { updated: 5 } });
    await new MutationObserver(client, markAllReadOptions(client)).mutate();
    expect(allNotifications(pages()).every((n) => n.isRead)).toBe(true);
    expect(count()).toBe(0);
    expect(calls.some((c) => c.url.endsWith('/notifications/read-all') && c.method === 'POST')).toBe(true);
  });

  it('restores the unread rows and the earlier count when the request fails', async () => {
    const { client, pages, count } = setup(5);
    handler = () => json(500, { error: { code: 'INTERNAL', message: 'boom' } });
    await new MutationObserver(client, markAllReadOptions(client)).mutate().catch(() => undefined);
    expect(allNotifications(pages()).filter((n) => !n.isRead).map((n) => n.id)).toEqual(['a', 'b']);
    expect(count()).toBe(5);
  });
});

describe('query keys and retry policy', () => {
  it('the list and the count share the "notifications" prefix', () => {
    expect(notificationKeys.list().slice(0, 1)).toEqual(notificationKeys.all);
    expect(notificationKeys.unread().slice(0, 1)).toEqual(notificationKeys.all);
  });
  it('does not retry auth, missing-route or rate-limit failures, and retries other failures once', () => {
    for (const status of [401, 403, 404, 429]) expect(shouldRetryNotificationQuery(0, new ApiClientError(status, 'X', 'x'))).toBe(false);
    expect(shouldRetryNotificationQuery(0, new ApiClientError(500, 'X', 'x'))).toBe(true);
    expect(shouldRetryNotificationQuery(1, new ApiClientError(500, 'X', 'x'))).toBe(false);
    expect(shouldRetryNotificationQuery(0, new ApiClientError(0, 'NETWORK_ERROR', 'x'))).toBe(true);
  });
});

describe('the post page cache', () => {
  it('syncPost and setCommentCount update a loaded post page, and leave a missing one missing', () => {
    const client = new QueryClient();
    client.setQueryData(postKeys.detail('p1'), makePost({ id: 'p1', likeCount: 0 }));
    syncPost(client, makePost({ id: 'p1', likeCount: 3, content: 'edited' }));
    expect(client.getQueryData(postKeys.detail('p1'))).toMatchObject({ likeCount: 3, content: 'edited' });
    setCommentCount(client, 'p1', 9);
    expect(client.getQueryData(postKeys.detail('p1'))).toMatchObject({ commentCount: 9 });
    syncPost(client, makePost({ id: 'other' }));
    expect(client.getQueryData(postKeys.detail('other'))).toBeUndefined();
  });

  it('dropPost marks the post page and the notifications stale, so they refetch', () => {
    const client = new QueryClient();
    client.setQueryData(postKeys.detail('p1'), makePost({ id: 'p1' }));
    client.setQueryData(notificationKeys.unread(), 3);
    dropPost(client, 'p1');
    expect(client.getQueryState(postKeys.detail('p1'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(notificationKeys.unread())?.isInvalidated).toBe(true);
  });
});
