import type { Square } from "chess.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { attentionFromSquare, MEAN_HEADS, normalise } from "./attention";
import { rankMoves } from "./chess/policy";
import { loadEngine, type Engine } from "./engine";
import { gameStatus, replay, type MoveInput, type PieceState } from "./game";
import { modelAvailable } from "./model";
import type { Highlights } from "./scene/Board";
import { AttentionControls, Candidates, MoveList, WinBar } from "./Panels";
import { AttentionHeat, Arrows } from "./scene/Overlays";
import { Scene } from "./scene/Scene";
import { usePrediction } from "./usePrediction";

type ModelState = "checking" | "missing" | "loading" | "ready" | "error";

export function App() {
  const [moves, setMoves] = useState<MoveInput[]>([]);
  const [humanColor, setHumanColor] = useState<"w" | "b">("w");
  const [selected, setSelected] = useState<Square | null>(null);
  const [modelState, setModelState] = useState<ModelState>("checking");
  const [engine, setEngine] = useState<Engine | null>(null);
  const [hover, setHover] = useState<Square | null>(null);
  const [showArrows, setShowArrows] = useState(true);
  const [attn, setAttn] = useState({ on: true, layer: 5, head: MEAN_HEADS });

  const game = useMemo(() => replay(moves), [moves]);
  const status = gameStatus(game.chess);
  const turn = game.chess.turn();
  const hotSeat = modelState !== "ready";
  const humanTurn = !status.over && (hotSeat || turn === humanColor);
  const thinking = modelState === "ready" && !status.over && turn !== humanColor;

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!(await modelAvailable())) return alive && setModelState("missing");
      setModelState("loading");
      try {
        const loaded = await loadEngine();
        if (alive) {
          setEngine(loaded);
          setModelState("ready");
        }
      } catch (err) {
        console.error(err);
        if (alive) setModelState("error");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const play = useCallback((m: MoveInput) => {
    setSelected(null);
    setMoves((prev) => [...prev, m]);
  }, []);

  const fen = game.chess.fen();
  const prediction = usePrediction(engine, fen);
  const ranked = useMemo(() => (prediction ? rankMoves(game.chess, prediction.policy) : []), [prediction, game.chess]);

  // The model answers as soon as its prediction for the position is ready.
  useEffect(() => {
    if (!thinking || ranked.length === 0) return;
    const best = ranked[0];
    // a short pause so the overlays for this position are visible before the reply
    const timer = setTimeout(() => play({ from: best.from, to: best.to, promotion: best.promotion }), 700);
    return () => clearTimeout(timer);
  }, [thinking, ranked, play]);

  const whiteWin = prediction ? (turn === "w" ? prediction.value : 1 - prediction.value) : null;
  const heat = useMemo(() => {
    if (!prediction || !attn.on || !hover) return null;
    const layer = Math.min(attn.layer, prediction.layers - 1);
    return normalise(attentionFromSquare(prediction, layer, attn.head, hover, turn === "w"));
  }, [prediction, attn, hover, turn]);

  const legalFrom = useMemo(() => (selected ? game.chess.moves({ square: selected, verbose: true }) : []), [selected, game.chess]);

  const tryMove = useCallback(
    (from: Square, to: Square) => {
      const legal = game.chess.moves({ square: from, verbose: true }).find((m) => m.to === to);
      if (!legal) return false;
      play({ from, to, promotion: legal.promotion ? "q" : undefined });
      return true;
    },
    [game.chess, play],
  );

  const onPieceDown = (piece: PieceState): boolean => {
    if (!humanTurn) return false;
    if (piece.color === turn) {
      setSelected(piece.square);
      return true;
    }
    if (selected && tryMove(selected, piece.square)) return false;
    return false;
  };

  const onSquare = (sq: Square) => {
    if (!humanTurn || !selected) return;
    if (sq === selected) return;
    if (!tryMove(selected, sq)) setSelected(null);
  };

  const highlights: Highlights = useMemo(() => {
    const last = game.history[game.history.length - 1];
    return {
      selected,
      targets: new Map(legalFrom.map((m) => [m.to, m.isCapture() || m.isEnPassant()])),
      lastMove: last ? [last.from, last.to] : null,
      check: game.chess.inCheck() ? (game.pieces.find((p) => p.type === "k" && p.color === turn)?.square ?? null) : null,
    };
  }, [selected, legalFrom, game, turn]);

  const newGame = (color: "w" | "b") => {
    setHumanColor(color);
    setMoves([]);
    setSelected(null);
  };

  return (
    <div className="app">
      <div className="stage">
        <Scene
          pieces={game.pieces}
          highlights={highlights}
          flipped={humanColor === "b"}
          onSquare={onSquare}
          onHover={setHover}
          onPieceDown={onPieceDown}
          onDrop={(from, to) => tryMove(from, to)}
        >
          {heat && <AttentionHeat values={heat} query={hover} />}
          {showArrows && <Arrows moves={ranked.slice(0, 4).filter((m) => m.prob >= 0.02)} />}
        </Scene>
      </div>
      <header className="title">
        <h1>castle of glass</h1>
        <p>a chess transformer that plays with no search</p>
      </header>
      <aside className="panel">
        <section>
          <h2>Status</h2>
          <p className="status">{status.over ? status.text : thinking ? "The model is thinking" : humanTurn ? `Your move${status.text ? `, ${status.text.toLowerCase()}` : ""}` : status.text || "..."}</p>
          <ModelNote state={modelState} />
        </section>
        <section className="buttons">
          <button onClick={() => newGame("w")}>Play white</button>
          <button onClick={() => newGame("b")}>Play black</button>
          <button disabled={moves.length === 0 || thinking} onClick={() => setMoves((m) => m.slice(0, hotSeat ? -1 : -2))}>
            Undo
          </button>
        </section>
        {modelState === "ready" && (
          <>
            <WinBar whiteWin={whiteWin} />
            <Candidates moves={ranked.slice(0, 5)} arrows={showArrows} onArrows={setShowArrows} />
            <AttentionControls
              layers={prediction?.layers ?? 6}
              heads={prediction?.heads ?? 8}
              layer={attn.layer}
              head={attn.head}
              on={attn.on}
              onChange={(n) => setAttn((a) => ({ ...a, ...n }))}
            />
          </>
        )}
        <MoveList history={game.history} />
      </aside>
    </div>
  );
}

function ModelNote({ state }: { state: ModelState }) {
  switch (state) {
    case "checking":
    case "loading":
      return <p className="note">Loading the model...</p>;
    case "missing":
      return (
        <p className="note warn">
          No trained model yet. You can still move both sides. Train one, then run{" "}
          <code>castle export --run runs/NAME</code> to create <code>web/public/model.onnx</code>.
        </p>
      );
    case "error":
      return <p className="note warn">The model file could not be loaded. See the console.</p>;
    default:
      return <p className="note">Model ready. Runs in your browser.</p>;
  }
}
