import { z } from 'zod';

/* Client-side checks for the profile form. The server re-validates everything; keep these in sync with
 * server/src/validators/profileValidators.ts. */

export const USERNAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.') && !url.username && !url.password;
  } catch {
    return false;
  }
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_EXCEPT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f]/;

const personName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(50, `${label} must be 50 characters or fewer`)
    .refine((value) => !CONTROL_CHARS.test(value), `${label} contains invalid characters`);

export const editProfileSchema = z.object({
  firstName: personName('First name'),
  lastName: personName('Last name'),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Use at least 3 characters')
    .max(30, 'Use 30 characters or fewer')
    .regex(USERNAME_PATTERN, 'Use lowercase letters, numbers and single hyphens'),
  bio: z
    .string()
    .trim()
    .max(500, 'Bio must be 500 characters or fewer')
    .refine((value) => !CONTROL_CHARS_EXCEPT_NEWLINE.test(value), 'Bio contains invalid characters'),
  location: z
    .string()
    .trim()
    .max(100, 'Location must be 100 characters or fewer')
    .refine((value) => !CONTROL_CHARS.test(value), 'Location contains invalid characters'),
  website: z
    .string()
    .trim()
    .max(200, 'Website must be 200 characters or fewer')
    .refine((value) => value === '' || isHttpUrl(value), 'Enter a full web address starting with https://'),
});

export type EditProfileValues = z.infer<typeof editProfileSchema>;
