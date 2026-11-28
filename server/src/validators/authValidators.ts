import { z } from 'zod';
import { MAX_PASSWORD_BYTES, utf8ByteLength } from '../services/passwordService.js';

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const name = (label: string) =>
  z
    .string({ required_error: `${label} is required.`, invalid_type_error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(50, `${label} must be 50 characters or fewer.`)
    .refine((value) => !CONTROL_CHARS.test(value), `${label} contains invalid characters.`);

const email = z
  .string({ required_error: 'Email is required.', invalid_type_error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required.')
  .max(254, 'Email must be 254 characters or fewer.')
  .email('Enter a valid email address.');

const passwordBytes = (value: string): boolean => utf8ByteLength(value) <= MAX_PASSWORD_BYTES;

export const registerSchema = z
  .object({
    firstName: name('First name'),
    lastName: name('Last name'),
    email,
    password: z
      .string({ required_error: 'Password is required.', invalid_type_error: 'Password is required.' })
      .min(8, 'Use at least 8 characters')
      .max(72, 'Use 72 characters or fewer')
      .regex(/[a-z]/, 'Include a lowercase letter')
      .regex(/[A-Z]/, 'Include an uppercase letter')
      .regex(/[0-9]/, 'Include a number')
      .refine(passwordBytes, 'Use 72 characters or fewer'),
  })
  .strict();

export const loginSchema = z
  .object({
    email,
    password: z
      .string({ required_error: 'Password is required.', invalid_type_error: 'Password is required.' })
      .min(1, 'Password is required.')
      .max(256, 'Password is too long.'),
    remember: z.boolean().default(false),
  })
  .strict();

export type RegisterBody = z.infer<typeof registerSchema>;
export type LoginBody = z.infer<typeof loginSchema>;
