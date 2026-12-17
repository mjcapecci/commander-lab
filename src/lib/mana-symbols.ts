// Scryfall's mana symbol SVGs are vendored in public/mana/ (file names match
// Scryfall's symbology, e.g. {W/U} -> WU.svg), so rendering never calls the API.

const KNOWN = new Set(
  (
    "0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 1000000 W U B R G C S X Y Z D L HW " +
    "2W 2U 2B 2R 2G WU WB UB UR BR BG RG RW GW GU CW CU CB CR CG " +
    "WP UP BP RP GP CP GUP GWP"
  ).split(" "),
);

const COLOR_NAME: Record<string, string> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
  C: "colorless",
};

export type ManaSymbol = {
  /** Text inside the braces, e.g. "W/U". */
  symbol: string;
  /** Path under /mana, or null when there is no SVG for it. */
  src: string | null;
  /** Text alternative, e.g. "white or blue mana". */
  alt: string;
};

function describe(symbol: string): string {
  if (/^\d+$/.test(symbol)) return `${symbol} generic mana`;
  if (symbol === "X" || symbol === "Y" || symbol === "Z") return `${symbol} mana`;
  if (symbol === "S") return "snow mana";
  if (symbol === "HW") return "half white mana";
  const parts = symbol.split("/");
  const phyrexian = parts[parts.length - 1] === "P";
  const rest = phyrexian ? parts.slice(0, -1) : parts;
  const names = rest.map((p) => (/^\d+$/.test(p) ? `${p} generic` : (COLOR_NAME[p] ?? p)));
  const base = names.join(" or ");
  return phyrexian ? `${base} mana or 2 life` : `${base} mana`;
}

export function manaSymbol(symbol: string): ManaSymbol {
  const key = symbol.replace(/\//g, "");
  return { symbol, src: KNOWN.has(key) ? `/mana/${key}.svg` : null, alt: describe(symbol) };
}

/** Parses "{2}{G}{G}" into symbols. Split/DFC costs use the front face. */
export function parseManaCost(cost: string | null | undefined): ManaSymbol[] {
  if (!cost) return [];
  return [...cost.split(" // ")[0].matchAll(/\{([^}]+)\}/g)].map((m) => manaSymbol(m[1]));
}

export const COLOR_ORDER = ["W", "U", "B", "R", "G"] as const;

/** Color identity in WUBRG order; colorless when empty. */
export function identitySymbols(colors: string[]): ManaSymbol[] {
  const ordered = COLOR_ORDER.filter((c) => colors.includes(c));
  return (ordered.length ? ordered : ["C"]).map(manaSymbol);
}
