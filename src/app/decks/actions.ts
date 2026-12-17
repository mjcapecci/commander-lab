"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { adviseTurn, analyzeDeckWithAI, consumeAiQuota, extractDecklistFromImages, type TurnAdvice } from "@/lib/ai";
import { AdviceRequestSchema, assertNamesInDeck, type AdviceRequest } from "@/lib/ai-limits";
import { analyzeDeck } from "@/lib/analysis";
import { formatDecklist } from "@/lib/decklist/parse";
import * as decks from "@/lib/decks";
import { toUserMessage, UserError } from "@/lib/errors";
import { requireUser } from "@/lib/session";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function attempt<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: toUserMessage(err) };
  }
}

// --- Import -----------------------------------------------------------------

const ImportInput = z.object({
  name: z.string().max(120),
  text: z.string().min(1).max(20_000),
  allowMissing: z.boolean(),
});

export async function importDeckAction(input: z.infer<typeof ImportInput>) {
  const user = await requireUser();
  const parsed = ImportInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Paste a decklist first." } as const;
  const result = await attempt(() => decks.importDeck({ userId: user.id, ...parsed.data }));
  if (result.ok && result.data.deckId) redirect(`/decks/${result.data.deckId}`);
  return result;
}

const ImagesInput = z
  .array(
    z.object({
      data: z.string().max(8_000_000),
      mediaType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
    }),
  )
  .min(1)
  .max(8);

export async function extractFromImagesAction(images: z.infer<typeof ImagesInput>) {
  const user = await requireUser();
  const parsed = ImagesInput.safeParse(images);
  if (!parsed.success) return { ok: false, error: "Upload between 1 and 8 images." } as const;
  return attempt(async () => {
    await consumeAiQuota(user.id);
    const deck = await extractDecklistFromImages(parsed.data);
    const commanders = new Set(deck.commanders.map((c) => c.toLowerCase()));
    const text = formatDecklist([
      ...deck.commanders.map((name) => ({ name, quantity: 1, isCommander: true })),
      ...deck.cards
        .filter((c) => !commanders.has(c.name.toLowerCase()))
        .map((c) => ({ ...c, isCommander: false })),
    ]);
    return { text, deckName: deck.deckName, uncertain: deck.uncertain };
  });
}

// --- Deck management --------------------------------------------------------

export async function setCommanderAction(deckId: string, oracleId: string, isCommander: boolean) {
  const user = await requireUser();
  await decks.setCommander(user.id, deckId, oracleId, isCommander);
  refresh();
}

export async function renameDeckAction(deckId: string, name: string) {
  const user = await requireUser();
  await decks.renameDeck(user.id, deckId, name.slice(0, 120));
  refresh();
}

export async function deleteDeckAction(deckId: string) {
  const user = await requireUser();
  await decks.deleteDeck(user.id, deckId);
  redirect("/decks");
}

// --- AI ---------------------------------------------------------------------

export async function analyzeDeckAction(deckId: string) {
  const user = await requireUser();
  return attempt(async () => {
    const deck = await decks.getDeck(user.id, deckId);
    if (!deck) throw new UserError("Deck not found.");
    await consumeAiQuota(user.id);
    const analysis = await analyzeDeckWithAI(deck.entries, analyzeDeck(deck.entries));
    await decks.saveAiAnalysis(user.id, deckId, analysis);
    refresh();
    return analysis;
  });
}

export async function adviseTurnAction(deckId: string, state: AdviceRequest): Promise<Result<TurnAdvice>> {
  const user = await requireUser();
  const parsed = AdviceRequestSchema.safeParse(state);
  if (!parsed.success || typeof deckId !== "string") return { ok: false, error: "That game state couldn't be read." };
  return attempt(async () => {
    const deck = await decks.getDeck(user.id, deckId);
    if (!deck) throw new UserError("Deck not found.");
    assertNamesInDeck(parsed.data, deck.entries.map((e) => e.name));
    await consumeAiQuota(user.id);
    return adviseTurn({ ...parsed.data, entries: deck.entries });
  });
}
