import 'dotenv/config';
import { defineConfig } from 'prisma/config';

/**
 * Prisma 7 CLI configuration (migrate, generate, status). The CLI no longer reads the datasource URL
 * from schema.prisma. Credentials come only from the environment (server/.env), never from source.
 *
 * `process.env` is used instead of the `env()` helper so `prisma generate` also works before a
 * server/.env exists (CI, fresh clones). Commands that need the database fail with Prisma's own error.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
    // Used by `prisma migrate dev`. Must point at a separate, empty database (see docs/WINDOWS_SQL_SERVER_SETUP.md).
    shadowDatabaseUrl: process.env['SHADOW_DATABASE_URL'],
  },
});
