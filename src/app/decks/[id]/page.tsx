import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";

import { ColorBalanceChart, ManaCurveChart, OpeningHandChart } from "@/components/charts";
import { ColorIdentity } from "@/components/mana";
import { DeckPageSkeleton } from "@/components/skeletons";
import { analyzeDeck, LAND_TARGET, ROLE_LABELS, ROLE_TARGETS } from "@/lib/analysis";
import { refreshDeckCards } from "@/lib/card-refresh";
import { getDeck } from "@/lib/decks";
import { requireUser } from "@/lib/session";

import { AiPanel } from "./ai-panel";
import { CardList } from "./card-list";
import { DeckTitle, DeleteDeckButton } from "./deck-actions";
import { ExportButtons } from "./export-buttons";
import { GoldfishStats } from "./goldfish-stats";
import { ManaDevelopment } from "./mana-development";
import { UpdateFromList } from "./update-from-list";

export const metadata: Metadata = { title: "Deck" };

export default function DeckPage({ params }: PageProps<"/decks/[id]">) {
  return (
    <Suspense fallback={<DeckPageSkeleton />}>
      <DeckView params={params} />
    </Suspense>
  );
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="card p-4">
      <div className="caption">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-faint">{hint}</div>}
    </div>
  );
}

async function DeckView({ params }: { params: PageProps<"/decks/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser();
  const deck = await getDeck(user.id, id);
  if (!deck) notFound();
  const report = analyzeDeck(deck.entries);
  // Refresh cards cached before the Game Changer flag existed, after the response is sent.
  after(() => refreshDeckCards(deck.id, deck.entries));
  const commander = deck.entries.find((e) => e.isCommander);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <DeckTitle deckId={deck.id} name={deck.name} />
          <p className="mt-1 flex items-center gap-2 text-muted">
            <ColorIdentity colors={report.colorIdentity} />
            {report.commanders.join(" & ") || "No commander set"}
            {report.totalPriceUsd > 0 && <span className="text-faint">· ~${Math.round(report.totalPriceUsd)}</span>}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/decks/${deck.id}/goldfish`} className="btn btn-primary">
            Goldfish this deck
          </Link>
          <DeleteDeckButton deckId={deck.id} />
        </div>
      </div>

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
        <p className="mb-4 text-xs text-muted">Detected from card text, plus any roles you set in the card list. Use it as a checklist rather than gospel.</p>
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

      <ManaDevelopment entries={deck.entries} />

      <Suspense fallback={<div className="card h-32 animate-pulse p-5" aria-hidden />}>
        <GoldfishStats userId={user.id} deckId={deck.id} />
      </Suspense>

      <AiPanel
        deckId={deck.id}
        analysis={deck.aiAnalysis ?? null}
        analyzedAt={deck.aiAnalyzedAt?.toISOString() ?? null}
        stale={deck.aiStale}
        canAnalyze={!!commander}
      />

      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="title-section">Decklist</h2>
          <ExportButtons
            deckName={deck.name}
            cards={deck.entries.map((e) => ({ name: e.name, quantity: e.quantity, isCommander: e.isCommander }))}
          />
        </div>
        <div className="mb-4">
          <UpdateFromList deckId={deck.id} />
        </div>
        <CardList deckId={deck.id} entries={deck.entries} />
      </section>
    </div>
  );
}
