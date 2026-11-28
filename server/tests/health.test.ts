import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createLogger } from '../src/utils/logger.js';

const config = loadConfig({ NODE_ENV: 'test', CLIENT_URL: 'http://localhost:5173', LOG_LEVEL: 'silent' });
const app = createApp(config, createLogger('silent'));

describe('GET /api/v1/health', () => {
  it('returns 200 with the success envelope', async () => {
    const response = await request(app).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: 'ok',
      service: 'hypewise-api',
      environment: 'test',
    });
    expect(typeof response.body.data.uptimeSeconds).toBe('number');
    expect(Number.isNaN(Date.parse(response.body.data.timestamp))).toBe(false);
  });

  it('sets security headers and hides the framework', async () => {
    const response = await request(app).get('/api/v1/health');
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('CORS', () => {
  it('allows the configured client origin with credentials', async () => {
    const response = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:5173');
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not grant access to an unknown origin', async () => {
    const response = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example.com');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('error handling', () => {
  it('answers unknown routes with the standard 404 envelope', async () => {
    const response = await request(app).get('/api/v1/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(typeof response.body.error.message).toBe('string');
  });

  it('answers malformed JSON with a 400 validation error', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('answers an oversized body with 413', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(200_000) }));
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('rate limiting', () => {
  it('returns 429 with the standard envelope once the limit is exceeded', async () => {
    const limited = createApp(
      loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '2', LOG_LEVEL: 'silent' }),
      createLogger('silent'),
    );
    await request(limited).get('/api/v1/health');
    await request(limited).get('/api/v1/health');
    const response = await request(limited).get('/api/v1/health');
    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe('RATE_LIMITED');
  });
});
