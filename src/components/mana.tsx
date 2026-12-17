import { identitySymbols, parseManaCost, type ManaSymbol } from "@/lib/mana-symbols";

function Pip({ s, size }: { s: ManaSymbol; size: number }) {
  if (!s.src) {
    return (
      <span
        role="img"
        aria-label={s.alt}
        title={s.alt}
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-full bg-surface-2 text-[10px] leading-none font-semibold text-muted"
      >
        {s.symbol.length <= 2 ? s.symbol : "?"}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- small static SVGs from public/mana
    <img src={s.src} alt={s.alt} title={s.alt} width={size} height={size} className="inline-block shrink-0" draggable={false} />
  );
}

function Pips({ symbols, size }: { symbols: ManaSymbol[]; size: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 align-middle">
      {symbols.map((s, i) => (
        <Pip key={i} s={s} size={size} />
      ))}
    </span>
  );
}

/** Renders "{2}{G}{G}" as Scryfall mana symbols. Split/DFC costs show the front face. */
export function ManaCost({ cost, size = 16 }: { cost: string | null; size?: number }) {
  const symbols = parseManaCost(cost);
  return symbols.length ? <Pips symbols={symbols} size={size} /> : null;
}

export function ColorIdentity({ colors, size = 16 }: { colors: string[]; size?: number }) {
  return <Pips symbols={identitySymbols(colors)} size={size} />;
}
