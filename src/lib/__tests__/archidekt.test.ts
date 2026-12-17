import { describe, expect, it, vi } from "vitest";

import { archidektToDeck, importFromLink, MOXFIELD_MESSAGE, parseDeckLink } from "../decklist/archidekt";
import { parseDecklist } from "../decklist/parse";
// Recorded from GET https://archidekt.com/api/decks/1/ (trimmed of unused bulk fields).
import fixture from "./fixtures/archidekt-deck.json";
// Recorded 404 body for a missing deck.
import notFoundBody from "./fixtures/archidekt-404.json";

const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init);
const asFetch = (f: unknown) => f as typeof fetch;

describe("parseDeckLink", () => {
  it("extracts the id from archidekt hosts only", () => {
    expect(parseDeckLink("https://archidekt.com/decks/1234567/goblin-rush")).toEqual({ site: "archidekt", id: 1234567 });
    expect(parseDeckLink("www.archidekt.com/decks/42")).toEqual({ site: "archidekt", id: 42 });
    expect(parseDeckLink("https://archidekt.com.evil.com/decks/42")).toBeNull();
    expect(parseDeckLink("https://evil.com/archidekt.com/decks/42")).toBeNull();
    expect(parseDeckLink("https://archidekt.com@evil.com/decks/42")).toBeNull();
    expect(parseDeckLink("https://archidekt.com/decks/abc")).toBeNull();
    expect(parseDeckLink("https://archidekt.com/")).toBeNull();
    expect(parseDeckLink("1 Sol Ring")).toBeNull();
  });
  it("recognises moxfield", () => {
    expect(parseDeckLink("https://www.moxfield.com/decks/abc123")).toEqual({ site: "moxfield" });
  });
});

describe("archidektToDeck", () => {
  it("maps a recorded deck, including cards with null categories", () => {
    const { name, text } = archidektToDeck(fixture);
    expect(name).toBe("Fun With Fungus");
    const parsed = parseDecklist(text);
    expect(parsed.cards.filter((c) => c.isCommander).map((c) => c.name)).toEqual(["Thelon of Havenwood"]);
    const names = parsed.cards.map((c) => c.name);
    expect(names).toContain("Mana Crypt");
    expect(names).toContain("Westvale Abbey // Ormendahl, Profane Prince");
    expect(parsed.cards.reduce((n, c) => n + c.quantity, 0)).toBe(fixture.cards.reduce((n, c) => n + c.quantity, 0));
  });
  it("skips maybeboard, sideboard and excluded categories (synthetic cards added to the recording)", () => {
    const extra = (name: string, categories: string[]) => ({
      ...fixture.cards[1],
      categories,
      card: { ...fixture.cards[1].card, oracleCard: { ...fixture.cards[1].card.oracleCard, name } },
    });
    const deck = {
      ...fixture,
      categories: [...fixture.categories, { name: "Ideas", includedInDeck: false, includedInPrice: true, isPremier: false }],
      cards: [
        ...fixture.cards,
        extra("Synthetic Maybe", ["Maybeboard"]),
        extra("Synthetic Side", ["Sideboard"]),
        extra("Synthetic Idea", ["Ideas"]),
      ],
    };
    const names = parseDecklist(archidektToDeck(deck).text).cards.map((c) => c.name);
    expect(names).toContain("Mana Crypt");
    for (const n of ["Synthetic Maybe", "Synthetic Side", "Synthetic Idea"]) expect(names).not.toContain(n);
  });
  it("rejects malformed responses", () => {
    expect(() => archidektToDeck({ cards: "nope" })).toThrow(/couldn't read/);
  });
});

describe("importFromLink", () => {
  it("fetches only the fixed API URL, without following redirects", async () => {
    const f = vi.fn().mockResolvedValue(json(fixture));
    await importFromLink("https://archidekt.com/decks/1234567/goblin-rush?x=http://evil", asFetch(f));
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toBe("https://archidekt.com/api/decks/1234567/");
    expect(f.mock.calls[0][1].redirect).toBe("manual");
  });
  it("shows the Moxfield message and does not fetch", async () => {
    const f = vi.fn();
    await expect(importFromLink("https://moxfield.com/decks/abc", asFetch(f))).rejects.toThrow(MOXFIELD_MESSAGE);
    expect(f).not.toHaveBeenCalled();
  });
  it("gives a plain error for private, missing and redirected decks", async () => {
    const responses = [
      () => new Response("", { status: 404 }),
      () => new Response("", { status: 403 }),
      () => new Response("", { status: 302, headers: { location: "https://evil.com" } }),
    ];
    for (const make of responses) {
      const f = vi.fn().mockResolvedValue(make());
      await expect(importFromLink("archidekt.com/decks/9", asFetch(f))).rejects.toThrow(/private or deleted/);
    }
  });
  it("treats the recorded 404 body as a missing deck", async () => {
    const f = vi.fn().mockResolvedValue(json(notFoundBody, { status: 404 }));
    await expect(importFromLink("archidekt.com/decks/999999999", asFetch(f))).rejects.toThrow(/private or deleted/);
  });
  it("rejects oversized responses", async () => {
    const f = vi.fn().mockResolvedValue(new Response("x".repeat(2 * 1024 * 1024 + 10)));
    await expect(importFromLink("archidekt.com/decks/9", asFetch(f))).rejects.toThrow(/too large/);
  });
  it("rejects non-archidekt text", async () => {
    await expect(importFromLink("hello")).rejects.toThrow(/Archidekt deck link/);
  });
});
