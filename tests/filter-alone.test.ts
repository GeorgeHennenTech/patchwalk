import { describe, expect, it } from "vitest";
import { filterResponseDb } from "../src/synth/filter";
import { INITIAL, type SynthState } from "../src/synth/params";

// Each filter's own panel draws that filter by itself: the other one switched off.
describe("one filter drawn by itself", () => {
  const both: SynthState = { ...INITIAL, filterOn: true, filterType: "low", cutoff: 1000, filter2On: true, filter2Type: "high", cutoff2: 200 };
  const one: SynthState = { ...both, filter2On: false };
  const two: SynthState = { ...both, filterOn: false, filterRoute: "series" };
  it("filter 1 alone keeps the lows that filter 2 removes", () => {
    expect(filterResponseDb(one, 40, null)).toBeGreaterThan(-1);
    expect(filterResponseDb(both, 40, null)).toBeLessThan(-12);
    expect(filterResponseDb(one, 8000, null)).toBeLessThan(-12);
  });
  it("filter 2 alone keeps the highs that filter 1 removes, and follows its own type", () => {
    expect(filterResponseDb(two, 8000, null)).toBeGreaterThan(-1);
    expect(filterResponseDb(two, 40, null)).toBeLessThan(-12);
    const asLow: SynthState = { ...two, filter2Type: "low" };
    expect(filterResponseDb(asLow, 40, null)).toBeGreaterThan(-1);
    expect(filterResponseDb(asLow, 8000, null)).toBeLessThan(-12);
  });
});
