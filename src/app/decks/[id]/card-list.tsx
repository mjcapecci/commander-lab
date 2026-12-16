"use client";

import { useOptimistic, useState, useTransition } from "react";

import { ManaCost } from "@/components/mana";
import { CARD_TYPES, cardRoles, primaryType, ROLE_LABELS } from "@/lib/analysis";
import type { DeckEntry } from "@/lib/deck-types";

import { setCommanderAction } from "../actions";

export function CardList({ deckId, entries }: { deckId: string; entries: DeckEntry[] }) {
  const [preview, setPreview] = useState<DeckEntry | null>(entries.find((e) => e.isCommander) ?? entries[0] ?? null);
  const [optimistic, setOptimistic] = useOptimistic(
    entries,
    (state, { oracleId, isCommander }: { oracleId: string; isCommander: boolean }) =>
      state.map((e) => (e.oracleId === oracleId ? { ...e, isCommander } : e)),
  );
  const [, startTransition] = useTransition();

  const toggle = (e: DeckEntry) =>
    startTransition(async () => {
      setOptimistic({ oracleId: e.oracleId, isCommander: !e.isCommander });
      await setCommanderAction(deckId, e.oracleId, !e.isCommander);
    });

  const commanders = optimistic.filter((e) => e.isCommander);
  const groups = CARD_TYPES.map((type) => ({
    type,
    cards: optimistic.filter((e) => !e.isCommander && primaryType(e) === type),
  })).filter((g) => g.cards.length);

  const Row = ({ e }: { e: DeckEntry }) => {
    const canLead = /\bLegendary\b/.test(e.typeLine) && /\b(Creature|Planeswalker)\b/.test(e.typeLine);
    const roles = cardRoles(e);
    return (
      <li
        className="group flex items-center gap-2 rounded px-1.5 py-0.5 text-sm hover:bg-surface-2"
        onMouseEnter={() => setPreview(e)}
      >
        <span className="w-5 text-right text-xs text-faint tabular-nums">{e.quantity}</span>
        <span className="min-w-0 flex-1 truncate" title={roles.map((r) => ROLE_LABELS[r]).join(", ")}>
          {e.name}
        </span>
        {(canLead || e.isCommander) && (
          <button
            className={`text-xs ${e.isCommander ? "text-accent" : "hidden text-faint group-hover:inline"} hover:underline`}
            onClick={() => toggle(e)}
          >
            {e.isCommander ? "Unset commander" : "Make commander"}
          </button>
        )}
        <ManaCost cost={e.manaCost} />
      </li>
    );
  };

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_250px]">
      <div className="columns-1 gap-6 sm:columns-2 xl:columns-3">
        {commanders.length > 0 && (
          <section className="mb-4 break-inside-avoid">
            <h3 className="label">Commander</h3>
            <ul>{commanders.map((e) => <Row key={e.oracleId} e={e} />)}</ul>
          </section>
        )}
        {groups.map((g) => (
          <section key={g.type} className="mb-4 break-inside-avoid">
            <h3 className="label">
              {g.type === "Sorcery" ? "Sorceries" : `${g.type}s`} ({g.cards.reduce((s, e) => s + e.quantity, 0)})
            </h3>
            <ul>{g.cards.map((e) => <Row key={e.oracleId} e={e} />)}</ul>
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
