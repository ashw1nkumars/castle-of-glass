import type { Chess, Square } from "chess.js";
import { policyIndex } from "./encoding";

export interface RankedMove {
  from: Square;
  to: Square;
  san: string;
  promotion?: string;
  prob: number;
}

/**
 * Legal moves sorted by probability, renormalised over the legal set.
 * The policy head cannot tell promotions apart, so only queen promotions are kept.
 */
export function rankMoves(chess: Chess, logits: ArrayLike<number>): RankedMove[] {
  const white = chess.turn() === "w";
  const moves = chess
    .moves({ verbose: true })
    .filter((m) => !m.promotion || m.promotion === "q");
  if (moves.length === 0) return [];
  const scores = moves.map((m) => logits[policyIndex(m.from, m.to, white)]);
  const top = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - top));
  const sum = exps.reduce((a, b) => a + b, 0);
  return moves
    .map((m, i) => ({ from: m.from, to: m.to, san: m.san, promotion: m.promotion, prob: exps[i] / sum }))
    .sort((a, b) => b.prob - a.prob);
}
