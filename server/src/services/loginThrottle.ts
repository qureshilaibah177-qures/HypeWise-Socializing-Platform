import { AppError } from '../utils/errors.js';

/** Per-account brake on failed sign-ins. The per-IP limit is a separate express-rate-limit instance. */
export interface LoginThrottle {
  /** @throws AppError 429 (with Retry-After) while the account is locked out. */
  assertAllowed(key: string): void;
  recordFailure(key: string): void;
  reset(key: string): void;
}

export interface LoginThrottleOptions {
  maxFailures: number;
  windowMs: number;
}

const SWEEP_THRESHOLD = 5000;

/**
 * Sliding-window failure counter held in process memory. Limits of this design: counters reset when the
 * server restarts and are not shared between server instances (a shared store such as Redis would be
 * needed for that). It also lets someone who knows an email address lock that account for one window;
 * existing sessions are unaffected, and the window is short.
 * Unknown emails are counted exactly like real ones, so the lockout reveals nothing about which accounts exist.
 */
export class InMemoryLoginThrottle implements LoginThrottle {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly options: LoginThrottleOptions,
    private readonly now: () => number = Date.now,
  ) {}

  assertAllowed(key: string): void {
    const recent = this.prune(key);
    if (recent.length < this.options.maxFailures) return;

    const oldest = recent[0]!;
    const retryAfterSeconds = Math.ceil((oldest + this.options.windowMs - this.now()) / 1000);
    throw AppError.tooManyRequests('Too many failed sign-in attempts. Please try again later.', retryAfterSeconds);
  }

  recordFailure(key: string): void {
    const recent = this.prune(key);
    recent.push(this.now());
    this.failures.set(key, recent);
    if (this.failures.size > SWEEP_THRESHOLD) this.sweep();
  }

  reset(key: string): void {
    this.failures.delete(key);
  }

  private prune(key: string): number[] {
    const cutoff = this.now() - this.options.windowMs;
    const recent = (this.failures.get(key) ?? []).filter((timestamp) => timestamp > cutoff);
    if (recent.length === 0) this.failures.delete(key);
    else this.failures.set(key, recent);
    return recent;
  }

  private sweep(): void {
    for (const key of [...this.failures.keys()]) this.prune(key);
  }
}
