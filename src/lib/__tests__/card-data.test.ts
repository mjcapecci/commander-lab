import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { deckCard } from "@/db/schema";
import { createTestDb, seedUsers } from "@/test/db";

import { costManaValue, curveCmc } from "../card-data";
import { getDeck, importDeck } from "../decks";
import { resolveCardNames } from "../scryfall";
import { scryfallUserAgent } from "../user-agent";
import { version } from "../../../package.json";

describe("costManaValue", () => {
  it("sums generic and colored symbols", () => {
    expect(costManaValue("{1}{R}")).toBe(2);
    expect(costManaValue("{3}{U}{U}")).toBe(5);
    expect(costManaValue(null)).toBe(0);
  });
  it("handles X, hybrid and phyrexian symbols", () => {
    expect(costManaValue("{X}{R}")).toBe(1);
    expect(costManaValue("{2/W}{2/W}")).toBe(4);
    expect(costManaValue("{W/U}{B/P}")).toBe(2);
    expect(costManaValue("{S}{C}")).toBe(2);
  });
});

describe("curveCmc", () => {
  const fireIce = {
    layout: "split",
    cmc: 4,
    faces: [{ manaCost: "{1}{R}" }, { manaCost: "{1}{U}" }],
  };
  it("uses the cheaper half of a split card", () => {
    expect(curveCmc(fireIce)).toBe(2);
    expect(curveCmc({ layout: "split", cmc: 6, faces: [{ manaCost: "{1}{B}" }, { manaCost: "{3}{B}" }] })).toBe(2);
  });
  it("leaves other layouts alone", () => {
    expect(curveCmc({ ...fireIce, layout: "modal_dfc" })).toBe(4);
    expect(curveCmc({ layout: "normal", cmc: 3, faces: [] })).toBe(3);
  });
  it("falls back to cmc when faces are missing", () => {
    expect(curveCmc({ layout: "split", cmc: 4, faces: [] })).toBe(4);
  });
});

describe("split cards in a deck", () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeAll(async () => {
    await seedUsers(await createTestDb(), "alice");
  });

  it("puts Fire // Ice at 2 on the curve while keeping both costs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [
            {
              id: "sf-fire",
              oracle_id: "or-fire",
              name: "Fire // Ice",
              layout: "split",
              mana_cost: "{1}{R} // {1}{U}",
              cmc: 4,
              type_line: "Instant // Instant",
              color_identity: ["R", "U"],
              card_faces: [
                { name: "Fire", mana_cost: "{1}{R}", type_line: "Instant" },
                { name: "Ice", mana_cost: "{1}{U}", type_line: "Instant" },
              ],
            },
          ],
          not_found: [],
        }),
      ),
    );
    const { deckId } = await importDeck({ userId: "alice", name: "T", text: "1 Fire // Ice", allowMissing: true });
    const d = await getDeck("alice", deckId!);
    expect(d!.entries[0].cmc).toBe(2);
    expect(d!.entries[0].manaCost).toBe("{1}{R} // {1}{U}");
    await db.delete(deckCard).where(eq(deckCard.deckId, deckId!));
  });
});

describe("scryfallUserAgent", () => {
  it("defaults to the package version", () => {
    expect(scryfallUserAgent({})).toBe(`CommanderLab/${version}`);
    expect(scryfallUserAgent({ SCRYFALL_USER_AGENT: "  " })).toBe(`CommanderLab/${version}`);
  });
  it("uses SCRYFALL_USER_AGENT when set", () => {
    expect(scryfallUserAgent({ SCRYFALL_USER_AGENT: "MyApp/2 (me@example.com)" })).toBe("MyApp/2 (me@example.com)");
  });
  it("is sent on Scryfall requests", async () => {
    await createTestDb();
    const fn = vi.fn(async () => Response.json({ data: [], not_found: [{ name: "Nope" }] }));
    vi.stubGlobal("fetch", fn);
    vi.stubEnv("SCRYFALL_USER_AGENT", "Test/9");
    await resolveCardNames(["Nope"]).catch(() => {});
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    const init = (fn.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>)["User-Agent"]).toBe("Test/9");
  });
});
