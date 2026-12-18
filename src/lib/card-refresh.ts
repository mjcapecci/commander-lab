import "server-only";

import type { DeckEntry } from "./deck-types";
import { resolveCardNames } from "./scryfall";

/** Most cards refreshed per call: one Scryfall collection request. */
export const REFRESH_MAX_CARDS = 75;
const COOLDOWN_MS = 5 * 60 * 1000;
const recent = new Map<string, number>();

/** Card names whose Game Changer flag has never been fetched. */
export const cardsNeedingRefresh = (entries: DeckEntry[]) =>
  entries.filter((e) => e.gameChanger == null).map((e) => e.name);

/**
 * Re-fetches cards cached before game_changer existed. Goes through resolveCardNames, so it
 * uses the same throttle and cache. Capped per call, and each deck is refreshed at most once
 * per cooldown per server instance, so repeated page loads can't hammer Scryfall.
 * Callers pass entries from the signed-in user's own deck.
 */
export async function refreshDeckCards(deckId: string, entries: DeckEntry[], now = Date.now()) {
  const names = cardsNeedingRefresh(entries).slice(0, REFRESH_MAX_CARDS);
  if (!names.length) return 0;
  if (now - (recent.get(deckId) ?? -Infinity) < COOLDOWN_MS) return 0;
  recent.set(deckId, now);
  if (recent.size > 500) recent.delete(recent.keys().next().value!);
  try {
    await resolveCardNames(names);
  } catch (err) {
    console.error("Card refresh failed", err);
    return 0;
  }
  return names.length;
}

export const resetRefreshCooldown = () => recent.clear();
