"use client";

import { useState } from "react";

import { exportDecklist, exportFileName, type ExportFormat } from "@/lib/decklist/export";

type Card = { name: string; quantity: number; isCommander: boolean };

export function ExportButtons({ deckName, cards }: { deckName: string; cards: Card[] }) {
  const [format, setFormat] = useState<ExportFormat>("standard");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(exportDecklist(cards, format));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function download() {
    const blob = new Blob([exportDecklist(cards, format)], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName(deckName);
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Export format"
        className="input w-auto"
        value={format}
        onChange={(e) => setFormat(e.target.value as ExportFormat)}
      >
        <option value="standard">Standard</option>
        <option value="mtgo">MTGO</option>
      </select>
      <button className="btn" onClick={copy}>
        {copied ? "Copied" : "Copy list"}
      </button>
      <button className="btn" onClick={download}>
        Download .txt
      </button>
    </div>
  );
}
