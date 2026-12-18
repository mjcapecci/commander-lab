"use client";

import { useEffect, useState, useTransition } from "react";

import { addCardAction } from "../actions";

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;

export function AddCard({ deckId }: { deckId: string }) {
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const query = text.trim();
  const searchable = query.length >= MIN_CHARS && query.length <= 60;

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/cards/autocomplete?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        const json = (await res.json()) as { names?: string[]; error?: string };
        if (!res.ok) {
          setSuggestions([]);
          setError(json.error ?? "Search failed.");
        } else {
          setError(null);
          setSuggestions(json.names ?? []);
        }
      } catch {
        // Aborted by a newer keystroke, or the network failed; the next keystroke retries.
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchable]);

  const add = (name: string) =>
    start(async () => {
      setError(null);
      setNotice(null);
      const result = await addCardAction({ deckId, name });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(`Added ${result.data.name}.`);
      setText("");
      setSuggestions([]);
    });

  return (
    <div className="relative max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (query) add(query);
        }}
        className="flex gap-2"
      >
        <input
          className="input flex-1"
          value={text}
          maxLength={60}
          placeholder="Add card"
          aria-label="Add card"
          aria-invalid={!!error}
          aria-describedby={error ? "add-card-error" : undefined}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn" disabled={pending || !query}>
          {pending ? "Adding…" : "Add"}
        </button>
      </form>
      {searchable && suggestions.length > 0 && (
        <ul className="card absolute z-10 mt-1 max-h-64 w-full overflow-auto py-1 text-sm shadow-lg">
          {suggestions.map((name) => (
            <li key={name}>
              <button
                type="button"
                className="w-full px-3 py-1 text-left hover:bg-surface-2"
                disabled={pending}
                onClick={() => add(name)}
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p id="add-card-error" className="mt-2 text-sm text-danger" role="alert">{error}</p>}
      {notice && !error && <p className="mt-2 text-sm text-muted" role="status">{notice}</p>}
    </div>
  );
}
