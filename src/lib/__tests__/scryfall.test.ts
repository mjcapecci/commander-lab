import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { card } from "@/db/schema";
import { createTestDb } from "@/test/db";

import { UserError } from "../errors";
import { resolveCardNames } from "../scryfall";

const fakeCard = (name: string) => ({
  id: `sf-${name}`,
  oracle_id: `or-${name}`,
  name,
  layout: "normal",
  mana_cost: "{1}",
  cmc: 1,
  type_line: "Artifact",
  color_identity: [] as string[],
});

/** Mocks Scryfall: `known` names exist; `fuzzy` maps a typo to the real name. */
function mockScryfall(known: string[], fuzzy: Record<string, string> = {}) {
  const calls: { url: string; names?: string[] }[] = [];
  const fn = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("/cards/collection")) {
      const names = (JSON.parse(String(init?.body)).identifiers as { name: string }[]).map((i) => i.name);
      calls.push({ url: u, names });
      return Response.json({
        data: names.filter((n) => known.includes(n)).map(fakeCard),
        not_found: names.filter((n) => !known.includes(n)).map((name) => ({ name })),
      });
    }
    calls.push({ url: u });
    const q = new URL(u).searchParams.get("fuzzy")!;
    return fuzzy[q] ? Response.json(fakeCard(fuzzy[q])) : new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}

describe("resolveCardNames", () => {
  beforeEach(async () => {
    await createTestDb();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("splits more than 75 names across collection requests", async () => {
    const names = Array.from({ length: 160 }, (_, i) => `Card ${i}`);
    const { calls } = mockScryfall(names);
    const res = await resolveCardNames(names);
    expect(calls.map((c) => c.names?.length)).toEqual([75, 75, 10]);
    expect(res.resolved.size).toBe(160);
    expect(res.notFound).toEqual([]);
  });

  it("uses SCRYFALL_API_URL when set, and the public API otherwise", async () => {
    const { calls } = mockScryfall(["Sol Ring"]);
    await resolveCardNames(["Sol Ring"]);
    expect(calls[0].url).toBe("https://api.scryfall.com/cards/collection");

    vi.stubEnv("SCRYFALL_API_URL", "http://127.0.0.1:4010/");
    const other = mockScryfall(["Mountain"]);
    await resolveCardNames(["Mountain"]);
    expect(other.calls[0].url).toBe("http://127.0.0.1:4010/cards/collection");
    vi.unstubAllEnvs();
  });

  it("falls back to fuzzy search for misspellings and reports the correction", async () => {
    mockScryfall(["Sol Ring"], { "Sol Rign": "Sol Ring" });
    const res = await resolveCardNames(["Sol Rign"]);
    expect(res.resolved.get("Sol Rign")?.name).toBe("Sol Ring");
    expect(res.corrected).toEqual([{ input: "Sol Rign", matched: "Sol Ring" }]);
    expect(res.notFound).toEqual([]);
  });

  it("reports unknown names as not found", async () => {
    mockScryfall(["Sol Ring"]);
    const res = await resolveCardNames(["Sol Ring", "Totally Fake Card"]);
    expect(res.notFound).toEqual(["Totally Fake Card"]);
    expect(res.resolved.has("Sol Ring")).toBe(true);
    expect(res.corrected).toEqual([]);
  });

  it("serves cached cards without fetching", async () => {
    const first = mockScryfall(["Sol Ring"]);
    await resolveCardNames(["Sol Ring"]);
    expect(first.fn).toHaveBeenCalledTimes(1);

    const second = mockScryfall(["Sol Ring"]);
    const res = await resolveCardNames(["sol ring"]);
    expect(second.fn).not.toHaveBeenCalled();
    expect(res.resolved.get("sol ring")?.name).toBe("Sol Ring");
  });

  it("refetches cards older than the cache age", async () => {
    mockScryfall(["Sol Ring"]);
    await resolveCardNames(["Sol Ring"]);
    const old = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);
    await db.update(card).set({ updatedAt: old }).where(eq(card.name, "Sol Ring"));

    const again = mockScryfall(["Sol Ring"]);
    const res = await resolveCardNames(["Sol Ring"]);
    expect(again.fn).toHaveBeenCalledTimes(1);
    expect(res.resolved.get("Sol Ring")!.updatedAt.getTime()).toBeGreaterThan(old.getTime());
  });

  it("stores game_changer and refetches rows cached without it, in one batch", async () => {
    mockScryfall(["Sol Ring", "Mana Crypt"]);
    await resolveCardNames(["Sol Ring", "Mana Crypt"]);
    await db.update(card).set({ gameChanger: null });

    const again = mockScryfall(["Sol Ring", "Mana Crypt"]);
    const res = await resolveCardNames(["Sol Ring", "Mana Crypt"]);
    expect(again.calls).toHaveLength(1);
    expect(res.resolved.get("Sol Ring")!.gameChanger).toBe(false);

    const third = mockScryfall(["Sol Ring"]);
    await resolveCardNames(["Sol Ring"]);
    expect(third.fn).not.toHaveBeenCalled();
  });

  it("turns a Scryfall 429 into a plain error and saves nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    const err = await resolveCardNames(["Mox Pearl"]).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.message).toMatch(/Card lookup is busy/);
    expect(await db.select().from(card).where(eq(card.name, "Mox Pearl"))).toHaveLength(0);
  });

  it("does the same when a fuzzy lookup is limited after a partial collection result", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) =>
        String(url).endsWith("/cards/collection")
          ? Response.json({ data: [fakeCard("Mox Jet")], not_found: [{ name: "Mox Typo" }] })
          : new Response("{}", { status: 429 }),
      ),
    );
    await expect(resolveCardNames(["Mox Jet", "Mox Typo"])).rejects.toThrow(/Card lookup is busy/);
    expect(await db.select().from(card).where(eq(card.name, "Mox Jet"))).toHaveLength(0);
  });
});
