import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';
import { AppError } from '../utils/errors.js';

interface RequestSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

/**
 * Validates body, query and params with Zod. On success the parsed (and stripped/coerced) values
 * replace the originals, so handlers only ever see validated data. Failures become a 422 with per-field details.
 */
export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    const details: { field?: string; message: string }[] = [];

    for (const target of ['body', 'query', 'params'] as const) {
      const schema = schemas[target];
      if (!schema) continue;
      const result = schema.safeParse(req[target]);
      if (result.success) {
        (req as unknown as Record<string, unknown>)[target] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({ field: [target, ...issue.path].join('.'), message: issue.message });
        }
      }
    }

    if (details.length > 0) {
      next(AppError.validation(undefined, details));
      return;
    }
    next();
  };
}
