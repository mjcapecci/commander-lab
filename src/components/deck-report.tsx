import { ManaDevelopment } from "@/app/decks/[id]/mana-development";
import { ColorBalanceChart, ManaCurveChart, OpeningHandChart } from "@/components/charts";
import { LAND_TARGET, ROLE_LABELS, ROLE_TARGETS, type DeckReport as Report } from "@/lib/analysis";
import type { DeckEntry } from "@/lib/deck-types";

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="card p-4">
      <div className="caption">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-faint">{hint}</div>}
    </div>
  );
}

/**
 * The read-only analysis of a deck: issues, stats, bracket, charts, roles and mana
 * development. Shared by the owner page and the public share page, so it must
 * never contain a control that changes anything.
 */
export function DeckReport({ report, entries }: { report: Report; entries: DeckEntry[] }) {
  return (
    <>
      {report.issues.length > 0 && (
        <ul className="card divide-y divide-border text-sm">
          {report.issues.map((issue, i) => (
            <li key={i} className="flex gap-2 px-4 py-2">
              <span
                className={`font-semibold ${issue.severity === "error" ? "text-danger" : issue.severity === "warning" ? "text-warning" : "text-muted"}`}
              >
                {issue.severity === "error" ? "✕ Error" : issue.severity === "warning" ? "! Warning" : "ⓘ Note"}
              </span>
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Cards" value={report.totalCards} hint="Commander decks have 100" />
        <Stat
          label="Lands"
          value={report.landCount}
          hint={`Typical ${LAND_TARGET[0]}–${LAND_TARGET[1]}${report.mdfcLandCount ? ` · +${report.mdfcLandCount} MDFC` : ""}`}
        />
        <Stat label="Avg. mana value" value={report.averageCmc.toFixed(2)} hint="Nonland cards" />
        <Stat
          label="Keepable openers"
          value={`${Math.round(report.openingHand.keepable * 100)}%`}
          hint={`${Math.round(report.openingHand.rampInOpener * 100)}% include ramp`}
        />
      </div>

      <section className="card p-5">
        <h2 className="title-section mb-1">Estimated bracket</h2>
        <p className="text-2xl font-semibold tabular-nums">
          Bracket {report.bracket.bracket} <span className="text-base font-normal text-muted">{report.bracket.name}</span>
        </p>
        <ul className="mt-2 list-disc pl-5 text-sm">
          {report.bracket.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        {report.bracket.unknownCount > 0 && (
          <p className="mt-2 text-sm text-warning">
            This estimate may be incomplete: {report.bracket.unknownCount} cards still need a data refresh, so the
            bracket is a minimum. They refresh in the background; reload in a minute.
          </p>
        )}
        <p className="mt-3 text-xs text-muted">
          This is an estimate from card data only. It can&apos;t detect two-card combos, and the choice between brackets
          1 and 2 (or 4 and 5) depends on how you play. Decide with your table.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5"><ManaCurveChart curve={report.curve} /></div>
        <div className="card p-5"><ColorBalanceChart report={report} /></div>
        <div className="card p-5"><OpeningHandChart report={report} /></div>
      </div>

      <section className="card p-5">
        <h2 className="title-section mb-1">Deck roles</h2>
        <p className="mb-4 text-xs text-muted">Detected from card text, plus any roles set in the card list. Use it as a checklist rather than gospel.</p>
        <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          {report.roles.map((r) => {
            const target = ROLE_TARGETS[r.role];
            const low = target && r.count < target[0];
            return (
              <details key={r.role} className="group">
                <summary className="flex cursor-pointer list-none items-baseline justify-between text-sm">
                  <span>{ROLE_LABELS[r.role]}</span>
                  <span className="tabular-nums">
                    <span className={low ? "text-warning" : ""}>{r.count}</span>
                    {target && <span className="text-xs text-faint"> / {target[0]}–{target[1]}</span>}
                  </span>
                </summary>
                <p className="mt-1 text-xs text-muted">{r.cards.join(", ") || "None detected"}</p>
              </details>
            );
          })}
        </div>
      </section>

      <ManaDevelopment entries={entries} />
    </>
  );
}
