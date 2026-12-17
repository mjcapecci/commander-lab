import { describe, expect, it } from "vitest";

import type { DeckEntry } from "../deck-types";
import { groupTokens, newGame, reduce, TOKEN_PRESETS, zoneOf, type GameState } from "../goldfish/engine";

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

describe("goldfish tokens and counters", () => {
  const playing = () => reduce(newGame(deck, 7), { type: "keep" });
  const goblin = TOKEN_PRESETS.find((t) => t.name === "Goblin")!;

  it("creates tokens on the battlefield, grouped, and logs it", () => {
    const s = reduce(playing(), { type: "create-token", token: goblin, quantity: 5 });
    const tokens = s.zones.battlefield.filter((i) => s.cards[i].isToken);
    expect(tokens).toHaveLength(5);
    expect(new Set(tokens).size).toBe(5);
    expect(s.log.at(-1)?.text).toBe("Created 5 Goblin 1/1 tokens.");
    expect(groupTokens(s)).toHaveLength(1);
    expect(groupTokens(s)[0].iids).toHaveLength(5);
  });

  it("clamps quantity to 100 and ignores empty names", () => {
    const s = reduce(playing(), { type: "create-token", token: goblin, quantity: 5000 });
    expect(groupTokens(s)[0].iids).toHaveLength(100);
    const base = playing();
    expect(reduce(base, { type: "create-token", token: { name: "  ", typeLine: "x" }, quantity: 1 })).toBe(base);
  });

  it("has presets for the common tokens", () => {
    expect(TOKEN_PRESETS.map((t) => t.name)).toEqual(["Treasure", "Clue", "Food", "Gold", "Goblin", "Soldier", "Zombie", "Saproling"]);
  });

  it("taps one at a time or all at once", () => {
    let s = reduce(playing(), { type: "create-token", token: goblin, quantity: 3 });
    const [a, b, c] = groupTokens(s)[0].iids;
    s = reduce(s, { type: "toggle-tap", iid: a });
    expect(groupTokens(s)[0].tapped).toBe(1);
    s = reduce(s, { type: "set-tapped", iids: [a, b, c], tapped: true });
    expect(groupTokens(s)[0].tapped).toBe(3);
    s = reduce(s, { type: "next-turn" });
    expect(groupTokens(s)[0].tapped).toBe(0);
  });

  it("removes a token that leaves the battlefield, with a log line", () => {
    let s = playing();
    for (const to of ["graveyard", "exile", "hand"] as const) {
      s = reduce(s, { type: "create-token", token: goblin, quantity: 1 });
      const a = s.zones.battlefield.at(-1)!;
      const before = total(s);
      s = reduce(s, { type: "move", iid: a, to });
      expect(s.cards[a]).toBeUndefined();
      expect(zoneOf(s, a)).toBeUndefined();
      expect(total(s)).toBe(before - 1);
      expect(s.log.at(-1)?.text).toContain("ceased to exist");
      expect(s.zones.graveyard.concat(s.zones.exile, s.zones.hand).some((i) => s.cards[i].isToken)).toBe(false);
    }
  });

  it("never reuses a token id after one is removed", () => {
    let s = reduce(playing(), { type: "create-token", token: goblin, quantity: 2 });
    const [a] = groupTokens(s)[0].iids;
    s = reduce(s, { type: "move", iid: a, to: "graveyard" });
    s = reduce(s, { type: "create-token", token: goblin, quantity: 1 });
    expect(new Set(s.zones.battlefield).size).toBe(s.zones.battlefield.length);
  });

  it("adds counters, splits groups, and clears them when the card leaves", () => {
    let s = playing();
    const bear = s.zones.hand.find((i) => !s.cards[i].isLand)!;
    s = reduce(s, { type: "move", iid: bear, to: "battlefield" });
    s = reduce(s, { type: "counter", iid: bear, kind: "plus", delta: 2 });
    s = reduce(s, { type: "counter", iid: bear, kind: "generic", delta: 1 });
    expect(s.cards[bear].plusCounters).toBe(2);
    expect(s.cards[bear].counters).toBe(1);
    s = reduce(s, { type: "counter", iid: bear, kind: "generic", delta: -5 });
    expect(s.cards[bear].counters).toBe(0);
    s = reduce(s, { type: "move", iid: bear, to: "graveyard" });
    expect(s.cards[bear].plusCounters).toBe(0);
    s = reduce(s, { type: "move", iid: bear, to: "battlefield" });
    expect(s.cards[bear].plusCounters).toBe(0);

    s = reduce(s, { type: "create-token", token: goblin, quantity: 3 });
    const [t] = groupTokens(s)[0].iids;
    s = reduce(s, { type: "counter", iid: t, kind: "plus", delta: 1 });
    expect(groupTokens(s)).toHaveLength(2);
  });

  it("ignores counters on cards that aren't on the battlefield", () => {
    const s = playing();
    const inHand = s.zones.hand[0];
    expect(reduce(s, { type: "counter", iid: inHand, kind: "plus", delta: 1 })).toBe(s);
  });

  it("is pure, so undo (restoring the previous state) brings back the exact table", () => {
    const history = [playing()];
    const apply = (a: Parameters<typeof reduce>[1]) => history.push(reduce(history.at(-1)!, a));
    const snapshot = JSON.stringify(history[0]);
    apply({ type: "create-token", token: goblin, quantity: 4 });
    const [a] = groupTokens(history.at(-1)!)[0].iids;
    apply({ type: "counter", iid: a, kind: "plus", delta: 1 });
    apply({ type: "move", iid: a, to: "graveyard" });
    const afterRemoval = JSON.stringify(history.at(-1));
    expect(history.at(-1)!.cards[a]).toBeUndefined();

    history.pop(); // undo the removal: token and its counter are back
    expect(history.at(-1)!.cards[a].plusCounters).toBe(1);
    expect(zoneOf(history.at(-1)!, a)).toBe("battlefield");
    history.pop();
    history.pop(); // undo creation
    expect(JSON.stringify(history.at(-1))).toBe(snapshot);
    expect(afterRemoval).not.toBe(snapshot);
  });
});
