import type { AuthorView } from './content.js';

export interface StoryView {
  id: string;
  /** Signed, expiring link to the picture (same mechanism as post images). */
  imageUrl: string;
  caption: string | null;
  createdAt: string;
  expiresAt: string;
  /** The viewer has watched it. Always true for their own stories. */
  viewed: boolean;
  isMine: boolean;
  /** Only the owner sees how many people viewed it; null for everyone else. */
  viewCount: number | null;
}

export interface StoryGroupView {
  author: AuthorView;
  isMine: boolean;
  /** At least one story the viewer has not watched yet. */
  hasUnviewed: boolean;
  latestAt: string;
  /** Oldest first. */
  stories: StoryView[];
}

export interface StoryViewerView {
  user: AuthorView;
  viewedAt: string;
}

export interface StoryPage<T> {
  items: T[];
  nextCursor: string | null;
}
