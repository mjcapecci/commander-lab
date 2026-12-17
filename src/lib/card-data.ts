import type { CardFace } from "@/db/schema";

/** Mana value of a single mana cost string like "{1}{R}" (X counts as 0, hybrid takes its largest part). */
export function costManaValue(cost: string | null | undefined): number {
  if (!cost) return 0;
  let total = 0;
  for (const [, sym] of cost.matchAll(/\{([^}]+)\}/g)) {
    if (/^\d+$/.test(sym)) total += Number(sym);
    else if (sym === "X" || sym === "Y" || sym === "Z") continue;
    else {
      // Hybrid like {2/W} counts as 2; {W/U}, {W/P} and colored symbols count as 1.
      const nums = sym
        .split("/")
        .filter((p) => /^\d+$/.test(p))
        .map(Number);
      total += nums.length ? Math.max(...nums) : 1;
    }
  }
  return total;
}

/**
 * The mana value used on the curve. Scryfall's `cmc` for split cards is the
 * combined value, but you cast either half, so use the cheaper half.
 */
export function curveCmc(card: { layout: string; cmc: number; faces: Pick<CardFace, "manaCost">[] }): number {
  if (card.layout !== "split" || card.faces.length < 2) return card.cmc;
  return Math.min(...card.faces.map((f) => costManaValue(f.manaCost)));
}
