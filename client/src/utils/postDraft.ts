import { normalizeText, validatePost } from './postText';

// Same characters the server treats as invisible (see utils/postText.ts and server contentValidators).
const INVISIBLE = /[\s\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\u00ad]/g;

/** True when the text has nothing visible in it. */
export function isBlankText(value: string): boolean {
  return value.replace(INVISIBLE, '').length === 0;
}

/**
 * What to send as the post text. A post with photos may have no text; the server stores invisible-only text as empty,
 * and this sends exactly that so both sides agree.
 */
export function draftContent(value: string): string {
  return isBlankText(value) ? '' : normalizeText(value);
}

/** @returns a message when the draft cannot be sent, otherwise null. A post needs text or at least one photo. */
export function validateDraft(text: string, imageCount: number): string | null {
  if (isBlankText(text)) return imageCount > 0 ? null : 'Add some text or a photo';
  return validatePost(text);
}
