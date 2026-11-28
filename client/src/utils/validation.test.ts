import { describe, expect, it } from 'vitest';
import { forgotPasswordSchema, loginSchema, registerSchema } from './validation';

const validRegistration = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  password: 'Analytical1',
  confirmPassword: 'Analytical1',
};

function firstMessage(result: { success: boolean; error?: { issues: { path: (string | number)[]; message: string }[] } }, field: string) {
  return result.error?.issues.find((issue) => issue.path[0] === field)?.message;
}

describe('loginSchema', () => {
  it('accepts valid credentials', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x', remember: false }).success).toBe(true);
  });

  it('rejects an invalid email and an empty password', () => {
    const result = loginSchema.safeParse({ email: 'nope', password: '', remember: false });
    expect(result.success).toBe(false);
    expect(firstMessage(result, 'email')).toBe('Enter a valid email address');
    expect(firstMessage(result, 'password')).toBe('Password is required');
  });

  it('trims whitespace around the email', () => {
    const result = loginSchema.safeParse({ email: '  a@b.co  ', password: 'x', remember: false });
    expect(result.success && result.data.email).toBe('a@b.co');
  });
});

describe('registerSchema', () => {
  it('accepts a valid registration', () => {
    expect(registerSchema.safeParse(validRegistration).success).toBe(true);
  });

  it.each([
    ['too short', 'Ab1', 'Use at least 8 characters'],
    ['no uppercase', 'analytical1', 'Include an uppercase letter'],
    ['no lowercase', 'ANALYTICAL1', 'Include a lowercase letter'],
    ['no number', 'Analyticals', 'Include a number'],
    ['over the bcrypt limit', `Aa1${'x'.repeat(70)}`, 'Use 72 characters or fewer'],
    ['over 72 bytes but under 72 characters', `Aa1${'é'.repeat(35)}`, 'Use 72 characters or fewer'],
  ])('rejects a password that is %s', (_label, password, message) => {
    const result = registerSchema.safeParse({ ...validRegistration, password, confirmPassword: password });
    expect(result.success).toBe(false);
    expect(firstMessage(result, 'password')).toBe(message);
  });

  it('reports mismatched passwords on the confirmation field', () => {
    const result = registerSchema.safeParse({ ...validRegistration, confirmPassword: 'Different1' });
    expect(result.success).toBe(false);
    expect(firstMessage(result, 'confirmPassword')).toBe('Passwords do not match');
  });

  it('requires both names', () => {
    const result = registerSchema.safeParse({ ...validRegistration, firstName: '  ', lastName: '' });
    expect(firstMessage(result, 'firstName')).toBe('First name is required');
    expect(firstMessage(result, 'lastName')).toBe('Last name is required');
  });
});

describe('forgotPasswordSchema', () => {
  it('requires a valid email', () => {
    expect(forgotPasswordSchema.safeParse({ email: 'ada@example.com' }).success).toBe(true);
    expect(firstMessage(forgotPasswordSchema.safeParse({ email: '' }), 'email')).toBe('Email is required');
    expect(firstMessage(forgotPasswordSchema.safeParse({ email: 'ada' }), 'email')).toBe('Enter a valid email address');
  });
});
