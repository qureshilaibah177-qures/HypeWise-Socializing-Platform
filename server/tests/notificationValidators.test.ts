import { describe, expect, it } from 'vitest';
import { notificationIdParamSchema, notificationListQuerySchema } from '../src/validators/notificationValidators.js';

describe('notificationListQuerySchema', () => {
  it('defaults to 20 per page with no cursor', () => {
    expect(notificationListQuerySchema.parse({})).toEqual({ limit: 20 });
  });
  it('accepts a limit from 1 to 50, given as text (query strings are text)', () => {
    expect(notificationListQuerySchema.parse({ limit: '1' }).limit).toBe(1);
    expect(notificationListQuerySchema.parse({ limit: '50' }).limit).toBe(50);
  });
  it('rejects zero, too many, fractions and words', () => {
    for (const limit of ['0', '51', '-3', '2.5', 'abc']) expect(notificationListQuerySchema.safeParse({ limit }).success).toBe(false);
  });
  it('accepts a cursor and rejects an overlong one', () => {
    expect(notificationListQuerySchema.parse({ cursor: 'abc' }).cursor).toBe('abc');
    expect(notificationListQuerySchema.safeParse({ cursor: 'a'.repeat(101) }).success).toBe(false);
  });
});

describe('notificationIdParamSchema', () => {
  it('requires a uuid', () => {
    expect(notificationIdParamSchema.safeParse({ id: '11111111-1111-4111-8111-111111111111' }).success).toBe(true);
    for (const id of ['', '1', 'read-all', 'unread-count', '../x']) expect(notificationIdParamSchema.safeParse({ id }).success).toBe(false);
  });
});
