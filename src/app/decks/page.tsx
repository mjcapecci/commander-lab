import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ColorIdentity } from "@/components/mana";
import { listDecks } from "@/lib/decks";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "My decks" };

export default function DecksPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">My decks</h1>
        <Link href="/decks/new" className="btn btn-primary">
          Import deck
        </Link>
      </div>
      <Suspense fallback={<div className="text-muted">Loading decks…</div>}>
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
        <Link key={d.id} href={`/decks/${d.id}`} className="card group overflow-hidden transition-colors hover:border-accent">
          <div className="h-28 bg-surface-2">
            {d.art && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.art} alt="" className="h-full w-full object-cover object-[50%_30%]" />
            )}
          </div>
          <div className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="truncate font-medium group-hover:text-accent">{d.name}</h2>
              <ColorIdentity colors={d.colorIdentity} />
            </div>
            <p className="mt-1 truncate text-sm text-muted">
              {d.commanders.length ? d.commanders.join(" & ") : "No commander set"} · {d.cardCount} cards
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}
