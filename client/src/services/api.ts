import type { ApiErrorBody, ApiErrorDetail, ApiSuccessBody } from '@/types/api';
import type { AuthSession } from '@/types/auth';
import { API_URL } from '@/utils/env';
import { emitSessionExpired, emitSessionRefreshed, getAccessToken, setAccessToken, setSessionHint } from './session';

/** Normalised error thrown for every failed API call, whether the server answered or not. */
export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetail[];

  constructor(status: number, code: string, message: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  signal?: AbortSignal;
  /** Auth endpoints manage their own credentials: no Bearer header and no refresh-and-retry on 401. */
  skipAuth?: boolean;
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const error = (value as { error: unknown }).error;
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string' &&
    typeof (error as { message?: unknown }).message === 'string'
  );
}

async function send<T>(path: string, options: RequestOptions, token: string | null): Promise<T> {
  const { method = 'GET', body, signal } = options;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      signal,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        // A Blob (an image upload) is sent as-is with its own type; everything else is JSON.
        ...(body !== undefined ? { 'Content-Type': body instanceof Blob ? body.type : 'application/json' } : {}),
      },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Unable to reach the server. Check your connection and try again.');
  }

  if (response.status === 204) return undefined as T;

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    if (isErrorBody(payload)) {
      const { code, message, details } = payload.error;
      throw new ApiClientError(response.status, code, message, details ?? []);
    }
    throw new ApiClientError(response.status, 'UNKNOWN_ERROR', `Request failed with status ${response.status}.`);
  }

  return (payload as ApiSuccessBody<T>).data;
}

let refreshInFlight: Promise<AuthSession> | null = null;

/** Pause before the single retry after a 409 (two tabs/requests refreshed at once; the cookie has been rotated meanwhile). */
const REFRESH_RACE_RETRY_MS = 250;

async function refreshOnce(): Promise<AuthSession> {
  try {
    return await send<AuthSession>('/auth/refresh', { method: 'POST' }, null);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 409) {
      await new Promise((resolve) => setTimeout(resolve, REFRESH_RACE_RETRY_MS));
      return send<AuthSession>('/auth/refresh', { method: 'POST' }, null);
    }
    throw error;
  }
}

/**
 * Exchanges the refresh cookie for a new access token. Single-flight: concurrent callers (several 401s at
 * once, React StrictMode's double effect) share one request, because the refresh token rotates on every use.
 * Only a definitive 401 ends the session; network errors and server errors leave it intact.
 */
export function refreshSession(): Promise<AuthSession> {
  refreshInFlight ??= refreshOnce()
    .then((session) => {
      setAccessToken(session.accessToken);
      setSessionHint(true);
      emitSessionRefreshed(session.user);
      return session;
    })
    .catch((error: unknown) => {
      if (error instanceof ApiClientError && error.status === 401) {
        setAccessToken(null);
        setSessionHint(false);
        emitSessionExpired();
      }
      throw error;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (options.skipAuth) return send<T>(path, options, null);

  try {
    return await send<T>(path, options, getAccessToken());
  } catch (error) {
    if (!(error instanceof ApiClientError) || error.status !== 401) throw error;
    // The access token expired (or was never loaded): refresh once and replay the request once.
    let session: AuthSession;
    try {
      session = await refreshSession();
    } catch {
      throw error;
    }
    return send<T>(path, options, session.accessToken);
  }
}

/**
 * Typed REST client. Sends the in-memory access token as a Bearer header, and on a 401 refreshes the
 * session once and replays the request. Every call sends cookies via `credentials: 'include'`.
 * Endpoints under /auth pass `skipAuth` (see services/authApi.ts).
 */
export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  post: <T>(path: string, body?: unknown, signal?: AbortSignal, options: Pick<RequestOptions, 'skipAuth'> = {}) =>
    request<T>(path, { method: 'POST', body, signal, ...options }),
  put: <T>(path: string, body?: unknown, signal?: AbortSignal) => request<T>(path, { method: 'PUT', body, signal }),
  patch: <T>(path: string, body?: unknown, signal?: AbortSignal) => request<T>(path, { method: 'PATCH', body, signal }),
  delete: <T>(path: string, signal?: AbortSignal) => request<T>(path, { method: 'DELETE', signal }),
};
