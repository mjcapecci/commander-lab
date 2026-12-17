import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { card, deck, deckCard } from "@/db/schema";
import { createTestDb, seedUsers } from "@/test/db";

import { addCard, getDeck, importDeck, removeCard, saveAiAnalysis, setCardQuantity, setCardRoles } from "../decks";
import { UserError } from "../errors";

const sf = (name: string) => ({
  id: `sf-${name}`,
  oracle_id: `or-${name}`,
  name,
  layout: "normal",
  cmc: 1,
  type_line: "Artifact",
  color_identity: [] as string[],
});

const CARDS = [sf("Sol Ring"), sf("Arcane Signet"), sf("Mind Stone")];

function mockScryfall() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (!String(url).endsWith("/cards/collection")) return new Response("{}", { status: 404 });
      const names = (JSON.parse(String(init?.body)).identifiers as { name: string }[]).map((i) => i.name);
      const lookup = (n: string) => CARDS.find((c) => c.name.toLowerCase() === n.toLowerCase());
      return Response.json({
        data: names.map(lookup).filter(Boolean),
        not_found: names.filter((n) => !lookup(n)).map((name) => ({ name })),
      });
    }),
  );
}

const analysis = {
  archetype: "x",
  gameplan: "x",
  winConditions: [],
  strengths: [],
  weaknesses: [],
  mulliganGuide: "x",
  earlyTurns: "x",
  keyCards: [],
  suggestions: [],
};

describe("editing a deck", () => {
  let deckId: string;

  beforeAll(async () => {
    await seedUsers(await createTestDb(), "alice", "bob");
    mockScryfall();
    ({ deckId } = (await importDeck({ userId: "alice", name: "Test", text: "1 Sol Ring", allowMissing: false })) as {
      deckId: string;
    });
  });
  afterEach(() => {
    mockScryfall();
  });

  const quantities = async () =>
    Object.fromEntries((await getDeck("alice", deckId))!.entries.map((e) => [e.name, e.quantity]));

  it("adds a new card and increases the quantity of one already there", async () => {
    await addCard("alice", deckId, "arcane signet");
    expect(await quantities()).toEqual({ "Sol Ring": 1, "Arcane Signet": 1 });
    await addCard("alice", deckId, "Arcane Signet");
    expect(await quantities()).toEqual({ "Sol Ring": 1, "Arcane Signet": 2 });
  });

  it("rejects unknown cards without changing the deck", async () => {
    await expect(addCard("alice", deckId, "Not A Real Card")).rejects.toThrow(UserError);
    expect(Object.keys(await quantities())).toHaveLength(2);
  });

  it("changes quantity within 1 to 99 and removes cards", async () => {
    await setCardQuantity("alice", deckId, "or-Sol Ring", 99);
    expect((await quantities())["Sol Ring"]).toBe(99);
    await expect(setCardQuantity("alice", deckId, "or-Sol Ring", 100)).rejects.toThrow(UserError);
    await expect(setCardQuantity("alice", deckId, "or-Sol Ring", 0)).rejects.toThrow(UserError);
    await expect(setCardQuantity("alice", deckId, "or-Sol Ring", 1.5)).rejects.toThrow(UserError);
    await expect(addCard("alice", deckId, "Sol Ring")).rejects.toThrow(/more than 99/);
    await expect(setCardQuantity("alice", deckId, "or-Missing", 2)).rejects.toThrow(UserError);

    await removeCard("alice", deckId, "or-Sol Ring");
    expect(await quantities()).toEqual({ "Arcane Signet": 2 });
    await expect(removeCard("alice", deckId, "or-Sol Ring")).rejects.toThrow(UserError);
  });

  it("holds at most 250 distinct cards", async () => {
    const rows = Array.from({ length: 249 }, (_, i) => ({
      ...sf(`Filler ${i}`),
      oracleId: `or-filler-${i}`,
    }));
    await db.insert(card).values(
      rows.map((r) => ({
        oracleId: r.oracleId,
        scryfallId: r.id,
        name: r.name,
        nameKey: r.name.toLowerCase(),
        frontNameKey: r.name.toLowerCase(),
        layout: "normal",
        typeLine: "Artifact",
      })),
    );
    await db.insert(deckCard).values(rows.map((r) => ({ deckId, oracleId: r.oracleId })));
    // 249 fillers + Arcane Signet = 250 distinct.
    await expect(addCard("alice", deckId, "Mind Stone")).rejects.toThrow(/at most 250/);
    // Adding another copy of a card already there is still fine.
    await addCard("alice", deckId, "Arcane Signet");
    await db.delete(deckCard).where(eq(deckCard.oracleId, "or-filler-0"));
    await addCard("alice", deckId, "Mind Stone");
  });

  it("keeps the AI analysis but marks it stale after a change", async () => {
    await saveAiAnalysis("alice", deckId, analysis);
    expect((await getDeck("alice", deckId))!.aiStale).toBe(false);
    await new Promise((r) => setTimeout(r, 5));
    await setCardQuantity("alice", deckId, "or-Arcane Signet", 1);
    const d = (await getDeck("alice", deckId))!;
    expect(d.aiAnalysis).toEqual(analysis);
    expect(d.aiStale).toBe(true);
    await new Promise((r) => setTimeout(r, 5));
    await saveAiAnalysis("alice", deckId, analysis);
    expect((await getDeck("alice", deckId))!.aiStale).toBe(false);
  });

  it("overrides a card's roles and resets them to detected", async () => {
    const roles = async () => (await getDeck("alice", deckId))!.entries.find((e) => e.name === "Arcane Signet")!.roleOverride;
    expect(await roles()).toBeNull();
    await setCardRoles("alice", deckId, "or-Arcane Signet", ["draw", "ramp", "nope"]);
    expect(await roles()).toEqual(["ramp", "draw"]);
    await setCardRoles("alice", deckId, "or-Arcane Signet", []);
    expect(await roles()).toEqual([]);
    await setCardRoles("alice", deckId, "or-Arcane Signet", null);
    expect(await roles()).toBeNull();
    await expect(setCardRoles("alice", deckId, "or-Missing", ["ramp"])).rejects.toThrow(UserError);
    await expect(setCardRoles("bob", deckId, "or-Arcane Signet", ["ramp"])).rejects.toThrow("Deck not found.");
    expect(await roles()).toBeNull();
  });

  it("refuses edits to other users' decks", async () => {
    const before = await db.select().from(deckCard).where(eq(deckCard.deckId, deckId));
    await expect(addCard("bob", deckId, "Sol Ring")).rejects.toThrow("Deck not found.");
    await expect(setCardQuantity("bob", deckId, "or-Arcane Signet", 5)).rejects.toThrow("Deck not found.");
    await expect(removeCard("bob", deckId, "or-Arcane Signet")).rejects.toThrow("Deck not found.");
    expect(await db.select().from(deckCard).where(eq(deckCard.deckId, deckId))).toEqual(before);
    expect((await db.select().from(deck).where(eq(deck.id, deckId)))[0].userId).toBe("alice");
  });
});
