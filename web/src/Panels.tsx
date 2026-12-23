import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { Move } from "chess.js";
import { MEAN_HEADS } from "./attention";
import type { RankedMove } from "./chess/policy";
import type { Captured, PieceType } from "./game";
import { clampOffset, settle, snapOffsets, type SheetSnap } from "./sheet";
import { ChevronIcon, Orb, Segmented, Switch, type OrbState } from "./ui";

export type OverlayKey = "candidates" | "attention" | "win";

const EXPLAIN: Record<OverlayKey, string> = {
  candidates: "Arrows mark the model's favourite moves. Thicker means likelier.",
  attention: "Hover a square to see which squares its token looks at.",
  win: "The tube is the model's chance of a White win, from one pass.",
};

export interface ThinkProps {
  orb: OrbState;
  label: string;
  hasModel: boolean;
  candidates: boolean;
  attention: boolean;
  win: boolean;
  onToggle: (key: OverlayKey, on: boolean) => void;
  explain: OverlayKey;
  layers: number;
  heads: number;
  layer: number;
  head: number;
  onLayer: (n: number) => void;
  onHead: (n: number) => void;
  ranked: RankedMove[];
  over: boolean;
}

export function ThinkPanel(p: ThinkProps) {
  const off = !p.hasModel;
  return (
    <div className="think">
      <div className="think-head" role="status" aria-live="polite">
        <Orb state={p.orb} />
        <span className="think-label">{p.label}</span>
      </div>
      <div className="group">
        <div className="group-label">overlays</div>
        <Switch label="candidate moves" checked={p.candidates && !off} disabled={off} onChange={(v) => p.onToggle("candidates", v)} />
        <Switch label="attention" checked={p.attention && !off} disabled={off} onChange={(v) => p.onToggle("attention", v)} />
        <Switch label="win probability" checked={p.win && !off} disabled={off} onChange={(v) => p.onToggle("win", v)} />
      </div>
      <div className="cands-slot" aria-live="polite">
        {p.hasModel && p.candidates && (
          <ul className="cands" aria-label="candidate moves">
            {p.ranked.slice(0, 3).map((m, i) => (
              <li key={m.san}>
                <span className="san">{m.san}</span>
                <span className="bar" aria-hidden="true">
                  <span className={i === 0 ? "fill top" : "fill"} style={{ transform: `scaleX(${Math.max(0.02, m.prob)})` }} />
                </span>
                <span className="pct">{(m.prob * 100).toFixed(m.prob < 0.1 ? 1 : 0)}%</span>
              </li>
            ))}
            {p.ranked.length === 0 && <li className="waiting">{p.over ? "game over" : "waiting for the model"}</li>}
          </ul>
        )}
      </div>
      <div className="group">
        <Segmented
          label="layer"
          value={p.layer}
          disabled={off || !p.attention}
          valueText={p.layer + 1}
          options={Array.from({ length: p.layers }, (_, i) => ({ value: i, label: String(i + 1) }))}
          onChange={p.onLayer}
        />
        <Segmented
          label="head"
          value={p.head}
          disabled={off || !p.attention}
          valueText={p.head === MEAN_HEADS ? "mean" : p.head + 1}
          options={[
            { value: MEAN_HEADS, label: "avg" },
            ...Array.from({ length: p.heads }, (_, i) => ({ value: i, label: String(i + 1) })),
          ]}
          onChange={p.onHead}
        />
      </div>
      <p className="explain">{off ? "Train or download a model to see its attention, moves and odds." : EXPLAIN[p.explain]}</p>
    </div>
  );
}

const PIECE_NAME: Record<PieceType, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

function CapturedRow({ captured }: { captured: Captured }) {
  const empty = captured.byWhite.length + captured.byBlack.length === 0;
  const chips = (list: PieceType[], tone: "light" | "dark") =>
    list.map((t, i) => (
      <span key={`${tone}${t}${i}`} className={`chip-piece ${tone}`} title={PIECE_NAME[t]}>
        {t.toUpperCase()}
      </span>
    ));
  return (
    <div className="captured" aria-label="captured pieces">
      <span className="group-label">captured</span>
      <div className="captured-row">
        {empty ? <span className="faint">none</span> : <>{chips(captured.byWhite, "dark")}{chips(captured.byBlack, "light")}</>}
      </div>
    </div>
  );
}

export interface GameProps {
  history: Move[];
  captured: Captured;
  canUndo: boolean;
  onNew: () => void;
  onFlip: () => void;
  onUndo: () => void;
  part?: "all" | "moves" | "controls";
}

export function GamePanel({ history, captured, canUndo, onNew, onFlip, onUndo, part = "all" }: GameProps) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history.length]);
  const rows: [Move, Move | undefined][] = [];
  for (let i = 0; i < history.length; i += 2) rows.push([history[i], history[i + 1]]);
  const lastIndex = history.length - 1;
  const showMoves = part !== "controls";
  const showControls = part !== "moves";
  return (
    <div className="game">
      {showMoves && (
        <>
      <div className="group-label">moves</div>
      <div className="movelist" ref={list} tabIndex={0} aria-label="move list">
        {rows.length === 0 && <p className="faint empty">no moves yet</p>}
        {rows.map(([w, b], i) => (
          <div key={i} className="move-row">
            <span className="num">{i + 1}</span>
            <span className={i * 2 === lastIndex ? "mv current" : "mv"}>{w.san}</span>
            <span className={i * 2 + 1 === lastIndex ? "mv current" : "mv"}>{b?.san ?? ""}</span>
          </div>
        ))}
      </div>
      <CapturedRow captured={captured} />
        </>
      )}
      {showControls && (
        <>
      <div className="buttons">
        <button type="button" className="btn" onClick={onNew}>
          New game
        </button>
        <button type="button" className="btn" onClick={onFlip}>
          Flip board
        </button>
        <button type="button" className="btn" disabled={!canUndo} onClick={onUndo}>
          Undo
        </button>
      </div>
      <p className="hint">Flip the board, then start a new game to play black.</p>
        </>
      )}
    </div>
  );
}

export function WinTube({ whiteWin, vertical, visible }: { whiteWin: number | null; vertical: boolean; visible: boolean }) {
  const pct = whiteWin === null ? 0.5 : whiteWin;
  const text = whiteWin === null ? "--" : `${Math.round(pct * 100)}%`;
  return (
    <div
      className={vertical ? "tube vertical" : "tube horizontal"}
      data-visible={visible}
      role="meter"
      aria-label="White win probability"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={whiteWin === null ? undefined : Math.round(pct * 100)}
      aria-hidden={!visible}
    >
      <span className="tube-num">
        <span className="tube-side">W</span> {text}
      </span>
      <span className="tube-body">
        <span className="tube-fill" style={{ transform: vertical ? `scaleY(${whiteWin === null ? 0 : pct})` : `scaleX(${whiteWin === null ? 0 : pct})` }} />
        <span className="tube-mid" />
      </span>
    </div>
  );
}

export function Chip({ children, tone }: { children: ReactNode; tone?: "live" | "warn" }) {
  return (
    <span className="chip" data-tone={tone}>
      {children}
    </span>
  );
}

export function Banner({ text, onNew }: { text: string; onNew: () => void }) {
  return (
    <div className="banner glass" role="status">
      <span className="banner-text">{text}</span>
      <button type="button" className="btn" onClick={onNew}>
        New game
      </button>
    </div>
  );
}

export function NoModelCard({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="nomodel glass" role="dialog" aria-labelledby="nomodel-title">
      <h2 id="nomodel-title">No trained model yet</h2>
      <p>
        Train one with <code>castle train</code>, then run <code>castle export</code> to write{" "}
        <code>web/public/model.onnx</code>. Reload the page and the model will play back.
      </p>
      <button type="button" className="btn" onClick={onDismiss} autoFocus>
        Play two humans
      </button>
    </div>
  );
}

export function ModelError({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="nomodel glass" role="alertdialog" aria-labelledby="err-title">
      <h2 id="err-title">The model could not be loaded</h2>
      <p>The file exists but failed to start in the browser. Check the console, or export it again with <code>castle export</code>.</p>
      <button type="button" className="btn" onClick={onDismiss} autoFocus>
        Play two humans
      </button>
    </div>
  );
}

export type SheetTab = "think" | "moves" | "game";

const PEEK = 232;

/** Mobile bottom sheet: one glass surface, three tabs, draggable between a peek and half height. */
export function Sheet({
  summary,
  orb,
  tubeSlot,
  think,
  game,
}: {
  summary: string;
  orb: OrbState;
  tubeSlot: ReactNode;
  think: ReactNode;
  game: { moves: ReactNode; controls: ReactNode };
}) {
  const [snap, setSnap] = useState<SheetSnap>("peek");
  const [tab, setTab] = useState<SheetTab>("think");
  const [drag, setDrag] = useState<number | null>(null);
  const el = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const gesture = useRef<{ startY: number; startOffset: number; lastY: number; lastT: number; v: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => setHeight(el.current?.offsetHeight ?? 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const offsets = snapOffsets(height, PEEK);
  const offset = drag ?? offsets[snap];

  const down = (e: ReactPointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { startY: e.clientY, startOffset: offsets[snap], lastY: e.clientY, lastT: performance.now(), v: 0 };
    setDrag(offsets[snap]);
  };
  const move = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const now = performance.now();
    g.v = (e.clientY - g.lastY) / Math.max(1, now - g.lastT);
    g.lastY = e.clientY;
    g.lastT = now;
    setDrag(clampOffset(g.startOffset + e.clientY - g.startY, offsets));
  };
  const up = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || drag === null) return;
    const moved = Math.abs(drag - g.startOffset);
    setSnap(moved < 4 ? (snap === "peek" ? "half" : "peek") : settle(drag, g.v, offsets));
    setDrag(null);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowUp") setSnap("half");
    else if (e.key === "ArrowDown") setSnap("peek");
  };

  const tabs: SheetTab[] = ["think", "moves", "game"];
  return (
    <div
      ref={el}
      className="sheet"
      data-dragging={drag !== null}
      style={{ transform: `translateY(${offset}px)` }}
    >
      <div className="sheet-tube">{tubeSlot}</div>
      <div className="sheet-surface glass">
        <button
          type="button"
          className="sheet-handle"
          aria-label={snap === "peek" ? "Expand panel" : "Collapse panel"}
          aria-expanded={snap === "half"}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={keys}
        >
          <span className="grip" aria-hidden="true" />
          <span className="sheet-chev" data-open={snap === "half"}>
            <ChevronIcon />
          </span>
        </button>
        <div className="sheet-summary">
          <Orb state={orb} size={24} />
          <span>{summary}</span>
        </div>
        <div className="tabs" role="tablist" aria-label="panels">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`pane-${t}`}
              className="tab"
              onClick={() => {
                setTab(t);
                setSnap("half");
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="sheet-body" role="tabpanel" id={`pane-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "think" && think}
          {tab === "moves" && game.moves}
          {tab === "game" && game.controls}
        </div>
      </div>
    </div>
  );
}
