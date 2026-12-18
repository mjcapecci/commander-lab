"use client";

import { useState, useSyncExternalStore, useTransition } from "react";

import { shareDeckAction, stopSharingAction } from "../actions";

const subscribeNever = () => () => {};

export function ShareControls({ deckId, token }: { deckId: string; token: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const origin = useSyncExternalStore(subscribeNever, () => window.location.origin, () => "");
  const url = token ? `${origin}/d/${token}` : "";

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const result = await fn();
      if (!result.ok) setError(result.error ?? "That didn't work.");
    });

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="card flex flex-wrap items-center gap-3 p-4 text-sm">
      {token ? (
        <>
          <span className="text-muted">Anyone with this link can view this deck:</span>
          <input readOnly aria-label="Share link" className="input min-w-0 flex-1" value={url} onFocus={(e) => e.currentTarget.select()} />
          <button className="btn" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
          <span className="sr-only" role="status">{copied ? "Link copied" : ""}</span>
          <button className="btn text-danger" disabled={pending} onClick={() => run(() => stopSharingAction({ deckId }))}>
            Stop sharing
          </button>
        </>
      ) : (
        <>
          <span className="text-muted">Show this deck to a friend with a read-only link.</span>
          <button className="btn" disabled={pending} onClick={() => run(() => shareDeckAction({ deckId }))}>
            Share
          </button>
        </>
      )}
      {error && <p className="w-full text-danger" role="alert">{error}</p>}
    </section>
  );
}
