"use client";

import { useState } from "react";

import { ManaCost } from "@/components/mana";
import { CARD_TYPES, effectiveRoles, primaryType, ROLE_LABELS } from "@/lib/analysis";
import type { DeckEntry } from "@/lib/deck-types";

/** Read-only card list for the public share page: no server actions are imported here. */
export function SharedCardList({ entries }: { entries: DeckEntry[] }) {
  const [preview, setPreview] = useState<DeckEntry | null>(entries.find((e) => e.isCommander) ?? entries[0] ?? null);

  const commanders = entries.filter((e) => e.isCommander);
  const groups = CARD_TYPES.map((type) => ({
    type,
    cards: entries.filter((e) => !e.isCommander && primaryType(e) === type),
  })).filter((g) => g.cards.length);

  const row = (e: DeckEntry) => (
    <li
      key={e.oracleId}
      className="flex items-center gap-2 rounded px-1.5 py-0.5 text-sm hover:bg-surface-2"
      onMouseEnter={() => setPreview(e)}
    >
      <span className="w-5 text-right text-xs text-faint tabular-nums">{e.quantity}</span>
      <span className="min-w-0 flex-1 truncate" title={effectiveRoles(e).map((r) => ROLE_LABELS[r]).join(", ")}>
        {e.name}
      </span>
      <ManaCost cost={e.manaCost} />
    </li>
  );

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_250px]">
      <div className="columns-1 gap-6 sm:columns-2 xl:columns-3">
        {commanders.length > 0 && (
          <section className="mb-4 break-inside-avoid">
            <h3 className="label">Commander</h3>
            <ul>{commanders.map(row)}</ul>
          </section>
        )}
        {groups.map((g) => (
          <section key={g.type} className="mb-4 break-inside-avoid">
            <h3 className="label">
              {g.type === "Sorcery" ? "Sorceries" : `${g.type}s`} ({g.cards.reduce((s, e) => s + e.quantity, 0)})
            </h3>
            <ul>{g.cards.map(row)}</ul>
          </section>
        ))}
      </div>
      <div className="hidden md:block">
        <div className="sticky top-4">
          {preview?.imageNormal && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview.imageNormal} alt={preview.name} className="w-full rounded-[4.75%] shadow-lg" />
          )}
          {preview?.backImageNormal && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview.backImageNormal} alt={`${preview.name} (back)`} className="mt-2 w-full rounded-[4.75%] shadow-lg" />
          )}
        </div>
      </div>
    </div>
  );
}
