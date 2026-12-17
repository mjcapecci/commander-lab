"use server";

import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";

import { DeleteAccountInput, deleteAccount } from "@/lib/account-settings";
import { auth } from "@/lib/auth";
import { toUserMessage } from "@/lib/errors";
import { getSession } from "@/lib/session";

type Result = { ok: true } | { ok: false; error: string };

/** Deletes the signed-in user's account after re-checking their email and password. */
export async function deleteAccountAction(input: { email: string; password?: string }): Promise<Result> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Sign in first." };
  const parsed = DeleteAccountInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That input couldn't be read." };
  try {
    await deleteAccount({
      userId: session.user.id,
      email: parsed.data.email,
      password: parsed.data.password,
      sessionCreatedAt: new Date(session.session.createdAt),
    });
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: toUserMessage(err) };
  }
  // The session row is already gone; this clears the cookie.
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch {
    // Nothing left to sign out of.
  }
  return { ok: true };
}
