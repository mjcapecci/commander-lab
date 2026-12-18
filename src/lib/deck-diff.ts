/** A deck line after names are resolved to cards. */
export type DiffRow = { oracleId: string; name: string; quantity: number; isCommander: boolean };

export type DeckDiff = {
  added: DiffRow[];
  removed: DiffRow[];
  quantityChanged: { oracleId: string; name: string; from: number; to: number }[];
  commanderAdded: DiffRow[];
  commanderRemoved: DiffRow[];
  unchanged: number;
  hasChanges: boolean;
};

/**
 * Collapses parsed lines that resolved to the same card ("Fire/Ice" and "Fire // Ice"),
 * dropping lines that didn't resolve.
 */
export function collapseLines(
  lines: { name: string; quantity: number; isCommander: boolean }[],
  resolved: Map<string, { oracleId: string; name: string }>,
): DiffRow[] {
  const rows = new Map<string, DiffRow>();
  for (const line of lines) {
    const c = resolved.get(line.name.trim());
    if (!c) continue;
    const prev = rows.get(c.oracleId);
    rows.set(c.oracleId, {
      oracleId: c.oracleId,
      name: c.name,
      quantity: (prev?.quantity ?? 0) + line.quantity,
      isCommander: (prev?.isCommander ?? false) || line.isCommander,
    });
  }
  return [...rows.values()];
}

/**
 * Lists without commander information (no heading or tag, or an MTGO-style export) shouldn't clear
 * the deck's commanders. If no row in the new list is a commander, cards that are still in the deck
 * keep their current commander flag.
 */
export function carryOverCommanders(current: DiffRow[], next: DiffRow[]): DiffRow[] {
  if (next.some((r) => r.isCommander)) return next;
  const was = new Set(current.filter((r) => r.isCommander).map((r) => r.oracleId));
  return next.map((r) => (was.has(r.oracleId) ? { ...r, isCommander: true } : r));
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/**
 * Compares two decks by oracle id. A card that stays in the deck is never "added" or "removed",
 * even if its quantity or commander flag changes. A commander that enters or leaves the deck
 * is listed under both the card change and the commander change.
 */
export function diffDecks(current: DiffRow[], next: DiffRow[]): DeckDiff {
  const before = new Map(current.map((r) => [r.oracleId, r]));
  const after = new Map(next.map((r) => [r.oracleId, r]));
  const diff: DeckDiff = {
    added: [],
    removed: [],
    quantityChanged: [],
    commanderAdded: [],
    commanderRemoved: [],
    unchanged: 0,
    hasChanges: false,
  };
  for (const row of next) {
    const old = before.get(row.oracleId);
    if (!old) {
      diff.added.push(row);
      if (row.isCommander) diff.commanderAdded.push(row);
      continue;
    }
    let same = true;
    if (old.quantity !== row.quantity) {
      diff.quantityChanged.push({ oracleId: row.oracleId, name: row.name, from: old.quantity, to: row.quantity });
      same = false;
    }
    if (!old.isCommander && row.isCommander) {
      diff.commanderAdded.push(row);
      same = false;
    } else if (old.isCommander && !row.isCommander) {
      diff.commanderRemoved.push(row);
      same = false;
    }
    if (same) diff.unchanged++;
  }
  for (const row of current) {
    if (after.has(row.oracleId)) continue;
    diff.removed.push(row);
    if (row.isCommander) diff.commanderRemoved.push(row);
  }
  for (const list of [diff.added, diff.removed, diff.quantityChanged, diff.commanderAdded, diff.commanderRemoved]) {
    list.sort(byName);
  }
  diff.hasChanges =
    diff.added.length > 0 ||
    diff.removed.length > 0 ||
    diff.quantityChanged.length > 0 ||
    diff.commanderAdded.length > 0 ||
    diff.commanderRemoved.length > 0;
  return diff;
}
