import { describe, expect, it } from 'vitest';
import { getPasswordStrength } from './passwordStrength';

describe('getPasswordStrength', () => {
  it('reports nothing for an empty password', () => {
    expect(getPasswordStrength('')).toEqual({ score: 0, label: '' });
  });

  it('flags passwords under 8 characters as too short', () => {
    expect(getPasswordStrength('Ab1!')).toEqual({ score: 1, label: 'Too short' });
  });

  it('scores a basic 8-character lowercase password as weak', () => {
    expect(getPasswordStrength('abcdefgh').label).toBe('Weak');
  });

  it('rewards mixed case, digits, symbols and length', () => {
    expect(getPasswordStrength('Abcdefg1').score).toBeGreaterThan(getPasswordStrength('abcdefgh').score);
    expect(getPasswordStrength('Abcdefghijk1!')).toEqual({ score: 4, label: 'Strong' });
  });

  it('never exceeds the maximum score', () => {
    expect(getPasswordStrength('Aa1!Aa1!Aa1!Aa1!Aa1!').score).toBe(4);
  });
});
