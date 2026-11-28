/**
 * Image links in post responses are signed and expire. When one fails to load, the post lists are refetched to get
 * fresh links. Several images failing at once (a page of posts) must cause ONE refetch, not one each, so calls made
 * while a refresh is running, or shortly after one finished, share its result.
 */
export function createCoalescedRefresh(refresh: () => Promise<unknown>, quietMs = 30_000, now: () => number = Date.now): () => Promise<void> {
  let inFlight: Promise<void> | null = null;
  let lastFinished = Number.NEGATIVE_INFINITY;
  return () => {
    if (inFlight) return inFlight;
    if (now() - lastFinished < quietMs) return Promise.resolve();
    inFlight = Promise.resolve()
      .then(refresh)
      .then(
        () => undefined,
        () => undefined,
      )
      .finally(() => {
        lastFinished = now();
        inFlight = null;
      });
    return inFlight;
  };
}
