import type { Square } from "chess.js";

export const FILES = "abcdefgh";

/** World position of a square centre: files along x, white's side toward +z. */
export function squareXZ(sq: string): [number, number] {
  const file = FILES.indexOf(sq[0]);
  const rank = Number(sq[1]) - 1;
  return [file - 3.5, 3.5 - rank];
}

export function squareAt(x: number, z: number): Square | null {
  const file = Math.round(x + 3.5);
  const rank = Math.round(3.5 - z);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}` as Square;
}

export const ALL_SQUARES: Square[] = Array.from({ length: 64 }, (_, i) => `${FILES[i & 7]}${(i >> 3) + 1}` as Square);
