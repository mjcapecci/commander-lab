import { count, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {
    status = 500;
  }
  class Anthropic {
    static APIError = APIError;
    static RateLimitError = class extends APIError {};
    static AuthenticationError = class extends APIError {};
    beta = { messages: { create: sdk.create } };
  }
  return { default: Anthropic };
});

import { db } from "@/db";
import { aiUsage, card, chatMessage, deck, deckCard } from "@/db/schema";
import { createTestDb, seedUsers } from "@/test/db";

import { AiError } from "../ai-limits";
import { clearChat, listChat, MAX_STORED_CHAT_MESSAGES, saveChatExchange, trimHistory } from "../chat";
import { sendCoachMessage } from "../coach-chat";
import { UserError } from "../errors";

const alice = { id: "alice", emailVerified: true };
const reply = (text: string) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
const turn = (role: "user" | "assistant", n: number) => ({ role, content: "x".repeat(n) });

let deckId: string;
const used = async (userId: string) =>
  (await db.select().from(aiUsage).where(eq(aiUsage.userId, userId)))[0]?.count ?? 0;

beforeAll(async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  await seedUsers(await createTestDb(), "alice", "bob");
  await db.insert(card).values({
    oracleId: "or-sol",
    scryfallId: "sf-sol",
    name: "Sol Ring",
    nameKey: "sol ring",
    frontNameKey: "sol ring",
    layout: "normal",
    typeLine: "Artifact",
    cmc: 1,
  });
  const [d] = await db.insert(deck).values({ userId: "alice", name: "Deck" }).returning({ id: deck.id });
  deckId = d.id;
  await db.insert(deckCard).values({ deckId, oracleId: "or-sol", quantity: 1, isCommander: false });
});

beforeEach(async () => {
  sdk.create.mockReset();
  sdk.create.mockResolvedValue(reply("Cut Sol Ring."));
  await clearChat("alice", deckId);
  await db.delete(aiUsage);
  vi.stubEnv("AI_MAX_PROMPT_CHARS", "");
});

describe("trimHistory", () => {
  it("keeps everything that fits", () => {
    const h = [turn("user", 10), turn("assistant", 10)];
    expect(trimHistory(h, 100)).toEqual(h);
  });

  it("drops the oldest first and starts on a user message", () => {
    const h = [turn("user", 40), turn("assistant", 40), turn("user", 40), turn("assistant", 40)];
    // Room for the last three would leave a reply first; it is dropped too.
    expect(trimHistory(h, 130)).toEqual(h.slice(2));
    expect(trimHistory(h, 70)).toEqual([]);
    expect(trimHistory(h, 0)).toEqual([]);
  });
});

describe("sendCoachMessage", () => {
  it("answers, saves both sides, and counts one quota use", async () => {
    expect(await sendCoachMessage(alice, { deckId, message: "  What to cut?  " })).toBe("Cut Sol Ring.");
    expect(sdk.create).toHaveBeenCalledTimes(1);
    expect(await used("alice")).toBe(1);
    expect((await listChat("alice", deckId)).map((m) => [m.role, m.content])).toEqual([
      ["user", "What to cut?"],
      ["assistant", "Cut Sol Ring."],
    ]);
  });

  it("puts cache_control on the decklist block, not on the history or new message", async () => {
    await saveChatExchange("alice", deckId, "earlier question", "earlier answer");
    await sendCoachMessage(alice, { deckId, message: "next" });
    const args = sdk.create.mock.calls[0][0];
    expect(args.system).toHaveLength(2);
    expect(args.system[0].cache_control).toBeUndefined();
    expect(args.system[1].cache_control).toEqual({ type: "ephemeral" });
    expect(args.system[1].text).toContain("Sol Ring");
    expect(args.messages.map((m: { role: string; content: string }) => [m.role, m.content])).toEqual([
      ["user", "earlier question"],
      ["assistant", "earlier answer"],
      ["user", "next"],
    ]);
    expect(JSON.stringify(args.messages)).not.toContain("cache_control");
  });

  it("drops the oldest history so the request stays within the budget", async () => {
    const probeSize = (c: Record<string, unknown>) =>
      (c.system as { text: string }[]).reduce((n, b) => n + b.text.length, 0);
    await sendCoachMessage(alice, { deckId, message: "next" });
    const first = sdk.create.mock.calls[0][0];
    await clearChat("alice", deckId);
    await saveChatExchange("alice", deckId, "old".repeat(100), "old reply");
    await saveChatExchange("alice", deckId, "recent question", "recent answer");
    // Shrink the budget so only the recent exchange (and the new message) fit.
    const fixed = probeSize(first) + "recent questionrecent answer".length + "next".length;
    vi.stubEnv("AI_MAX_PROMPT_CHARS", String(fixed + 5));
    sdk.create.mockClear();
    await sendCoachMessage(alice, { deckId, message: "next" });
    const sent = sdk.create.mock.calls[0][0];
    const contents = sent.messages.map((m: { content: string }) => m.content);
    expect(contents).toContain("recent question");
    expect(contents).not.toContain("old".repeat(100));
    expect(contents.at(-1)).toBe("next");
    const total = probeSize(sent) + contents.reduce((n: number, c: string) => n + c.length, 0);
    expect(total).toBeLessThanOrEqual(fixed + 5);
    expect(sent.messages[0].role).toBe("user");
  });

  it("refuses an oversized request before the API or saving", async () => {
    vi.stubEnv("AI_MAX_PROMPT_CHARS", "50");
    await expect(sendCoachMessage(alice, { deckId, message: "hi" })).rejects.toThrow(AiError);
    expect(sdk.create).not.toHaveBeenCalled();
    expect(await listChat("alice", deckId)).toHaveLength(0);
  });

  it("rejects empty and over-long messages without using quota", async () => {
    await expect(sendCoachMessage(alice, { deckId, message: "   " })).rejects.toThrow(UserError);
    await expect(sendCoachMessage(alice, { deckId, message: "a".repeat(2001) })).rejects.toThrow(UserError);
    await sendCoachMessage(alice, { deckId, message: "a".repeat(2000) });
    expect(await used("alice")).toBe(1);
  });

  it("rejects another user's deck before quota or the API", async () => {
    await expect(sendCoachMessage({ id: "bob", emailVerified: true }, { deckId, message: "hi" })).rejects.toThrow(
      "Deck not found.",
    );
    expect(await used("bob")).toBe(0);
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it("requires a verified email before anything else when mail is configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Lab <lab@example.com>");
    await expect(sendCoachMessage({ id: "alice", emailVerified: false }, { deckId, message: "hi" })).rejects.toThrow(
      /Verify your email/,
    );
    expect(await used("alice")).toBe(0);
    expect(sdk.create).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
  });

  it("stops at the daily limit without calling the API", async () => {
    vi.stubEnv("AI_DAILY_LIMIT", "1");
    await sendCoachMessage(alice, { deckId, message: "one" });
    await expect(sendCoachMessage(alice, { deckId, message: "two" })).rejects.toThrow(/Daily AI limit/);
    expect(sdk.create).toHaveBeenCalledTimes(1);
    vi.stubEnv("AI_DAILY_LIMIT", "");
  });

  it("saves nothing when the API fails", async () => {
    sdk.create.mockRejectedValue(new Error("boom"));
    await expect(sendCoachMessage(alice, { deckId, message: "hi" })).rejects.toThrow("boom");
    expect(await listChat("alice", deckId)).toHaveLength(0);
  });
});

describe("stored history", () => {
  it("is capped per deck, dropping the oldest", async () => {
    for (let i = 0; i < MAX_STORED_CHAT_MESSAGES / 2 + 3; i++) {
      await saveChatExchange("alice", deckId, `q${i}`, `a${i}`);
    }
    const rows = await listChat("alice", deckId);
    expect(rows).toHaveLength(MAX_STORED_CHAT_MESSAGES);
    expect(rows[0].content).toBe("q3");
    expect(rows.at(-1)?.content).toBe(`a${MAX_STORED_CHAT_MESSAGES / 2 + 2}`);
  });

  it("is saved only for the owner's deck", async () => {
    await expect(saveChatExchange("bob", deckId, "q", "a")).rejects.toThrow(UserError);
    expect(await listChat("bob", deckId)).toHaveLength(0);
  });

  it("is cleared only by the owner", async () => {
    await saveChatExchange("alice", deckId, "q", "a");
    await clearChat("bob", deckId);
    expect(await listChat("alice", deckId)).toHaveLength(2);
    await clearChat("alice", deckId);
    expect(await listChat("alice", deckId)).toHaveLength(0);
  });

  it("is deleted with the deck", async () => {
    const [d] = await db.insert(deck).values({ userId: "alice", name: "Temp" }).returning({ id: deck.id });
    await saveChatExchange("alice", d.id, "q", "a");
    await db.delete(deck).where(eq(deck.id, d.id));
    const [{ n }] = await db.select({ n: count() }).from(chatMessage).where(eq(chatMessage.deckId, d.id));
    expect(n).toBe(0);
  });
});
