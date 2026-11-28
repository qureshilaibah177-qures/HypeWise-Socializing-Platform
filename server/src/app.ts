import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { AppConfig } from './config/env.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRateLimiter } from './middleware/rateLimiter.js';
import { createApiRouter, type ApiDependencies } from './routes/index.js';
import { API_PREFIX } from './config/apiPrefix.js';

export { API_PREFIX };

/** Builds the Express app without listening, so tests can drive it directly. */
export function createApp(config: AppConfig, logger: Logger, deps: ApiDependencies = {}): Express {
  const app = express();

  // Behind a reverse proxy in production, so rate limiting sees the real client IP.
  if (config.isProduction) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Non-browser clients (curl, health probes) send no Origin header.
        if (!origin || config.clientOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(createRateLimiter(config.rateLimit));

  app.use(API_PREFIX, createApiRouter(config, deps));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger, config.isProduction));

  return app;
}
