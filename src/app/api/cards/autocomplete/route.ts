import { z } from "zod";

import { db } from "@/db";
import { AUTOCOMPLETE_MAX, AUTOCOMPLETE_MIN, autocompleteCardNames } from "@/lib/autocomplete";
import { toUserMessage, UserError } from "@/lib/errors";
import { consumeAutocompleteQuota } from "@/lib/limits";
import { getSession } from "@/lib/session";

const Query = z.string().min(AUTOCOMPLETE_MIN).max(AUTOCOMPLETE_MAX);

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in to search cards." }, { status: 401 });

  const parsed = Query.safeParse(new URL(request.url).searchParams.get("q"));
  if (!parsed.success) return Response.json({ error: "Enter 2 to 60 characters." }, { status: 400 });

  try {
    await consumeAutocompleteQuota(db, session.user.id);
    return Response.json({ names: await autocompleteCardNames(parsed.data) });
  } catch (err) {
    const status = err instanceof UserError ? 429 : 502;
    return Response.json({ error: toUserMessage(err) }, { status });
  }
}
