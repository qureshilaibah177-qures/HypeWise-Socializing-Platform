import { PrismaMssql } from '@prisma/adapter-mssql';
import { PrismaClient } from '../generated/prisma/client.js';
import { parseSqlServerUrl } from './connectionString.js';

export type Database = PrismaClient;

/**
 * Creates the Prisma client for SQL Server. Prisma 7 requires a driver adapter; the connection settings
 * come from the single DATABASE_URL variable (see connectionString.ts).
 */
export function createDatabaseClient(databaseUrl: string): Database {
  const config = parseSqlServerUrl(databaseUrl);
const adapter = new PrismaMssql({
  ...config,
  password: process.env.DB_PASSWORD ?? config.password,
});
  return new PrismaClient({ adapter });
}
