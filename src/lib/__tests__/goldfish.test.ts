import { describe, expect, it } from "vitest";

import type { DeckEntry } from "../deck-types";
import { newGame, reduce, zoneOf, type GameState } from "../goldfish/engine";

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

describe("goldfish engine", () => {
  it("deals 7, keeps the commander in the command zone, and is deterministic", () => {
    const a = newGame(deck, 42);
    const b = newGame(deck, 42);
    expect(a.zones.hand).toHaveLength(7);
    expect(a.zones.command).toHaveLength(1);
    expect(a.zones.library).toHaveLength(92);
    expect(a.zones.hand).toEqual(b.zones.hand);
    expect(newGame(deck, 43).zones.library).not.toEqual(a.zones.library);
  });

  it("applies the free mulligan, then London bottoming", () => {
    let s = newGame(deck, 1);
    s = reduce(s, { type: "mulligan" });
    s = reduce(s, { type: "keep" });
    expect(s.phase).toBe("playing"); // first mulligan is free
    expect(s.zones.hand).toHaveLength(8); // 7 + turn-1 draw

    s = newGame(deck, 1);
    s = reduce(reduce(reduce(s, { type: "mulligan" }), { type: "mulligan" }), { type: "keep" });
    expect(s.phase).toBe("bottoming");
    expect(s.toBottom).toBe(1);
    const card = s.zones.hand[0];
    s = reduce(s, { type: "bottom", iid: card });
    expect(s.phase).toBe("playing");
    expect(s.zones.library.at(-1)).toBe(card);
    expect(total(s)).toBe(100);
  });

  it("tracks land drops, tapping, turns and commander tax", () => {
    let s = reduce(newGame(deck, 7), { type: "keep" });
    const land = s.zones.hand.find((i) => s.cards[i].isLand) ?? s.zones.library.find((i) => s.cards[i].isLand)!;
    if (zoneOf(s, land) === "library") s = reduce(s, { type: "move", iid: land, to: "hand" });
    s = reduce(s, { type: "move", iid: land, to: "battlefield" });
    expect(s.landsPlayed).toBe(1);
    s = reduce(s, { type: "toggle-tap", iid: land });
    expect(s.cards[land].tapped).toBe(true);

    const hand = s.zones.hand.length;
    s = reduce(s, { type: "next-turn" });
    expect(s.turn).toBe(2);
    expect(s.landsPlayed).toBe(0);
    expect(s.cards[land].tapped).toBe(false);
    expect(s.zones.hand).toHaveLength(hand + 1);

    const cmdr = s.zones.command[0];
    s = reduce(s, { type: "move", iid: cmdr, to: "battlefield" });
    s = reduce(s, { type: "move", iid: cmdr, to: "command" });
    s = reduce(s, { type: "move", iid: cmdr, to: "battlefield" });
    expect(s.commanderCasts[cmdr]).toBe(2);
    expect(s.log.at(-1)?.text).toContain("+2 tax");
    expect(total(s)).toBe(100);
  });
});
