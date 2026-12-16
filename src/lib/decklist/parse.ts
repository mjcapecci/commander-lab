/**
 * Parses decklists exported from Moxfield, Archidekt, MTGO/Arena, EDHREC,
 * TappedOut, or typed by hand. Tolerates:
 *   1 Sol Ring
 *   1x Sol Ring
 *   Sol Ring
 *   1 Sol Ring (C21) 263 *F*
 *   1 Atraxa, Praetors' Voice [Commander{top}]
 *   1 Atraxa, Praetors' Voice *CMDR*
 *   Commander / // Commander / # Commander: / COMMANDER (1)   (section headers)
 */

export type ParsedLine = {
  name: string;
  quantity: number;
  isCommander: boolean;
};

export type ParseResult = {
  cards: ParsedLine[];
  /** Sections that were skipped (sideboard, maybeboard, tokens...) with card counts. */
  skipped: { section: string; count: number }[];
  /** Lines that couldn't be understood. */
  unparsed: string[];
};

type Section = "main" | "commander" | "skip";

const COMMANDER_HEADERS = /^(commanders?|command zone|cmdr|companion)$/;
const MAIN_HEADERS =
  /^(deck|main ?deck|main ?board|mainboard|library|creatures?|instants?|sorcery|sorceries|artifacts?|enchantments?|planeswalkers?|lands?|battles?|other|spells?|ramp|draw|removal)$/;
const SKIP_HEADERS = /^(sideboard|side ?board|maybe ?board|maybeboard|considering|tokens?|attractions?|stickers?)$/;

function classifyHeader(raw: string): { section: Section; label: string } | null {
  const label = raw
    .replace(/^(\/\/|#+)\s*/, "")
    .replace(/[:]+$/, "")
    .replace(/\s*\(\d+\)\s*$/, "")
    .trim();
  const key = label.toLowerCase();
  if (COMMANDER_HEADERS.test(key)) return { section: "commander", label };
  if (SKIP_HEADERS.test(key)) return { section: "skip", label };
  if (MAIN_HEADERS.test(key)) return { section: "main", label };
  return null;
}

const LINE_RE = /^(?:(\d+)\s*x?\s+)?(.+)$/i;

/** Strips set codes, collector numbers, foil markers and category tags from a card name. */
export function cleanCardName(raw: string): { name: string; commanderTag: boolean; skipTag: boolean } {
  let s = raw.trim();
  let commanderTag = false;
  let skipTag = false;

  // Archidekt-style categories: [Commander{top}], [Maybeboard{noDeck}{noPrice}]
  s = s.replace(/\[([^\]]*)\]/g, (_, inner: string) => {
    if (/commander/i.test(inner)) commanderTag = true;
    if (/maybeboard|sideboard|nodeck/i.test(inner)) skipTag = true;
    return "";
  });
  // Moxfield/other markers: *CMDR*, *F*, *E*, *A* (alter), etc.
  s = s.replace(/\*([A-Za-z]+)\*/g, (_, inner: string) => {
    if (/^cmdr$/i.test(inner)) commanderTag = true;
    return "";
  });
  // Set code + optional collector number: (C21) 263, (PLST) ARB-1, (sld) 1234★
  s = s.replace(/\s\(([A-Za-z0-9]{2,6})\)(\s+[A-Za-z0-9★\-]+)?/g, "");
  // Arena-style trailing set/number without parens: "Sol Ring C21 263" is too ambiguous; leave.
  // Trailing "^Tag^" (TappedOut) and "#tags" (Moxfield extended)
  s = s.replace(/\^[^^]*\^/g, "").replace(/\s#\S+/g, "");
  // Normalize split / double-faced separators: "Fire/Ice", "Fire // Ice"
  s = s.replace(/\s*\/\/?\s*/g, " // ");

  return { name: s.replace(/\s+/g, " ").trim(), commanderTag, skipTag };
}

export function parseDecklist(text: string): ParseResult {
  const result: ParseResult = { cards: [], skipped: [], unparsed: [] };
  let section: Section = "main";
  let skipLabel = "";

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const header = classifyHeader(line);
    if (header) {
      section = header.section;
      if (section === "skip") {
        skipLabel = header.label;
        result.skipped.push({ section: skipLabel, count: 0 });
      }
      continue;
    }
    if (/^SB:\s/.test(line)) continue; // MTGO sideboard entries
    if (line.startsWith("//") || line.startsWith("#")) continue; // comments

    const match = LINE_RE.exec(line);
    if (!match) {
      result.unparsed.push(line);
      continue;
    }
    const quantity = match[1] ? Number.parseInt(match[1], 10) : 1;
    const { name, commanderTag, skipTag } = cleanCardName(match[2]);
    if (!name || quantity <= 0 || !/[a-z]/i.test(name)) {
      result.unparsed.push(line);
      continue;
    }

    if (section === "skip" || skipTag) {
      const last = result.skipped.at(-1);
      if (last && section === "skip") last.count += quantity;
      else result.skipped.push({ section: skipTag ? "Maybeboard" : skipLabel, count: quantity });
      continue;
    }

    const isCommander = section === "commander" || commanderTag;
    const existing = result.cards.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      existing.quantity += quantity;
      existing.isCommander ||= isCommander;
    } else {
      result.cards.push({ name, quantity, isCommander });
    }
  }
  return result;
}

/** Serializes back to the canonical text format (used after image extraction). */
export function formatDecklist(cards: { name: string; quantity: number; isCommander: boolean }[]): string {
  const commanders = cards.filter((c) => c.isCommander);
  const rest = cards.filter((c) => !c.isCommander);
  const out: string[] = [];
  if (commanders.length) {
    out.push("Commander");
    for (const c of commanders) out.push(`${c.quantity} ${c.name}`);
    out.push("", "Deck");
  }
  for (const c of rest) out.push(`${c.quantity} ${c.name}`);
  return out.join("\n");
}
