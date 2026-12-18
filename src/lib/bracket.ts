import { effectiveRoles } from "./analysis";
import type { DeckEntry } from "./deck-types";

/**
 * Commander bracket thresholds. Single table, easy to update.
 *
 * Follows the official Commander Brackets (Commander Rules Committee / Wizards of the Coast,
 * the Game Changers list and Bracket 1-5 definitions). A person must verify against the
 * current published version:
 *  - Bracket 1 Exhibition / 2 Core: no Game Changers, no mass land denial, no chained extra turns.
 *  - Bracket 3 Upgraded: up to three Game Changers, no mass land denial, no chained extra turns.
 *  - Bracket 4 Optimized: no restrictions beyond the banned list.
 *  - Bracket 5 cEDH is about intent and metagame, so it is never estimated here.
 * Each rule gives the lowest bracket a deck can be in once the count reaches `atLeast`.
 * Two-card combos and the 1 vs 2 distinction (theme and intent) can't be detected.
 *
 * Official: Game Changers (1-3 -> 3, 4+ -> 4) and mass land denial (-> 4).
 * Judgment, NOT official, to be verified by a person: the extra-turn and tutor numbers
 * (the definitions say "chained" extra turns and "few" tutors without counts) and the
 * clamp to brackets 2-4 (MIN_ESTIMATED_BRACKET and the highest bracket any rule gives).
 */
export const BRACKET_RULES = {
  gameChangers: [
    { atLeast: 1, bracket: 3 },
    { atLeast: 4, bracket: 4 },
  ],
  massLandDenial: [{ atLeast: 1, bracket: 4 }],
  // Judgment: one extra-turn card is fine in lower brackets; several suggest chaining them.
  extraTurns: [
    { atLeast: 2, bracket: 3 },
    { atLeast: 3, bracket: 4 },
  ],
  // Judgment: tutors are discouraged in the lower brackets without a hard limit.
  tutors: [{ atLeast: 4, bracket: 3 }],
} as const;

/** Judgment: the lowest bracket an estimate reports; 1 vs 2 depends on intent. */
export const MIN_ESTIMATED_BRACKET = 2;

export const BRACKET_NAMES: Record<number, string> = {
  1: "Exhibition",
  2: "Core",
  3: "Upgraded",
  4: "Optimized",
  5: "cEDH",
};

// Known gaps: symmetrical untap limits (Winter Orb, Stasis, Rising Waters) and Boil/Boom-style
// single-type destruction ("all Islands") are only partly covered; check those by hand.
const MASS_LAND_DENIAL = [
  /(?:destroy|exile) all (?:nonbasic )?lands/,
  /(?:destroy|exile) (?:each|every) (?:nonbasic )?land/,
  /destroy all (?:islands|forests|mountains|plains|swamps)/,
  /each player sacrifices (?:\w+ )?lands?/,
  /lands (?:you control )?don't untap/,
  /players can't untap more than one land/,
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
  /** Cards whose Game Changer flag isn't known yet; the bracket is a minimum while this is above 0. */
  unknownCount: number;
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
  const unknownCount = entries.filter((e) => e.gameChanger == null).reduce((s, e) => s + e.quantity, 0);
  return { bracket, name: BRACKET_NAMES[bracket], counts, reasons, unknownCount };
}
