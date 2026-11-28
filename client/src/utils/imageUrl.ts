import { API_URL } from './env';

/**
 * The server returns image locations as paths ("/api/v1/users/<id>/avatar?v=123"). Browsers load images
 * from the API's origin, which differs from the page's origin in development (5173 vs 5000).
 * Anything that is not a plain absolute path is refused, so a tampered response cannot point an <img> elsewhere.
 */
export function resolveImagePath(path: string | null | undefined, apiUrl: string): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//')) return null;
  if (/^https?:\/\//i.test(apiUrl)) return `${new URL(apiUrl).origin}${path}`;
  return path;
}

export function resolveImageUrl(path: string | null | undefined): string | null {
  return resolveImagePath(path, API_URL);
}
