export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export const IMAGE_LIMITS = {
  avatar: 2 * 1024 * 1024,
  cover: 4 * 1024 * 1024,
} as const;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0): boolean =>
  bytes.length >= offset + signature.length && signature.every((value, index) => bytes[offset + index] === value);

/**
 * Identifies an image by its leading bytes instead of trusting the Content-Type header or file name.
 * This proves the file claims to be a JPEG/PNG/WebP; it does not decode it (no image library is used).
 * The image routes serve it with that exact type plus nosniff, so a mislabelled file cannot run as anything else.
 */
export function detectImageType(bytes: Uint8Array): ImageMime | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, PNG)) return 'image/png';
  // RIFF....WEBP
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}

export const ALLOWED_IMAGE_TYPES: readonly ImageMime[] = ['image/jpeg', 'image/png', 'image/webp'];
