import type { PrismaClient } from '../generated/prisma/client.js';
import type { NewRefreshToken, RefreshTokenRecord, RefreshTokenRepository } from './types.js';

interface RefreshTokenRow {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  persistent: boolean;
  expiresAt: Date;
  createdAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
}

function toRecord(row: RefreshTokenRow): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.userId,
    familyId: row.familyId,
    tokenHash: row.tokenHash,
    persistent: row.persistent,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    revokedAt: row.revokedAt,
    replacedById: row.replacedById,
  };
}

export class PrismaRefreshTokenRepository implements RefreshTokenRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(data: NewRefreshToken): Promise<RefreshTokenRecord> {
    const row = await this.db.refreshToken.create({
      data: {
        userId: data.userId,
        familyId: data.familyId,
        tokenHash: data.tokenHash,
        persistent: data.persistent,
        expiresAt: data.expiresAt,
      },
    });
    return toRecord(row);
  }

  async findByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const row = await this.db.refreshToken.findUnique({ where: { tokenHash } });
    return row ? toRecord(row) : null;
  }

  async rotate(currentId: string, next: NewRefreshToken, now: Date): Promise<RefreshTokenRecord | null> {
    return this.db.$transaction(async (tx) => {
      // Conditional update: only one concurrent refresh can flip revokedAt from NULL, so only one wins.
      const claimed = await tx.refreshToken.updateMany({
        where: { id: currentId, revokedAt: null },
        data: { revokedAt: now },
      });
      if (claimed.count === 0) return null;

      const created = await tx.refreshToken.create({
        data: {
          userId: next.userId,
          familyId: next.familyId,
          tokenHash: next.tokenHash,
          persistent: next.persistent,
          expiresAt: next.expiresAt,
        },
      });
      await tx.refreshToken.update({ where: { id: currentId }, data: { replacedById: created.id } });
      return toRecord(created);
    });
  }

  async revokeFamily(familyId: string, now: Date): Promise<number> {
    const result = await this.db.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
    return result.count;
  }
}
