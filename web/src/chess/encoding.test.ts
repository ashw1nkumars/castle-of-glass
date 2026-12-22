import { describe, expect, it } from "vitest";
import fixtures from "../fixtures/encoding.json";
import { encodeFen, policyIndex, squareIndex, squareName } from "./encoding";

describe("encoding matches the Python implementation", () => {
  for (const p of fixtures.positions) {
    it(`encodes ${p.fen}`, () => {
      expect(encodeFen(p.fen)).toEqual({ board: p.board, castle: p.castle, ep: p.ep });
    });
  }
  for (const m of fixtures.moves) {
    it(`indexes ${m.uci} in ${m.fen}`, () => {
      const white = m.fen.split(" ")[1] === "w";
      let to = m.uci.slice(2, 4);
      const board = encodeFen(m.fen).board;
      const from = m.uci.slice(0, 2);
      const mover = (s: number) => (white ? s : s ^ 56);
      // king-takes-own-rook is written as the king's two-square step
      if (board[mover(squareIndex(from))] === 6 && board[mover(squareIndex(to))] === 4) {
        const f = squareIndex(from);
        to = squareName(squareIndex(to) > f ? f + 2 : f - 2);
      }
      expect(policyIndex(from, to, white)).toBe(m.index);
    });
  }
});

describe("squares", () => {
  it("round trips", () => {
    for (let i = 0; i < 64; i++) expect(squareIndex(squareName(i))).toBe(i);
  });
});
