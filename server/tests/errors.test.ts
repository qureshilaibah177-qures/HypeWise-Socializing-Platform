import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createErrorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';
import { validate } from '../src/middleware/validate.js';
import { asyncHandler } from '../src/utils/asyncHandler.js';
import { AppError } from '../src/utils/errors.js';
import { createLogger } from '../src/utils/logger.js';

function buildApp(isProduction: boolean) {
  const app = express();
  app.use(express.json());

  app.post(
    '/items',
    validate({ body: z.object({ name: z.string().min(2), age: z.coerce.number().int().min(18) }) }),
    (req, res) => {
      res.status(201).json({ data: req.body });
    },
  );
  app.get('/forbidden', () => {
    throw AppError.forbidden();
  });
  app.get('/boom', () => {
    throw new Error('database password is hunter2');
  });
  app.get(
    '/async-boom',
    asyncHandler(async () => {
      throw AppError.conflict('Already exists');
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(createLogger('silent'), isProduction));
  return app;
}

describe('validate middleware', () => {
  it('passes parsed and coerced data to the handler and strips unknown fields', async () => {
    const response = await request(buildApp(false)).post('/items').send({ name: 'Ada', age: '30', extra: 'ignored' });
    expect(response.status).toBe(201);
    expect(response.body.data).toEqual({ name: 'Ada', age: 30 });
  });

  it('rejects invalid input with a 422 and per-field details', async () => {
    const response = await request(buildApp(false)).post('/items').send({ name: 'A', age: 5 });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    const fields = response.body.error.details.map((detail: { field: string }) => detail.field);
    expect(fields).toEqual(expect.arrayContaining(['body.name', 'body.age']));
  });
});

describe('error handler', () => {
  it('serialises AppError with its own status and code', async () => {
    const response = await request(buildApp(false)).get('/forbidden');
    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: { code: 'FORBIDDEN', message: 'You do not have permission to do that.' } });
  });

  it('forwards rejections from async handlers', async () => {
    const response = await request(buildApp(false)).get('/async-boom');
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  it('never leaks internal error messages in production', async () => {
    const response = await request(buildApp(true)).get('/boom');
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('hunter2');
  });

  it('shows the real message outside production to aid debugging', async () => {
    const response = await request(buildApp(false)).get('/boom');
    expect(response.status).toBe(500);
    expect(response.body.error.message).toContain('hunter2');
  });
});
