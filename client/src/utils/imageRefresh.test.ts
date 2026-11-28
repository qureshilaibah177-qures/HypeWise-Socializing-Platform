import { describe, expect, it } from 'vitest';
import { createCoalescedRefresh } from './imageRefresh';

function setup(quietMs = 30_000) {
  let clock = 1_000_000;
  const state = { calls: 0, release: null as null | (() => void), fail: false };
  const refresh = createCoalescedRefresh(
    () => {
      state.calls += 1;
      if (state.fail) return Promise.reject(new Error('offline'));
      return new Promise<void>((resolve) => {
        state.release = resolve;
      });
    },
    quietMs,
    () => clock,
  );
  return { refresh, state, advance: (ms: number) => (clock += ms) };
}
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('createCoalescedRefresh', () => {
  it('runs one refresh for many simultaneous calls and settles them all when it finishes', async () => {
    const { refresh, state } = setup();
    const results = [refresh(), refresh(), refresh(), refresh()];
    await tick();
    expect(state.calls).toBe(1);
    state.release!();
    await Promise.all(results);
    expect(state.calls).toBe(1);
  });

  it('does not refresh again shortly after a refresh finished (a picture that still fails stays failed)', async () => {
    const { refresh, state, advance } = setup(30_000);
    const first = refresh();
    await tick();
    state.release!();
    await first;
    advance(5_000);
    await refresh();
    expect(state.calls).toBe(1);
  });

  it('refreshes again once the quiet period has passed', async () => {
    const { refresh, state, advance } = setup(30_000);
    const first = refresh();
    await tick();
    state.release!();
    await first;
    advance(30_001);
    const second = refresh();
    await tick();
    expect(state.calls).toBe(2);
    state.release!();
    await second;
  });

  it('settles normally when the refresh fails, and still waits before trying again', async () => {
    const { refresh, state } = setup();
    state.fail = true;
    await refresh();
    await refresh();
    expect(state.calls).toBe(1);
  });
});
