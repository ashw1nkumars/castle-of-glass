import { useEffect, useState } from "react";
import type { Engine, Prediction } from "./engine";

/** Model output for the given position, or null while it is being computed. */
export function usePrediction(engine: Engine | null, fen: string): Prediction | null {
  const [result, setResult] = useState<{ fen: string; pred: Prediction } | null>(null);
  useEffect(() => {
    if (!engine) return;
    let alive = true;
    engine.predict(fen).then((pred) => alive && setResult({ fen, pred }));
    return () => {
      alive = false;
    };
  }, [engine, fen]);
  return result && result.fen === fen ? result.pred : null;
}
