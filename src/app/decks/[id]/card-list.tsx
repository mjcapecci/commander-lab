"use client";

import { useOptimistic, useState, useTransition } from "react";

import { ManaCost } from "@/components/mana";
import { Modal } from "@/components/modal";
import { allowsMultiple, CARD_TYPES, effectiveRoles, primaryType, ROLE_LABELS, ROLES, type Role } from "@/lib/analysis";
import type { DeckEntry } from "@/lib/deck-types";

import { removeCardAction, setCardQuantityAction, setCardRolesAction, setCommanderAction } from "../actions";
import { AddCard } from "./add-card";

export function CardList({ deckId, entries }: { deckId: string; entries: DeckEntry[] }) {
  const [preview, setPreview] = useState<DeckEntry | null>(entries.find((e) => e.isCommander) ?? entries[0] ?? null);
  const [optimistic, setOptimistic] = useOptimistic(
    entries,
    (state, { oracleId, isCommander }: { oracleId: string; isCommander: boolean }) =>
      state.map((e) => (e.oracleId === oracleId ? { ...e, isCommander } : e)),
  );
  const [, startTransition] = useTransition();
  const [sheet, setSheet] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editPending, startEdit] = useTransition();

  const runEdit = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    startEdit(async () => {
      setEditError(null);
      const result = await fn();
      if (!result.ok) setEditError(result.error ?? "That change failed.");
    });
  const changeQuantity = (e: DeckEntry, quantity: number) =>
    runEdit(() => setCardQuantityAction({ deckId, oracleId: e.oracleId, quantity }));
  const remove = (e: DeckEntry) => runEdit(() => removeCardAction({ deckId, oracleId: e.oracleId }));

  const [rolesOpen, setRolesOpen] = useState<string | null>(null);
  const setRoles = (e: DeckEntry, roles: Role[] | null) =>
    runEdit(() => setCardRolesAction({ deckId, oracleId: e.oracleId, roles }));
  const toggleRole = (e: DeckEntry, role: Role) => {
    const current = effectiveRoles(e);
    setRoles(e, current.includes(role) ? current.filter((r) => r !== role) : [...current, role]);
  };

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
    const roles = effectiveRoles(e);
    const overridden = !!e.roleOverride;
    const open = rolesOpen === e.oracleId;
    return (
      <li className="rounded px-1.5 py-0.5 text-sm hover:bg-surface-2" onMouseEnter={() => setPreview(e)}>
      <div className="group flex items-center gap-2">
        {editing ? (
          <span className="flex items-center gap-1">
            <button
              className="btn btn-sm"
              aria-label={`Decrease ${e.name}`}
              disabled={editPending || e.quantity <= 1}
              onClick={() => changeQuantity(e, e.quantity - 1)}
            >
              −
            </button>
            <span className="w-6 text-center text-xs tabular-nums">{e.quantity}</span>
            <button
              className="btn btn-sm"
              aria-label={`Increase ${e.name}`}
              disabled={editPending || e.quantity >= 99}
              onClick={() => changeQuantity(e, e.quantity + 1)}
            >
              +
            </button>
          </span>
        ) : (
          <span className="w-5 text-right text-xs text-faint tabular-nums">{e.quantity}</span>
        )}
        <button
          className="min-w-0 flex-1 truncate text-left"
          title={roles.map((r) => ROLE_LABELS[r]).join(", ")}
          onClick={() => {
            setPreview(e);
            setSheet(true);
          }}
        >
          {e.name}
        </button>
        {overridden && (
          <span className="text-xs text-accent" title="Roles set by you">
            Custom roles
          </span>
        )}
        <button
          className={`text-xs hover:underline ${open || overridden ? "text-accent" : "text-muted md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 pointer-coarse:opacity-100"}`}
          id={`roles-button-${e.oracleId}`}
          aria-expanded={open}
          onClick={() => setRolesOpen(open ? null : e.oracleId)}
        >
          Roles
        </button>
        {editing && e.quantity > 1 && !allowsMultiple(e) && (
          <span className="text-xs text-warning" title="Commander decks are singleton">
            Singleton
          </span>
        )}
        {editing && (
          <button
            className="text-xs text-danger hover:underline"
            aria-label={`Remove ${e.name}`}
            disabled={editPending}
            onClick={() => remove(e)}
          >
            Remove
          </button>
        )}
        {(canLead || e.isCommander) && (
          <button
            className={`text-xs ${e.isCommander ? "text-accent" : "text-muted md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 pointer-coarse:opacity-100"} hover:underline`}
            onClick={() => toggle(e)}
          >
            {e.isCommander ? "Unset commander" : "Make commander"}
          </button>
        )}
        <ManaCost cost={e.manaCost} />
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-1.5 py-1 pl-7" role="group"
          aria-label={`Roles for ${e.name}`}
          onKeyDown={(ev) => {
            if (ev.key !== "Escape") return;
            setRolesOpen(null);
            document.getElementById(`roles-button-${e.oracleId}`)?.focus();
          }}
        >
          {ROLES.map((r) => (
            <button
              key={r}
              className={`btn btn-sm ${roles.includes(r) ? "text-accent" : "text-muted"}`}
              aria-pressed={roles.includes(r)}
              disabled={editPending}
              onClick={() => toggleRole(e, r)}
            >
              {ROLE_LABELS[r]}
            </button>
          ))}
          {overridden && (
            <button className="text-xs hover:underline" disabled={editPending} onClick={() => setRoles(e, null)}>
              Reset to detected
            </button>
          )}
        </div>
      )}
      </li>
    );
  };

  return (
    <>
    <div className="mb-4 space-y-2">
      <div className="flex items-center gap-3">
        <button className="btn btn-sm" onClick={() => setEditing((v) => !v)}>
          {editing ? "Done" : "Edit"}
        </button>
        {editing && <span className="text-xs text-muted">{optimistic.length} of 250 different cards</span>}
      </div>
      {editing && <AddCard deckId={deckId} />}
      {editError && <p className="text-sm text-danger" role="alert">{editError}</p>}
    </div>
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
    {sheet && preview && (
      <Modal
        onClose={() => setSheet(false)}
        label={preview.name}
        overlayClassName="md:hidden"
        className="max-h-full w-full max-w-[300px] space-y-2 overflow-auto"
      >
        <>
          {preview.imageNormal ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview.imageNormal} alt={preview.name} className="w-full rounded-[4.75%] shadow-lg" />
          ) : (
            <div className="card p-4 text-center text-sm">
              <p className="font-semibold">{preview.name}</p>
              <p className="text-muted">{preview.typeLine}</p>
            </div>
          )}
          {preview.backImageNormal && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview.backImageNormal} alt={`${preview.name} (back)`} className="w-full rounded-[4.75%] shadow-lg" />
          )}
          <button className="btn btn-sm w-full" onClick={() => setSheet(false)}>Close</button>
        </>
      </Modal>
    )}
    </>
  );
}
