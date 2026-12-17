"use client";

import { useState, useTransition } from "react";

import type { DeckAnalysisAI } from "@/db/schema";

import { AiUsageNote, refreshAiUsage } from "@/components/ai-usage-note";

import { analyzeDeckAction } from "../actions";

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
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = () =>
    start(async () => {
      setError(null);
      const result = await analyzeDeckAction(deckId);
      refreshAiUsage();
      if (!result.ok) setError(result.error);
    });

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
          {pending ? "Analyzing… (up to a minute)" : analysis ? "Re-analyze" : "Analyze deck"}
        </button>
      </div>
      <AiUsageNote className="mt-2 text-xs text-muted" />
      {stale && analysis && (
        <p className="mt-3 text-sm text-warning">Deck changed since analysis. Re-analyze to refresh it.</p>
      )}
      {!canAnalyze && <p className="mt-3 text-sm text-muted">Mark your commander first so the analysis knows what the deck is built around.</p>}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      {analysis && (
        <div className={`mt-5 space-y-5 ${pending ? "opacity-50" : ""}`}>
          <div>
            <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium">{analysis.archetype}</span>
            <p className="mt-3 text-sm leading-6">{analysis.gameplan}</p>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            <List title="Win conditions" items={analysis.winConditions} />
            <List title="Strengths" items={analysis.strengths} />
            <List title="Weaknesses" items={analysis.weaknesses} />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <h4 className="label">Mulligan guide</h4>
              <p className="text-sm leading-6">{analysis.mulliganGuide}</p>
            </div>
            <div>
              <h4 className="label">Turns 1–4</h4>
              <p className="text-sm leading-6">{analysis.earlyTurns}</p>
            </div>
          </div>
          <div>
            <h4 className="label">Key cards</h4>
            <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
              {analysis.keyCards.map((k) => (
                <div key={k.name}>
                  <dt className="font-medium">{k.name}</dt>
                  <dd className="text-muted">{k.why}</dd>
                </div>
              ))}
            </dl>
          </div>
          {analysis.suggestions.length > 0 && (
            <div>
              <h4 className="label">Suggested changes</h4>
              <ul className="space-y-1.5 text-sm">
                {analysis.suggestions.map((s) => (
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
    </section>
  );
}
