import type { PrismaClient } from '../generated/prisma/client.js';
import type { CommentRecord, CommentRepository, CursorPosition, KeysetPage } from './contentTypes.js';
import { AUTHOR_SELECT, isForeignKeyViolation } from './prismaPostRepository.js';

const COMMENT_SELECT = {
  id: true,
  postId: true,
  content: true,
  createdAt: true,
  updatedAt: true,
  author: { select: AUTHOR_SELECT },
} as const;

function toRecord(row: CommentRecord): CommentRecord {
  return {
    id: row.id,
    postId: row.postId,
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
  };
}

export class PrismaCommentRepository implements CommentRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(postId: string, authorId: string, content: string): Promise<CommentRecord | null> {
    const now = new Date();
    try {
      const row = await this.db.comment.create({ data: { postId, authorId, content, createdAt: now, updatedAt: now }, select: COMMENT_SELECT });
      return toRecord(row);
    } catch (error) {
      if (isForeignKeyViolation(error)) return null;
      throw error;
    }
  }

  async findById(id: string): Promise<CommentRecord | null> {
    const row = await this.db.comment.findUnique({ where: { id }, select: COMMENT_SELECT });
    return row ? toRecord(row) : null;
  }

  async update(id: string, content: string): Promise<CommentRecord | null> {
    const result = await this.db.comment.updateMany({ where: { id }, data: { content, updatedAt: new Date() } });
    return result.count === 0 ? null : this.findById(id);
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.db.comment.deleteMany({ where: { id } });
    return result.count > 0;
  }

  async list(postId: string, after: CursorPosition | null, limit: number): Promise<KeysetPage<CommentRecord>> {
    // Oldest first, so a conversation reads top to bottom; the cursor moves forward in time.
    const keyset = after ? [{ OR: [{ createdAt: { gt: after.createdAt } }, { createdAt: after.createdAt, id: { gt: after.id } }] }] : [];
    const rows = await this.db.comment.findMany({
      where: { AND: [{ postId, author: { isActive: true } }, ...keyset] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      select: COMMENT_SELECT,
    });
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map(toRecord);
    const last = items[items.length - 1];
    return { items, next: hasMore && last ? { createdAt: last.createdAt, id: last.id } : null };
  }

  async count(postId: string): Promise<number> {
    return this.db.comment.count({ where: { postId, author: { isActive: true } } });
  }
}
