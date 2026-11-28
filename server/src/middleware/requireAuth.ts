import type { RequestHandler } from 'express';
import type { AuthService } from '../services/authService.js';
import { AppError } from '../utils/errors.js';

/** Requires "Authorization: Bearer <access token>" and attaches req.auth. */
export function createRequireAuth(auth: Pick<AuthService, 'authenticate'>): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization;
    const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
    if (!match?.[1]) {
      next(AppError.unauthenticated());
      return;
    }
    auth.authenticate(match[1]).then(
      (context) => {
        req.auth = context;
        next();
      },
      next,
    );
  };
}
