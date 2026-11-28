import type { PrismaClient } from '../generated/prisma/client.js';
import type { DiscardResult, PostImageRepository, StagedImage, StoredPostImage } from './contentTypes.js';

export class PrismaPostImageRepository implements PostImageRepository {
  constructor(private readonly db: PrismaClient) {}

  async stage(ownerId: string, image: { contentType: string; data: Uint8Array }): Promise<StagedImage> {
    const data = Uint8Array.from(image.data);
    const row = await this.db.postImage.create({
      data: { ownerId, contentType: image.contentType, data, sizeBytes: data.byteLength },
      select: { id: true, contentType: true, sizeBytes: true },
    });
    return { id: row.id, contentType: row.contentType, sizeBytes: row.sizeBytes };
  }

  countPending(ownerId: string): Promise<number> {
    // Phase 8: an image used by a story is not "pending" any more.
    return this.db.postImage.count({ where: { ownerId, postId: null, story: null } });
  }

  async purgePending(before: Date): Promise<number> {
    const result = await this.db.postImage.deleteMany({ where: { postId: null, story: null, createdAt: { lt: before } } });
    return result.count;
  }

  async discardPending(id: string, ownerId: string): Promise<DiscardResult> {
    // The WHERE clause is the whole rule: the owner's own, still-pending image. Anything else matches nothing.
    const removed = await this.db.postImage.deleteMany({ where: { id, ownerId, postId: null, story: null } });
    if (removed.count > 0) return 'deleted';
    const existing = await this.db.postImage.findFirst({ where: { id, ownerId }, select: { id: true } });
    return existing ? 'attached' : 'missing';
  }

  async read(id: string): Promise<StoredPostImage | null> {
    const row = await this.db.postImage.findFirst({
      // A story's image is served only while the story is active (not expired) and its author is active; story images are
      // never "pending", so they are matched by the story branch only.
      where: {
        id,
        OR: [
          { postId: null, story: null },
          { post: { author: { isActive: true } } },
          { story: { expiresAt: { gt: new Date() }, author: { isActive: true } } },
        ],
      },
      select: { contentType: true, data: true },
    });
    return row ? { contentType: row.contentType, data: row.data } : null;
  }
}
