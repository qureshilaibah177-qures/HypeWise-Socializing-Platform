import { MAX_ACTIVE_STORIES, STORY_PURGE_BATCH, STORY_TTL_MS } from '../config/stories.js';
import type { StoryGroupRecord, StoryRecord, StoryRepository } from '../repositories/storyTypes.js';
import type { ProfileRepository } from '../repositories/socialTypes.js';
import type { StoryGroupView, StoryPage, StoryView, StoryViewerView } from '../types/stories.js';
import { decodeCursor, encodeCursor } from '../utils/cursor.js';
import { AppError } from '../utils/errors.js';
import { toAuthorView } from './contentViews.js';
import type { ImageUrlSigner } from './imageUrlSigner.js';

export interface StoryServiceOptions {
  now?: () => Date;
  logger?: { warn(context: object, message: string): void };
}

const notFound = () => AppError.notFound('Story not found.');
const imageProblem = () => {
  const message = 'The image is not available. Upload it again.';
  return AppError.validation(message, [{ field: 'body.imageId', message }]);
};

/**
 * Image stories. Authorization lives here and in the repository's WHERE clauses, never in the browser:
 *  - stories are public: any signed-in user can see any active story; expired ones (and those of deactivated accounts) are
 *    indistinguishable from missing ones (404);
 *  - only the author can delete a story or see who viewed it.
 */
export class StoryService {
  private readonly now: () => Date;

  constructor(
    private readonly stories: StoryRepository,
    private readonly profiles: ProfileRepository,
    private readonly urls: ImageUrlSigner,
    private readonly options: StoryServiceOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
  }

  private story(record: StoryRecord, viewerId: string): StoryView {
    const mine = record.author.id.toLowerCase() === viewerId.toLowerCase();
    return {
      id: record.id,
      imageUrl: this.urls.url(record.imageId),
      caption: record.caption,
      createdAt: record.createdAt.toISOString(),
      expiresAt: record.expiresAt.toISOString(),
      viewed: record.viewedByViewer,
      isMine: mine,
      viewCount: mine ? record.viewCount : null,
    };
  }

  private group(record: StoryGroupRecord, viewerId: string): StoryGroupView {
    const stories = record.stories.map((s) => this.story(s, viewerId));
    return {
      author: toAuthorView(record.author),
      isMine: record.author.id.toLowerCase() === viewerId.toLowerCase(),
      hasUnviewed: stories.some((s) => !s.viewed),
      latestAt: record.latestAt.toISOString(),
      stories,
    };
  }

  /** `imageId` is a pending upload of the signed-in user (POST /post-images). The story lasts 24 hours from now. */
  async create(viewerId: string, imageId: string, caption: string | null): Promise<StoryView> {
    const now = this.now();
    if ((await this.stories.countActive(viewerId, now)) >= MAX_ACTIVE_STORIES) {
      throw AppError.tooManyRequests(`You can have up to ${MAX_ACTIVE_STORIES} active stories. Delete one or wait for one to expire.`);
    }
    // Housekeeping: expired stories are already hidden by every query; this frees their pictures. Never fails the request.
    try {
      await this.stories.purgeExpired(now, STORY_PURGE_BATCH);
    } catch (error) {
      this.options.logger?.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Could not purge expired stories');
    }
    const created = await this.stories.create({
      authorId: viewerId,
      imageId,
      caption: caption && caption.trim() !== '' ? caption.trim() : null,
      createdAt: now,
      expiresAt: new Date(now.getTime() + STORY_TTL_MS),
    });
    if (!created) throw imageProblem();
    return this.story(created, viewerId);
  }

  /** The story bar: the viewer's own group first, then people they follow, newest first. */
  async feed(viewerId: string, cursor: string | undefined, limit: number): Promise<StoryPage<StoryGroupView>> {
    const { groups, next } = await this.stories.feed(viewerId, this.now(), decodeCursor(cursor), limit);
    return { items: groups.map((g) => this.group(g, viewerId)), nextCursor: next ? encodeCursor(next) : null };
  }

  /** One person's active stories, for opening the viewer from a profile or a link. */
  async forUser(viewerId: string, username: string): Promise<StoryGroupView> {
    const profile = await this.profiles.findByUsername(username);
    const group = profile ? await this.stories.forAuthor(profile.id, viewerId, this.now()) : null;
    if (!group) throw notFound();
    return this.group(group, viewerId);
  }

  async delete(viewerId: string, id: string): Promise<void> {
    if (!(await this.stories.delete(id, viewerId))) throw notFound();
  }

  /** Records that the viewer watched it. The owner's own views are not counted. */
  async markViewed(viewerId: string, id: string): Promise<void> {
    const now = this.now();
    const story = await this.stories.findVisible(id, viewerId, now);
    if (!story) throw notFound();
    if (story.author.id.toLowerCase() === viewerId.toLowerCase()) return;
    await this.stories.recordView(id, viewerId, now);
  }

  /** Owner only. Everyone else, including people who can see the story, gets the same 404 as for a missing one. */
  async viewers(viewerId: string, id: string, cursor: string | undefined, limit: number): Promise<StoryPage<StoryViewerView>> {
    const story = await this.stories.findVisible(id, viewerId, this.now());
    if (!story || story.author.id.toLowerCase() !== viewerId.toLowerCase()) throw notFound();
    const page = await this.stories.viewers(id, decodeCursor(cursor), limit);
    return {
      items: page.items.map((v) => ({ user: toAuthorView(v.viewer), viewedAt: v.viewedAt.toISOString() })),
      nextCursor: page.next ? encodeCursor(page.next) : null,
    };
  }
}
