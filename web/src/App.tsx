import type { Square } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { attentionFromSquare, MEAN_HEADS, normalise } from "./attention";
import { rankMoves } from "./chess/policy";
import { loadEngine, type Engine } from "./engine";
import { capturedPieces, gameStatus, parseMoves, replay, type MoveInput, type PieceState } from "./game";
import { modelAvailable } from "./model";
import type { Highlights } from "./scene/Board";
import { Banner, Chip, GamePanel, ModelError, NoModelCard, Sheet, ThinkPanel, WinTube, type OverlayKey } from "./Panels";
import { useMediaQuery, MOBILE_QUERY } from "./hooks";
import { GithubIcon, type OrbState } from "./ui";
import { AttentionHeat, Arrows, type LabelTarget } from "./scene/Overlays";
import { Scene } from "./scene/Scene";
import { usePrediction } from "./usePrediction";

type ModelState = "checking" | "missing" | "loading" | "ready" | "error";

export function App() {
  const [moves, setMoves] = useState<MoveInput[]>(() => parseMoves(new URLSearchParams(window.location.search).get("moves")));
  const [humanColor, setHumanColor] = useState<"w" | "b">("w");
  const [selected, setSelected] = useState<Square | null>(null);
  const [modelState, setModelState] = useState<ModelState>("checking");
  const [engine, setEngine] = useState<Engine | null>(null);
  const [hover, setHover] = useState<Square | null>(null);
  const [overlays, setOverlays] = useState({ candidates: true, attention: true, win: true });
  const [attn, setAttn] = useState({ layer: 5, head: MEAN_HEADS });
  const [explain, setExplain] = useState<OverlayKey>("candidates");
  const [flipped, setFlipped] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const mobile = useMediaQuery(MOBILE_QUERY);
  const app = useRef<HTMLDivElement>(null);
  const labelTarget = useRef<LabelTarget | null>(null);
  const showArrows = overlays.candidates;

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
  const ranked = useMemo(() => (prediction && !status.over ? rankMoves(game.chess, prediction.policy) : []), [prediction, game.chess, status.over]);

  // The model answers as soon as its prediction for the position is ready.
  useEffect(() => {
    if (!thinking || ranked.length === 0) return;
    const best = ranked[0];
    // a short pause so the overlays for this position are visible before the reply
    const timer = setTimeout(() => play({ from: best.from, to: best.to, promotion: best.promotion }), 700);
    return () => clearTimeout(timer);
  }, [thinking, ranked, play]);

  const whiteWin = status.over
    ? game.chess.isCheckmate()
      ? turn === "w"
        ? 0
        : 1
      : 0.5
    : prediction
      ? turn === "w"
        ? prediction.value
        : 1 - prediction.value
      : null;
  const heat = useMemo(() => {
    if (!prediction || !overlays.attention || !hover) return null;
    const layer = Math.min(attn.layer, prediction.layers - 1);
    return normalise(attentionFromSquare(prediction, layer, attn.head, hover, turn === "w"));
  }, [prediction, attn, overlays.attention, hover, turn]);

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

  const newGame = () => {
    setHumanColor(flipped ? "b" : "w");
    setMoves([]);
    setSelected(null);
  };

  const undo = () => setMoves((m) => m.slice(0, hotSeat ? -1 : -2));

  const setBounds = useCallback((b: { right: number; top: number; height: number }) => {
    const style = app.current?.style;
    if (!style) return;
    style.setProperty("--tube-x", `${b.right}px`);
    style.setProperty("--tube-top", `${b.top}px`);
    style.setProperty("--tube-h", `${b.height}px`);
  }, []);

  const toggle = (key: OverlayKey, on: boolean) => {
    setOverlays((o) => ({ ...o, [key]: on }));
    if (on) setExplain(key);
  };

  const ready = modelState === "ready";
  const orb: OrbState = modelState === "checking" || modelState === "loading" ? "loading" : ready ? (thinking ? "thinking" : "idle") : "off";
  const side = turn === "w" ? "white" : "black";
  const label =
    orb === "loading" ? "loading model" : status.over ? "game over" : ready ? (thinking ? "thinking" : "your move") : `${side} to move`;
  const chip =
    orb === "loading"
      ? { text: "loading model", tone: "live" as const }
      : ready
        ? { text: "1.04M params \u00b7 no search", tone: undefined }
        : modelState === "error"
          ? { text: "model failed to load", tone: "warn" as const }
          : { text: "no model file", tone: "warn" as const };
  const card = !dismissed && (modelState === "missing" || modelState === "error");

  const think = (
    <ThinkPanel
      orb={orb}
      label={label}
      hasModel={ready}
      candidates={overlays.candidates}
      attention={overlays.attention}
      win={overlays.win}
      onToggle={toggle}
      explain={explain}
      layers={prediction?.layers ?? 6}
      heads={prediction?.heads ?? 8}
      layer={attn.layer}
      head={attn.head}
      onLayer={(layer) => {
        setAttn((a) => ({ ...a, layer }));
        setExplain("attention");
      }}
      onHead={(head) => {
        setAttn((a) => ({ ...a, head }));
        setExplain("attention");
      }}
      ranked={ranked}
      over={status.over}
    />
  );
  const gameProps = {
    history: game.history,
    captured: capturedPieces(game.history),
    canUndo: moves.length > 0 && !thinking,
    onNew: newGame,
    onFlip: () => setFlipped((f) => !f),
    onUndo: undo,
  };
  const tube = <WinTube whiteWin={whiteWin} vertical={!mobile} visible={overlays.win && ready} />;

  return (
    <div className="app" ref={app} data-mobile={mobile}>
      <div className="stage">
        <Scene
          pieces={game.pieces}
          highlights={highlights}
          flipped={flipped}
          mobile={mobile}
          onBounds={setBounds}
          labelTarget={labelTarget}
          onSquare={onSquare}
          onHover={setHover}
          onPieceDown={onPieceDown}
          onDrop={(from, to) => tryMove(from, to)}
        >
          {heat && <AttentionHeat values={heat} query={hover} />}
          {showArrows && <Arrows moves={ranked.slice(0, 4).filter((m) => m.prob >= 0.02)} target={labelTarget} />}
        </Scene>
      </div>
      {card && <div className="dim" aria-hidden="true" />}
      <header className="topbar">
        <h1 className="wordmark">castle of glass</h1>
        <div className="topbar-right">
          <Chip tone={chip.tone}>{chip.text}</Chip>
          <a className="icon-link" href="https://github.com/ashw1nkumars/castle-of-glass" aria-label="castle of glass on GitHub" target="_blank" rel="noreferrer">
            <GithubIcon />
          </a>
        </div>
      </header>
      {status.over && <Banner text={status.text} onNew={newGame} />}
      {card && (modelState === "error" ? <ModelError onDismiss={() => setDismissed(true)} /> : <NoModelCard onDismiss={() => setDismissed(true)} />)}
      {mobile ? (
        <Sheet
          summary={label}
          orb={orb}
          tubeSlot={tube}
          think={think}
          game={{
            moves: <GamePanel {...gameProps} part="moves" />,
            controls: <GamePanel {...gameProps} part="controls" />,
          }}
        />
      ) : (
        <>
          <aside className="panel panel-left glass" aria-label="see it think">
            <div className="panel-title">see it think</div>
            {think}
          </aside>
          <aside className="panel panel-right glass" aria-label="game">
            <GamePanel {...gameProps} />
          </aside>
          {tube}
        </>
      )}
    </div>
  );
}
