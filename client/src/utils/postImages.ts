import { ACCEPTED_IMAGE_TYPES, validateImageFile } from './image';

/* Limits for post images. Keep in sync with server/src/config/postImages.ts. */
export const MAX_POST_IMAGES = 4;
/** The server rejects anything above 2 MiB. */
export const POST_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
/** What the browser aims for, leaving a little headroom under the server limit. */
export const POST_IMAGE_TARGET_BYTES = POST_IMAGE_MAX_BYTES - 1024;
/** Longest side of a processed image, in pixels. */
export const POST_IMAGE_MAX_SIDE = 1600;
export const POST_IMAGE_ACCEPT = ACCEPTED_IMAGE_TYPES.join(',');

/** Scale factors and JPEG qualities tried, in order, until the processed image fits the limit. */
export const ENCODE_SCALES = [1, 0.8, 0.64, 0.5] as const;
export const ENCODE_QUALITIES = [0.85, 0.7, 0.55] as const;

export const TOO_LARGE_MESSAGE = 'That image is too large even after compression. Try a smaller one.';
export const CANNOT_PROCESS_MESSAGE = 'Your browser could not process that image. Try a different file.';

/** Output size for a source image: the longest side is at most `maxSide`, never upscaled; `scale` shrinks it further. */
export function fitWithin(width: number, height: number, maxSide = POST_IMAGE_MAX_SIDE, scale = 1): { width: number; height: number } {
  const ratio = Math.min(1, maxSide / Math.max(width, height)) * scale;
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

interface PickedFile {
  name: string;
  type: string;
  size: number;
}

export interface SelectionPlan<T extends PickedFile> {
  accepted: T[];
  /** User-facing messages for files that were skipped. */
  problems: string[];
}

export const limitMessage = (max = MAX_POST_IMAGES) => `You can add up to ${max} images to a post.`;

/**
 * Decides which of the chosen files can be added, given how many images the post already has.
 * Invalid files are skipped with a message; files beyond the limit are skipped with one message.
 */
export function planSelection<T extends PickedFile>(files: readonly T[], currentCount: number, max = MAX_POST_IMAGES): SelectionPlan<T> {
  const room = Math.max(0, max - currentCount);
  const accepted: T[] = [];
  const problems: string[] = [];
  let overLimit = false;
  for (const file of files) {
    const problem = validateImageFile(file);
    if (problem) {
      problems.push(`${file.name || 'That file'}: ${problem}`);
    } else if (accepted.length >= room) {
      overLimit = true;
    } else {
      accepted.push(file);
    }
  }
  if (overLimit) problems.push(limitMessage(max));
  return { accepted, problems };
}

/**
 * Tries each size and quality until the encoded image fits. `render` produces the encoded image, or null when the
 * browser could not encode it. Throws an Error with a user-facing message when nothing fits.
 */
export async function encodeUnderLimit(render: (scale: number, quality: number) => Promise<Blob | null>, maxBytes = POST_IMAGE_TARGET_BYTES): Promise<Blob> {
  let encodedAny = false;
  for (const scale of ENCODE_SCALES) {
    for (const quality of ENCODE_QUALITIES) {
      const blob = await render(scale, quality);
      if (!blob) continue;
      encodedAny = true;
      if (blob.size > 0 && blob.size <= maxBytes) return blob;
    }
  }
  throw new Error(encodedAny ? TOO_LARGE_MESSAGE : CANNOT_PROCESS_MESSAGE);
}
