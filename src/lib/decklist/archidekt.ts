import { z } from "zod";

import { UserError } from "../errors";

import { formatDecklist } from "./parse";

export const MOXFIELD_MESSAGE =
  "Moxfield doesn't allow importing by link. In Moxfield, use More → Export and paste the list here.";

const ARCHIDEKT_HOSTS = new Set(["archidekt.com", "www.archidekt.com"]);
const MOXFIELD_HOSTS = new Set(["moxfield.com", "www.moxfield.com"]);
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

export type DeckLink = { site: "archidekt"; id: number } | { site: "moxfield" } | null;

/** Recognises a deck link. Only the numeric id is kept; the typed URL is never fetched. */
export function parseDeckLink(input: string): DeckLink {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (MOXFIELD_HOSTS.has(host)) return { site: "moxfield" };
  if (!ARCHIDEKT_HOSTS.has(host)) return null;
  const m = /^\/decks\/(\d{1,9})(?:\/|$)/.exec(url.pathname);
  return m ? { site: "archidekt", id: Number(m[1]) } : null;
}

/** The live API returns null for empty lists (e.g. uncategorized cards), so treat null as empty. */
const list = <T extends z.ZodType>(item: T, max: number) =>
  z.array(item).max(max).nullish().transform((v) => v ?? []);

const ResponseSchema = z.object({
  name: z.string().max(500).nullish(),
  categories: list(z.object({ name: z.string().max(200), includedInDeck: z.boolean().nullish() }), 500),
  cards: z
    .array(
      z.object({
        quantity: z.number().int().min(1).max(999),
        categories: list(z.string().max(200), 50),
        card: z.object({ oracleCard: z.object({ name: z.string().min(1).max(300) }) }),
      }),
    )
    .max(5000),
});

const SKIPPED = ["maybeboard", "sideboard"];

/** Maps an Archidekt deck response to a decklist, skipping maybeboard, sideboard and excluded categories. */
export function archidektToDeck(json: unknown): { name: string; text: string } {
  const parsed = ResponseSchema.safeParse(json);
  if (!parsed.success) throw new UserError("Archidekt returned a deck we couldn't read.");
  const { name, categories, cards } = parsed.data;
  const excluded = new Set(categories.filter((c) => c.includedInDeck === false).map((c) => c.name.toLowerCase()));
  for (const s of SKIPPED) excluded.add(s);

  const lines: { name: string; quantity: number; isCommander: boolean }[] = [];
  for (const c of cards) {
    const cats = c.categories.map((x) => x.toLowerCase());
    if (cats.some((x) => excluded.has(x))) continue;
    lines.push({
      name: c.card.oracleCard.name,
      quantity: c.quantity,
      isCommander: cats.includes("commander"),
    });
  }
  if (!lines.length) throw new UserError("That Archidekt deck has no cards in its main list.");
  return { name: (name ?? "").trim().slice(0, 120), text: formatDecklist(lines) };
}

const NOT_FOUND = "Couldn't load that deck. It may be private or deleted; make sure it's public on Archidekt.";

/** Fetches a deck from Archidekt's fixed API URL built from the id. Never follows redirects. */
export async function fetchArchidektDeck(id: number, fetchImpl: typeof fetch = fetch) {
  let res: Response;
  try {
    res = await fetchImpl(`https://archidekt.com/api/decks/${id}/`, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: "application/json", "User-Agent": "CommanderLab/1.0" },
    });
  } catch (err) {
    console.error("Archidekt fetch failed", err);
    throw new UserError("Couldn't reach Archidekt. Try again in a moment.");
  }
  if (res.status === 404 || res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) {
    throw new UserError(NOT_FOUND);
  }
  if (!res.ok) {
    console.error("Archidekt responded", res.status);
    throw new UserError("Archidekt isn't responding right now. Try again in a moment.");
  }
  const text = await readLimited(res, MAX_BYTES);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new UserError("Archidekt returned a deck we couldn't read.");
  }
  return archidektToDeck(json);
}

async function readLimited(res: Response, max: number): Promise<string> {
  const tooBig = () => new UserError("That deck is too large to import.");
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) throw tooBig();
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Loads a deck from a pasted link, for the import form to review. */
export async function importFromLink(input: string, fetchImpl: typeof fetch = fetch) {
  const link = parseDeckLink(input);
  if (!link) throw new UserError("Paste an Archidekt deck link, like archidekt.com/decks/123456.");
  if (link.site === "moxfield") throw new UserError(MOXFIELD_MESSAGE);
  return fetchArchidektDeck(link.id, fetchImpl);
}
