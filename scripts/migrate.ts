// Applies SQL migrations in ./drizzle to Neon (DATABASE_URL) or local PGlite.
import { config } from "dotenv";
config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    const { migrate } = await import("drizzle-orm/neon-serverless/migrator");
    const pool = new Pool({ connectionString: url });
    await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
    await pool.end();
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const { lockPgliteDir } = await import("../src/db/pglite-lock");
    const dir = process.env.PGLITE_DIR ?? "./.data/pglite";
    const release = lockPgliteDir(dir);
    const client = new PGlite(dir);
    await migrate(drizzle({ client }), { migrationsFolder: "./drizzle" });
    await client.close();
    release();
  }
  console.log("Migrations applied.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
