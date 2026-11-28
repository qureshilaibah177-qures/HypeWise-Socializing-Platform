import { z } from 'zod';
import {
  STORY_CAPTION_MAX_LENGTH,
  STORY_FEED_MAX_PAGE_SIZE,
  STORY_FEED_PAGE_SIZE,
  STORY_VIEWERS_MAX_PAGE_SIZE,
  STORY_VIEWERS_PAGE_SIZE,
} from '../config/stories.js';
import { USERNAME_PATTERN } from './profileValidators.js';

const pageSize = (max: number, fallback: number) =>
  z.coerce.number().int('Limit must be a whole number').min(1, 'Limit must be at least 1').max(max, `Limit must be ${max} or fewer`).default(fallback);

export const storyFeedQuerySchema = z.object({
  cursor: z.string().max(100, 'Invalid cursor').optional(),
  limit: pageSize(STORY_FEED_MAX_PAGE_SIZE, STORY_FEED_PAGE_SIZE),
});
export const storyViewersQuerySchema = z.object({
  cursor: z.string().max(100, 'Invalid cursor').optional(),
  limit: pageSize(STORY_VIEWERS_MAX_PAGE_SIZE, STORY_VIEWERS_PAGE_SIZE),
});
export const storyIdParamSchema = z.object({ id: z.string().uuid('Invalid id') });
export const storyUsernameParamSchema = z.object({ username: z.string().trim().toLowerCase().min(3).max(30).regex(USERNAME_PATTERN, 'Invalid username') });

export const createStoryBodySchema = z.object({
  imageId: z.string({ required_error: 'Choose an image first.' }).uuid('Invalid image'),
  caption: z
    .string()
    .trim()
    .max(STORY_CAPTION_MAX_LENGTH, `Captions can be up to ${STORY_CAPTION_MAX_LENGTH} characters`)
    // eslint-disable-next-line no-control-regex
    .refine((value) => !/\u0000/.test(value), 'Captions cannot contain null characters')
    .optional(),
});

export type StoryFeedQuery = z.infer<typeof storyFeedQuerySchema>;
export type StoryViewersQuery = z.infer<typeof storyViewersQuerySchema>;
export type CreateStoryBody = z.infer<typeof createStoryBodySchema>;
