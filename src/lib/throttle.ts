/**
 * Spaces calls at least `intervalMs` apart. Callers `await` the returned function
 * before each request; concurrent callers queue up in order.
 */
export function createThrottle(
  intervalMs: number,
  now: () => number = Date.now,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
) {
  let next = 0; // earliest time the next call may proceed
  return async function wait() {
    const t = now();
    const start = Math.max(t, next);
    next = start + intervalMs;
    if (start > t) await sleep(start - t);
  };
}
