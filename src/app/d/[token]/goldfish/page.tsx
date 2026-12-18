import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { GoldfishSkeleton } from "@/components/skeletons";
import { getSharedDeck } from "@/lib/decks";

import { GoldfishTable } from "@/app/decks/[id]/goldfish/goldfish-table";

export const metadata: Metadata = { title: "Goldfish", robots: { index: false, follow: false } };

export default function SharedGoldfishPage({ params }: PageProps<"/d/[token]/goldfish">) {
  return (
    <Suspense fallback={<GoldfishSkeleton />}>
      <Table params={params} />
    </Suspense>
  );
}

async function Table({ params }: { params: PageProps<"/d/[token]/goldfish">["params"] }) {
  const { token } = await params;
  const deck = await getSharedDeck(token);
  if (!deck) notFound();
  return (
    <>
      <div className="px-4 pt-3 text-sm">
        <Link href={`/d/${token}`} className="text-muted hover:text-foreground">← {deck.name}</Link>
      </div>
      {/* No deck id: games can't be saved and the AI coach is off. */}
      <GoldfishTable deckId={null} deckName={deck.name} entries={deck.entries} />
    </>
  );
}
