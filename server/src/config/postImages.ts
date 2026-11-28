/** Limits for post images (Phase 5). The client enforces the same numbers for friendlier messages; the server is the authority. */
export const MAX_POST_IMAGES = 4;
/** Per image, after the browser has resized and re-encoded it. */
export const POST_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
/** Uploads not yet attached to a post, per user. Stops one account from filling the database with unused images. */
export const MAX_PENDING_IMAGES = 12;
/** An upload nobody attached to a post is discarded after this long. */
export const PENDING_IMAGE_TTL_MS = 24 * 60 * 60 * 1000;
/** Image links stay valid for between this and twice this long (see ImageUrlSigner). */
export const IMAGE_URL_BUCKET_SECONDS = 6 * 60 * 60;
