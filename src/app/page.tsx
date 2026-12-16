import Link from "next/link";

const FEATURES = [
  {
    title: "Import anything",
    body: "Paste a list from Moxfield, Archidekt, MTGO or your notes, or upload a screenshot or photo and let AI read it.",
  },
  {
    title: "Understand your deck",
    body: "Mana curve, color requirements vs. sources, ramp/draw/removal counts, legality checks, and opening-hand odds.",
  },
  {
    title: "Goldfish to learn it",
    body: "Shuffle up, mulligan, and play out turns on a solo table. Ask the AI coach what the best line is.",
  },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-20">
      <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
        Learn to pilot your Commander decks.
      </h1>
      <p className="mt-4 max-w-xl text-lg text-muted">
        Import a decklist in seconds, see what it&apos;s really doing, and practice it solo before game night.
      </p>
      <div className="mt-8 flex gap-3">
        <Link href="/decks/new" className="btn btn-primary px-5 py-2.5 text-base">
          Import a deck
        </Link>
        <Link href="/decks" className="btn px-5 py-2.5 text-base">
          My decks
        </Link>
      </div>
      <div className="mt-16 grid gap-4 sm:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="card p-5">
            <h2 className="font-medium">{f.title}</h2>
            <p className="mt-2 text-sm text-muted">{f.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
