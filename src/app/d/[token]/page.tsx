import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DeckReport } from "@/components/deck-report";
import { ColorIdentity } from "@/components/mana";
import { DeckPageSkeleton } from "@/components/skeletons";
import { analyzeDeck } from "@/lib/analysis";
import { getSharedDeck } from "@/lib/decks";

import { ExportButtons } from "@/app/decks/[id]/export-buttons";

import { SharedCardList } from "./shared-card-list";

// Nothing is cached: the page renders per request, so revoking a link takes effect at once.
export const metadata: Metadata = { title: "Shared deck", robots: { index: false, follow: false } };

export default function SharedDeckPage({ params }: PageProps<"/d/[token]">) {
  return (
    <Suspense fallback={<DeckPageSkeleton />}>
      <SharedDeckView params={params} />
    </Suspense>
  );
}

async function SharedDeckView({ params }: { params: PageProps<"/d/[token]">["params"] }) {
  const { token } = await params;
  const deck = await getSharedDeck(token);
  if (!deck) notFound();
  // Unlike the owner page, this does not refresh the shared card cache; viewers can't trigger writes.
  const report = analyzeDeck(deck.entries);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="title-page">{deck.name}</h1>
          <p className="mt-1 flex items-center gap-2 text-muted">
            <ColorIdentity colors={report.colorIdentity} />
            {report.commanders.join(" & ") || "No commander set"}
            {report.totalPriceUsd > 0 && <span className="text-faint">· ~${Math.round(report.totalPriceUsd)}</span>}
          </p>
          <p className="mt-1 text-xs text-faint">A read-only view shared with you.</p>
        </div>
        <Link href={`/d/${token}/goldfish`} className="btn btn-primary">
          Goldfish this deck
        </Link>
      </div>

      <DeckReport report={report} entries={deck.entries} />

      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="title-section">Decklist</h2>
          <ExportButtons
            deckName={deck.name}
            cards={deck.entries.map((e) => ({ name: e.name, quantity: e.quantity, isCommander: e.isCommander }))}
          />
        </div>
        <SharedCardList entries={deck.entries} />
      </section>

      <p className="text-sm text-muted">
        <Link href="/sign-in" className="link">Sign in</Link> to import your own decks and use the AI features.
      </p>
    </div>
  );
}
