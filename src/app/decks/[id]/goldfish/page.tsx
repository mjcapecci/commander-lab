import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { GoldfishSkeleton } from "@/components/skeletons";
import { getDeck } from "@/lib/decks";
import { requireUser } from "@/lib/session";

import { GoldfishTable } from "./goldfish-table";

export const metadata: Metadata = { title: "Goldfish" };

export default function GoldfishPage({ params }: PageProps<"/decks/[id]/goldfish">) {
  return (
    <Suspense fallback={<GoldfishSkeleton />}>
      <Table params={params} />
    </Suspense>
  );
}

async function Table({ params }: { params: PageProps<"/decks/[id]/goldfish">["params"] }) {
  const { id } = await params;
  const user = await requireUser();
  const deck = await getDeck(user.id, id);
  if (!deck) notFound();
  return (
    <>
      <div className="px-4 pt-3 text-sm">
        <Link href={`/decks/${deck.id}`} className="text-muted hover:text-foreground">← {deck.name}</Link>
      </div>
      <GoldfishTable deckId={deck.id} deckName={deck.name} entries={deck.entries} />
    </>
  );
}
