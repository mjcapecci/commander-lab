import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { createTestDb, seedUsers } from "@/test/db";

import { authRateLimitConfig, authRateLimitRules } from "../auth-rate-limits";
import { importDeck } from "../decks";
import { UserError } from "../errors";
import { assertDeckCapacity, consumeImportQuota } from "../limits";
import { createThrottle } from "../throttle";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  vi.unstubAllGlobals();
});

describe("consumeImportQuota", () => {
  beforeAll(async () => {
    await seedUsers(await createTestDb(), "a", "b");
  });

  it("allows IMPORT_HOURLY_LIMIT imports per user per hour, then throws a plain error", async () => {
    process.env.IMPORT_HOURLY_LIMIT = "2";
    const now = new Date("2030-01-01T10:15:00Z");
    await consumeImportQuota(db, "a", now);
    await consumeImportQuota(db, "a", now);
    await expect(consumeImportQuota(db, "a", now)).rejects.toThrow(UserError);
    await expect(consumeImportQuota(db, "a", now)).rejects.toThrow(/Import limit reached \(2 per hour\)/);
    // Other users and the next hour are unaffected.
    await consumeImportQuota(db, "b", now);
    await consumeImportQuota(db, "a", new Date("2030-01-01T11:00:00Z"));
  });

  it("defaults to 30 per hour", async () => {
    delete process.env.IMPORT_HOURLY_LIMIT;
    const now = new Date("2031-01-01T10:00:00Z");
    for (let i = 0; i < 30; i++) await consumeImportQuota(db, "b", now);
    await expect(consumeImportQuota(db, "b", now)).rejects.toThrow(/30 per hour/);
  });
});

describe("deck cap", () => {
  beforeAll(async () => {
    await seedUsers(await createTestDb(), "c", "d");
  });

  const sol = {
    id: "sf-1",
    oracle_id: "or-1",
    name: "Sol Ring",
    layout: "normal",
    cmc: 1,
    type_line: "Artifact",
    color_identity: [] as string[],
  };
  const mockScryfall = () =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: [sol], not_found: [] })),
    );

  it("blocks imports once the user has MAX_DECKS_PER_USER decks", async () => {
    process.env.MAX_DECKS_PER_USER = "2";
    mockScryfall();
    const run = (userId: string) => importDeck({ userId, name: "D", text: "1 Sol Ring", allowMissing: false });
    await run("c");
    await run("c");
    await expect(run("c")).rejects.toThrow(/limit of 2 decks/);
    await expect(assertDeckCapacity(db, "c")).rejects.toThrow(UserError);
    await expect(run("d")).resolves.toHaveProperty("deckId");
  });

  it("defaults to 250 decks", async () => {
    delete process.env.MAX_DECKS_PER_USER;
    await expect(assertDeckCapacity(db, "c")).resolves.toBeUndefined();
  });
});

describe("createThrottle", () => {
  it("spaces calls at least the interval apart without a real clock", async () => {
    let t = 1000;
    const slept: number[] = [];
    const wait = createThrottle(
      100,
      () => t,
      async (ms) => {
        slept.push(ms);
        t += ms;
      },
    );
    const times: number[] = [];
    for (let i = 0; i < 25; i++) {
      await wait();
      times.push(t);
    }
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(100);
    // 10 per second at most: any 11 consecutive calls span at least a second.
    expect(times[10] - times[0]).toBeGreaterThanOrEqual(1000);
    expect(slept[0]).toBe(100);
  });

  it("does not delay after an idle gap", async () => {
    let t = 0;
    const sleep = vi.fn(async (ms: number) => void (t += ms));
    const wait = createThrottle(100, () => t, sleep);
    await wait();
    t += 500;
    await wait();
    expect(sleep).toHaveBeenCalledTimes(0);
  });

  it("queues concurrent callers", async () => {
    const t = 0;
    const waits: number[] = [];
    const wait = createThrottle(
      100,
      () => t,
      async (ms) => void waits.push(ms),
    );
    await Promise.all([wait(), wait(), wait()]);
    // Each caller is scheduled a slot after the previous one.
    expect(waits).toEqual([100, 200]);
  });
});

describe("auth rate limits", () => {
  it("is on in production with database storage", () => {
    const c = authRateLimitConfig({ NODE_ENV: "production" });
    expect(c.enabled).toBe(true);
    expect(c.storage).toBe("database");
    expect(authRateLimitConfig({ NODE_ENV: "development" }).enabled).toBe(false);
    expect(authRateLimitConfig({ NODE_ENV: "development", RATE_LIMIT_ENABLED: "true" }).enabled).toBe(true);
  });

  it("limits credential endpoints more tightly than the default, by path only", () => {
    const base = authRateLimitConfig({});
    for (const path of ["/sign-in/*", "/sign-up/*", "/change-password", "/request-password-reset", "/reset-password"]) {
      const rule = authRateLimitRules[path];
      expect(rule).toBeDefined();
      expect(rule.max / rule.window).toBeLessThan(base.max / base.window);
    }
    // Rules are keyed on paths, not emails, so a limit says nothing about an account.
    expect(Object.keys(authRateLimitRules).every((k) => k.startsWith("/"))).toBe(true);
  });
});
