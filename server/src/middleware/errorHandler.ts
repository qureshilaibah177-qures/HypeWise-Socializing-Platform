import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import { AppError, toErrorBody, type ErrorDetail } from '../utils/errors.js';

/** Fallback for any request that matched no route. */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(AppError.notFound(`Route not found: ${req.method} ${req.path}`));
};

function zodDetails(error: ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({ field: issue.path.join('.') || undefined, message: issue.message }));
}

interface HttpLikeError {
  status?: number;
  statusCode?: number;
  type?: string;
}

/**
 * Central error handler. Every failure leaves the API in the same shape:
 * `{ error: { code, message, details? } }`. Unexpected errors are logged in full and
 * reported to the client with a generic message, so internals never leak.
 */
export function createErrorHandler(logger: Logger, isProduction: boolean): ErrorRequestHandler {
  // Express identifies error middleware by its four-argument signature, so `_next` must stay.
  return (error: unknown, req, res, _next) => {
    if (res.headersSent) {
      logger.error({ err: error }, 'Error after headers were sent');
      req.socket.destroy();
      return;
    }

    if (error instanceof AppError) {
      if (error.headers) res.set(error.headers);
      res.status(error.status).json(toErrorBody(error.code, error.message, error.details));
      return;
    }

    if (error instanceof ZodError) {
      res.status(422).json(toErrorBody('VALIDATION_ERROR', 'The request contains invalid data.', zodDetails(error)));
      return;
    }

    // Errors raised by Express body parsing (malformed JSON, oversized payload).
    const http = error as HttpLikeError;
    if (http.type === 'entity.parse.failed') {
      res.status(400).json(toErrorBody('VALIDATION_ERROR', 'The request body is not valid JSON.'));
      return;
    }
    if (http.type === 'entity.too.large') {
      res.status(413).json(toErrorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'));
      return;
    }

    logger.error({ err: error, method: req.method, path: req.path }, 'Unhandled error');
    const message = isProduction || !(error instanceof Error) ? 'An unexpected error occurred.' : error.message;
    res.status(500).json(toErrorBody('INTERNAL_ERROR', message));
  };
}
