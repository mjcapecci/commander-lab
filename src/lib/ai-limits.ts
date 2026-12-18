import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { DB } from "@/db";
import { aiGlobalUsage, aiUsage } from "@/db/schema";

import { UserError } from "./errors";

export class AiError extends UserError {}

export const DEFAULT_PROMPT_BUDGET = 60_000;

const intEnv = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(n) && n >= 0 ? n : fallback;
};

export const promptBudget = () => intEnv(process.env.AI_MAX_PROMPT_CHARS, DEFAULT_PROMPT_BUDGET);

/** Throws before any API call if the prompt text is over budget (images aren't counted). */
export function assertPromptWithinBudget(
  parts: { system: string; content: { type: string; text?: string }[] },
  budget = promptBudget(),
) {
  const size =
    parts.system.length + parts.content.reduce((n, b) => n + (b.type === "text" ? (b.text?.length ?? 0) : 0), 0);
  if (size > budget) throw new AiError("That request is too large for the AI. Try a smaller deck or a shorter question.");
}

/** How many AI requests the user has made today (UTC) and their daily cap. */
export async function getAiUsage(db: DB, userId: string, now = new Date()) {
  const limit = intEnv(process.env.AI_DAILY_LIMIT, 25);
  const day = now.toISOString().slice(0, 10);
  const [row] = await db
    .select({ count: aiUsage.count })
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, day)));
  return { used: Math.min(row?.count ?? 0, limit), limit };
}

/** Per-user daily cap, then a global daily cap across all users. */
export async function consumeQuota(db: DB, userId: string, now = new Date()) {
  const userLimit = intEnv(process.env.AI_DAILY_LIMIT, 25);
  const globalLimit = intEnv(process.env.AI_GLOBAL_DAILY_LIMIT, 500);
  const day = now.toISOString().slice(0, 10);

  const [row] = await db
    .insert(aiUsage)
    .values({ userId, day, count: 1 })
    .onConflictDoUpdate({ target: [aiUsage.userId, aiUsage.day], set: { count: sql`${aiUsage.count} + 1` } })
    .returning({ count: aiUsage.count });
  if (row.count > userLimit) {
    throw new AiError(`Daily AI limit reached (${userLimit} requests). It resets at midnight UTC.`);
  }

  const [total] = await db
    .insert(aiGlobalUsage)
    .values({ day, count: 1 })
    .onConflictDoUpdate({ target: aiGlobalUsage.day, set: { count: sql`${aiGlobalUsage.count} + 1` } })
    .returning({ count: aiGlobalUsage.count });
  if (total.count > globalLimit) {
    // Give the user's own request back; it never reached the API.
    await db
      .update(aiUsage)
      .set({ count: sql`${aiUsage.count} - 1` })
      .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, day)));
    throw new AiError("AI is busy today. Please try again tomorrow.");
  }
}

// ---------------------------------------------------------------------------
// Image extraction input
// ---------------------------------------------------------------------------

export const MAX_IMAGES = 8;
export const MAX_IMAGES_TOTAL_CHARS = 8_000_000; // base64 characters across all images (about 6 MB of files)

/** Checked before the AI is called or any quota is spent. */
export const ImagesSchema = z
  .array(
    z.object({
      data: z.string().min(1).max(MAX_IMAGES_TOTAL_CHARS),
      mediaType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
    }),
  )
  .min(1)
  .max(MAX_IMAGES)
  .refine((imgs) => imgs.reduce((n, i) => n + i.data.length, 0) <= MAX_IMAGES_TOTAL_CHARS);

// ---------------------------------------------------------------------------
// Goldfish coach input
// ---------------------------------------------------------------------------

const name = z.string().min(1).max(200);

export const AdviceRequestSchema = z.object({
  phase: z.enum(["mulligan", "bottoming", "playing"]),
  mulligans: z.number().int().min(0).max(20),
  turn: z.number().int().min(0).max(500),
  life: z.number().int().min(-1000).max(1000),
  landsPlayed: z.number().int().min(0).max(100),
  hand: z.array(name).max(30),
  battlefield: z
    .array(
      z.object({
        name,
        tapped: z.boolean(),
        plusCounters: z.number().int().min(0).max(999).optional(),
        counters: z.number().int().min(0).max(999).optional(),
      }),
    )
    .max(150),
  /** Tokens in the current game, grouped. They aren't deck cards, so they skip the deck name check. */
  tokens: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        typeLine: z.string().max(100),
        power: z.string().max(4).nullable(),
        toughness: z.string().max(4).nullable(),
        count: z.number().int().min(1).max(500),
        tapped: z.number().int().min(0).max(500),
        plusCounters: z.number().int().min(0).max(999),
        counters: z.number().int().min(0).max(999),
      }),
    )
    .max(60)
    .default([]),
  graveyard: z.array(name).max(150),
  command: z.array(z.object({ name, tax: z.number().int().min(0).max(500) })).max(150),
  libraryCount: z.number().int().min(0).max(200),
  question: z.string().max(500).optional(),
});
export type AdviceRequest = z.infer<typeof AdviceRequestSchema>;

/**
 * Every card name the client sent must be a card in the user's deck. Token
 * names are accepted because they only exist in the current game; they travel
 * in their own bounded `tokens` list and are never matched against the deck.
 */
export function assertNamesInDeck(state: AdviceRequest, deckNames: Iterable<string>) {
  const known = new Set(deckNames);
  const sent = [
    ...state.hand,
    ...state.battlefield.map((p) => p.name),
    ...state.graveyard,
    ...state.command.map((c) => c.name),
  ];
  if (sent.some((n) => !known.has(n))) throw new UserError("That game state doesn't match this deck.");
}
