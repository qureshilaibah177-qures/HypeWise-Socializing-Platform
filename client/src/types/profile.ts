/** Mirrors the server's profile shapes (server/src/types/profile.ts). */

export interface UserCardData {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  bio: string | null;
  /** A server path such as /api/v1/users/<id>/avatar?v=123; turn it into a URL with resolveImageUrl. */
  avatarUrl: string | null;
  isFollowing: boolean;
  isSelf: boolean;
}

export interface ProfileData {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  bio: string | null;
  location: string | null;
  website: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  createdAt: string;
  followersCount: number;
  followingCount: number;
  isSelf: boolean;
  isFollowing: boolean;
  followsViewer: boolean;
  /** Only on the viewer's own profile. */
  email?: string;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

/** Fields accepted by PATCH /users/me. null clears an optional field. */
export interface UpdateProfilePayload {
  firstName?: string;
  lastName?: string;
  username?: string;
  bio?: string | null;
  location?: string | null;
  website?: string | null;
}

export type ImageKind = 'avatar' | 'cover';
