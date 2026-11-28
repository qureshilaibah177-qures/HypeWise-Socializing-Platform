import { z } from 'zod';

/*
 * Client-side validation schemas. The server remains the source of truth and will
 * re-validate every request. Keep the rules in sync with the server validators.
 */

const email = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .email('Enter a valid email address');

/** bcrypt only reads the first 72 BYTES, so the limit is enforced in bytes (non-ASCII characters take 2-4). */
const MAX_PASSWORD_BYTES = 72;
const utf8Length = (value: string): number => new TextEncoder().encode(value).length;

const newPassword = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(72, 'Use 72 characters or fewer')
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/[0-9]/, 'Include a number')
  .refine((value) => utf8Length(value) <= MAX_PASSWORD_BYTES, 'Use 72 characters or fewer');

const personName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(50, `${label} must be 50 characters or fewer`);

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
  remember: z.boolean(),
});

export const registerSchema = z
  .object({
    firstName: personName('First name'),
    lastName: personName('Last name'),
    email,
    password: newPassword,
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const forgotPasswordSchema = z.object({ email });

export type LoginValues = z.infer<typeof loginSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
