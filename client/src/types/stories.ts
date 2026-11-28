/** Mirrors the server's story shapes (server/src/types/stories.ts). */
import type { AuthorData } from './content';

export interface StoryData {
  id: string;
  /** A server path to the picture (signed, expiring); turn it into a URL with resolveImageUrl. */
  imageUrl: string;
  caption: string | null;
  createdAt: string;
  expiresAt: string;
  viewed: boolean;
  isMine: boolean;
  /** Only the owner gets the number; null for everyone else. */
  viewCount: number | null;
}

export interface StoryGroupData {
  author: AuthorData;
  isMine: boolean;
  hasUnviewed: boolean;
  latestAt: string;
  /** Oldest first. */
  stories: StoryData[];
}

export interface StoryViewerData {
  user: AuthorData;
  viewedAt: string;
}

export interface StoryPageData<T> {
  items: T[];
  nextCursor: string | null;
}
