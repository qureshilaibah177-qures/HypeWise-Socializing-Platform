import { describe, expect, it } from 'vitest';
import {
  CANNOT_PROCESS_MESSAGE,
  ENCODE_QUALITIES,
  ENCODE_SCALES,
  MAX_POST_IMAGES,
  POST_IMAGE_ACCEPT,
  POST_IMAGE_MAX_BYTES,
  POST_IMAGE_MAX_SIDE,
  POST_IMAGE_TARGET_BYTES,
  TOO_LARGE_MESSAGE,
  encodeUnderLimit,
  fitWithin,
  limitMessage,
  planSelection,
} from './postImages';

const file = (name: string, type = 'image/jpeg', size = 1000) => ({ name, type, size });
const blobOf = (size: number) => ({ size }) as Blob;

describe('limits', () => {
  it('match the server: 4 images, 2 MiB, JPEG/PNG/WebP', () => {
    expect(MAX_POST_IMAGES).toBe(4);
    expect(POST_IMAGE_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(POST_IMAGE_TARGET_BYTES < POST_IMAGE_MAX_BYTES).toBe(true);
    expect(POST_IMAGE_ACCEPT).toBe('image/jpeg,image/png,image/webp');
  });
});

describe('fitWithin', () => {
  it('shrinks the longest side to the maximum and keeps the proportions', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: POST_IMAGE_MAX_SIDE, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: POST_IMAGE_MAX_SIDE });
  });
  it('never enlarges a small image', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it('applies an extra scale factor and never returns zero', () => {
    expect(fitWithin(4000, 3000, 1600, 0.5)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1, 1, 1600, 0.1)).toEqual({ width: 1, height: 1 });
  });
});

describe('planSelection', () => {
  it('accepts valid files in order', () => {
    const plan = planSelection([file('a.jpg'), file('b.png', 'image/png'), file('c.webp', 'image/webp')], 0);
    expect(plan.accepted.map((f) => f.name)).toEqual(['a.jpg', 'b.png', 'c.webp']);
    expect(plan.problems).toEqual([]);
  });
  it('skips unsupported types, empty files and oversized sources, naming each file', () => {
    const plan = planSelection([file('a.gif', 'image/gif'), file('b.jpg', 'image/jpeg', 0), file('c.jpg', 'image/jpeg', 11 * 1024 * 1024), file('ok.jpg')], 0);
    expect(plan.accepted.map((f) => f.name)).toEqual(['ok.jpg']);
    expect(plan.problems).toEqual(['a.gif: Choose a JPEG, PNG or WebP image.', 'b.jpg: That file is empty.', 'c.jpg: Choose an image smaller than 10 MB.']);
  });
  it('rejects SVG and other non-photo types', () => {
    expect(planSelection([file('x.svg', 'image/svg+xml'), file('y.pdf', 'application/pdf')], 0).accepted).toEqual([]);
  });
  it('fills only the remaining room and says so once', () => {
    const plan = planSelection([file('1.jpg'), file('2.jpg'), file('3.jpg'), file('4.jpg')], 2);
    expect(plan.accepted.map((f) => f.name)).toEqual(['1.jpg', '2.jpg']);
    expect(plan.problems).toEqual([limitMessage()]);
  });
  it('accepts nothing when the post is already full', () => {
    const plan = planSelection([file('1.jpg')], MAX_POST_IMAGES);
    expect(plan.accepted).toEqual([]);
    expect(plan.problems).toEqual(['You can add up to 4 images to a post.']);
  });
  it('does not count invalid files against the limit', () => {
    const plan = planSelection([file('bad.gif', 'image/gif'), file('a.jpg'), file('b.jpg'), file('c.jpg'), file('d.jpg')], 0);
    expect(plan.accepted).toHaveLength(4);
    expect(plan.problems).toEqual(['bad.gif: Choose a JPEG, PNG or WebP image.']);
  });
});

describe('encodeUnderLimit', () => {
  it('returns the first encoding that fits, at full size and best quality', async () => {
    const calls: [number, number][] = [];
    const result = await encodeUnderLimit(async (scale, quality) => {
      calls.push([scale, quality]);
      return blobOf(500);
    });
    expect(result.size).toBe(500);
    expect(calls).toEqual([[1, ENCODE_QUALITIES[0]]]);
  });
  it('lowers the quality, then the size, until the image fits', async () => {
    const calls: [number, number][] = [];
    const result = await encodeUnderLimit(async (scale, quality) => {
      calls.push([scale, quality]);
      return blobOf(scale === 1 ? POST_IMAGE_TARGET_BYTES + 1 : 1000);
    });
    expect(result.size).toBe(1000);
    expect(calls).toEqual([
      [1, ENCODE_QUALITIES[0]],
      [1, ENCODE_QUALITIES[1]],
      [1, ENCODE_QUALITIES[2]],
      [ENCODE_SCALES[1], ENCODE_QUALITIES[0]],
    ]);
  });
  it('accepts exactly the target size', async () => {
    expect((await encodeUnderLimit(async () => blobOf(POST_IMAGE_TARGET_BYTES))).size).toBe(POST_IMAGE_TARGET_BYTES);
  });
  it('never returns more than the limit: gives up with a clear message', async () => {
    let tries = 0;
    await expect(
      encodeUnderLimit(async () => {
        tries += 1;
        return blobOf(POST_IMAGE_MAX_BYTES + 5);
      }),
    ).rejects.toThrow(TOO_LARGE_MESSAGE);
    expect(tries).toBe(ENCODE_SCALES.length * ENCODE_QUALITIES.length);
  });
  it('says the browser could not process the image when nothing could be encoded', async () => {
    await expect(encodeUnderLimit(async () => null)).rejects.toThrow(CANNOT_PROCESS_MESSAGE);
  });
  it('skips an empty encoding instead of returning it', async () => {
    let first = true;
    const result = await encodeUnderLimit(async () => {
      if (first) {
        first = false;
        return blobOf(0);
      }
      return blobOf(10);
    });
    expect(result.size).toBe(10);
  });
});
