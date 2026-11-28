import { randomInt } from 'node:crypto';

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;
/** Room for a "-123456" disambiguation suffix inside the maximum length. */
const BASE_MAX_LENGTH = USERNAME_MAX_LENGTH - 7;

/** "José Núñez" -> "jose-nunez". Anything that is not a Latin letter or digit becomes a separator. */
export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Base username from the person's name, e.g. "ada-lovelace". Falls back to "user" for names with no Latin letters. */
export function usernameBase(firstName: string, lastName: string): string {
  const joined = [slugify(firstName), slugify(lastName)].filter(Boolean).join('-');
  let base = joined.slice(0, BASE_MAX_LENGTH).replace(/-+$/g, '');
  if (base.length < USERNAME_MIN_LENGTH) base = base ? `${base}-user` : 'user';
  return base;
}

/**
 * Attempt 0 is the plain base. Later attempts append a random number ("ada-lovelace-4821"),
 * with more digits once the short suffixes have collided repeatedly.
 */
export function usernameCandidate(base: string, attempt: number, random: (maxExclusive: number) => number = (max) => randomInt(0, max)): string {
  if (attempt === 0) return base;
  const digits = attempt < 3 ? 4 : 6;
  const suffix = String(random(10 ** digits)).padStart(digits, '0');
  return `${base}-${suffix}`;
}
