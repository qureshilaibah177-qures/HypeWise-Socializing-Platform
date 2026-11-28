/** Storage contracts for posts, likes and comments. Prisma implementations live beside this file. */

/** The public part of an author; never contains email or credentials. */
export interface AuthorSummary {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  avatarUpdatedAt: Date | null;
}

/** Reference to an attached image: no bytes, so feeds stay light. */
export interface PostImageRef {
  id: string;
  contentType: string;
}

/** Thrown by a post repository when an image cannot be attached: missing, someone else's, or already used. One cause, so nothing is revealed. */
export class InvalidImagesError extends Error {
  constructor() {
    super('One or more images cannot be attached.');
    this.name = 'InvalidImagesError';
  }
}

export interface PostRecord {
  id: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  author: AuthorSummary;
  likeCount: number;
  commentCount: number;
  /** Attached images in display order. */
  images: PostImageRef[];
  /** Whether the viewer passed to the query has liked this post. */
  likedByViewer: boolean;
}

export interface CommentRecord {
  id: string;
  postId: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  author: AuthorSummary;
}

/** Keyset position: the (createdAt, id) of the last item already returned. */
export interface CursorPosition {
  createdAt: Date;
  id: string;
}

export interface KeysetPage<T> {
  items: T[];
  /** Position of the last item when more items exist, otherwise null. */
  next: CursorPosition | null;
}

export type LikeResult = 'created' | 'exists' | 'missing';

export interface PostRepository {
  /**
   * createdAt and updatedAt are set to the same instant. The post and the claiming of `imageIds` (in order) happen in one
   * transaction: every image must be a pending upload owned by `authorId`, otherwise nothing is created.
   * @throws InvalidImagesError
   */
  create(authorId: string, content: string, imageIds: string[]): Promise<PostRecord>;
  /** Null when the post does not exist or its author is deactivated. */
  findById(id: string, viewerId: string): Promise<PostRecord | null>;
  /**
   * Sets updatedAt to now. Null when the post does not exist. When `imageIds` is given it is the post's complete, ordered
   * image list: images left out are deleted, new ones must be pending uploads of the post's author (all in one transaction).
   * @throws InvalidImagesError
   */
  update(id: string, content: string, imageIds?: string[]): Promise<PostRecord | null>;
  /** Also removes the post's images, likes and comments, in one transaction. @returns false when the post did not exist. */
  delete(id: string): Promise<boolean>;
  /** The viewer's own posts plus posts of people the viewer follows, newest first. */
  feed(viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<PostRecord>>;
  byAuthor(authorId: string, viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<PostRecord>>;
  countByAuthor(authorId: string): Promise<number>;
  /** @returns 'missing' when the post does not exist. */
  like(postId: string, userId: string): Promise<LikeResult>;
  /** @returns true when a like was removed. */
  unlike(postId: string, userId: string): Promise<boolean>;
}

export interface CommentRepository {
  /** Null when the post does not exist. */
  create(postId: string, authorId: string, content: string): Promise<CommentRecord | null>;
  findById(id: string): Promise<CommentRecord | null>;
  update(id: string, content: string): Promise<CommentRecord | null>;
  /** @returns false when the comment did not exist. */
  delete(id: string): Promise<boolean>;
  /** Oldest first. */
  list(postId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<CommentRecord>>;
  count(postId: string): Promise<number>;
}

export interface StagedImage {
  id: string;
  contentType: string;
  sizeBytes: number;
}

export interface StoredPostImage {
  contentType: string;
  data: Uint8Array;
}

export type DiscardResult = 'deleted' | 'attached' | 'missing';

/** Uploads that are not (yet) part of a post, and reading image bytes back. */
export interface PostImageRepository {
  stage(ownerId: string, image: { contentType: string; data: Uint8Array }): Promise<StagedImage>;
  countPending(ownerId: string): Promise<number>;
  /** Removes pending uploads created before `before`. */
  purgePending(before: Date): Promise<number>;
  /** Removes the owner's own pending upload. An image already attached to a post is not touched. */
  discardPending(id: string, ownerId: string): Promise<DiscardResult>;
  /** Bytes for serving. Null when missing, or when it belongs to a post whose author is deactivated. */
  read(id: string): Promise<StoredPostImage | null>;
}
