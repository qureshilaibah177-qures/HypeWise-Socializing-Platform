import type { RequestHandler } from 'express';

/** Responses carrying tokens or personal data must never be cached. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
  next();
};
