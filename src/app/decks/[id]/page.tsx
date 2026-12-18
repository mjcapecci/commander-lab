import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";

import { DeckReport } from "@/components/deck-report";
import { ColorIdentity } from "@/components/mana";
import { DeckPageSkeleton } from "@/components/skeletons";
import { analyzeDeck } from "@/lib/analysis";
import { refreshDeckCards } from "@/lib/card-refresh";
import { getDeck } from "@/lib/decks";
import { requireUser } from "@/lib/session";

import { AiPanel } from "./ai-panel";
import { CardList } from "./card-list";
import { Chat } from "./chat-section";
import { DeckTitle, DeleteDeckButton } from "./deck-actions";
import { ExportButtons } from "./export-buttons";
import { GoldfishStats } from "./goldfish-stats";
import { ShareControls } from "./share-controls";
import { UpdateFromList } from "./update-from-list";

export const metadata: Metadata = { title: "Deck" };

export default function DeckPage({ params }: PageProps<"/decks/[id]">) {
  return (
    <Suspense fallback={<DeckPageSkeleton />}>
      <DeckView params={params} />
    </Suspense>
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

      <ShareControls deckId={deck.id} token={deck.shareToken} />

      <DeckReport report={report} entries={deck.entries} />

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

      <Suspense fallback={<div className="card h-32 animate-pulse p-5" aria-hidden />}>
        <Chat userId={user.id} deckId={deck.id} canChat={!!commander} />
      </Suspense>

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
