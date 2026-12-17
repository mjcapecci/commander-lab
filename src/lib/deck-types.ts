/** Client-safe card shape shared by analysis, the deck view and the goldfish table. */
export type DeckEntry = {
  oracleId: string;
  name: string;
  quantity: number;
  isCommander: boolean;
  manaCost: string | null;
  cmc: number;
  typeLine: string;
  oracleText: string | null;
  colorIdentity: string[];
  producedMana: string[];
  keywords: string[];
  imageNormal: string | null;
  backImageNormal: string | null;
  commanderLegal: boolean;
  priceUsd: string | null;
  /** Scryfall's game_changer flag; null/absent when unknown. */
  gameChanger?: boolean | null;
  /** Roles the user set for this card; null/absent means use the detected ones. */
  roleOverride?: string[] | null;
};

export const COLORS = ["W", "U", "B", "R", "G"] as const;
export type Color = (typeof COLORS)[number];

export const COLOR_NAMES: Record<Color | "C", string> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
  C: "Colorless",
};

export const isLand = (e: Pick<DeckEntry, "typeLine">) => /\bLand\b/.test(e.typeLine.split(" // ")[0]);
