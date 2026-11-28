import 'dotenv/config';
import { createApp } from './app.js';
import { loadAuthConfig, type AuthConfig } from './config/authConfig.js';
import { loadConfig } from './config/env.js';
import { createDatabaseClient, type Database } from './db/prisma.js';
import { createAuthService } from './services/createAuthService.js';
import { createStoryService } from './services/createStoryService.js';
import { createContentServices } from './services/createContentServices.js';
import { createMessageService } from './services/createMessageService.js';
import { createNotificationService } from './services/createNotificationService.js';
import { createSocketAuthenticator } from './sockets/createSocketAuthenticator.js';
import { RealtimeHub } from './sockets/realtimeHub.js';
import { attachSocketServer } from './sockets/attachSocketServer.js';
import { createSocialServices } from './services/createSocialServices.js';
import { createLogger } from './utils/logger.js';

const config = loadConfig();
const logger = createLogger(config.logLevel);

function failStartup(message: string): never {
  // Plain stderr on purpose: nothing here may contain a secret, and the logger may not be usable yet.
  console.error(message);
  process.exit(1);
}

const authConfig = ((): AuthConfig => {
  try {
    return loadAuthConfig();
  } catch (error) {
    return failStartup(error instanceof Error ? error.message : 'Invalid authentication configuration.');
  }
})();

const databaseUrl = process.env['DATABASE_URL'];
if (!databaseUrl) {
  failStartup('DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in (see docs/WINDOWS_SQL_SERVER_SETUP.md).');
}

const database: Database = await (async () => {
  try {
    const client = createDatabaseClient(databaseUrl);
    await client.$queryRaw`SELECT 1`;
    return client;
  } catch (error) {
    // Prisma/driver messages can echo connection details, so only the error class is logged.
    logger.fatal({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Could not connect to the database. Check DATABASE_URL and that SQL Server accepts TCP connections.');
    return process.exit(1);
  }
})();

const auth = createAuthService({ database, config: authConfig, logger });
const notifications = createNotificationService(database, { logger });
const social = createSocialServices(database, notifications);
const content = createContentServices(database, authConfig.accessSecret, notifications);
const stories = createStoryService(database, content.urls, { logger });
const hub = new RealtimeHub({ logger });
const messages = createMessageService(database, { logger, events: hub });
const app = createApp(config, logger, { auth: { service: auth, config: authConfig }, social, content, notifications, messages, stories });

const server = app.listen(config.port, () => {
  logger.info({ port: config.port, env: config.env }, `${config.serviceName} listening`);
});
const sockets = attachSocketServer(server, {
  authenticate: createSocketAuthenticator(auth),
  hub,
  allowedOrigins: config.clientOrigins,
  logger,
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'Shutting down');
  // Open sockets would keep server.close() waiting.
  hub.closeAll(1001, 'Server shutting down');
  sockets.close();
  server.close((error) => {
    void database.$disconnect().finally(() => {
      if (error) {
        logger.error({ err: error }, 'Error while closing the server');
        process.exit(1);
      }
      process.exit(0);
    });
  });
  // Do not hang forever on stuck connections.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled promise rejection');
  process.exit(1);
});
