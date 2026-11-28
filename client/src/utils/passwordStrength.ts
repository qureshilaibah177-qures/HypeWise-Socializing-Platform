export type PasswordScore = 0 | 1 | 2 | 3 | 4;

export interface PasswordStrength {
  score: PasswordScore;
  label: string;
}

const LABELS: Record<PasswordScore, string> = {
  0: '',
  1: 'Weak',
  2: 'Fair',
  3: 'Good',
  4: 'Strong',
};

/** A simple, explainable heuristic for the sign-up meter. It is guidance only; the validation schema is what enforces rules. */
export function getPasswordStrength(password: string): PasswordStrength {
  if (password.length === 0) return { score: 0, label: LABELS[0] };
  if (password.length < 8) return { score: 1, label: 'Too short' };

  let points = 1; // length >= 8
  if (password.length >= 12) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password)) points += 1;

  const score = Math.min(points, 4) as PasswordScore;
  return { score, label: LABELS[score] };
}
