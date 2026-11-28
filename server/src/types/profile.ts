/** API shapes for Phase 3. Built only by services/profileViews.ts, which whitelists every field. */

/** A compact user, as shown in lists, search results and follow suggestions. */
export interface UserCard {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  bio: string | null;
  avatarUrl: string | null;
  /** Does the signed-in viewer follow this user? Always false for the viewer's own card. */
  isFollowing: boolean;
  isSelf: boolean;
}

export interface ProfileView {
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
  /** Does this user follow the viewer? */
  followsViewer: boolean;
  /** Only present on the viewer's own profile. */
  email?: string;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}
