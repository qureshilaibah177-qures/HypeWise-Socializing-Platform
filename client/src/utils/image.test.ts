import { describe, expect, it } from 'vitest';
import { computeCrop, validateImageFile } from './image';
import { resolveImagePath } from './imageUrl';

describe('validateImageFile', () => {
  it('accepts JPEG, PNG and WebP up to 10 MB', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) expect(validateImageFile({ type, size: 1000 })).toBeNull();
    expect(validateImageFile({ type: 'image/png', size: 10 * 1024 * 1024 })).toBeNull();
  });
  it('rejects other types, empty files and oversized files', () => {
    expect(validateImageFile({ type: 'image/gif', size: 1000 })).toBe('Choose a JPEG, PNG or WebP image.');
    expect(validateImageFile({ type: 'image/svg+xml', size: 1000 })).not.toBeNull();
    expect(validateImageFile({ type: 'application/pdf', size: 1000 })).not.toBeNull();
    expect(validateImageFile({ type: 'image/png', size: 0 })).toBe('That file is empty.');
    expect(validateImageFile({ type: 'image/png', size: 10 * 1024 * 1024 + 1 })).toBe('Choose an image smaller than 10 MB.');
  });
});

describe('computeCrop', () => {
  it('centre-crops a wide photo to a square and scales it down', () => {
    expect(computeCrop(4000, 2000, 512, 512)).toEqual({ sx: 1000, sy: 0, sw: 2000, sh: 2000, outW: 512, outH: 512 });
  });
  it('centre-crops a tall photo to a 3:1 cover', () => {
    expect(computeCrop(3000, 3000, 1500, 500)).toEqual({ sx: 0, sy: 1000, sw: 3000, sh: 1000, outW: 1500, outH: 500 });
  });
  it('never upscales a small image', () => {
    const plan = computeCrop(200, 100, 512, 512);
    expect(plan).toEqual({ sx: 50, sy: 0, sw: 100, sh: 100, outW: 100, outH: 100 });
  });
});

describe('resolveImagePath', () => {
  it('prefixes the API origin when the API is on another origin', () => {
    expect(resolveImagePath('/api/v1/users/x/avatar?v=1', 'http://localhost:5000/api/v1')).toBe('http://localhost:5000/api/v1/users/x/avatar?v=1');
  });
  it('keeps the path when the API URL is relative (same origin)', () => {
    expect(resolveImagePath('/api/v1/users/x/avatar?v=1', '/api/v1')).toBe('/api/v1/users/x/avatar?v=1');
  });
  it('refuses anything that is not a plain absolute path', () => {
    for (const bad of [null, undefined, '', 'https://evil.example/x.png', '//evil.example/x.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'relative/path']) {
      expect(resolveImagePath(bad, 'http://localhost:5000/api/v1')).toBeNull();
    }
  });
});
