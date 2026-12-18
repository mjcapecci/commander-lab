import { describe, expect, it } from "vitest";

import type { DeckEntry } from "../deck-types";
import { newGame, reduce, type GameState } from "../goldfish/engine";
import { computeGoldfishStats, GameSummarySchema, summarizeGame } from "../goldfish/summary";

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

function started(): GameState {
  return reduce(newGame(deck, 7), { type: "keep" });
}

/** Tutors a card of this name into hand, then plays it. */
function play(s: GameState, name: string): GameState {
  const iid = s.zones.library.find((i) => s.cards[i].name === name)!;
  const inHand = reduce(s, { type: "search", iid, to: "hand" });
  return reduce(inHand, { type: "move", iid, to: "battlefield" });
}

describe("summarizeGame", () => {
  it("is null before the game starts", () => {
    expect(summarizeGame(newGame(deck, 7))).toBeNull();
  });

  it("records lands at the end of each turn, casts per turn and the first commander cast", () => {
    let s = started();
    s = play(s, "Forest"); // turn 1: one land
    s = reduce(s, { type: "next-turn" });
    s = play(s, "Forest");
    s = play(s, "Bear");
    const cmd = s.zones.command[0];
    s = reduce(s, { type: "move", iid: cmd, to: "battlefield" }); // first cast, turn 2
    s = reduce(s, { type: "move", iid: cmd, to: "command" });
    s = reduce(s, { type: "next-turn" });
    s = reduce(s, { type: "next-turn" });
    s = reduce(s, { type: "move", iid: cmd, to: "battlefield" }); // recast on turn 4

    const sum = summarizeGame(s)!;
    expect(sum.turns).toBe(4);
    expect(sum.landsByTurn).toEqual([1, 2, 2, 2]);
    expect(sum.castsByTurn).toEqual([0, 2, 0, 1]);
    expect(sum.commanderCasts).toEqual([{ name: "Commander", turn: 2 }]);
    expect(sum.mulligans).toBe(0);
    expect(GameSummarySchema.safeParse(sum).success).toBe(true);
  });

  it("counts mulligans", () => {
    const s = reduce(reduce(newGame(deck, 7), { type: "mulligan" }), { type: "keep" });
    expect(summarizeGame(s)?.mulligans).toBe(1);
  });
});

describe("GameSummarySchema", () => {
  const ok = { mulligans: 1, turns: 2, landsByTurn: [1, 2], castsByTurn: [0, 1], commanderCasts: [{ name: "X", turn: 2 }] };

  it("accepts a valid summary", () => {
    expect(GameSummarySchema.safeParse(ok).success).toBe(true);
  });

  it.each([
    ["too many turns", { ...ok, turns: 51, landsByTurn: Array(51).fill(1), castsByTurn: Array(51).fill(0) }],
    ["length mismatch", { ...ok, landsByTurn: [1] }],
    ["negative lands", { ...ok, landsByTurn: [1, -1] }],
    ["huge numbers", { ...ok, castsByTurn: [0, 1e9] }],
    ["fractional", { ...ok, mulligans: 0.5 }],
    ["too many mulligans", { ...ok, mulligans: 99 }],
    ["commander after the end", { ...ok, commanderCasts: [{ name: "X", turn: 3 }] }],
    ["long name", { ...ok, commanderCasts: [{ name: "x".repeat(201), turn: 1 }] }],
    ["extra commanders", { ...ok, commanderCasts: Array(5).fill({ name: "X", turn: 1 }) }],
  ])("rejects %s", (_, input) => {
    expect(GameSummarySchema.safeParse(input).success).toBe(false);
  });
});

describe("computeGoldfishStats", () => {
  it("handles no games", () => {
    const s = computeGoldfishStats([]);
    expect(s.games).toBe(0);
    expect(s.avgMulligans).toBe(0);
    expect(s.avgCommanderTurn).toBeNull();
    expect(s.avgLandsByTurn).toHaveLength(8);
    expect(s.avgLandsByTurn.every((t) => t.avg === null)).toBe(true);
  });

  it("averages mulligans, commander turn and lands by turn over the games that reached it", () => {
    const s = computeGoldfishStats([
      { mulligans: 0, landsByTurn: [1, 2, 3], commanderCasts: [{ name: "A", turn: 4 }, { name: "B", turn: 3 }] },
      { mulligans: 2, landsByTurn: [1, 1], commanderCasts: [] },
      { mulligans: 1, landsByTurn: [0, 2, 4, 4], commanderCasts: [{ name: "A", turn: 5 }] },
    ]);
    expect(s.games).toBe(3);
    expect(s.avgMulligans).toBe(1);
    expect(s.avgCommanderTurn).toBe(4); // (3 + 5) / 2
    expect(s.commanderCastGames).toBe(2);
    expect(s.avgLandsByTurn[0]).toEqual({ turn: 1, avg: 2 / 3, games: 3 });
    expect(s.avgLandsByTurn[2]).toEqual({ turn: 3, avg: 3.5, games: 2 });
    expect(s.avgLandsByTurn[3]).toEqual({ turn: 4, avg: 4, games: 1 });
    expect(s.avgLandsByTurn[4].avg).toBeNull();
  });
});
