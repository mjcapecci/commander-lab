import { beforeAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { card, deck, deckCard } from "@/db/schema";
import { createTestDb, seedUsers } from "@/test/db";

import { getDeck, getSharedDeck, shareDeck, stopSharingDeck } from "../decks";
import { generateShareToken, isShareToken, SHARE_TOKEN_LENGTH } from "../share-token";

describe("share tokens", () => {
  it("are 32 base64url characters (192 bits) and unique", () => {
    const tokens = new Set(Array.from({ length: 200 }, generateShareToken));
    expect(tokens.size).toBe(200);
    for (const t of tokens) {
      expect(t).toHaveLength(SHARE_TOKEN_LENGTH);
      expect(isShareToken(t)).toBe(true);
    }
  });

  it("come from node:crypto randomBytes of at least 16 bytes", async () => {
    vi.resetModules();
    const randomBytes = vi.fn((...args: [number]) => Buffer.alloc(args[0], 7));
    vi.doMock("node:crypto", () => ({ randomBytes }));
    const mod = await import("../share-token");
    expect(mod.generateShareToken()).toHaveLength(SHARE_TOKEN_LENGTH);
    expect(randomBytes.mock.calls[0][0]).toBeGreaterThanOrEqual(16);
    vi.doUnmock("node:crypto");
  });

  it("rejects malformed tokens", () => {
    expect(isShareToken("short")).toBe(false);
    expect(isShareToken("x".repeat(31) + "!")).toBe(false);
  });
});

describe("shared decks", () => {
  let deckId: string;

  beforeAll(async () => {
    await seedUsers(await createTestDb(), "alice", "bob");
    await db.insert(card).values({
      oracleId: "or-sol",
      scryfallId: "sf-sol",
      name: "Sol Ring",
      nameKey: "sol ring",
      frontNameKey: "sol ring",
      layout: "normal",
      typeLine: "Artifact",
      cmc: 1,
    });
    const [d] = await db.insert(deck).values({ userId: "alice", name: "Shared" }).returning({ id: deck.id });
    deckId = d.id;
    await db.insert(deckCard).values({ deckId, oracleId: "or-sol", quantity: 1, isCommander: false });
  });

  it("returns null for unknown tokens", async () => {
    expect(await getSharedDeck(generateShareToken())).toBeNull();
    expect(await getSharedDeck("nope")).toBeNull();
  });

  it("is not shared by default", async () => {
    expect((await getDeck("alice", deckId))?.shareToken).toBeNull();
  });

  it("only the owner can share", async () => {
    expect(await shareDeck("bob", deckId)).toBeNull();
    expect((await getDeck("alice", deckId))?.shareToken).toBeNull();
    await stopSharingDeck("bob", deckId);
  });

  it("shares, keeps the link stable, and never returns user fields", async () => {
    const token = await shareDeck("alice", deckId);
    expect(token && isShareToken(token)).toBe(true);
    expect(await shareDeck("alice", deckId)).toBe(token);

    const shared = await getSharedDeck(token!);
    expect(shared?.name).toBe("Shared");
    expect(shared?.entries.map((e) => e.name)).toEqual(["Sol Ring"]);
    expect(Object.keys(shared!).sort()).toEqual(["entries", "name"]);
    const json = JSON.stringify(shared);
    for (const leak of ["alice", "alice@x.test", "userId", "user_id", deckId]) expect(json).not.toContain(leak);
  });

  it("revoking 404s the old link and a new share makes a new token", async () => {
    const old = (await getDeck("alice", deckId))!.shareToken!;
    await stopSharingDeck("bob", deckId);
    expect(await getSharedDeck(old)).not.toBeNull();
    await stopSharingDeck("alice", deckId);
    expect(await getSharedDeck(old)).toBeNull();
    const next = await shareDeck("alice", deckId);
    expect(next).not.toBe(old);
    expect(await getSharedDeck(old)).toBeNull();
    expect(await getSharedDeck(next!)).not.toBeNull();
  });
});
