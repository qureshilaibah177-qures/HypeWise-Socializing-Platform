import type { PrismaClient } from '../generated/prisma/client.js';
import { UniqueViolationError, type NewUser, type UserRecord, type UserRepository } from './types.js';

interface UserRow {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Explicit field list: a new column never reaches the service layer by accident. */
function toRecord(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    passwordHash: row.passwordHash,
    firstName: row.firstName,
    lastName: row.lastName,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Prisma reports unique-index violations as P2002; the message check covers adapter-specific wording. */
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (code === 'P2002') return true;
  return typeof message === 'string' && /unique (constraint|index)|duplicate key|\b(2601|2627)\b/i.test(message);
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly db: PrismaClient) {}

  async findById(id: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { email } });
    return row ? toRecord(row) : null;
  }

  async findByUsername(username: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { username } });
    return row ? toRecord(row) : null;
  }

  async create(data: NewUser): Promise<UserRecord> {
    try {
      const row = await this.db.user.create({
        data: {
          email: data.email,
          username: data.username,
          passwordHash: data.passwordHash,
          firstName: data.firstName,
          lastName: data.lastName,
        },
      });
      return toRecord(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new UniqueViolationError();
      throw error;
    }
  }
}
