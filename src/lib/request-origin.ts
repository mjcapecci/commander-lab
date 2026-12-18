import { appBaseUrl } from "./email";

/**
 * True only when the request's Origin header matches the app's own origin, taken
 * from BETTER_AUTH_URL (never the Host header). A missing Origin is rejected.
 */
export function isOwnOrigin(origin: string | null, env: Record<string, string | undefined> = process.env): boolean {
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(appBaseUrl(env)).origin;
  } catch {
    return false;
  }
}
