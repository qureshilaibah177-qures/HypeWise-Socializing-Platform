import { z } from 'zod';
import { parseDuration } from '../utils/duration.js';

/**
 * Authentication settings. Parsed separately from the base config (config/env.ts) so the API's own
 * health, error-handling and rate-limit behaviour stays testable without secrets, while the server
 * entry point (server.ts) still fails fast at start-up when anything here is missing or unsafe.
 */

export const ACCESS_TOKEN_ISSUER = 'hypewise-api';
export const ACCESS_TOKEN_AUDIENCE = 'hypewise-client';
export const REFRESH_COOKIE_NAME = 'hypewise_rt';
/** The refresh cookie is only sent to the auth endpoints, never to the rest of the API. */
export const AUTH_COOKIE_PATH = '/api/v1/auth';

const MIN_SECRET_LENGTH = 32;
const MIN_PRODUCTION_BCRYPT_ROUNDS = 10;

/** A key present in .env with no value ("COOKIE_DOMAIN=") is treated like a missing key. */
const blankToUndefined = (value: unknown): unknown => (typeof value === 'string' && value.trim() === '' ? undefined : value);

const secret = z
  .string({ required_error: 'is required' })
  .min(MIN_SECRET_LENGTH, `must be at least ${MIN_SECRET_LENGTH} characters`)
  .refine((value) => !/change_me/i.test(value), 'is still the .env.example placeholder; generate a real secret');

/** "15m" / "7d" style duration, converted to seconds. */
function duration(fallback: string) {
  return z
    .preprocess(blankToUndefined, z.string().default(fallback))
    .transform((value, ctx) => {
      const seconds = parseDuration(value);
      if (seconds === null) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'must look like 30s, 15m, 12h or 7d' });
        return z.NEVER;
      }
      return seconds;
    });
}

function integer(fallback: number, min: number, max: number) {
  return z.preprocess(blankToUndefined, z.coerce.number().int().min(min).max(max).default(fallback));
}

const authEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

    JWT_ACCESS_SECRET: secret,
    JWT_REFRESH_SECRET: secret,
    JWT_ACCESS_EXPIRES_IN: duration('15m'),
    JWT_REFRESH_EXPIRES_IN: duration('7d'),
    /** Lifetime of a refresh token when the user did not choose "keep me signed in". */
    JWT_SESSION_EXPIRES_IN: duration('1d'),
    /** Two requests that present the same just-rotated token within this window are a race, not theft. */
    REFRESH_REUSE_GRACE_SECONDS: integer(10, 0, 120),

    COOKIE_SECURE: z.preprocess(blankToUndefined, z.enum(['true', 'false']).optional()),
    COOKIE_SAMESITE: z.preprocess(blankToUndefined, z.enum(['lax', 'strict', 'none']).default('lax')),
    COOKIE_DOMAIN: z.preprocess(blankToUndefined, z.string().trim().optional()),

    BCRYPT_SALT_ROUNDS: integer(12, 4, 15),

    RATE_LIMIT_WINDOW_MS: integer(15 * 60 * 1000, 1000, 24 * 60 * 60 * 1000),
    /** Register + login requests per IP per window. */
    AUTH_RATE_LIMIT_MAX: integer(20, 1, 10_000),
    /** Failed sign-ins per account (email) per window before that account is temporarily locked. */
    LOGIN_MAX_FAILURES: integer(10, 1, 1000),
    LOGIN_FAILURE_WINDOW_MS: integer(15 * 60 * 1000, 1000, 24 * 60 * 60 * 1000),
  })
  .superRefine((env, ctx) => {
    const secure = env.COOKIE_SECURE === undefined ? env.NODE_ENV === 'production' : env.COOKIE_SECURE === 'true';

    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['JWT_REFRESH_SECRET'], message: 'must differ from JWT_ACCESS_SECRET' });
    }
    if (env.NODE_ENV === 'production' && !secure) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['COOKIE_SECURE'], message: 'must be true in production (HTTPS only)' });
    }
    if (env.COOKIE_SAMESITE === 'none' && !secure) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['COOKIE_SAMESITE'], message: '"none" requires COOKIE_SECURE=true' });
    }
    if (env.NODE_ENV === 'production' && env.BCRYPT_SALT_ROUNDS < MIN_PRODUCTION_BCRYPT_ROUNDS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['BCRYPT_SALT_ROUNDS'],
        message: `must be at least ${MIN_PRODUCTION_BCRYPT_ROUNDS} in production`,
      });
    }
    if (env.JWT_SESSION_EXPIRES_IN > env.JWT_REFRESH_EXPIRES_IN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SESSION_EXPIRES_IN'],
        message: 'must not be longer than JWT_REFRESH_EXPIRES_IN',
      });
    }
  });

export interface AuthConfig {
  accessSecret: string;
  refreshSecret: string;
  accessTtlSeconds: number;
  /** Refresh-token lifetime when the user chose "keep me signed in". */
  refreshTtlSeconds: number;
  /** Refresh-token lifetime for a browser-session sign-in. */
  sessionTtlSeconds: number;
  refreshReuseGraceSeconds: number;
  bcryptRounds: number;
  cookie: {
    name: string;
    path: string;
    secure: boolean;
    sameSite: 'lax' | 'strict' | 'none';
    domain?: string;
  };
  limits: {
    windowMs: number;
    maxCredentialRequestsPerIp: number;
    maxLoginFailuresPerAccount: number;
    loginFailureWindowMs: number;
  };
}

/** Parses and validates authentication settings. Throws one readable error that never echoes a secret's value. */
export function loadAuthConfig(source: NodeJS.ProcessEnv = process.env): AuthConfig {
  const parsed = authEnvSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`).join('\n');
    throw new Error(`Invalid authentication configuration:\n${problems}`);
  }

  const env = parsed.data;
  const secure = env.COOKIE_SECURE === undefined ? env.NODE_ENV === 'production' : env.COOKIE_SECURE === 'true';

  return {
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessTtlSeconds: env.JWT_ACCESS_EXPIRES_IN,
    refreshTtlSeconds: env.JWT_REFRESH_EXPIRES_IN,
    sessionTtlSeconds: env.JWT_SESSION_EXPIRES_IN,
    refreshReuseGraceSeconds: env.REFRESH_REUSE_GRACE_SECONDS,
    bcryptRounds: env.BCRYPT_SALT_ROUNDS,
    cookie: {
      name: REFRESH_COOKIE_NAME,
      path: AUTH_COOKIE_PATH,
      secure,
      sameSite: env.COOKIE_SAMESITE,
      ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    },
    limits: {
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      maxCredentialRequestsPerIp: env.AUTH_RATE_LIMIT_MAX,
      maxLoginFailuresPerAccount: env.LOGIN_MAX_FAILURES,
      loginFailureWindowMs: env.LOGIN_FAILURE_WINDOW_MS,
    },
  };
}
