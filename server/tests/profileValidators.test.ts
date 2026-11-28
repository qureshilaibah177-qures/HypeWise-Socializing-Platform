import { describe, expect, it } from 'vitest';
import { detectImageType } from '../src/services/imageValidation.js';
import {
  isHttpUrl,
  paginationQuerySchema,
  searchQuerySchema,
  updateProfileSchema,
  userIdParamSchema,
  usernameParamSchema,
} from '../src/validators/profileValidators.js';

describe('updateProfileSchema', () => {
  it('trims, lower-cases the username and turns empty strings into null', () => {
    const parsed = updateProfileSchema.parse({ firstName: '  Ada ', username: ' Ada-L ', bio: '   ', location: '', website: '' });
    expect(parsed).toEqual({ firstName: 'Ada', username: 'ada-l', bio: null, location: null, website: null });
  });

  it('accepts null to clear and multi-line bios', () => {
    expect(updateProfileSchema.parse({ bio: null }).bio).toBeNull();
    expect(updateProfileSchema.parse({ bio: 'line one\nline two' }).bio).toBe('line one\nline two');
  });

  it('rejects an empty update and unknown fields', () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
    expect(updateProfileSchema.safeParse({ isActive: false }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ email: 'x@y.co' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ passwordHash: 'x' }).success).toBe(false);
  });

  it('validates usernames', () => {
    for (const bad of ['ab', 'a'.repeat(31), 'Has Space', 'under_score', '-lead', 'trail-', 'dou--ble', 'admin', 'settings', 'émile']) {
      expect(updateProfileSchema.safeParse({ username: bad }).success).toBe(false);
    }
    for (const good of ['abc', 'ada-lovelace', 'user-0042', 'a1b2c3']) {
      expect(updateProfileSchema.safeParse({ username: good }).success).toBe(true);
    }
  });

  it('enforces length limits and rejects control characters', () => {
    expect(updateProfileSchema.safeParse({ bio: 'x'.repeat(501) }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ bio: 'x'.repeat(500) }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ location: 'x'.repeat(101) }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ firstName: '' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ firstName: 'A\u0000' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ location: 'Lon\ndon' }).success).toBe(false);
  });

  it('accepts only http(s) websites', () => {
    expect(isHttpUrl('https://example.com/me')).toBe(true);
    expect(isHttpUrl('http://example.com')).toBe(true);
    for (const bad of ['javascript:alert(1)', 'ftp://example.com', 'example.com', 'https://user:pw@example.com', 'https://localhost', 'data:text/html,hi']) {
      expect(isHttpUrl(bad)).toBe(false);
    }
    expect(updateProfileSchema.safeParse({ website: 'javascript:alert(1)' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ website: 'https://example.com' }).success).toBe(true);
  });
});

describe('query and param schemas', () => {
  it('coerces and bounds pagination, with defaults', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(paginationQuerySchema.parse({ page: '3', pageSize: '10' })).toEqual({ page: 3, pageSize: 10 });
    for (const bad of [{ page: '0' }, { page: '-1' }, { pageSize: '51' }, { pageSize: '0' }, { page: 'x' }, { page: '1.5' }]) {
      expect(paginationQuerySchema.safeParse(bad).success).toBe(false);
    }
  });

  it('requires a search term of 2 to 50 characters', () => {
    expect(searchQuerySchema.safeParse({}).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: 'a' }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: ' a ' }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: 'x'.repeat(51) }).success).toBe(false);
    expect(searchQuerySchema.parse({ q: ' ada ' })).toEqual({ q: 'ada', page: 1, pageSize: 20 });
  });

  it('validates path parameters', () => {
    expect(usernameParamSchema.parse({ username: ' Ada-Lovelace ' }).username).toBe('ada-lovelace');
    expect(usernameParamSchema.safeParse({ username: '../etc' }).success).toBe(false);
    expect(userIdParamSchema.safeParse({ userId: 'not-a-uuid' }).success).toBe(false);
    expect(userIdParamSchema.safeParse({ userId: '123e4567-e89b-12d3-a456-426614174000' }).success).toBe(true);
  });
});

describe('detectImageType', () => {
  it('recognises JPEG, PNG and WebP by magic bytes only', () => {
    expect(detectImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xdb]))).toBe('image/jpeg');
    expect(detectImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(detectImageType(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe('image/webp');
  });

  it('rejects everything else, including truncated and RIFF-but-not-WebP files', () => {
    expect(detectImageType(new Uint8Array(0))).toBeNull();
    expect(detectImageType(Uint8Array.from([0xff, 0xd8]))).toBeNull();
    expect(detectImageType(new TextEncoder().encode('GIF89a'))).toBeNull();
    expect(detectImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(detectImageType(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]))).toBeNull();
  });
});
