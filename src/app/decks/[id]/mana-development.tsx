import type { DeckEntry } from "@/lib/deck-types";
import { SIM_ASSUMPTIONS, simulateMana } from "@/lib/mana-sim";

const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Runs on the server (2,000 games is a few tens of milliseconds), so no client JavaScript or worker is needed. */
export function ManaDevelopment({ entries }: { entries: DeckEntry[] }) {
  const result = simulateMana(entries);
  const turns = result.sources[0]?.byTurn.map((t) => t.turn) ?? [];

  return (
    <section className="card p-5">
      <h2 className="title-section mb-1">Mana development</h2>
      <p className="mb-4 text-xs text-muted">{SIM_ASSUMPTIONS}</p>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="label mb-2">Chance of having at least N mana sources</h3>
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">Chance of having at least N mana sources, by turn</caption>
            <thead>
              <tr className="text-xs text-muted">
                <th scope="col" className="text-left font-normal">
                  <span className="sr-only">Mana sources</span>
                </th>
                {turns.map((t) => (
                  <th key={t} scope="col" className="text-right font-normal">
                    Turn {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.sources.map((row) => (
                <tr key={row.target}>
                  <th scope="row" className="text-left font-normal">{row.target} sources</th>
                  {row.byTurn.map((c) => (
                    <td key={c.turn} className="text-right">
                      {pct(c.p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h3 className="label mb-2">Chance of casting the commander by turn</h3>
          {result.commander ? (
            <div className="grid grid-cols-5 gap-2">
              {result.commander.map((c) => (
                <div key={c.turn} className="text-center text-sm">
                  <div className="text-xs text-muted">Turn {c.turn}</div>
                  <div className="font-semibold tabular-nums">{pct(c.p)}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">Set a commander to see this.</p>
          )}
        </div>
      </div>
    </section>
  );
}
