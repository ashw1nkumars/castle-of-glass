import { squareIndex, toMoverSquare } from "./chess/encoding";

export interface AttentionData {
  attention: Float32Array; // [layers, heads, 64, 64] in the mover's frame
  layers: number;
  heads: number;
}

export const MEAN_HEADS = -1;

/**
 * How strongly the token on `query` attends to every square, indexed by real board
 * square (a1 = 0 ... h8 = 63). `head = MEAN_HEADS` averages the heads of the layer.
 */
export function attentionFromSquare(
  data: AttentionData,
  layer: number,
  head: number,
  query: string,
  whiteToMove: boolean,
): Float32Array {
  const q = toMoverSquare(squareIndex(query), whiteToMove);
  const out = new Float32Array(64);
  const heads = head === MEAN_HEADS ? [...Array(data.heads).keys()] : [head];
  for (const h of heads) {
    const base = ((layer * data.heads + h) * 64 + q) * 64;
    for (let k = 0; k < 64; k++) {
      out[toMoverSquare(k, whiteToMove)] += data.attention[base + k] / heads.length;
    }
  }
  return out;
}

/** Rescale to 0..1 between the smallest and largest value (all zeros if they are equal). */
export function normalise(values: Float32Array): Float32Array {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  if (hi - lo < 1e-9) return new Float32Array(values.length);
  return values.map((v) => (v - lo) / (hi - lo));
}
