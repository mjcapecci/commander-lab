import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { contrastRatio, parseTokens, TOKEN_PAIRS } from "../contrast";

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

/** The text of one CSS rule, from its selector to its closing brace. */
function block(start: string): string {
  const i = css.indexOf(start);
  if (i < 0) throw new Error(`Missing ${start}`);
  return css.slice(i, css.indexOf("}", i));
}

// The three places the tokens are declared: light, dark by attribute, dark by media query.
const light = parseTokens(block(":root {"));
const dark = parseTokens(block(':root[data-theme="dark"] {'));
const darkMedia = parseTokens(block(":root:not([data-theme]) {"));

describe("contrastRatio", () => {
  it("matches known values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
  });
});

describe("theme tokens meet WCAG AA", () => {
  it("keeps the media-query dark theme identical to the attribute one", () => {
    expect(darkMedia).toEqual(dark);
  });

  for (const [name, tokens] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    describe(name, () => {
      for (const p of TOKEN_PAIRS) {
        it(`${p.fg} on ${p.bg} (${p.use}) is at least ${p.min}:1`, () => {
          expect(tokens[p.fg], `--${p.fg}`).toBeDefined();
          expect(tokens[p.bg], `--${p.bg}`).toBeDefined();
          expect(contrastRatio(tokens[p.fg], tokens[p.bg])).toBeGreaterThanOrEqual(p.min);
        });
      }
    });
  }
});
