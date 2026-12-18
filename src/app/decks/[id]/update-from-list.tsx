"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import type { DeckDiff } from "@/lib/deck-diff";

import { applyDeckUpdateAction, importFromLinkAction, previewDeckUpdateAction } from "../actions";

type Preview = {
  diff: DeckDiff;
  notFound: string[];
  corrected: { input: string; matched: string }[];
};

function Section({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h4 className="caption">
        {title} ({items.length})
      </h4>
      <p className="mt-0.5 text-sm">{items.join(", ")}</p>
    </div>
  );
}

export function UpdateFromList({ deckId }: { deckId: string }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [dropped, setDropped] = useState<string[]>([]);
  const [loadingLink, startLink] = useTransition();
  const [comparing, startCompare] = useTransition();
  const [applying, startApply] = useTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);

  // Move focus into the panel when it opens, and back to the button when it closes.
  useEffect(() => {
    if (open) panel.current?.focus();
    else if (wasOpen.current) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);

  function edit(next: string) {
    setText(next);
    setPreview(null);
    setDone(false);
  }

  function loadLink() {
    setError(null);
    startLink(async () => {
      const result = await importFromLinkAction({ url: link });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      edit(result.data.text);
    });
  }

  function compare() {
    setError(null);
    setDone(false);
    startCompare(async () => {
      const result = await previewDeckUpdateAction({ deckId, text });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPreview({
        diff: result.data.diff,
        notFound: result.data.resolution.notFound,
        corrected: result.data.resolution.corrected,
      });
    });
  }

  function apply() {
    setError(null);
    startApply(async () => {
      const result = await applyDeckUpdateAction({ deckId, text, allowMissing: true });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const listed = new Set(preview?.notFound ?? []);
      setDropped(result.data.resolution.notFound.filter((n) => !listed.has(n)));
      setPreview(null);
      setText("");
      setLink("");
      setDone(true);
    });
  }

  if (!open) {
    return (
      <button ref={trigger} className="btn" aria-expanded="false" onClick={() => setOpen(true)}>
        Update from list
      </button>
    );
  }

  const diff = preview?.diff;
  const busy = loadingLink || comparing || applying;

  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="card mb-4 w-full space-y-3 p-4"
      aria-labelledby="update-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <div className="flex items-center justify-between">
        <h3 id="update-title" className="title-section">Update from list</h3>
        <button className="btn btn-sm" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      <p className="text-xs text-muted">
        Paste the new list or load it from Archidekt. You&apos;ll see what changes before anything is applied. The deck
        keeps its name and saved goldfish games.
      </p>
      <p className="text-xs text-muted">If the list doesn&apos;t mark a commander, the current commanders stay.</p>
      <div className="flex gap-2">
        <input
          aria-label="Archidekt link"
          className="input"
          placeholder="archidekt.com/decks/123456/my-deck"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <button className="btn" disabled={!link.trim() || busy} onClick={loadLink}>
          {loadingLink ? "Loading…" : "Load"}
        </button>
      </div>
      <textarea
        aria-label="New decklist"
        className="input h-48 font-mono text-xs leading-5"
        placeholder={"Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring\n…"}
        value={text}
        onChange={(e) => edit(e.target.value)}
      />
      <button className="btn btn-primary" disabled={!text.trim() || busy} onClick={compare}>
        {comparing ? "Comparing…" : "Show changes"}
      </button>

      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {done && <p className="text-sm text-success" role="status">Deck updated. The AI analysis is now out of date.</p>}

      {done && dropped.length > 0 && (
        <p className="text-sm text-warning" role="status">Couldn&apos;t find these, so they were left out: {dropped.join(", ")}</p>
      )}

      {diff && (
        <div className="space-y-3 rounded-md border border-border p-3">
          {diff.hasChanges ? (
            <>
              <Section title="Added" items={diff.added.map((r) => `${r.quantity} ${r.name}`)} />
              <Section title="Removed" items={diff.removed.map((r) => `${r.quantity} ${r.name}`)} />
              <Section
                title="Quantity changes"
                items={diff.quantityChanged.map((q) => `${q.name} (${q.from} → ${q.to})`)}
              />
              <Section title="New commanders" items={diff.commanderAdded.map((r) => r.name)} />
              <Section title="No longer commanders" items={diff.commanderRemoved.map((r) => r.name)} />
              <p className="text-xs text-faint">{diff.unchanged} cards unchanged.</p>
            </>
          ) : (
            <p className="text-sm">This list matches the deck. Nothing to change.</p>
          )}
          {preview.corrected.length > 0 && (
            <p className="text-xs text-muted">
              Auto-corrected: {preview.corrected.map((c) => `${c.input} → ${c.matched}`).join("; ")}
            </p>
          )}
          {preview.notFound.length > 0 && (
            <div className="rounded-md border border-warning/50 p-3 text-sm">
              <p className="font-medium text-warning">
                Couldn&apos;t find {preview.notFound.length} card{preview.notFound.length === 1 ? "" : "s"}:
              </p>
              <p className="mt-1 text-muted">{preview.notFound.join(", ")}</p>
              <p className="mt-2">Fix the names above and compare again, or apply without them.</p>
            </div>
          )}
          {diff.hasChanges && (
            <button className="btn btn-primary" disabled={busy} onClick={apply}>
              {applying ? "Applying…" : preview.notFound.length ? "Apply without missing cards" : "Apply changes"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
