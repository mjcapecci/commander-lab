import "server-only";

import { UserError } from "./errors";
import { scryfallThrottle } from "./scryfall";
import { scryfallUserAgent } from "./user-agent";

export const AUTOCOMPLETE_MIN = 2;
export const AUTOCOMPLETE_MAX = 60;

const TTL_MS = 1000 * 60 * 60; // card names rarely change
const MAX_CACHED = 500;
const cache = new Map<string, { names: string[]; expires: number }>();

/** Clears the in-memory cache (tests). */
export function clearAutocompleteCache() {
  cache.clear();
}

const api = () => process.env.SCRYFALL_API_URL?.trim().replace(/\/+$/, "") || "https://api.scryfall.com";

/** Card name suggestions from Scryfall's autocomplete endpoint, cached in memory. */
export async function autocompleteCardNames(query: string, now = Date.now()): Promise<string[]> {
  const q = query.trim().replace(/\s+/g, " ");
  if (q.length < AUTOCOMPLETE_MIN || q.length > AUTOCOMPLETE_MAX) return [];
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.names;

  await scryfallThrottle();
  const res = await fetch(`${api()}/cards/autocomplete?q=${encodeURIComponent(q)}`, {
    headers: { "User-Agent": scryfallUserAgent(), Accept: "application/json" },
    cache: "no-store",
  });
  if (res.status === 429) throw new UserError("Card lookup is busy right now. Please try again in a minute.");
  if (!res.ok) throw new Error(`Scryfall autocomplete failed (${res.status})`);
  const json = (await res.json()) as { data?: unknown };
  const names = (Array.isArray(json.data) ? json.data : [])
    .filter((n): n is string => typeof n === "string" && n.length <= 200)
    .slice(0, 20);

  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
  cache.set(key, { names, expires: now + TTL_MS });
  return names;
}
