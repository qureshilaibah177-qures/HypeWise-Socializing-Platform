const DEFAULT_API_URL = 'http://localhost:5000/api/v1';
const DEFAULT_SOCKET_URL = 'http://localhost:5000';

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, '');
}

/** Public, non-secret configuration only. Anything prefixed VITE_ is bundled into the browser. */
export const API_URL: string = stripTrailingSlashes(import.meta.env.VITE_API_URL ?? DEFAULT_API_URL);
export const SOCKET_URL: string = stripTrailingSlashes(import.meta.env.VITE_SOCKET_URL ?? DEFAULT_SOCKET_URL);
