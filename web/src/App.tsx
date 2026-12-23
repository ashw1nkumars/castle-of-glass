import type { Square } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { rankMoves } from "./chess/policy";
import { loadEngine, type Engine } from "./engine";
import { gameStatus, replay, type MoveInput, type PieceState } from "./game";
import { modelAvailable } from "./model";
import type { Highlights } from "./scene/Board";
import { Scene } from "./scene/Scene";

type ModelState = "checking" | "missing" | "loading" | "ready" | "error";

export function App() {
  const [moves, setMoves] = useState<MoveInput[]>([]);
  const [humanColor, setHumanColor] = useState<"w" | "b">("w");
  const [selected, setSelected] = useState<Square | null>(null);
  const [modelState, setModelState] = useState<ModelState>("checking");
  const engine = useRef<Engine | null>(null);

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
        engine.current = await loadEngine();
        if (alive) setModelState("ready");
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

  // The model answers whenever it is its turn.
  useEffect(() => {
    if (modelState !== "ready" || status.over || turn === humanColor) return;
    let alive = true;
    const fen = game.chess.fen();
    engine.current!.predict(fen).then((pred) => {
      if (!alive) return;
      const best = rankMoves(game.chess, pred.policy)[0];
      if (best) play({ from: best.from, to: best.to, promotion: best.promotion });
    });
    return () => {
      alive = false;
    };
  }, [modelState, status.over, turn, humanColor, game.chess, play]);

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
          onPieceDown={onPieceDown}
          onDrop={(from, to) => tryMove(from, to)}
        />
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
          <button onClick={() => newGame("w")}>New game as white</button>
          <button onClick={() => newGame("b")}>New game as black</button>
          <button disabled={moves.length === 0 || thinking} onClick={() => setMoves((m) => m.slice(0, hotSeat ? -1 : -2))}>
            Take back
          </button>
        </section>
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
