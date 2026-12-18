import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDb } from "@/test/db";

import { cardsNeedingRefresh, refreshDeckCards, REFRESH_MAX_CARDS, resetRefreshCooldown } from "../card-refresh";
import type { DeckEntry } from "../deck-types";

const entry = (name: string, gameChanger: boolean | null): DeckEntry => ({
  oracleId: name,
  name,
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
  gameChanger,
});

function mockScryfall() {
  const fn = vi.fn(async (_url: string | URL, init?: RequestInit) => {
    const names = (JSON.parse(String(init?.body)).identifiers as { name: string }[]).map((i) => i.name);
    return Response.json({
      data: names.map((name) => ({
        id: `sf-${name}`,
        oracle_id: `or-${name}`,
        name,
        layout: "normal",
        cmc: 1,
        type_line: "Artifact",
        color_identity: [],
        game_changer: name === "Mana Crypt",
      })),
      not_found: [],
    });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("refreshDeckCards", () => {
  beforeEach(async () => {
    await createTestDb();
    resetRefreshCooldown();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("only picks cards with an unknown flag", () => {
    expect(cardsNeedingRefresh([entry("A", null), entry("B", false), entry("C", true)])).toEqual(["A"]);
  });

  it("does nothing when every flag is known", async () => {
    const fn = mockScryfall();
    expect(await refreshDeckCards("d1", [entry("A", false)])).toBe(0);
    expect(fn).not.toHaveBeenCalled();
  });

  it("caps the batch and refreshes a deck at most once per cooldown", async () => {
    const fn = mockScryfall();
    const entries = Array.from({ length: 100 }, (_, i) => entry(`Card ${i}`, null));
    expect(await refreshDeckCards("d1", entries, 1_000)).toBe(REFRESH_MAX_CARDS);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(await refreshDeckCards("d1", entries, 2_000)).toBe(0);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(await refreshDeckCards("d1", entries, 1_000 + 10 * 60 * 1000)).toBe(REFRESH_MAX_CARDS);
  });

  it("swallows Scryfall failures", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await refreshDeckCards("d2", [entry("A", null)])).toBe(0);
  });
});
