import { estimateBracket, type BracketEstimate } from "./bracket";
import { COLORS, isLand, type Color, type DeckEntry } from "./deck-types";

// ---------------------------------------------------------------------------
// Role tagging (oracle-text heuristics; good enough to guide, not to judge)
// ---------------------------------------------------------------------------

export const ROLES = [
  "ramp",
  "draw",
  "removal",
  "wipe",
  "counter",
  "tutor",
  "protection",
  "recursion",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ramp: "Ramp",
  draw: "Card draw",
  removal: "Spot removal",
  wipe: "Board wipes",
  counter: "Counterspells",
  tutor: "Tutors",
  protection: "Protection",
  recursion: "Recursion",
};

/** Typical ranges for a casual-to-focused 100-card deck (the "Command Zone template"). */
export const ROLE_TARGETS: Partial<Record<Role, [number, number]>> = {
  ramp: [10, 14],
  draw: [10, 14],
  removal: [8, 12],
  wipe: [2, 4],
};
export const LAND_TARGET: [number, number] = [35, 38];

const RAMP = [
  /\{t\}[^.]*: add /,
  /search your library for (?:a|an|up to \w+) (?:basic )?(?:land|forest|plains|island|swamp|mountain)/,
  /put (?:a|up to \w+) (?:basic )?land cards? [^.]*onto the battlefield/,
  /you may play (?:an|two) additional lands?/,
  /create (?:a|two|three) treasure tokens?/,
];
const DRAW = [/draws? (?:a|an|one|two|three|four|five|six|seven|x|\w+) (?:additional )?cards?/, /\bdraw cards? equal/, /investigate/, /exile the top [^.]* you may play/];
const REMOVAL = [
  /(?:destroy|exile) (?:up to (?:one|two|three) )?target (?:[\w-]+ )*(?:creature|artifact|enchantment|planeswalker|permanent|battle)/,
  /deals? (?:\d+|x) damage to (?:any target|target creature|target (?:creature or )?planeswalker)/,
  /target (?:creature|permanent) [^.]*gets -\d+\/-\d+/,
  /(?:target player|each opponent) sacrifices/,
  /return target (?:nonland )?(?:creature|permanent) [^.]*to its owner's hand/,
  /fights? (?:another )?target creature/,
  /(?:the )?owner of target (?:nonland )?permanent shuffles it/,
  /put target (?:nonland )?(?:creature|permanent) (?:on|into) (?:the (?:top|bottom) of )?its owner's library/,
];
const WIPE = [
  /(?:destroy|exile) all (?:other )?(?:nonland )?(?:creatures|permanents|artifacts|enchantments|nonland permanents)/,
  /(?:destroy|exile) each (?:other )?(?:creature|nonland permanent)/,
  /all (?:other )?creatures get -\d+\/-\d+/,
  /deals? (?:\d+|x) damage to each creature/,
  /return all (?:other )?(?:nonland )?(?:creatures|permanents) to their owners' hands/,
];
const COUNTER = [/counter target (?:\w+ )?spell/, /counter target activated or triggered/];
const TUTOR = [/search your library for (?:a|an|up to \w+) (?!basic\b|land\b|forest|plains|island|swamp|mountain)[\w ,-]*card/];
const PROTECTION = [
  /(?:creatures|permanents) you control (?:gain|have) (?:hexproof|indestructible|shroud|protection)/,
  /target (?:creature|permanent) you control gains (?:hexproof|indestructible|shroud|protection)/,
  /\bphase out\b/,
];
const RECURSION = [/return (?:target|a|an|up to \w+) [^.]*cards? from (?:your|a) graveyard to (?:your hand|the battlefield)/, /return [^.]* from your graveyard to the battlefield/];

export function cardRoles(entry: Pick<DeckEntry, "oracleText" | "typeLine">): Role[] {
  const text = (entry.oracleText ?? "").toLowerCase();
  const roles: Role[] = [];
  const any = (res: RegExp[]) => res.some((re) => re.test(text));
  if (!isLand(entry) && any(RAMP)) roles.push("ramp");
  if (any(DRAW)) roles.push("draw");
  if (any(WIPE)) roles.push("wipe");
  else if (any(REMOVAL)) roles.push("removal");
  if (any(COUNTER)) roles.push("counter");
  if (any(TUTOR)) roles.push("tutor");
  if (any(PROTECTION)) roles.push("protection");
  if (any(RECURSION)) roles.push("recursion");
  return roles;
}

/** Keeps only known role names, deduplicated, in canonical order. */
export function normalizeRoles(roles: readonly string[] | null | undefined): Role[] {
  return ROLES.filter((r) => roles?.includes(r));
}

/** The user's roles for a card if they set any (even none), otherwise the detected ones. */
export function effectiveRoles(entry: Pick<DeckEntry, "oracleText" | "typeLine" | "roleOverride">): Role[] {
  return entry.roleOverride ? normalizeRoles(entry.roleOverride) : cardRoles(entry);
}

// ---------------------------------------------------------------------------
// Card types
// ---------------------------------------------------------------------------

export const CARD_TYPES = [
  "Creature",
  "Planeswalker",
  "Battle",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Land",
] as const;
export type CardType = (typeof CARD_TYPES)[number];

/** The single type a card is filed under in a list view (Artifact Creature -> Creature). */
export function primaryType(entry: Pick<DeckEntry, "typeLine">): CardType {
  const front = entry.typeLine.split(" // ")[0];
  return CARD_TYPES.find((t) => new RegExp(`\\b${t}\\b`).test(front)) ?? "Artifact";
}

// ---------------------------------------------------------------------------
// Mana
// ---------------------------------------------------------------------------

/** Counts colored pips in a mana cost. Hybrid symbols count half toward each color. */
export function countPips(manaCost: string | null): Record<Color, number> {
  const pips: Record<Color, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  if (!manaCost) return pips;
  // Only the front face's cost matters for casting the card normally.
  const cost = manaCost.split(" // ")[0];
  for (const [, sym] of cost.matchAll(/\{([^}]+)\}/g)) {
    const parts = sym.split("/").filter((p) => (COLORS as readonly string[]).includes(p)) as Color[];
    for (const p of parts) pips[p] += 1 / parts.length;
  }
  return pips;
}

// ---------------------------------------------------------------------------
// Probability
// ---------------------------------------------------------------------------

function logChoose(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  let r = 0;
  for (let i = 1; i <= k; i++) r += Math.log(n - k + i) - Math.log(i);
  return r;
}

/** P(exactly k successes) drawing n cards from N containing K successes. */
export function hypergeometric(N: number, K: number, n: number, k: number): number {
  return Math.exp(logChoose(K, k) + logChoose(N - K, n - k) - logChoose(N, n));
}

/** P(at least k successes). */
export function hypergeometricAtLeast(N: number, K: number, n: number, k: number): number {
  let p = 0;
  for (let i = k; i <= Math.min(n, K); i++) p += hypergeometric(N, K, n, i);
  return Math.min(1, p);
}

// ---------------------------------------------------------------------------
// Whole-deck report
// ---------------------------------------------------------------------------

export type DeckIssue = { severity: "error" | "warning" | "info"; message: string };

export type DeckReport = {
  totalCards: number;
  commanders: string[];
  colorIdentity: Color[];
  landCount: number;
  mdfcLandCount: number;
  nonlandCount: number;
  averageCmc: number;
  /** index = mana value (7 = 7+), nonland cards only */
  curve: { mv: number; permanents: number; spells: number }[];
  types: { type: CardType; count: number }[];
  roles: { role: Role; count: number; cards: string[] }[];
  pips: Record<Color, number>;
  /** Lands (and separately nonland sources) that can produce each color. */
  sources: Record<Color, { lands: number; other: number }>;
  openingHand: {
    landsDist: { lands: number; probability: number }[];
    keepable: number; // P(2-5 lands)
    rampInOpener: number; // P(>=1 ramp card)
  };
  totalPriceUsd: number;
  bracket: BracketEstimate;
  issues: DeckIssue[];
};

const ANY_NUMBER = /a deck can have any number of cards named/i;
const BASIC = /\bBasic\b/;

/** Basic lands and "any number" cards may appear more than once in a Commander deck. */
export const allowsMultiple = (e: Pick<DeckEntry, "typeLine" | "oracleText">) =>
  BASIC.test(e.typeLine) || ANY_NUMBER.test(e.oracleText ?? "");

export function analyzeDeck(entries: DeckEntry[]): DeckReport {
  const count = (list: DeckEntry[]) => list.reduce((s, e) => s + e.quantity, 0);
  const commanders = entries.filter((e) => e.isCommander);
  const library = entries.filter((e) => !e.isCommander);
  const lands = library.filter(isLand);
  const nonlands = library.filter((e) => !isLand(e));
  const issues: DeckIssue[] = [];

  const identity = new Set<Color>();
  for (const c of commanders) for (const col of c.colorIdentity) identity.add(col as Color);
  const colorIdentity = COLORS.filter((c) => identity.has(c));

  // Curve
  const curve = Array.from({ length: 8 }, (_, mv) => ({ mv, permanents: 0, spells: 0 }));
  let cmcSum = 0;
  for (const e of nonlands) {
    const mv = Math.min(7, Math.floor(e.cmc));
    const isSpell = /\b(Instant|Sorcery)\b/.test(e.typeLine.split(" // ")[0]);
    curve[mv][isSpell ? "spells" : "permanents"] += e.quantity;
    cmcSum += e.cmc * e.quantity;
  }
  const nonlandCount = count(nonlands);

  // Types (cards with multiple types count once per type, e.g. artifact creature)
  const types = CARD_TYPES.map((type) => ({
    type,
    count: count(library.filter((e) => new RegExp(`\\b${type}\\b`).test(e.typeLine.split(" // ")[0]))),
  })).filter((t) => t.count > 0);

  // Roles
  const roleMap = new Map<Role, DeckEntry[]>();
  for (const e of library) for (const r of effectiveRoles(e)) roleMap.set(r, [...(roleMap.get(r) ?? []), e]);
  const roles = ROLES.map((role) => ({
    role,
    count: count(roleMap.get(role) ?? []),
    cards: (roleMap.get(role) ?? []).map((e) => e.name),
  }));

  // Pips and sources
  const pips: Record<Color, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  for (const e of [...nonlands, ...commanders]) {
    const p = countPips(e.manaCost);
    for (const c of COLORS) pips[c] += p[c] * e.quantity;
  }
  const sources = Object.fromEntries(COLORS.map((c) => [c, { lands: 0, other: 0 }])) as DeckReport["sources"];
  for (const e of library) {
    for (const c of COLORS) {
      if (e.producedMana.includes(c)) sources[c][isLand(e) ? "lands" : "other"] += e.quantity;
    }
  }

  // MDFCs with a land back face (e.g. Sea Gate Restoration) act as partial lands.
  const mdfcLandCount = count(
    nonlands.filter((e) => e.typeLine.includes(" // ") && /\bLand\b/.test(e.typeLine.split(" // ")[1] ?? "")),
  );

  // Opening hand math (library only; commander starts in the command zone)
  const N = count(library);
  // MDFCs with a land back face count as lands for the opening-hand odds.
  const L = count(lands) + mdfcLandCount;
  const rampCount = count(roleMap.get("ramp") ?? []);
  const handSize = Math.min(7, N);
  const landsDist = Array.from({ length: handSize + 1 }, (_, k) => ({
    lands: k,
    probability: N ? hypergeometric(N, L, handSize, k) : 0,
  }));
  const keepable = landsDist.filter((d) => d.lands >= 2 && d.lands <= 5).reduce((s, d) => s + d.probability, 0);
  const rampInOpener = N ? hypergeometricAtLeast(N, rampCount, handSize, 1) : 0;

  // Legality / construction checks
  const totalCards = count(entries);
  if (commanders.length === 0) {
    issues.push({ severity: "error", message: "No commander selected. Mark your commander in the card list." });
  } else if (commanders.length > 2) {
    issues.push({ severity: "warning", message: `${commanders.length} commanders selected; Commander allows one (or two with Partner/Background).` });
  }
  if (totalCards !== 100) {
    issues.push({ severity: "warning", message: `Deck has ${totalCards} cards (Commander decks have exactly 100).` });
  }
  for (const e of library) {
    if (e.quantity > 1 && !allowsMultiple(e)) {
      issues.push({ severity: "error", message: `${e.name}: ${e.quantity} copies (singleton format).` });
    }
    if (commanders.length && e.colorIdentity.some((c) => !identity.has(c as Color))) {
      issues.push({ severity: "error", message: `${e.name} is outside your commander's color identity.` });
    }
    if (!e.commanderLegal) issues.push({ severity: "error", message: `${e.name} is banned or not legal in Commander.` });
  }
  for (const c of commanders) {
    if (!/\bLegendary\b/.test(c.typeLine) && !/can be your commander/i.test(c.oracleText ?? "")) {
      issues.push({ severity: "warning", message: `${c.name} isn't a legendary creature; double-check it can be your commander.` });
    }
  }
  if (L < LAND_TARGET[0] - 2 && L > 0) {
    issues.push({ severity: "info", message: `${L} lands is on the low side (typical: ${LAND_TARGET[0]}–${LAND_TARGET[1]}). Fine if your curve is very low or you run lots of ramp.` });
  }
  for (const [role, [min]] of Object.entries(ROLE_TARGETS) as [Role, [number, number]][]) {
    const n = roles.find((r) => r.role === role)!.count;
    if (n < min) {
      issues.push({ severity: "info", message: `${ROLE_LABELS[role]}: ${n} found (typical: ${min}+). Detection is heuristic; check the card list and adjust roles there.` });
    }
  }
  for (const c of colorIdentity) {
    if (pips[c] > 0 && sources[c].lands < 10) {
      issues.push({ severity: "info", message: `Only ${sources[c].lands} lands produce ${c} mana for ${Math.round(pips[c])} ${c} pips.` });
    }
  }

  const totalPriceUsd = entries.reduce((s, e) => s + (Number(e.priceUsd) || 0) * e.quantity, 0);

  return {
    totalCards,
    commanders: commanders.map((c) => c.name),
    colorIdentity,
    landCount: count(lands),
    mdfcLandCount,
    nonlandCount,
    averageCmc: nonlandCount ? cmcSum / nonlandCount : 0,
    curve,
    types,
    roles,
    pips,
    sources,
    openingHand: { landsDist, keepable, rampInOpener },
    totalPriceUsd,
    bracket: estimateBracket(entries),
    issues,
  };
}
