import { z } from 'zod';
import { MAX_POST_IMAGES } from '../config/postImages.js';
import { usernameParamSchema } from './profileValidators.js';

export const POST_MAX_LENGTH = 2000;
export const COMMENT_MAX_LENGTH = 1000;
export const FEED_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 50;

// Control characters other than tab and newline (also rejects NUL and carriage returns are normalised below).
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// Zero-width and other invisible characters: a post made only of these would look empty.
const INVISIBLE = /[\s\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\u00ad]/g;

/** Trimmed text, 1..max characters, no control characters, and not just whitespace/invisible characters. */
function text(label: string, max: number) {
  return z
    .string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
    .transform((value) => value.replace(/\r\n?/g, '\n').trim())
    .pipe(
      z
        .string()
        .min(1, `${label} cannot be empty`)
        .max(max, `${label} must be ${max} characters or fewer`)
        .refine((value) => !FORBIDDEN_CONTROL.test(value), `${label} contains invalid characters`)
        // refine() goes after min/max/regex: it returns ZodEffects, which has no string rules of its own.
        .refine((value) => value.replace(INVISIBLE, '').length > 0, `${label} cannot be empty`),
    );
}

/**
 * Post text may be empty when the post has images (a photo-only post). Invisible-only text counts as empty and is
 * stored as ''. Whether a post is empty overall depends on its images, so that rule is applied by the schemas and the service.
 */
const postText = z
  .string({ required_error: 'Post is required', invalid_type_error: 'Post must be text' })
  .transform((value) => {
    const trimmed = value.replace(/\r\n?/g, '\n').trim();
    return trimmed.replace(INVISIBLE, '').length === 0 ? '' : trimmed;
  })
  .pipe(
    z
      .string()
      .max(POST_MAX_LENGTH, `Post must be ${POST_MAX_LENGTH} characters or fewer`)
      .refine((value) => !FORBIDDEN_CONTROL.test(value), 'Post contains invalid characters'),
  );

/** Ids of images uploaded earlier (POST /post-images), in display order. */
const imageIds = z
  .array(z.string().uuid('Invalid image id'))
  .max(MAX_POST_IMAGES, `A post can have at most ${MAX_POST_IMAGES} images`)
  .refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, 'The same image was listed twice');

/** Create: text and/or images; never neither. */
export const postBodySchema = z
  .object({ content: postText, imageIds: imageIds.optional() })
  .strict()
  .superRefine((value, ctx) => {
    if (value.content === '' && (value.imageIds?.length ?? 0) === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['content'], message: 'Post cannot be empty' });
    }
  });

/**
 * Edit: `imageIds` omitted leaves the images alone; given, it is the full list after the edit. Because an omitted list
 * means "keep the current images", PostService (which knows them) decides whether the result would be empty.
 */
export const updatePostBodySchema = z.object({ content: postText, imageIds: imageIds.optional() }).strict();

export const commentBodySchema = z.object({ content: text('Comment', COMMENT_MAX_LENGTH) }).strict();

const uuid = z.string().uuid('Invalid id');
export const postIdParamSchema = z.object({ id: uuid });
export const commentIdParamSchema = z.object({ id: uuid });
export { usernameParamSchema };

export const cursorQuerySchema = z.object({
  cursor: z.string().max(100, 'Invalid cursor').optional(),
  limit: z.coerce.number().int('Limit must be a whole number').min(1, 'Limit must be at least 1').max(MAX_PAGE_SIZE, `Limit must be ${MAX_PAGE_SIZE} or fewer`).default(FEED_PAGE_SIZE),
});

export type PostBody = z.infer<typeof postBodySchema>;
export type UpdatePostBody = z.infer<typeof updatePostBodySchema>;

export const imageIdParamSchema = z.object({ id: uuid });
export type CommentBody = z.infer<typeof commentBodySchema>;
export type CursorQuery = z.infer<typeof cursorQuerySchema>;
export type UsernameParam = z.infer<typeof usernameParamSchema>;
