import type { PrismaClient } from '../generated/prisma/client.js';
import { isUniqueViolation } from './prismaUserRepository.js';
import type { ImageKind, NewImage, Paged, ProfilePatch, ProfileRecord, ProfileRepository, StoredImage } from './socialTypes.js';
import { UniqueViolationError } from './types.js';

/** Columns read for a profile. Deliberately excludes passwordHash and the image bytes. */
export const PROFILE_SELECT = {
  id: true,
  username: true,
  firstName: true,
  lastName: true,
  email: true,
  bio: true,
  location: true,
  website: true,
  avatarUpdatedAt: true,
  coverUpdatedAt: true,
  createdAt: true,
} as const;

export function toProfileRecord(row: ProfileRecord): ProfileRecord {
  return {
    id: row.id,
    username: row.username,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    bio: row.bio,
    location: row.location,
    website: row.website,
    avatarUpdatedAt: row.avatarUpdatedAt,
    coverUpdatedAt: row.coverUpdatedAt,
    createdAt: row.createdAt,
  };
}

export class PrismaProfileRepository implements ProfileRepository {
  constructor(private readonly db: PrismaClient) {}

  async findById(id: string): Promise<ProfileRecord | null> {
    const row = await this.db.user.findFirst({ where: { id, isActive: true }, select: PROFILE_SELECT });
    return row ? toProfileRecord(row) : null;
  }

  async findByUsername(username: string): Promise<ProfileRecord | null> {
    const row = await this.db.user.findFirst({ where: { username, isActive: true }, select: PROFILE_SELECT });
    return row ? toProfileRecord(row) : null;
  }

  async update(id: string, patch: ProfilePatch): Promise<ProfileRecord> {
    try {
      const row = await this.db.user.update({ where: { id }, data: patch, select: PROFILE_SELECT });
      return toProfileRecord(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new UniqueViolationError();
      throw error;
    }
  }

  async setImage(userId: string, kind: ImageKind, image: NewImage): Promise<ProfileRecord> {
    const now = new Date();
    const data = Uint8Array.from(image.data);
    const stamp = kind === 'avatar' ? { avatarUpdatedAt: now } : { coverUpdatedAt: now };
    const [, row] = await this.db.$transaction([
      this.db.userImage.upsert({
        where: { userId_kind: { userId, kind } },
        create: { userId, kind, contentType: image.contentType, data, sizeBytes: data.byteLength },
        update: { contentType: image.contentType, data, sizeBytes: data.byteLength },
      }),
      this.db.user.update({ where: { id: userId }, data: stamp, select: PROFILE_SELECT }),
    ]);
    return toProfileRecord(row);
  }

  async removeImage(userId: string, kind: ImageKind): Promise<ProfileRecord> {
    const clear = kind === 'avatar' ? { avatarUpdatedAt: null } : { coverUpdatedAt: null };
    const [, row] = await this.db.$transaction([
      this.db.userImage.deleteMany({ where: { userId, kind } }),
      this.db.user.update({ where: { id: userId }, data: clear, select: PROFILE_SELECT }),
    ]);
    return toProfileRecord(row);
  }

  async getImage(userId: string, kind: ImageKind): Promise<StoredImage | null> {
    const row = await this.db.userImage.findUnique({
      where: { userId_kind: { userId, kind } },
      select: { contentType: true, data: true, updatedAt: true, user: { select: { isActive: true } } },
    });
    if (!row || !row.user.isActive) return null;
    return { contentType: row.contentType, data: row.data, updatedAt: row.updatedAt };
  }

  async search(terms: readonly string[], offset: number, limit: number): Promise<Paged<ProfileRecord>> {
    const where = {
      isActive: true,
      AND: terms.map((term) => ({
        OR: [{ firstName: { contains: term } }, { lastName: { contains: term } }, { username: { contains: term } }],
      })),
    };
    const [rows, total] = await this.db.$transaction([
      this.db.user.findMany({
        where,
        // A total order is required for stable paging.
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
        select: PROFILE_SELECT,
      }),
      this.db.user.count({ where }),
    ]);
    return { items: rows.map(toProfileRecord), total };
  }
}
