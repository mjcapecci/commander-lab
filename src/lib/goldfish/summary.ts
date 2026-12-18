import { z } from "zod";

import type { GameState } from "./engine";

export const MAX_SAVED_TURNS = 50;
export const MAX_SAVED_GAMES_PER_DECK = 500;
export const STATS_TURNS = 8;

const count = z.number().int().min(0).max(500);

/** What gets saved for a finished goldfish game. Validated because it comes from the client. */
export const GameSummarySchema = z
  .object({
    mulligans: z.number().int().min(0).max(20),
    turns: z.number().int().min(1).max(MAX_SAVED_TURNS),
    /** Lands on the battlefield at the end of each turn. */
    landsByTurn: z.array(count).min(1).max(MAX_SAVED_TURNS),
    /** Cards cast in each turn. */
    castsByTurn: z.array(count).min(1).max(MAX_SAVED_TURNS),
    /** The turn each commander was first cast; commanders never cast are left out. */
    commanderCasts: z
      .array(z.object({ name: z.string().trim().min(1).max(200), turn: z.number().int().min(1).max(MAX_SAVED_TURNS) }))
      .max(4),
  })
  .refine((g) => g.landsByTurn.length === g.turns && g.castsByTurn.length === g.turns, {
    message: "Per-turn lists must have one entry per turn.",
  })
  .refine((g) => g.commanderCasts.every((c) => c.turn <= g.turns), { message: "Commander cast after the last turn." });

export type GameSummary = z.infer<typeof GameSummarySchema>;

/** Builds the summary of a game in progress, or null if it hasn't reached turn 1. */
export function summarizeGame(state: GameState): GameSummary | null {
  if (state.phase !== "playing" || state.turn < 1) return null;
  const turns = Math.min(state.turn, MAX_SAVED_TURNS);
  const lands = [...state.landsByTurn, state.zones.battlefield.filter((i) => state.cards[i].isLand).length];
  const casts = Array.from({ length: turns }, (_, i) => state.castsByTurn[i] ?? 0);
  const cap = (n: number) => Math.min(500, n);
  return {
    mulligans: Math.min(20, state.mulligans),
    turns,
    landsByTurn: lands.slice(0, turns).map(cap),
    castsByTurn: casts.map(cap),
    commanderCasts: Object.entries(state.commanderFirstCast)
      .filter(([iid, turn]) => state.cards[iid] && turn <= turns)
      .map(([iid, turn]) => ({ name: state.cards[iid].name.slice(0, 200), turn }))
      .sort((a, b) => a.turn - b.turn)
      .slice(0, 4),
  };
}

export type GoldfishStats = {
  games: number;
  avgMulligans: number;
  /** Average over games where a commander was cast, using the earliest cast in each. */
  avgCommanderTurn: number | null;
  commanderCastGames: number;
  /** Average lands at the end of turns 1 to 8, over games that lasted that long. Null if none did. */
  avgLandsByTurn: { turn: number; avg: number | null; games: number }[];
};

type StatsInput = Pick<GameSummary, "mulligans" | "landsByTurn" | "commanderCasts">;

export function computeGoldfishStats(games: StatsInput[]): GoldfishStats {
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const firstCasts = games
    .filter((g) => g.commanderCasts.length)
    .map((g) => Math.min(...g.commanderCasts.map((c) => c.turn)));
  return {
    games: games.length,
    avgMulligans: avg(games.map((g) => g.mulligans)) ?? 0,
    avgCommanderTurn: avg(firstCasts),
    commanderCastGames: firstCasts.length,
    avgLandsByTurn: Array.from({ length: STATS_TURNS }, (_, i) => {
      const values = games.filter((g) => g.landsByTurn.length > i).map((g) => g.landsByTurn[i]);
      return { turn: i + 1, avg: avg(values), games: values.length };
    }),
  };
}
