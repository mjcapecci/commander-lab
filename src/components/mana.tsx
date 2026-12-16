const PIP_STYLE: Record<string, string> = {
  W: "bg-[#f8f3d8] text-[#3b3420]",
  U: "bg-[#b3d4ee] text-[#10324d]",
  B: "bg-[#c9bfbc] text-[#1f1a18]",
  R: "bg-[#f1ae93] text-[#4a1607]",
  G: "bg-[#a6d2b4] text-[#0f3b20]",
  C: "bg-[#d3d1cd] text-[#2c2b28]",
};

function Pip({ symbol }: { symbol: string }) {
  const parts = symbol.split("/");
  const color = parts.find((p) => PIP_STYLE[p] && p !== "C") ?? (PIP_STYLE[symbol] ? symbol : "C");
  const label = symbol.replace("/P", "ᵖ");
  return (
    <span
      className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-0.5 text-[10px] leading-none font-bold ${PIP_STYLE[color]}`}
      title={`{${symbol}}`}
    >
      {/^[WUBRGC]$/.test(symbol) ? "" : label}
    </span>
  );
}

/** Renders "{2}{G}{G}" as pips. Split/DFC costs show the front face. */
export function ManaCost({ cost }: { cost: string | null }) {
  if (!cost) return null;
  const symbols = [...cost.split(" // ")[0].matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
  return (
    <span className="inline-flex gap-0.5 align-middle">
      {symbols.map((s, i) => (
        <Pip key={i} symbol={s} />
      ))}
    </span>
  );
}

export function ColorIdentity({ colors }: { colors: string[] }) {
  const ordered = ["W", "U", "B", "R", "G"].filter((c) => colors.includes(c));
  return <ManaCost cost={(ordered.length ? ordered : ["C"]).map((c) => `{${c}}`).join("")} />;
}
