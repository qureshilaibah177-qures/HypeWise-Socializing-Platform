/** Mirrors the server's post and comment shapes (server/src/types/content.ts). */

export interface AuthorData {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  /** A server path; turn it into a URL with resolveImageUrl. */
  avatarUrl: string | null;
}

/** One picture of a post. `url` is a signed, expiring server path: turn it into a URL with resolveImageUrl. */
export interface PostImageData {
  id: string;
  url: string;
}

/** The answer to a successful upload: the image is stored but not yet part of any post. */
export interface StagedImage {
  id: string;
  contentType: string;
  sizeBytes: number;
}

export interface PostData {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  /** The post was edited after it was created. */
  isEdited: boolean;
  author: AuthorData;
  likeCount: number;
  commentCount: number;
  likedByViewer: boolean;
  /** The viewer wrote this post. The server still enforces ownership on every change. */
  isMine: boolean;
  /** In display order; empty for a text-only post. */
  images: PostImageData[];
}

export interface CommentData {
  id: string;
  postId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  isEdited: boolean;
  author: AuthorData;
  isMine: boolean;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
  /** Only on a user's post list. */
  total?: number;
}

export interface CreatedComment {
  comment: CommentData;
  commentCount: number;
}

export interface DeletedComment {
  postId: string;
  commentCount: number;
}
