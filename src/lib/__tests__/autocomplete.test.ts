import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { createTestDb, seedUsers } from "@/test/db";

import { autocompleteCardNames, clearAutocompleteCache } from "../autocomplete";
import { UserError } from "../errors";
import { consumeAutocompleteQuota } from "../limits";

const env = { ...process.env };

describe("autocompleteCardNames", () => {
  beforeEach(() => {
    clearAutocompleteCache();
    process.env.SCRYFALL_API_URL = "http://scryfall.test";
  });
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
  });

  it("calls only the autocomplete endpoint with the query URL-encoded", async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: ["Sol Ring"] }));
    vi.stubGlobal("fetch", fetchMock);
    const names = await autocompleteCardNames("sol & http://evil.test/?x=1");
    expect(names).toEqual(["Sol Ring"]);
    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url).toBe(`http://scryfall.test/cards/autocomplete?q=${encodeURIComponent("sol & http://evil.test/?x=1")}`);
  });

  it("caches results, ignoring case and extra spaces", async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: ["Sol Ring"] }));
    vi.stubGlobal("fetch", fetchMock);
    await autocompleteCardNames("Sol  Ri");
    await autocompleteCardNames("sol ri");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not call Scryfall for queries outside 2 to 60 characters", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await autocompleteCardNames("s")).toEqual([]);
    expect(await autocompleteCardNames("x".repeat(61))).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("turns a Scryfall 429 into a user error and hides other failures", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    await expect(autocompleteCardNames("sol")).rejects.toThrow(UserError);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    await expect(autocompleteCardNames("sol")).rejects.not.toBeInstanceOf(UserError);
  });
});

describe("consumeAutocompleteQuota", () => {
  beforeAll(async () => {
    await seedUsers(await createTestDb(), "a", "b");
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("limits each user per minute", async () => {
    process.env.AUTOCOMPLETE_PER_MINUTE = "2";
    const now = new Date("2030-01-01T10:15:10Z");
    await consumeAutocompleteQuota(db, "a", now);
    await consumeAutocompleteQuota(db, "a", now);
    await expect(consumeAutocompleteQuota(db, "a", now)).rejects.toThrow(UserError);
    await consumeAutocompleteQuota(db, "b", now);
    await consumeAutocompleteQuota(db, "a", new Date("2030-01-01T10:16:00Z"));
  });
});
