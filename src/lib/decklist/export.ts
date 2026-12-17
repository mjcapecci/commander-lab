export type ExportFormat = "standard" | "mtgo";

type ExportCard = { name: string; quantity: number; isCommander: boolean };

const line = (c: ExportCard) => `${c.quantity} ${c.name}`;

/**
 * Plain-text decklist for other sites. "standard" has Commander and Deck
 * sections; "mtgo" has no headers and the commander last after a blank line.
 */
export function exportDecklist(cards: ExportCard[], format: ExportFormat = "standard"): string {
  const commanders = cards.filter((c) => c.isCommander);
  const rest = cards.filter((c) => !c.isCommander);
  const out: string[] = [];
  if (format === "mtgo") {
    out.push(...rest.map(line));
    if (commanders.length) out.push("", ...commanders.map(line));
  } else {
    if (commanders.length) out.push("Commander", ...commanders.map(line), "");
    out.push("Deck", ...rest.map(line));
  }
  return out.join("\n") + "\n";
}

/** Safe file name for a downloaded list. */
export function exportFileName(deckName: string): string {
  const base = deckName.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60);
  return `${base || "decklist"}.txt`;
}
