import { randomUUID } from 'node:crypto';
import {
  UniqueViolationError,
  type NewRefreshToken,
  type NewUser,
  type RefreshTokenRecord,
  type RefreshTokenRepository,
  type UserRecord,
  type UserRepository,
} from '../../src/repositories/types.js';
import type { PasswordHasher } from '../../src/services/passwordService.js';

/** Test doubles only: they exist so the auth rules can be tested without a database. */
export class InMemoryUserRepository implements UserRepository {
  readonly users = new Map<string, UserRecord>();

  async findById(id: string) {
    return this.users.get(id) ?? null;
  }
  async findByEmail(email: string) {
    return [...this.users.values()].find((user) => user.email === email) ?? null;
  }
  async findByUsername(username: string) {
    return [...this.users.values()].find((user) => user.username === username) ?? null;
  }
  async create(data: NewUser) {
    const clash = [...this.users.values()].some((user) => user.email === data.email || user.username === data.username);
    if (clash) throw new UniqueViolationError();
    const now = new Date();
    const record: UserRecord = { id: randomUUID(), ...data, isActive: true, createdAt: now, updatedAt: now };
    this.users.set(record.id, record);
    return record;
  }
}

export class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
  readonly tokens = new Map<string, RefreshTokenRecord>();

  async create(data: NewRefreshToken) {
    const record: RefreshTokenRecord = { id: randomUUID(), ...data, createdAt: new Date(), revokedAt: null, replacedById: null };
    this.tokens.set(record.id, record);
    return record;
  }
  async findByHash(tokenHash: string) {
    return [...this.tokens.values()].find((token) => token.tokenHash === tokenHash) ?? null;
  }
  async rotate(currentId: string, next: NewRefreshToken, now: Date) {
    const current = this.tokens.get(currentId);
    if (!current || current.revokedAt) return null;
    const created = await this.create(next);
    current.revokedAt = now;
    current.replacedById = created.id;
    return created;
  }
  async revokeFamily(familyId: string, now: Date) {
    let count = 0;
    for (const token of this.tokens.values()) {
      if (token.familyId === familyId && !token.revokedAt) {
        token.revokedAt = now;
        count += 1;
      }
    }
    return count;
  }
}

/** Not a real hash: fast and deterministic, used only where bcrypt itself is not under test. */
export class FakePasswordHasher implements PasswordHasher {
  async hash(plain: string) {
    return `fake-hash:${plain}`;
  }
  async verify(plain: string, hash: string) {
    return hash === `fake-hash:${plain}`;
  }
  async verifyDummy() {
    return;
  }
}
