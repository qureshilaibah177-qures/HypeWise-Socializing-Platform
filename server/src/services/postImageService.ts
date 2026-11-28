import { MAX_PENDING_IMAGES, PENDING_IMAGE_TTL_MS, POST_IMAGE_MAX_BYTES } from '../config/postImages.js';
import type { PostImageRepository, StoredPostImage } from '../repositories/contentTypes.js';
import { AppError } from '../utils/errors.js';
import { ALLOWED_IMAGE_TYPES, detectImageType, type ImageMime } from './imageValidation.js';

export interface StagedImageView {
  id: string;
  contentType: string;
  sizeBytes: number;
}

export interface PostImageServiceOptions {
  /** Injectable clock for tests. */
  now?: () => Date;
}

/** Uploading, discarding and reading post images. Attaching them to posts is PostService's job (in one transaction). */
export class PostImageService {
  private readonly now: () => Date;

  constructor(
    private readonly images: PostImageRepository,
    options: PostImageServiceOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
  }

  /**
   * Validates on the server regardless of what the browser did: not empty, within the size limit, and a JPEG, PNG or WebP
   * according to its leading bytes AND matching the declared Content-Type. The uploaded file name is never seen or stored.
   */
  async stage(ownerId: string, bytes: Uint8Array, declaredType: string): Promise<StagedImageView> {
    if (bytes.byteLength === 0) throw AppError.validation('The image is empty.');
    if (bytes.byteLength > POST_IMAGE_MAX_BYTES) {
      throw new AppError(413, 'PAYLOAD_TOO_LARGE', `Each image must be ${POST_IMAGE_MAX_BYTES / (1024 * 1024)} MB or smaller.`);
    }

    const actual = detectImageType(bytes);
    const declared = declaredType.split(';')[0]?.trim().toLowerCase();
    if (!actual || !ALLOWED_IMAGE_TYPES.includes(actual) || actual !== (declared as ImageMime | undefined)) {
      throw new AppError(415, 'VALIDATION_ERROR', 'Upload a JPEG, PNG or WebP image.');
    }

    // Housekeeping first, so abandoned uploads never count against the cap for long.
    await this.images.purgePending(new Date(this.now().getTime() - PENDING_IMAGE_TTL_MS));
    if ((await this.images.countPending(ownerId)) >= MAX_PENDING_IMAGES) {
      throw AppError.tooManyRequests('You have too many images waiting to be posted. Publish your post or remove some images first.');
    }

    const staged = await this.images.stage(ownerId, { contentType: actual, data: bytes });
    return { id: staged.id, contentType: staged.contentType, sizeBytes: staged.sizeBytes };
  }

  /** Removes the caller's own pending upload. Someone else's or unknown images answer 404 (their existence is not revealed). */
  async discard(ownerId: string, imageId: string): Promise<void> {
    const result = await this.images.discardPending(imageId, ownerId);
    if (result === 'missing') throw AppError.notFound('Image not found.');
    if (result === 'attached') throw AppError.conflict('This image is part of a post. Edit the post to remove it.');
  }

  read(imageId: string): Promise<StoredPostImage | null> {
    return this.images.read(imageId);
  }
}
