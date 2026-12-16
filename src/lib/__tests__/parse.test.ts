import { describe, expect, it } from "vitest";

import { cleanCardName, formatDecklist, parseDecklist } from "../decklist/parse";

describe("cleanCardName", () => {
  it("strips set codes, collector numbers and foil markers", () => {
    expect(cleanCardName("Sol Ring (C21) 263 *F*").name).toBe("Sol Ring");
    expect(cleanCardName("Lightning Bolt (PLST) M10-146").name).toBe("Lightning Bolt");
  });
  it("detects commander tags", () => {
    expect(cleanCardName("Atraxa, Praetors' Voice [Commander{top}]")).toMatchObject({
      name: "Atraxa, Praetors' Voice",
      commanderTag: true,
    });
    expect(cleanCardName("Atraxa, Praetors' Voice (ONE) 1 *CMDR*").commanderTag).toBe(true);
  });
  it("normalizes split card separators", () => {
    expect(cleanCardName("Fire/Ice").name).toBe("Fire // Ice");
    expect(cleanCardName("Fire // Ice").name).toBe("Fire // Ice");
  });
});

describe("parseDecklist", () => {
  it("handles a Moxfield-style export with sections", () => {
    const r = parseDecklist(`Commander
1 Atraxa, Praetors' Voice (2X2) 190

Deck
1 Sol Ring (C21) 263
1x Arcane Signet
Command Tower
10 Forest

Sideboard
1 Lightning Greaves`);
    expect(r.cards).toEqual([
      { name: "Atraxa, Praetors' Voice", quantity: 1, isCommander: true },
      { name: "Sol Ring", quantity: 1, isCommander: false },
      { name: "Arcane Signet", quantity: 1, isCommander: false },
      { name: "Command Tower", quantity: 1, isCommander: false },
      { name: "Forest", quantity: 10, isCommander: false },
    ]);
    expect(r.skipped).toEqual([{ section: "Sideboard", count: 1 }]);
  });

  it("merges duplicates and ignores comments and maybeboard tags", () => {
    const r = parseDecklist(`// my deck
1 Forest
2 Forest
1 Some Card [Maybeboard{noDeck}]`);
    expect(r.cards).toEqual([{ name: "Forest", quantity: 3, isCommander: false }]);
    expect(r.skipped[0].count).toBe(1);
  });

  it("recognizes header variants", () => {
    const r = parseDecklist(`// Commander (1)
1 Krenko, Mob Boss
# Creatures:
1 Goblin Lackey`);
    expect(r.cards.map((c) => c.isCommander)).toEqual([true, false]);
  });

  it("round-trips through formatDecklist", () => {
    const cards = [
      { name: "Krenko, Mob Boss", quantity: 1, isCommander: true },
      { name: "Mountain", quantity: 30, isCommander: false },
    ];
    expect(parseDecklist(formatDecklist(cards)).cards).toEqual(cards);
  });
});
