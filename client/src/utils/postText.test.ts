import { describe, expect, it } from 'vitest';
import { COMMENT_MAX_LENGTH, POST_MAX_LENGTH, formatRelativeTime, normalizeText, pluralize, validateComment, validatePost } from './postText';

describe('post validation', () => {
  it('accepts normal text and multi-line text', () => {
    expect(validatePost('Hello')).toBeNull();
    expect(validatePost('Line one\n\nLine two')).toBeNull();
  });
  it('rejects empty, whitespace-only and invisible-only text', () => {
    for (const value of ['', '   ', '\n\n', '\u200b\u200b', '\ufeff \u00ad']) expect(validatePost(value)).toBe('Post cannot be empty');
  });
  it('allows exactly 2,000 characters and rejects 2,001', () => {
    expect(validatePost('a'.repeat(POST_MAX_LENGTH))).toBeNull();
    expect(validatePost('a'.repeat(POST_MAX_LENGTH + 1))).toBe('Post must be 2000 characters or fewer');
  });
  it('measures the trimmed text, like the server', () => {
    expect(validatePost(`  ${'a'.repeat(POST_MAX_LENGTH)}  `)).toBeNull();
  });
  it('rejects control characters', () => {
    expect(validatePost('a\u0000b')).toBe('Post contains invalid characters');
    expect(validatePost('a\u001bb')).toBe('Post contains invalid characters');
  });
});

describe('comment validation', () => {
  it('uses the 1,000 character limit and its own label', () => {
    expect(validateComment('a'.repeat(COMMENT_MAX_LENGTH))).toBeNull();
    expect(validateComment('a'.repeat(COMMENT_MAX_LENGTH + 1))).toBe('Comment must be 1000 characters or fewer');
    expect(validateComment('  ')).toBe('Comment cannot be empty');
  });
});

describe('normalizeText', () => {
  it('trims and converts Windows line endings', () => {
    expect(normalizeText('  a\r\nb\rc  ')).toBe('a\nb\nc');
  });
});

describe('formatRelativeTime', () => {
  const now = Date.parse('2026-11-10T12:00:00.000Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();
  it('says "just now", then minutes, hours and days', () => {
    expect(formatRelativeTime(ago(10_000), now)).toBe('just now');
    expect(formatRelativeTime(ago(5 * 60_000), now)).toBe('5m');
    expect(formatRelativeTime(ago(3 * 3_600_000), now)).toBe('3h');
    expect(formatRelativeTime(ago(2 * 86_400_000), now)).toBe('2d');
  });
  it('never shows a negative age for a timestamp slightly in the future', () => {
    expect(formatRelativeTime(new Date(now + 5000).toISOString(), now)).toBe('just now');
  });
  it('shows a date after a week and tolerates garbage', () => {
    expect(formatRelativeTime(ago(30 * 86_400_000), now)).toMatch(/\d/);
    expect(formatRelativeTime('not a date', now)).toBe('');
  });
});

describe('pluralize', () => {
  it('handles one and many', () => {
    expect(pluralize(1, 'like')).toBe('1 like');
    expect(pluralize(0, 'like')).toBe('0 likes');
    expect(pluralize(12, 'comment')).toBe('12 comments');
  });
});
