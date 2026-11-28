import type { UserRecord } from '../repositories/types.js';
import type { PublicUser } from '../types/auth.js';

/** The only place a stored user becomes an API object. Whitelists fields, so a hash cannot leak by accident. */
export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    createdAt: user.createdAt.toISOString(),
  };
}
