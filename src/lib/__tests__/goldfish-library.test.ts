import { describe, expect, it } from "vitest";

import type { DeckEntry } from "../deck-types";
import { newGame, reduce, type GameState } from "../goldfish/engine";

const deck: DeckEntry[] = [
  { name: "Commander", isCommander: true, quantity: 1, typeLine: "Legendary Creature" },
  { name: "Forest", isCommander: false, quantity: 40, typeLine: "Basic Land — Forest" },
  { name: "Bear", isCommander: false, quantity: 59, typeLine: "Creature — Bear" },
].map((e) => ({
  oracleId: e.name,
  manaCost: null,
  cmc: 0,
  oracleText: null,
  colorIdentity: [],
  producedMana: [],
  keywords: [],
  imageNormal: null,
  backImageNormal: null,
  commanderLegal: true,
  priceUsd: null,
  ...e,
}));

const total = (s: GameState) => Object.values(s.zones).reduce((n, z) => n + z.length, 0);
const playing = () => reduce(newGame(deck, 7), { type: "keep" });

describe("goldfish library tools", () => {
  it("scry reorders the top, bottoms cards and logs once", () => {
    const s = playing();
    const [a, b, c] = s.zones.library.slice(0, 3);
    const rest = s.zones.library.slice(3);
    const r = reduce(s, { type: "look", kind: "scry", top: [c, a], bottom: [b], graveyard: [] });
    expect(r.zones.library).toEqual([c, a, ...rest, b]);
    expect(r.log).toHaveLength(s.log.length + 1);
    expect(r.log.at(-1)!.text).toContain("Scried 3");
  });

  it("surveil can put cards into the graveyard; scry cannot", () => {
    const s = playing();
    const [a, b] = s.zones.library.slice(0, 2);
    const r = reduce(s, { type: "look", kind: "surveil", top: [b], bottom: [], graveyard: [a] });
    expect(r.zones.graveyard).toEqual([a]);
    expect(r.zones.library[0]).toBe(b);
    expect(total(r)).toBe(total(s));
    expect(reduce(s, { type: "look", kind: "scry", top: [b], bottom: [], graveyard: [a] })).toBe(s);
  });

  it("rejects looks that are not exactly the top cards", () => {
    const s = playing();
    const [a, , c] = s.zones.library.slice(0, 3);
    expect(reduce(s, { type: "look", kind: "scry", top: [a, c], bottom: [], graveyard: [] })).toBe(s);
    expect(reduce(s, { type: "look", kind: "scry", top: [a, a], bottom: [], graveyard: [] })).toBe(s);
    expect(reduce(s, { type: "look", kind: "scry", top: [], bottom: [], graveyard: [] })).toBe(s);
  });

  it("rejects a look larger than the library and handles a tiny library", () => {
    const s = playing();
    const lib = s.zones.library;
    const small: GameState = { ...s, zones: { ...s.zones, library: lib.slice(0, 2) } };
    const [a, b, c] = lib;
    expect(reduce(small, { type: "look", kind: "scry", top: [a, b, c], bottom: [], graveyard: [] })).toBe(small);
    const r = reduce(small, { type: "look", kind: "scry", top: [b], bottom: [a], graveyard: [] });
    expect(r.zones.library).toEqual([b, a]);
  });

  it("search moves the chosen card and shuffles deterministically", () => {
    const s = playing();
    const target = s.zones.library[10];
    const r = reduce(s, { type: "search", iid: target, to: "hand" });
    expect(r.zones.hand).toContain(target);
    expect(r.zones.library).not.toContain(target);
    expect(r.zones.library).toHaveLength(s.zones.library.length - 1);
    expect(r.zones.library).not.toEqual(s.zones.library.filter((i) => i !== target));
    expect(reduce(s, { type: "search", iid: target, to: "hand" })).toEqual(r);
    expect(r.log.at(-1)!.text).toContain("shuffled");
    const bf = reduce(s, { type: "search", iid: target, to: "battlefield" });
    expect(bf.zones.battlefield).toContain(target);
    expect(bf.landsPlayed).toBe(s.landsPlayed);
  });

  it("search ignores cards that are not in the library", () => {
    const s = playing();
    expect(reduce(s, { type: "search", iid: s.zones.hand[0], to: "hand" })).toBe(s);
  });

  it("mana pool adds, clamps at zero and empties on the next turn", () => {
    let s = playing();
    s = reduce(s, { type: "pool", color: "G", delta: 3 });
    s = reduce(s, { type: "pool", color: "W", delta: -1 });
    expect(s.pool).toMatchObject({ G: 3, W: 0 });
    s = reduce(s, { type: "next-turn" });
    expect(Object.values(s.pool).every((n) => n === 0)).toBe(true);
    s = reduce(s, { type: "pool", color: "C", delta: 2 });
    expect(reduce(s, { type: "empty-pool" }).pool.C).toBe(0);
  });

  it("only commanders can go to the command zone", () => {
    const s = playing();
    expect(reduce(s, { type: "move", iid: s.zones.hand[0], to: "command" })).toBe(s);
  });
});
