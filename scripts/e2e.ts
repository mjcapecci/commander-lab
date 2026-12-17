// Runs the Playwright suite against a production build on a throwaway database.
// Scryfall is replaced by a local fixture server; AI and OAuth are left unconfigured.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const appPort = process.env.E2E_APP_PORT ?? "3100";
const scryfallPort = process.env.E2E_SCRYFALL_PORT ?? "4010";
const dataDir = mkdtempSync(join(tmpdir(), "commander-lab-e2e-"));

const env: NodeJS.ProcessEnv = {
  ...process.env,
  E2E_APP_PORT: appPort,
  E2E_SCRYFALL_PORT: scryfallPort,
  // Set to empty (not deleted) so local dotenv files can't fill them in.
  DATABASE_URL: "",
  ANTHROPIC_API_KEY: "",
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
  DISCORD_CLIENT_ID: "",
  DISCORD_CLIENT_SECRET: "",
  PGLITE_DIR: join(dataDir, "pglite"),
  BETTER_AUTH_SECRET: "e2e-secret-not-used-anywhere-else",
  BETTER_AUTH_URL: `http://127.0.0.1:${appPort}`,
  SCRYFALL_API_URL: `http://127.0.0.1:${scryfallPort}`,
  NEXT_TELEMETRY_DISABLED: "1",
};

function run(args: string[]): number {
  return spawnSync("npx", args, { env, stdio: "inherit" }).status ?? 1;
}

let code = 0;
try {
  code = run(["next", "build"]) || run(["tsx", "scripts/migrate.ts"]) || run(["playwright", "test", ...process.argv.slice(2)]);
} finally {
  rmSync(dataDir, { recursive: true, force: true });
}
process.exit(code);
