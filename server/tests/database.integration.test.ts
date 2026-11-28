import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UniqueViolationError } from '../src/repositories/types.js';

/**
 * Runs against a REAL SQL Server, only when TEST_DATABASE_URL is set (a dedicated database that already
 * has the migrations applied: `npx prisma migrate deploy` with DATABASE_URL pointing at it).
 * Without it the suite is skipped, which is not a pass: it means the database layer was NOT exercised.
 */
const url = process.env['TEST_DATABASE_URL'];

describe.skipIf(!url)('Prisma repositories against SQL Server', () => {
  let database: Awaited<ReturnType<typeof import('../src/db/prisma.js').createDatabaseClient>>;
  let users: import('../src/repositories/prismaUserRepository.js').PrismaUserRepository;
  let tokens: import('../src/repositories/prismaRefreshTokenRepository.js').PrismaRefreshTokenRepository;
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const { createDatabaseClient } = await import('../src/db/prisma.js');
    const { PrismaUserRepository } = await import('../src/repositories/prismaUserRepository.js');
    const { PrismaRefreshTokenRepository } = await import('../src/repositories/prismaRefreshTokenRepository.js');
    database = createDatabaseClient(url!);
    users = new PrismaUserRepository(database);
    tokens = new PrismaRefreshTokenRepository(database);
  });

  afterAll(async () => {
    await database.user.deleteMany({ where: { email: { endsWith: `${suffix}@example.test` } } });
    await database.$disconnect();
  });

  const newUser = (tag: string) => ({
    email: `${tag}.${suffix}@example.test`,
    username: `${tag}-${suffix}`,
    passwordHash: '$2b$04$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234',
    firstName: 'Test',
    lastName: 'User',
  });

  it('creates and finds a user, and enforces unique email and username', async () => {
    const created = await users.create(newUser('a'));
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect((await users.findByEmail(created.email))?.id).toBe(created.id);
    expect((await users.findByUsername(created.username))?.id).toBe(created.id);
    await expect(users.create(newUser('a'))).rejects.toBeInstanceOf(UniqueViolationError);
  });

  it('rotates a refresh token exactly once and revokes families', async () => {
    const user = await users.create(newUser('b'));
    const familyId = randomUUID();
    const expiresAt = new Date(Date.now() + 60_000);
    const first = await tokens.create({ userId: user.id, familyId, tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '0'), persistent: false, expiresAt });
    const next = { userId: user.id, familyId, tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '1'), persistent: false, expiresAt };

    const [winner, loser] = await Promise.all([tokens.rotate(first.id, next, new Date()), tokens.rotate(first.id, { ...next, tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '2') }, new Date())]);
    expect([winner, loser].filter(Boolean)).toHaveLength(1);

    const revoked = await tokens.revokeFamily(familyId, new Date());
    expect(revoked).toBe(1);
  });

  it('deleting a user cascades to its refresh tokens', async () => {
    const user = await users.create(newUser('c'));
    const hash = randomUUID().replace(/-/g, '').padEnd(64, '3');
    await tokens.create({ userId: user.id, familyId: randomUUID(), tokenHash: hash, persistent: false, expiresAt: new Date(Date.now() + 60_000) });
    await database.user.delete({ where: { id: user.id } });
    expect(await tokens.findByHash(hash)).toBeNull();
  });
});
