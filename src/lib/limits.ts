import { count, eq, sql } from "drizzle-orm";

import type { DB } from "@/db";
import { autocompleteUsage, deck, importUsage } from "@/db/schema";

import { UserError } from "./errors";

export const DEFAULT_IMPORT_HOURLY_LIMIT = 30;
export const DEFAULT_AUTOCOMPLETE_PER_MINUTE = 60;
export const DEFAULT_MAX_DECKS_PER_USER = 250;

const intEnv = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value !== undefined && value !== "" && Number.isInteger(n) && n >= 0 ? n : fallback;
};

/** Counts one import against the user's hourly limit; throws a user-facing error past it. */
export async function consumeImportQuota(db: DB, userId: string, now = new Date()) {
  const limit = intEnv(process.env.IMPORT_HOURLY_LIMIT, DEFAULT_IMPORT_HOURLY_LIMIT);
  const hour = now.toISOString().slice(0, 13);
  const [row] = await db
    .insert(importUsage)
    .values({ userId, hour, count: 1 })
    .onConflictDoUpdate({
      target: [importUsage.userId, importUsage.hour],
      set: { count: sql`${importUsage.count} + 1` },
    })
    .returning({ count: importUsage.count });
  if (row.count > limit) {
    throw new UserError(`Import limit reached (${limit} per hour). Please try again later.`);
  }
}

/** Throws a user-facing error if the user already has the maximum number of decks. */
export async function assertDeckCapacity(db: DB, userId: string) {
  const max = intEnv(process.env.MAX_DECKS_PER_USER, DEFAULT_MAX_DECKS_PER_USER);
  const [row] = await db.select({ n: count() }).from(deck).where(eq(deck.userId, userId));
  if (row.n >= max) {
    throw new UserError(`You've reached the limit of ${max} decks. Delete one to import another.`);
  }
}

/** Counts one autocomplete request against the user's per-minute limit; throws past it. */
export async function consumeAutocompleteQuota(db: DB, userId: string, now = new Date()) {
  const limit = intEnv(process.env.AUTOCOMPLETE_PER_MINUTE, DEFAULT_AUTOCOMPLETE_PER_MINUTE);
  const minute = now.toISOString().slice(0, 16);
  const [row] = await db
    .insert(autocompleteUsage)
    .values({ userId, minute, count: 1 })
    .onConflictDoUpdate({
      target: [autocompleteUsage.userId, autocompleteUsage.minute],
      set: { count: sql`${autocompleteUsage.count} + 1` },
    })
    .returning({ count: autocompleteUsage.count });
  if (row.count > limit) throw new UserError("Too many searches. Please wait a moment.");
}
