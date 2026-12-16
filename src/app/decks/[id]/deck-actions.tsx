"use client";

import { useState, useTransition } from "react";

import { deleteDeckAction, renameDeckAction } from "../actions";

export function DeckTitle({ deckId, name }: { deckId: string; name: string }) {
  const [editing, setEditing] = useState(false);
  const [, start] = useTransition();
  if (!editing) {
    return (
      <h1 className="group flex items-center gap-2 text-2xl font-semibold">
        {name}
        <button className="text-xs font-normal text-faint opacity-0 group-hover:opacity-100 hover:text-foreground" onClick={() => setEditing(true)}>
          Rename
        </button>
      </h1>
    );
  }
  return (
    <form
      action={(form) => {
        setEditing(false);
        start(() => renameDeckAction(deckId, String(form.get("name"))));
      }}
    >
      <input name="name" defaultValue={name} autoFocus className="input text-xl font-semibold" onBlur={(e) => e.currentTarget.form?.requestSubmit()} />
    </form>
  );
}

export function DeleteDeckButton({ deckId }: { deckId: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      className="btn text-danger"
      disabled={pending}
      onClick={() => {
        if (confirm("Delete this deck? This can't be undone.")) start(() => deleteDeckAction(deckId));
      }}
    >
      Delete
    </button>
  );
}
