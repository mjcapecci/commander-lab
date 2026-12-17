import { defineConfig, devices } from "@playwright/test";

// Run via `npm run e2e` (scripts/e2e.ts), which builds the app, migrates a
// temporary database and sets the environment these servers rely on.
const appPort = Number(process.env.E2E_APP_PORT ?? 3100);
const scryfallPort = Number(process.env.E2E_SCRYFALL_PORT ?? 4010);

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://127.0.0.1:${appPort}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npx tsx e2e/scryfall-server.ts",
      url: `http://127.0.0.1:${scryfallPort}/cards/named?fuzzy=Sol%20Ring`,
      reuseExistingServer: false,
    },
    {
      command: `npx next start -H 127.0.0.1 -p ${appPort}`,
      url: `http://127.0.0.1:${appPort}/sign-in`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
