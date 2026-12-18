import { count, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { deck, goldfishGame } from "@/db/schema";
import { createTestDb, seedUsers } from "@/test/db";

import { UserError } from "../errors";
import { deleteAllGoldfishGames, deleteGoldfishGame, listGoldfishGames, saveGoldfishGame } from "../goldfish-games";
import { MAX_SAVED_GAMES_PER_DECK, type GameSummary } from "../goldfish/summary";

const summary: GameSummary = {
  mulligans: 1,
  turns: 2,
  landsByTurn: [1, 2],
  castsByTurn: [0, 1],
  commanderCasts: [{ name: "X", turn: 2 }],
};

describe("saved goldfish games", () => {
  beforeAll(async () => {
    await seedUsers(await createTestDb(), "alice", "bob");
    await db.insert(deck).values([
      { id: "d1", userId: "alice", name: "A" },
      { id: "d2", userId: "alice", name: "B" },
    ]);
  });

  it("saves only for a deck the user owns", async () => {
    await expect(saveGoldfishGame("bob", "d1", summary)).rejects.toThrow(UserError);
    await saveGoldfishGame("alice", "d1", summary);
    expect(await listGoldfishGames("alice", "d1")).toHaveLength(1);
    expect(await listGoldfishGames("bob", "d1")).toHaveLength(0);
  });

  it("stops at the per-deck cap", async () => {
    await db
      .insert(goldfishGame)
      .values(Array.from({ length: MAX_SAVED_GAMES_PER_DECK - 1 }, () => ({ userId: "alice", deckId: "d2", ...summary })));
    await saveGoldfishGame("alice", "d2", summary);
    await expect(saveGoldfishGame("alice", "d2", summary)).rejects.toThrow(/up to 500/);
    const [{ n }] = await db.select({ n: count() }).from(goldfishGame).where(eq(goldfishGame.deckId, "d2"));
    expect(n).toBe(MAX_SAVED_GAMES_PER_DECK);
  });

  it("deletes one game or all, only for the owner", async () => {
    const [game] = await listGoldfishGames("alice", "d1");
    await deleteGoldfishGame("bob", "d1", game.id);
    expect(await listGoldfishGames("alice", "d1")).toHaveLength(1);
    await deleteGoldfishGame("alice", "d1", game.id);
    expect(await listGoldfishGames("alice", "d1")).toHaveLength(0);

    await deleteAllGoldfishGames("bob", "d2");
    expect(await listGoldfishGames("alice", "d2")).toHaveLength(MAX_SAVED_GAMES_PER_DECK);
    await deleteAllGoldfishGames("alice", "d2");
    expect(await listGoldfishGames("alice", "d2")).toHaveLength(0);
  });

  it("is removed with the deck", async () => {
    await saveGoldfishGame("alice", "d1", summary);
    await db.delete(deck).where(eq(deck.id, "d1"));
    const [{ n }] = await db.select({ n: count() }).from(goldfishGame);
    expect(n).toBe(0);
  });
});
