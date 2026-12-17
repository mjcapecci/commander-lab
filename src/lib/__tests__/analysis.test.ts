import { describe, expect, it } from "vitest";

import { analyzeDeck, cardRoles, countPips, effectiveRoles, hypergeometric, hypergeometricAtLeast } from "../analysis";
import type { DeckEntry } from "../deck-types";

const entry = (over: Partial<DeckEntry>): DeckEntry => ({
  oracleId: over.name ?? "x",
  name: "Card",
  quantity: 1,
  isCommander: false,
  manaCost: null,
  cmc: 0,
  typeLine: "Artifact",
  oracleText: "",
  colorIdentity: [],
  producedMana: [],
  keywords: [],
  imageNormal: null,
  backImageNormal: null,
  commanderLegal: true,
  priceUsd: null,
  ...over,
});

describe("countPips", () => {
  it("counts colored and hybrid pips", () => {
    expect(countPips("{2}{G}{G}")).toMatchObject({ G: 2, W: 0 });
    expect(countPips("{W/U}{B/P}")).toMatchObject({ W: 0.5, U: 0.5, B: 1 });
  });
});

describe("cardRoles", () => {
  it("tags common staples", () => {
    expect(cardRoles({ typeLine: "Artifact", oracleText: "{T}: Add {C}{C}." })).toContain("ramp");
    expect(cardRoles({ typeLine: "Sorcery", oracleText: "Search your library for a basic land card, put it onto the battlefield tapped, then shuffle." })).toContain("ramp");
    expect(cardRoles({ typeLine: "Instant", oracleText: "Exile target creature. Its controller gains life equal to its power." })).toEqual(["removal"]);
    expect(cardRoles({ typeLine: "Sorcery", oracleText: "Destroy all creatures. They can't be regenerated." })).toEqual(["wipe"]);
    expect(cardRoles({ typeLine: "Instant", oracleText: "Counter target spell." })).toEqual(["counter"]);
    expect(cardRoles({ typeLine: "Sorcery", oracleText: "Search your library for a card, put that card into your hand, then shuffle. You lose 2 life." })).toContain("tutor");
    expect(cardRoles({ typeLine: "Instant", oracleText: "The owner of target permanent shuffles it into their library, then reveals the top card of their library." })).toEqual(["removal"]);
    expect(cardRoles({ typeLine: "Land", oracleText: "{T}: Add {G}." })).toEqual([]);
  });
});

describe("hypergeometric", () => {
  it("sums to 1 and matches a known value", () => {
    const total = Array.from({ length: 8 }, (_, k) => hypergeometric(99, 37, 7, k)).reduce((a, b) => a + b);
    expect(total).toBeCloseTo(1, 10);
    // P(at least 1 of 4 copies in 7 from 60) ≈ 0.3995
    expect(hypergeometricAtLeast(60, 4, 7, 1)).toBeCloseTo(0.3995, 3);
  });
});

describe("analyzeDeck", () => {
  it("flags identity, singleton and size problems", () => {
    const report = analyzeDeck([
      entry({ name: "Commander", isCommander: true, typeLine: "Legendary Creature — Elf", colorIdentity: ["G"], manaCost: "{2}{G}", cmc: 3 }),
      entry({ name: "Forest", quantity: 36, typeLine: "Basic Land — Forest", producedMana: ["G"] }),
      entry({ name: "Sol Ring", quantity: 2, manaCost: "{1}", cmc: 1, oracleText: "{T}: Add {C}{C}." }),
      entry({ name: "Counterspell", typeLine: "Instant", colorIdentity: ["U"], manaCost: "{U}{U}", cmc: 2 }),
    ]);
    expect(report.totalCards).toBe(40);
    expect(report.landCount).toBe(36);
    expect(report.colorIdentity).toEqual(["G"]);
    const messages = report.issues.map((i) => i.message).join("\n");
    expect(messages).toContain("Sol Ring: 2 copies");
    expect(messages).toContain("Counterspell is outside");
    expect(messages).toContain("40 cards");
    expect(messages).not.toContain("Forest:");
    expect(report.curve[1].permanents).toBe(2);
    expect(report.openingHand.keepable).toBeGreaterThan(0);
  });
});

describe("opening hand with MDFC lands", () => {
  const filler = (n: number) =>
    Array.from({ length: n }, (_, i) => entry({ name: `Spell ${i}`, oracleId: `s${i}`, typeLine: "Artifact" }));
  const land = entry({ name: "Forest", oracleId: "f", typeLine: "Basic Land - Forest", quantity: 30 });

  it("counts MDFC land backs as lands in the odds, but keeps the Lands stat separate", () => {
    const mdfc = entry({
      name: "Sea Gate Restoration // Sea Gate, Reborn",
      oracleId: "m",
      typeLine: "Sorcery // Land",
      quantity: 5,
    });
    const without = analyzeDeck([land, ...filler(70)]);
    const withMdfc = analyzeDeck([land, mdfc, ...filler(65)]);
    expect(withMdfc.landCount).toBe(30);
    expect(withMdfc.mdfcLandCount).toBe(5);
    const mean = (r: typeof without) => r.openingHand.landsDist.reduce((s, d) => s + d.lands * d.probability, 0);
    expect(mean(withMdfc)).toBeCloseTo(7 * 0.35, 5);
    expect(mean(without)).toBeCloseTo(7 * 0.3, 5);
  });
});

describe("role overrides", () => {
  const commander = entry({ name: "Cmdr", isCommander: true, typeLine: "Legendary Creature — Elf" });
  const ring = (over: Partial<DeckEntry> = {}) => entry({ name: "Sol Ring", oracleText: "{T}: Add {C}{C}.", ...over });
  const roleRow = (cards: DeckEntry[], role: string) =>
    analyzeDeck([commander, ...cards]).roles.find((r) => r.role === role)!;

  it("uses detected roles when there is no override", () => {
    expect(effectiveRoles(ring())).toEqual(["ramp"]);
    expect(effectiveRoles(ring({ roleOverride: null }))).toEqual(["ramp"]);
  });

  it("replaces detected roles; an empty override means no roles; unknown names are dropped", () => {
    expect(effectiveRoles(ring({ roleOverride: ["draw", "ramp", "bogus"] }))).toEqual(["ramp", "draw"]);
    expect(effectiveRoles(ring({ roleOverride: [] }))).toEqual([]);
  });

  it("feeds role counts and the opening-hand ramp odds", () => {
    const filler = entry({ name: "Filler" });
    expect(analyzeDeck([commander, ring(), filler]).openingHand.rampInOpener).toBeGreaterThan(0);
    expect(analyzeDeck([commander, ring({ roleOverride: [] }), filler]).openingHand.rampInOpener).toBe(0);
    expect(roleRow([ring({ roleOverride: [] })], "ramp").count).toBe(0);

    const added = roleRow([filler, entry({ name: "Odd", roleOverride: ["removal"] })], "removal");
    expect(added).toMatchObject({ count: 1, cards: ["Odd"] });
  });

  it("changes the low-role issues", () => {
    const issues = (cards: DeckEntry[]) => analyzeDeck([commander, ...cards]).issues.map((i) => i.message).join("\n");
    const many = (over: Partial<DeckEntry>) =>
      Array.from({ length: 10 }, (_, i) => entry({ name: `Rock ${i}`, ...over }));
    expect(issues(many({}))).toContain("Ramp: 0 found");
    expect(issues(many({ roleOverride: ["ramp"] }))).not.toContain("Ramp:");
  });
});
