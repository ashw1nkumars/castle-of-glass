import { describe, expect, it } from "vitest";
import { clampOffset, settle, snapOffsets } from "./sheet";

describe("sheet snapping", () => {
  const offsets = snapOffsets(420, 140);
  it("computes the peek offset from heights", () => {
    expect(offsets).toEqual({ half: 0, peek: 280 });
  });
  it("snaps to the nearest resting place when slow", () => {
    expect(settle(100, 0, offsets)).toBe("half");
    expect(settle(200, 0.1, offsets)).toBe("peek");
  });
  it("follows a fast flick", () => {
    expect(settle(250, -1, offsets)).toBe("half");
    expect(settle(30, 1, offsets)).toBe("peek");
  });
  it("clamps drags to the range", () => {
    expect(clampOffset(-50, offsets)).toBe(0);
    expect(clampOffset(999, offsets)).toBe(280);
  });
});
