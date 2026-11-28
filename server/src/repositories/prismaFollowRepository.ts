import type { PrismaClient } from '../generated/prisma/client.js';
import { isUniqueViolation } from './prismaUserRepository.js';
import { PROFILE_SELECT, toProfileRecord } from './prismaProfileRepository.js';
import type { FollowRepository, Paged, ProfileRecord } from './socialTypes.js';

export class PrismaFollowRepository implements FollowRepository {
  constructor(private readonly db: PrismaClient) {}

  async follow(followerId: string, followingId: string): Promise<boolean> {
    try {
      await this.db.follow.create({ data: { followerId, followingId } });
      return true;
    } catch (error) {
      // The composite primary key rejects a duplicate: that is "already following", not a failure.
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  async unfollow(followerId: string, followingId: string): Promise<boolean> {
    const result = await this.db.follow.deleteMany({ where: { followerId, followingId } });
    return result.count > 0;
  }

  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    const row = await this.db.follow.findUnique({
      where: { followerId_followingId: { followerId, followingId } },
      select: { followerId: true },
    });
    return row !== null;
  }

  async counts(userId: string): Promise<{ followers: number; following: number }> {
    // Only active accounts are counted, matching what the lists show.
    const [followers, following] = await this.db.$transaction([
      this.db.follow.count({ where: { followingId: userId, follower: { isActive: true } } }),
      this.db.follow.count({ where: { followerId: userId, following: { isActive: true } } }),
    ]);
    return { followers, following };
  }

  async followers(userId: string, offset: number, limit: number): Promise<Paged<ProfileRecord>> {
    const where = { followingId: userId, follower: { isActive: true } };
    const [rows, total] = await this.db.$transaction([
      this.db.follow.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { followerId: 'asc' }],
        skip: offset,
        take: limit,
        select: { follower: { select: PROFILE_SELECT } },
      }),
      this.db.follow.count({ where }),
    ]);
    return { items: rows.map((row) => toProfileRecord(row.follower)), total };
  }

  async following(userId: string, offset: number, limit: number): Promise<Paged<ProfileRecord>> {
    const where = { followerId: userId, following: { isActive: true } };
    const [rows, total] = await this.db.$transaction([
      this.db.follow.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { followingId: 'asc' }],
        skip: offset,
        take: limit,
        select: { following: { select: PROFILE_SELECT } },
      }),
      this.db.follow.count({ where }),
    ]);
    return { items: rows.map((row) => toProfileRecord(row.following)), total };
  }

  async followedAmong(viewerId: string, userIds: readonly string[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const rows = await this.db.follow.findMany({
      where: { followerId: viewerId, followingId: { in: [...userIds] } },
      select: { followingId: true },
    });
    return new Set(rows.map((row) => row.followingId));
  }
}
