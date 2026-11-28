import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiClientError } from './api';
import { getAccessToken, onSessionExpired, setAccessToken } from './session';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const session = (token: string) => ({ data: { user: { id: '1', email: 'a@b.co', username: 'a', firstName: 'A', lastName: 'B', createdAt: '' }, accessToken: token, expiresIn: 900 } });
const unauthorized = () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });

function mockFetch(handler: Handler) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(handler(String(input), init ?? {})));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const authHeader = (init: RequestInit) => (init.headers as Record<string, string>)['Authorization'];
const callsTo = (fetchMock: ReturnType<typeof mockFetch>, suffix: string) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(suffix));

beforeEach(() => setAccessToken(null));
afterEach(() => vi.unstubAllGlobals());

describe('api client authentication', () => {
  it('sends the in-memory access token as a Bearer header', async () => {
    setAccessToken('tok-1');
    const fetchMock = mockFetch(() => json(200, { data: { ok: true } }));
    await api.get('/things');
    expect(authHeader(fetchMock.mock.calls[0]![1]!)).toBe('Bearer tok-1');
  });

  it('sends no Authorization header when signed out, and always sends cookies', async () => {
    const fetchMock = mockFetch(() => json(200, { data: {} }));
    await api.get('/things');
    const init = fetchMock.mock.calls[0]![1]!;
    expect(authHeader(init)).toBeUndefined();
    expect(init.credentials).toBe('include');
  });

  it('on a 401 refreshes once and replays the request with the new token', async () => {
    setAccessToken('expired');
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/auth/refresh')) return json(200, session('fresh'));
      return authHeader(init) === 'Bearer fresh' ? json(200, { data: { value: 42 } }) : unauthorized();
    });
    await expect(api.get('/things')).resolves.toEqual({ value: 42 });
    expect(callsTo(fetchMock, '/things')).toHaveLength(2);
    expect(callsTo(fetchMock, '/auth/refresh')).toHaveLength(1);
    expect(getAccessToken()).toBe('fresh');
  });

  it('shares one refresh between concurrent 401s (the refresh token rotates, so it must be spent once)', async () => {
    setAccessToken('expired');
    const fetchMock = mockFetch(async (url, init) => {
      if (url.endsWith('/auth/refresh')) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return json(200, session('fresh'));
      }
      return authHeader(init) === 'Bearer fresh' ? json(200, { data: { ok: true } }) : unauthorized();
    });
    await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(callsTo(fetchMock, '/auth/refresh')).toHaveLength(1);
  });

  it('gives up with the original 401 when the refresh is rejected, clears the token and announces the expiry', async () => {
    setAccessToken('expired');
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    mockFetch(() => unauthorized());
    await expect(api.get('/things')).rejects.toMatchObject({ status: 401 });
    expect(getAccessToken()).toBeNull();
    expect(expired).toHaveBeenCalledTimes(1);
    off();
  });

  it('does not end the session when the refresh fails for a non-401 reason', async () => {
    setAccessToken('expired');
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    mockFetch((url) => (url.endsWith('/auth/refresh') ? json(503, { error: { code: 'INTERNAL_ERROR', message: 'down' } }) : unauthorized()));
    await expect(api.get('/things')).rejects.toBeInstanceOf(ApiClientError);
    expect(expired).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe('expired');
    off();
  });

  it('retries the refresh once after a 409 race', async () => {
    setAccessToken('expired');
    let refreshCalls = 0;
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return refreshCalls === 1 ? json(409, { error: { code: 'CONFLICT', message: 'race' } }) : json(200, session('fresh'));
      }
      return authHeader(init) === 'Bearer fresh' ? json(200, { data: { ok: true } }) : unauthorized();
    });
    await expect(api.get('/things')).resolves.toEqual({ ok: true });
    expect(callsTo(fetchMock, '/auth/refresh')).toHaveLength(2);
  });

  it('auth endpoints (skipAuth) neither send the token nor trigger a refresh on 401', async () => {
    setAccessToken('tok');
    const fetchMock = mockFetch(() => unauthorized());
    await expect(api.post('/auth/login', {}, undefined, { skipAuth: true })).rejects.toMatchObject({ status: 401 });
    expect(authHeader(fetchMock.mock.calls[0]![1]!)).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe('tok');
  });

  it('sends a Blob as the raw body with its own content type (image upload)', async () => {
    setAccessToken('tok');
    const fetchMock = mockFetch(() => json(200, { data: { ok: true } }));
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    await api.put('/users/me/avatar', image);
    const init = fetchMock.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('image/jpeg');
    expect(init.body).toBe(image);
  });

  it('replays an upload with the new token after a refresh', async () => {
    setAccessToken('expired');
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/auth/refresh')) return json(200, session('fresh'));
      return authHeader(init) === 'Bearer fresh' ? json(200, { data: { ok: true } }) : unauthorized();
    });
    const image = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    await expect(api.put('/users/me/cover', image)).resolves.toEqual({ ok: true });
    expect(callsTo(fetchMock, '/users/me/cover')).toHaveLength(2);
  });
});
