import { describe, expect, it } from 'vitest';
import { ImageUrlSigner } from '../src/services/imageUrlSigner.js';

const SECRET = 'a-long-test-secret-a-long-test-secret-0001';
const ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const BUCKET = 6 * 60 * 60 * 1000;

function parts(url: string) {
  const parsed = new URL(url, 'http://x');
  return { path: parsed.pathname, e: parsed.searchParams.get('e'), s: parsed.searchParams.get('s') };
}

describe('ImageUrlSigner', () => {
  it('builds a path under the API prefix with an expiry and a signature, and never contains the secret', () => {
    const url = new ImageUrlSigner(SECRET, { now: () => 1_000_000 }).url(ID);
    expect(url).toMatch(new RegExp(`^/api/v1/post-images/${ID}\\?e=\\d+&s=[A-Za-z0-9_-]{43}$`));
    expect(url).not.toContain(SECRET);
  });

  it('accepts a link it issued, and a link is the same for the whole time bucket (cacheable)', () => {
    let now = 5 * BUCKET + 1000;
    const signer = new ImageUrlSigner(SECRET, { now: () => now });
    const first = signer.url(ID);
    now += BUCKET - 5000; // still inside the same bucket
    expect(signer.url(ID)).toBe(first);
    const { e, s } = parts(first);
    expect(signer.verify(ID, e, s)).toBe(true);
  });

  it('stays valid for at least one full bucket and stops working after at most two', () => {
    let now = 10 * BUCKET + BUCKET - 1; // the last millisecond of a bucket: the worst case for lifetime
    const signer = new ImageUrlSigner(SECRET, { now: () => now });
    const { e, s } = parts(signer.url(ID));
    now += BUCKET - 10; // almost a bucket later
    expect(signer.verify(ID, e, s)).toBe(true);
    now = 10 * BUCKET + 2 * BUCKET + 1; // beyond two buckets from the start of the issuing bucket
    expect(signer.verify(ID, e, s)).toBe(false);
  });

  it('rejects a signature made for another image id', () => {
    const signer = new ImageUrlSigner(SECRET);
    const { e, s } = parts(signer.url(ID));
    expect(signer.verify(OTHER_ID, e, s)).toBe(false);
  });

  it('rejects a changed expiry, a changed signature, and a different secret', () => {
    const signer = new ImageUrlSigner(SECRET, { now: () => 1_000 });
    const { e, s } = parts(signer.url(ID));
    expect(signer.verify(ID, String(Number(e) + BUCKET), s)).toBe(false);
    expect(signer.verify(ID, e, `${s!.slice(0, -1)}${s!.endsWith('A') ? 'B' : 'A'}`)).toBe(false);
    expect(new ImageUrlSigner('another-secret-another-secret-0002', { now: () => 1_000 }).verify(ID, e, s)).toBe(false);
  });

  it('rejects missing, repeated, malformed and oversized parameters without throwing', () => {
    const signer = new ImageUrlSigner(SECRET);
    const { e, s } = parts(signer.url(ID));
    for (const [expires, signature] of [
      [undefined, s],
      [e, undefined],
      [[e, e], s],
      [e, [s, s]],
      ['abc', s],
      ['-1', s],
      ['9'.repeat(30), s],
      [e, 'short'],
      [e, `${s}x`],
      [e, '!'.repeat(43)],
      [{}, {}],
    ] as [unknown, unknown][]) {
      expect(signer.verify(ID, expires, signature)).toBe(false);
    }
  });

  it('treats an expiry in the past as invalid even with a correct signature', () => {
    let now = 20 * BUCKET;
    const signer = new ImageUrlSigner(SECRET, { now: () => now });
    const { e, s } = parts(signer.url(ID));
    now = Number(e); // exactly at the expiry
    expect(signer.verify(ID, e, s)).toBe(false);
  });
});
