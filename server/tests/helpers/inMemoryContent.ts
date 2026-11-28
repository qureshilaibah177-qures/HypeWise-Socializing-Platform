import { randomUUID } from 'node:crypto';
import {
  InvalidImagesError,
  type AuthorSummary,
  type CommentRecord,
  type CommentRepository,
  type CursorPosition,
  type DiscardResult,
  type KeysetPage,
  type LikeResult,
  type PostImageRepository,
  type PostRecord,
  type PostRepository,
  type StagedImage,
  type StoredPostImage,
} from '../../src/repositories/contentTypes.js';
import type { InMemoryFollowRepository, InMemoryProfileRepository } from './inMemorySocial.js';

interface PostRow {
  id: string;
  authorId: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}
interface CommentRow extends PostRow {
  postId: string;
}
export interface ImageRow {
  id: string;
  postId: string | null;
  ownerId: string;
  position: number;
  contentType: string;
  data: Uint8Array;
  createdAt: Date;
}

/**
 * Test double for posts, likes and comments. It mimics the database rules that matter:
 * unique (post, user) likes, cascade delete of likes and comments, active authors only, keyset ordering.
 */
export class InMemoryContent implements PostRepository {
  readonly postRows = new Map<string, PostRow>();
  readonly likeRows: { postId: string; userId: string }[] = [];
  readonly commentRows = new Map<string, CommentRow>();
  readonly imageRows = new Map<string, ImageRow>();
  // Starts near the real time, so "older than 24 hours" checks in the image service behave realistically.
  private clock = Date.now() - 100_000_000;

  constructor(
    private readonly profiles: InMemoryProfileRepository,
    private readonly follows: InMemoryFollowRepository,
  ) {}

  /** Strictly increasing timestamps, so ordering in tests is deterministic. */
  tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }

  private author(id: string): AuthorSummary | null {
    const user = this.profiles.users.users.get(id);
    if (!user || !user.isActive) return null;
    const extras = (this.profiles as unknown as { extrasOf(id: string): { avatarUpdatedAt: Date | null } }).extrasOf(id);
    return { id: user.id, username: user.username, firstName: user.firstName, lastName: user.lastName, avatarUpdatedAt: extras.avatarUpdatedAt };
  }

  private active(id: string): boolean {
    return this.author(id) !== null;
  }

  private postRecord(row: PostRow, viewerId: string): PostRecord | null {
    const author = this.author(row.authorId);
    if (!author) return null;
    return {
      id: row.id,
      content: row.content,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      author,
      likeCount: this.likeRows.filter((like) => like.postId === row.id && this.active(like.userId)).length,
      commentCount: this.commentList(row.id).length,
      images: this.imagesOf(row.id).map((image) => ({ id: image.id, contentType: image.contentType })),
      likedByViewer: this.likeRows.some((like) => like.postId === row.id && like.userId === viewerId),
    };
  }

  private commentList(postId: string): CommentRow[] {
    return [...this.commentRows.values()].filter((row) => row.postId === postId && this.active(row.authorId));
  }

  private commentRecord(row: CommentRow): CommentRecord | null {
    const author = this.author(row.authorId);
    return author ? { id: row.id, postId: row.postId, content: row.content, createdAt: row.createdAt, updatedAt: row.updatedAt, author } : null;
  }

  // ---- PostRepository ----

  private imagesOf(postId: string): ImageRow[] {
    return [...this.imageRows.values()].filter((image) => image.postId === postId).sort((a, b) => a.position - b.position);
  }

  async create(authorId: string, content: string, imageIds: string[]): Promise<PostRecord> {
    // All-or-nothing, like the database transaction: validate every image before changing anything.
    for (const imageId of imageIds) {
      const image = this.imageRows.get(imageId);
      if (!image || image.ownerId !== authorId || image.postId !== null) throw new InvalidImagesError();
    }
    if (new Set(imageIds).size !== imageIds.length) throw new InvalidImagesError();

    const now = this.tick();
    const row: PostRow = { id: randomUUID(), authorId, content, createdAt: now, updatedAt: now };
    this.postRows.set(row.id, row);
    imageIds.forEach((imageId, position) => Object.assign(this.imageRows.get(imageId)!, { postId: row.id, position }));
    return this.postRecord(row, authorId)!;
  }

  async findById(id: string, viewerId: string): Promise<PostRecord | null> {
    const row = this.postRows.get(id);
    return row ? this.postRecord(row, viewerId) : null;
  }

  async update(id: string, content: string, imageIds?: string[]): Promise<PostRecord | null> {
    const row = this.postRows.get(id);
    if (!row) return null;
    if (imageIds) {
      for (const imageId of imageIds) {
        const image = this.imageRows.get(imageId);
        const usable = image && (image.postId === id || (image.postId === null && image.ownerId === row.authorId));
        if (!usable) throw new InvalidImagesError();
      }
      if (new Set(imageIds).size !== imageIds.length) throw new InvalidImagesError();
      for (const image of this.imagesOf(id)) if (!imageIds.includes(image.id)) this.imageRows.delete(image.id);
      imageIds.forEach((imageId, position) => Object.assign(this.imageRows.get(imageId)!, { postId: id, position }));
    }
    row.content = content;
    row.updatedAt = this.tick();
    return this.postRecord(row, row.authorId);
  }

  async delete(id: string): Promise<boolean> {
    if (!this.postRows.delete(id)) return false;
    // The images go with the post, then ON DELETE CASCADE for likes and comments.
    for (const [imageId, image] of this.imageRows) if (image.postId === id) this.imageRows.delete(imageId);
    for (let i = this.likeRows.length - 1; i >= 0; i -= 1) if (this.likeRows[i]!.postId === id) this.likeRows.splice(i, 1);
    for (const [commentId, row] of this.commentRows) if (row.postId === id) this.commentRows.delete(commentId);
    return true;
  }

  async feed(viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<PostRecord>> {
    const authorIds = [...new Set([...this.postRows.values()].map((row) => row.authorId))];
    const followed = await this.follows.followedAmong(viewerId, authorIds);
    const rows = [...this.postRows.values()].filter((row) => row.authorId === viewerId || followed.has(row.authorId));
    return this.postPage(rows, viewerId, after, limit);
  }

  async byAuthor(authorId: string, viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<PostRecord>> {
    return this.postPage([...this.postRows.values()].filter((row) => row.authorId === authorId), viewerId, after, limit);
  }

  async countByAuthor(authorId: string): Promise<number> {
    return this.active(authorId) ? [...this.postRows.values()].filter((row) => row.authorId === authorId).length : 0;
  }

  async like(postId: string, userId: string): Promise<LikeResult> {
    if (!this.postRows.has(postId)) return 'missing';
    if (this.likeRows.some((like) => like.postId === postId && like.userId === userId)) return 'exists';
    this.likeRows.push({ postId, userId });
    return 'created';
  }

  async unlike(postId: string, userId: string): Promise<boolean> {
    const index = this.likeRows.findIndex((like) => like.postId === postId && like.userId === userId);
    if (index === -1) return false;
    this.likeRows.splice(index, 1);
    return true;
  }

  private postPage(rows: PostRow[], viewerId: string, after: CursorPosition | null, limit: number): KeysetPage<PostRecord> {
    const ordered = rows
      .filter((row) => this.active(row.authorId))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1))
      .filter((row) => !after || row.createdAt.getTime() < after.createdAt.getTime() || (row.createdAt.getTime() === after.createdAt.getTime() && row.id < after.id));
    const items = ordered.slice(0, limit).map((row) => this.postRecord(row, viewerId)!);
    const last = items[items.length - 1];
    return { items, next: ordered.length > limit && last ? { createdAt: last.createdAt, id: last.id } : null };
  }

  /** The comment side of the same store, so deleting a post cascades to its comments. */
  get comments(): CommentRepository {
    const store = this;
    return {
      async create(postId, authorId, content) {
        if (!store.postRows.has(postId)) return null;
        const now = store.tick();
        const row: CommentRow = { id: randomUUID(), postId, authorId, content, createdAt: now, updatedAt: now };
        store.commentRows.set(row.id, row);
        return store.commentRecord(row);
      },
      async findById(id) {
        const row = store.commentRows.get(id);
        return row ? store.commentRecord(row) : null;
      },
      async update(id, content) {
        const row = store.commentRows.get(id);
        if (!row) return null;
        row.content = content;
        row.updatedAt = store.tick();
        return store.commentRecord(row);
      },
      async delete(id) {
        return store.commentRows.delete(id);
      },
      async list(postId, after, limit) {
        const ordered = store
          .commentList(postId)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
          .filter((row) => !after || row.createdAt.getTime() > after.createdAt.getTime() || (row.createdAt.getTime() === after.createdAt.getTime() && row.id > after.id));
        const items = ordered.slice(0, limit).map((row) => store.commentRecord(row)!);
        const last = items[items.length - 1];
        return { items, next: ordered.length > limit && last ? { createdAt: last.createdAt, id: last.id } : null };
      },
      async count(postId) {
        return store.commentList(postId).length;
      },
    };
  }

  /** The upload side of the same store, so attaching and deleting posts affect the same rows. */
  get images(): PostImageRepository {
    const store = this;
    return {
      async stage(ownerId, image): Promise<StagedImage> {
        const row: ImageRow = { id: randomUUID(), postId: null, ownerId, position: 0, contentType: image.contentType, data: Uint8Array.from(image.data), createdAt: new Date() };
        store.imageRows.set(row.id, row);
        return { id: row.id, contentType: row.contentType, sizeBytes: row.data.byteLength };
      },
      async countPending(ownerId) {
        return [...store.imageRows.values()].filter((image) => image.ownerId === ownerId && image.postId === null).length;
      },
      async purgePending(before) {
        let removed = 0;
        for (const [id, image] of store.imageRows) {
          if (image.postId === null && image.createdAt.getTime() < before.getTime()) {
            store.imageRows.delete(id);
            removed += 1;
          }
        }
        return removed;
      },
      async discardPending(id, ownerId): Promise<DiscardResult> {
        const image = store.imageRows.get(id);
        if (!image || image.ownerId !== ownerId) return 'missing';
        if (image.postId !== null) return 'attached';
        store.imageRows.delete(id);
        return 'deleted';
      },
      async read(id): Promise<StoredPostImage | null> {
        const image = store.imageRows.get(id);
        if (!image) return null;
        if (image.postId !== null) {
          const post = store.postRows.get(image.postId);
          if (!post || !store.active(post.authorId)) return null;
        }
        return { contentType: image.contentType, data: image.data };
      },
    };
  }
}
