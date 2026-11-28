/**
 * Persistence contracts for authentication. The auth service depends only on these interfaces, so its
 * rules (rotation, reuse detection, throttling) are testable without a database, and the Prisma
 * implementations stay thin.
 */

export interface UserRecord {
  id: string;
  email: string;
  username: string;
  /** Internal only: never copied into API responses (see services/publicUser.ts). */
  passwordHash: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewUser {
  email: string;
  username: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
}

/** Raised by a repository when a unique index (email or username) rejects an insert. */
export class UniqueViolationError extends Error {
  constructor() {
    super('A unique constraint was violated.');
    this.name = 'UniqueViolationError';
  }
}

export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  findByUsername(username: string): Promise<UserRecord | null>;
  /** @throws UniqueViolationError when the email or username already exists. */
  create(data: NewUser): Promise<UserRecord>;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  persistent: boolean;
  expiresAt: Date;
  createdAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
}

export interface NewRefreshToken {
  userId: string;
  familyId: string;
  tokenHash: string;
  persistent: boolean;
  expiresAt: Date;
}

export interface RefreshTokenRepository {
  create(data: NewRefreshToken): Promise<RefreshTokenRecord>;
  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  /**
   * Atomically retires `currentId` (only if it is still active) and stores its replacement.
   * Returns null when `currentId` was already revoked, so exactly one of several concurrent refreshes wins.
   */
  rotate(currentId: string, next: NewRefreshToken, now: Date): Promise<RefreshTokenRecord | null>;
  /** Revokes every still-active token of the family. Returns how many were revoked. */
  revokeFamily(familyId: string, now: Date): Promise<number>;
}
