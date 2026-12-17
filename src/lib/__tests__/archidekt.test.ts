import { describe, expect, it, vi } from "vitest";

import { archidektToDeck, importFromLink, MOXFIELD_MESSAGE, parseDeckLink } from "../decklist/archidekt";
import { parseDecklist } from "../decklist/parse";
import fixture from "./fixtures/archidekt-deck.json";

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
  it("maps categories to sections", () => {
    const { name, text } = archidektToDeck(fixture);
    expect(name).toBe("Goblin Rush");
    const parsed = parseDecklist(text);
    expect(parsed.cards.filter((c) => c.isCommander).map((c) => c.name)).toEqual(["Krenko, Mob Boss"]);
    const names = parsed.cards.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["Sol Ring", "Mountain", "Goblin Matron"]));
    for (const skipped of ["Mana Crypt", "Pyroblast", "Goblin Chieftain"]) expect(names).not.toContain(skipped);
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
  it("rejects oversized responses", async () => {
    const f = vi.fn().mockResolvedValue(new Response("x".repeat(2 * 1024 * 1024 + 10)));
    await expect(importFromLink("archidekt.com/decks/9", asFetch(f))).rejects.toThrow(/too large/);
  });
  it("rejects non-archidekt text", async () => {
    await expect(importFromLink("hello")).rejects.toThrow(/Archidekt deck link/);
  });
});
