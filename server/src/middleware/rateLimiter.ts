import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { toErrorBody } from '../utils/errors.js';

interface RateLimitOptions {
  windowMs: number;
  max: number;
}

/** Per-IP limiter that answers with the standard error envelope. Stricter instances are added for auth routes in Phase 3. */
export function createRateLimiter({ windowMs, max }: RateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json(toErrorBody('RATE_LIMITED', 'Too many requests. Please try again later.'));
    },
  });
}
