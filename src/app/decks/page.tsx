import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ColorIdentity } from "@/components/mana";
import { DeckGridSkeleton } from "@/components/skeletons";
import { listDecks } from "@/lib/decks";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "My decks" };

export default function DecksPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="title-page">My decks</h1>
        <Link href="/decks/new" className="btn btn-primary">
          Import deck
        </Link>
      </div>
      <Suspense fallback={<DeckGridSkeleton />}>
        <DeckGrid />
      </Suspense>
    </div>
  );
}

async function DeckGrid() {
  const user = await requireUser();
  const decks = await listDecks(user.id);
  if (!decks.length) {
    return (
      <div className="card p-10 text-center">
        <p className="text-muted">No decks yet.</p>
        <Link href="/decks/new" className="btn btn-primary mt-4">
          Import your first deck
        </Link>
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {decks.map((d) => (
        <Link key={d.id} href={`/decks/${d.id}`} className="card group flex flex-col overflow-hidden transition-colors hover:border-accent">
          <div className="aspect-[2/1] bg-surface-2">
            {d.art && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.art} alt="" className="h-full w-full object-cover object-[50%_25%]" />
            )}
          </div>
          <div className="flex-1 p-4">
            <h2 className="title-section truncate group-hover:text-accent">{d.name}</h2>
            <p className="mt-1 truncate text-muted">{d.commanders.length ? d.commanders.join(" & ") : "No commander set"}</p>
          </div>
          <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
            <ColorIdentity colors={d.colorIdentity} />
            <span className="caption tabular-nums">{d.cardCount} cards</span>
          </div>
        </Link>
      ))}
    </div>
  );
}
