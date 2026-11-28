import type { PrismaClient } from '../generated/prisma/client.js';
import { InvalidImagesError, type CursorPosition, type KeysetPage, type LikeResult, type PostRecord, type PostRepository } from './contentTypes.js';
import { isUniqueViolation } from './prismaUserRepository.js';

export const AUTHOR_SELECT = { id: true, username: true, firstName: true, lastName: true, avatarUpdatedAt: true } as const;

interface PostRow {
  id: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  author: { id: string; username: string; firstName: string; lastName: string; avatarUpdatedAt: Date | null };
  _count: { likes: number; comments: number };
  likes: { userId: string }[];
  images: { id: string; contentType: string }[];
}

/** Foreign-key violation (the post disappeared between the check and the insert). */
export function isForeignKeyViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (code === 'P2003') return true;
  return typeof message === 'string' && /foreign key|\b547\b/i.test(message);
}

/** Posts older than the cursor in (createdAt desc, id desc) order. */
function keyset(after: CursorPosition | null) {
  if (!after) return [];
  return [{ OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] }];
}

function toRecord(row: PostRow): PostRecord {
  return {
    id: row.id,
    content: row.content,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    author: {
      id: row.author.id,
      username: row.author.username,
      firstName: row.author.firstName,
      lastName: row.author.lastName,
      avatarUpdatedAt: row.author.avatarUpdatedAt,
    },
    likeCount: row._count.likes,
    commentCount: row._count.comments,
    images: row.images.map((image) => ({ id: image.id, contentType: image.contentType })),
    likedByViewer: row.likes.length > 0,
  };
}

/** Select for one viewer: counts come from rows, and `likes` holds at most the viewer's own like. */
function postSelect(viewerId: string) {
  return {
    id: true,
    content: true,
    createdAt: true,
    updatedAt: true,
    author: { select: AUTHOR_SELECT },
    // Active authors only, so the number always matches the comments list.
    _count: { select: { likes: { where: { user: { isActive: true } } }, comments: { where: { author: { isActive: true } } } } },
    likes: { where: { userId: viewerId }, select: { userId: true }, take: 1 },
    // References only (never the bytes): the feed stays light and the bytes are fetched one image at a time.
    images: { select: { id: true, contentType: true }, orderBy: { position: 'asc' } },
  } as const;
}

export class PrismaPostRepository implements PostRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(authorId: string, content: string, imageIds: string[]): Promise<PostRecord> {
    const now = new Date();
    const id = await this.db.$transaction(async (tx) => {
      const post = await tx.post.create({ data: { authorId, content, createdAt: now, updatedAt: now }, select: { id: true } });
      // Each image is claimed only if it is still pending AND uploaded by this author. Two posts racing for one
      // image cannot both win: the loser's UPDATE finds postId already set, matches 0 rows, and its whole transaction rolls back.
      for (const [position, imageId] of imageIds.entries()) {
        const claimed = await tx.postImage.updateMany({ where: { id: imageId, ownerId: authorId, postId: null }, data: { postId: post.id, position } });
        if (claimed.count !== 1) throw new InvalidImagesError();
      }
      return post.id;
    });
    const row = await this.db.post.findUniqueOrThrow({ where: { id }, select: postSelect(authorId) });
    return toRecord(row);
  }

  async findById(id: string, viewerId: string): Promise<PostRecord | null> {
    const row = await this.db.post.findFirst({ where: { id, author: { isActive: true } }, select: postSelect(viewerId) });
    return row ? toRecord(row) : null;
  }

  async update(id: string, content: string, imageIds?: string[]): Promise<PostRecord | null> {
    const authorId = await this.db.$transaction(async (tx) => {
      const post = await tx.post.findUnique({ where: { id }, select: { authorId: true } });
      if (!post) return null;

      if (imageIds) {
        // Images that are no longer wanted are deleted (an edit that drops a picture removes its bytes).
        await tx.postImage.deleteMany({ where: { postId: id, id: { notIn: imageIds } } });
        for (const [position, imageId] of imageIds.entries()) {
          // Either already on this post, or a pending upload of this post's author. Another post's image, or another user's upload, matches nothing.
          const claimed = await tx.postImage.updateMany({
            where: { id: imageId, OR: [{ postId: id }, { postId: null, ownerId: post.authorId }] },
            data: { postId: id, position },
          });
          if (claimed.count !== 1) throw new InvalidImagesError();
        }
      }
      await tx.post.update({ where: { id }, data: { content, updatedAt: new Date() } });
      return post.authorId;
    });
    return authorId ? this.findById(id, authorId) : null;
  }

  async delete(id: string): Promise<boolean> {
    // One transaction: the images go explicitly (not only through ON DELETE CASCADE), then the post, whose likes and comments cascade.
    const [, removed] = await this.db.$transaction([this.db.postImage.deleteMany({ where: { postId: id } }), this.db.post.deleteMany({ where: { id } })]);
    return removed.count > 0;
  }

  feed(viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<PostRecord>> {
    return this.page(
      [
        { author: { isActive: true } },
        // Own posts are always included, whatever the follow graph looks like.
        { OR: [{ authorId: viewerId }, { author: { followers: { some: { followerId: viewerId } } } }] },
      ],
      viewerId,
      after,
      limit,
    );
  }

  byAuthor(authorId: string, viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<PostRecord>> {
    return this.page([{ authorId }, { author: { isActive: true } }], viewerId, after, limit);
  }

  async countByAuthor(authorId: string): Promise<number> {
    return this.db.post.count({ where: { authorId, author: { isActive: true } } });
  }

  async like(postId: string, userId: string): Promise<LikeResult> {
    try {
      await this.db.postLike.create({ data: { postId, userId } });
      return 'created';
    } catch (error) {
      if (isUniqueViolation(error)) return 'exists';
      if (isForeignKeyViolation(error)) return 'missing';
      throw error;
    }
  }

  async unlike(postId: string, userId: string): Promise<boolean> {
    const result = await this.db.postLike.deleteMany({ where: { postId, userId } });
    return result.count > 0;
  }

  private async page(conditions: object[], viewerId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<PostRecord>> {
    const rows = await this.db.post.findMany({
      where: { AND: [...conditions, ...keyset(after)] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: postSelect(viewerId),
    });
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map(toRecord);
    const last = items[items.length - 1];
    return { items, next: hasMore && last ? { createdAt: last.createdAt, id: last.id } : null };
  }
}
