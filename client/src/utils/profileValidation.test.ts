import { describe, expect, it } from 'vitest';
import { editProfileSchema, isHttpUrl } from './profileValidation';

const valid = { firstName: 'Ada', lastName: 'Lovelace', username: 'ada-lovelace', bio: '', location: '', website: '' };

describe('editProfileSchema', () => {
  it('accepts a complete profile and trims', () => {
    const parsed = editProfileSchema.parse({ ...valid, firstName: ' Ada ', username: ' Ada-L ', bio: ' Hi ', website: ' https://example.com ' });
    expect(parsed).toMatchObject({ firstName: 'Ada', username: 'ada-l', bio: 'Hi', website: 'https://example.com' });
  });

  it('requires names and a valid username', () => {
    expect(editProfileSchema.safeParse({ ...valid, firstName: '' }).success).toBe(false);
    for (const username of ['ab', 'Has Space', 'under_score', '-x-', 'a--b', 'x'.repeat(31)]) {
      expect(editProfileSchema.safeParse({ ...valid, username }).success).toBe(false);
    }
  });

  it('limits bio, location and website length', () => {
    expect(editProfileSchema.safeParse({ ...valid, bio: 'x'.repeat(501) }).success).toBe(false);
    expect(editProfileSchema.safeParse({ ...valid, location: 'x'.repeat(101) }).success).toBe(false);
    expect(editProfileSchema.safeParse({ ...valid, website: `https://example.com/${'x'.repeat(200)}` }).success).toBe(false);
  });

  it('accepts only http(s) websites', () => {
    expect(isHttpUrl('https://example.com')).toBe(true);
    for (const bad of ['javascript:alert(1)', 'example.com', 'ftp://example.com', 'https://u:p@example.com']) {
      expect(isHttpUrl(bad)).toBe(false);
      expect(editProfileSchema.safeParse({ ...valid, website: bad }).success).toBe(false);
    }
  });
});
