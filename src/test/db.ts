import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { db, type DB } from "@/db";
import * as schema from "@/db/schema";

/**
 * Creates a fresh in-memory database with every migration from ./drizzle applied
 * and installs it as the app's `db`, so server modules (decks.ts, ai.ts...) use it.
 * Call once per test file (e.g. in `beforeAll`).
 */
export async function createTestDb(): Promise<DB> {
  const d = drizzle({ client: new PGlite(), schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  (globalThis as unknown as { __db?: unknown }).__db = d;
  return db;
}

/** Inserts users with the given ids (email `<id>@x.test`). */
export async function seedUsers(target: DB, ...ids: string[]) {
  for (const id of ids) {
    await target.insert(schema.user).values({ id, name: id, email: `${id}@x.test`, emailVerified: false });
  }
}
