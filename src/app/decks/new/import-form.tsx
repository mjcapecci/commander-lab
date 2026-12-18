"use client";

import { useRef, useState, useTransition } from "react";

import { AiUsageNote, refreshAiUsage } from "@/components/ai-usage-note";
import { parseDecklist } from "@/lib/decklist/parse";

import { extractFromImagesAction, importDeckAction, importFromLinkAction } from "../actions";

const MAX_EDGE = 1568; // Claude's vision sweet spot; larger images are downscaled server-side anyway.
const MAX_TILES = 8;

type Tile = { data: string; mediaType: "image/jpeg" };

/**
 * Downscales an image for upload. Very tall screenshots (long decklists) are cut
 * into overlapping vertical tiles first so the text stays readable.
 */
async function prepareImage(file: File): Promise<Tile[]> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  const tileHeight = Math.round(width * 1.4);
  const overlap = Math.round(tileHeight * 0.06);
  const slices: [number, number][] = [];
  if (height / width > 2) {
    for (let y = 0; y < height; y += tileHeight - overlap) slices.push([y, Math.min(tileHeight, height - y)]);
  } else {
    slices.push([0, height]);
  }
  return slices.map(([y, h]) => {
    const scale = Math.min(1, MAX_EDGE / Math.max(width, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, y, width, h, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL("image/jpeg", 0.88).split(",")[1], mediaType: "image/jpeg" as const };
  });
}

export function ImportForm() {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [corrected, setCorrected] = useState<{ input: string; matched: string }[]>([]);
  const [link, setLink] = useState("");
  const [loadingLink, startLink] = useTransition();
  const [reading, startReading] = useTransition();
  const [importing, startImport] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  const parsed = parseDecklist(text);
  const count = parsed.cards.reduce((s, c) => s + c.quantity, 0);
  const commanders = parsed.cards.filter((c) => c.isCommander).map((c) => c.name);

  function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setNotice(null);
    startReading(async () => {
      try {
        const tiles = (await Promise.all([...files].map(prepareImage))).flat();
        if (tiles.length > MAX_TILES) {
          setError(`That's too much image to read at once (${tiles.length} tiles; max ${MAX_TILES}). Try fewer or shorter screenshots.`);
          return;
        }
        const result = await extractFromImagesAction(tiles);
        refreshAiUsage();
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setText(result.data.text);
        if (result.data.deckName && !name) setName(result.data.deckName);
        setNotice(
          result.data.uncertain.length
            ? `Check these, they were hard to read: ${result.data.uncertain.join(", ")}`
            : "Decklist read from image. Review it below, then import.",
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't read that image.");
      } finally {
        if (fileInput.current) fileInput.current.value = "";
      }
    });
  }

  function loadLink() {
    setError(null);
    setNotice(null);
    startLink(async () => {
      const result = await importFromLinkAction({ url: link });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setText(result.data.text);
      setMissing([]);
      if (result.data.name && !name) setName(result.data.name);
      setNotice("Deck loaded from Archidekt. Review it below, then import.");
    });
  }

  function submit(allowMissing: boolean) {
    setError(null);
    startImport(async () => {
      const result = await importDeckAction({ name: name || commanders[0] || "", text, allowMissing });
      // On success the action redirects, so we only get here with problems.
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMissing(result.data.resolution.notFound);
      setCorrected(result.data.resolution.corrected);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="deck-name">Deck name</label>
          <input
            id="deck-name"
            className="input"
            placeholder={commanders[0] ?? "My commander deck"}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="deck-link">Archidekt link</label>
          <div className="flex gap-2">
            <input
              id="deck-link"
              className="input"
              placeholder="archidekt.com/decks/123456/my-deck"
            aria-invalid={!!error}
            aria-describedby={error ? "import-error" : undefined}
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            <button type="button" className="btn" disabled={!link.trim() || loadingLink} onClick={loadLink}>
              {loadingLink ? "Loading…" : "Load"}
            </button>
          </div>
        </div>
        <div>
          <div className="mb-1 flex items-end justify-between">
            <label className="label mb-0" htmlFor="decklist">Decklist</label>
            <button type="button" className="btn btn-sm" disabled={reading} onClick={() => fileInput.current?.click()}>
              {reading ? "Reading image…" : "Import from image"}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => onFiles(e.target.files)}
            />
          </div>
          <AiUsageNote className="mb-1 text-xs text-muted" />
          <textarea
            id="decklist"
            aria-invalid={!!error}
            aria-describedby={error ? "import-error" : undefined}
            className="input h-[28rem] font-mono text-xs leading-5"
            placeholder={"Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring\n1 Goblin Chieftain\n30 Mountain\n…"}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setMissing([]);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              if (e.dataTransfer.files.length) {
                e.preventDefault();
                onFiles(e.dataTransfer.files);
              }
            }}
          />
          <p className="mt-1 text-xs text-faint">Tip: you can drop screenshots or photos straight onto the text box.</p>
        </div>
        {notice && <p className="rounded-md border border-border bg-surface-2 p-3 text-sm" role="status">{notice}</p>}
        {error && <p id="import-error" className="text-sm text-danger" role="alert">{error}</p>}
        {missing.length > 0 && (
          <div className="rounded-md border border-warning/50 p-3 text-sm" role="alert">
            <p className="font-medium text-warning">Couldn&apos;t find {missing.length} card{missing.length === 1 ? "" : "s"}:</p>
            <p className="mt-1 text-muted">{missing.join(", ")}</p>
            <p className="mt-2">Fix the names above, or import without them.</p>
            <button className="btn btn-sm mt-2" disabled={importing} onClick={() => submit(true)}>
              Import anyway
            </button>
          </div>
        )}
        {corrected.length > 0 && (
          <p className="text-xs text-muted">
            Auto-corrected: {corrected.map((c) => `${c.input} → ${c.matched}`).join("; ")}
          </p>
        )}
      </div>

      <aside className="space-y-4">
        <div className="card p-4 text-sm">
          <h2 className="title-section">Preview</h2>
          <dl className="mt-3 space-y-2">
            <div className="flex justify-between">
              <dt className="text-muted">Cards</dt>
              <dd className={count === 100 ? "text-success" : ""}>{count} / 100</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Commander</dt>
              <dd className="text-right">{commanders.join(" & ") || <span className="text-faint">not marked</span>}</dd>
            </div>
            {parsed.skipped.map((s) => (
              <div key={s.section} className="flex justify-between text-faint">
                <dt>Skipped {s.section || "section"}</dt>
                <dd>{s.count}</dd>
              </div>
            ))}
          </dl>
          {!commanders.length && count > 0 && (
            <p className="mt-3 text-xs text-faint">
              Put your commander under a &quot;Commander&quot; heading, or mark it after importing.
            </p>
          )}
          <button
            className="btn btn-primary mt-4 w-full"
            disabled={!count || importing || reading}
            onClick={() => submit(false)}
          >
            {importing ? "Looking up cards…" : "Import deck"}
          </button>
        </div>
        <div className="card p-4 text-xs text-muted">
          <p className="font-medium text-foreground">Supported formats</p>
          <p className="mt-2">
            Exports from Moxfield, Archidekt, MTGO/Arena, TappedOut and EDHREC, or a plain list like{" "}
            <code>1 Sol Ring</code>. Set codes, foil markers and categories are ignored; sideboards and maybeboards are skipped.
          </p>
        </div>
      </aside>
    </div>
  );
}
