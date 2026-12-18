import { describe, expect, it } from "vitest";

import { carryOverCommanders, collapseLines, diffDecks, type DiffRow } from "../deck-diff";

const row = (name: string, quantity = 1, isCommander = false): DiffRow => ({
  oracleId: `or-${name}`,
  name,
  quantity,
  isCommander,
});

describe("diffDecks", () => {
  it("reports no changes for the same deck in a different order", () => {
    const a = [row("Sol Ring"), row("Forest", 30)];
    const diff = diffDecks(a, [...a].reverse());
    expect(diff.hasChanges).toBe(false);
    expect(diff.unchanged).toBe(2);
  });

  it("finds added and removed cards", () => {
    const diff = diffDecks([row("Sol Ring"), row("Mind Stone")], [row("Sol Ring"), row("Arcane Signet")]);
    expect(diff.added.map((r) => r.name)).toEqual(["Arcane Signet"]);
    expect(diff.removed.map((r) => r.name)).toEqual(["Mind Stone"]);
    expect(diff.unchanged).toBe(1);
    expect(diff.hasChanges).toBe(true);
  });

  it("finds quantity changes without calling them add or remove", () => {
    const diff = diffDecks([row("Forest", 30)], [row("Forest", 28)]);
    expect(diff.quantityChanged).toEqual([{ oracleId: "or-Forest", name: "Forest", from: 30, to: 28 }]);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
  });

  it("finds a commander swap between cards already in the deck", () => {
    const diff = diffDecks([row("A", 1, true), row("B")], [row("A"), row("B", 1, true)]);
    expect(diff.commanderRemoved.map((r) => r.name)).toEqual(["A"]);
    expect(diff.commanderAdded.map((r) => r.name)).toEqual(["B"]);
    expect(diff.added).toEqual([]);
  });

  it("counts a commander entering or leaving the deck as a commander change too", () => {
    const diff = diffDecks([row("Old", 1, true)], [row("New", 1, true)]);
    expect(diff.added.map((r) => r.name)).toEqual(["New"]);
    expect(diff.removed.map((r) => r.name)).toEqual(["Old"]);
    expect(diff.commanderAdded.map((r) => r.name)).toEqual(["New"]);
    expect(diff.commanderRemoved.map((r) => r.name)).toEqual(["Old"]);
  });

  it("compares by oracle id, not name", () => {
    const diff = diffDecks([{ ...row("Fire // Ice"), oracleId: "x" }], [{ ...row("Fire / Ice"), oracleId: "x" }]);
    expect(diff.hasChanges).toBe(false);
  });

  it("handles an empty current deck", () => {
    const diff = diffDecks([], [row("A")]);
    expect(diff.added).toHaveLength(1);
    expect(diff.unchanged).toBe(0);
  });
});

describe("carryOverCommanders", () => {
  it("keeps current commanders that are still present when the new list marks none", () => {
    const out = carryOverCommanders([row("A", 1, true), row("B")], [row("A"), row("C")]);
    expect(out.map((r) => r.isCommander)).toEqual([true, false]);
  });

  it("leaves the list alone when it marks a commander", () => {
    const next = [row("A"), row("B", 1, true)];
    expect(carryOverCommanders([row("A", 1, true), row("B")], next)).toEqual(next);
  });
});

describe("collapseLines", () => {
  it("merges lines that resolve to one card and drops unresolved ones", () => {
    const resolved = new Map([
      ["Fire/Ice", { oracleId: "x", name: "Fire // Ice" }],
      ["Fire // Ice", { oracleId: "x", name: "Fire // Ice" }],
    ]);
    const rows = collapseLines(
      [
        { name: "Fire/Ice", quantity: 1, isCommander: false },
        { name: "Fire // Ice", quantity: 2, isCommander: true },
        { name: "Nope", quantity: 1, isCommander: false },
      ],
      resolved,
    );
    expect(rows).toEqual([{ oracleId: "x", name: "Fire // Ice", quantity: 3, isCommander: true }]);
  });
});
