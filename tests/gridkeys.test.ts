import { describe, expect, it } from "vitest";
import { SNAP_OFF, gridName, snapGrid, stepGrid, tripletGrid } from "../src/daw/gridkeys";

describe("grid keys", () => {
  it("narrows and widens within straight and triplet grids, stopping at the ends", () => {
    expect(stepGrid(1, true)).toBe(0.5);
    expect(stepGrid(0.5, true)).toBe(0.5);
    expect(stepGrid(1, false)).toBe(2);
    expect(stepGrid(4, false)).toBe(4);
    expect(stepGrid(2 / 3, true)).toBeCloseTo(1 / 3);
    expect(stepGrid(SNAP_OFF, true)).toBe(SNAP_OFF);
  });
  it("switches between straight and triplet", () => {
    expect(tripletGrid(1)).toBeCloseTo(2 / 3);
    expect(tripletGrid(2 / 3)).toBe(1);
    expect(tripletGrid(4)).toBeCloseTo(4 / 3);
    expect(tripletGrid(4 / 3)).toBe(2);
  });
  it("switches snapping off and back to the grid before", () => {
    expect(snapGrid(1, 1)).toBe(SNAP_OFF);
    expect(snapGrid(SNAP_OFF, 2 / 3)).toBeCloseTo(2 / 3);
    expect(gridName(SNAP_OFF)).toBe("off");
    expect(gridName(2 / 3)).toBe("1/16 triplet");
  });
});
