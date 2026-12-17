import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { identitySymbols, manaSymbol, parseManaCost } from "../mana-symbols";

describe("parseManaCost", () => {
  it("parses symbols with alt text", () => {
    const s = parseManaCost("{2}{G}{G}");
    expect(s.map((x) => x.src)).toEqual(["/mana/2.svg", "/mana/G.svg", "/mana/G.svg"]);
    expect(s[0].alt).toBe("2 generic mana");
    expect(s[1].alt).toBe("green mana");
  });
  it("handles hybrid and phyrexian", () => {
    expect(manaSymbol("W/U")).toMatchObject({ src: "/mana/WU.svg", alt: "white or blue mana" });
    expect(manaSymbol("2/B")).toMatchObject({ src: "/mana/2B.svg", alt: "2 generic or black mana" });
    expect(manaSymbol("G/P")).toMatchObject({ src: "/mana/GP.svg", alt: "green mana or 2 life" });
  });
  it("uses the front face and tolerates empty input", () => {
    expect(parseManaCost("{R} // {1}{U}")).toHaveLength(1);
    expect(parseManaCost(null)).toEqual([]);
  });
  it("has no SVG for unknown symbols", () => {
    expect(manaSymbol("Q/Q").src).toBeNull();
  });
  it("only references files that exist", () => {
    for (const sym of ["W", "U", "B", "R", "G", "C", "S", "X", "16", "W/U", "2/W", "G/U/P", "HW"]) {
      const { src } = manaSymbol(sym);
      expect(src && existsSync(path.join(process.cwd(), "public", src))).toBe(true);
    }
  });
});

describe("identitySymbols", () => {
  it("orders WUBRG and falls back to colorless", () => {
    expect(identitySymbols(["G", "W"]).map((s) => s.symbol)).toEqual(["W", "G"]);
    expect(identitySymbols([]).map((s) => s.symbol)).toEqual(["C"]);
  });
});
