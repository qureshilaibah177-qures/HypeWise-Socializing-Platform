import jwt from 'jsonwebtoken';
import type { AuthService } from '../services/authService.js';
import type { Authenticated } from './handleConnection.js';

/**
 * Handshake authentication. Reuses AuthService.authenticate, so the token rules are exactly the REST ones: signature, audience,
 * issuer, type "access", not expired, and the account still exists and is active. The token's own expiry is read afterwards
 * (it was just verified) so the hub can close the socket when the token runs out.
 */
export function createSocketAuthenticator(auth: Pick<AuthService, 'authenticate'>): (token: string) => Promise<Authenticated> {
  return async (token) => {
    const { userId } = await auth.authenticate(token);
    const exp = (jwt.decode(token) as { exp?: unknown } | null)?.exp;
    if (typeof exp !== 'number') throw new Error('Token has no expiry');
    return { userId, expiresAtMs: exp * 1000 };
  };
}
