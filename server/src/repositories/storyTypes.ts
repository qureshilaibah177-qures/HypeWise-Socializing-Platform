import type { AuthorSummary, CursorPosition, KeysetPage } from './contentTypes.js';

export interface StoryRecord {
  id: string;
  author: AuthorSummary;
  imageId: string;
  caption: string | null;
  createdAt: Date;
  expiresAt: Date;
  /** Whether the viewer passed to the query has viewed it. */
  viewedByViewer: boolean;
  viewCount: number;
}

export interface StoryGroupRecord {
  author: AuthorSummary;
  /** Newest story time: groups are ordered by it. */
  latestAt: Date;
  /** Oldest first, the order they are watched in. */
  stories: StoryRecord[];
}

export interface StoryViewerRecord {
  viewer: AuthorSummary;
  viewedAt: Date;
}

export interface NewStory {
  authorId: string;
  imageId: string;
  caption: string | null;
  createdAt: Date;
  expiresAt: Date;
}

/**
 * Every read takes `now` and returns only ACTIVE stories (expiresAt > now) of ACTIVE authors. Stories are public: any signed-in
 * user may see any active story.
 */
export interface StoryRepository {
  /** Null when the image is not a pending upload owned by the author (or is already a story). */
  create(story: NewStory): Promise<StoryRecord | null>;
  countActive(authorId: string, now: Date): Promise<number>;
  /** Deletes expired stories with their images and views; returns how many. */
  purgeExpired(now: Date, limit: number): Promise<number>;
  findVisible(id: string, viewerId: string, now: Date): Promise<StoryRecord | null>;
  /** The viewer's own group first (page one only), then the people they follow with active stories, newest first. */
  feed(viewerId: string, now: Date, after: CursorPosition | null, limit: number): Promise<{ groups: StoryGroupRecord[]; next: CursorPosition | null }>;
  forAuthor(authorId: string, viewerId: string, now: Date): Promise<StoryGroupRecord | null>;
  /** True when the author's own story existed and was removed together with its image. */
  delete(id: string, authorId: string): Promise<boolean>;
  /** Idempotent: a second view by the same person changes nothing. */
  recordView(storyId: string, viewerId: string, at: Date): Promise<void>;
  viewers(storyId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<StoryViewerRecord>>;
}
