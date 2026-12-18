/** WCAG 2.x contrast math, used to keep the color tokens in globals.css accessible. */

export function parseHex(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Not a 6-digit hex color: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio between two opaque colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Reads `--name: #rrggbb;` declarations from a CSS block. */
export function parseTokens(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)) out[m[1]] = m[2];
  return out;
}

export type TokenPair = { fg: string; bg: string; min: number; use: string };

const TEXT = 4.5;
const UI = 3;

/** Foreground/background token pairs the app actually renders, with the WCAG AA minimum for each. */
export const TOKEN_PAIRS: TokenPair[] = [
  ...(["background", "surface", "surface-2"] as const).flatMap((bg) => [
    { fg: "foreground", bg, min: TEXT, use: "body text" },
    { fg: "muted", bg, min: TEXT, use: "secondary text" },
    { fg: "faint", bg, min: TEXT, use: "hint text" },
    { fg: "accent", bg, min: TEXT, use: "links and accent text" },
    { fg: "danger", bg, min: TEXT, use: "error text" },
    { fg: "warning", bg, min: TEXT, use: "warning text" },
    { fg: "success", bg, min: TEXT, use: "success text" },
  ]),
  { fg: "accent-fg", bg: "accent", min: TEXT, use: "primary button text" },
  { fg: "foreground", bg: "felt", min: TEXT, use: "text on the goldfish table" },
  { fg: "muted", bg: "felt", min: TEXT, use: "labels on the goldfish table" },
  { fg: "accent", bg: "surface", min: UI, use: "focus ring and active borders" },
  { fg: "accent", bg: "background", min: UI, use: "focus ring on the page" },
  { fg: "series-1", bg: "surface", min: UI, use: "chart series 1" },
  { fg: "series-2", bg: "surface", min: UI, use: "chart series 2" },
  { fg: "border-strong", bg: "surface", min: UI, use: "input borders" },
  { fg: "border-strong", bg: "background", min: UI, use: "input borders on the page" },
];
