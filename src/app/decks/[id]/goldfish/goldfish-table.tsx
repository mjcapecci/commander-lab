"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";

import type { TurnAdvice } from "@/lib/ai";
import type { DeckEntry } from "@/lib/deck-types";
import {
  availableManaSources,
  commanderTax,
  groupTokens,
  MANA_COLORS,
  MAX_LOOK,
  MAX_TOKEN_QUANTITY,
  TOKEN_PRESETS,
  type TokenSpec,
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

import { summarizeGame } from "@/lib/goldfish/summary";

import { AiUsageNote, refreshAiUsage } from "@/components/ai-usage-note";
import { Modal, useTitleId } from "@/components/modal";
import { useDialog } from "@/components/use-dialog";
import { tabKeyTarget } from "@/lib/focus";
import { adviseTurnAction, saveGoldfishGameAction } from "../../actions";

type SideTab = "zones" | "coach" | "log";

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
// Counters
// ---------------------------------------------------------------------------

function CounterBadges({ card }: { card: CardInstance }) {
  if (!card.plusCounters && !card.counters) return null;
  return (
    <div className="pointer-events-none absolute right-0 bottom-1 left-0 flex flex-wrap justify-center gap-1 text-[10px] leading-4">
      {card.plusCounters > 0 && <span className="rounded bg-accent px-1 text-accent-fg">+{card.plusCounters}/+{card.plusCounters}</span>}
      {card.counters > 0 && <span className="rounded bg-surface px-1 text-foreground ring-1 ring-border">● {card.counters}</span>}
    </div>
  );
}

function CounterControls({ card, ctx }: { card: CardInstance; ctx: Ctx }) {
  const row = "flex items-center justify-between px-3 py-1";
  const step = "btn btn-sm px-1.5";
  return (
    <div className="mb-1 border-b border-border pb-1">
      <div className={row}>
        <span>+1/+1</span>
        <span className="flex items-center gap-1">
          <button className={step} aria-label="Remove a +1/+1 counter" onClick={() => ctx.dispatch({ type: "counter", iid: card.iid, kind: "plus", delta: -1 })}>−</button>
          <span className="w-5 text-center tabular-nums">{card.plusCounters}</span>
          <button className={step} aria-label="Add a +1/+1 counter" onClick={() => ctx.dispatch({ type: "counter", iid: card.iid, kind: "plus", delta: 1 })}>+</button>
        </span>
      </div>
      <div className={row}>
        <span>Counter</span>
        <span className="flex items-center gap-1">
          <button className={step} aria-label="Remove a counter" onClick={() => ctx.dispatch({ type: "counter", iid: card.iid, kind: "generic", delta: -1 })}>−</button>
          <span className="w-5 text-center tabular-nums">{card.counters}</span>
          <button className={step} aria-label="Add a counter" onClick={() => ctx.dispatch({ type: "counter", iid: card.iid, kind: "generic", delta: 1 })}>+</button>
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

const TOKEN_EXITS: { label: string; to: Zone }[] = [
  { label: "Graveyard", to: "graveyard" },
  { label: "Exile", to: "exile" },
  { label: "Hand", to: "hand" },
];

function statLine(c: CardInstance): string | null {
  if (!c.power || !c.toughness) return null;
  const p = Number(c.power);
  const t = Number(c.toughness);
  if (Number.isNaN(p) || Number.isNaN(t)) return `${c.power}/${c.toughness}`;
  return `${p + c.plusCounters}/${t + c.plusCounters}`;
}

function TokenGroupView({ group, ctx }: { group: ReturnType<typeof groupTokens>[number]; ctx: Ctx }) {
  const { sample, iids, tapped } = group;
  const untapped = iids.filter((i) => !ctx.state.cards[i].tapped);
  const firstTapped = iids.find((i) => ctx.state.cards[i].tapped);
  const stats = statLine(sample);
  return (
    <div className="card w-[170px] shrink-0 p-2 text-xs">
      <div className="flex items-center justify-between gap-1">
        <span className="truncate font-semibold" title={sample.name}>{sample.name}</span>
        <span className="rounded bg-surface-2 px-1.5 tabular-nums">×{iids.length}</span>
      </div>
      <div className="truncate text-muted" title={sample.typeLine ?? ""}>{sample.typeLine}</div>
      <div className="mt-1 flex min-h-5 flex-wrap items-center gap-1">
        {stats && <span>{stats}</span>}
        {sample.plusCounters > 0 && <span className="rounded bg-accent px-1 text-accent-fg">+{sample.plusCounters}/+{sample.plusCounters}</span>}
        {sample.counters > 0 && <span className="rounded bg-surface px-1 ring-1 ring-border">● {sample.counters}</span>}
        <span className="ml-auto text-muted">{tapped} tapped</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1">
        <button className="btn btn-sm" disabled={!untapped.length} onClick={() => ctx.dispatch({ type: "set-tapped", iids: [untapped[0]], tapped: true })}>Tap one</button>
        <button className="btn btn-sm" disabled={!firstTapped} onClick={() => ctx.dispatch({ type: "set-tapped", iids: [firstTapped!], tapped: false })}>Untap one</button>
        <button className="btn btn-sm" disabled={!untapped.length} onClick={() => ctx.dispatch({ type: "set-tapped", iids, tapped: true })}>Tap all</button>
        <button className="btn btn-sm" disabled={!tapped} onClick={() => ctx.dispatch({ type: "set-tapped", iids, tapped: false })}>Untap all</button>
        <button className="btn btn-sm" onClick={() => ctx.dispatch({ type: "counter", iid: iids[0], kind: "plus", delta: 1 })}>+1/+1 on one</button>
        <button className="btn btn-sm" onClick={() => ctx.dispatch({ type: "counter", iid: iids[0], kind: "generic", delta: 1 })}>Counter on one</button>
      </div>
      <div className="mt-2 text-muted">Remove one to:</div>
      <div className="mt-1 flex gap-1">
        {TOKEN_EXITS.map((t) => (
          <button key={t.to} className="btn btn-sm flex-1 px-1" onClick={() => ctx.dispatch({ type: "move", iid: iids[iids.length - 1], to: t.to })}>
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function TokenModal({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const [name, setName] = useState("");
  const [typeLine, setTypeLine] = useState("Token Creature");
  const [power, setPower] = useState("");
  const [toughness, setToughness] = useState("");
  const [quantity, setQuantity] = useState(1);
  const qty = Math.min(MAX_TOKEN_QUANTITY, Math.max(1, Math.floor(quantity) || 1));
  const create = (token: TokenSpec, n: number) => {
    ctx.dispatch({ type: "create-token", token, quantity: n });
    onClose();
  };
  const titleId = useTitleId();
  return (
    <Modal onClose={onClose} labelledBy={titleId} className="card max-h-[85vh] w-full max-w-lg overflow-auto p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 id={titleId} className="title-section">Create token</h2>
          <button className="btn btn-sm" onClick={onClose}>Close</button>
        </div>
        <label className="label" htmlFor="token-qty">Quantity (1 to {MAX_TOKEN_QUANTITY})</label>
        <input
          id="token-qty"
          type="number"
          min={1}
          max={MAX_TOKEN_QUANTITY}
          className="input mb-3 w-24 py-1 text-sm"
          value={quantity}
          onChange={(e) => setQuantity(Number(e.target.value))}
        />
        <h3 className="label">Presets</h3>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {TOKEN_PRESETS.map((t) => (
            <button key={t.name} className="btn btn-sm" onClick={() => create(t, qty)}>
              {t.power ? `${t.power}/${t.toughness} ` : ""}{t.name}
            </button>
          ))}
        </div>
        <h3 className="label">Custom</h3>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <input className="input py-1" placeholder="Name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} aria-label="Token name" />
          <input className="input py-1" placeholder="Type line" maxLength={100} value={typeLine} onChange={(e) => setTypeLine(e.target.value)} aria-label="Token type line" />
          <input className="input py-1" placeholder="Power" maxLength={4} value={power} onChange={(e) => setPower(e.target.value)} aria-label="Power" />
          <input className="input py-1" placeholder="Toughness" maxLength={4} value={toughness} onChange={(e) => setToughness(e.target.value)} aria-label="Toughness" />
        </div>
        <button
          className="btn btn-primary mt-3"
          disabled={!name.trim()}
          onClick={() => create({ name, typeLine, power, toughness }, qty)}
        >
          Create {qty} custom token{qty === 1 ? "" : "s"}
        </button>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Drag and drop (native HTML5; touch users keep the ⋯ menu)
// ---------------------------------------------------------------------------

const DRAG_TYPE = "application/x-commander-lab-card";

/** A region cards can be dropped onto. Library drops go on top. */
function DropZone({
  zone,
  ctx,
  className = "",
  children,
}: {
  zone: Zone;
  ctx: Ctx;
  className?: string;
  children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`${className} ${over ? "ring-2 ring-accent" : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        const iid = e.dataTransfer.getData(DRAG_TYPE);
        if (!iid || !ctx.state.cards[iid]) return;
        e.preventDefault();
        ctx.dispatch({ type: "move", iid, to: zone, position: "top" });
      }}
    >
      {children}
    </div>
  );
}

/**
 * A menu of buttons. Focus moves to its first item when it opens, Tab stays in
 * it, and Escape closes it and returns focus to the button that opened it.
 */
function MenuPanel({
  onClose,
  label,
  modal = false,
  className,
  children,
}: {
  onClose: () => void;
  label: string;
  modal?: boolean;
  className: string;
  children: React.ReactNode;
}) {
  const ref = useDialog<HTMLDivElement>(onClose);
  return (
    <div
      ref={ref}
      role={modal ? "dialog" : "group"}
      aria-modal={modal || undefined}
      aria-label={label}
      tabIndex={-1}
      className={className}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}

/** One button per place a card can move to. Every drop target has a button here, so dragging is never required. */
function MoveItems({ card, zone, ctx, onDone }: { card: CardInstance; zone: Zone | undefined; ctx: Ctx; onDone: () => void }) {
  return (
    <>
      {MOVE_TARGETS.filter((t) => (t.to !== zone || t.to === "library") && (t.to !== "command" || card.isCommander)).map((t) => (
        <button
          key={t.label}
          className="block w-full px-3 py-1 text-left hover:bg-surface-2 max-md:py-2"
          onClick={() => {
            onDone();
            ctx.dispatch({ type: "move", iid: card.iid, to: t.to, position: t.position });
          }}
        >
          {t.label}
        </button>
      ))}
    </>
  );
}

/** Keyboard and touch equivalent of dragging a pile's top card somewhere else. */
function PileMenu({ zone, iid, ctx }: { zone: Zone; iid: string; ctx: Ctx }) {
  const [open, setOpen] = useState(false);
  const card = ctx.state.cards[iid];
  return (
    <div className="relative mt-1">
      <button
        className="btn btn-sm w-full"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Move top card
        <span className="sr-only"> of the {zone}</span>
      </button>
      {open && (
        <MenuPanel
          onClose={() => setOpen(false)}
          label={`Move the top card of the ${zone}`}
          className={`absolute bottom-full z-30 mb-1 w-40 ${zone === "exile" ? "right-0" : "left-0"} rounded-md border border-border bg-surface py-1 text-left text-sm shadow-xl`}
        >
          <MoveItems card={card} zone={zone} ctx={ctx} onDone={() => setOpen(false)} />
        </MenuPanel>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

function CardView({
  card,
  ctx,
  size = "md",
  onClick,
  clickHint,
  draggable = true,
  showMenu = true,
  onDragBegin,
  onDragEnd,
}: {
  card: CardInstance;
  ctx: Ctx;
  size?: "sm" | "md" | "lg";
  onClick?: () => void;
  clickHint?: string;
  draggable?: boolean;
  showMenu?: boolean;
  onDragBegin?: () => void;
  onDragEnd?: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const zone = zoneOf(ctx.state, card.iid);
  const img = ctx.entry(card)?.imageNormal;
  const width = size === "sm" ? "w-[84px]" : size === "md" ? "w-[104px]" : "w-[128px]";
  const menuItems = (
    <>
      {zone === "battlefield" && <CounterControls card={card} ctx={ctx} />}
      <MoveItems card={card} zone={zone} ctx={ctx} onDone={() => setMenu(false)} />
    </>
  );
  return (
    <div
      className={`group relative shrink-0 transition-transform ${width} ${card.tapped ? "mx-5 rotate-90" : ""}`}
      draggable={draggable && !card.isToken}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, card.iid);
        e.dataTransfer.effectAllowed = "move";
        setMenu(false);
        onDragBegin?.();
      }}
      onDragEnd={onDragEnd}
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
          <div className="flex aspect-[63/88] flex-col items-center justify-center bg-surface-2 p-1 text-center text-xs">
            <span>{card.name}</span>
            {card.isToken && <span className="mt-1 text-[10px] text-muted">{card.typeLine}</span>}
          </div>
        )}
      </button>
      <CounterBadges card={card} />
      {showMenu && (
        <button
          className="absolute top-1 right-1 hidden rounded bg-black/70 px-1.5 text-xs leading-5 text-white group-focus-within:block group-hover:block max-md:block pointer-coarse:block max-md:px-2 max-md:leading-6"
          onClick={() => setMenu((m) => !m)}
          aria-label={`Move ${card.name}`}
          aria-haspopup="true"
          aria-expanded={menu}
        >
          ⋯
        </button>
      )}
      {showMenu && menu && (
        <>
          <MenuPanel
            onClose={() => setMenu(false)}
            label={`Move ${card.name}`}
            className={`absolute top-7 right-1 z-30 w-40 rounded-md border border-border bg-surface py-1 text-sm shadow-xl max-md:hidden ${card.tapped ? "-rotate-90" : ""}`}
          >
            {menuItems}
          </MenuPanel>
          {/* On small screens the menu is a sheet at the bottom, outside the scrolling zones. */}
          {createPortal(
            <div className="fixed inset-0 z-50 flex items-end bg-black/60 p-2 md:hidden" onClick={() => setMenu(false)}>
              <MenuPanel
                onClose={() => setMenu(false)}
                label={`Move ${card.name}`}
                modal
                className="max-h-[70vh] w-full overflow-auto rounded-md border border-border bg-surface py-1 text-sm shadow-xl"
              >
                <div className="px-3 py-1 font-semibold">{card.name}</div>
                {menuItems}
                <button className="block w-full px-3 py-2 text-left text-muted" onClick={() => setMenu(false)}>Close</button>
              </MenuPanel>
            </div>,
            document.body,
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Zone viewer (graveyard, exile, library search)
// ---------------------------------------------------------------------------

function ZoneModal({ zone, ctx, onClose }: { zone: Zone; ctx: Ctx; onClose: () => void }) {
  const [filter, setFilter] = useState("");
  const searching = zone === "library";
  let cards = ctx.state.zones[zone].map((i) => ctx.state.cards[i]);
  if (searching) {
    const q = filter.trim().toLowerCase();
    cards = cards.filter((c) => c.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  }
  const title = searching ? "Search library" : zone[0].toUpperCase() + zone.slice(1);
  const take = (iid: string, to: "hand" | "battlefield") => {
    ctx.dispatch({ type: "search", iid, to });
    onClose();
  };
  // While a card is dragged out of the pile, let the overlay stop blocking the
  // drop targets. It stays mounted so the drag isn't cancelled, and closes after.
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const size = ctx.state.zones[zone].length;
  useEffect(() => {
    if (dragFrom !== null && size < dragFrom) onClose();
  }, [dragFrom, size, onClose]);
  const titleId = useTitleId();
  return (
    <Modal
      onClose={onClose}
      labelledBy={titleId}
      overlayClassName={dragFrom !== null ? "pointer-events-none opacity-0" : ""}
      className="card max-h-[85vh] w-full max-w-5xl overflow-auto p-5"
    >
        <div className="mb-4 flex items-center justify-between">
          <h2 id={titleId} className="title-section">
            {title} <span className="text-muted">({cards.length})</span>
          </h2>
          <div className="flex gap-2">
            {searching && (
              <button className="btn btn-sm" onClick={() => { ctx.dispatch({ type: "shuffle" }); onClose(); }}>
                Shuffle & close
              </button>
            )}
            <button className="btn btn-sm" onClick={onClose}>Close</button>
          </div>
        </div>
        {searching && (
          <>
            <input
              className="input mb-2 py-1 text-sm"
              placeholder="Filter by name"
              maxLength={100}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filter library by name"
            />
            <p className="mb-3 text-xs text-muted">Pick a card to take it. The library shuffles afterwards.</p>
          </>
        )}
        <div className="flex flex-wrap gap-3">
          {cards.map((c) => (
            <div key={c.iid} className="flex flex-col items-center gap-1">
              <CardView
                card={c}
                ctx={ctx}
                size="md"
                draggable={!searching}
                onDragBegin={() => setTimeout(() => setDragFrom(size), 0)}
                onDragEnd={onClose}
              />
              {searching && (
                <div className="flex gap-1">
                  <button className="btn btn-sm px-1.5" onClick={() => take(c.iid, "hand")}>To hand</button>
                  <button className="btn btn-sm px-1.5" onClick={() => take(c.iid, "battlefield")}>To battlefield</button>
                </div>
              )}
            </div>
          ))}
          {!cards.length && <p className="text-sm text-muted">{filter ? "No matches." : "Empty."}</p>}
        </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Scry and surveil
// ---------------------------------------------------------------------------

type LookChoice = "top" | "bottom" | "graveyard";

function LookModal({ kind, count, ctx, onClose }: { kind: "scry" | "surveil"; count: number; ctx: Ctx; onClose: () => void }) {
  const initial = ctx.state.zones.library.slice(0, count);
  // `order` is the top-to-bottom order for cards kept on top.
  const [order, setOrder] = useState<string[]>(initial);
  const [choice, setChoice] = useState<Record<string, LookChoice>>({});
  const pick = (iid: string) => choice[iid] ?? "top";
  const move = (iid: string, dir: -1 | 1) =>
    setOrder((o) => {
      const i = o.indexOf(iid);
      const j = i + dir;
      if (j < 0 || j >= o.length) return o;
      const next = [...o];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const options: LookChoice[] = kind === "surveil" ? ["top", "bottom", "graveyard"] : ["top", "bottom"];
  const label = { top: "Top", bottom: "Bottom", graveyard: "Graveyard" } as const;
  const confirm = () => {
    ctx.dispatch({
      type: "look",
      kind,
      top: order.filter((i) => pick(i) === "top"),
      bottom: order.filter((i) => pick(i) === "bottom"),
      graveyard: order.filter((i) => pick(i) === "graveyard"),
    });
    onClose();
  };
  const titleId = useTitleId();
  return (
    <Modal onClose={onClose} labelledBy={titleId} className="card max-h-[85vh] w-full max-w-5xl overflow-auto p-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 id={titleId} className="title-section">{kind === "scry" ? "Scry" : "Surveil"} {initial.length}</h2>
          <div className="flex gap-2">
            <button className="btn btn-sm btn-primary" onClick={confirm}>Done</button>
            <button className="btn btn-sm" onClick={onClose}>Cancel</button>
          </div>
        </div>
        <p className="mb-3 text-xs text-muted">
          Choose where each card goes. Cards kept on top go back in the order shown, leftmost first. Use the arrows to reorder.
        </p>
        <div className="flex flex-wrap gap-3">
          {order.map((iid, i) => {
            const c = ctx.state.cards[iid];
            const dest = pick(iid);
            return (
              <div key={iid} className="flex flex-col items-center gap-1">
                <CardView card={c} ctx={ctx} size="md" draggable={false} showMenu={false} />
                <div className="flex gap-1">
                  {options.map((o) => (
                    <button
                      key={o}
                      className={`btn btn-sm px-1.5 ${dest === o ? "btn-primary" : ""}`}
                      aria-pressed={dest === o}
                      onClick={() => setChoice((m) => ({ ...m, [iid]: o }))}
                    >
                      {label[o]}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1">
                  <button className="btn btn-sm px-1.5" disabled={i === 0} onClick={() => move(iid, -1)} aria-label={`Move ${c.name} earlier`}>←</button>
                  <button className="btn btn-sm px-1.5" disabled={i === order.length - 1} onClick={() => move(iid, 1)} aria-label={`Move ${c.name} later`}>→</button>
                </div>
              </div>
            );
          })}
        </div>
    </Modal>
  );
}

function ManaPoolView({ ctx }: { ctx: Ctx }) {
  const { pool } = ctx.state;
  const total = MANA_COLORS.reduce((n, c) => n + pool[c], 0);
  return (
    <div className="card p-3">
      <div className="flex items-center justify-between">
        <h3 className="label">Mana pool</h3>
        <button className="btn btn-sm" disabled={!total} onClick={() => ctx.dispatch({ type: "empty-pool" })}>Empty</button>
      </div>
      <div className="grid grid-cols-6 gap-1 text-center text-xs">
        {MANA_COLORS.map((c) => (
          <div key={c}>
            <div className="font-semibold">{c}</div>
            <button className="btn btn-sm w-full px-0" aria-label={`Add ${c} mana`} onClick={() => ctx.dispatch({ type: "pool", color: c, delta: 1 })}>+</button>
            <div className="py-0.5 tabular-nums">{pool[c]}</div>
            <button className="btn btn-sm w-full px-0" aria-label={`Remove ${c} mana`} disabled={!pool[c]} onClick={() => ctx.dispatch({ type: "pool", color: c, delta: -1 })}>−</button>
          </div>
        ))}
      </div>
      <p className="mt-1 text-xs text-faint">Empties when the next turn starts.</p>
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
        battlefield: state.zones.battlefield
          .map((i) => state.cards[i])
          .filter((c) => !c.isToken)
          .map((c) => ({ name: c.name, tapped: c.tapped, plusCounters: c.plusCounters, counters: c.counters })),
        tokens: groupTokens(state).map((g) => ({
          name: g.sample.name,
          typeLine: g.sample.typeLine ?? "Token",
          power: g.sample.power,
          toughness: g.sample.toughness,
          count: g.iids.length,
          tapped: g.tapped,
          plusCounters: g.sample.plusCounters,
          counters: g.sample.counters,
        })),
        graveyard: names("graveyard"),
        command: state.zones.command.map((i) => ({ name: state.cards[i].name, tax: commanderTax(state, i) })),
        libraryCount: state.zones.library.length,
        question: question || undefined,
      });
      refreshAiUsage();
      if (result.ok) setAdvice(result.data);
      else setError(result.error);
    });

  return (
    <div className="card p-3 text-sm">
      <div className="flex items-center justify-between">
        <h3 className="title-section">AI coach</h3>
        <button className="btn btn-sm btn-primary" disabled={pending} onClick={ask}>
          {pending ? "Thinking…" : state.phase === "playing" ? "What should I do?" : "Keep or mull?"}
        </button>
      </div>
      <input
        className="input mt-2 py-1 text-xs"
        aria-label="Optional question for the coach"
        placeholder="Optional question, e.g. 'Should I hold the wrath?'"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && ask()}
      />
      <AiUsageNote className="mt-2 text-xs text-muted" />
      {error && <p className="mt-2 text-xs text-danger" role="alert">{error}</p>}
      <div aria-live="polite">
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
    </div>
  );
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

/** `deckId` is null on the public share page: no End game save and no AI coach. */
export function GoldfishTable({ deckId, deckName, entries }: { deckId: string | null; deckName: string; entries: DeckEntry[] }) {
  const [settings, setSettings] = useState<GoldfishSettings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<GameState[]>([]);
  const [hover, setHover] = useState<CardInstance | null>(null);
  const [modal, setModal] = useState<{ zone: Zone } | null>(null);
  const [look, setLook] = useState<{ kind: "scry" | "surveil"; count: number } | null>(null);
  const [lookCount, setLookCount] = useState(1);
  const [tokenModal, setTokenModal] = useState(false);
  const [tab, setTab] = useState<SideTab>("zones");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, saveGame] = useTransition();
  const state = history.at(-1);

  const byOracle = useMemo(() => new Map(entries.map((e) => [e.oracleId, e])), [entries]);
  const producesMana = useCallback((oracleId: string) => (byOracle.get(oracleId)?.producedMana.length ?? 0) > 0, [byOracle]);

  const dispatch = useCallback((a: Action) => setHistory((h) => [...h.slice(-199), reduce(h.at(-1)!, a)]), []);
  const undo = useCallback(() => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h)), []);
  const start = () => {
    setNotice(null);
    setHistory([newGame(entries, Math.floor(Math.random() * 2 ** 31), settings)]);
  };
  const endGame = () => {
    const summary = state && summarizeGame(state);
    if (!summary || !deckId) return;
    setNotice(null);
    saveGame(async () => {
      const result = await saveGoldfishGameAction({ deckId, summary });
      if (result.ok) {
        setHistory([]);
        setNotice({ ok: true, text: "Game saved. Your stats are on the deck page." });
      } else {
        setNotice({ ok: false, text: result.error });
      }
    });
  };

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey) return;
      if (e.key === "n" && state.phase === "playing") dispatch({ type: "next-turn" });
      else if (e.key === "d") dispatch({ type: "draw" });
      else if (e.key === "u" || e.key === "z") undo();
      else if (e.key === "Escape") {
        setModal(null);
        setLook(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, dispatch, undo]);

  if (!state) {
    return (
      <div className="card mx-auto mt-10 max-w-md p-6">
        <h1 className="title-page">Goldfish: {deckName}</h1>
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
        {notice && <p className={`mt-4 text-sm ${notice.ok ? "text-muted" : "text-danger"}`} role="status">{notice.text}</p>}
        <button className="btn btn-primary mt-5 w-full" onClick={start}>Shuffle up</button>
      </div>
    );
  }

  const ctx: Ctx = { state, dispatch, entry: (c) => byOracle.get(c.oracleId), setHover };
  const cards = (z: Zone) => state.zones[z].map((i) => state.cards[i]);
  const battlefield = cards("battlefield");
  const lands = battlefield.filter((c) => c.isLand);
  const permanents = battlefield.filter((c) => !c.isLand && !c.isToken);
  const tokenGroups = groupTokens(state);
  const tokenTotal = tokenGroups.reduce((n, g) => n + g.iids.length, 0);
  const hoverEntry = hover ? byOracle.get(hover.oracleId) : null;
  const topOf = (z: Zone) => cards(z).at(-1);
  const sideTabs = (["zones", "coach", "log"] as const).filter((t) => t !== "coach" || deckId);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-3">
        {/* Status bar */}
        <div className="card flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 text-sm">
          <span className="font-semibold">{state.phase === "playing" ? `Turn ${state.turn}` : "Opening hand"}</span>
          <span className="flex items-center gap-1">
            Life
            <button className="btn btn-sm px-1.5" aria-label="Lose 1 life" onClick={() => dispatch({ type: "life", delta: -1 })}>−</button>
            <span className="w-7 text-center font-semibold tabular-nums">{state.life}</span>
            <button className="btn btn-sm px-1.5" aria-label="Gain 1 life" onClick={() => dispatch({ type: "life", delta: 1 })}>+</button>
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
            {deckId && state.phase === "playing" && (
              <button className="btn btn-sm btn-primary" disabled={saving} onClick={endGame} title="Save this game to your deck's stats">
                {saving ? "Saving…" : "End game"}
              </button>
            )}
            <button className="btn btn-sm" onClick={() => setHistory([])}>New game</button>
          </div>
        </div>

        {notice && !notice.ok && <p className="text-sm text-danger" role="alert">{notice.text}</p>}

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
        <DropZone zone="battlefield" ctx={ctx} className="min-h-[420px] space-y-4 rounded-lg border border-border bg-felt p-4">
          <div>
            <h3 className="label">Permanents ({permanents.length})</h3>
            <div className="flex min-h-[150px] flex-wrap items-center gap-2">
              {permanents.map((c) => (
                <CardView key={c.iid} card={c} ctx={ctx} onClick={() => dispatch({ type: "toggle-tap", iid: c.iid })} clickHint="click to tap/untap" />
              ))}
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <h3 className="label">Tokens ({tokenTotal})</h3>
              <button className="btn btn-sm" onClick={() => setTokenModal(true)}>Create token</button>
            </div>
            <div className="flex min-h-[40px] flex-wrap items-start gap-2">
              {tokenGroups.map((g) => (
                <TokenGroupView key={g.key} group={g} ctx={ctx} />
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
        </DropZone>

        {/* Hand */}
        <DropZone zone="hand" ctx={ctx} className="card p-3">
          <h3 className="label">Hand ({state.zones.hand.length})</h3>
          <div className="flex min-h-[180px] flex-wrap gap-2 max-md:flex-nowrap max-md:overflow-x-auto max-md:pb-2" data-testid="hand">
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
        </DropZone>
      </div>

      {/* Sidebar */}
      <aside className="space-y-3">
        <div
          role="tablist"
          aria-label="Table panels"
          className="flex gap-1.5 md:hidden"
          onKeyDown={(e) => {
            const target = tabKeyTarget(e.key, sideTabs.indexOf(tab), sideTabs.length);
            if (target === null) return;
            e.preventDefault();
            setTab(sideTabs[target]);
            document.getElementById(`side-tab-${sideTabs[target]}`)?.focus();
          }}
        >
          {sideTabs.map((t) => (
            <button
              key={t}
              id={`side-tab-${t}`}
              role="tab"
              aria-selected={tab === t}
              aria-controls={`side-panel-${t}`}
              tabIndex={tab === t ? 0 : -1}
              className={`btn btn-sm flex-1 ${tab === t ? "btn-primary" : ""}`}
              onClick={() => setTab(t)}
            >
              {t === "zones" ? "Zones" : t === "coach" ? "Coach" : "Log"}
            </button>
          ))}
        </div>
        <div id="side-panel-zones" aria-labelledby="side-tab-zones" className={`space-y-3 ${tab === "zones" ? "" : "max-md:hidden"}`} role="tabpanel">
        <div className="card min-h-[180px] p-3 max-md:hidden">
          {hoverEntry?.imageNormal ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={hoverEntry.imageNormal} alt={hoverEntry.name} className="mx-auto w-full max-w-[260px] rounded-[4.75%]" />
          ) : (
            <p className="text-xs text-faint">Hover a card to preview it. Drag cards between zones, or use ⋯ on a card.</p>
          )}
        </div>

        <DropZone zone="command" ctx={ctx} className="card p-3">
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
        </DropZone>

        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          {(["library", "graveyard", "exile"] as const).map((z) => {
            const top = z === "library" ? undefined : topOf(z);
            const img = top && byOracle.get(top.oracleId)?.imageNormal;
            const dragIid = z === "library" ? state.zones.library[0] : top?.iid;
            return (
              <DropZone key={z} zone={z} ctx={ctx} className="rounded-lg">
              {/* Dragging a pile moves its top card (the library's top is its first card). */}
              <div
                role="button"
                tabIndex={0}
                aria-label={`${z[0].toUpperCase() + z.slice(1)}, ${state.zones[z].length} cards. Open to view`}
                className="card w-full cursor-pointer overflow-hidden p-2 hover:border-accent"
                title={dragIid ? `Drag to move the top card of the ${z}` : undefined}
                draggable={!!dragIid}
                onDragStart={(e) => {
                  if (!dragIid) return;
                  e.dataTransfer.setData(DRAG_TYPE, dragIid);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onClick={() => setModal({ zone: z })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setModal({ zone: z });
                  }
                }}
              >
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
              </div>
              {dragIid && <PileMenu zone={z} iid={dragIid} ctx={ctx} />}
              </DropZone>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button className="btn btn-sm" onClick={() => setModal({ zone: "library" })}>Search library</button>
          <button className="btn btn-sm" onClick={() => dispatch({ type: "mill", count: 1 })}>Mill 1</button>
          <button className="btn btn-sm" onClick={() => dispatch({ type: "shuffle" })}>Shuffle</button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <input
            type="number"
            min={1}
            max={MAX_LOOK}
            className="input w-16 py-1 text-sm"
            value={lookCount}
            onChange={(e) => setLookCount(Number(e.target.value))}
            aria-label="Number of cards to look at"
          />
          {(["scry", "surveil"] as const).map((kind) => (
            <button
              key={kind}
              className="btn btn-sm"
              disabled={!state.zones.library.length}
              onClick={() =>
                setLook({
                  kind,
                  count: Math.min(MAX_LOOK, Math.max(1, Math.floor(lookCount) || 1), state.zones.library.length),
                })
              }
            >
              {kind === "scry" ? "Scry" : "Surveil"}
            </button>
          ))}
        </div>
        <ManaPoolView ctx={ctx} />
        </div>

        {deckId && (
          <div id="side-panel-coach" aria-labelledby="side-tab-coach" className={tab === "coach" ? "" : "max-md:hidden"} role="tabpanel">
            <Coach deckId={deckId} state={state} />
          </div>
        )}

        <div id="side-panel-log" aria-labelledby="side-tab-log" className={`space-y-3 ${tab === "log" ? "" : "max-md:hidden"}`} role="tabpanel">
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
        </div>
      </aside>

      {tokenModal && <TokenModal ctx={ctx} onClose={() => setTokenModal(false)} />}
      {modal && <ZoneModal zone={modal.zone} ctx={ctx} onClose={() => setModal(null)} />}
      {look && <LookModal kind={look.kind} count={look.count} ctx={ctx} onClose={() => setLook(null)} />}
    </div>
  );
}
