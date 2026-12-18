/**
 * Monte Carlo mana development: plays many simplified games of a decklist and
 * reports how often it has enough mana by a given turn. Pure and deterministic
 * given a seed. Separate from the interactive goldfish table.
 *
 * Assumptions (also summarized in SIM_ASSUMPTIONS for the UI):
 * - No mulligans; opening hand of 7, draw rules from the goldfish settings.
 * - One land per turn if a land is in hand; lands enter untapped.
 * - Colors are ignored: only the amount of mana matters.
 * - Ramp is a non-land artifact, creature or enchantment that effectiveRoles
 *   marks as ramp and whose text says "add" (or that the user tagged as ramp).
 *   It produces as many mana as the first "Add {X}{X}" in its text has symbols,
 *   else 1. Ramp that only fetches lands (e.g. Wood Elves) isn't counted.
 * - Ramp is cast cheapest first while affordable. Creatures can't tap the turn
 *   they are cast; other permanents can.
 * - Unknown mana value: ramp is assumed to cost 2, the commander 4. Modal and
 *   double-faced cards use the stored mana value and front-face type; a
 *   land back face doesn't make the card a land.
 * - The commander is cast without tax; with partners, the cheapest counts.
 */
import { effectiveRoles } from "./analysis";
import { isLand, type DeckEntry } from "./deck-types";
import { DEFAULT_SETTINGS, nextRandom, shuffle, type GoldfishSettings } from "./goldfish/engine";

export const SIM_GAMES = 2000;
export const SIM_TURNS = 6;
export const SOURCE_TARGETS = [3, 4, 5] as const;
export const SOURCE_TURNS = [3, 4, 5] as const;
export const COMMANDER_TURNS = [2, 3, 4, 5, 6] as const;
export const SIM_SEED = 1;

export const SIM_ASSUMPTIONS =
  "2,000 games, no mulligans, one land a turn, colors ignored. Ramp artifacts, creatures and enchantments are cast cheapest first and make 1 mana unless their text says more.";

type RampCard = { kind: "ramp"; cost: number; produces: number; creature: boolean };
type SimCard = { kind: "land" } | { kind: "other" } | RampCard;

export type ManaSimResult = {
  games: number;
  /** For each target, the chance of having at least that many mana sources on each turn. */
  sources: { target: number; byTurn: { turn: number; p: number }[] }[];
  /** Chance the commander is castable by each turn; null with no commander. */
  commander: { turn: number; p: number }[] | null;
};

/** Mana a ramp card makes: the symbols after the first "add" in its text, else 1. */
export function manaProduced(text: string | null | undefined): number {
  const m = /\badd ((?:\{[^}]+\})+)/i.exec(text ?? "");
  const n = m ? m[1].split("}").length - 1 : 1;
  return Math.min(Math.max(n, 1), 10);
}

function classify(e: DeckEntry): SimCard {
  if (isLand(e)) return { kind: "land" };
  const front = e.typeLine.split(" // ")[0];
  if (!/\b(Artifact|Creature|Enchantment)\b/.test(front)) return { kind: "other" };
  if (!effectiveRoles(e).includes("ramp")) return { kind: "other" };
  if (!/\badd\b/i.test(e.oracleText ?? "") && !e.roleOverride) return { kind: "other" };
  const cost = Number.isFinite(e.cmc) && e.cmc >= 0 ? e.cmc : 2;
  return { kind: "ramp", cost, produces: manaProduced(e.oracleText), creature: /\bCreature\b/.test(front) };
}

export function simulateMana(
  entries: DeckEntry[],
  opts: { games?: number; seed?: number; settings?: GoldfishSettings; turns?: number } = {},
): ManaSimResult {
  const games = opts.games ?? SIM_GAMES;
  const turns = opts.turns ?? SIM_TURNS;
  const drawFirst = (opts.settings ?? DEFAULT_SETTINGS).drawOnFirstTurn;

  const deck: SimCard[] = [];
  const commanderCosts: number[] = [];
  for (const e of entries) {
    if (e.isCommander) {
      commanderCosts.push(Number.isFinite(e.cmc) && e.cmc >= 0 ? e.cmc : 4);
      continue;
    }
    const card = classify(e);
    for (let i = 0; i < e.quantity; i++) deck.push(card);
  }
  const commanderCost = commanderCosts.length ? Math.min(...commanderCosts) : null;

  const order = deck.map((_, i) => i);
  const sourceHits = SOURCE_TARGETS.map(() => new Array<number>(turns + 1).fill(0));
  const commanderHits = new Array<number>(turns + 1).fill(0);
  // Scramble the seed so nearby seeds don't give near-identical first shuffles.
  let rng = nextRandom(opts.seed ?? SIM_SEED)[1];

  for (let g = 0; g < games; g++) {
    let shuffled: number[];
    [shuffled, rng] = shuffle(order, rng);
    const hand = shuffled.slice(0, 7).map((i) => deck[i]);
    let next = 7;
    let lands = 0;
    let ready = 0; // mana from ramp that can tap now
    let sick = 0; // mana from ramp creatures cast last turn
    let commanderTurn = Infinity;

    for (let turn = 1; turn <= turns; turn++) {
      ready += sick;
      sick = 0;
      if ((turn > 1 || drawFirst) && next < deck.length) hand.push(deck[shuffled[next++]]);

      const landAt = hand.findIndex((c) => c.kind === "land");
      if (landAt >= 0) {
        hand.splice(landAt, 1);
        lands++;
      }

      const before = lands + ready;
      let avail = before;
      for (;;) {
        let best: RampCard | null = null;
        let bestAt = -1;
        for (let i = 0; i < hand.length; i++) {
          const c = hand[i];
          if (c.kind === "ramp" && c.cost <= avail && (!best || c.cost < best.cost)) {
            best = c;
            bestAt = i;
          }
        }
        if (!best) break;
        hand.splice(bestAt, 1);
        avail -= best.cost;
        if (best.creature) sick += best.produces;
        else {
          ready += best.produces;
          avail += best.produces;
        }
      }

      const sources = lands + ready;
      SOURCE_TARGETS.forEach((t, i) => {
        if (sources >= t) sourceHits[i][turn]++;
      });
      // Either skip the ramp this turn (`before`) or cast it first (`avail`).
      if (commanderCost !== null && commanderTurn === Infinity && Math.max(before, avail) >= commanderCost) {
        commanderTurn = turn;
      }
    }
    if (commanderCost !== null) for (let t = commanderTurn; t <= turns; t++) commanderHits[t]++;
  }

  return {
    games,
    sources: SOURCE_TARGETS.map((target, i) => ({
      target,
      byTurn: SOURCE_TURNS.filter((t) => t <= turns).map((turn) => ({ turn, p: sourceHits[i][turn] / games })),
    })),
    commander:
      commanderCost === null
        ? null
        : COMMANDER_TURNS.filter((t) => t <= turns).map((turn) => ({ turn, p: commanderHits[turn] / games })),
  };
}
