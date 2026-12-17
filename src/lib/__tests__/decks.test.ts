import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { deck, deckCard } from "@/db/schema";
import { createTestDb, seedUsers } from "@/test/db";

import { deleteDeck, getDeck, importDeck, listDecks, renameDeck, setCommander } from "../decks";

const sf = (name: string, oracle = name) => ({
  id: `sf-${name}`,
  oracle_id: `or-${oracle}`,
  name,
  layout: "normal",
  cmc: 1,
  type_line: "Artifact",
  color_identity: [] as string[],
});

/** Mocks Scryfall collection lookups; names not in `cards` are not found. */
function mockCards(cards: ReturnType<typeof sf>[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (!String(url).endsWith("/cards/collection")) return new Response("{}", { status: 404 });
      const names = (JSON.parse(String(init?.body)).identifiers as { name: string }[]).map((i) => i.name);
      const lookup = (n: string) => cards.find((c) => c.name.toLowerCase() === n.toLowerCase());
      return Response.json({
        data: names.map(lookup).filter(Boolean),
        not_found: names.filter((n) => !lookup(n)).map((name) => ({ name })),
      });
    }),
  );
}

describe("decks", () => {
  beforeAll(async () => {
    await seedUsers(await createTestDb(), "alice", "bob");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const importFor = (userId: string, text: string, allowMissing = false) =>
    importDeck({ userId, name: "Test", text, allowMissing });

  it("stops when cards are missing unless allowMissing", async () => {
    mockCards([sf("Sol Ring")]);
    const stopped = await importFor("alice", "1 Sol Ring\n1 Nonexistent Card");
    expect(stopped.deckId).toBeUndefined();
    expect(stopped.resolution.notFound).toEqual(["Nonexistent Card"]);
    expect(await listDecks("alice")).toHaveLength(0);

    const created = await importFor("alice", "1 Sol Ring\n1 Nonexistent Card", true);
    expect(created.deckId).toBeDefined();
    const d = await getDeck("alice", created.deckId!);
    expect(d!.entries.map((e) => e.name)).toEqual(["Sol Ring"]);
  });

  it("merges lines that resolve to the same card", async () => {
    mockCards([sf("Fire // Ice", "fire-ice")]);
    const { deckId } = await importFor("alice", "1 Fire // Ice\n2 Fire // Ice\n1 fire // ice");
    const rows = await db.select().from(deckCard).where(eq(deckCard.deckId, deckId!));
    expect(rows).toHaveLength(1);
    expect(rows[0].quantity).toBe(4);
  });

  it("keeps other users' decks private", async () => {
    mockCards([sf("Sol Ring"), sf("Arcane Signet")]);
    const { deckId } = await importFor("alice", "1 Sol Ring\n1 Arcane Signet");
    const id = deckId!;

    expect(await getDeck("bob", id)).toBeNull();
    expect(await listDecks("bob")).toHaveLength(0);

    await renameDeck("bob", id, "Hacked");
    await deleteDeck("bob", id);
    await expect(setCommander("bob", id, "or-Sol Ring", true)).rejects.toThrow("Deck not found.");

    const d = await getDeck("alice", id);
    expect(d).not.toBeNull();
    expect(d!.name).toBe("Test");
    expect(d!.entries.some((e) => e.isCommander)).toBe(false);

    // The owner can still do all of it.
    await setCommander("alice", id, "or-Sol Ring", true);
    expect((await getDeck("alice", id))!.entries.find((e) => e.name === "Sol Ring")!.isCommander).toBe(true);
    await renameDeck("alice", id, "Renamed");
    expect((await getDeck("alice", id))!.name).toBe("Renamed");
    await deleteDeck("alice", id);
    expect(await db.select().from(deck).where(eq(deck.id, id))).toHaveLength(0);
  });
});
