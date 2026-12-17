import { effectiveRoles } from "./analysis";
import type { DeckEntry } from "./deck-types";

/**
 * Commander bracket thresholds. Single table, easy to update.
 *
 * Follows the official Commander Brackets (Commander Rules Committee / Wizards of the Coast;
 * the Game Changers list and Bracket 1-5 definitions, as revised October 2025):
 *  - Bracket 1 Exhibition / 2 Core: no Game Changers, no mass land denial, no chained extra turns.
 *  - Bracket 3 Upgraded: up to three Game Changers, no mass land denial, no chained extra turns.
 *  - Bracket 4 Optimized: no restrictions beyond the banned list.
 *  - Bracket 5 cEDH is about intent and metagame, so it is never estimated here.
 * Each rule gives the lowest bracket a deck can be in once the count reaches `atLeast`.
 * Two-card combos and the 1 vs 2 distinction (theme and intent) can't be detected.
 */
export const BRACKET_RULES = {
  gameChangers: [
    { atLeast: 1, bracket: 3 },
    { atLeast: 4, bracket: 4 },
  ],
  massLandDenial: [{ atLeast: 1, bracket: 4 }],
  // One extra-turn card is fine in lower brackets; several suggest chaining them.
  extraTurns: [
    { atLeast: 2, bracket: 3 },
    { atLeast: 3, bracket: 4 },
  ],
  // Tutors are discouraged in the lower brackets without a hard limit.
  tutors: [{ atLeast: 4, bracket: 3 }],
} as const;

/** The lowest bracket an estimate reports; 1 vs 2 depends on intent. */
export const MIN_ESTIMATED_BRACKET = 2;

export const BRACKET_NAMES: Record<number, string> = {
  1: "Exhibition",
  2: "Core",
  3: "Upgraded",
  4: "Optimized",
  5: "cEDH",
};

const MASS_LAND_DENIAL = [
  /(?:destroy|exile) all lands/,
  /(?:destroy|exile) (?:each|every) land/,
  /each player sacrifices (?:\w+ )?lands?/,
  /lands (?:you control )?don't untap/,
  /return all lands/,
];
const EXTRA_TURN = [/takes? (?:an|one|two|three|\w+) extra turns?/];

const matches = (res: RegExp[], e: Pick<DeckEntry, "oracleText">) =>
  res.some((re) => re.test((e.oracleText ?? "").toLowerCase()));
export const isMassLandDenial = (e: Pick<DeckEntry, "oracleText">) => matches(MASS_LAND_DENIAL, e);
export const isExtraTurn = (e: Pick<DeckEntry, "oracleText">) => matches(EXTRA_TURN, e);

type Counted = { count: number; cards: string[] };
export type BracketCounts = {
  gameChangers: Counted;
  massLandDenial: Counted;
  extraTurns: Counted;
  tutors: Counted;
};

export type BracketEstimate = {
  bracket: number;
  name: string;
  counts: BracketCounts;
  reasons: string[];
};

type Rule = readonly { readonly atLeast: number; readonly bracket: number }[];
const bracketFor = (rules: Rule, n: number) =>
  Math.max(MIN_ESTIMATED_BRACKET, ...rules.filter((r) => n >= r.atLeast).map((r) => r.bracket));

const LABELS: Record<keyof BracketCounts, [string, string]> = {
  gameChangers: ["Game Changer", "Game Changers"],
  massLandDenial: ["mass land denial card", "mass land denial cards"],
  extraTurns: ["extra-turn card", "extra-turn cards"],
  tutors: ["tutor", "tutors"],
};

/**
 * Estimates the bracket from card data. Tutors use effectiveRoles, so a user's role
 * override (adding or removing "tutor") changes the count.
 */
export function estimateBracket(entries: DeckEntry[]): BracketEstimate {
  const collect = (pred: (e: DeckEntry) => boolean): Counted => {
    const hits = entries.filter(pred);
    return { count: hits.reduce((s, e) => s + e.quantity, 0), cards: hits.map((e) => e.name) };
  };
  const counts: BracketCounts = {
    gameChangers: collect((e) => e.gameChanger === true),
    massLandDenial: collect(isMassLandDenial),
    extraTurns: collect(isExtraTurn),
    tutors: collect((e) => effectiveRoles(e).includes("tutor")),
  };

  const reasons: string[] = [];
  let bracket = MIN_ESTIMATED_BRACKET;
  for (const key of Object.keys(counts) as (keyof BracketCounts)[]) {
    const n = counts[key].count;
    const b = bracketFor(BRACKET_RULES[key], n);
    if (b > MIN_ESTIMATED_BRACKET) {
      reasons.push(`${n} ${LABELS[key][n === 1 ? 0 : 1]} → at least bracket ${b}`);
    }
    bracket = Math.max(bracket, b);
  }
  if (!reasons.length) {
    reasons.push("No Game Changers, mass land denial, extra-turn chains or heavy tutoring found");
  }
  return { bracket, name: BRACKET_NAMES[bracket], counts, reasons };
}
