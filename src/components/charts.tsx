import type { DeckReport } from "@/lib/analysis";
import { COLOR_NAMES, type Color } from "@/lib/deck-types";

function Tooltip({ children }: { children: React.ReactNode }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 rounded-md border border-border bg-surface px-2 py-1 text-xs whitespace-nowrap shadow-lg group-hover:block group-focus-visible:block">
      {children}
    </div>
  );
}

/** The numbers behind a chart as a real table, for screen readers and anyone who wants exact values. */
function ChartData({ caption, columns, rows }: { caption: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-xs">
      <summary className="w-fit cursor-pointer text-muted hover:text-foreground">Show data as a table</summary>
      <table className="mt-2 w-full max-w-lg text-left tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-muted">
            {columns.map((c) => (
              <th key={c} scope="col" className="pr-4 pb-1 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-t border-border">
              <th scope="row" className="py-1 pr-4 font-normal">
                {r[0]}
              </th>
              {r.slice(1).map((v, i) => (
                <td key={i} className="py-1 pr-4">
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function Legend({ items }: { items: { label: string; className: string }[] }) {
  return (
    <div className="flex gap-4 text-xs text-muted">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-sm ${i.className}`} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

const PLOT_H = 140; // px

/** Stacked bars: nonland cards by mana value, permanents vs instants/sorceries. */
export function ManaCurveChart({ curve }: { curve: DeckReport["curve"] }) {
  const max = Math.max(1, ...curve.map((c) => c.permanents + c.spells));
  const px = (n: number) => (n / max) * PLOT_H;
  return (
    <figure>
      <div className="mb-3 flex items-baseline justify-between">
        <figcaption className="text-sm font-medium">Mana curve</figcaption>
        <Legend
          items={[
            { label: "Permanents", className: "bg-series-1" },
            { label: "Instants & sorceries", className: "bg-series-2" },
          ]}
        />
      </div>
      <div className="flex items-end gap-2 border-b border-grid" style={{ height: PLOT_H + 18 }}>
        {curve.map((c) => {
          const total = c.permanents + c.spells;
          return (
            <div
              key={c.mv}
              tabIndex={0}
              role="img"
              aria-label={`Mana value ${c.mv === 7 ? "7 or more" : c.mv}: ${total} cards, ${c.permanents} permanents and ${c.spells} instants and sorceries`}
              className="group relative flex h-full flex-1 flex-col items-center justify-end"
            >
              <Tooltip>
                <div className="font-medium">MV {c.mv === 7 ? "7+" : c.mv}: {total}</div>
                <div className="text-muted">{c.permanents} permanents · {c.spells} spells</div>
              </Tooltip>
              {total > 0 && <span className="mb-1 text-[11px] text-muted tabular-nums">{total}</span>}
              <div className="flex w-full max-w-10 flex-col gap-[2px] group-hover:opacity-85">
                {c.spells > 0 && <div className="rounded-t bg-series-2" style={{ height: px(c.spells) }} />}
                {c.permanents > 0 && (
                  <div className={`bg-series-1 ${c.spells ? "" : "rounded-t"}`} style={{ height: px(c.permanents) }} />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-2 text-xs text-muted">
        {curve.map((c) => (
          <span key={c.mv} className="flex-1 text-center tabular-nums">{c.mv === 7 ? "7+" : c.mv}</span>
        ))}
      </div>
      <ChartData
        caption="Nonland cards by mana value"
        columns={["Mana value", "Permanents", "Instants & sorceries", "Total"]}
        rows={curve.map((c) => [c.mv === 7 ? "7+" : c.mv, c.permanents, c.spells, c.permanents + c.spells])}
      />
    </figure>
  );
}

/**
 * For each color in the deck: share of colored pips vs share of colored land
 * sources. Both are percentages, so they share one axis.
 */
export function ColorBalanceChart({ report }: { report: DeckReport }) {
  const colors = report.colorIdentity.filter((c) => report.pips[c] > 0 || report.sources[c].lands > 0);
  if (!colors.length) return <p className="text-sm text-muted">Colorless deck. No color requirements.</p>;
  const pipTotal = colors.reduce((s, c) => s + report.pips[c], 0) || 1;
  const srcTotal = colors.reduce((s, c) => s + report.sources[c].lands, 0) || 1;
  const rows = colors.map((c: Color) => ({
    color: c,
    pips: report.pips[c],
    pipShare: report.pips[c] / pipTotal,
    lands: report.sources[c].lands,
    other: report.sources[c].other,
    srcShare: report.sources[c].lands / srcTotal,
  }));
  return (
    <figure>
      <div className="mb-3 flex items-baseline justify-between">
        <figcaption className="text-sm font-medium">Color demand vs. land sources</figcaption>
        <Legend
          items={[
            { label: "% of pips", className: "bg-series-1" },
            { label: "% of land sources", className: "bg-series-2" },
          ]}
        />
      </div>
      <div className="space-y-3">
        {rows.map((r) => (
          <div
            key={r.color}
            tabIndex={0}
            role="img"
            aria-label={`${COLOR_NAMES[r.color]}: ${Math.round(r.pipShare * 100)}% of pips, ${Math.round(r.srcShare * 100)}% of land sources, ${r.lands} lands and ${r.other} other sources`}
            className="group relative grid grid-cols-[4.5rem_1fr] items-center gap-3"
          >
            <Tooltip>
              <div className="font-medium">{COLOR_NAMES[r.color]}</div>
              <div className="text-muted">
                {Math.round(r.pips)} pips · {r.lands} lands · {r.other} other sources
              </div>
            </Tooltip>
            <span className="text-xs text-muted">{COLOR_NAMES[r.color]}</span>
            <div className="space-y-[2px]">
              {[
                { share: r.pipShare, cls: "bg-series-1", text: `${Math.round(r.pipShare * 100)}% · ${Math.round(r.pips)} pips` },
                { share: r.srcShare, cls: "bg-series-2", text: `${Math.round(r.srcShare * 100)}% · ${r.lands} lands` },
              ].map((b, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className={`h-2.5 rounded-r ${b.cls}`} style={{ width: `${Math.max(1, b.share * 75)}%` }} />
                  <span className="text-[11px] text-muted tabular-nums">{b.text}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <ChartData
        caption="Color demand compared with land sources"
        columns={["Color", "Pips", "% of pips", "Lands", "% of land sources", "Other sources"]}
        rows={rows.map((r) => [
          COLOR_NAMES[r.color],
          Math.round(r.pips),
          `${Math.round(r.pipShare * 100)}%`,
          r.lands,
          `${Math.round(r.srcShare * 100)}%`,
          r.other,
        ])}
      />
    </figure>
  );
}

/** Probability of drawing exactly k lands in the opening 7. Keepable range highlighted. */
export function OpeningHandChart({ report }: { report: DeckReport }) {
  const dist = report.openingHand.landsDist;
  const max = Math.max(0.01, ...dist.map((d) => d.probability));
  const h = 100;
  return (
    <figure>
      <div className="mb-3 flex items-baseline justify-between">
        <figcaption className="text-sm font-medium">Lands in opening 7</figcaption>
        <span className="text-xs text-muted">
          {Math.round(report.openingHand.keepable * 100)}% have 2–5 lands
        </span>
      </div>
      <div className="flex items-end gap-2 border-b border-grid" style={{ height: h + 18 }}>
        {dist.map((d) => {
          const keepable = d.lands >= 2 && d.lands <= 5;
          const pct = d.probability * 100;
          return (
            <div
              key={d.lands}
              tabIndex={0}
              role="img"
              aria-label={`${d.lands} land${d.lands === 1 ? "" : "s"}: ${pct.toFixed(1)}%${keepable ? ", keepable" : ""}`}
              className="group relative flex h-full flex-1 flex-col items-center justify-end"
            >
              <Tooltip>
                {d.lands} land{d.lands === 1 ? "" : "s"}: {pct.toFixed(1)}%
              </Tooltip>
              {pct >= 1 && <span className="mb-1 text-[11px] text-muted tabular-nums">{Math.round(pct)}%</span>}
              <div
                className={`w-full max-w-8 rounded-t group-hover:opacity-85 ${keepable ? "bg-series-1" : "bg-faint/50"}`}
                style={{ height: (d.probability / max) * h }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-2 text-xs text-muted">
        {dist.map((d) => (
          <span key={d.lands} className="flex-1 text-center tabular-nums">{d.lands}</span>
        ))}
      </div>
      <ChartData
        caption="Chance of each number of lands in the opening 7"
        columns={["Lands", "Chance", "Keepable"]}
        rows={dist.map((d) => [d.lands, `${(d.probability * 100).toFixed(1)}%`, d.lands >= 2 && d.lands <= 5 ? "Yes" : "No"])}
      />
    </figure>
  );
}
