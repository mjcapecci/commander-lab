# Backlog

Upcoming work for Commander Lab, in priority order. Update an item's status
as it moves, and move it to **Done** with the date and PR when it ships.

**Statuses:** `To do` · `In progress` · `Blocked` · `Done`

A `Blocked` item has a **Blocked:** line saying what it's waiting on. An item
with a **Depends on:** line isn't started until those items are `Done`. A
**Needs a person:** line lists what an agent can't do (credentials, reviewing
the UI or legal wording); the item can still ship, and the orchestrator
reports these at the end of a run.

| ID | Title | Status | Priority |
| --- | --- | --- | --- |
| [CL-29](#cl-29-hydration-warning-from-browser-extensions) | Hydration warning from browser extensions | Done | High |
| [CL-2](#cl-2-close-the-local-database-lock-gap) | Close the local database lock gap | Done | High |
| [CL-3](#cl-3-card-data-fixes) | Card data fixes | Done | High |
| [CL-4](#cl-4-end-to-end-tests) | End-to-end tests | Done | High |
| [CL-5](#cl-5-google-and-discord-sign-in) | Google and Discord sign-in | Done | High |
| [CL-6](#cl-6-rate-limits-and-abuse-protection) | Rate limits and abuse protection | Done | High |
| [CL-21](#cl-21-visual-refresh) | Visual refresh | Done | High |
| [CL-7](#cl-7-edit-a-deck-in-place) | Edit a deck in place | Done | High |
| [CL-8](#cl-8-goldfish-tokens-and-counters) | Goldfish tokens and counters | Done | High |
| [CL-9](#cl-9-legal-pages-and-attribution) | Legal pages and attribution | Done | High |
| [CL-10](#cl-10-production-readiness) | Production readiness | Done | High |
| [CL-11](#cl-11-email-verification-and-password-reset) | Email verification and password reset | Done | Medium |
| [CL-12](#cl-12-account-settings) | Account settings | Done | Medium |
| [CL-13](#cl-13-export-a-decklist) | Export a decklist | Done | Medium |
| [CL-14](#cl-14-import-from-an-archidekt-url) | Import from an Archidekt URL | Done | Medium |
| [CL-15](#cl-15-custom-card-roles) | Custom card roles | Done | Medium |
| [CL-16](#cl-16-commander-bracket-estimate) | Commander bracket estimate | Done | Medium |
| [CL-17](#cl-17-goldfish-library-tools-and-drag-and-drop) | Goldfish library tools and drag and drop | Done | Medium |
| [CL-18](#cl-18-saved-goldfish-games-and-stats) | Saved goldfish games and stats | Done | Medium |
| [CL-19](#cl-19-mana-development-simulator) | Mana development simulator | Done | Medium |
| [CL-20](#cl-20-stream-the-ai-deck-analysis) | Stream the AI deck analysis | Done | Medium |
| [CL-22](#cl-22-update-a-deck-from-a-new-list) | Update a deck from a new list | Done | Low |
| [CL-23](#cl-23-public-share-links) | Public share links | Done | Low |
| [CL-24](#cl-24-deck-coach-chat) | Deck coach chat | Done | Low |
| [CL-25](#cl-25-mobile-layout) | Mobile layout | Done | Low |
| [CL-26](#cl-26-accessibility-pass) | Accessibility pass | Done | Low |
| [CL-27](#cl-27-error-monitoring) | Error monitoring | Blocked | Low |

---

## CL-5: Google and Discord sign-in

**Status:** Done · **Priority:** High

**Problem:** OAuth providers are wired up only when their env vars are set,
and the result has never been finished or tried: no provider icons, no
account linking, and callback errors aren't shown.

**Acceptance criteria:**
- [x] Sign-in and sign-up show "Continue with Google" / "Continue with
      Discord" buttons with the providers' logos, only for providers whose
      client ID and secret are set.
- [x] Account linking: signing in with Google or Discord links to an existing
      account with the same email only if the provider reports the email as
      verified (Discord's `verified` flag; Google's `email_verified`).
      Otherwise sign-in fails with a plain message.
- [x] Pre-hijacking protection: if the existing account's own email isn't
      verified (someone could have signed up with another person's address),
      linking removes that account's password and signs out its other
      sessions, so only the provider's owner keeps access. Tested.
- [x] OAuth errors returned to the app (`?error=…`) show a plain message on
      the sign-in page.
- [x] The user menu shows the provider's profile picture when there is one.
- [x] README section "Setting up Google and Discord sign-in": where to create
      each app, the exact callback URLs for local and production, and which
      env vars to set.
- [x] Tests for which providers are enabled given the env.

**Needs a person:** Create the Google and Discord OAuth apps, set the env
vars, and try both sign-ins locally.

## CL-6: Rate limits and abuse protection

**Status:** Done · **Priority:** High

**Problem:** A public deployment has no limits on sign-in attempts, imports
(each can make dozens of Scryfall requests) or deck count.

**Acceptance criteria:**
- [x] Better Auth's rate limiter is on in production with database storage
      (new table and migration), with stricter limits on sign-in, sign-up
      and password endpoints.
- [x] Imports are limited per user (default 30 per hour, `IMPORT_HOURLY_LIMIT`)
      with a plain error when exceeded.
- [x] Scryfall requests are throttled to at most 10 per second per server
      instance, and a 429 from Scryfall becomes a plain "card lookup is busy"
      error rather than a failed import with partial data.
- [x] A user can have at most 250 decks (`MAX_DECKS_PER_USER`).
- [x] Image extraction rejects more than 8 images or 8 MB total before calling
      the AI (already partly done; add tests).
- [x] Rate-limit and quota errors don't reveal whether an email has an
      account.
- [x] Tests for the import limit, deck cap and Scryfall throttle.

## CL-21: Visual refresh

**Status:** Done · **Priority:** High

**Problem:** The UI is functional but plain: text-only mana symbols,
system-only dark mode, bare loading states and little hierarchy. It comes
before the feature items so new UI is built in the final style.

**Acceptance criteria:**
- [x] Apply the direction below consistently across the landing, auth, decks,
      deck and goldfish pages, in light and dark mode.
- [x] Real mana symbols from Scryfall's symbology SVGs, with text alternatives.
- [x] A light/dark/system theme toggle in the header, remembered per browser,
      with no flash of the wrong theme on load.
- [x] Loading skeletons for every Suspense fallback.

**Direction — "table felt":**
- **Surfaces:** pages on a neutral background, content on raised cards; the
  goldfish battlefield keeps its felt tint.
- **Accent:** one blue accent for primary actions, focus rings and links.
  Mana colors appear only in mana symbols and color-identity markers.
- **Type scale:** page title 24 semibold · section title 16 medium · body 14
  · captions 12 uppercase muted.
- **Deck tiles:** commander art fills the top; color identity and card count
  in the footer.
- **Charts:** keep the validated series colors in `globals.css`.

**Needs a person:** Look over every page in both themes.

## CL-7: Edit a deck in place

**Status:** Done · **Priority:** High

**Problem:** The only way to change a deck is to delete and re-import it.

**Acceptance criteria:**
- [x] An "Edit" mode on the deck page with an "Add card" box that suggests
      card names as you type (Scryfall autocomplete via a server route,
      debounced, at least 2 characters).
- [x] The autocomplete route requires a signed-in user, accepts only a query
      of 2–60 characters, calls only Scryfall's autocomplete endpoint (the
      query is URL-encoded, never a URL), caches results, and is rate
      limited per user.
- [x] A deck holds at most 250 distinct cards and quantities are 1–99
      (basic lands and "any number" cards) or 1 (everything else, with a
      warning rather than a hard block).
- [x] Adding a card resolves it through the existing card cache; adding a
      card already in the deck increases its quantity.
- [x] Each card row can change quantity and be removed.
- [x] Stats, charts and issues update after each change; the stored AI
      analysis is kept but marked "deck changed since analysis".
- [x] All changes go through server actions scoped to the deck's owner, with
      tests in `decks.ts`.

## CL-8: Goldfish tokens and counters

**Status:** Done · **Priority:** High · **Depends on:** CL-28

**Problem:** Many commanders make tokens or use counters (Krenko, Atraxa),
and the goldfish table can't represent either, so those decks can't really
be practiced.

**Acceptance criteria:**
- [x] "Create token" with presets (Treasure, Clue, Food, Gold, 1/1 Goblin,
      1/1 Soldier, 2/2 Zombie, 1/1 Saproling) and a custom token (name, type
      line, power/toughness, quantity up to 100).
- [x] Tokens appear on the battlefield, can be tapped, and stop existing when
      they leave it (sent to graveyard/exile/hand they're removed, with a
      log line).
- [x] Identical tokens are grouped with a count and can be tapped one at a
      time or all at once.
- [x] +1/+1 counters and a generic counter on any permanent, shown on the
      card, cleared when it leaves the battlefield.
- [x] The AI coach sees tokens and counters; CL-28's name check accepts
      token names that exist in the current game.
- [x] Engine tests for tokens and counters, including undo.

## CL-9: Legal pages and attribution

**Status:** Done · **Priority:** High

**Problem:** Publishing needs the Wizards of the Coast Fan Content Policy
notice, Scryfall attribution, a privacy policy and terms of use.

**Acceptance criteria:**
- [x] A site footer on every page with the Fan Content Policy statement
      ("Commander Lab is unofficial Fan Content permitted under the Fan
      Content Policy. Not approved/endorsed by Wizards. Portions of the
      materials used are property of Wizards of the Coast. ©Wizards of the
      Coast LLC.") and "Card data and images from Scryfall".
- [x] `/privacy`: what is stored (account email and name, decks, AI usage
      counts), that decklists and uploaded images are sent to Anthropic for
      AI features, that uploaded images aren't stored, and how to delete an
      account (until CL-12, by contacting the operator).
- [x] `/privacy` also says the app uses only essential cookies (the session
      cookie) and no analytics or ad trackers.
- [x] `/terms`: plain-language terms of use.
- [x] The operator's name and contact address come from `NEXT_PUBLIC_OPERATOR_NAME`
      and `NEXT_PUBLIC_CONTACT_EMAIL`.

**Needs a person:** Review the privacy and terms wording before launch.

## CL-10: Production readiness

**Status:** Done · **Priority:** High

**Problem:** Missing or wrong configuration fails confusingly at runtime,
there are no security headers, and nothing checks that a deployment can
reach its database.

**Acceptance criteria:**
- [x] Environment variables are validated with zod on first use, with an
      error listing every missing or invalid variable by name (never its
      value). `ANTHROPIC_API_KEY` and OAuth credentials are optional;
      `BETTER_AUTH_SECRET` must be at least 32 characters in production.
- [x] A nonce-based Content-Security-Policy set in `src/proxy.ts`, following
      `node_modules/next/dist/docs/app/guides/content-security-policy.md`:
      scripts only with the per-request nonce (`'strict-dynamic'`), images
      from `self`, `data:`, `cards.scryfall.io` and `svgs.scryfall.io`,
      `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`,
      `form-action 'self'` plus the OAuth providers. Nonces make every page
      dynamically rendered; that tradeoff is accepted.
- [x] Also `Strict-Transport-Security` (production only),
      `X-Content-Type-Options: nosniff`, `Referrer-Policy:
      strict-origin-when-cross-origin` and a `Permissions-Policy` that turns
      off camera, microphone and geolocation.
- [x] The app still works with the headers on: sign-in (including OAuth
      redirects), card images, server actions, the goldfish table. CL-4's
      e2e tests run with them.
- [x] `GET /api/health` returns 200 with `{ ok: true }` when the database
      answers, 503 otherwise, without exposing details.
- [x] README "Deploying" covers running migrations against Neon before or
      during deploy.
- [x] `not-found.tsx` and `error.tsx` pages in the app's style.

## CL-11: Email verification and password reset

**Status:** Done · **Priority:** Medium

**Problem:** Email sign-ups are never verified, and there's no way to reset
a forgotten password.

**Acceptance criteria:**
- [x] `src/lib/email.ts` sends mail through Resend when `RESEND_API_KEY` and
      `EMAIL_FROM` are set; otherwise it logs the message (with links) to the
      server console. Tests cover both.
- [x] "Forgot password?" on the sign-in page; reset by emailed link, with
      `/reset-password` to choose a new password.
- [x] Verification email on sign-up; unverified accounts can sign in but see
      a banner with "Resend email". Verification is required to sign in only
      when `REQUIRE_EMAIL_VERIFICATION=true`.
- [x] "Forgot password" gives the same response whether or not the email
      has an account. Reset links expire within 1 hour and work once;
      resetting a password signs out all other sessions.
- [x] Links in emails always use `BETTER_AUTH_URL`, never the request's Host
      header.
- [x] AI features require a verified email once a mail provider is
      configured, so throwaway sign-ups can't use the AI quota.
- [x] Emails are plain and short, in sentence case.

**Needs a person:** Create a Resend account and verify the sending domain.

## CL-12: Account settings

**Status:** Done · **Priority:** Medium · **Depends on:** CL-9

**Problem:** Users can't change their name or password, see their linked
sign-in methods, see how many AI requests they have left, or delete their
account.

**Acceptance criteria:**
- [x] `/settings` (linked from the user menu): change name; change password
      (current password required); list linked Google/Discord accounts with
      link and unlink (can't unlink the last sign-in method).
- [x] "AI requests today: N of M", also shown next to the AI buttons.
- [x] "Sign out of other sessions".
- [x] "Delete account": type your email to confirm, and re-enter your
      password (or sign in again with your provider if you have none);
      deletes the user and all their decks, sessions and AI usage; signs out.
      Tested in `src/lib/`.
- [x] Changing the password offers to sign out other sessions (on by default).
- [x] `/privacy` updated to describe self-service deletion.

## CL-13: Export a decklist

**Status:** Done · **Priority:** Medium

**Problem:** Decks can come in but not go out, so changes made here can't
be taken to Moxfield, Archidekt or MTGO.

**Acceptance criteria:**
- [x] "Copy list" and "Download .txt" on the deck page.
- [x] Format: a `Commander` section, then `Deck`, one `<qty> <name>` line per
      card, names exactly as Scryfall has them (split cards as `A // B`).
- [x] An option for MTGO format (no section headers; commander last after a
      blank line).
- [x] Round-trip test: export, then `parseDecklist`, gives the same cards,
      quantities and commanders.

## CL-14: Import from an Archidekt URL

**Status:** Done · **Priority:** Medium

**Problem:** Players usually have their deck on a site already. Pasting
works, but a link is faster.

**Acceptance criteria:**
- [x] The import page accepts an Archidekt deck URL
      (`archidekt.com/decks/<id>/…`) and loads the list through Archidekt's
      public API on the server.
- [x] The server never fetches the URL the user typed. It extracts the
      numeric deck id (only from `archidekt.com` or `www.archidekt.com`) and
      requests a fixed Archidekt API URL built from it, with a 10 s timeout,
      a 2 MB response limit, no redirects followed to other hosts, and the
      response validated with zod.
- [x] Archidekt categories map to sections: cards in the "Commander" category
      are commanders; "Maybeboard" and "Sideboard" (and categories excluded
      from the deck) are skipped. The deck name comes from Archidekt.
- [x] Private or missing decks show a plain error.
- [x] Moxfield URLs show: "Moxfield doesn't allow importing by link. In
      Moxfield, use More → Export and paste the list here."
- [x] Tests use recorded Archidekt JSON fixtures; no network.

**Notes:** Moxfield has no public API and blocks automated requests, so it's
out of scope.

## CL-15: Custom card roles

**Status:** Done · **Priority:** Medium

**Problem:** Role detection (ramp, draw, removal…) is a heuristic and gets
some cards wrong. Users can't correct it, so the counts and warnings stay
wrong for their deck.

**Acceptance criteria:**
- [x] In the card list, each card's roles can be toggled for that deck
      (stored per deck card; new nullable column and migration).
- [x] Overridden cards are marked, and "Reset to detected" restores the
      heuristic.
- [x] The roles section, issues and AI analysis input use the overrides.
- [x] Tests for analysis with overrides.

## CL-16: Commander bracket estimate

**Status:** Done · **Priority:** Medium

**Problem:** Players need to say what power bracket their deck is in before
a game. The app has the data to estimate it.

**Acceptance criteria:**
- [x] Store Scryfall's `game_changer` flag on cards (new column and
      migration; existing cached cards are refreshed on next use).
- [x] Count game changers, mass land denial, extra-turn cards and tutors
      (from oracle text), and show an "Estimated bracket" with the reasons
      (e.g. "4 Game Changers → at least bracket 3") following the official
      Commander bracket definitions.
- [x] The bracket thresholds live in one table in `src/lib/` with a comment
      naming the definitions they follow, so they're easy to update.
- [x] It's clearly labeled an estimate that can't detect two-card combos.
- [x] Tests for the detection and the bracket rules.

**Needs a person:** Check the thresholds against the current official
bracket definitions, which Wizards revises from time to time.

## CL-17: Goldfish library tools and drag and drop

**Status:** Done · **Priority:** Medium

**Problem:** Common actions are clumsy: scry and surveil need several menu
clicks per card, tutoring needs the search view plus a manual shuffle, and
cards can only move through the ⋯ menu.

**Acceptance criteria:**
- [x] Scry N and Surveil N: shows the top N; each card goes to top (in a
      chosen order), bottom, or graveyard (surveil only); one log line.
- [x] "Search library": pick a card to put into hand or onto the battlefield,
      then the library shuffles automatically.
- [x] Cards can be dragged between hand, battlefield, graveyard, exile,
      library and command zone; the ⋯ menu still works.
- [x] A mana pool with W/U/B/R/G/C counters that empties at the next turn.
- [x] Engine tests for scry, surveil and search.

## CL-18: Saved goldfish games and stats

**Status:** Done · **Priority:** Medium

**Problem:** Each goldfish game disappears when you leave, so you can't see
how a deck performs over many games.

**Acceptance criteria:**
- [x] "End game" saves a summary: date, mulligans, turns played, lands on the
      battlefield at the end of each turn, the turn each commander was first
      cast, and cards cast per turn (new table and migration).
- [x] The deck page shows goldfish stats: games played, average mulligans,
      average turn the commander was cast, and average lands by turn 1–8.
- [x] Saved games can be deleted individually or all at once.
- [x] The saved summary comes from the client, so it's validated with zod
      and capped (at most 50 turns, numbers within sane ranges), and saved
      only for a deck the user owns. At most 500 saved games per deck.
- [x] Stats are computed by a tested function in `src/lib/`.

## CL-19: Mana development simulator

**Status:** Done · **Priority:** Medium

**Problem:** The opening-hand odds only cover the first 7 cards. Players
want to know how reliably the deck hits land drops and casts its commander
on curve.

**Acceptance criteria:**
- [x] A pure, seeded simulator in `src/lib/` that plays 2,000 games with a
      simple policy: draw per the goldfish settings; play a land each turn if
      one is in hand; cast ramp permanents that produce mana when affordable
      (cheapest first); colors are ignored. No mulligans.
- [x] Results on the deck page: probability of having 3, 4 and 5 mana sources
      by turns 3, 4 and 5, and the probability of being able to cast the
      commander by turns 2–6.
- [x] The UI states the assumptions in one line.
- [x] Runs off the main thread or in under 200 ms; tests use small seeded
      decks with known answers (e.g. an all-land deck).

## CL-20: Stream the AI deck analysis

**Status:** Done · **Priority:** Medium

**Problem:** "Analyze deck" shows nothing for up to a minute, then
everything at once.

**Acceptance criteria:**
- [x] The analysis streams: a route handler streams the model's structured
      output and the panel renders each section as soon as it's complete.
- [x] The stored analysis is saved only when the stream completes;
      a failure leaves the previous analysis in place with an error.
- [x] The route handler checks the session and that the user owns the deck,
      accepts only POST, rejects requests whose `Origin` isn't the app's own
      (route handlers don't get server actions' built-in check), and counts
      the quota once per analysis, as now.
- [x] Tests for assembling partial output (mocked stream).

## CL-22: Update a deck from a new list

**Status:** Done · **Priority:** Low · **Depends on:** CL-14, CL-18

**Problem:** After changing a deck elsewhere, the only way to update it here
is to import a second copy.

**Acceptance criteria:**
- [x] "Update from list" on the deck page takes pasted text or an Archidekt
      URL.
- [x] Shows the differences (added, removed, quantity changes, commander
      changes) before applying.
- [x] Applying keeps the deck's id, name and saved goldfish games; the AI
      analysis is marked as out of date.
- [x] Tests for the diff.

## CL-23: Public share links

**Status:** Done · **Priority:** Low

**Problem:** There's no way to show a deck to a friend.

**Acceptance criteria:**
- [x] "Share" on the deck page creates an unguessable read-only link
      (`/d/<token>`, at least 128 bits from a secure random source);
      "Stop sharing" revokes it immediately. If the shared page is cached,
      revoking invalidates the cache.
- [x] The shared page shows the decklist, stats and charts, and can be
      goldfished, without signing in. It never shows the owner's name, email
      or user id, and AI features require signing in. Viewers can't call any
      server action that changes the deck.
- [x] Shared pages are `noindex`.
- [x] Tests that revoked and unknown tokens 404.

## CL-24: Deck coach chat

**Status:** Done · **Priority:** Low · **Depends on:** CL-28

**Problem:** The AI analysis is one-shot. Players have follow-up questions
("what should I cut for a board wipe?").

**Acceptance criteria:**
- [x] A chat panel on the deck page, with the decklist and stats as context.
- [x] History is saved per deck (new table and migration) and can be cleared.
- [x] Each message counts against the AI quota. Messages are at most 2,000
      characters; the history sent to the AI is capped (oldest dropped
      first) so a request stays within CL-28's size budget.
- [x] The stable context (system prompt and decklist) uses prompt caching.
- [x] Tests with a mocked Anthropic client.

## CL-25: Mobile layout

**Status:** Done · **Priority:** Low

**Problem:** The deck and goldfish pages assume a wide screen and hover.

**Acceptance criteria:**
- [x] At 390 px wide, no page scrolls horizontally.
- [x] Deck page: card preview opens on tap.
- [x] Goldfish: the hand scrolls horizontally; the sidebar (zones, coach,
      log) becomes tabs below the battlefield; card actions open on tap.

**Needs a person:** Try it on a phone.

## CL-26: Accessibility pass

**Status:** Done · **Priority:** Low · **Depends on:** CL-21

**Problem:** Keyboard and screen-reader use hasn't been checked.

**Acceptance criteria:**
- [x] Every action, including goldfish card menus and chart tooltips, is
      reachable by keyboard with a visible focus ring.
- [x] Charts have a text or table alternative.
- [x] Icon-only buttons have labels; form errors are announced.
- [x] Text and UI tokens meet WCAG AA contrast in both themes.
- [x] Motion respects `prefers-reduced-motion`.

## CL-27: Error monitoring

**Status:** Blocked · **Priority:** Low

**Blocked:** A person decides whether to use an error-monitoring service
(e.g. Sentry) and which one; it adds a dependency and sends error data to a
third party.

**Problem:** Production errors are only visible in hosting logs.

**Acceptance criteria:**
- [ ] Server and client errors are reported to the chosen service, without
      user emails, decklists, cookies, auth headers or request bodies in the
      payload.
- [ ] Disabled when its DSN isn't set.

---

## Done

| ID | Title | Completed | Branch / PR |
| --- | --- | --- | --- |
| CL-0 | Foundation | 2026-12-13 | initial commit |
| CL-28 | Security fixes for the foundation | 2026-12-16 | cl-28-security-fixes / #1 |
| CL-1 | Database test harness and data-layer tests | 2026-12-16 | cl-1-db-test-harness / #2 |
| CL-2 | Close the local database lock gap | 2026-12-16 | cl-2-pglite-lock / #3 |
| CL-3 | Card data fixes | 2026-12-16 | cl-3-card-data-fixes / #5 |
| CL-29 | Hydration warning from browser extensions | 2026-12-16 | cl-29-hydration-warning / #6 |
| CL-4 | End-to-end tests | 2026-12-17 | cl-4-e2e-tests / #8 |
| CL-5 | Google and Discord sign-in | 2026-12-17 | cl-5-oauth-sign-in / #9 |
| CL-6 | Rate limits and abuse protection | 2026-12-17 | cl-6-rate-limits / #10 |
| CL-21 | Visual refresh | 2026-12-17 | cl-21-visual-refresh / #11 |
| CL-7 | Edit a deck in place | 2026-12-17 | cl-7-edit-deck / #12 |
| CL-8 | Goldfish tokens and counters | 2026-12-17 | cl-8-goldfish-tokens / #13 |
| CL-9 | Legal pages and attribution | 2026-12-17 | cl-9-legal-pages / #14 |
| CL-10 | Production readiness | 2026-12-17 | cl-10-production-readiness / #15 |
| CL-11 | Email verification and password reset | 2026-12-17 | cl-11-email-verification / #16 |
| CL-12 | Account settings | 2026-12-17 | cl-12-account-settings / #17 |
| CL-13 | Export a decklist | 2026-12-17 | cl-13-export-decklist / #18 |
| CL-14 | Import from an Archidekt URL | 2026-12-17 | cl-14-archidekt-import / #19 |
| CL-15 | Custom card roles | 2026-12-17 | cl-15-card-roles / #20 |
| CL-16 | Commander bracket estimate | 2026-12-17 | cl-16-bracket-estimate / #21 |
| CL-17 | Goldfish library tools and drag and drop | 2026-12-17 | cl-17-goldfish-tools / #22 |
| CL-18 | Saved goldfish games and stats | 2026-12-17 | cl-18-goldfish-stats / #23 |
| CL-19 | Mana development simulator | 2026-12-17 | cl-19-mana-simulator / #24 |
| CL-20 | Stream the AI deck analysis | 2026-12-17 | cl-20-stream-analysis / #25 |
| CL-22 | Update a deck from a new list | 2026-12-17 | cl-22-update-from-list / #26 |
| CL-23 | Public share links | 2026-12-17 | cl-23-share-links / #27 |
| CL-24 | Deck coach chat | 2026-12-17 | cl-24-deck-coach-chat / #28 |
| CL-25 | Mobile layout | 2026-12-17 | cl-25-mobile-layout / #29 |
| CL-26 | Accessibility pass | 2026-12-17 | cl-26-accessibility / #TBD |

### CL-0: Foundation

**Status:** Done

**Shipped:**
- [x] Email/password auth (Better Auth), with Google/Discord buttons when
      configured.
- [x] Postgres via Drizzle: PGlite locally (with a lockfile), Neon in
      production; `db:studio` and `db:serve` for browsing.
- [x] Decklist import from pasted text or images (Claude vision), resolved
      through Scryfall with fuzzy matching and a card cache.
- [x] Deck page: legality checks, mana curve, color demand vs. sources,
      opening-hand odds, role counts, AI analysis, card list with commander
      toggle.
- [x] Goldfish table: London mulligan (free first), turns, land drops, tapping,
      commander tax, zones, undo, AI turn advice.
- [x] Per-user daily AI quota.

### CL-28: Security fixes for the foundation

**Status:** Done · **Priority:** High

**Problem:** A security review of the foundation found three problems. The
sign-in page's `next` parameter accepts `//evil.example`, which browsers
treat as another site (open redirect). Server actions return raw error
messages, which can expose SQL and internal details. And `adviseTurnAction`
takes the game state from the client without validation, so one request
could send megabytes of made-up text to the AI at the operator's cost.

**Acceptance criteria:**
- [x] A tested `safeRedirectPath()` in `src/lib/` that only allows same-site
      paths (starts with a single `/`; rejects `//`, `/\`, schemes and
      control characters), used for every post-auth redirect and OAuth
      `callbackURL`.
- [x] Server actions return only messages written for users: AI errors and a
      new `UserError` class; anything else becomes "Something went wrong"
      and is logged on the server.
- [x] `adviseTurnAction` validates its input with zod: hand at most 30 names,
      battlefield, graveyard and command zone at most 150 each, question at
      most 500 characters, numbers within sane ranges; every card name must
      be in the user's deck (tokens are added by CL-8).
- [x] Every AI call rejects input over a size budget (default 60,000
      characters of prompt text) before calling the API.
- [x] A global daily cap on AI requests across all users
      (`AI_GLOBAL_DAILY_LIMIT`, default 500), so many sign-ups can't run up
      the bill. Users get a plain "AI is busy today" message.
- [x] Tests for each of the above.

### CL-2: Close the local database lock gap

**Status:** Done · **Priority:** High

**Problem:** PGlite corrupts its data directory if two processes open it, so
`src/db/pglite-lock.ts` writes a PID lockfile. In one manual test,
`npm run dev` appeared to start while `npm run db:serve` held the lock. It
was never confirmed whether the lock was bypassed or the test was flawed.

**Acceptance criteria:**
- [x] Reproduce or rule out the bypass: with `npm run db:serve` running,
      `npm run dev`, `npm run db:migrate` and `npm run db:studio` each exit
      with the "in use by another process" message and don't open the
      database. Record what you found in the PR.
- [x] Fix any bypass found. The lock is taken by the process that actually
      opens PGlite (or its long-lived parent), and is released on exit,
      SIGINT, SIGTERM and SIGHUP.
- [x] A lockfile left by a process that no longer exists doesn't block.
- [x] Unit tests for `lockPgliteDir`: no lock, own lock, live other process,
      stale lock.

**Notes:** To test without disturbing your own checkout, set `PGLITE_DIR` to
a temporary directory.

### CL-1: Database test harness and data-layer tests

**Status:** Done · **Priority:** High

**Problem:** Only the pure modules (parser, analysis, goldfish engine) have
tests. The data layer (`decks.ts`, `scryfall.ts`, the AI quota) has none, so
user scoping, the card cache and the import flow could break unnoticed.
Later items depend on this harness.

**Acceptance criteria:**
- [x] `PGLITE_DIR=memory://` gives an in-memory database: `src/db/index.ts`
      skips the lockfile and directory creation for it.
- [x] Vitest resolves `server-only` to an empty module, so server modules
      can be imported in tests.
- [x] A test helper creates a fresh, migrated in-memory database per test
      file (from `./drizzle`) and seeds users.
- [x] `scryfall.ts` tests with a mocked `fetch`: more than 75 names are split
      across collection requests; misspelled names fall back to fuzzy search
      and are reported as corrected; unknown names are reported as not
      found; cached cards don't trigger a fetch; cards older than the cache
      age are refetched.
- [x] `decks.ts` tests: importing stops when cards are missing unless
      `allowMissing`; duplicate lines that resolve to the same card are
      merged; another user's deck can't be read, renamed, deleted or have
      its commander changed.
- [x] `consumeAiQuota` allows exactly `AI_DAILY_LIMIT` calls per user per UTC
      day, then throws `AiError`.

### CL-3: Card data fixes

**Status:** Done · **Priority:** High

**Problem:** A few card-data details are wrong or rough. Split cards like
Fire // Ice count at their combined mana value (4) on the curve, though
you'd cast either half for 2. MDFCs with a land back count as spells only in
the opening-hand math. And the Scryfall User-Agent names a placeholder URL.

**Acceptance criteria:**
- [x] Cards with Scryfall `layout` `split` (which includes aftermath cards)
      are placed on the curve at the lower of their halves' mana values; the
      card list still shows both costs.
- [x] The opening-hand land odds count MDFCs with a land back face as lands
      (the "Lands" stat still shows them as "+N MDFC").
- [x] The Scryfall User-Agent comes from `SCRYFALL_USER_AGENT` (documented in
      `.env.example`), defaulting to `CommanderLab/<package version>`.
- [x] Tests for each of the above.

### CL-29: Hydration warning from browser extensions

**Status:** Done · **Priority:** High

**Problem:** In development, pages log "A tree hydrated but some attributes
of the server rendered HTML didn't match the client properties" on the root
`<html>` in `src/app/layout.tsx`. A browser extension adds an attribute
(seen: `data-ut-teflon-extensions`) to `<html>` before React hydrates, so
the HTML no longer matches what the server rendered. The app's code isn't
at fault, but the error clutters the console and can hide real hydration
problems.

**Acceptance criteria:**
- [x] The root `<html>` element in `src/app/layout.tsx` has
      `suppressHydrationWarning`, with a short comment saying why
      (extensions add attributes to `<html>`).
- [x] Only `<html>` gets it: `<body>` and everything inside keep their
      hydration checks.
- [x] The PR's "Needs a person" section asks for a check in a browser with
      the extension enabled: open `/decks/new` in `npm run dev` and confirm
      the error is gone.

### CL-4: End-to-end tests

**Status:** Done · **Priority:** High · **Depends on:** CL-1

**Problem:** Nothing tests the app the way a user uses it. Server actions,
redirects, Suspense boundaries and client components are only checked by
hand.

**Acceptance criteria:**
- [x] Playwright (Chromium only) with `npm run e2e`, running against
      `next build && next start` on an in-memory or temporary database.
- [x] Scryfall is never called: `scryfall.ts` reads its base URL from
      `SCRYFALL_API_URL` (default `https://api.scryfall.com`), and the e2e run
      points it at a small local fixture server with recorded responses for
      the cards the tests use. The fixture server listens on 127.0.0.1 only,
      and `SCRYFALL_API_URL` is read only on the server.
- [x] Tests: sign up; sign out; `/decks` redirects to sign-in when signed out;
      import a pasted list (including a misspelled and an unknown card) and
      land on the deck page with stats; mark a commander; start a goldfish
      game, keep, play a land and go to the next turn; delete the deck; a
      second user gets a 404 on the first user's deck URL.
- [x] AI features are not exercised (no API key in tests); the AI panel shows
      its "not configured" error instead of crashing.

**Needs a person:** Add `npx playwright install --with-deps chromium` and
`npm run e2e` to `.github/workflows/ci.yml` once this merges.
