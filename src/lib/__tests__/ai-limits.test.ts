import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "@/db";
import { createTestDb, seedUsers } from "@/test/db";

import {
  AdviceRequestSchema,
  AiError,
  ImagesSchema,
  assertNamesInDeck,
  assertPromptWithinBudget,
  consumeQuota,
  type AdviceRequest,
} from "../ai-limits";
import { consumeAiQuota } from "../ai";
import { UserError } from "../errors";

describe("assertPromptWithinBudget", () => {
  const content = (text: string) => [{ type: "text", text }];

  it("accepts input within budget and ignores non-text blocks", () => {
    expect(() =>
      assertPromptWithinBudget({ system: "s", content: [...content("a".repeat(50)), { type: "image" }] }, 100),
    ).not.toThrow();
  });

  it("rejects input over budget with a user-facing error", () => {
    expect(() => assertPromptWithinBudget({ system: "s", content: content("a".repeat(100)) }, 100)).toThrow(AiError);
    expect(() => assertPromptWithinBudget({ system: "s".repeat(101), content: [] }, 100)).toThrow(UserError);
  });

  it("defaults to 60,000 characters", () => {
    expect(() => assertPromptWithinBudget({ system: "", content: content("a".repeat(60_000)) })).not.toThrow();
    expect(() => assertPromptWithinBudget({ system: "", content: content("a".repeat(60_001)) })).toThrow(AiError);
  });
});

describe("consumeQuota", () => {
  let db: DB;
  const env = { ...process.env };

  beforeAll(async () => {
    db = await createTestDb();
    await seedUsers(db, "u1", "u2", "u3", "u4");
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("allows exactly AI_DAILY_LIMIT calls per user per day", async () => {
    process.env.AI_DAILY_LIMIT = "2";
    const now = new Date("2030-01-01T10:00:00Z");
    await consumeQuota(db, "u1", now);
    await consumeQuota(db, "u1", now);
    await expect(consumeQuota(db, "u1", now)).rejects.toThrow(/Daily AI limit/);
    await consumeQuota(db, "u1", new Date("2030-01-02T00:00:00Z"));
  });

  it("consumeAiQuota allows exactly AI_DAILY_LIMIT calls per UTC day, then throws AiError", async () => {
    process.env.AI_DAILY_LIMIT = "3";
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2032-06-01T23:59:00Z") });
    try {
      for (let i = 0; i < 3; i++) await consumeAiQuota("u4");
      await expect(consumeAiQuota("u4")).rejects.toBeInstanceOf(AiError);
      vi.setSystemTime(new Date("2032-06-02T00:00:01Z"));
      await consumeAiQuota("u4");
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops everyone at AI_GLOBAL_DAILY_LIMIT with a plain message", async () => {
    process.env.AI_GLOBAL_DAILY_LIMIT = "2";
    const now = new Date("2031-01-01T10:00:00Z");
    await consumeQuota(db, "u2", now);
    await consumeQuota(db, "u3", now);
    await expect(consumeQuota(db, "u1", now)).rejects.toThrow("AI is busy today. Please try again tomorrow.");
    await expect(consumeQuota(db, "u2", now)).rejects.toBeInstanceOf(AiError);
    await consumeQuota(db, "u2", new Date("2031-01-02T00:00:00Z"));
  });
});

const valid: AdviceRequest = {
  phase: "playing",
  mulligans: 0,
  turn: 3,
  life: 40,
  landsPlayed: 1,
  hand: ["Forest"],
  battlefield: [{ name: "Bear", tapped: false }],
  tokens: [],
  graveyard: [],
  command: [{ name: "Commander", tax: 2 }],
  libraryCount: 80,
  question: "Hi",
};

describe("AdviceRequestSchema", () => {
  it("accepts a normal state", () => {
    expect(AdviceRequestSchema.safeParse(valid).success).toBe(true);
  });

  it.each<[string, object]>([
    ["31 cards in hand", { hand: Array(31).fill("Forest") }],
    ["151 battlefield cards", { battlefield: Array(151).fill({ name: "Bear", tapped: false }) }],
    ["151 graveyard cards", { graveyard: Array(151).fill("Bear") }],
    ["151 command cards", { command: Array(151).fill({ name: "Bear", tax: 0 }) }],
    ["long question", { question: "a".repeat(501) }],
    ["huge name", { hand: ["a".repeat(201)] }],
    ["negative turn", { turn: -1 }],
    ["huge life", { life: 1e9 }],
    ["fractional lands", { landsPlayed: 1.5 }],
    ["bad phase", { phase: "other" }],
  ])("rejects %s", (_, patch) => {
    expect(AdviceRequestSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });

  it("accepts the maximum sizes", () => {
    const max = {
      ...valid,
      hand: Array(30).fill("Forest"),
      battlefield: Array(150).fill({ name: "Bear", tapped: true }),
      graveyard: Array(150).fill("Bear"),
      question: "a".repeat(500),
    };
    expect(AdviceRequestSchema.safeParse(max).success).toBe(true);
  });
});

describe("assertNamesInDeck", () => {
  const deck = ["Forest", "Bear", "Commander"];

  it("accepts names from the deck", () => {
    expect(() => assertNamesInDeck(valid, deck)).not.toThrow();
  });

  it("rejects an unknown name in any zone", () => {
    expect(() => assertNamesInDeck({ ...valid, hand: ["Black Lotus"] }, deck)).toThrow(UserError);
    expect(() => assertNamesInDeck({ ...valid, battlefield: [{ name: "x", tapped: false }] }, deck)).toThrow(UserError);
    expect(() => assertNamesInDeck({ ...valid, graveyard: ["x"] }, deck)).toThrow(UserError);
    expect(() => assertNamesInDeck({ ...valid, command: [{ name: "x", tax: 0 }] }, deck)).toThrow(UserError);
  });

  it("accepts token names from the current game without matching them to the deck", () => {
    const token = { name: "Goblin", typeLine: "Token Creature — Goblin", power: "1", toughness: "1", count: 12, tapped: 2, plusCounters: 0, counters: 0 };
    const state = AdviceRequestSchema.parse({ ...valid, tokens: [token] });
    expect(() => assertNamesInDeck(state, deck)).not.toThrow();
    // A token name can't be smuggled into a deck-card slot.
    expect(() => assertNamesInDeck({ ...state, hand: ["Goblin"] }, deck)).toThrow(UserError);
  });

  it("bounds the token list", () => {
    const token = { name: "Goblin", typeLine: "Token", power: null, toughness: null, count: 1, tapped: 0, plusCounters: 0, counters: 0 };
    expect(AdviceRequestSchema.safeParse({ ...valid, tokens: Array(61).fill(token) }).success).toBe(false);
    expect(AdviceRequestSchema.safeParse({ ...valid, tokens: [{ ...token, name: "x".repeat(61) }] }).success).toBe(false);
    expect(AdviceRequestSchema.parse({ ...valid, tokens: undefined }).tokens).toEqual([]);
  });
});

describe("ImagesSchema", () => {
  const img = (n: number) => ({ data: "a".repeat(n), mediaType: "image/png" as const });

  it("accepts up to 8 images within 8 MB total", () => {
    expect(ImagesSchema.safeParse(Array.from({ length: 8 }, () => img(1_000_000))).success).toBe(true);
  });

  it("rejects more than 8 images, none, or an oversized total", () => {
    expect(ImagesSchema.safeParse(Array.from({ length: 9 }, () => img(10))).success).toBe(false);
    expect(ImagesSchema.safeParse([]).success).toBe(false);
    expect(ImagesSchema.safeParse([img(4_000_000), img(4_000_001)]).success).toBe(false);
    expect(ImagesSchema.safeParse([img(8_000_001)]).success).toBe(false);
  });
});
