# Commander Lab

Import, analyze and goldfish Magic: The Gathering Commander decks.

- **Import**: paste a list from Moxfield, Archidekt, MTGO/Arena, TappedOut, EDHREC or plain text, or upload screenshots/photos and Claude transcribes them. Names are resolved via Scryfall (batch lookup + fuzzy matching for typos), and the card data is cached in the database.
- **Analyze**: mana curve, color demand vs. land sources, role counts (ramp, draw, removal, wipes, …) with typical targets, legality checks (singleton, color identity, banned cards), opening-hand land odds, plus an on-demand AI coach (gameplan, mulligan guide, key cards, suggested swaps).
- **Goldfish**: a solo table that keeps the bookkeeping (London mulligan with a free first mull, turns, draws, land drops, tapping, commander tax, undo) while you move the cards. An AI coach can suggest a line for the current turn.

## Stack

| Concern | Choice |
|---|---|
| App | Next.js 16 (App Router, Cache Components, Server Actions), React 19, Tailwind 4 |
| DB | Postgres via Drizzle ORM: **PGlite** (embedded, no server) locally, **Neon** in production |
| Auth | Better Auth (email/password; Google/Discord OAuth when configured) |
| Card data | Scryfall API, cached in the `card` table (refreshed after 14 days) |
| AI | Anthropic API (`claude-opus-5-5`) with structured outputs |

## Getting started

```bash
nvm use                 # Node 24 (see .nvmrc)
npm install
cp .env.example .env.local
# set BETTER_AUTH_SECRET (openssl rand -base64 32) and ANTHROPIC_API_KEY
npm run dev             # applies migrations, then starts http://localhost:3000
```

Everything except the AI features works without an API key.

### Local database notes

The dev database is a PGlite data directory at `./.data/pglite`. PGlite is single-process, so only one process can have it open at a time. A lockfile enforces this for every script below, so stop `npm run dev` before using them. To reset, delete `./.data`.

To browse the data:

- **Drizzle Studio** (simplest): `npm run db:studio`, then open https://local.drizzle.studio.
- **pgAdmin / TablePlus / DBeaver / psql**: `npm run db:serve` exposes the database over the Postgres protocol at `127.0.0.1:5432` (database `postgres`, user `postgres`, any password). It multiplexes connections over PGlite's single connection, so some tool features may misbehave. Use it for browsing and ad-hoc queries.

### Scripts

| Script | |
|---|---|
| `npm run dev` | migrate + dev server |
| `npm run db:generate` | generate a SQL migration after editing `src/db/schema.ts` |
| `npm run db:migrate` | apply migrations (PGlite, or Neon when `DATABASE_URL` is set) |
| `npm run db:studio` | browse the local DB in Drizzle Studio |
| `npm run db:serve` | serve the local DB on port 5432 for pgAdmin etc. |
| `npm test` | unit tests (parser, analysis, goldfish engine) |
| `npm run typecheck` / `npm run lint` | |

## Setting up Google and Discord sign-in

Both are optional. A provider's button appears on the sign-in and sign-up pages only when its client ID and secret are both set. Restart the server after changing env vars.

| Provider | Create the app at | Env vars |
|---|---|---|
| Google | [Google Cloud Console](https://console.cloud.google.com/apis/credentials): create an OAuth client ID of type "Web application" | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Discord | [Discord Developer Portal](https://discord.com/developers/applications): New Application, then OAuth2 | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` |

Add these redirect (callback) URLs to each app:

| | Local | Production |
|---|---|---|
| Google | `http://localhost:3000/api/auth/callback/google` | `https://<your-domain>/api/auth/callback/google` |
| Discord | `http://localhost:3000/api/auth/callback/discord` | `https://<your-domain>/api/auth/callback/discord` |

Set `BETTER_AUTH_URL` to the app's origin (`http://localhost:3000` locally). Google also needs the app's origin under "Authorized JavaScript origins".

Signing in with a provider links to an existing account with the same email only if the provider says the email is verified (Google's `email_verified`, Discord's `verified`). If the existing account's own email was never verified, linking also removes its password and signs out its other sessions, so only the provider's owner keeps access.

## Deploying (Vercel + Neon)

1. Create a Neon project and copy its pooled connection string.
2. In Vercel, set `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (your production URL), `ANTHROPIC_API_KEY`, and optionally `AI_DAILY_LIMIT` and the OAuth client IDs/secrets.
3. Set `NEXT_PUBLIC_OPERATOR_NAME` and `NEXT_PUBLIC_CONTACT_EMAIL`: the person running the site and where to reach them, shown on `/privacy` and `/terms`. They're read at build time, so redeploy after changing them.
4. Run migrations against Neon before the new version starts serving traffic, since a new build may expect new columns. Either run `DATABASE_URL=<neon connection string> npm run db:migrate` from your machine or CI before promoting the deploy, or make it a deploy step that runs before the build is promoted. Already applied migrations are skipped, so it's safe to re-run.
5. Check the deployment: `GET /api/health` returns `{ "ok": true }` when the app can reach the database, and 503 otherwise. Point an uptime monitor at it.
6. The AI analysis streams from `POST /api/analyze`, which sets `maxDuration = 120` seconds. Make sure your plan allows functions that long, or lower it in `src/app/api/analyze/route.ts`.

In production, `BETTER_AUTH_SECRET` must be at least 32 characters. The app validates its environment on first use and names every missing or invalid variable in the error (never the values). Security headers, including a nonce-based Content-Security-Policy, are set in `src/proxy.ts`; the nonce means every page is rendered per request.

OAuth callback URLs are `https://<your-domain>/api/auth/callback/google` and `/api/auth/callback/discord`.

## Project layout

```
src/
  app/                    routes (landing, auth, decks, deck detail, goldfish)
    decks/actions.ts      all server actions (auth-checked, user-scoped)
  db/                     Drizzle schema + driver selection (PGlite / Neon)
  lib/
    decklist/parse.ts     decklist text parser
    scryfall.ts           name resolution + card cache
    analysis.ts           deterministic deck analysis
    goldfish/engine.ts    pure, seeded game-state reducer
    ai.ts                 Claude calls (image import, deck analysis, turn advice) + per-user daily quota
  proxy.ts                optimistic auth redirect for /decks/*
```
