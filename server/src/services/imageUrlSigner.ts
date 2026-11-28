import { createHmac, timingSafeEqual } from 'node:crypto';
import { API_PREFIX } from '../config/apiPrefix.js';
import { IMAGE_URL_BUCKET_SECONDS } from '../config/postImages.js';

export interface ImageUrlSignerOptions {
  /** Injectable clock (milliseconds) for tests. */
  now?: () => number;
  bucketSeconds?: number;
}

/**
 * Signed, expiring links for post images. An <img> tag cannot send the Authorization header, so the signature
 * stands in for it: links are only ever handed out inside authenticated API responses, and they stop working
 * after a while, so a leaked link is not a permanent key.
 *
 * Expiry is rounded to a time bucket (6 hours by default): every link issued within one bucket is identical, so
 * browsers can cache the image and the page does not reload pictures on every refresh. A link is valid for at
 * least one bucket and at most two.
 *
 * The signing key is derived from the JWT access secret with a fixed label, so no new secret has to be configured
 * and the key is never the secret itself.
 */
export class ImageUrlSigner {
  private readonly key: Buffer;
  private readonly now: () => number;
  private readonly bucketMs: number;

  constructor(secret: string, options: ImageUrlSignerOptions = {}) {
    this.key = createHmac('sha256', secret).update('hypewise:post-image-url:v1').digest();
    this.now = options.now ?? Date.now;
    this.bucketMs = (options.bucketSeconds ?? IMAGE_URL_BUCKET_SECONDS) * 1000;
  }

  private sign(imageId: string, expires: number): string {
    return createHmac('sha256', this.key).update(`${imageId}.${expires}`).digest('base64url');
  }

  /** A server path such as /api/v1/post-images/<id>?e=<expiry>&s=<signature>. */
  url(imageId: string): string {
    const expires = (Math.floor(this.now() / this.bucketMs) + 2) * this.bucketMs;
    return `${API_PREFIX}/post-images/${imageId}?e=${expires}&s=${this.sign(imageId, expires)}`;
  }

  /** True only for an unexpired link whose signature matches this exact image id. Constant-time comparison. */
  verify(imageId: string, expires: unknown, signature: unknown): boolean {
    if (typeof expires !== 'string' || typeof signature !== 'string') return false;
    if (!/^\d{1,16}$/.test(expires) || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return false;
    const expiresAt = Number(expires);
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= this.now()) return false;

    const expected = Buffer.from(this.sign(imageId, expiresAt));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
}
