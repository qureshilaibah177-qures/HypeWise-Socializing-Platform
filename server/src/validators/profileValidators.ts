import { z } from 'zod';
import { RESERVED_USERNAMES } from '../utils/reservedUsernames.js';

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// A bio may span several lines; everything else is single-line.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_EXCEPT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f]/;

export const USERNAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const username = z
  .string({ invalid_type_error: 'Username is required' })
  .trim()
  .toLowerCase()
  .min(3, 'Use at least 3 characters')
  .max(30, 'Use 30 characters or fewer')
  .regex(USERNAME_PATTERN, 'Use lowercase letters, numbers and single hyphens')
  .refine((value) => !RESERVED_USERNAMES.has(value), 'This username is not available');

const personName = (label: string) =>
  z
    .string({ invalid_type_error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(50, `${label} must be 50 characters or fewer`)
    .refine((value) => !CONTROL_CHARS.test(value), `${label} contains invalid characters`);

/** Optional text that may be cleared: "" and null both store NULL. */
const clearableText = (label: string, max: number, multiline = false) =>
  z
    .union([
      z.null(),
      z
        .string()
        .trim()
        .max(max, `${label} must be ${max} characters or fewer`)
        .refine((value) => !(multiline ? CONTROL_CHARS_EXCEPT_NEWLINE : CONTROL_CHARS).test(value), `${label} contains invalid characters`)
        .transform((value) => (value === '' ? null : value)),
    ])
    .optional();

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.') && !url.username && !url.password;
  } catch {
    return false;
  }
}

const website = z
  .union([
    z.null(),
    z
      .string()
      .trim()
      .max(200, 'Website must be 200 characters or fewer')
      .refine((value) => value === '' || isHttpUrl(value), 'Enter a full web address starting with https://')
      .transform((value) => (value === '' ? null : value)),
  ])
  .optional();

export const updateProfileSchema = z
  .object({
    firstName: personName('First name').optional(),
    lastName: personName('Last name').optional(),
    username: username.optional(),
    bio: clearableText('Bio', 500, true),
    location: clearableText('Location', 100),
    website,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

export const usernameParamSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(30).regex(USERNAME_PATTERN, 'Invalid username'),
});

export const userIdParamSchema = z.object({ userId: z.string().uuid('Invalid user id') });

const pagination = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
};

export const paginationQuerySchema = z.object(pagination);

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2, 'Enter at least 2 characters').max(50, 'Use 50 characters or fewer'),
  ...pagination,
});

export type UpdateProfileBody = z.infer<typeof updateProfileSchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type SearchQuery = z.infer<typeof searchQuerySchema>;
