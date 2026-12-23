// Mirror of castle/encoding.py: positions are shown from the side to move.
const CODES: Record<string, number> = {};
"PNBRQK".split("").forEach((c, i) => (CODES[c] = i + 1));
"pnbrqk".split("").forEach((c, i) => (CODES[c] = i + 7));
const SWAPPED: Record<string, number> = {};
"PNBRQK".split("").forEach((c, i) => (SWAPPED[c] = i + 7));
"pnbrqk".split("").forEach((c, i) => (SWAPPED[c] = i + 1));

const CASTLE_WHITE: Record<string, number> = { K: 1, Q: 2, k: 4, q: 8 };
const CASTLE_BLACK: Record<string, number> = { k: 1, q: 2, K: 4, Q: 8 };

export interface Encoded {
  board: number[]; // 64 codes, mover's view
  castle: number;
  ep: number;
}

export function encodeFen(fen: string): Encoded {
  const [placement, side, castling, ep] = fen.split(" ");
  const white = side === "w";
  const table = white ? CODES : SWAPPED;
  const board = new Array<number>(64).fill(0);
  placement.split("/").forEach((row, i) => {
    const rank = white ? 7 - i : i;
    let file = 0;
    for (const ch of row) {
      if (ch >= "1" && ch <= "8") file += Number(ch);
      else board[rank * 8 + file++] = table[ch];
    }
  });
  let castle = 0;
  if (castling !== "-") {
    const map = white ? CASTLE_WHITE : CASTLE_BLACK;
    for (const ch of castling) castle |= map[ch];
  }
  return { board, castle, ep: ep === "-" ? 0 : "abcdefgh".indexOf(ep[0]) + 1 };
}

export function squareIndex(name: string): number {
  return "abcdefgh".indexOf(name[0]) + 8 * (Number(name[1]) - 1);
}

export function squareName(index: number): string {
  return "abcdefgh"[index & 7] + String((index >> 3) + 1);
}

/** Map between real-board squares and the mover's frame (a vertical flip for black). */
export function toMoverSquare(index: number, whiteToMove: boolean): number {
  return whiteToMove ? index : index ^ 56;
}

export function policyIndex(from: string, to: string, whiteToMove: boolean): number {
  return toMoverSquare(squareIndex(from), whiteToMove) * 64 + toMoverSquare(squareIndex(to), whiteToMove);
}
