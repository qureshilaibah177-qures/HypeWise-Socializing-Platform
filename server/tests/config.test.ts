import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';

describe('loadConfig', () => {
  it('applies safe defaults for an empty environment', () => {
    const config = loadConfig({});
    expect(config.port).toBe(5000);
    expect(config.env).toBe('development');
    expect(config.isProduction).toBe(false);
    expect(config.clientOrigins).toEqual(['http://localhost:5173']);
  });

  it('parses and trims a comma-separated list of client origins', () => {
    const config = loadConfig({ CLIENT_URL: 'https://a.example.com, https://b.example.com ,' });
    expect(config.clientOrigins).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('coerces numeric values', () => {
    const config = loadConfig({ PORT: '8080', RATE_LIMIT_MAX: '50' });
    expect(config.port).toBe(8080);
    expect(config.rateLimit.max).toBe(50);
  });

  it('flags production', () => {
    expect(loadConfig({ NODE_ENV: 'production' }).isProduction).toBe(true);
  });

  it('throws one readable error listing every invalid value', () => {
    // Order-independent: both problems must be reported in the same message.
    expect(() => loadConfig({ PORT: 'abc', NODE_ENV: 'staging' })).toThrowError(/(?=[\s\S]*PORT)(?=[\s\S]*NODE_ENV)/);
  });

  it('rejects an out-of-range port', () => {
    expect(() => loadConfig({ PORT: '70000' })).toThrowError(/PORT/);
  });
});
