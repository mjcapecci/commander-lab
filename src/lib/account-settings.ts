import { and, eq } from "drizzle-orm";
import { verifyPassword } from "better-auth/crypto";
import { z } from "zod";

import { db } from "@/db";
import { account, user } from "@/db/schema";

import { UserError } from "./errors";

/** A provider-only user must have signed in this recently to delete their account. */
export const FRESH_SESSION_MS = 5 * 60 * 1000;

export const DeleteAccountInput = z.object({
  email: z.string().max(320),
  password: z.string().max(128).optional(),
});

export function emailMatches(typed: string, actual: string) {
  return typed.trim().toLowerCase() === actual.trim().toLowerCase();
}

export function isFreshSession(createdAt: Date, now = new Date()) {
  return now.getTime() - createdAt.getTime() <= FRESH_SESSION_MS;
}

/** True when removing one more sign-in method would leave the user with none. */
export function canUnlink(totalMethods: number) {
  return totalMethods > 1;
}

/**
 * Deletes the user; decks, sessions, linked accounts and usage rows go with
 * them through foreign key cascades. Requires the typed email, plus the
 * password if the user has one, otherwise a session created in the last few
 * minutes (the user signed in again with their provider).
 */
export async function deleteAccount(opts: {
  userId: string;
  email: string;
  password?: string;
  sessionCreatedAt: Date;
  now?: Date;
}) {
  const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, opts.userId));
  if (!row) throw new UserError("Account not found.");
  if (!emailMatches(opts.email, row.email)) throw new UserError("That email doesn't match your account.");

  const [credential] = await db
    .select({ password: account.password })
    .from(account)
    .where(and(eq(account.userId, opts.userId), eq(account.providerId, "credential")));
  if (credential?.password) {
    const ok = opts.password ? await verifyPassword({ hash: credential.password, password: opts.password }) : false;
    if (!ok) throw new UserError("That password isn't right.");
  } else if (!isFreshSession(opts.sessionCreatedAt, opts.now)) {
    throw new UserError("Sign in again with your provider, then try deleting your account.");
  }

  await db.delete(user).where(eq(user.id, opts.userId));
}

/** The user's sign-in methods: whether they have a password and which providers are linked. */
export async function listSignInMethods(userId: string) {
  const rows = await db
    .select({ id: account.id, providerId: account.providerId, password: account.password })
    .from(account)
    .where(eq(account.userId, userId));
  const hasPassword = rows.some((r) => r.providerId === "credential" && !!r.password);
  const providers = rows.filter((r) => r.providerId !== "credential").map((r) => ({ id: r.id, providerId: r.providerId }));
  return { hasPassword, providers, total: providers.length + (hasPassword ? 1 : 0) };
}
