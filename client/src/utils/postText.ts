/* Client-side checks for post and comment text. The server re-validates everything; keep these in sync with
 * server/src/validators/contentValidators.ts. */

export const POST_MAX_LENGTH = 2000;
export const COMMENT_MAX_LENGTH = 1000;

// eslint-disable-next-line no-control-regex
const FORBIDDEN_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const INVISIBLE = /[\s\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\u00ad]/g;

/** What the server will store: Windows line endings normalised, surrounding whitespace removed. */
export function normalizeText(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim();
}

/** @returns an error message, or null when the text can be sent. */
export function validateText(value: string, label: 'Post' | 'Comment', max: number): string | null {
  const text = normalizeText(value);
  if (text.length === 0 || text.replace(INVISIBLE, '').length === 0) return `${label} cannot be empty`;
  if (text.length > max) return `${label} must be ${max} characters or fewer`;
  if (FORBIDDEN_CONTROL.test(text)) return `${label} contains invalid characters`;
  return null;
}

export const validatePost = (value: string) => validateText(value, 'Post', POST_MAX_LENGTH);
export const validateComment = (value: string) => validateText(value, 'Comment', COMMENT_MAX_LENGTH);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "just now", "5m", "3h", "2d", then a short date. `now` is injectable for tests. */
export function formatRelativeTime(iso: string, now: number = Date.now()): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const age = Math.max(0, now - time);
  if (age < MINUTE) return 'just now';
  if (age < HOUR) return `${Math.floor(age / MINUTE)}m`;
  if (age < DAY) return `${Math.floor(age / HOUR)}h`;
  if (age < 7 * DAY) return `${Math.floor(age / DAY)}d`;
  return new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: new Date(time).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}

export function fullDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
