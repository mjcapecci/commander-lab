// Recorded-style Scryfall card objects for the cards the e2e tests use.
// Images are omitted on purpose so the browser never fetches from the internet.

type Fixture = {
  id: string;
  oracle_id: string;
  name: string;
  layout: "normal";
  mana_cost?: string;
  cmc: number;
  type_line: string;
  oracle_text?: string;
  colors?: string[];
  color_identity: string[];
  produced_mana?: string[];
  keywords?: string[];
  legalities: { commander: "legal" };
  prices: { usd: string | null };
};

const card = (n: number, f: Omit<Fixture, "id" | "oracle_id" | "layout" | "legalities" | "prices">): Fixture => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  oracle_id: `11111111-0000-4000-8000-${String(n).padStart(12, "0")}`,
  layout: "normal",
  legalities: { commander: "legal" },
  prices: { usd: null },
  ...f,
});

export const FIXTURE_CARDS: Fixture[] = [
  card(1, {
    name: "Krenko, Mob Boss",
    mana_cost: "{2}{R}{R}",
    cmc: 4,
    type_line: "Legendary Creature — Goblin Warrior",
    oracle_text: "{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control.",
    colors: ["R"],
    color_identity: ["R"],
  }),
  card(2, {
    name: "Sol Ring",
    mana_cost: "{1}",
    cmc: 1,
    type_line: "Artifact",
    oracle_text: "{T}: Add {C}{C}.",
    colors: [],
    color_identity: [],
    produced_mana: ["C"],
  }),
  card(3, {
    name: "Goblin Chieftain",
    mana_cost: "{1}{R}{R}",
    cmc: 3,
    type_line: "Creature — Goblin",
    oracle_text: "Haste\nOther Goblins you control have haste.",
    colors: ["R"],
    color_identity: ["R"],
    keywords: ["Haste"],
  }),
  card(4, {
    name: "Lightning Bolt",
    mana_cost: "{R}",
    cmc: 1,
    type_line: "Instant",
    oracle_text: "Lightning Bolt deals 3 damage to any target.",
    colors: ["R"],
    color_identity: ["R"],
  }),
  card(5, {
    name: "Mountain",
    cmc: 0,
    type_line: "Basic Land — Mountain",
    oracle_text: "({T}: Add {R}.)",
    colors: [],
    color_identity: ["R"],
    produced_mana: ["R"],
  }),
];

const key = (s: string) => s.trim().toLowerCase();
export const findCard = (name: string) => FIXTURE_CARDS.find((c) => key(c.name) === key(name));

/** Typos the fuzzy endpoint recognises. Anything else is a 404. */
const TYPOS: Record<string, string> = { "sol rign": "Sol Ring" };
export const findFuzzy = (name: string) => {
  const real = TYPOS[key(name)];
  return real ? findCard(real) : findCard(name);
};
