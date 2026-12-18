"use client";

import { useState, useTransition } from "react";

import { deleteAllGoldfishGamesAction, deleteGoldfishGameAction } from "../actions";

type Game = { id: string; date: string; turns: number; mulligans: number; commanderTurn: number | null };

export function GameList({ deckId, games }: { deckId: string; games: Game[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const result = await fn();
      setError(result.ok ? null : (result.error ?? "Something went wrong."));
    });

  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-sm text-muted">Saved games ({games.length})</summary>
      <ul className="mt-2 divide-y divide-border text-sm">
        {games.map((g) => (
          <li key={g.id} className="flex items-center justify-between gap-2 py-1.5">
            <span>
              {g.date} <span className="text-muted">
                · {g.turns} turn{g.turns === 1 ? "" : "s"} · {g.mulligans} mulligan{g.mulligans === 1 ? "" : "s"}
                {g.commanderTurn !== null && ` · commander on turn ${g.commanderTurn}`}
              </span>
            </span>
            <button
              className="btn btn-sm"
              disabled={pending}
              aria-label={`Delete the game from ${g.date}`}
              onClick={() => run(() => deleteGoldfishGameAction({ deckId, gameId: g.id }))}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      <button
        className="btn btn-sm mt-2 text-danger"
        disabled={pending}
        onClick={() => {
          if (confirm("Delete all saved goldfish games for this deck? This can't be undone.")) {
            run(() => deleteAllGoldfishGamesAction({ deckId }));
          }
        }}
      >
        Delete all
      </button>
      {error && <p className="mt-2 text-xs text-danger" role="alert">{error}</p>}
    </details>
  );
}
