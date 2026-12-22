import { describe, expect, it } from "vitest";
import { ALL_SQUARES, squareAt, squareXZ } from "./coords";

describe("coords", () => {
  it("maps squares to the world and back", () => {
    for (const sq of ALL_SQUARES) {
      const [x, z] = squareXZ(sq);
      expect(squareAt(x + 0.2, z - 0.2)).toBe(sq);
    }
  });
  it("puts white's side toward +z and a-file at -x", () => {
    expect(squareXZ("a1")).toEqual([-3.5, 3.5]);
    expect(squareXZ("h8")).toEqual([3.5, -3.5]);
  });
  it("returns null off the board", () => {
    expect(squareAt(5, 0)).toBeNull();
  });
});
