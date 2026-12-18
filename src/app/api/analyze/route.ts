import { z } from "zod";

import { consumeAiQuota, streamDeckAnalysis } from "@/lib/ai";
import { analyzeDeck } from "@/lib/analysis";
import { analysisNdjson } from "@/lib/analysis-stream";
import * as decks from "@/lib/decks";
import { aiBlockedUntilVerified } from "@/lib/email";
import { toUserMessage } from "@/lib/errors";
import { isOwnOrigin } from "@/lib/request-origin";
import { getSession } from "@/lib/session";

const Body = z.object({ deckId: z.string().min(1).max(100) }).strict();

const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number, extra?: Record<string, string>) =>
  Response.json({ error }, { status, headers: { ...headers, ...extra } });

export async function POST(request: Request) {
  if (!isOwnOrigin(request.headers.get("origin"))) return fail("That request wasn't allowed.", 403);
  const session = await getSession();
  if (!session) return fail("Sign in first.", 401);
  const userId = session.user.id;

  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("That request couldn't be read.", 400);
  const deckId = body.data.deckId;

  try {
    const deck = await decks.getDeck(userId, deckId);
    if (!deck) return fail("Deck not found.", 404);
    if (aiBlockedUntilVerified(session.user.emailVerified)) return fail("Verify your email to use AI features.", 403);
    await consumeAiQuota(userId);
    const events = streamDeckAnalysis(deck.entries, analyzeDeck(deck.entries), request.signal);
    const stream = analysisNdjson(events, (analysis) => decks.saveAiAnalysis(userId, deckId, analysis), toUserMessage);
    return new Response(stream, { headers: { ...headers, "Content-Type": "application/x-ndjson; charset=utf-8" } });
  } catch (err) {
    return fail(toUserMessage(err), 400);
  }
}

export function GET() {
  return fail("Method not allowed.", 405, { Allow: "POST" });
}
