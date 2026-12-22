import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { policyIndex } from "./encoding";
import { rankMoves } from "./policy";

describe("rankMoves", () => {
  it("prefers the move with the highest logit and sums to one", () => {
    const chess = new Chess();
    const logits = new Float32Array(4096);
    logits[policyIndex("e2", "e4", true)] = 5;
    const ranked = rankMoves(chess, logits);
    expect(ranked).toHaveLength(20);
    expect(`${ranked[0].from}${ranked[0].to}`).toBe("e2e4");
    expect(ranked.reduce((s, m) => s + m.prob, 0)).toBeCloseTo(1, 6);
  });

  it("reads black's logits in the mover's frame", () => {
    const chess = new Chess();
    chess.move("e4");
    const logits = new Float32Array(4096);
    logits[policyIndex("e7", "e5", false)] = 5;
    expect(policyIndex("e7", "e5", false)).toBe(12 * 64 + 28);
    expect(`${rankMoves(chess, logits)[0].from}${rankMoves(chess, logits)[0].to}`).toBe("e7e5");
  });

  it("keeps only queen promotions", () => {
    const chess = new Chess("7k/P7/8/8/8/8/8/K7 w - - 0 1");
    const promos = rankMoves(chess, new Float32Array(4096)).filter((m) => m.promotion);
    expect(promos.map((m) => m.promotion)).toEqual(["q"]);
  });
});
