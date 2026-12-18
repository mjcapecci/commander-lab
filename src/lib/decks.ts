import "server-only";

import { and, count, desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { card, deck, deckCard } from "@/db/schema";

import { normalizeRoles } from "./analysis";
import { curveCmc } from "./card-data";
import { carryOverCommanders, collapseLines, diffDecks, type DeckDiff, type DiffRow } from "./deck-diff";
import type { DeckEntry } from "./deck-types";
import { parseDecklist } from "./decklist/parse";
import { UserError } from "./errors";
import { assertDeckCapacity, consumeImportQuota } from "./limits";
import { generateShareToken, isShareToken } from "./share-token";
import { resolveCardNames, type ResolveResult } from "./scryfall";

export async function listDecks(userId: string) {
  return db
    .select({
      id: deck.id,
      name: deck.name,
      updatedAt: deck.updatedAt,
      cardCount: sql<number>`coalesce(sum(${deckCard.quantity}), 0)::int`,
      commanders: sql<string[]>`coalesce(array_agg(${card.name}) filter (where ${deckCard.isCommander}), '{}')`,
      art: sql<string | null>`(array_agg(${card.imageArtCrop}) filter (where ${deckCard.isCommander}))[1]`,
      colorIdentity: sql<string[]>`coalesce((select array_agg(distinct x) from ${deckCard} dc join ${card} c on c.oracle_id = dc.oracle_id, jsonb_array_elements_text(c.color_identity) x where dc.deck_id = ${deck.id} and dc.is_commander), '{}')`,
    })
    .from(deck)
    .leftJoin(deckCard, eq(deckCard.deckId, deck.id))
    .leftJoin(card, eq(card.oracleId, deckCard.oracleId))
    .where(eq(deck.userId, userId))
    .groupBy(deck.id)
    .orderBy(desc(deck.updatedAt));
}

export async function getDeck(userId: string, deckId: string) {
  const row = await db.query.deck.findFirst({
    where: and(eq(deck.id, deckId), eq(deck.userId, userId)),
    with: { cards: { with: { card: true } } },
  });
  if (!row) return null;
  const entries = toEntries(row.cards);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    aiAnalysis: row.aiAnalysis,
    aiAnalyzedAt: row.aiAnalyzedAt,
    /** The cards changed after the stored AI analysis was written. */
    aiStale:
      !!row.aiAnalysis &&
      !!row.cardsChangedAt &&
      (!row.aiAnalyzedAt || row.cardsChangedAt.getTime() > row.aiAnalyzedAt.getTime()),
    updatedAt: row.updatedAt,
    shareToken: row.shareToken,
    entries,
  };
}

/**
 * The public view of a shared deck, looked up by share token only. Selects just
 * the deck name and its cards; never the owner or any id that identifies them.
 */
export async function getSharedDeck(token: string) {
  if (!isShareToken(token)) return null;
  const row = await db.query.deck.findFirst({
    columns: { name: true },
    where: eq(deck.shareToken, token),
    with: { cards: { with: { card: true } } },
  });
  if (!row) return null;
  return { name: row.name, entries: toEntries(row.cards) };
}

/** Turns sharing on (keeping the current link if already on). Null when the deck isn't the user's. */
export async function shareDeck(userId: string, deckId: string): Promise<string | null> {
  const [row] = await db
    .update(deck)
    .set({ shareToken: sql`coalesce(${deck.shareToken}, ${generateShareToken()})`, updatedAt: sql`${deck.updatedAt}` })
    .where(and(eq(deck.id, deckId), eq(deck.userId, userId)))
    .returning({ token: deck.shareToken });
  return row?.token ?? null;
}

/** Revokes the link immediately; a later share makes a new token. */
export async function stopSharingDeck(userId: string, deckId: string): Promise<void> {
  await db
    .update(deck)
    .set({ shareToken: null, updatedAt: sql`${deck.updatedAt}` })
    .where(and(eq(deck.id, deckId), eq(deck.userId, userId)));
}

type CardRows = { card: typeof card.$inferSelect; quantity: number; isCommander: boolean; roleOverride: string[] | null }[];

function toEntries(cards: CardRows): DeckEntry[] {
  return cards
    .map(({ card: c, quantity, isCommander, roleOverride }) => ({
      roleOverride: roleOverride ?? null,
      oracleId: c.oracleId,
      name: c.name,
      quantity,
      isCommander,
      manaCost: c.manaCost,
      cmc: curveCmc(c),
      typeLine: c.typeLine,
      oracleText: c.oracleText,
      colorIdentity: c.colorIdentity,
      producedMana: c.producedMana,
      keywords: c.keywords,
      imageNormal: c.imageNormal,
      backImageNormal: c.faces[1]?.imageNormal ?? null,
      commanderLegal: c.commanderLegal,
      priceUsd: c.priceUsd,
      gameChanger: c.gameChanger,
    }))
    .sort((a, b) => a.cmc - b.cmc || a.name.localeCompare(b.name));
}

export type ImportOutcome = {
  resolution: Pick<ResolveResult, "corrected" | "notFound">;
  deckId?: string;
};

/**
 * Parses and resolves a decklist. Creates the deck unless some cards could not
 * be found and `allowMissing` is false (so the UI can ask the user first).
 */
export async function importDeck(opts: {
  userId: string;
  name: string;
  text: string;
  allowMissing: boolean;
}): Promise<ImportOutcome> {
  const parsed = parseDecklist(opts.text);
  if (!parsed.cards.length) throw new Error("No cards found in that list.");
  await assertDeckCapacity(db, opts.userId);
  await consumeImportQuota(db, opts.userId);
  const { resolved, corrected, notFound } = await resolveCardNames(parsed.cards.map((c) => c.name));
  if (notFound.length && !opts.allowMissing) return { resolution: { corrected, notFound } };

  // Collapse lines that resolved to the same card ("Fire/Ice" and "Fire // Ice").
  const rows = new Map<string, { oracleId: string; quantity: number; isCommander: boolean }>();
  for (const line of parsed.cards) {
    const c = resolved.get(line.name.trim());
    if (!c) continue;
    const prev = rows.get(c.oracleId);
    rows.set(c.oracleId, {
      oracleId: c.oracleId,
      quantity: (prev?.quantity ?? 0) + line.quantity,
      isCommander: (prev?.isCommander ?? false) || line.isCommander,
    });
  }

  const deckId = await db.transaction(async (tx) => {
    await assertDeckCapacity(tx,opts.userId);
    const [created] = await tx
      .insert(deck)
      .values({ userId: opts.userId, name: opts.name.trim() || "Untitled deck", sourceText: opts.text })
      .returning({ id: deck.id });
    await tx.insert(deckCard).values([...rows.values()].map((r) => ({ ...r, deckId: created.id })));
    return created.id;
  });
  return { resolution: { corrected, notFound }, deckId };
}

async function assertOwner(userId: string, deckId: string) {
  const [row] = await db
    .select({ id: deck.id })
    .from(deck)
    .where(and(eq(deck.id, deckId), eq(deck.userId, userId)));
  if (!row) throw new UserError("Deck not found.");
}

export const MAX_DISTINCT_CARDS = 250;
export const MAX_QUANTITY = 99;

const touchCards = (tx: Pick<typeof db, "update">, deckId: string) =>
  tx.update(deck).set({ cardsChangedAt: new Date(), updatedAt: new Date() }).where(eq(deck.id, deckId));

/**
 * Adds one copy of a card (by name) to the user's deck, or increases the quantity if it's already
 * there. The name is resolved through the card cache, so a typo may be fuzzy matched.
 */
export async function addCard(userId: string, deckId: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 200) throw new UserError("Enter a card name.");
  await assertOwner(userId, deckId);
  const { resolved, notFound } = await resolveCardNames([trimmed]);
  const found = resolved.get(trimmed);
  if (!found || notFound.length) throw new UserError(`Couldn't find a card named "${trimmed}".`);

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ quantity: deckCard.quantity })
      .from(deckCard)
      .where(and(eq(deckCard.deckId, deckId), eq(deckCard.oracleId, found.oracleId)));
    if (existing) {
      if (existing.quantity >= MAX_QUANTITY) {
        throw new UserError(`A deck can't hold more than ${MAX_QUANTITY} copies of a card.`);
      }
      await tx
        .update(deckCard)
        .set({ quantity: existing.quantity + 1 })
        .where(and(eq(deckCard.deckId, deckId), eq(deckCard.oracleId, found.oracleId)));
    } else {
      const [{ n }] = await tx.select({ n: count() }).from(deckCard).where(eq(deckCard.deckId, deckId));
      if (n >= MAX_DISTINCT_CARDS) {
        throw new UserError(`A deck can hold at most ${MAX_DISTINCT_CARDS} different cards.`);
      }
      await tx.insert(deckCard).values({ deckId, oracleId: found.oracleId, quantity: 1 });
    }
    await touchCards(tx, deckId);
  });
  return { name: found.name };
}

export async function setCardQuantity(userId: string, deckId: string, oracleId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    throw new UserError(`Quantity must be between 1 and ${MAX_QUANTITY}.`);
  }
  await assertOwner(userId, deckId);
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(deckCard)
      .set({ quantity })
      .where(and(eq(deckCard.deckId, deckId), eq(deckCard.oracleId, oracleId)))
      .returning({ oracleId: deckCard.oracleId });
    if (!updated.length) throw new UserError("That card isn't in this deck.");
    await touchCards(tx, deckId);
  });
}

export async function removeCard(userId: string, deckId: string, oracleId: string) {
  await assertOwner(userId, deckId);
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(deckCard)
      .where(and(eq(deckCard.deckId, deckId), eq(deckCard.oracleId, oracleId)))
      .returning({ oracleId: deckCard.oracleId });
    if (!removed.length) throw new UserError("That card isn't in this deck.");
    await touchCards(tx, deckId);
  });
}

export async function setCommander(userId: string, deckId: string, oracleId: string, isCommander: boolean) {
  await assertOwner(userId, deckId);
  await db
    .update(deckCard)
    .set({ isCommander })
    .where(and(eq(deckCard.deckId, deckId), eq(deckCard.oracleId, oracleId)));
  await db.update(deck).set({ updatedAt: new Date() }).where(eq(deck.id, deckId));
}

/** Sets a card's roles for this deck; null restores the detected roles. */
export async function setCardRoles(userId: string, deckId: string, oracleId: string, roles: string[] | null) {
  const next = roles === null ? null : normalizeRoles(roles);
  await assertOwner(userId, deckId);
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(deckCard)
      .set({ roleOverride: next })
      .where(and(eq(deckCard.deckId, deckId), eq(deckCard.oracleId, oracleId)))
      .returning({ oracleId: deckCard.oracleId });
    if (!updated.length) throw new UserError("That card isn't in this deck.");
    await touchCards(tx, deckId);
  });
}

export async function renameDeck(userId: string, deckId: string, name: string) {
  await db
    .update(deck)
    .set({ name: name.trim() || "Untitled deck" })
    .where(and(eq(deck.id, deckId), eq(deck.userId, userId)));
}

export async function deleteDeck(userId: string, deckId: string) {
  await db.delete(deck).where(and(eq(deck.id, deckId), eq(deck.userId, userId)));
}

export async function saveAiAnalysis(userId: string, deckId: string, analysis: typeof deck.$inferInsert.aiAnalysis) {
  await db
    .update(deck)
    .set({ aiAnalysis: analysis, aiAnalyzedAt: new Date() })
    .where(and(eq(deck.id, deckId), eq(deck.userId, userId)));
}

// --- Update from a new list -------------------------------------------------

export type UpdatePreview = {
  resolution: Pick<ResolveResult, "corrected" | "notFound">;
  diff: DeckDiff;
};

async function resolveNewList(text: string) {
  const parsed = parseDecklist(text);
  if (!parsed.cards.length) throw new UserError("No cards found in that list.");
  const { resolved, corrected, notFound } = await resolveCardNames(parsed.cards.map((c) => c.name));
  const rows = collapseLines(parsed.cards, resolved);
  if (!rows.length) throw new UserError("None of those cards could be found.");
  if (rows.length > MAX_DISTINCT_CARDS) {
    throw new UserError(`A deck can hold at most ${MAX_DISTINCT_CARDS} different cards.`);
  }
  if (rows.some((r) => r.quantity > MAX_QUANTITY)) {
    throw new UserError(`A deck can't hold more than ${MAX_QUANTITY} copies of a card.`);
  }
  return { rows, corrected, notFound };
}

const currentRows = (tx: Pick<typeof db, "select">, deckId: string): Promise<DiffRow[]> =>
  tx
    .select({
      oracleId: deckCard.oracleId,
      name: card.name,
      quantity: deckCard.quantity,
      isCommander: deckCard.isCommander,
    })
    .from(deckCard)
    .innerJoin(card, eq(card.oracleId, deckCard.oracleId))
    .where(eq(deckCard.deckId, deckId));

/** Shows what updating the deck from `text` would change, without changing anything. Counts as an import. */
export async function previewDeckUpdate(userId: string, deckId: string, text: string): Promise<UpdatePreview> {
  await assertOwner(userId, deckId);
  await consumeImportQuota(db, userId);
  const { rows, corrected, notFound } = await resolveNewList(text);
  const current = await currentRows(db, deckId);
  return { resolution: { corrected, notFound }, diff: diffDecks(current, carryOverCommanders(current, rows)) };
}

/**
 * Applies a new list to an existing deck in place: the deck row (id, name) and its saved goldfish
 * games stay. Cards that stay keep their role override, also when only the quantity changes; a
 * removed card takes its override with it. Marks the AI analysis out of date when anything changed.
 * Changes nothing if cards were not found and `allowMissing` is false.
 */
export async function applyDeckUpdate(opts: {
  userId: string;
  deckId: string;
  text: string;
  allowMissing: boolean;
}): Promise<UpdatePreview & { applied: boolean }> {
  await assertOwner(opts.userId, opts.deckId);
  await consumeImportQuota(db, opts.userId);
  const resolved = await resolveNewList(opts.text);
  const { corrected, notFound } = resolved;
  const resolution = { corrected, notFound };
  if (notFound.length && !opts.allowMissing) {
    const current = await currentRows(db, opts.deckId);
    return { resolution, diff: diffDecks(current, carryOverCommanders(current, resolved.rows)), applied: false };
  }
  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: deck.id })
      .from(deck)
      .where(and(eq(deck.id, opts.deckId), eq(deck.userId, opts.userId)));
    if (!owned) throw new UserError("Deck not found.");
    const current = await currentRows(tx, opts.deckId);
    const rows = carryOverCommanders(current, resolved.rows);
    const diff = diffDecks(current, rows);
    if (!diff.hasChanges) return { resolution, diff, applied: true };
    const where = (oracleId: string) => and(eq(deckCard.deckId, opts.deckId), eq(deckCard.oracleId, oracleId));
    for (const r of diff.removed) await tx.delete(deckCard).where(where(r.oracleId));
    const added = new Set(diff.added.map((r) => r.oracleId));
    const touched = new Set([
      ...diff.quantityChanged.map((q) => q.oracleId),
      ...diff.commanderAdded.map((r) => r.oracleId),
      ...diff.commanderRemoved.map((r) => r.oracleId),
    ]);
    for (const r of rows) {
      if (touched.has(r.oracleId) && !added.has(r.oracleId)) {
        await tx.update(deckCard).set({ quantity: r.quantity, isCommander: r.isCommander }).where(where(r.oracleId));
      }
    }
    if (diff.added.length) {
      await tx.insert(deckCard).values(
        diff.added.map((r) => ({
          deckId: opts.deckId,
          oracleId: r.oracleId,
          quantity: r.quantity,
          isCommander: r.isCommander,
        })),
      );
    }
    await touchCards(tx, opts.deckId);
    await tx.update(deck).set({ sourceText: opts.text }).where(eq(deck.id, opts.deckId));
    return { resolution, diff, applied: true };
  });
}
