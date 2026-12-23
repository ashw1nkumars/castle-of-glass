import { describe, expect, it } from "vitest";
import { capturedPieces, gameStatus, parseMoves, replay, type MoveInput } from "./game";

const at = (r: ReturnType<typeof replay>, sq: string) => r.pieces.find((p) => p.square === sq);

describe("replay keeps piece identities", () => {
  it("moves and captures", () => {
    const r = replay([
      { from: "e2", to: "e4" },
      { from: "d7", to: "d5" },
      { from: "e4", to: "d5" },
    ]);
    expect(at(r, "d5")?.id).toBe("wpe2");
    expect(r.pieces).toHaveLength(31);
  });

  it("en passant removes the passed pawn", () => {
    const r = replay([
      { from: "e2", to: "e4" },
      { from: "a7", to: "a6" },
      { from: "e4", to: "e5" },
      { from: "d7", to: "d5" },
      { from: "e5", to: "d6" },
    ]);
    expect(at(r, "d5")).toBeUndefined();
    expect(at(r, "d6")?.type).toBe("p");
    expect(r.pieces).toHaveLength(31);
  });

  it("castling moves the rook", () => {
    const r = replay([
      { from: "e2", to: "e4" },
      { from: "e7", to: "e5" },
      { from: "g1", to: "f3" },
      { from: "g8", to: "f6" },
      { from: "f1", to: "c4" },
      { from: "f8", to: "c5" },
      { from: "e1", to: "g1" },
    ]);
    expect(at(r, "f1")?.type).toBe("r");
    expect(at(r, "g1")?.type).toBe("k");
  });

  it("promotion changes the type and keeps the id", () => {
    const r = replay([
      { from: "a2", to: "a4" }, { from: "b7", to: "b5" },
      { from: "a4", to: "b5" }, { from: "a7", to: "a6" },
      { from: "b5", to: "a6" }, { from: "c8", to: "b7" },
      { from: "a6", to: "b7" }, { from: "g8", to: "f6" },
      { from: "b7", to: "a8", promotion: "q" },
    ]);
    expect(at(r, "a8")).toMatchObject({ type: "q", color: "w", id: "wpa2" });
  });
});

describe("gameStatus", () => {
  it("detects checkmate", () => {
    const r = replay([
      { from: "f2", to: "f3" }, { from: "e7", to: "e5" },
      { from: "g2", to: "g4" }, { from: "d8", to: "h4" },
    ]);
    expect(gameStatus(r.chess)).toEqual({ over: true, text: "Checkmate, black wins" });
  });
});

describe("capturedPieces", () => {
  it("lists captures by side, most valuable first", () => {
    const moves: MoveInput[] = [
      { from: "e2", to: "e4" },
      { from: "d7", to: "d5" },
      { from: "e4", to: "d5" },
      { from: "d8", to: "d5" },
      { from: "b1", to: "c3" },
      { from: "d5", to: "g2" },
    ];
    const { history } = replay(moves);
    const cap = capturedPieces(history);
    expect(cap.byWhite).toEqual(["p"]);
    expect(cap.byBlack).toEqual(["p", "p"]);
  });
  it("is empty without captures", () => {
    expect(capturedPieces(replay([{ from: "e2", to: "e4" }]).history)).toEqual({ byWhite: [], byBlack: [] });
  });
});

describe("parseMoves", () => {
  it("reads a comma separated game", () => {
    expect(parseMoves("f2f3,e7e5,g2g4,d8h4").length).toBe(4);
  });
  it("stops at the first illegal move", () => {
    expect(parseMoves("e2e4,e2e4,d7d5")).toEqual([{ from: "e2", to: "e4", promotion: undefined }]);
  });
  it("ignores junk and empty input", () => {
    expect(parseMoves(null)).toEqual([]);
    expect(parseMoves("nonsense")).toEqual([]);
  });
});
