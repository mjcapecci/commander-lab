"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { DeckAnalysisAI } from "@/db/schema";

import { AiUsageNote, refreshAiUsage } from "@/components/ai-usage-note";

import { parseAnalysisEvent } from "@/lib/analysis-stream";

/** An error whose message came from our own API and is safe to show. */
class ApiError extends Error {}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h4 className="label">{title}</h4>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {items.map((i) => <li key={i}>{i}</li>)}
      </ul>
    </div>
  );
}

export function AiPanel({
  deckId,
  analysis,
  analyzedAt,
  stale,
  canAnalyze,
}: {
  deckId: string;
  analysis: DeckAnalysisAI | null;
  analyzedAt: string | null;
  stale: boolean;
  canAnalyze: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Sections received so far in the current run; replaces the saved analysis on screen until it ends.
  const [partial, setPartial] = useState<Partial<DeckAnalysisAI> | null>(null);

  const run = async () => {
    setPending(true);
    setError(null);
    setPartial(null);
    const outcome: { failure: string | null; finished: boolean } = { failure: null, finished: false };
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deckId }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        throw new ApiError(typeof data?.error === "string" ? data.error : "Something went wrong.");
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      const handle = (raw: string) => {
        const event = parseAnalysisEvent(raw);
        if (event?.type === "section") setPartial((p) => ({ ...p, [event.key]: event.value }));
        else if (event?.type === "done") {
          outcome.finished = true;
          setPartial(event.analysis);
        } else if (event?.type === "error") {
          outcome.finished = true;
          outcome.failure = event.message;
        }
      };
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        lines.filter(Boolean).forEach(handle);
      }
      if (buffer.trim()) handle(buffer);
    } catch (err) {
      outcome.failure = err instanceof ApiError ? err.message : "Couldn't reach the server. Try again.";
    }
    if (!outcome.failure && !outcome.finished) outcome.failure = "The analysis didn't finish. Try again.";
    if (outcome.failure) {
      setError(outcome.failure);
      setPartial(null); // keep the previous analysis on screen
    } else {
      router.refresh();
    }
    refreshAiUsage();
    setPending(false);
  };

  const shown: Partial<DeckAnalysisAI> | null = partial ?? analysis;
  const dimmed = pending && !partial;

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="title-section">AI deck coach</h2>
          <p className="text-xs text-muted">
            {analysis && analyzedAt
              ? `Analyzed ${new Date(analyzedAt).toLocaleDateString()}`
              : "Gameplan, mulligan guide, key cards and suggested swaps."}
          </p>
        </div>
        <button className="btn btn-primary" disabled={pending || !canAnalyze} onClick={run}>
          {pending ? "Analyzing…" : analysis ? "Re-analyze" : "Analyze deck"}
        </button>
      </div>
      <AiUsageNote className="mt-2 text-xs text-muted" />
      {stale && analysis && (
        <p className="mt-3 text-sm text-warning">Deck changed since analysis. Re-analyze to refresh it.</p>
      )}
      {!canAnalyze && <p className="mt-3 text-sm text-muted">Mark your commander first so the analysis knows what the deck is built around.</p>}
      {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
      {/* Sections are announced as they arrive; aria-busy holds the announcement until each one is complete. */}
      <div aria-live="polite" aria-busy={pending}>
      {shown && (
        <div className={`mt-5 space-y-5 ${dimmed ? "opacity-50" : ""}`}>
          {(shown.archetype || shown.gameplan) && (
            <div>
              {shown.archetype && (
                <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium">{shown.archetype}</span>
              )}
              {shown.gameplan && <p className="mt-3 text-sm leading-6">{shown.gameplan}</p>}
            </div>
          )}
          <div className="grid gap-5 md:grid-cols-3">
            <List title="Win conditions" items={shown.winConditions ?? []} />
            <List title="Strengths" items={shown.strengths ?? []} />
            <List title="Weaknesses" items={shown.weaknesses ?? []} />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {shown.mulliganGuide && (
              <div>
                <h4 className="label">Mulligan guide</h4>
                <p className="text-sm leading-6">{shown.mulliganGuide}</p>
              </div>
            )}
            {shown.earlyTurns && (
              <div>
                <h4 className="label">Turns 1–4</h4>
                <p className="text-sm leading-6">{shown.earlyTurns}</p>
              </div>
            )}
          </div>
          {shown.keyCards && (
          <div>
            <h4 className="label">Key cards</h4>
            <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
              {shown.keyCards.map((k) => (
                <div key={k.name}>
                  <dt className="font-medium">{k.name}</dt>
                  <dd className="text-muted">{k.why}</dd>
                </div>
              ))}
            </dl>
          </div>
          )}
          {shown.suggestions && shown.suggestions.length > 0 && (
            <div>
              <h4 className="label">Suggested changes</h4>
              <ul className="space-y-1.5 text-sm">
                {shown.suggestions.map((s) => (
                  <li key={s.action + s.card}>
                    <span className={`mr-2 inline-block rounded px-1.5 text-xs font-semibold ${s.action === "add" ? "bg-success/15 text-success" : "bg-danger/15 text-danger"}`}>
                      {s.action === "add" ? "+ ADD" : "− CUT"}
                    </span>
                    <span className="font-medium">{s.card}</span>
                    <span className="text-muted">: {s.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      </div>
    </section>
  );
}
