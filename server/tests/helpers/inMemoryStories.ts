import { randomUUID } from 'node:crypto';
import type { AuthorSummary, CursorPosition, KeysetPage } from '../../src/repositories/contentTypes.js';
import type { NewStory, StoryGroupRecord, StoryRecord, StoryRepository, StoryViewerRecord } from '../../src/repositories/storyTypes.js';
import type { InMemoryUserRepository } from './inMemoryRepositories.js';
import type { InMemoryFollowRepository } from './inMemorySocial.js';

interface Row {
  id: string;
  authorId: string;
  imageId: string;
  caption: string | null;
  createdAt: Date;
  expiresAt: Date;
}

/**
 * Test double for stories. It applies the same read rule as the Prisma repository: not expired and author active (stories are
 * public to every signed-in user). Images are tracked so claiming and deleting can be tested.
 */
export class InMemoryStories implements StoryRepository {
  readonly rows: Row[] = [];
  readonly views: { storyId: string; viewerId: string; viewedAt: Date }[] = [];
  /** imageId -> ownerId, for uploads nobody uses yet. */
  readonly pendingImages = new Map<string, string>();
  readonly storyImages = new Set<string>();

  constructor(
    private readonly users: InMemoryUserRepository,
    private readonly follows: InMemoryFollowRepository,
  ) {}

  /** A staged upload (what POST /post-images creates). */
  addPendingImage(ownerId: string): string {
    const id = randomUUID();
    this.pendingImages.set(id, ownerId);
    return id;
  }

  private author(id: string): AuthorSummary {
    const user = this.users.users.get(id)!;
    return { id: user.id, username: user.username, firstName: user.firstName, lastName: user.lastName, avatarUpdatedAt: null };
  }

  private async canRead(row: Row, _viewerId: string, now: Date): Promise<boolean> {
    return row.expiresAt.getTime() > now.getTime() && this.users.users.get(row.authorId)?.isActive === true;
  }

  private record(row: Row, viewerId: string): StoryRecord {
    const views = this.views.filter((v) => v.storyId === row.id);
    return {
      id: row.id,
      author: this.author(row.authorId),
      imageId: row.imageId,
      caption: row.caption,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      viewedByViewer: row.authorId === viewerId || views.some((v) => v.viewerId === viewerId),
      viewCount: views.length,
    };
  }

  private async readableRows(authorId: string, viewerId: string, now: Date): Promise<Row[]> {
    const out: Row[] = [];
    for (const row of this.rows.filter((r) => r.authorId === authorId)) if (await this.canRead(row, viewerId, now)) out.push(row);
    return out.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1));
  }

  private group(authorId: string, rows: Row[], viewerId: string): StoryGroupRecord {
    const stories = rows.map((r) => this.record(r, viewerId));
    return { author: this.author(authorId), latestAt: stories[stories.length - 1]!.createdAt, stories };
  }

  async create(story: NewStory): Promise<StoryRecord | null> {
    if (this.pendingImages.get(story.imageId) !== story.authorId) return null;
    this.pendingImages.delete(story.imageId);
    this.storyImages.add(story.imageId);
    const row: Row = { id: randomUUID(), ...story };
    this.rows.push(row);
    return this.record(row, story.authorId);
  }

  async countActive(authorId: string, now: Date): Promise<number> {
    return this.rows.filter((r) => r.authorId === authorId && r.expiresAt > now).length;
  }

  async purgeExpired(now: Date, limit: number): Promise<number> {
    const expired = this.rows.filter((r) => r.expiresAt <= now).slice(0, limit);
    for (const row of expired) {
      this.rows.splice(this.rows.indexOf(row), 1);
      this.storyImages.delete(row.imageId);
      for (let i = this.views.length - 1; i >= 0; i -= 1) if (this.views[i]!.storyId === row.id) this.views.splice(i, 1);
    }
    return expired.length;
  }

  async findVisible(id: string, viewerId: string, now: Date): Promise<StoryRecord | null> {
    const row = this.rows.find((r) => r.id === id);
    return row && (await this.canRead(row, viewerId, now)) ? this.record(row, viewerId) : null;
  }

  async feed(viewerId: string, now: Date, after: CursorPosition | null, limit: number) {
    const followed: string[] = [];
    for (const user of this.users.users.values()) if (await this.follows.isFollowing(viewerId, user.id)) followed.push(user.id);
    const others = [];
    for (const authorId of followed) {
      const rows = await this.readableRows(authorId, viewerId, now);
      if (rows.length > 0) others.push({ authorId, latestAt: rows[rows.length - 1]!.createdAt, rows });
    }
    others.sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime() || (a.authorId < b.authorId ? 1 : -1));
    const rest = after
      ? others.filter((o) => o.latestAt.getTime() < after.createdAt.getTime() || (o.latestAt.getTime() === after.createdAt.getTime() && o.authorId < after.id))
      : others;
    const page = rest.slice(0, limit);
    const groups: StoryGroupRecord[] = [];
    if (!after) {
      const own = await this.readableRows(viewerId, viewerId, now);
      if (own.length > 0) groups.push(this.group(viewerId, own, viewerId));
    }
    for (const o of page) groups.push(this.group(o.authorId, o.rows, viewerId));
    const last = page[page.length - 1];
    return { groups, next: rest.length > limit && last ? { createdAt: last.latestAt, id: last.authorId } : null };
  }

  async forAuthor(authorId: string, viewerId: string, now: Date): Promise<StoryGroupRecord | null> {
    const rows = await this.readableRows(authorId, viewerId, now);
    return rows.length === 0 ? null : this.group(authorId, rows, viewerId);
  }

  async delete(id: string, authorId: string): Promise<boolean> {
    const index = this.rows.findIndex((r) => r.id === id && r.authorId === authorId);
    if (index === -1) return false;
    const [row] = this.rows.splice(index, 1);
    this.storyImages.delete(row!.imageId);
    for (let i = this.views.length - 1; i >= 0; i -= 1) if (this.views[i]!.storyId === id) this.views.splice(i, 1);
    return true;
  }

  async recordView(storyId: string, viewerId: string, at: Date): Promise<void> {
    if (!this.views.some((v) => v.storyId === storyId && v.viewerId === viewerId)) this.views.push({ storyId, viewerId, viewedAt: at });
  }

  async viewers(storyId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<StoryViewerRecord>> {
    const all = this.views
      .filter((v) => v.storyId === storyId && this.users.users.get(v.viewerId)?.isActive === true)
      .sort((a, b) => b.viewedAt.getTime() - a.viewedAt.getTime() || (a.viewerId < b.viewerId ? 1 : -1))
      .filter((v) => !after || v.viewedAt.getTime() < after.createdAt.getTime() || (v.viewedAt.getTime() === after.createdAt.getTime() && v.viewerId < after.id));
    const items = all.slice(0, limit);
    const last = items[items.length - 1];
    return {
      items: items.map((v) => ({ viewer: this.author(v.viewerId), viewedAt: v.viewedAt })),
      next: all.length > limit && last ? { createdAt: last.viewedAt, id: last.viewerId } : null,
    };
  }
}
