import { API_PREFIX } from '../config/apiPrefix.js';
import type { FollowRepository, ImageKind, ProfileRecord } from '../repositories/socialTypes.js';
import type { ProfileView, UserCard } from '../types/profile.js';

/** Path (not full URL) of an image. The timestamp changes on every upload, so browsers never show a stale picture. */
export function imagePath(userId: string, kind: ImageKind, updatedAt: Date | null): string | null {
  return updatedAt ? `${API_PREFIX}/users/${userId}/${kind}?v=${updatedAt.getTime()}` : null;
}

/** The only place a stored profile becomes an API object. Whitelists fields. */
export class ProfileViews {
  constructor(private readonly follows: FollowRepository) {}

  async view(record: ProfileRecord, viewerId: string): Promise<ProfileView> {
    const isSelf = record.id === viewerId;
    const [counts, isFollowing, followsViewer] = await Promise.all([
      this.follows.counts(record.id),
      isSelf ? Promise.resolve(false) : this.follows.isFollowing(viewerId, record.id),
      isSelf ? Promise.resolve(false) : this.follows.isFollowing(record.id, viewerId),
    ]);

    return {
      id: record.id,
      username: record.username,
      firstName: record.firstName,
      lastName: record.lastName,
      bio: record.bio,
      location: record.location,
      website: record.website,
      avatarUrl: imagePath(record.id, 'avatar', record.avatarUpdatedAt),
      coverUrl: imagePath(record.id, 'cover', record.coverUpdatedAt),
      createdAt: record.createdAt.toISOString(),
      followersCount: counts.followers,
      followingCount: counts.following,
      isSelf,
      isFollowing,
      followsViewer,
      ...(isSelf ? { email: record.email } : {}),
    };
  }

  async cards(records: readonly ProfileRecord[], viewerId: string): Promise<UserCard[]> {
    const followed = await this.follows.followedAmong(
      viewerId,
      records.map((record) => record.id),
    );
    return records.map((record) => ({
      id: record.id,
      username: record.username,
      firstName: record.firstName,
      lastName: record.lastName,
      bio: record.bio,
      avatarUrl: imagePath(record.id, 'avatar', record.avatarUpdatedAt),
      isFollowing: followed.has(record.id),
      isSelf: record.id === viewerId,
    }));
  }
}
