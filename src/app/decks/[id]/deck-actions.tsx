"use client";

import { useState, useTransition } from "react";

import { deleteDeckAction, renameDeckAction } from "../actions";

export function DeckTitle({ deckId, name }: { deckId: string; name: string }) {
  const [editing, setEditing] = useState(false);
  const [, start] = useTransition();
  if (!editing) {
    return (
      <h1 className="title-page group flex items-center gap-2">
        {name}
        <button className="text-xs font-normal text-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 hover:text-foreground" onClick={() => setEditing(true)}>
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
      <input name="name" defaultValue={name} autoFocus className="input text-2xl font-semibold" onBlur={(e) => e.currentTarget.form?.requestSubmit()} />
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
