// Runs a command that opens the local PGlite directory (Drizzle Studio,
// pglite-server) while holding the same lock the app uses, so it can't run
// alongside `npm run dev` and corrupt the data.
import { spawn } from "node:child_process";

import { config } from "dotenv";

import { lockPgliteDir } from "../src/db/pglite-lock";

config({ path: [".env.local", ".env"], quiet: true });

if (process.env.DATABASE_URL) {
  console.error("DATABASE_URL is set; this helper is only for the local PGlite database.");
  process.exit(1);
}
const dir = process.env.PGLITE_DIR ?? "./.data/pglite";
try {
  lockPgliteDir(dir);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

const [cmd, ...args] = process.argv.slice(2).map((a) => a.replaceAll("{dir}", dir));
const child = spawn(cmd, args, { stdio: "inherit", shell: false });
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(sig, () => child.kill(sig));
child.on("exit", (code) => process.exit(code ?? 0));
