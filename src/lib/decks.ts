import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { card, deck, deckCard } from "@/db/schema";

import { curveCmc } from "./card-data";
import type { DeckEntry } from "./deck-types";
import { parseDecklist } from "./decklist/parse";
import { assertDeckCapacity, consumeImportQuota } from "./limits";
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
  const entries: DeckEntry[] = row.cards
    .map(({ card: c, quantity, isCommander }) => ({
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
    }))
    .sort((a, b) => a.cmc - b.cmc || a.name.localeCompare(b.name));
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    aiAnalysis: row.aiAnalysis,
    aiAnalyzedAt: row.aiAnalyzedAt,
    updatedAt: row.updatedAt,
    entries,
  };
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
  if (!row) throw new Error("Deck not found.");
}

export async function setCommander(userId: string, deckId: string, oracleId: string, isCommander: boolean) {
  await assertOwner(userId, deckId);
  await db
    .update(deckCard)
    .set({ isCommander })
    .where(and(eq(deckCard.deckId, deckId), eq(deckCard.oracleId, oracleId)));
  await db.update(deck).set({ updatedAt: new Date() }).where(eq(deck.id, deckId));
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
