/**
 * A rules-light solitaire table for "goldfishing" a Commander deck: you move
 * the cards, it keeps the bookkeeping (turns, draws, land drops, mulligans,
 * commander tax, tapping). Pure and deterministic given a seed.
 */
import { isLand, type DeckEntry } from "../deck-types";

export const ZONES = ["library", "hand", "battlefield", "graveyard", "exile", "command"] as const;
export type Zone = (typeof ZONES)[number];

export type CardInstance = {
  iid: string;
  oracleId: string;
  name: string;
  isLand: boolean;
  isCommander: boolean;
  tapped: boolean;
  /** Tokens only exist on the battlefield; they vanish when they leave it. */
  isToken: boolean;
  typeLine: string | null;
  power: string | null;
  toughness: string | null;
  /** +1/+1 counters and generic counters; cleared when the card leaves the battlefield. */
  plusCounters: number;
  counters: number;
};

export type TokenSpec = {
  name: string;
  typeLine: string;
  power?: string | null;
  toughness?: string | null;
};

export const MAX_TOKEN_QUANTITY = 100;
export const MAX_TOKENS_ON_TABLE = 500;
export const MAX_COUNTERS = 999;

export const TOKEN_PRESETS: TokenSpec[] = [
  { name: "Treasure", typeLine: "Token Artifact — Treasure" },
  { name: "Clue", typeLine: "Token Artifact — Clue" },
  { name: "Food", typeLine: "Token Artifact — Food" },
  { name: "Gold", typeLine: "Token Artifact — Gold" },
  { name: "Goblin", typeLine: "Token Creature — Goblin", power: "1", toughness: "1" },
  { name: "Soldier", typeLine: "Token Creature — Soldier", power: "1", toughness: "1" },
  { name: "Zombie", typeLine: "Token Creature — Zombie", power: "2", toughness: "2" },
  { name: "Saproling", typeLine: "Token Creature — Saproling", power: "1", toughness: "1" },
];

export const MANA_COLORS = ["W", "U", "B", "R", "G", "C"] as const;
export type ManaColor = (typeof MANA_COLORS)[number];
export type ManaPool = Record<ManaColor, number>;
export const MAX_POOL = 99;
export const MAX_LOOK = 20;

export const emptyPool = (): ManaPool => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });

export type GoldfishSettings = {
  startingLife: number;
  /** Commander uses a free first mulligan (draw 7 again without bottoming). */
  freeMulligan: boolean;
  /** In multiplayer the starting player draws on turn 1; in 1v1 they don't. */
  drawOnFirstTurn: boolean;
};

export const DEFAULT_SETTINGS: GoldfishSettings = {
  startingLife: 40,
  freeMulligan: true,
  drawOnFirstTurn: true,
};

export type LogEntry = { turn: number; text: string };

export type GameState = {
  phase: "mulligan" | "bottoming" | "playing";
  seed: number;
  rng: number;
  settings: GoldfishSettings;
  cards: Record<string, CardInstance>;
  /** Ordered iids. library[0] is the top card. */
  zones: Record<Zone, string[]>;
  turn: number;
  life: number;
  landsPlayed: number;
  mulligans: number;
  toBottom: number;
  /** Times each commander has been cast from the command zone (tax = 2 × casts). */
  commanderCasts: Record<string, number>;
  /** Tokens created so far, for unique iids. */
  tokensCreated: number;
  /** Floating mana; emptied when the next turn starts. */
  pool: ManaPool;
  /** Lands on the battlefield at the end of each finished turn (index 0 is turn 1). */
  landsByTurn: number[];
  /** Spells cast per turn (index 0 is turn 1): nonland cards from hand, and commanders from the command zone. */
  castsByTurn: number[];
  /** The turn each commander (by iid) was first cast. */
  commanderFirstCast: Record<string, number>;
  log: LogEntry[];
};

export type Action =
  | { type: "mulligan" }
  | { type: "keep" }
  | { type: "bottom"; iid: string }
  | { type: "next-turn" }
  | { type: "draw"; count?: number }
  | { type: "move"; iid: string; to: Zone; position?: "top" | "bottom" }
  | { type: "toggle-tap"; iid: string }
  | { type: "untap-all" }
  | { type: "shuffle" }
  | { type: "mill"; count: number }
  | { type: "life"; delta: number }
  | { type: "create-token"; token: TokenSpec; quantity: number }
  | { type: "set-tapped"; iids: string[]; tapped: boolean }
  | { type: "counter"; iid: string; kind: "plus" | "generic"; delta: number }
  /**
   * Resolve a scry or surveil. The three lists must together be exactly the top
   * `top.length + bottom.length + graveyard.length` cards of the library, in any
   * order. `top` is listed top card first. Graveyard is surveil only.
   */
  | { type: "look"; kind: "scry" | "surveil"; top: string[]; bottom: string[]; graveyard: string[] }
  /** Tutor a card out of the library, then shuffle. */
  | { type: "search"; iid: string; to: "hand" | "battlefield" }
  | { type: "pool"; color: ManaColor; delta: number }
  | { type: "empty-pool" };

// ---------------------------------------------------------------------------
// Seeded RNG (mulberry32) — state lives in GameState so reducers stay pure.
// ---------------------------------------------------------------------------

export function nextRandom(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

export function shuffle<T>(items: T[], rng: number): [T[], number] {
  const a = [...items];
  let r = rng;
  for (let i = a.length - 1; i > 0; i--) {
    let x: number;
    [x, r] = nextRandom(r);
    const j = Math.floor(x * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return [a, r];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ZONE_LABEL: Record<Zone, string> = {
  library: "library",
  hand: "hand",
  battlefield: "the battlefield",
  graveyard: "the graveyard",
  exile: "exile",
  command: "the command zone",
};

export function zoneOf(state: GameState, iid: string): Zone | undefined {
  return ZONES.find((z) => state.zones[z].includes(iid));
}

function log(state: GameState, text: string): GameState {
  return { ...state, log: [...state.log, { turn: state.turn, text }] };
}

function countLands(state: GameState): number {
  return state.zones.battlefield.filter((i) => state.cards[i].isLand).length;
}

/** Counts a cast on the current turn (none before turn 1). */
function recordCast(state: GameState): number[] {
  if (state.turn < 1) return state.castsByTurn;
  const casts = [...state.castsByTurn];
  while (casts.length < state.turn) casts.push(0);
  casts[state.turn - 1] += 1;
  return casts;
}

function draw(state: GameState, count: number): GameState {
  const drawn = state.zones.library.slice(0, count);
  if (!drawn.length) return log(state, "Tried to draw from an empty library.");
  return {
    ...state,
    zones: {
      ...state.zones,
      library: state.zones.library.slice(drawn.length),
      hand: [...state.zones.hand, ...drawn],
    },
  };
}

function drawOpeningHand(state: GameState): GameState {
  const library = [...state.zones.library, ...state.zones.hand];
  const [shuffled, rng] = shuffle(library, state.rng);
  return draw({ ...state, rng, zones: { ...state.zones, library: shuffled, hand: [] } }, 7);
}

function startFirstTurn(state: GameState): GameState {
  let s: GameState = { ...state, phase: "playing", turn: 1, landsPlayed: 0 };
  const kept = s.zones.hand.length;
  s = log(s, `Kept ${kept} card${kept === 1 ? "" : "s"} after ${s.mulligans} mulligan${s.mulligans === 1 ? "" : "s"}.`);
  if (s.settings.drawOnFirstTurn) {
    s = draw(s, 1);
    s = log(s, "Turn 1: drew a card.");
  } else {
    s = log(s, "Turn 1: no draw (on the play).");
  }
  return s;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function newGame(entries: DeckEntry[], seed: number, settings: GoldfishSettings = DEFAULT_SETTINGS): GameState {
  const cards: Record<string, CardInstance> = {};
  const library: string[] = [];
  const command: string[] = [];
  let n = 0;
  for (const e of entries) {
    for (let i = 0; i < e.quantity; i++) {
      const iid = `c${n++}`;
      cards[iid] = {
        iid,
        oracleId: e.oracleId,
        name: e.name,
        isLand: isLand(e),
        isCommander: e.isCommander,
        tapped: false,
        isToken: false,
        typeLine: null,
        power: null,
        toughness: null,
        plusCounters: 0,
        counters: 0,
      };
      (e.isCommander ? command : library).push(iid);
    }
  }
  const base: GameState = {
    phase: "mulligan",
    seed,
    rng: seed,
    settings,
    cards,
    zones: { library, hand: [], battlefield: [], graveyard: [], exile: [], command },
    turn: 0,
    life: settings.startingLife,
    landsPlayed: 0,
    mulligans: 0,
    toBottom: 0,
    commanderCasts: {},
    tokensCreated: 0,
    pool: emptyPool(),
    landsByTurn: [],
    castsByTurn: [],
    commanderFirstCast: {},
    log: [],
  };
  return log(drawOpeningHand(base), "Drew an opening hand of 7.");
}

function clean(text: string | null | undefined, max: number): string {
  return (text ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Identical tokens (same name, type line, P/T and counters) share a group. */
export type TokenGroup = { key: string; iids: string[]; tapped: number; sample: CardInstance };

export function groupTokens(state: GameState): TokenGroup[] {
  const groups = new Map<string, TokenGroup>();
  for (const iid of state.zones.battlefield) {
    const c = state.cards[iid];
    if (!c.isToken) continue;
    const key = [c.name, c.typeLine, c.power, c.toughness, c.plusCounters, c.counters].join("|");
    const g = groups.get(key) ?? { key, iids: [], tapped: 0, sample: c };
    g.iids.push(iid);
    if (c.tapped) g.tapped += 1;
    groups.set(key, g);
  }
  return [...groups.values()];
}

export function commanderTax(state: GameState, iid: string): number {
  return (state.commanderCasts[iid] ?? 0) * 2;
}

/** Untapped permanents that can make mana (lands + rocks/dorks), as a rough "mana available". */
export function availableManaSources(state: GameState, producesMana: (oracleId: string) => boolean): number {
  return state.zones.battlefield.filter((iid) => {
    const c = state.cards[iid];
    return !c.tapped && (c.isLand || producesMana(c.oracleId));
  }).length;
}

export function reduce(state: GameState, action: Action): GameState {
  switch (action.type) {
    case "mulligan": {
      if (state.phase !== "mulligan") return state;
      const s = drawOpeningHand({ ...state, mulligans: state.mulligans + 1 });
      const free = state.settings.freeMulligan && state.mulligans === 0;
      return log(s, `Mulligan ${s.mulligans}${free ? " (free)" : ""}: drew a new 7.`);
    }
    case "keep": {
      if (state.phase !== "mulligan") return state;
      const toBottom = Math.max(0, state.mulligans - (state.settings.freeMulligan ? 1 : 0));
      if (toBottom === 0) return startFirstTurn(state);
      return log({ ...state, phase: "bottoming", toBottom }, `Choose ${toBottom} card${toBottom === 1 ? "" : "s"} to put on the bottom.`);
    }
    case "bottom": {
      if (state.phase !== "bottoming" || !state.zones.hand.includes(action.iid)) return state;
      const s: GameState = {
        ...state,
        toBottom: state.toBottom - 1,
        zones: {
          ...state.zones,
          hand: state.zones.hand.filter((i) => i !== action.iid),
          library: [...state.zones.library, action.iid],
        },
      };
      return s.toBottom === 0 ? startFirstTurn(s) : s;
    }
    case "next-turn": {
      if (state.phase !== "playing") return state;
      const cards = { ...state.cards };
      for (const iid of state.zones.battlefield) if (cards[iid].tapped) cards[iid] = { ...cards[iid], tapped: false };
      const casts = [...state.castsByTurn];
      while (casts.length < state.turn) casts.push(0);
      const s = draw(
        {
          ...state,
          cards,
          turn: state.turn + 1,
          landsPlayed: 0,
          pool: emptyPool(),
          landsByTurn: [...state.landsByTurn, countLands(state)],
          castsByTurn: casts,
        },
        1,
      );
      return log(s, `Turn ${s.turn}: untapped and drew a card.`);
    }
    case "draw": {
      const n = action.count ?? 1;
      return log(draw(state, n), `Drew ${n} card${n === 1 ? "" : "s"}.`);
    }
    case "move": {
      const from = zoneOf(state, action.iid);
      if (!from) return state;
      const card = state.cards[action.iid];
      if (from === action.to && action.to !== "library") return state;
      if (action.to === "command" && !card.isCommander) return state;

      if (card.isToken) {
        // Tokens cease to exist outside the battlefield.
        const rest = Object.fromEntries(Object.entries(state.cards).filter(([k]) => k !== action.iid));
        const gone: GameState = {
          ...state,
          cards: rest,
          zones: { ...state.zones, [from]: state.zones[from].filter((i) => i !== action.iid) },
        };
        return log(gone, `${card.name} token went to ${ZONE_LABEL[action.to]} and ceased to exist.`);
      }

      const zones = { ...state.zones, [from]: state.zones[from].filter((i) => i !== action.iid) };
      const target = zones[action.to];
      zones[action.to] =
        action.to === "library" && action.position !== "bottom" ? [action.iid, ...target] : [...target, action.iid];

      const cards = { ...state.cards, [action.iid]: { ...card, tapped: false, plusCounters: 0, counters: 0 } };
      const s: GameState = { ...state, zones, cards };

      if (from === "command" && action.to === "battlefield") {
        const tax = commanderTax(state, action.iid);
        s.commanderCasts = { ...s.commanderCasts, [action.iid]: (s.commanderCasts[action.iid] ?? 0) + 1 };
        if (state.turn >= 1) {
          s.castsByTurn = recordCast(state);
          if (s.commanderFirstCast[action.iid] === undefined) {
            s.commanderFirstCast = { ...s.commanderFirstCast, [action.iid]: state.turn };
          }
        }
        return log(s, `Cast ${card.name} from the command zone${tax ? ` (+${tax} tax)` : ""}.`);
      }
      if (from === "hand" && action.to === "battlefield") {
        if (card.isLand) {
          s.landsPlayed += 1;
          return log(s, `Played ${card.name}${s.landsPlayed > 1 ? ` (land #${s.landsPlayed} this turn)` : ""}.`);
        }
        s.castsByTurn = recordCast(state);
        return log(s, `Cast ${card.name}.`);
      }
      const where = action.to === "library" ? `the ${action.position === "bottom" ? "bottom" : "top"} of the library` : ZONE_LABEL[action.to];
      return log(s, `Moved ${card.name} from ${ZONE_LABEL[from]} to ${where}.`);
    }
    case "toggle-tap": {
      const card = state.cards[action.iid];
      if (!card || !state.zones.battlefield.includes(action.iid)) return state;
      return { ...state, cards: { ...state.cards, [action.iid]: { ...card, tapped: !card.tapped } } };
    }
    case "untap-all": {
      const cards = { ...state.cards };
      for (const iid of state.zones.battlefield) cards[iid] = { ...cards[iid], tapped: false };
      return { ...state, cards };
    }
    case "shuffle": {
      const [library, rng] = shuffle(state.zones.library, state.rng);
      return log({ ...state, rng, zones: { ...state.zones, library } }, "Shuffled the library.");
    }
    case "mill": {
      const milled = state.zones.library.slice(0, action.count);
      const s: GameState = {
        ...state,
        zones: {
          ...state.zones,
          library: state.zones.library.slice(milled.length),
          graveyard: [...state.zones.graveyard, ...milled],
        },
      };
      return log(s, `Milled ${milled.map((i) => state.cards[i].name).join(", ") || "nothing"}.`);
    }
    case "create-token": {
      const name = clean(action.token.name, 60);
      if (!name || !Number.isFinite(action.quantity)) return state;
      const onTable = state.zones.battlefield.filter((i) => state.cards[i].isToken).length;
      const quantity = Math.min(
        Math.max(1, Math.floor(action.quantity)),
        MAX_TOKEN_QUANTITY,
        MAX_TOKENS_ON_TABLE - onTable,
      );
      if (quantity < 1) return log(state, "Too many tokens on the table.");
      const typeLine = clean(action.token.typeLine, 100) || "Token";
      const power = clean(action.token.power, 4) || null;
      const toughness = clean(action.token.toughness, 4) || null;
      const cards = { ...state.cards };
      const created: string[] = [];
      for (let i = 0; i < quantity; i++) {
        const iid = `t${state.tokensCreated + i}`;
        cards[iid] = {
          iid,
          oracleId: `token:${name}`,
          name,
          isLand: false,
          isCommander: false,
          tapped: false,
          isToken: true,
          typeLine,
          power,
          toughness,
          plusCounters: 0,
          counters: 0,
        };
        created.push(iid);
      }
      const s: GameState = {
        ...state,
        cards,
        tokensCreated: state.tokensCreated + quantity,
        zones: { ...state.zones, battlefield: [...state.zones.battlefield, ...created] },
      };
      const pt = power && toughness ? ` ${power}/${toughness}` : "";
      return log(s, `Created ${quantity} ${name}${pt} token${quantity === 1 ? "" : "s"}.`);
    }
    case "set-tapped": {
      const cards = { ...state.cards };
      let changed = false;
      for (const iid of action.iids) {
        const c = cards[iid];
        if (!c || !state.zones.battlefield.includes(iid) || c.tapped === action.tapped) continue;
        cards[iid] = { ...c, tapped: action.tapped };
        changed = true;
      }
      return changed ? { ...state, cards } : state;
    }
    case "counter": {
      const card = state.cards[action.iid];
      if (!card || !state.zones.battlefield.includes(action.iid) || !Number.isFinite(action.delta)) return state;
      const field = action.kind === "plus" ? "plusCounters" : "counters";
      const value = Math.min(MAX_COUNTERS, Math.max(0, card[field] + Math.trunc(action.delta)));
      if (value === card[field]) return state;
      const label = action.kind === "plus" ? "+1/+1 counter" : "counter";
      const diff = value - card[field];
      return log(
        { ...state, cards: { ...state.cards, [action.iid]: { ...card, [field]: value } } },
        `${diff > 0 ? "Added" : "Removed"} ${Math.abs(diff)} ${label}${Math.abs(diff) === 1 ? "" : "s"} ${diff > 0 ? "to" : "from"} ${card.name} (now ${value}).`,
      );
    }
    case "look": {
      const { top, bottom, graveyard } = action;
      if (action.kind === "scry" && graveyard.length) return state;
      const all = [...top, ...bottom, ...graveyard];
      const n = all.length;
      if (n < 1 || n > MAX_LOOK) return state;
      const expected = new Set(state.zones.library.slice(0, n));
      if (expected.size !== n || new Set(all).size !== n || !all.every((i) => expected.has(i))) return state;
      const rest = state.zones.library.slice(n);
      const s: GameState = {
        ...state,
        zones: {
          ...state.zones,
          library: [...top, ...rest, ...bottom],
          graveyard: [...state.zones.graveyard, ...graveyard],
        },
      };
      const verb = action.kind === "scry" ? "Scried" : "Surveilled";
      const parts = [`${top.length} on top`, `${bottom.length} on the bottom`];
      if (action.kind === "surveil") parts.push(`${graveyard.length} in the graveyard`);
      return log(s, `${verb} ${n}: ${parts.join(", ")}.`);
    }
    case "search": {
      if (!state.zones.library.includes(action.iid)) return state;
      const card = state.cards[action.iid];
      const library = state.zones.library.filter((i) => i !== action.iid);
      const [shuffled, rng] = shuffle(library, state.rng);
      const zones = {
        ...state.zones,
        library: shuffled,
        [action.to]: [...state.zones[action.to], action.iid],
      };
      // Putting a land onto the battlefield from the library is not a land drop.
      return log(
        { ...state, rng, zones },
        `Searched the library for ${card.name}, put it ${action.to === "hand" ? "into your hand" : "onto the battlefield"} and shuffled.`,
      );
    }
    case "pool": {
      const current = state.pool[action.color];
      if (current === undefined || !Number.isFinite(action.delta)) return state;
      const value = Math.min(MAX_POOL, Math.max(0, current + Math.trunc(action.delta)));
      if (value === current) return state;
      return { ...state, pool: { ...state.pool, [action.color]: value } };
    }
    case "empty-pool":
      return { ...state, pool: emptyPool() };
    case "life": {
      const life = state.life + action.delta;
      return log({ ...state, life }, `Life ${action.delta > 0 ? "+" : ""}${action.delta} → ${life}.`);
    }
  }
}
