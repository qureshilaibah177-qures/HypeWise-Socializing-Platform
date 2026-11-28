import type { CommentRepository, PostRecord, PostRepository } from '../repositories/contentTypes.js';
import type { CommentView, CursorPage } from '../types/content.js';
import { decodeCursor, encodeCursor } from '../utils/cursor.js';
import { AppError } from '../utils/errors.js';
import { toCommentView } from './contentViews.js';
import type { NotificationRecorder } from './notificationService.js';

export class CommentService {
  constructor(
    private readonly comments: CommentRepository,
    private readonly posts: PostRepository,
    /** Phase 6: told about new comments. Optional, and never allowed to fail a comment. */
    private readonly notifier?: NotificationRecorder,
  ) {}

  async list(viewerId: string, postId: string, cursor: string | undefined, limit: number): Promise<CursorPage<CommentView>> {
    await this.requirePost(postId, viewerId);
    const page = await this.comments.list(postId, decodeCursor(cursor), limit);
    return { items: page.items.map((item) => toCommentView(item, viewerId)), nextCursor: page.next ? encodeCursor(page.next) : null };
  }

  /** Returns the new comment and the post's fresh comment count, so clients can update without refetching. */
  async create(viewerId: string, postId: string, content: string): Promise<{ comment: CommentView; commentCount: number }> {
    const post = await this.requirePost(postId, viewerId);
    const created = await this.comments.create(postId, viewerId, content);
    if (!created) throw AppError.notFound('Post not found.');
    await this.notifier?.recordComment(viewerId, post.author.id, postId, created.id);
    return { comment: toCommentView(created, viewerId), commentCount: await this.comments.count(postId) };
  }

  async update(viewerId: string, commentId: string, content: string): Promise<CommentView> {
    const existing = await this.requireComment(commentId);
    if (existing.author.id !== viewerId) throw AppError.forbidden('You can only edit your own comments.');
    if (existing.content === content) return toCommentView(existing, viewerId);
    const updated = await this.comments.update(commentId, content);
    if (!updated) throw AppError.notFound('Comment not found.');
    return toCommentView(updated, viewerId);
  }

  /** Only the comment's author may delete it. Returns the post's fresh comment count. */
  async delete(viewerId: string, commentId: string): Promise<{ postId: string; commentCount: number }> {
    const existing = await this.requireComment(commentId);
    if (existing.author.id !== viewerId) throw AppError.forbidden('You can only delete your own comments.');
    await this.comments.delete(commentId);
    return { postId: existing.postId, commentCount: await this.comments.count(existing.postId) };
  }

  private async requirePost(postId: string, viewerId: string): Promise<PostRecord> {
    const post = await this.posts.findById(postId, viewerId);
    if (!post) throw AppError.notFound('Post not found.');
    return post;
  }

  private async requireComment(commentId: string) {
    const comment = await this.comments.findById(commentId);
    if (!comment) throw AppError.notFound('Comment not found.');
    return comment;
  }
}
