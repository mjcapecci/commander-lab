/**
 * Returns `next` only if it is a same-site path; otherwise `fallback`.
 * Rejects `//host`, `/\host`, schemes and control characters.
 */
export function safeRedirectPath(next: string | null | undefined, fallback = "/decks"): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 2000) return fallback;
  if (next[0] !== "/" || next[1] === "/" || next[1] === "\\") return fallback;
  if (/[\u0000-\u001f\u007f-\u009f\\]/.test(next)) return fallback;
  try {
    if (new URL(next, "http://localhost").origin !== "http://localhost") return fallback;
  } catch {
    return fallback;
  }
  return next;
}
