import { describe, expect, it } from 'vitest';
import { draftContent, isBlankText, validateDraft } from './postDraft';

describe('isBlankText / draftContent', () => {
  it('treats whitespace and invisible characters as blank', () => {
    for (const value of ['', '   ', '\n\n', '\u200b\u200b', '\u00a0 \ufeff']) expect(isBlankText(value)).toBe(true);
    expect(isBlankText(' hi ')).toBe(false);
  });
  it('sends blank text as an empty string and real text trimmed with normalised line endings', () => {
    expect(draftContent('\u200b  ')).toBe('');
    expect(draftContent('  a\r\nb  ')).toBe('a\nb');
  });
});

describe('validateDraft', () => {
  it('needs text or at least one photo', () => {
    expect(validateDraft('', 0)).toBe('Add some text or a photo');
    expect(validateDraft('   ', 0)).toBe('Add some text or a photo');
    expect(validateDraft('', 1)).toBeNull();
    expect(validateDraft('\u200b', 2)).toBeNull();
  });
  it('accepts text without photos, as before', () => {
    expect(validateDraft('Hello', 0)).toBeNull();
  });
  it('still enforces the text rules when photos are attached', () => {
    expect(validateDraft('a'.repeat(2001), 1)).toBe('Post must be 2000 characters or fewer');
    expect(validateDraft('bad\u0000text', 1)).toBe('Post contains invalid characters');
  });
});
