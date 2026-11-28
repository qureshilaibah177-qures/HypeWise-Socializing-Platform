import { UniqueViolationError } from '../../src/repositories/types.js';
import type {
  FollowRepository,
  ImageKind,
  NewImage,
  Paged,
  ProfilePatch,
  ProfileRecord,
  ProfileRepository,
  StoredImage,
} from '../../src/repositories/socialTypes.js';
import type { InMemoryUserRepository } from './inMemoryRepositories.js';

interface Extras {
  bio: string | null;
  location: string | null;
  website: string | null;
  avatarUpdatedAt: Date | null;
  coverUpdatedAt: Date | null;
}

/** Test double: profile data layered over the same in-memory users that authentication creates. */
export class InMemoryProfileRepository implements ProfileRepository {
  private readonly extras = new Map<string, Extras>();
  private readonly images = new Map<string, StoredImage>();
  private clock = 1_700_000_000_000;

  constructor(readonly users: InMemoryUserRepository) {}

  private extrasOf(id: string): Extras {
    let value = this.extras.get(id);
    if (!value) {
      value = { bio: null, location: null, website: null, avatarUpdatedAt: null, coverUpdatedAt: null };
      this.extras.set(id, value);
    }
    return value;
  }

  private record(id: string): ProfileRecord | null {
    const user = this.users.users.get(id);
    if (!user || !user.isActive) return null;
    return {
      id: user.id,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      createdAt: user.createdAt,
      ...this.extrasOf(id),
    };
  }

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }

  async findById(id: string) {
    return this.record(id);
  }

  async findByUsername(username: string) {
    const user = [...this.users.users.values()].find((candidate) => candidate.username === username);
    return user ? this.record(user.id) : null;
  }

  async update(id: string, patch: ProfilePatch) {
    const user = this.users.users.get(id);
    if (!user) throw new Error('missing user');
    if (patch.username && [...this.users.users.values()].some((other) => other.id !== id && other.username === patch.username)) {
      throw new UniqueViolationError();
    }
    if (patch.firstName !== undefined) user.firstName = patch.firstName;
    if (patch.lastName !== undefined) user.lastName = patch.lastName;
    if (patch.username !== undefined) user.username = patch.username;
    const extras = this.extrasOf(id);
    if (patch.bio !== undefined) extras.bio = patch.bio;
    if (patch.location !== undefined) extras.location = patch.location;
    if (patch.website !== undefined) extras.website = patch.website;
    return this.record(id)!;
  }

  async setImage(userId: string, kind: ImageKind, image: NewImage) {
    const updatedAt = this.tick();
    this.images.set(`${userId}:${kind}`, { ...image, updatedAt });
    this.extrasOf(userId)[kind === 'avatar' ? 'avatarUpdatedAt' : 'coverUpdatedAt'] = updatedAt;
    return this.record(userId)!;
  }

  async removeImage(userId: string, kind: ImageKind) {
    this.images.delete(`${userId}:${kind}`);
    this.extrasOf(userId)[kind === 'avatar' ? 'avatarUpdatedAt' : 'coverUpdatedAt'] = null;
    return this.record(userId)!;
  }

  async getImage(userId: string, kind: ImageKind) {
    return this.record(userId) ? (this.images.get(`${userId}:${kind}`) ?? null) : null;
  }

  async search(terms: readonly string[], offset: number, limit: number): Promise<Paged<ProfileRecord>> {
    const matches = [...this.users.users.keys()]
      .map((id) => this.record(id))
      .filter((record): record is ProfileRecord => record !== null)
      .filter((record) =>
        terms.every((term) => [record.firstName, record.lastName, record.username].some((field) => field.toLowerCase().includes(term))),
      )
      .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName) || a.id.localeCompare(b.id));
    return { items: matches.slice(offset, offset + limit), total: matches.length };
  }
}

export class InMemoryFollowRepository implements FollowRepository {
  private readonly rows: { followerId: string; followingId: string; seq: number }[] = [];
  private seq = 0;

  constructor(private readonly profiles: InMemoryProfileRepository) {}

  async follow(followerId: string, followingId: string) {
    if (this.rows.some((row) => row.followerId === followerId && row.followingId === followingId)) return false;
    this.rows.push({ followerId, followingId, seq: (this.seq += 1) });
    return true;
  }

  async unfollow(followerId: string, followingId: string) {
    const index = this.rows.findIndex((row) => row.followerId === followerId && row.followingId === followingId);
    if (index === -1) return false;
    this.rows.splice(index, 1);
    return true;
  }

  async isFollowing(followerId: string, followingId: string) {
    return this.rows.some((row) => row.followerId === followerId && row.followingId === followingId);
  }

  private async activeProfiles(ids: string[]): Promise<ProfileRecord[]> {
    const found = await Promise.all(ids.map((id) => this.profiles.findById(id)));
    return found.filter((record): record is ProfileRecord => record !== null);
  }

  async counts(userId: string) {
    const followers = (await this.activeProfiles(this.rows.filter((row) => row.followingId === userId).map((row) => row.followerId))).length;
    const following = (await this.activeProfiles(this.rows.filter((row) => row.followerId === userId).map((row) => row.followingId))).length;
    return { followers, following };
  }

  async followers(userId: string, offset: number, limit: number) {
    const ids = this.rows.filter((row) => row.followingId === userId).sort((a, b) => b.seq - a.seq).map((row) => row.followerId);
    const all = await this.activeProfiles(ids);
    return { items: all.slice(offset, offset + limit), total: all.length };
  }

  async following(userId: string, offset: number, limit: number) {
    const ids = this.rows.filter((row) => row.followerId === userId).sort((a, b) => b.seq - a.seq).map((row) => row.followingId);
    const all = await this.activeProfiles(ids);
    return { items: all.slice(offset, offset + limit), total: all.length };
  }

  async followedAmong(viewerId: string, userIds: readonly string[]) {
    return new Set(this.rows.filter((row) => row.followerId === viewerId && userIds.includes(row.followingId)).map((row) => row.followingId));
  }
}
