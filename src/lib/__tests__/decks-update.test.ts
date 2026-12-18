import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { deck, deckCard, goldfishGame } from "@/db/schema";
import { createTestDb, seedUsers } from "@/test/db";

import { applyDeckUpdate, getDeck, importDeck, previewDeckUpdate, saveAiAnalysis, setCardRoles } from "../decks";
import { exportDecklist } from "../decklist/export";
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

const CARDS = ["Sol Ring", "Arcane Signet", "Mind Stone", "Krenko, Mob Boss"].map(sf);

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

describe("updating a deck from a new list", () => {
  let deckId: string;

  beforeAll(async () => {
    await seedUsers(await createTestDb(), "alice", "bob");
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
    ({ deckId } = (await importDeck({
      userId: "alice",
      name: "My deck",
      text: "Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring\n1 Mind Stone",
      allowMissing: false,
    })) as { deckId: string });
    await db.insert(goldfishGame).values({
      userId: "alice",
      deckId,
      mulligans: 0,
      turns: 1,
      landsByTurn: [1],
      castsByTurn: [0],
      commanderCasts: [],
    });
    await setCardRoles("alice", deckId, "or-Sol Ring", ["ramp"]);
    await setCardRoles("alice", deckId, "or-Mind Stone", ["draw"]);
    await saveAiAnalysis("alice", deckId, analysis);
    await new Promise((r) => setTimeout(r, 5));
  });

  const NEW_LIST = "Commander\n1 Krenko, Mob Boss\n\nDeck\n2 Sol Ring\n1 Arcane Signet";

  it("previews without changing anything", async () => {
    const { diff } = await previewDeckUpdate("alice", deckId, NEW_LIST);
    expect(diff.added.map((r) => r.name)).toEqual(["Arcane Signet"]);
    expect(diff.removed.map((r) => r.name)).toEqual(["Mind Stone"]);
    expect(diff.quantityChanged).toHaveLength(1);
    expect((await getDeck("alice", deckId))!.entries).toHaveLength(3);
  });

  it("stops when cards are missing unless allowed", async () => {
    const text = `${NEW_LIST}\n1 Not A Card`;
    const preview = await previewDeckUpdate("alice", deckId, text);
    expect(preview.resolution.notFound).toEqual(["Not A Card"]);
    const result = await applyDeckUpdate({ userId: "alice", deckId, text, allowMissing: false });
    expect(result.applied).toBe(false);
    expect((await getDeck("alice", deckId))!.entries).toHaveLength(3);
  });

  it("applies in place, keeping the deck, games and role overrides", async () => {
    const result = await applyDeckUpdate({ userId: "alice", deckId, text: NEW_LIST, allowMissing: false });
    expect(result.applied).toBe(true);
    const d = (await getDeck("alice", deckId))!;
    expect(d.id).toBe(deckId);
    expect(d.name).toBe("My deck");
    expect(Object.fromEntries(d.entries.map((e) => [e.name, e.quantity]))).toEqual({
      "Krenko, Mob Boss": 1,
      "Sol Ring": 2,
      "Arcane Signet": 1,
    });
    // Quantity-only change keeps the override.
    expect(d.entries.find((e) => e.name === "Sol Ring")!.roleOverride).toEqual(["ramp"]);
    expect(d.aiStale).toBe(true);
    expect(await db.select().from(goldfishGame).where(eq(goldfishGame.deckId, deckId))).toHaveLength(1);
    // The removed card's override went with it.
    expect(
      await db.select().from(deckCard).where(and(eq(deckCard.deckId, deckId), eq(deckCard.oracleId, "or-Mind Stone"))),
    ).toHaveLength(0);
  });

  it("applies commander changes", async () => {
    await applyDeckUpdate({
      userId: "alice",
      deckId,
      text: "Commander\n1 Sol Ring\n\nDeck\n2 Sol Ring\n1 Arcane Signet\n1 Krenko, Mob Boss",
      allowMissing: false,
    });
    const d = (await getDeck("alice", deckId))!;
    expect(d.entries.filter((e) => e.isCommander).map((e) => e.name)).toEqual(["Sol Ring"]);
    expect(d.entries.find((e) => e.name === "Sol Ring")!.quantity).toBe(3);
  });

  it("leaves the analysis fresh when nothing changed", async () => {
    await saveAiAnalysis("alice", deckId, analysis);
    await new Promise((r) => setTimeout(r, 5));
    const text = "Commander\n1 Sol Ring\n\nDeck\n2 Sol Ring\n1 Arcane Signet\n1 Krenko, Mob Boss";
    const result = await applyDeckUpdate({ userId: "alice", deckId, text, allowMissing: false });
    expect(result.diff.hasChanges).toBe(false);
    expect((await getDeck("alice", deckId))!.aiStale).toBe(false);
  });

  const commanders = async () =>
    (await getDeck("alice", deckId))!.entries.filter((e) => e.isCommander).map((e) => e.name);

  it("keeps the commander when the new list has no commander information", async () => {
    const text = "3 Sol Ring\n1 Arcane Signet\n1 Krenko, Mob Boss";
    expect((await previewDeckUpdate("alice", deckId, text)).diff.hasChanges).toBe(false);
    const result = await applyDeckUpdate({ userId: "alice", deckId, text, allowMissing: false });
    expect(result.diff.hasChanges).toBe(false);
    expect(await commanders()).toEqual(["Sol Ring"]);
  });

  it("keeps the commander when re-pasting an MTGO export", async () => {
    const entries = (await getDeck("alice", deckId))!.entries;
    const text = exportDecklist(entries, "mtgo");
    const result = await applyDeckUpdate({ userId: "alice", deckId, text, allowMissing: false });
    expect(result.diff.hasChanges).toBe(false);
    expect(await commanders()).toEqual(["Sol Ring"]);
  });

  it("changes the commander when the new list marks a different one", async () => {
    const text = "Commander\n1 Krenko, Mob Boss\n\nDeck\n3 Sol Ring\n1 Arcane Signet";
    const { diff } = await previewDeckUpdate("alice", deckId, text);
    expect(diff.commanderAdded.map((r) => r.name)).toEqual(["Krenko, Mob Boss"]);
    expect(diff.commanderRemoved.map((r) => r.name)).toEqual(["Sol Ring"]);
    await applyDeckUpdate({ userId: "alice", deckId, text, allowMissing: false });
    expect(await commanders()).toEqual(["Krenko, Mob Boss"]);
  });

  it("shows a commander as removed when a list without commander info drops it", async () => {
    const text = "3 Sol Ring\n1 Arcane Signet";
    const { diff } = await previewDeckUpdate("alice", deckId, text);
    expect(diff.removed.map((r) => r.name)).toEqual(["Krenko, Mob Boss"]);
    expect(diff.commanderRemoved.map((r) => r.name)).toEqual(["Krenko, Mob Boss"]);
    expect(diff.commanderAdded).toEqual([]);
  });

  it("rejects other users and empty lists", async () => {
    await expect(previewDeckUpdate("bob", deckId, NEW_LIST)).rejects.toThrow("Deck not found.");
    await expect(applyDeckUpdate({ userId: "bob", deckId, text: NEW_LIST, allowMissing: true })).rejects.toThrow(
      "Deck not found.",
    );
    await expect(previewDeckUpdate("alice", deckId, "1 Not A Card")).rejects.toThrow(UserError);
    expect((await db.select().from(deck).where(eq(deck.id, deckId)))[0].userId).toBe("alice");
  });
});
