import { describe, expect, it } from 'vitest';
import {
  COMMENT_MAX_LENGTH,
  POST_MAX_LENGTH,
  commentBodySchema,
  cursorQuerySchema,
  imageIdParamSchema,
  postBodySchema,
  updatePostBodySchema,
  postIdParamSchema,
} from '../src/validators/contentValidators.js';

describe('post body', () => {
  it('trims and accepts normal text, keeping inner newlines', () => {
    expect(postBodySchema.parse({ content: '  Hello\n\nworld  ' }).content).toBe('Hello\n\nworld');
  });
  it('normalises Windows line endings', () => {
    expect(postBodySchema.parse({ content: 'a\r\nb' }).content).toBe('a\nb');
  });
  it('rejects empty, whitespace-only and invisible-only content when there are no images', () => {
    for (const content of ['', '   ', '\n\n', '\u200b\u200b', '\u00a0 \ufeff']) {
      expect(postBodySchema.safeParse({ content }).success).toBe(false);
      expect(postBodySchema.safeParse({ content, imageIds: [] }).success).toBe(false);
    }
  });
  it('enforces 2,000 characters', () => {
    expect(postBodySchema.safeParse({ content: 'a'.repeat(POST_MAX_LENGTH) }).success).toBe(true);
    expect(postBodySchema.safeParse({ content: 'a'.repeat(POST_MAX_LENGTH + 1) }).success).toBe(false);
  });
  it('rejects control characters, non-strings, missing content and unknown fields', () => {
    expect(postBodySchema.safeParse({ content: 'a\u0000b' }).success).toBe(false);
    expect(postBodySchema.safeParse({ content: 'a\u001bb' }).success).toBe(false);
    expect(postBodySchema.safeParse({ content: 42 }).success).toBe(false);
    expect(postBodySchema.safeParse({}).success).toBe(false);
    expect(postBodySchema.safeParse({ content: 'ok', authorId: 'someone-else' }).success).toBe(false);
  });
  it('keeps markup as plain text (rendering escapes it; nothing is executed or stripped)', () => {
    expect(postBodySchema.parse({ content: '<script>alert(1)</script>' }).content).toBe('<script>alert(1)</script>');
  });
});

describe('comment body', () => {
  it('enforces 1,000 characters', () => {
    expect(commentBodySchema.safeParse({ content: 'a'.repeat(COMMENT_MAX_LENGTH) }).success).toBe(true);
    expect(commentBodySchema.safeParse({ content: 'a'.repeat(COMMENT_MAX_LENGTH + 1) }).success).toBe(false);
  });
  it('rejects empty content', () => {
    expect(commentBodySchema.safeParse({ content: '  ' }).success).toBe(false);
  });
});

describe('ids and paging', () => {
  it('requires a uuid id', () => {
    expect(postIdParamSchema.safeParse({ id: '11111111-1111-4111-8111-111111111111' }).success).toBe(true);
    expect(postIdParamSchema.safeParse({ id: 'feed' }).success).toBe(false);
    expect(postIdParamSchema.safeParse({ id: "1' OR '1'='1" }).success).toBe(false);
  });
  it('defaults the limit to 10 and bounds it to 1..50', () => {
    expect(cursorQuerySchema.parse({}).limit).toBe(10);
    expect(cursorQuerySchema.parse({ limit: '25' }).limit).toBe(25);
    for (const limit of ['0', '51', '-1', '1.5', 'abc']) expect(cursorQuerySchema.safeParse({ limit }).success).toBe(false);
  });
  it('rejects an oversized cursor', () => {
    expect(cursorQuerySchema.safeParse({ cursor: 'a'.repeat(101) }).success).toBe(false);
  });
});

const IMG_A = '11111111-1111-4111-8111-111111111111';
const IMG_B = '22222222-2222-4222-8222-222222222222';

describe('post body with images', () => {
  it('accepts empty text when at least one image is attached', () => {
    expect(postBodySchema.parse({ content: '', imageIds: [IMG_A] })).toMatchObject({ content: '', imageIds: [IMG_A] });
  });
  it('accepts up to four unique uuids and keeps their order', () => {
    const ids = [IMG_A, IMG_B, '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
    expect(postBodySchema.parse({ content: 'x', imageIds: ids }).imageIds).toEqual(ids);
  });
  it('rejects five images, duplicates, non-uuids and non-arrays', () => {
    const five = Array.from({ length: 5 }, (_, i) => `${i}${i}${i}${i}${i}${i}${i}${i}-1111-4111-8111-111111111111`);
    for (const imageIds of [five, [IMG_A, IMG_A], ['not-a-uuid'], IMG_A, [1]]) {
      expect(postBodySchema.safeParse({ content: 'x', imageIds }).success).toBe(false);
    }
  });
});

describe('update post body', () => {
  it('lets imageIds be omitted, so the images stay as they are', () => {
    expect(updatePostBodySchema.parse({ content: 'new' })).toEqual({ content: 'new' });
  });
  it('accepts an empty list (remove all images) and leaves the "not empty" rule to the service', () => {
    expect(updatePostBodySchema.parse({ content: '', imageIds: [] })).toMatchObject({ content: '', imageIds: [] });
  });
  it('applies the same image rules and rejects unknown fields', () => {
    expect(updatePostBodySchema.safeParse({ content: 'x', imageIds: [IMG_A, IMG_A] }).success).toBe(false);
    expect(updatePostBodySchema.safeParse({ content: 'x', imageIds: ['nope'] }).success).toBe(false);
    expect(updatePostBodySchema.safeParse({ content: 'x', extra: 1 }).success).toBe(false);
    expect(updatePostBodySchema.safeParse({ content: 'a'.repeat(POST_MAX_LENGTH + 1) }).success).toBe(false);
  });
});

describe('image id param', () => {
  it('requires a uuid', () => {
    expect(imageIdParamSchema.safeParse({ id: IMG_A }).success).toBe(true);
    expect(imageIdParamSchema.safeParse({ id: '1' }).success).toBe(false);
  });
});
