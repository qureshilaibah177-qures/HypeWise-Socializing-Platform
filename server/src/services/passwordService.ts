import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';

/** bcrypt only uses the first 72 bytes of its input; anything longer is silently ignored. */
export const MAX_PASSWORD_BYTES = 72;

export function utf8ByteLength(value: string): number {
  return Buffer.byteLength(value, 'utf8');
}

export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hash: string): Promise<boolean>;
  /** Spends roughly the cost of a real check, so unknown accounts are not distinguishable by response time. */
  verifyDummy(plain: string): Promise<void>;
}

export class BcryptPasswordHasher implements PasswordHasher {
  private dummyHash: Promise<string> | null = null;

  constructor(private readonly rounds: number) {}

  async hash(plain: string): Promise<string> {
    if (utf8ByteLength(plain) > MAX_PASSWORD_BYTES) {
      throw new Error(`Password exceeds bcrypt's ${MAX_PASSWORD_BYTES}-byte limit.`);
    }
    return bcrypt.hash(plain, this.rounds);
  }

  async verify(plain: string, hash: string): Promise<boolean> {
    // A longer input could match a stored 72-byte password through silent truncation; refuse it outright.
    if (utf8ByteLength(plain) > MAX_PASSWORD_BYTES) return false;
    return bcrypt.compare(plain, hash);
  }

  async verifyDummy(plain: string): Promise<void> {
    this.dummyHash ??= bcrypt.hash(randomBytes(16).toString('hex'), this.rounds);
    await bcrypt.compare(plain, await this.dummyHash);
  }
}
