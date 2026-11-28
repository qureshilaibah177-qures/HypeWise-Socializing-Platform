import type { AuthUser } from '@/types/auth';

/*
 * Where the short-lived access token lives: module memory only. It is never written to localStorage,
 * sessionStorage or a cookie, so a script injected into the page cannot read it back from storage.
 * The long-lived refresh token is an HttpOnly cookie that JavaScript cannot see at all.
 */
let accessToken: string | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/*
 * A non-secret hint that this browser has signed in before. It only decides whether to attempt a silent
 * refresh at startup (avoiding a pointless 401 for first-time visitors). It grants nothing by itself.
 */
const HINT_KEY = 'hypewise-session-hint';

export function hasSessionHint(): boolean {
  try {
    return window.localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSessionHint(present: boolean): void {
  try {
    if (present) window.localStorage.setItem(HINT_KEY, '1');
    else window.localStorage.removeItem(HINT_KEY);
  } catch {
    // Storage can be unavailable (private mode, blocked); the app works without the hint.
  }
}

/** Lets the API client tell the auth context that the session ended without importing React. */
type ExpiredListener = () => void;
type RefreshedListener = (user: AuthUser) => void;
const expiredListeners = new Set<ExpiredListener>();
const refreshedListeners = new Set<RefreshedListener>();

export function onSessionExpired(listener: ExpiredListener): () => void {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
}

export function onSessionRefreshed(listener: RefreshedListener): () => void {
  refreshedListeners.add(listener);
  return () => refreshedListeners.delete(listener);
}

export function emitSessionExpired(): void {
  expiredListeners.forEach((listener) => listener());
}

export function emitSessionRefreshed(user: AuthUser): void {
  refreshedListeners.forEach((listener) => listener(user));
}
