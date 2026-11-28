import { MAX_POST_IMAGES } from '../config/postImages.js';
import { InvalidImagesError, type PostRecord, type PostRepository } from '../repositories/contentTypes.js';
import type { ProfileRepository } from '../repositories/socialTypes.js';
import type { CursorPage, PostView } from '../types/content.js';
import { decodeCursor, encodeCursor } from '../utils/cursor.js';
import { AppError } from '../utils/errors.js';
import { toPostView } from './contentViews.js';
import type { ImageUrlSigner } from './imageUrlSigner.js';
import type { NotificationRecorder } from './notificationService.js';

const IMAGES_UNAVAILABLE = 'One or more images are not available. Upload them again.';

const imagesProblem = () => AppError.validation(IMAGES_UNAVAILABLE, [{ field: 'body.imageIds', message: IMAGES_UNAVAILABLE }]);
const emptyProblem = () => AppError.validation('Post cannot be empty', [{ field: 'body.content', message: 'Post cannot be empty' }]);

export class PostService {
  constructor(
    private readonly posts: PostRepository,
    private readonly profiles: ProfileRepository,
    private readonly urls: ImageUrlSigner,
    /** Phase 6: told about new likes. Optional, and never allowed to fail a like. */
    private readonly notifier?: NotificationRecorder,
  ) {}

  /** `imageIds` are pending uploads of the signed-in user, in display order. A post needs text or at least one image. */
  async create(viewerId: string, content: string, imageIds: string[] = []): Promise<PostView> {
    if (content === '' && imageIds.length === 0) throw emptyProblem();
    if (imageIds.length > MAX_POST_IMAGES || new Set(imageIds).size !== imageIds.length) throw imagesProblem();
    try {
      return this.view(await this.posts.create(viewerId, content, imageIds), viewerId);
    } catch (error) {
      if (error instanceof InvalidImagesError) throw imagesProblem();
      throw error;
    }
  }

  /** The viewer's own posts plus those of people they follow. */
  async feed(viewerId: string, cursor: string | undefined, limit: number): Promise<CursorPage<PostView>> {
    return this.toPage(await this.posts.feed(viewerId, decodeCursor(cursor), limit), viewerId);
  }

  async byUsername(viewerId: string, username: string, cursor: string | undefined, limit: number): Promise<CursorPage<PostView>> {
    const author = await this.profiles.findByUsername(username);
    if (!author) throw AppError.notFound('User not found.');
    const [page, total] = await Promise.all([
      this.posts.byAuthor(author.id, viewerId, decodeCursor(cursor), limit),
      this.posts.countByAuthor(author.id),
    ]);
    return { ...this.toPage(page, viewerId), total };
  }

  async get(viewerId: string, postId: string): Promise<PostView> {
    return this.view(await this.require(postId, viewerId), viewerId);
  }

  /**
   * `imageIds`, when given, is the complete image list after the edit (existing ids to keep, new pending uploads to add);
   * when omitted the images are left alone, so a text-only edit never touches them.
   */
  async update(viewerId: string, postId: string, content: string, imageIds?: string[]): Promise<PostView> {
    const existing = await this.require(postId, viewerId);
    // 403 is only reachable for a post the caller can already see (every post is readable by any signed-in user).
    if (existing.author.id !== viewerId) throw AppError.forbidden('You can only edit your own posts.');

    const current = existing.images.map((image) => image.id);
    const finalIds = imageIds ?? current;
    if (content === '' && finalIds.length === 0) throw emptyProblem();
    if (finalIds.length > MAX_POST_IMAGES || new Set(finalIds).size !== finalIds.length) throw imagesProblem();

    const sameImages = imageIds === undefined || (imageIds.length === current.length && imageIds.every((id, index) => id === current[index]));
    if (existing.content === content && sameImages) return this.view(existing, viewerId);

    try {
      const updated = await this.posts.update(postId, content, imageIds);
      if (!updated) throw AppError.notFound('Post not found.');
      return this.view(updated, viewerId);
    } catch (error) {
      if (error instanceof InvalidImagesError) throw imagesProblem();
      throw error;
    }
  }

  async delete(viewerId: string, postId: string): Promise<void> {
    const existing = await this.require(postId, viewerId);
    if (existing.author.id !== viewerId) throw AppError.forbidden('You can only delete your own posts.');
    await this.posts.delete(postId); // already gone is fine: delete is idempotent from the caller's view
  }

  async like(viewerId: string, postId: string): Promise<PostView> {
    const post = await this.require(postId, viewerId);
    const result = await this.posts.like(postId, viewerId);
    if (result === 'missing') throw AppError.notFound('Post not found.');
    // Only a NEW like notifies; a repeat ('exists') does not.
    if (result === 'created') await this.notifier?.recordLike(viewerId, post.author.id, postId);
    return this.get(viewerId, postId);
  }

  async unlike(viewerId: string, postId: string): Promise<PostView> {
    await this.require(postId, viewerId);
    await this.posts.unlike(postId, viewerId);
    return this.get(viewerId, postId);
  }

  private view(record: PostRecord, viewerId: string): PostView {
    return toPostView(record, viewerId, this.urls);
  }

  private async require(postId: string, viewerId: string): Promise<PostRecord> {
    const post = await this.posts.findById(postId, viewerId);
    if (!post) throw AppError.notFound('Post not found.');
    return post;
  }

  private toPage(page: { items: PostRecord[]; next: { createdAt: Date; id: string } | null }, viewerId: string): CursorPage<PostView> {
    return { items: page.items.map((item) => this.view(item, viewerId)), nextCursor: page.next ? encodeCursor(page.next) : null };
  }
}
