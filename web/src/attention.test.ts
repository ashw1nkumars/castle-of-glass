import { describe, expect, it } from "vitest";
import { attentionFromSquare, MEAN_HEADS, normalise, type AttentionData } from "./attention";
import { squareIndex } from "./chess/encoding";

function data(): AttentionData {
  const layers = 2;
  const heads = 2;
  const attention = new Float32Array(layers * heads * 64 * 64);
  // layer 1, head 0: token e2 (mover index 12) attends only to e4 (mover index 28)
  attention[((1 * heads + 0) * 64 + 12) * 64 + 28] = 1;
  // layer 1, head 1: same token attends only to d4
  attention[((1 * heads + 1) * 64 + 12) * 64 + 27] = 1;
  return { attention, layers, heads };
}

describe("attentionFromSquare", () => {
  it("reads one head for white", () => {
    const out = attentionFromSquare(data(), 1, 0, "e2", true);
    expect(out[squareIndex("e4")]).toBe(1);
    expect(out.reduce((a, b) => a + b, 0)).toBe(1);
  });

  it("averages heads", () => {
    const out = attentionFromSquare(data(), 1, MEAN_HEADS, "e2", true);
    expect(out[squareIndex("e4")]).toBeCloseTo(0.5);
    expect(out[squareIndex("d4")]).toBeCloseTo(0.5);
  });

  it("maps the mover's frame back to real squares for black", () => {
    // Black's e7 is mover square e2 (index 12); black's e5 is mover e4 (index 28).
    const out = attentionFromSquare(data(), 1, 0, "e7", false);
    expect(out[squareIndex("e5")]).toBe(1);
  });
});

describe("normalise", () => {
  it("rescales between min and max and survives constant input", () => {
    expect(Array.from(normalise(new Float32Array([0, 2, 4])))).toEqual([0, 0.5, 1]);
    expect(Array.from(normalise(new Float32Array([2, 3, 4])))).toEqual([0, 0.5, 1]);
    expect(Array.from(normalise(new Float32Array(3).fill(0.3)))).toEqual([0, 0, 0]);
    expect(Array.from(normalise(new Float32Array(3)))).toEqual([0, 0, 0]);
  });
});
