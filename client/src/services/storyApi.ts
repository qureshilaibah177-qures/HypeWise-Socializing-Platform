import type { StoryData, StoryGroupData, StoryPageData, StoryViewerData } from '@/types/stories';
import { api } from './api';

export const STORY_PAGE_SIZE = 20;
export const VIEWER_PAGE_SIZE = 30;
/** Same limit as the server (server/src/config/stories.ts). */
export const STORY_CAPTION_MAX_LENGTH = 200;

function pagePath(base: string, limit: number, cursor: string | undefined): string {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
  return `${base}?${params.toString()}`;
}

export const storyFeedPath = (cursor: string | undefined) => pagePath('/stories', STORY_PAGE_SIZE, cursor);
export const storyViewersPath = (id: string, cursor: string | undefined) => pagePath(`/stories/${encodeURIComponent(id)}/viewers`, VIEWER_PAGE_SIZE, cursor);

export const storyApi = {
  feed: (cursor: string | undefined, signal?: AbortSignal) => api.get<StoryPageData<StoryGroupData>>(storyFeedPath(cursor), signal),
  forUser: (username: string, signal?: AbortSignal) => api.get<StoryGroupData>(`/stories/user/${encodeURIComponent(username)}`, signal),
  /** `imageId` comes from contentApi.uploadImage (the Phase 5 upload route). */
  create: (imageId: string, caption: string | null) => api.post<StoryData>('/stories', caption ? { imageId, caption } : { imageId }),
  remove: (id: string) => api.delete<void>(`/stories/${encodeURIComponent(id)}`),
  markViewed: (id: string) => api.post<void>(`/stories/${encodeURIComponent(id)}/view`),
  viewers: (id: string, cursor: string | undefined, signal?: AbortSignal) => api.get<StoryPageData<StoryViewerData>>(storyViewersPath(id, cursor), signal),
};
