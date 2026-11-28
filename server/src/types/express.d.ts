import type { AuthContext } from './auth.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by the requireAuth middleware after a valid access token was verified. */
      auth?: AuthContext;
    }
  }
}

export {};
