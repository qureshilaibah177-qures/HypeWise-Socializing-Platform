import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeNotification } from '@/test/notificationFactories';
import { contentApi } from './contentApi';
import { notificationApi, notificationListPath } from './notificationApi';
import { setAccessToken } from './session';

interface Call {
  url: string;
  init: RequestInit;
}

const realFetch = globalThis.fetch;
let calls: Call[] = [];
let respond: () => Response = () => json(200, { data: {} });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  calls = [];
  setAccessToken('tok');
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return Promise.resolve(respond());
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  setAccessToken(null);
});

const last = () => calls[calls.length - 1]!;

describe('notificationListPath', () => {
  it('always sends the limit, and the cursor when there is one', () => {
    expect(notificationListPath(undefined)).toBe('/notifications?limit=20');
    expect(notificationListPath('abc=')).toBe('/notifications?limit=20&cursor=abc%3D');
  });
});

describe('notificationApi', () => {
  it('lists with GET and returns the page unwrapped', async () => {
    const page = { items: [makeNotification()], nextCursor: 'next' };
    respond = () => json(200, { data: page });
    expect(await notificationApi.list('cur')).toEqual(page);
    expect(last().url.endsWith('/notifications?limit=20&cursor=cur')).toBe(true);
    expect(last().init.method).toBe('GET');
    expect((last().init.headers as Record<string, string>)['Authorization']).toBe('Bearer tok');
  });

  it('reads the unread count with GET', async () => {
    respond = () => json(200, { data: { count: 4 } });
    expect(await notificationApi.unreadCount()).toEqual({ count: 4 });
    expect(last().url.endsWith('/notifications/unread-count')).toBe(true);
    expect(last().init.method).toBe('GET');
  });

  it('marks one read with POST and no body, encoding the id', async () => {
    const n = makeNotification({ isRead: true, readAt: '2026-11-01T11:00:00.000Z' });
    respond = () => json(200, { data: n });
    expect(await notificationApi.markRead('a/b')).toEqual(n);
    expect(last().url.endsWith('/notifications/a%2Fb/read')).toBe(true);
    expect(last().init.method).toBe('POST');
    expect(last().init.body).toBeUndefined();
  });

  it('marks all read with POST', async () => {
    respond = () => json(200, { data: { updated: 3 } });
    expect(await notificationApi.markAllRead()).toEqual({ updated: 3 });
    expect(last().url.endsWith('/notifications/read-all')).toBe(true);
    expect(last().init.method).toBe('POST');
  });

  it('turns an error answer into an ApiClientError with the server code', async () => {
    respond = () => json(404, { error: { code: 'NOT_FOUND', message: 'Notification not found.' } });
    await notificationApi.markRead('x').then(
      () => {
        throw new Error('should have failed');
      },
      (error: { status: number; code: string }) => {
        expect(error.status).toBe(404);
        expect(error.code).toBe('NOT_FOUND');
      },
    );
  });
});

describe('contentApi.getPost', () => {
  it('GETs one post by id', async () => {
    respond = () => json(200, { data: { id: 'p 1' } });
    await contentApi.getPost('p 1');
    expect(last().url.endsWith('/posts/p%201')).toBe(true);
    expect(last().init.method).toBe('GET');
  });
});
