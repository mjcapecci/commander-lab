import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { account, session, user } from "@/db/schema";

/**
 * Pre-hijacking protection. Call when an OAuth account has just been linked to
 * an existing user. If that user's own email was never verified, someone may
 * have signed up with another person's address and set a password, so drop
 * every password and sign out every session: only the provider's owner keeps
 * access. Call it before the user's email is marked verified and before the
 * new session is created. Returns true if credentials were revoked.
 */
export async function secureLinkedAccount(userId: string, providerId: string): Promise<boolean> {
  if (providerId === "credential") return false;
  const [row] = await db.select({ emailVerified: user.emailVerified }).from(user).where(eq(user.id, userId));
  if (!row || row.emailVerified) return false;
  await db.delete(account).where(and(eq(account.userId, userId), eq(account.providerId, "credential")));
  await db.delete(session).where(eq(session.userId, userId));
  return true;
}
