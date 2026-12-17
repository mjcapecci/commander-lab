import { db } from "@/db";
import { getAiUsage } from "@/lib/ai-limits";
import { getSession } from "@/lib/session";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401, headers });
  try {
    return Response.json(await getAiUsage(db, session.user.id), { headers });
  } catch (err) {
    console.error("AI usage lookup failed", err);
    return Response.json({ error: "Something went wrong." }, { status: 500, headers });
  }
}
