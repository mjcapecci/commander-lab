"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";

import type { TurnAdvice } from "@/lib/ai";
import type { DeckEntry } from "@/lib/deck-types";
import {
  availableManaSources,
  commanderTax,
  DEFAULT_SETTINGS,
  newGame,
  reduce,
  zoneOf,
  type Action,
  type CardInstance,
  type GameState,
  type GoldfishSettings,
  type Zone,
} from "@/lib/goldfish/engine";

import { adviseTurnAction } from "../../actions";

type Ctx = {
  state: GameState;
  dispatch: (a: Action) => void;
  entry: (c: CardInstance) => DeckEntry | undefined;
  setHover: (c: CardInstance | null) => void;
};

const MOVE_TARGETS: { label: string; to: Zone; position?: "top" | "bottom" }[] = [
  { label: "Hand", to: "hand" },
  { label: "Battlefield", to: "battlefield" },
  { label: "Graveyard", to: "graveyard" },
  { label: "Exile", to: "exile" },
  { label: "Library (top)", to: "library", position: "top" },
  { label: "Library (bottom)", to: "library", position: "bottom" },
  { label: "Command zone", to: "command" },
];

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

function CardView({
  card,
  ctx,
  size = "md",
  onClick,
  clickHint,
}: {
  card: CardInstance;
  ctx: Ctx;
  size?: "sm" | "md" | "lg";
  onClick?: () => void;
  clickHint?: string;
}) {
  const [menu, setMenu] = useState(false);
  const zone = zoneOf(ctx.state, card.iid);
  const img = ctx.entry(card)?.imageNormal;
  const width = size === "sm" ? "w-[84px]" : size === "md" ? "w-[104px]" : "w-[128px]";
  return (
    <div
      className={`group relative shrink-0 transition-transform ${width} ${card.tapped ? "mx-5 rotate-90" : ""}`}
      onMouseEnter={() => ctx.setHover(card)}
      onMouseLeave={() => {
        ctx.setHover(null);
        setMenu(false);
      }}
    >
      <button
        className="block w-full cursor-pointer overflow-hidden rounded-[6%] shadow-md ring-accent hover:ring-2"
        onClick={onClick}
        title={clickHint ? `${card.name}: ${clickHint}` : card.name}
      >
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={card.name} className="w-full" draggable={false} />
        ) : (
          <div className="flex aspect-[63/88] items-center justify-center bg-surface-2 p-1 text-center text-xs">{card.name}</div>
        )}
      </button>
      <button
        className="absolute top-1 right-1 hidden rounded bg-black/70 px-1.5 text-xs leading-5 text-white group-hover:block"
        onClick={() => setMenu((m) => !m)}
        aria-label={`Move ${card.name}`}
      >
        ⋯
      </button>
      {menu && (
        <div className={`absolute top-7 right-1 z-30 w-40 rounded-md border border-border bg-surface py-1 text-sm shadow-xl ${card.tapped ? "-rotate-90" : ""}`}>
          {MOVE_TARGETS.filter((t) => (t.to !== zone || t.to === "library") && (t.to !== "command" || card.isCommander)).map((t) => (
            <button
              key={t.label}
              className="block w-full px-3 py-1 text-left hover:bg-surface-2"
              onClick={() => {
                setMenu(false);
                ctx.dispatch({ type: "move", iid: card.iid, to: t.to, position: t.position });
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Zone viewer (graveyard, exile, library search / look at top N)
// ---------------------------------------------------------------------------

function ZoneModal({ zone, topN, ctx, onClose }: { zone: Zone; topN?: number; ctx: Ctx; onClose: () => void }) {
  let ids = ctx.state.zones[zone];
  if (zone === "library" && topN) ids = ids.slice(0, topN);
  const cards = ids.map((i) => ctx.state.cards[i]);
  const sorted = zone === "library" && !topN ? [...cards].sort((a, b) => a.name.localeCompare(b.name)) : cards;
  const title =
    zone === "library" ? (topN ? `Top ${topN} of library (top first)` : "Search library") : zone[0].toUpperCase() + zone.slice(1);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="card max-h-[85vh] w-full max-w-5xl overflow-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-medium">
            {title} <span className="text-muted">({cards.length})</span>
          </h2>
          <div className="flex gap-2">
            {zone === "library" && !topN && (
              <button className="btn btn-sm" onClick={() => { ctx.dispatch({ type: "shuffle" }); onClose(); }}>
                Shuffle & close
              </button>
            )}
            <button className="btn btn-sm" onClick={onClose}>Close</button>
          </div>
        </div>
        {zone === "library" && topN ? (
          <p className="mb-3 text-xs text-muted">Use ⋯ to keep a card on top, send it to the bottom, or take it.</p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          {sorted.map((c) => (
            <CardView key={c.iid} card={c} ctx={ctx} size="md" />
          ))}
          {!cards.length && <p className="text-sm text-muted">Empty.</p>}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Coach
// ---------------------------------------------------------------------------

function Coach({ deckId, state }: { deckId: string; state: GameState }) {
  const [advice, setAdvice] = useState<TurnAdvice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [pending, start] = useTransition();
  const names = (z: Zone) => state.zones[z].map((i) => state.cards[i].name);

  const ask = () =>
    start(async () => {
      setError(null);
      const result = await adviseTurnAction(deckId, {
        phase: state.phase,
        mulligans: state.mulligans,
        turn: state.turn,
        life: state.life,
        landsPlayed: state.landsPlayed,
        hand: names("hand"),
        battlefield: state.zones.battlefield.map((i) => ({ name: state.cards[i].name, tapped: state.cards[i].tapped })),
        graveyard: names("graveyard"),
        command: state.zones.command.map((i) => ({ name: state.cards[i].name, tax: commanderTax(state, i) })),
        libraryCount: state.zones.library.length,
        question: question || undefined,
      });
      if (result.ok) setAdvice(result.data);
      else setError(result.error);
    });

  return (
    <div className="card p-3 text-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">AI coach</h3>
        <button className="btn btn-sm btn-primary" disabled={pending} onClick={ask}>
          {pending ? "Thinking…" : state.phase === "playing" ? "What should I do?" : "Keep or mull?"}
        </button>
      </div>
      <input
        className="input mt-2 py-1 text-xs"
        placeholder="Optional question, e.g. 'Should I hold the wrath?'"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && ask()}
      />
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
      {advice && (
        <div className={`mt-3 space-y-2 ${pending ? "opacity-50" : ""}`}>
          <p className="text-muted">{advice.assessment}</p>
          <ol className="list-decimal space-y-0.5 pl-5">
            {advice.recommendedLine.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
          <p className="text-xs text-muted">{advice.reasoning}</p>
          {advice.mistakesToAvoid.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-warning">
              {advice.mistakesToAvoid.map((m, i) => <li key={i}>{m}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

export function GoldfishTable({ deckId, deckName, entries }: { deckId: string; deckName: string; entries: DeckEntry[] }) {
  const [settings, setSettings] = useState<GoldfishSettings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<GameState[]>([]);
  const [hover, setHover] = useState<CardInstance | null>(null);
  const [modal, setModal] = useState<{ zone: Zone; topN?: number } | null>(null);
  const state = history.at(-1);

  const byOracle = useMemo(() => new Map(entries.map((e) => [e.oracleId, e])), [entries]);
  const producesMana = useCallback((oracleId: string) => (byOracle.get(oracleId)?.producedMana.length ?? 0) > 0, [byOracle]);

  const dispatch = useCallback((a: Action) => setHistory((h) => [...h.slice(-199), reduce(h.at(-1)!, a)]), []);
  const undo = useCallback(() => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h)), []);
  const start = () => setHistory([newGame(entries, Math.floor(Math.random() * 2 ** 31), settings)]);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return;
      if (e.key === "n" && state.phase === "playing") dispatch({ type: "next-turn" });
      else if (e.key === "d") dispatch({ type: "draw" });
      else if (e.key === "u" || e.key === "z") undo();
      else if (e.key === "Escape") setModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, dispatch, undo]);

  if (!state) {
    return (
      <div className="card mx-auto mt-10 max-w-md p-6">
        <h1 className="text-xl font-semibold">Goldfish: {deckName}</h1>
        <p className="mt-2 text-sm text-muted">
          Play your deck solo to learn its draws and sequencing. You move the cards; the table tracks turns, land drops, mulligans and commander tax.
        </p>
        <div className="mt-5 space-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.freeMulligan} onChange={(e) => setSettings({ ...settings, freeMulligan: e.target.checked })} />
            Free first mulligan
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.drawOnFirstTurn} onChange={(e) => setSettings({ ...settings, drawOnFirstTurn: e.target.checked })} />
            Draw on turn 1 (multiplayer)
          </label>
        </div>
        <button className="btn btn-primary mt-5 w-full" onClick={start}>Shuffle up</button>
      </div>
    );
  }

  const ctx: Ctx = { state, dispatch, entry: (c) => byOracle.get(c.oracleId), setHover };
  const cards = (z: Zone) => state.zones[z].map((i) => state.cards[i]);
  const battlefield = cards("battlefield");
  const lands = battlefield.filter((c) => c.isLand);
  const permanents = battlefield.filter((c) => !c.isLand);
  const hoverEntry = hover ? byOracle.get(hover.oracleId) : null;
  const topOf = (z: Zone) => cards(z).at(-1);

  return (
    <div className="grid gap-4 p-4 xl:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        {/* Status bar */}
        <div className="card flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 text-sm">
          <span className="font-semibold">{state.phase === "playing" ? `Turn ${state.turn}` : "Opening hand"}</span>
          <span className="flex items-center gap-1">
            Life
            <button className="btn btn-sm px-1.5" onClick={() => dispatch({ type: "life", delta: -1 })}>−</button>
            <span className="w-7 text-center font-semibold tabular-nums">{state.life}</span>
            <button className="btn btn-sm px-1.5" onClick={() => dispatch({ type: "life", delta: 1 })}>+</button>
          </span>
          <span className={state.landsPlayed > 1 ? "text-warning" : "text-muted"}>Land drops: {state.landsPlayed}</span>
          <span className="text-muted">Mana sources untapped: {availableManaSources(state, producesMana)}</span>
          <span className="text-muted">Hand: {state.zones.hand.length}</span>
          <div className="ml-auto flex flex-wrap gap-1.5">
            {state.phase === "playing" && (
              <button className="btn btn-sm btn-primary" onClick={() => dispatch({ type: "next-turn" })} title="Shortcut: N">
                Next turn
              </button>
            )}
            <button className="btn btn-sm" onClick={() => dispatch({ type: "draw" })} title="Shortcut: D">Draw</button>
            <button className="btn btn-sm" onClick={() => dispatch({ type: "untap-all" })}>Untap all</button>
            <button className="btn btn-sm" onClick={undo} disabled={history.length < 2} title="Shortcut: U">Undo</button>
            <button className="btn btn-sm" onClick={() => setHistory([])}>New game</button>
          </div>
        </div>

        {/* Mulligan prompt */}
        {state.phase !== "playing" && (
          <div className="card flex flex-wrap items-center gap-3 border-accent px-4 py-3 text-sm">
            {state.phase === "mulligan" ? (
              <>
                <span>
                  {state.mulligans === 0 ? "Your opening 7." : `Mulligan ${state.mulligans}.`}{" "}
                  <span className="text-muted">
                    {state.zones.hand.filter((i) => state.cards[i].isLand).length} lands in hand.
                  </span>
                </span>
                <button className="btn btn-sm btn-primary" onClick={() => dispatch({ type: "keep" })}>Keep</button>
                <button className="btn btn-sm" onClick={() => dispatch({ type: "mulligan" })}>Mulligan</button>
              </>
            ) : (
              <span className="font-medium">
                Click {state.toBottom} card{state.toBottom === 1 ? "" : "s"} in your hand to put on the bottom.
              </span>
            )}
          </div>
        )}

        {/* Battlefield */}
        <div className="min-h-[420px] space-y-4 rounded-lg border border-border bg-felt p-4">
          <div>
            <h3 className="label">Permanents ({permanents.length})</h3>
            <div className="flex min-h-[150px] flex-wrap items-center gap-2">
              {permanents.map((c) => (
                <CardView key={c.iid} card={c} ctx={ctx} onClick={() => dispatch({ type: "toggle-tap", iid: c.iid })} clickHint="click to tap/untap" />
              ))}
            </div>
          </div>
          <div>
            <h3 className="label">Lands ({lands.length})</h3>
            <div className="flex min-h-[120px] flex-wrap items-center gap-2">
              {lands.map((c) => (
                <CardView key={c.iid} card={c} ctx={ctx} size="sm" onClick={() => dispatch({ type: "toggle-tap", iid: c.iid })} clickHint="click to tap/untap" />
              ))}
            </div>
          </div>
        </div>

        {/* Hand */}
        <div className="card p-3">
          <h3 className="label">Hand ({state.zones.hand.length})</h3>
          <div className="flex min-h-[180px] flex-wrap gap-2">
            {cards("hand").map((c) => (
              <CardView
                key={c.iid}
                card={c}
                ctx={ctx}
                size="lg"
                onClick={() =>
                  state.phase === "bottoming"
                    ? dispatch({ type: "bottom", iid: c.iid })
                    : state.phase === "playing" && dispatch({ type: "move", iid: c.iid, to: "battlefield" })
                }
                clickHint={state.phase === "bottoming" ? "click to put on bottom" : "click to play"}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <aside className="space-y-3">
        <div className="card min-h-[180px] p-3">
          {hoverEntry?.imageNormal ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={hoverEntry.imageNormal} alt={hoverEntry.name} className="mx-auto w-full max-w-[260px] rounded-[4.75%]" />
          ) : (
            <p className="text-xs text-faint">Hover a card to preview it. Use ⋯ on a card to move it between zones.</p>
          )}
        </div>

        <div className="card p-3">
          <h3 className="label">Command zone</h3>
          <div className="flex gap-2">
            {cards("command").map((c) => (
              <div key={c.iid} className="text-center">
                <CardView
                  card={c}
                  ctx={ctx}
                  size="sm"
                  onClick={() => state.phase === "playing" && dispatch({ type: "move", iid: c.iid, to: "battlefield" })}
                  clickHint="click to cast"
                />
                <div className="mt-1 text-xs text-muted">Tax +{commanderTax(state, c.iid)}</div>
              </div>
            ))}
            {!state.zones.command.length && <p className="text-xs text-faint">Empty</p>}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          {(["library", "graveyard", "exile"] as const).map((z) => {
            const top = z === "library" ? undefined : topOf(z);
            const img = top && byOracle.get(top.oracleId)?.imageNormal;
            return (
              <button key={z} className="card overflow-hidden p-2 hover:border-accent" onClick={() => setModal({ zone: z })}>
                <div className="relative mx-auto aspect-[63/88] w-full rounded bg-surface-2">
                  {img && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img} alt="" className="h-full w-full rounded object-cover opacity-80" />
                  )}
                  <span className="absolute inset-0 flex items-center justify-center text-lg font-semibold text-foreground drop-shadow">
                    {state.zones[z].length}
                  </span>
                </div>
                <div className="mt-1 capitalize">{z}</div>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button className="btn btn-sm" onClick={() => setModal({ zone: "library", topN: 3 })}>Look at top 3</button>
          <button className="btn btn-sm" onClick={() => dispatch({ type: "mill", count: 1 })}>Mill 1</button>
          <button className="btn btn-sm" onClick={() => dispatch({ type: "shuffle" })}>Shuffle</button>
        </div>

        <Coach deckId={deckId} state={state} />

        <div className="card max-h-64 overflow-auto p-3 text-xs">
          <h3 className="label">Log</h3>
          <ol className="space-y-0.5">
            {[...state.log].reverse().map((l, i) => (
              <li key={i}>
                <span className="text-faint">T{l.turn} </span>
                {l.text}
              </li>
            ))}
          </ol>
        </div>
        <p className="text-xs text-faint">Shortcuts: N next turn · D draw · U undo · Esc close</p>
      </aside>

      {modal && <ZoneModal zone={modal.zone} topN={modal.topN} ctx={ctx} onClose={() => setModal(null)} />}
    </div>
  );
}
