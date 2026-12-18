import "server-only";

import { and, count, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { deck, goldfishGame } from "@/db/schema";

import { UserError } from "./errors";
import { MAX_SAVED_GAMES_PER_DECK, type GameSummary } from "./goldfish/summary";

/** Saves a game for a deck the user owns. The deck row is locked so the per-deck cap holds under concurrency. */
export async function saveGoldfishGame(userId: string, deckId: string, summary: GameSummary) {
  await db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: deck.id })
      .from(deck)
      .where(and(eq(deck.id, deckId), eq(deck.userId, userId)))
      .for("update");
    if (!owned) throw new UserError("Deck not found.");
    const [{ n }] = await tx
      .select({ n: count() })
      .from(goldfishGame)
      .where(and(eq(goldfishGame.deckId, deckId), eq(goldfishGame.userId, userId)));
    if (n >= MAX_SAVED_GAMES_PER_DECK) {
      throw new UserError(`You can save up to ${MAX_SAVED_GAMES_PER_DECK} games per deck. Delete some to save more.`);
    }
    await tx.insert(goldfishGame).values({ userId, deckId, ...summary });
  });
}

/** The user's saved games for a deck, newest first (at most the per-deck cap). */
export async function listGoldfishGames(userId: string, deckId: string) {
  return db
    .select()
    .from(goldfishGame)
    .where(and(eq(goldfishGame.deckId, deckId), eq(goldfishGame.userId, userId)))
    .orderBy(desc(goldfishGame.playedAt))
    .limit(MAX_SAVED_GAMES_PER_DECK);
}

export async function deleteGoldfishGame(userId: string, deckId: string, gameId: string) {
  await db
    .delete(goldfishGame)
    .where(and(eq(goldfishGame.id, gameId), eq(goldfishGame.deckId, deckId), eq(goldfishGame.userId, userId)));
}

export async function deleteAllGoldfishGames(userId: string, deckId: string) {
  await db.delete(goldfishGame).where(and(eq(goldfishGame.deckId, deckId), eq(goldfishGame.userId, userId)));
}
