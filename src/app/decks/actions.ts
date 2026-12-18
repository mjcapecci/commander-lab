"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { adviseTurn, consumeAiQuota, extractDecklistFromImages, type TurnAdvice } from "@/lib/ai";
import { AdviceRequestSchema, ImagesSchema, assertNamesInDeck, type AdviceRequest } from "@/lib/ai-limits";
import { ROLES } from "@/lib/analysis";
import { clearChat } from "@/lib/chat";
import { sendCoachMessage } from "@/lib/coach-chat";
import { GameSummarySchema } from "@/lib/goldfish/summary";
import { deleteAllGoldfishGames, deleteGoldfishGame, saveGoldfishGame } from "@/lib/goldfish-games";
import { importFromLink, parseDeckLink } from "@/lib/decklist/archidekt";
import { formatDecklist } from "@/lib/decklist/parse";
import * as decks from "@/lib/decks";
import { aiBlockedUntilVerified } from "@/lib/email";
import { toUserMessage, UserError } from "@/lib/errors";
import { consumeImportQuota } from "@/lib/limits";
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

function assertEmailVerifiedForAi(emailVerified: boolean) {
  if (aiBlockedUntilVerified(emailVerified)) throw new UserError("Verify your email to use AI features.");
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

const LinkInput = z.object({ url: z.string().trim().min(1).max(500) });

/** Loads a deck from an Archidekt link into the import form; counts against the import limit. */
export async function importFromLinkAction(input: z.infer<typeof LinkInput>) {
  const user = await requireUser();
  const parsed = LinkInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Paste an Archidekt deck link." } as const;
  return attempt(async () => {
    // Only count requests that will actually reach Archidekt.
    if (parseDeckLink(parsed.data.url)?.site === "archidekt") await consumeImportQuota(db, user.id);
    return importFromLink(parsed.data.url);
  });
}

const UpdateInput = z.object({
  deckId: z.string().min(1).max(100),
  text: ImportInput.shape.text,
});

/** Shows the differences between a deck and a new list. Counts against the import limit. */
export async function previewDeckUpdateAction(input: z.infer<typeof UpdateInput>) {
  const user = await requireUser();
  const parsed = UpdateInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Paste a decklist first." } as const;
  return attempt(() => decks.previewDeckUpdate(user.id, parsed.data.deckId, parsed.data.text));
}

/** Applies a new list to the deck in place. Counts against the import limit. */
export async function applyDeckUpdateAction(input: z.infer<typeof UpdateInput> & { allowMissing: boolean }) {
  const user = await requireUser();
  const parsed = UpdateInput.extend({ allowMissing: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Paste a decklist first." } as const;
  const result = await attempt(() => decks.applyDeckUpdate({ userId: user.id, ...parsed.data }));
  if (result.ok && result.data.applied) refresh();
  return result;
}

export async function extractFromImagesAction(images: z.infer<typeof ImagesSchema>) {
  const user = await requireUser();
  const parsed = ImagesSchema.safeParse(images);
  if (!parsed.success) return { ok: false, error: "Upload between 1 and 8 images, 8 MB or less in total." } as const;
  return attempt(async () => {
    assertEmailVerifiedForAi(user.emailVerified);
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

// --- Editing ----------------------------------------------------------------

const Ids = z.object({ deckId: z.string().min(1).max(100) });
const AddCardInput = Ids.extend({ name: z.string().trim().min(1).max(200) });
const QuantityInput = Ids.extend({ oracleId: z.string().min(1).max(100), quantity: z.number().int().min(1).max(99) });
const RemoveInput = Ids.extend({ oracleId: z.string().min(1).max(100) });

const RolesInput = RemoveInput.extend({ roles: z.array(z.enum(ROLES)).max(ROLES.length).nullable() });

const BAD_INPUT = { ok: false, error: "That change couldn't be read." } as const;

export async function addCardAction(input: z.infer<typeof AddCardInput>) {
  const user = await requireUser();
  const parsed = AddCardInput.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  const result = await attempt(() => decks.addCard(user.id, parsed.data.deckId, parsed.data.name));
  if (result.ok) refresh();
  return result;
}

export async function setCardQuantityAction(input: z.infer<typeof QuantityInput>) {
  const user = await requireUser();
  const parsed = QuantityInput.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  const { deckId, oracleId, quantity } = parsed.data;
  const result = await attempt(() => decks.setCardQuantity(user.id, deckId, oracleId, quantity));
  if (result.ok) refresh();
  return result;
}

/** Sets the roles for a card in this deck; `roles: null` resets to the detected ones. */
export async function setCardRolesAction(input: z.infer<typeof RolesInput>) {
  const user = await requireUser();
  const parsed = RolesInput.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  const { deckId, oracleId, roles } = parsed.data;
  const result = await attempt(() => decks.setCardRoles(user.id, deckId, oracleId, roles));
  if (result.ok) refresh();
  return result;
}

export async function removeCardAction(input: z.infer<typeof RemoveInput>) {
  const user = await requireUser();
  const parsed = RemoveInput.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  const result = await attempt(() => decks.removeCard(user.id, parsed.data.deckId, parsed.data.oracleId));
  if (result.ok) refresh();
  return result;
}

// --- Sharing ----------------------------------------------------------------

/** Creates (or returns the existing) public read-only link token for the user's deck. */
export async function shareDeckAction(input: z.infer<typeof Ids>) {
  const user = await requireUser();
  const parsed = Ids.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  const result = await attempt(async () => {
    const token = await decks.shareDeck(user.id, parsed.data.deckId);
    if (!token) throw new UserError("Deck not found.");
    return { token };
  });
  if (result.ok) refresh();
  return result;
}

/** Revokes the public link immediately. */
export async function stopSharingAction(input: z.infer<typeof Ids>) {
  const user = await requireUser();
  const parsed = Ids.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  const result = await attempt(() => decks.stopSharingDeck(user.id, parsed.data.deckId));
  if (result.ok) refresh();
  return result;
}

// --- Goldfish games ---------------------------------------------------------

const SaveGameInput = z.object({ deckId: z.string().min(1).max(100), summary: GameSummarySchema });
const GameIdInput = Ids.extend({ gameId: z.string().min(1).max(100) });

export async function saveGoldfishGameAction(input: z.infer<typeof SaveGameInput>) {
  const user = await requireUser();
  const parsed = SaveGameInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That game couldn't be saved." } as const;
  const result = await attempt(() => saveGoldfishGame(user.id, parsed.data.deckId, parsed.data.summary));
  if (result.ok) refresh();
  return result;
}

export async function deleteGoldfishGameAction(input: z.infer<typeof GameIdInput>) {
  const user = await requireUser();
  const parsed = GameIdInput.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  const result = await attempt(() => deleteGoldfishGame(user.id, parsed.data.deckId, parsed.data.gameId));
  if (result.ok) refresh();
  return result;
}

export async function deleteAllGoldfishGamesAction(input: z.infer<typeof Ids>) {
  const user = await requireUser();
  const parsed = Ids.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  const result = await attempt(() => deleteAllGoldfishGames(user.id, parsed.data.deckId));
  if (result.ok) refresh();
  return result;
}

// --- AI ---------------------------------------------------------------------

/** One deck coach chat message; returns the full reply (not streamed). */
export async function sendChatMessageAction(input: { deckId: string; message: string }): Promise<Result<string>> {
  const user = await requireUser();
  return attempt(() => sendCoachMessage(user, input));
}

export async function clearChatAction(input: z.infer<typeof Ids>) {
  const user = await requireUser();
  const parsed = Ids.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  return attempt(() => clearChat(user.id, parsed.data.deckId));
}

export async function adviseTurnAction(deckId: string, state: AdviceRequest): Promise<Result<TurnAdvice>> {
  const user = await requireUser();
  const parsed = AdviceRequestSchema.safeParse(state);
  if (!parsed.success || typeof deckId !== "string") return { ok: false, error: "That game state couldn't be read." };
  return attempt(async () => {
    const deck = await decks.getDeck(user.id, deckId);
    if (!deck) throw new UserError("Deck not found.");
    assertNamesInDeck(parsed.data, deck.entries.map((e) => e.name));
    assertEmailVerifiedForAi(user.emailVerified);
    await consumeAiQuota(user.id);
    return adviseTurn({ ...parsed.data, entries: deck.entries });
  });
}
