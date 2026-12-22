import { useEffect, useRef } from "react";
import type { Move } from "chess.js";
import { MEAN_HEADS } from "./attention";
import type { RankedMove } from "./chess/policy";

export function WinBar({ whiteWin }: { whiteWin: number | null }) {
  const pct = whiteWin === null ? 50 : whiteWin * 100;
  return (
    <section>
      <h2>Win probability</h2>
      <div className="winbar" aria-label="win probability">
        <div className="winbar-white" style={{ width: `${pct}%` }} />
      </div>
      <div className="winbar-labels">
        <span>white {whiteWin === null ? "--" : `${Math.round(pct)}%`}</span>
        <span>black {whiteWin === null ? "--" : `${Math.round(100 - pct)}%`}</span>
      </div>
    </section>
  );
}

export function Candidates({
  moves,
  arrows,
  onArrows,
}: {
  moves: RankedMove[];
  arrows: boolean;
  onArrows: (on: boolean) => void;
}) {
  return (
    <section>
      <h2>Candidate moves</h2>
      {moves.length === 0 ? (
        <p className="note">Waiting for the model.</p>
      ) : (
        <ul className="cands">
          {moves.map((m, i) => (
            <li key={m.san}>
              <span className="san">{m.san}</span>
              <span className="bar">
                <span className={i === 0 ? "fill top" : "fill"} style={{ width: `${Math.max(2, m.prob * 100)}%` }} />
              </span>
              <span className="pct">{(m.prob * 100).toFixed(m.prob < 0.1 ? 1 : 0)}%</span>
            </li>
          ))}
        </ul>
      )}
      <label className="check">
        <input type="checkbox" checked={arrows} onChange={(e) => onArrows(e.target.checked)} />
        Draw arrows on the board
      </label>
    </section>
  );
}

interface AttentionProps {
  layers: number;
  heads: number;
  layer: number;
  head: number;
  on: boolean;
  onChange: (next: { layer?: number; head?: number; on?: boolean }) => void;
}

export function AttentionControls({ layers, heads, layer, head, on, onChange }: AttentionProps) {
  return (
    <section>
      <h2>Attention</h2>
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => onChange({ on: e.target.checked })} />
        Show where a square looks
      </label>
      <div className={on ? "controls" : "controls off"}>
        <label>
          Layer {layer + 1}
          <input type="range" min={0} max={layers - 1} value={layer} onChange={(e) => onChange({ layer: Number(e.target.value) })} />
        </label>
        <label>
          Head {head === MEAN_HEADS ? "mean" : head + 1}
          <input type="range" min={-1} max={heads - 1} value={head} onChange={(e) => onChange({ head: Number(e.target.value) })} />
        </label>
      </div>
      <p className="note">Hover a square to see which squares its token attends to.</p>
    </section>
  );
}

export function MoveList({ history }: { history: Move[] }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [history.length]);
  const rows = [];
  for (let i = 0; i < history.length; i += 2) rows.push([history[i], history[i + 1]]);
  return (
    <section className="moves">
      <h2>Moves</h2>
      <div className="movelist">
        {rows.length === 0 && <p className="note">No moves yet.</p>}
        {rows.map(([w, b], i) => (
          <div key={i} className="row">
            <span className="num">{i + 1}.</span>
            <span>{w.san}</span>
            <span>{b?.san ?? ""}</span>
          </div>
        ))}
        <div ref={end} />
      </div>
    </section>
  );
}
