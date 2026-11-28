import type { ImageKind, Paged, ProfileData, UpdateProfilePayload, UserCardData } from '@/types/profile';
import { api } from './api';

const PAGE_SIZE = 20;

function pageQuery(page: number, extra: Record<string, string> = {}): string {
  return new URLSearchParams({ ...extra, page: String(page), pageSize: String(PAGE_SIZE) }).toString();
}

const user = (username: string) => `/users/${encodeURIComponent(username)}`;

export const profileApi = {
  me: (signal?: AbortSignal) => api.get<ProfileData>('/users/me', signal),
  get: (username: string, signal?: AbortSignal) => api.get<ProfileData>(user(username), signal),
  update: (patch: UpdateProfilePayload) => api.patch<ProfileData>('/users/me', patch),
  /** `image` is already resized and re-encoded in the browser (see utils/image.ts). */
  uploadImage: (kind: ImageKind, image: Blob) => api.put<ProfileData>(`/users/me/${kind}`, image),
  removeImage: (kind: ImageKind) => api.delete<ProfileData>(`/users/me/${kind}`),
  follow: (username: string) => api.post<ProfileData>(`${user(username)}/follow`),
  unfollow: (username: string) => api.delete<ProfileData>(`${user(username)}/follow`),
  followers: (username: string, page: number, signal?: AbortSignal) =>
    api.get<Paged<UserCardData>>(`${user(username)}/followers?${pageQuery(page)}`, signal),
  following: (username: string, page: number, signal?: AbortSignal) =>
    api.get<Paged<UserCardData>>(`${user(username)}/following?${pageQuery(page)}`, signal),
  search: (query: string, page: number, signal?: AbortSignal) =>
    api.get<Paged<UserCardData>>(`/users/search?${pageQuery(page, { q: query })}`, signal),
};
