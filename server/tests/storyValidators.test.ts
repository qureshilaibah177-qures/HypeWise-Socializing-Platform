import { describe, expect, it } from 'vitest';
import { createStoryBodySchema, storyFeedQuerySchema, storyViewersQuerySchema } from '../src/validators/storyValidators.js';

const id = '11111111-1111-4111-8111-111111111111';

describe('createStoryBodySchema', () => {
  it('accepts an image id with or without a caption, and trims', () => {
    expect(createStoryBodySchema.parse({ imageId: id })).toEqual({ imageId: id });
    expect(createStoryBodySchema.parse({ imageId: id, caption: '  hi  ' }).caption).toBe('hi');
  });
  it('rejects a missing or malformed image id', () => {
    expect(createStoryBodySchema.safeParse({}).success).toBe(false);
    expect(createStoryBodySchema.safeParse({ imageId: 'abc' }).success).toBe(false);
  });
  it('limits the caption to 200 characters and refuses NUL', () => {
    expect(createStoryBodySchema.safeParse({ imageId: id, caption: 'a'.repeat(200) }).success).toBe(true);
    expect(createStoryBodySchema.safeParse({ imageId: id, caption: 'a'.repeat(201) }).success).toBe(false);
    expect(createStoryBodySchema.safeParse({ imageId: id, caption: 'a\u0000b' }).success).toBe(false);
  });
});

describe('queries', () => {
  it('applies defaults and bounds to paging', () => {
    expect(storyFeedQuerySchema.parse({}).limit).toBe(20);
    expect(storyFeedQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    expect(storyViewersQuerySchema.parse({ limit: '100' }).limit).toBe(100);
    expect(storyViewersQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });
});
