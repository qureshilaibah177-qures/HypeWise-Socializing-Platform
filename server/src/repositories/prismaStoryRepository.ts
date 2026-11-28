import type { PrismaClient } from '../generated/prisma/client.js';
import type { CursorPosition, KeysetPage } from './contentTypes.js';
import { AUTHOR_SELECT } from './prismaPostRepository.js';
import { isUniqueViolation } from './prismaUserRepository.js';
import type { NewStory, StoryGroupRecord, StoryRecord, StoryRepository, StoryViewerRecord } from './storyTypes.js';

type AuthorRow = { id: string; username: string; firstName: string; lastName: string; avatarUpdatedAt: Date | null };
interface StoryRow {
  id: string;
  imageId: string;
  caption: string | null;
  createdAt: Date;
  expiresAt: Date;
  author: AuthorRow;
  views: { viewerId: string }[];
  _count: { views: number };
}

const storySelect = (viewerId: string) =>
  ({
    id: true,
    imageId: true,
    caption: true,
    createdAt: true,
    expiresAt: true,
    author: { select: AUTHOR_SELECT },
    // At most the viewer's own row.
    views: { where: { viewerId }, select: { viewerId: true } },
    _count: { select: { views: true } },
  }) as const;

/** The rule every read applies: not expired, and the author's account is active. Stories are public to every signed-in user. */
function readable(now: Date) {
  return { expiresAt: { gt: now }, author: { isActive: true } };
}

function toRecord(row: StoryRow, viewerId: string): StoryRecord {
  return {
    id: row.id,
    author: { ...row.author },
    imageId: row.imageId,
    caption: row.caption,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    viewedByViewer: row.author.id === viewerId || row.views.length > 0,
    viewCount: row._count.views,
  };
}

function toGroup(author: AuthorRow, rows: StoryRow[], viewerId: string): StoryGroupRecord {
  const stories = rows.map((row) => toRecord(row, viewerId));
  return { author: { ...author }, latestAt: stories.reduce((latest, s) => (s.createdAt > latest ? s.createdAt : latest), stories[0]!.createdAt), stories };
}

export class PrismaStoryRepository implements StoryRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(story: NewStory): Promise<StoryRecord | null> {
    // The image must be the author's own upload that nothing uses yet (not a post image, not another story).
    const image = await this.db.postImage.findFirst({
      where: { id: story.imageId, ownerId: story.authorId, postId: null, story: null },
      select: { id: true },
    });
    if (!image) return null;
    try {
      const row = await this.db.story.create({
        data: { authorId: story.authorId, imageId: story.imageId, caption: story.caption, createdAt: story.createdAt, expiresAt: story.expiresAt },
        select: storySelect(story.authorId),
      });
      return toRecord(row, story.authorId);
    } catch (error) {
      // Two requests claimed the same image: the unique index on imageId lets only one win.
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  countActive(authorId: string, now: Date): Promise<number> {
    return this.db.story.count({ where: { authorId, expiresAt: { gt: now } } });
  }

  async purgeExpired(now: Date, limit: number): Promise<number> {
    const expired = await this.db.story.findMany({ where: { expiresAt: { lte: now } }, select: { id: true, imageId: true }, take: limit });
    if (expired.length === 0) return 0;
    await this.db.$transaction([
      this.db.story.deleteMany({ where: { id: { in: expired.map((s) => s.id) } } }),
      this.db.postImage.deleteMany({ where: { id: { in: expired.map((s) => s.imageId) } } }),
    ]);
    return expired.length;
  }

  async findVisible(id: string, viewerId: string, now: Date): Promise<StoryRecord | null> {
    const row = await this.db.story.findFirst({ where: { id, ...readable(now) }, select: storySelect(viewerId) });
    return row ? toRecord(row, viewerId) : null;
  }

  async feed(viewerId: string, now: Date, after: CursorPosition | null, limit: number): Promise<{ groups: StoryGroupRecord[]; next: CursorPosition | null }> {
    const follows = await this.db.follow.findMany({ where: { followerId: viewerId }, select: { followingId: true } });
    const authorIds = follows.map((f) => f.followingId);

    // Who has something to show, and when their newest story was posted.
    const latest = await this.db.story.groupBy({
      by: ['authorId'],
      where: { authorId: { in: authorIds }, ...readable(now) },
      _max: { createdAt: true },
    });
    const ordered = latest
      .filter((row): row is typeof row & { _max: { createdAt: Date } } => row._max.createdAt !== null)
      .map((row) => ({ authorId: row.authorId.toLowerCase(), latestAt: row._max.createdAt }))
      .sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime() || (a.authorId < b.authorId ? 1 : -1));
    const rest = after
      ? ordered.filter((o) => o.latestAt.getTime() < after.createdAt.getTime() || (o.latestAt.getTime() === after.createdAt.getTime() && o.authorId < after.id))
      : ordered;
    const page = rest.slice(0, limit);
    const next = rest.length > limit ? { createdAt: page[page.length - 1]!.latestAt, id: page[page.length - 1]!.authorId } : null;

    // The viewer's own stories lead the first page and do not count against the page size.
    const wanted = [...(after ? [] : [viewerId]), ...page.map((p) => p.authorId)];
    const rows = await this.db.story.findMany({
      where: { authorId: { in: wanted }, ...readable(now) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: storySelect(viewerId),
    });
    const byAuthor = new Map<string, StoryRow[]>();
    for (const row of rows) {
      const key = row.author.id.toLowerCase();
      byAuthor.set(key, [...(byAuthor.get(key) ?? []), row]);
    }
    const own = after ? undefined : byAuthor.get(viewerId.toLowerCase());
    const groups: StoryGroupRecord[] = [];
    if (own) groups.push(toGroup(own[0]!.author, own, viewerId));
    for (const p of page) {
      const group = byAuthor.get(p.authorId);
      if (group && p.authorId !== viewerId.toLowerCase()) groups.push(toGroup(group[0]!.author, group, viewerId));
    }
    return { groups, next };
  }

  async forAuthor(authorId: string, viewerId: string, now: Date): Promise<StoryGroupRecord | null> {
    const rows = await this.db.story.findMany({
      where: { authorId, ...readable(now) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: storySelect(viewerId),
    });
    return rows.length === 0 ? null : toGroup(rows[0]!.author, rows, viewerId);
  }

  async delete(id: string, authorId: string): Promise<boolean> {
    // The WHERE clause is the ownership rule: someone else's story matches nothing.
    const story = await this.db.story.findFirst({ where: { id, authorId }, select: { imageId: true } });
    if (!story) return false;
    await this.db.$transaction([this.db.story.deleteMany({ where: { id, authorId } }), this.db.postImage.deleteMany({ where: { id: story.imageId } })]);
    return true;
  }

  async recordView(storyId: string, viewerId: string, at: Date): Promise<void> {
    try {
      await this.db.storyView.create({ data: { storyId, viewerId, viewedAt: at } });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error; // already viewed
    }
  }

  async viewers(storyId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<StoryViewerRecord>> {
    const rows = await this.db.storyView.findMany({
      where: {
        storyId,
        viewer: { isActive: true },
        ...(after ? { OR: [{ viewedAt: { lt: after.createdAt } }, { viewedAt: after.createdAt, viewerId: { lt: after.id } }] } : {}),
      },
      orderBy: [{ viewedAt: 'desc' }, { viewerId: 'desc' }],
      take: limit + 1,
      select: { viewerId: true, viewedAt: true, viewer: { select: AUTHOR_SELECT } },
    });
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];
    return {
      items: items.map((row) => ({ viewer: { ...row.viewer }, viewedAt: row.viewedAt })),
      next: rows.length > limit && last ? { createdAt: last.viewedAt, id: last.viewerId } : null,
    };
  }
}
