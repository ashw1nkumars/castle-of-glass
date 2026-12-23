/** Where the mobile bottom sheet rests after a drag. Offsets are px the sheet is pushed down. */
export type SheetSnap = "peek" | "half";

export function snapOffsets(sheetHeight: number, peekHeight: number): Record<SheetSnap, number> {
  return { half: 0, peek: Math.max(0, sheetHeight - peekHeight) };
}

/**
 * Choose the resting snap after a drag ends. A fast flick follows its direction;
 * otherwise the nearest snap wins.
 */
export function settle(offset: number, velocity: number, offsets: Record<SheetSnap, number>): SheetSnap {
  if (Math.abs(velocity) > 0.5) return velocity > 0 ? "peek" : "half";
  return Math.abs(offset - offsets.half) < Math.abs(offset - offsets.peek) ? "half" : "peek";
}

export function clampOffset(offset: number, offsets: Record<SheetSnap, number>): number {
  return Math.min(offsets.peek, Math.max(offsets.half, offset));
}
