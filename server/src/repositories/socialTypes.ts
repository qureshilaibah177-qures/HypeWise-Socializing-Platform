/** Storage contracts for profiles, images and follows. Prisma implementations live beside this file. */

export type ImageKind = 'avatar' | 'cover';

/** An active user's profile data. Never contains credentials. */
export interface ProfileRecord {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  bio: string | null;
  location: string | null;
  website: string | null;
  avatarUpdatedAt: Date | null;
  coverUpdatedAt: Date | null;
  createdAt: Date;
}

export interface ProfilePatch {
  firstName?: string;
  lastName?: string;
  username?: string;
  bio?: string | null;
  location?: string | null;
  website?: string | null;
}

export interface NewImage {
  contentType: string;
  data: Uint8Array;
}

export interface StoredImage extends NewImage {
  updatedAt: Date;
}

export interface Paged<T> {
  items: T[];
  total: number;
}

export interface ProfileRepository {
  /** Active users only: a deactivated account has no profile. */
  findById(id: string): Promise<ProfileRecord | null>;
  findByUsername(username: string): Promise<ProfileRecord | null>;
  /** @throws UniqueViolationError when the new username is taken. */
  update(id: string, patch: ProfilePatch): Promise<ProfileRecord>;
  /** Stores the image and stamps the matching *UpdatedAt column in one transaction. */
  setImage(userId: string, kind: ImageKind, image: NewImage): Promise<ProfileRecord>;
  removeImage(userId: string, kind: ImageKind): Promise<ProfileRecord>;
  getImage(userId: string, kind: ImageKind): Promise<StoredImage | null>;
  /** Every term must match the first name, last name or username (case-insensitive substring). */
  search(terms: readonly string[], offset: number, limit: number): Promise<Paged<ProfileRecord>>;
}

export interface FollowRepository {
  /** @returns true if a new relationship was created, false if it already existed. */
  follow(followerId: string, followingId: string): Promise<boolean>;
  /** @returns true if a relationship was removed, false if there was none. */
  unfollow(followerId: string, followingId: string): Promise<boolean>;
  isFollowing(followerId: string, followingId: string): Promise<boolean>;
  counts(userId: string): Promise<{ followers: number; following: number }>;
  followers(userId: string, offset: number, limit: number): Promise<Paged<ProfileRecord>>;
  following(userId: string, offset: number, limit: number): Promise<Paged<ProfileRecord>>;
  /** Which of `userIds` the viewer follows. */
  followedAmong(viewerId: string, userIds: readonly string[]): Promise<Set<string>>;
}
