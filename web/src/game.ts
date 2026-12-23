import { Chess, type Move, type Square } from "chess.js";

export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type Color = "w" | "b";

export interface PieceState {
  id: string;
  type: PieceType;
  color: Color;
  square: Square;
}

export interface MoveInput {
  from: Square;
  to: Square;
  promotion?: string;
}

export function initialPieces(): PieceState[] {
  const chess = new Chess();
  return chess
    .board()
    .flat()
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .map((p) => ({ id: `${p.color}${p.type}${p.square}`, type: p.type, color: p.color, square: p.square }));
}

/** Move bookkeeping so every piece keeps its identity (for animation). */
export function applyToPieces(pieces: PieceState[], move: Move): PieceState[] {
  const captureSquare = move.flags.includes("e")
    ? (`${move.to[0]}${move.from[1]}` as Square)
    : move.to;
  const next = pieces
    .filter((p) => !(move.captured && p.square === captureSquare))
    .map((p) => {
      if (p.square === move.from) {
        return { ...p, square: move.to, type: (move.promotion as PieceType | undefined) ?? p.type };
      }
      return p;
    });
  if (move.flags.includes("k") || move.flags.includes("q")) {
    const rank = move.from[1];
    const [rookFrom, rookTo] = move.flags.includes("k") ? ["h", "f"] : ["a", "d"];
    return next.map((p) => (p.square === `${rookFrom}${rank}` ? { ...p, square: `${rookTo}${rank}` as Square } : p));
  }
  return next;
}

export interface Replay {
  chess: Chess;
  pieces: PieceState[];
  history: Move[];
}

export function replay(moves: MoveInput[]): Replay {
  const chess = new Chess();
  let pieces = initialPieces();
  const history: Move[] = [];
  for (const m of moves) {
    const made = chess.move(m);
    history.push(made);
    pieces = applyToPieces(pieces, made);
  }
  return { chess, pieces, history };
}

export function gameStatus(chess: Chess): { over: boolean; text: string } {
  if (chess.isCheckmate()) return { over: true, text: `Checkmate, ${chess.turn() === "w" ? "black" : "white"} wins` };
  if (chess.isStalemate()) return { over: true, text: "Stalemate" };
  if (chess.isInsufficientMaterial()) return { over: true, text: "Draw, insufficient material" };
  if (chess.isThreefoldRepetition()) return { over: true, text: "Draw, repetition" };
  if (chess.isDraw()) return { over: true, text: "Draw" };
  return { over: false, text: chess.inCheck() ? "Check" : "" };
}

export interface Captured {
  /** Pieces White has taken (black pieces), most valuable first. */
  byWhite: PieceType[];
  /** Pieces Black has taken (white pieces), most valuable first. */
  byBlack: PieceType[];
}

const VALUE: Record<PieceType, number> = { q: 5, r: 4, b: 3, n: 2, p: 1, k: 0 };

export function capturedPieces(history: Move[]): Captured {
  const byWhite: PieceType[] = [];
  const byBlack: PieceType[] = [];
  for (const m of history) {
    if (!m.captured) continue;
    (m.color === "w" ? byWhite : byBlack).push(m.captured as PieceType);
  }
  const order = (a: PieceType, b: PieceType) => VALUE[b] - VALUE[a];
  return { byWhite: byWhite.sort(order), byBlack: byBlack.sort(order) };
}

/** Parse "e2e4,e7e5,e1g1" into legal moves; stops at the first move that is not legal. */
export function parseMoves(text: string | null): MoveInput[] {
  if (!text) return [];
  const chess = new Chess();
  const out: MoveInput[] = [];
  for (const part of text.split(",")) {
    const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(part.trim());
    if (!m) break;
    const input: MoveInput = { from: m[1] as Square, to: m[2] as Square, promotion: m[3] };
    try {
      chess.move(input);
    } catch {
      break;
    }
    out.push(input);
  }
  return out;
}
