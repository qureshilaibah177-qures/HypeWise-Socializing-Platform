import type { RequestHandler } from 'express';
import { AppError } from '../utils/errors.js';

/**
 * CSRF defence for endpoints that act on the refresh cookie: browsers always send Origin on these
 * cross-site-capable requests, so a missing or unlisted Origin is refused.
 */
export function requireTrustedOrigin(allowedOrigins: readonly string[]): RequestHandler {
  return (req, _res, next) => {
    const origin = req.headers.origin;
    if (!origin || !allowedOrigins.includes(origin)) {
      next(AppError.forbidden('This request origin is not allowed.'));
      return;
    }
    next();
  };
}
