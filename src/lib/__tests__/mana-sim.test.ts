import { describe, expect, it } from "vitest";

import type { DeckEntry } from "../deck-types";
import { DEFAULT_SETTINGS } from "../goldfish/engine";
import { manaProduced, simulateMana, type ManaSimResult } from "../mana-sim";

const card = (name: string, quantity: number, over: Partial<DeckEntry> = {}): DeckEntry => ({
  oracleId: name,
  name,
  quantity,
  isCommander: false,
  manaCost: null,
  cmc: 0,
  typeLine: "Creature — Bear",
  oracleText: null,
  colorIdentity: [],
  producedMana: [],
  keywords: [],
  imageNormal: null,
  backImageNormal: null,
  commanderLegal: true,
  priceUsd: null,
  ...over,
});

const forest = (n: number) => card("Forest", n, { typeLine: "Basic Land — Forest" });
const commander = (cmc: number) => card("Boss", 1, { isCommander: true, cmc, typeLine: "Legendary Creature" });
const src = (r: ManaSimResult, target: number, turn: number) =>
  r.sources.find((s) => s.target === target)!.byTurn.find((t) => t.turn === turn)!.p;
const cmd = (r: ManaSimResult, turn: number) => r.commander!.find((t) => t.turn === turn)!.p;

describe("simulateMana", () => {
  it("an all-land deck hits every land drop", () => {
    const r = simulateMana([forest(99), commander(4)]);
    for (const target of [3, 4, 5]) for (const turn of [3, 4, 5]) expect(src(r, target, turn)).toBe(target <= turn ? 1 : 0);
    expect(cmd(r, 2)).toBe(0);
    expect(cmd(r, 3)).toBe(0);
    expect(cmd(r, 4)).toBe(1);
    expect(cmd(r, 6)).toBe(1);
  });

  it("a deck with no lands never has mana", () => {
    const r = simulateMana([card("Bear", 99, { cmc: 2 }), commander(2)]);
    expect(src(r, 3, 5)).toBe(0);
    expect(cmd(r, 6)).toBe(0);
  });

  it("is deterministic per seed and differs between seeds", () => {
    const deck = [forest(37), card("Bear", 62, { cmc: 3 }), commander(4)];
    expect(simulateMana(deck, { seed: 5 })).toEqual(simulateMana(deck, { seed: 5 }));
    expect(simulateMana(deck, { seed: 5 })).not.toEqual(simulateMana(deck, { seed: 6 }));
  });

  it("follows the turn 1 draw setting", () => {
    // Needing all 3 lands by turn 3 is likelier with one extra card drawn.
    const deck = [forest(3), card("Bear", 37), commander(3)];
    const noDraw = { ...DEFAULT_SETTINGS, drawOnFirstTurn: false };
    const draws = cmd(simulateMana(deck), 3);
    const skips = cmd(simulateMana(deck, { settings: noDraw }), 3);
    expect(draws).toBeGreaterThan(skips);
    // With 7 lands and no draw the opener alone still gives a land each turn.
    expect(src(simulateMana([forest(7)], { games: 5, settings: noDraw }), 5, 5)).toBe(1);
  });

  it("casts ramp and counts the mana it makes", () => {
    // The whole 8-card deck is seen on turn 1. Turn 1: land, then Sol Ring (spend 1, make 2).
    const ring = card("Sol Ring", 1, { cmc: 1, typeLine: "Artifact", oracleText: "{T}: Add {C}{C}." });
    const r = simulateMana([forest(7), ring, commander(5)], { games: 20 });
    expect(src(r, 4, 3)).toBe(1); // 3 lands + 2
    expect(src(r, 5, 3)).toBe(1);
    expect(cmd(r, 2)).toBe(0); // 2 lands + 2 = 4
    expect(cmd(r, 3)).toBe(1);
  });

  it("creature ramp can't tap the turn it is cast", () => {
    const elf = card("Elf", 1, { cmc: 1, oracleText: "{T}: Add {G}." });
    // Whole 8-card deck is seen by turn 1 (7 + draw): lands and the elf.
    const r = simulateMana([forest(7), elf, commander(3)], { games: 20 });
    // T1: land, cast elf (1 source). T2: 2 lands + elf = 3 -> commander castable turn 2.
    expect(src(r, 3, 3)).toBe(1);
    expect(cmd(r, 2)).toBe(1);
  });

  it("ignores ramp that doesn't add mana unless the user tagged it", () => {
    const fetch = card("Wood Elves", 1, { cmc: 2, oracleText: "When this enters, search your library for a Forest card." });
    const r = simulateMana([forest(7), fetch, commander(3)], { games: 20 });
    expect(cmd(r, 2)).toBe(0);
  });

  it("uses role overrides", () => {
    const rock = card("Odd Rock", 1, { cmc: 0, typeLine: "Artifact", oracleText: "Whatever.", roleOverride: ["ramp"] });
    const ring = card("Sol Ring", 1, { cmc: 0, typeLine: "Artifact", oracleText: "{T}: Add {C}{C}.", roleOverride: [] });
    expect(cmd(simulateMana([rock, commander(1)], { games: 3 }), 2)).toBe(1);
    expect(cmd(simulateMana([ring, commander(1)], { games: 3 }), 2)).toBe(0);
  });

  it("has no commander result without a commander, and survives unknown mana values", () => {
    const odd = card("X", 1, { cmc: Number.NaN, typeLine: "Artifact", oracleText: "{T}: Add {C}." });
    const r = simulateMana([forest(8), odd]);
    expect(r.commander).toBeNull();
    expect(src(r, 3, 3)).toBe(1);
  });

  it("plays 2,000 games of a 100-card deck quickly", () => {
    const rock = card("Rock", 8, { cmc: 2, typeLine: "Artifact", oracleText: "{T}: Add {C}." });
    const deck = [forest(36), rock, card("Bear", 54, { cmc: 3 }), commander(4)];
    const t = performance.now();
    const r = simulateMana(deck);
    // The goal is under 200 ms; the bound is loose so slow CI machines don't flake.
    expect(performance.now() - t).toBeLessThan(1500);
    expect(r.games).toBe(2000);
    expect(src(r, 3, 3)).toBeGreaterThan(0.5);
  });
});

describe("manaProduced", () => {
  it("counts symbols after add, else 1", () => {
    expect(manaProduced("{T}: Add {C}{C}.")).toBe(2);
    expect(manaProduced("{T}: Add {G} or {R}.")).toBe(1);
    expect(manaProduced("{T}: Add one mana of any color.")).toBe(1);
    expect(manaProduced(null)).toBe(1);
  });
});
