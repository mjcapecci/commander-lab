import "server-only";

import { inArray, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { card, type CardFace } from "@/db/schema";

import { UserError } from "./errors";
import { createThrottle } from "./throttle";
import { scryfallUserAgent } from "./user-agent";

// Scryfall asks for a descriptive UA, an Accept header, and <= 10 req/s.
const headers = () => ({
  "User-Agent": scryfallUserAgent(),
  Accept: "application/json",
  "Content-Type": "application/json",
});
// Overridable (server-side only) so e2e runs can point at a local fixture server.
const api = () => process.env.SCRYFALL_API_URL?.trim().replace(/\/+$/, "") || "https://api.scryfall.com";
const CACHE_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 14; // refresh card data every two weeks

type ScryfallImageUris = { normal?: string; art_crop?: string };
type ScryfallFace = {
  name: string;
  mana_cost?: string;
  type_line?: string;
  oracle_text?: string;
  colors?: string[];
  image_uris?: ScryfallImageUris;
};
type ScryfallCard = {
  id: string;
  oracle_id?: string;
  name: string;
  layout: string;
  mana_cost?: string;
  cmc?: number;
  type_line?: string;
  oracle_text?: string;
  colors?: string[];
  color_identity: string[];
  produced_mana?: string[];
  keywords?: string[];
  card_faces?: (ScryfallFace & { oracle_id?: string })[];
  image_uris?: ScryfallImageUris;
  legalities?: Record<string, string>;
  edhrec_rank?: number;
  game_changer?: boolean;
  prices?: { usd?: string | null; usd_foil?: string | null };
};

export type CardRow = typeof card.$inferSelect;

export const nameKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const frontKey = (name: string) => nameKey(name.split(" // ")[0]);

function toRow(c: ScryfallCard): typeof card.$inferInsert | null {
  const oracleId = c.oracle_id ?? c.card_faces?.[0]?.oracle_id;
  if (!oracleId) return null;
  const faces: CardFace[] = (c.card_faces ?? []).map((f) => ({
    name: f.name,
    manaCost: f.mana_cost || null,
    typeLine: f.type_line ?? null,
    oracleText: f.oracle_text ?? null,
    imageNormal: f.image_uris?.normal ?? null,
  }));
  const front = c.card_faces?.[0];
  const oracleText =
    c.oracle_text ?? (faces.length ? faces.map((f) => f.oracleText ?? "").join("\n//\n") : null);
  return {
    oracleId,
    scryfallId: c.id,
    name: c.name,
    nameKey: nameKey(c.name),
    frontNameKey: frontKey(c.name),
    layout: c.layout,
    // For modal DFCs / adventures the castable cost is the front face's.
    manaCost: c.mana_cost || front?.mana_cost || null,
    cmc: c.cmc ?? 0,
    typeLine: c.type_line ?? front?.type_line ?? "",
    oracleText,
    colors: c.colors ?? front?.colors ?? [],
    colorIdentity: c.color_identity,
    producedMana: c.produced_mana ?? [],
    keywords: c.keywords ?? [],
    faces,
    imageNormal: c.image_uris?.normal ?? front?.image_uris?.normal ?? null,
    imageArtCrop: c.image_uris?.art_crop ?? front?.image_uris?.art_crop ?? null,
    commanderLegal: !["not_legal", "banned"].includes(c.legalities?.commander ?? "legal"),
    edhrecRank: c.edhrec_rank ?? null,
    priceUsd: c.prices?.usd ?? c.prices?.usd_foil ?? null,
    gameChanger: c.game_changer ?? false,
    updatedAt: new Date(),
  };
}

async function upsert(rows: (typeof card.$inferInsert)[]) {
  if (!rows.length) return;
  // Dedupe by oracleId: the same card can come back for two differently spelled lookups.
  const unique = [...new Map(rows.map((r) => [r.oracleId, r])).values()];
  await db
    .insert(card)
    .values(unique)
    .onConflictDoUpdate({
      target: card.oracleId,
      set: {
        scryfallId: sql`excluded.scryfall_id`,
        name: sql`excluded.name`,
        nameKey: sql`excluded.name_key`,
        frontNameKey: sql`excluded.front_name_key`,
        layout: sql`excluded.layout`,
        manaCost: sql`excluded.mana_cost`,
        cmc: sql`excluded.cmc`,
        typeLine: sql`excluded.type_line`,
        oracleText: sql`excluded.oracle_text`,
        colors: sql`excluded.colors`,
        colorIdentity: sql`excluded.color_identity`,
        producedMana: sql`excluded.produced_mana`,
        keywords: sql`excluded.keywords`,
        faces: sql`excluded.faces`,
        imageNormal: sql`excluded.image_normal`,
        imageArtCrop: sql`excluded.image_art_crop`,
        commanderLegal: sql`excluded.commander_legal`,
        edhrecRank: sql`excluded.edhrec_rank`,
        priceUsd: sql`excluded.price_usd`,
        gameChanger: sql`excluded.game_changer`,
        updatedAt: sql`excluded.updated_at`,
      },
    });
}

// At most 10 requests per second per server instance (Scryfall's published limit).
export const scryfallThrottle = createThrottle(100);

const BUSY = "Card lookup is busy right now. Please try again in a minute.";

function assertOk(res: Response, what: string) {
  if (res.status === 429) throw new UserError(BUSY);
  if (!res.ok) throw new Error(`Scryfall ${what} failed (${res.status})`);
}

async function fetchCollection(names: string[]): Promise<{ found: ScryfallCard[]; notFound: string[] }> {
  await scryfallThrottle();
  const res = await fetch(`${api()}/cards/collection`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ identifiers: names.map((name) => ({ name })) }),
    cache: "no-store",
  });
  assertOk(res, "collection lookup");
  const json = (await res.json()) as { data: ScryfallCard[]; not_found: { name: string }[] };
  return { found: json.data, notFound: json.not_found.map((n) => n.name) };
}

async function fetchFuzzy(name: string): Promise<ScryfallCard | null> {
  await scryfallThrottle();
  const res = await fetch(`${api()}/cards/named?fuzzy=${encodeURIComponent(name)}`, {
    headers: headers(),
    cache: "no-store",
  });
  if (res.status === 404) return null;
  assertOk(res, "fuzzy lookup");
  return (await res.json()) as ScryfallCard;
}

export type ResolveResult = {
  /** Input name (as typed) -> card row. */
  resolved: Map<string, CardRow>;
  /** Input names that matched via fuzzy search, so the UI can show "did you mean". */
  corrected: { input: string; matched: string }[];
  notFound: string[];
};

function lookupLocal(rows: CardRow[], input: string): CardRow | undefined {
  const k = nameKey(input);
  return rows.find((r) => r.nameKey === k) ?? rows.find((r) => r.frontNameKey === frontKey(input));
}

/** Resolves card names to cached card rows, fetching any missing or stale ones from Scryfall. */
export async function resolveCardNames(names: string[]): Promise<ResolveResult> {
  const inputs = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  const keys = inputs.map(nameKey);
  const fronts = inputs.map(frontKey);
  const result: ResolveResult = { resolved: new Map(), corrected: [], notFound: [] };

  const cached = keys.length
    ? await db.select().from(card).where(or(inArray(card.nameKey, keys), inArray(card.frontNameKey, fronts)))
    : [];

  const staleBefore = Date.now() - CACHE_MAX_AGE_MS;
  const missing: string[] = [];
  for (const input of inputs) {
    const hit = lookupLocal(cached, input);
    // Rows cached before game_changer existed (null) are refetched, in the same 75-card batches.
    if (hit && hit.updatedAt.getTime() > staleBefore && hit.gameChanger !== null) result.resolved.set(input, hit);
    else missing.push(input);
  }
  if (!missing.length) return result;

  // 1) Exact batch lookups (75 identifiers per request).
  const fetched: ScryfallCard[] = [];
  const unmatched: string[] = [];
  for (let i = 0; i < missing.length; i += 75) {
    const { found, notFound } = await fetchCollection(missing.slice(i, i + 75));
    fetched.push(...found);
    unmatched.push(...notFound);
  }

  // 2) Fuzzy fallback for typos / OCR mistakes (one request each, rate limited).
  const fuzzyMatches: { input: string; card: ScryfallCard }[] = [];
  for (const input of unmatched.slice(0, 40)) {
    const hit = await fetchFuzzy(input);
    if (hit) fuzzyMatches.push({ input, card: hit });
    else result.notFound.push(input);
  }
  result.notFound.push(...unmatched.slice(40));

  const rows = [...fetched, ...fuzzyMatches.map((m) => m.card)]
    .map(toRow)
    .filter((r): r is NonNullable<typeof r> => r !== null);
  await upsert(rows);

  const fresh = rows.length
    ? await db.select().from(card).where(inArray(card.oracleId, rows.map((r) => r.oracleId)))
    : [];
  const all = [...fresh, ...cached];
  for (const input of missing) {
    if (result.notFound.includes(input)) continue;
    const fuzzy = fuzzyMatches.find((m) => m.input === input);
    const row = fuzzy
      ? all.find((r) => r.oracleId === (fuzzy.card.oracle_id ?? fuzzy.card.card_faces?.[0]?.oracle_id))
      : lookupLocal(all, input);
    if (!row) {
      result.notFound.push(input);
      continue;
    }
    result.resolved.set(input, row);
    if (fuzzy && nameKey(row.name) !== nameKey(input) && frontKey(row.name) !== nameKey(input)) {
      result.corrected.push({ input, matched: row.name });
    }
  }
  return result;
}
