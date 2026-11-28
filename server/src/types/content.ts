/** API shapes for posts and comments. Built only by services/contentViews.ts, which whitelists fields. */

export interface AuthorView {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
}

export interface PostImageView {
  id: string;
  /** A signed, expiring server path; the client resolves it against the API origin. Do not store it. */
  url: string;
}

export interface PostView {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  /** True when the post was edited after it was created (updatedAt differs from createdAt). */
  isEdited: boolean;
  author: AuthorView;
  likeCount: number;
  commentCount: number;
  /** In display order. Empty for text-only posts. */
  images: PostImageView[];
  likedByViewer: boolean;
  /** The viewer wrote this post, so the client may show edit and delete controls. The server still enforces it. */
  isMine: boolean;
}

export interface CommentView {
  id: string;
  postId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  isEdited: boolean;
  author: AuthorView;
  isMine: boolean;
}

export interface CursorPage<T> {
  items: T[];
  /** Pass as `cursor` to get the next page; null when there are no more items. */
  nextCursor: string | null;
  /** Present on profile post lists. */
  total?: number;
}
