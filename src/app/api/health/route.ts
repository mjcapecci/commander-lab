import { sql } from "drizzle-orm";

import { db } from "@/db";

// Liveness plus database reachability. Never exposes error details.
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true }, { headers });
  } catch (err) {
    console.error("Health check failed", err);
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
