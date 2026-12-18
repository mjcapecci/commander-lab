import { describe, expect, it } from "vitest";

import { analyzeDeck } from "../analysis";
import { estimateBracket, isExtraTurn, isMassLandDenial } from "../bracket";
import type { DeckEntry } from "../deck-types";

const entry = (over: Partial<DeckEntry>): DeckEntry => ({
  oracleId: over.name ?? "x",
  name: "Card",
  quantity: 1,
  isCommander: false,
  manaCost: null,
  cmc: 0,
  typeLine: "Sorcery",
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

const gcs = (n: number) =>
  Array.from({ length: n }, (_, i) => entry({ name: `GC ${i}`, gameChanger: true }));
const turns = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    entry({ name: `Turn ${i}`, oracleText: "Target player takes an extra turn after this one." }),
  );
const tutors = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    entry({ name: `Tutor ${i}`, oracleText: "Search your library for a card, put it into your hand." }),
  );

describe("detection", () => {
  it("finds mass land denial", () => {
    expect(isMassLandDenial({ oracleText: "Destroy all lands." })).toBe(true);
    expect(isMassLandDenial({ oracleText: "Each player sacrifices four lands of their choice." })).toBe(true);
    expect(isMassLandDenial({ oracleText: "Destroy target land." })).toBe(false);
    expect(isMassLandDenial({ oracleText: null })).toBe(false);
    expect(isMassLandDenial({ oracleText: "Destroy all nonbasic lands." })).toBe(true);
    expect(isMassLandDenial({ oracleText: "Destroy all Islands." })).toBe(true);
    expect(isMassLandDenial({ oracleText: "Return all lands to their owners' hands." })).toBe(true);
    expect(isMassLandDenial({ oracleText: "Lands you control don't untap during your untap step." })).toBe(true);
    expect(isMassLandDenial({ oracleText: "Players can't untap more than one land during their untap steps." })).toBe(true);
  });
  it("finds extra-turn cards", () => {
    expect(isExtraTurn({ oracleText: "Take an extra turn after this one." })).toBe(true);
    expect(isExtraTurn({ oracleText: "Target player takes an extra turn after this one." })).toBe(true);
    expect(isExtraTurn({ oracleText: "Draw a card." })).toBe(false);
    expect(isExtraTurn({ oracleText: "Your opponents can't take extra turns." })).toBe(false);
  });
});

describe("estimateBracket", () => {
  it("defaults to bracket 2 with a no-flags reason", () => {
    const est = estimateBracket([entry({ name: "Plain" })]);
    expect(est.bracket).toBe(2);
    expect(est.reasons[0]).toMatch(/No Game Changers/);
  });
  it("puts 1 to 3 game changers in bracket 3", () => {
    expect(estimateBracket(gcs(1)).bracket).toBe(3);
    const est = estimateBracket(gcs(3));
    expect(est.bracket).toBe(3);
    expect(est.reasons).toEqual(["3 Game Changers → at least bracket 3"]);
    expect(estimateBracket(gcs(1)).reasons).toEqual(["1 Game Changer → at least bracket 3"]);
  });
  it("puts 4 or more game changers in bracket 4", () => {
    expect(estimateBracket(gcs(4)).bracket).toBe(4);
  });
  it("surfaces unknown game changer flags instead of assuming false", () => {
    const est = estimateBracket([
      entry({ gameChanger: null, quantity: 2 }),
      entry({}),
      entry({ gameChanger: false }),
    ]);
    expect(est.unknownCount).toBe(3);
    expect(estimateBracket([entry({ gameChanger: false })]).unknownCount).toBe(0);
  });
  it("puts mass land denial in bracket 4", () => {
    const est = estimateBracket([entry({ name: "Armageddon", oracleText: "Destroy all lands." })]);
    expect(est.bracket).toBe(4);
    expect(est.counts.massLandDenial.cards).toEqual(["Armageddon"]);
  });
  it("allows one extra turn card, but not a chain", () => {
    expect(estimateBracket(turns(1)).bracket).toBe(2);
    expect(estimateBracket(turns(2)).bracket).toBe(3);
    expect(estimateBracket(turns(3)).bracket).toBe(4);
  });
  it("counts tutors from oracle text, quantities and user overrides", () => {
    expect(estimateBracket(tutors(3)).bracket).toBe(2);
    expect(estimateBracket(tutors(4)).bracket).toBe(3);
    const withOverride = [...tutors(3), entry({ name: "Mine", roleOverride: ["tutor"] })];
    expect(estimateBracket(withOverride).bracket).toBe(3);
    const removed = tutors(4).map((e) => ({ ...e, roleOverride: [] }));
    expect(estimateBracket(removed).bracket).toBe(2);
  });
  it("takes the highest bracket and lists every reason", () => {
    const est = estimateBracket([...gcs(1), ...tutors(4), entry({ oracleText: "Destroy all lands." })]);
    expect(est.bracket).toBe(4);
    expect(est.reasons).toHaveLength(3);
  });
  it("is included in the deck report", () => {
    expect(analyzeDeck(gcs(2)).bracket.bracket).toBe(3);
  });
});
