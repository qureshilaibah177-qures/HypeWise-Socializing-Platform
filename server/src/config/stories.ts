/** Phase 8 limits. */
export const STORY_TTL_MS = 24 * 60 * 60 * 1000;
export const STORY_CAPTION_MAX_LENGTH = 200;
/** Stories a user can have active at once. */
export const MAX_ACTIVE_STORIES = 20;
export const STORY_FEED_PAGE_SIZE = 20;
export const STORY_FEED_MAX_PAGE_SIZE = 50;
export const STORY_VIEWERS_PAGE_SIZE = 30;
export const STORY_VIEWERS_MAX_PAGE_SIZE = 100;
/** Expired stories are deleted (with their image) in batches of this size whenever someone posts a story. */
export const STORY_PURGE_BATCH = 100;
