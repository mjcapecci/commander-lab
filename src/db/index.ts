import "server-only";

import { PGlite } from "@electric-sql/pglite";
import { Pool } from "@neondatabase/serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";

import { getEnv } from "@/lib/env";

import { lockPgliteDir } from "./pglite-lock";
import * as schema from "./schema";

/**
 * Both drivers speak Postgres, so the app codes against the shared base type.
 * - DATABASE_URL set   -> Neon (production / preview deployments)
 * - DATABASE_URL unset -> embedded PGlite stored in PGLITE_DIR (local dev);
 *                         PGLITE_DIR=memory:// keeps it in memory (tests)
 */
export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

function createDb(): DB {
  getEnv(); // fail early, naming every bad variable
  const url = process.env.DATABASE_URL;
  if (url) {
    return drizzleNeon({ client: new Pool({ connectionString: url }), schema }) as unknown as DB;
  }
  const dir = process.env.PGLITE_DIR ?? "./.data/pglite";
  // `memory://` is a throwaway in-process database (tests): nothing to lock or create.
  if (dir !== "memory://") lockPgliteDir(dir);
  const client = new PGlite(dir);
  return drizzlePglite({ client, schema }) as unknown as DB;
}

// Created lazily on first use, never at import time: `next build` imports this
// module from many worker processes at once, and concurrent PGlite handles on one
// data dir corrupt it. Cached on globalThis so hot reloads reuse the instance.
const globalForDb = globalThis as unknown as { __db?: DB };
const getDb = () => (globalForDb.__db ??= createDb());

export const db = new Proxy({} as DB, {
  get(_, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

export { schema };
