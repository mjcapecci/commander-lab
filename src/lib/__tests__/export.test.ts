import { describe, expect, it } from "vitest";

import { exportDecklist, exportFileName } from "../decklist/export";
import { parseDecklist } from "../decklist/parse";

const cards = [
  { name: "Atraxa, Praetors' Voice", quantity: 1, isCommander: true },
  { name: "Sol Ring", quantity: 1, isCommander: false },
  { name: "Fire // Ice", quantity: 1, isCommander: false },
  { name: "Island", quantity: 12, isCommander: false },
];
const sorted = <T extends { name: string }>(l: T[]) => [...l].sort((a, b) => a.name.localeCompare(b.name));

describe("exportDecklist", () => {
  it("writes Commander and Deck sections", () => {
    expect(exportDecklist(cards)).toBe(
      "Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring\n1 Fire // Ice\n12 Island\n",
    );
  });
  it("round-trips through parseDecklist", () => {
    expect(sorted(parseDecklist(exportDecklist(cards)).cards)).toEqual(sorted(cards));
  });
  it("writes MTGO format with the commander last", () => {
    const text = exportDecklist(cards, "mtgo");
    expect(text).toBe("1 Sol Ring\n1 Fire // Ice\n12 Island\n\n1 Atraxa, Praetors' Voice\n");
    // MTGO has no commander marker, so only names and quantities survive.
    const parsed = parseDecklist(text).cards.map(({ name, quantity }) => ({ name, quantity }));
    expect(sorted(parsed)).toEqual(sorted(cards.map(({ name, quantity }) => ({ name, quantity }))));
  });
  it("handles decks without a commander", () => {
    expect(exportDecklist([cards[1]])).toBe("Deck\n1 Sol Ring\n");
  });
});

describe("exportFileName", () => {
  it("makes a safe name", () => {
    expect(exportFileName("Atraxa: /Superfriends?")).toBe("Atraxa-Superfriends.txt");
    expect(exportFileName("???")).toBe("decklist.txt");
  });
});
