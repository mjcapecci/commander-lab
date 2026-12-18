import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "correct horse battery";
const uniqueEmail = (tag: string) => `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.test`;

async function signUp(page: Page, name: string) {
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(uniqueEmail(name.toLowerCase()));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

// Mountain is a land in the fixtures; 30 of 35 cards, so any opening hand has one.
const DECKLIST = [
  "1 Krenko, Mob Boss",
  "1 Sol Rign",
  "1 Goblin Chieftain",
  "1 Lightning Bolt",
  "1 Totally Fake Card",
  "30 Mountain",
].join("\n");

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/decks");
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("sign up, sign out, sign back in", async ({ page }) => {
  const email = uniqueEmail("auth");
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Auth Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.goto("/decks");
  await expect(page).toHaveURL(/\/sign-in/);

  // Sign back in. Only the session is asserted here, not the redirect: see the
  // PR notes about the client router caching the signed-out redirect for /decks.
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.goto("/decks");
  await expect(page.getByRole("heading", { name: "My decks" })).toBeVisible();
});

test("import, commander, goldfish, privacy and delete", async ({ page, browser }) => {
  await signUp(page, "Owner");

  // Import a list with a misspelled and an unknown card.
  await page.goto("/decks/new");
  await page.getByLabel("Deck name").fill("Goblin test");
  await page.locator("#decklist").fill(DECKLIST);
  await page.getByRole("button", { name: "Import deck" }).click();
  await expect(page.getByText("Couldn't find 1 card")).toBeVisible();
  await expect(page.getByText("Totally Fake Card", { exact: true })).toBeVisible();
  await expect(page.getByText("Auto-corrected: Sol Rign → Sol Ring")).toBeVisible();
  await page.getByRole("button", { name: "Import anyway" }).click();

  // Deck page with stats.
  await expect(page).toHaveURL(/\/decks\/(?!new)[^/]+$/);
  const deckUrl = page.url();
  await expect(page.getByRole("heading", { name: "Goblin test" })).toBeVisible();
  await expect(page.getByText("Avg. mana value")).toBeVisible();
  await expect(page.getByText("Keepable openers")).toBeVisible();
  await expect(page.getByText("No commander set").first()).toBeVisible();

  // Mark a commander.
  const krenko = page.locator("li", { hasText: "Krenko, Mob Boss" });
  await krenko.hover();
  await krenko.getByRole("button", { name: "Make commander" }).click();
  await expect(page.getByRole("button", { name: "Unset commander" })).toBeVisible();
  await expect(page.getByText("No commander set")).toHaveCount(0);

  // AI is not configured in e2e: the panel shows an error instead of crashing.
  await page.getByRole("button", { name: "Analyze deck" }).click();
  await expect(page.getByText(/AI features are not configured/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Goblin test" })).toBeVisible();

  // Goldfish: keep, play a land, next turn.
  await page.getByRole("link", { name: "Goldfish this deck" }).click();
  await page.getByRole("button", { name: "Shuffle up" }).click();
  await expect(page.getByText("Your opening 7.")).toBeVisible();
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await expect(page.getByText("Turn 1", { exact: true })).toBeVisible();
  await page.locator('button[title^="Mountain: click to play"]').first().click();
  await expect(page.getByText("Lands (1)")).toBeVisible();
  await expect(page.getByText("Land drops: 1")).toBeVisible();
  await page.getByRole("button", { name: "Next turn" }).click();
  await expect(page.getByText("Turn 2", { exact: true })).toBeVisible();

  // A second user can't see the first user's deck.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signUp(otherPage, "Intruder");
  // The 404 is streamed inside a Suspense boundary, so the HTTP status is already 200.
  await otherPage.goto(deckUrl);
  await expect(otherPage.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(otherPage.getByRole("heading", { name: "Goblin test" })).toHaveCount(0);
  await other.close();

  // Delete the deck.
  await page.goto(deckUrl);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/decks$/);
  await expect(page.getByText("No decks yet.")).toBeVisible();
});

test("theme toggle is remembered and applied before paint", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  await page.getByRole("button", { name: /^Theme: System/ }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: /^Theme: Light/ }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: /^Theme: Dark/ })).toBeVisible();
});

test.describe("mobile layout at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  const noHorizontalScroll = async (page: Page, path: string) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth, `${path} scrolls horizontally`).toBeLessThanOrEqual(clientWidth);
  };

  test("no page scrolls sideways; goldfish sidebar is tabs; card actions open on tap", async ({ page }) => {
    for (const path of ["/", "/sign-in", "/sign-up", "/forgot-password", "/privacy", "/terms", "/no-such-page"]) {
      await noHorizontalScroll(page, path);
    }

    await signUp(page, "Mobile");
    await page.goto("/decks/new");
    await page.getByLabel("Deck name").fill("Mobile test");
    await page.locator("#decklist").fill(DECKLIST);
    await page.getByRole("button", { name: "Import deck" }).click();
    await page.getByRole("button", { name: "Import anyway" }).click();
    await expect(page.getByRole("heading", { name: "Mobile test" })).toBeVisible();
    const deckUrl = page.url();

    await noHorizontalScroll(page, "/decks");
    await noHorizontalScroll(page, "/decks/new");
    await noHorizontalScroll(page, "/settings");
    await noHorizontalScroll(page, deckUrl);

    // Card preview opens on tap; roles and commander controls are reachable without hover.
    await page.getByRole("button", { name: "Krenko, Mob Boss" }).click();
    await expect(page.getByRole("dialog", { name: "Krenko, Mob Boss" })).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
    const krenko = page.locator("li", { hasText: "Krenko, Mob Boss" });
    await expect(krenko.getByRole("button", { name: "Roles" })).toBeVisible();
    await expect(krenko.getByRole("button", { name: "Make commander" })).toBeVisible();

    // Share, then check the read-only pages.
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const link = await page.getByLabel("Share link").inputValue();
    await noHorizontalScroll(page, new URL(link).pathname);
    await noHorizontalScroll(page, `${new URL(link).pathname}/goldfish`);

    // Goldfish.
    await page.goto(`${deckUrl}/goldfish`);
    await page.getByRole("button", { name: "Shuffle up" }).click();
    await page.getByRole("button", { name: "Keep", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Zones" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Coach" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Log" })).toBeVisible();
    await expect(page.getByText("Shortcuts:")).toBeHidden();
    await page.getByRole("tab", { name: "Log" }).click();
    await expect(page.getByText("Shortcuts:")).toBeVisible();
    await expect(page.getByText("Command zone")).toBeHidden();
    await page.getByRole("tab", { name: "Coach" }).click();
    await expect(page.getByText("AI coach")).toBeVisible();

    const hand = page.getByTestId("hand");
    expect(await hand.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    // The card menu opens on tap.
    await hand.getByRole("button", { name: /^Move / }).first().tap();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.getByRole("menu").getByRole("button", { name: "Graveyard" }).tap();
    await expect(page.getByRole("menu")).toHaveCount(0);
  });
});
