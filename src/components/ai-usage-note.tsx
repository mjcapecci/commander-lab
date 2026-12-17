"use client";

import { useEffect, useState } from "react";

const EVENT = "ai-usage-changed";

/** Call after an AI request so every counter on the page re-reads the quota. */
export function refreshAiUsage() {
  window.dispatchEvent(new Event(EVENT));
}

export function AiUsageNote({ className = "text-xs text-muted" }: { className?: string }) {
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/ai-usage")
        .then((r) => (r.ok ? r.json() : null))
        .then((u) => live && u && setUsage(u))
        .catch(() => {});
    load();
    window.addEventListener(EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(EVENT, load);
    };
  }, []);

  if (!usage) return null;
  return (
    <p className={className}>
      AI requests today: {usage.used} of {usage.limit}
    </p>
  );
}
