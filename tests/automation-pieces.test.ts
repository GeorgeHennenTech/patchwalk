// Working on part of an automation line: copy, paste, cut, move, stretch, turn over.
import { describe, expect, it } from "vitest";
import { copyPiece, cutPiece, flipPiece, handChange, pastePiece, reversePiece, stretchPiece, valueAt, type AutoPoint } from "../src/daw/automation";
import { lineCommand } from "../src/ui/studio/lineedit";
import { addDevice, setDeviceParam } from "../src/daw/devices";

const line: AutoPoint[] = [{ at: 0, v: 0.2 }, { at: 16, v: 0.8, c: 0.5 }, { at: 32, v: 0.1 }, { at: 64, v: 1 }];
const rising = (p: AutoPoint[]) => p.every((x, i) => !i || x.at > p[i - 1]!.at);

describe("a piece of a line", () => {
  it("is cut at both ends and counts from its own start", () => {
    const p = copyPiece(line, 8, 40)!;
    expect(p.length).toBe(32); expect(p.points[0]!.at).toBe(0); expect(p.points[p.points.length - 1]!.at).toBe(32);
    for (const x of [0, 4, 8, 16, 24, 32]) expect(Math.abs(valueAt(p.points, x)! - valueAt(line, x + 8)!)).toBeLessThan(0.03);
    expect(copyPiece([], 0, 8)).toBeUndefined();
  });
  it("is put down somewhere else without touching the line around it", () => {
    const p = copyPiece(line, 8, 24)!, r = pastePiece(line, p, 70, 128);
    expect([r.from, r.to]).toEqual([70, 86]); expect(rising(r.points)).toBe(true);
    for (const x of [0, 10, 16, 32, 60]) expect(valueAt(r.points, x)).toBeCloseTo(valueAt(line, x)!, 2);
    expect(valueAt(r.points, 78)).toBeCloseTo(0.8, 2); expect(valueAt(r.points, 100)).toBeCloseTo(1, 2);
  });
  it("is moved back when it would run past the end, and stays inside 0 to 1 when lifted", () => {
    const p = copyPiece(line, 0, 32)!, r = pastePiece(line, p, 120, 128, 0.5);
    expect([r.from, r.to]).toEqual([96, 128]); expect(r.points.every((x) => x.v >= 0 && x.v <= 1 && x.at <= 128)).toBe(true);
    expect(pastePiece([], { length: 400, points: [{ at: 0, v: 0 }, { at: 400, v: 1 }] }, 0, 128).points.every((x) => x.at <= 128)).toBe(true);
  });
  it("can be taken out, or the whole line with it", () => {
    const p = cutPiece(line, 8, 40, 128); expect(p.some((x) => x.at === 16 || x.at === 32)).toBe(false); expect(valueAt(p, 0)).toBe(0.2); expect(valueAt(p, 64)).toBe(1);
    expect(cutPiece(line, 0, 64, 128)).toEqual([]);
  });
  it("stretches, with its ends kept and no two points on one step", () => {
    const p = copyPiece(line, 0, 64)!, long = stretchPiece(p, 128), short = stretchPiece(p, 2);
    expect(long.points.map((x) => x.at)).toEqual([0, 32, 64, 128]); expect(valueAt(long.points, 32)).toBe(0.8);
    expect(short.length).toBe(2); expect(rising(short.points)).toBe(true); expect(short.points[short.points.length - 1]!.v).toBe(1);
  });
  it("turns upside down and back to front, bends too", () => {
    const p = copyPiece(line, 0, 64)!, f = flipPiece(p), r = reversePiece(p);
    for (const x of [0, 10, 20, 28, 50, 64]) { expect(valueAt(f.points, x)).toBeCloseTo(1 - valueAt(p.points, x)!, 3); expect(valueAt(r.points, 64 - x)).toBeCloseTo(valueAt(p.points, x)!, 3); }
    expect(rising(r.points)).toBe(true);
  });
});

describe("what the menu and keys do to a selection", () => {
  it("copies from one line and pastes onto another", () => {
    const same = lineCommand("copy", line, { from: 0, to: 16 }, 128)!; expect(same.points).toBe(line);
    const r = lineCommand("paste", [{ at: 0, v: 0.5 }], { from: 32, to: 36 }, 128)!;
    expect(r.sel).toEqual({ from: 32, to: 48 }); expect(valueAt(r.points, 48)).toBeCloseTo(0.8, 2); expect(valueAt(r.points, 10)).toBeCloseTo(0.5, 2);
  });
  it("duplicates straight after, and refuses when there is no room", () => {
    expect(lineCommand("duplicate", line, { from: 0, to: 31 }, 128)!.sel).toEqual({ from: 32, to: 63 });
    expect(lineCommand("duplicate", line, { from: 90, to: 120 }, 128)).toBeUndefined();
  });
});

it("a knob changed by hand keeps the others as the song holds them, not as automation shows them", () => {
  const base = setDeviceParam(addDevice([], "delay"), addDevice([], "delay")[0]!.id, "mix", 20), id = base[0]!.id, keys = Object.keys(base[0]!.p).filter((k) => k !== "mix");
  const shown = setDeviceParam(base, id, "mix", 70), k = keys[0]!, next = shown.map((d) => ({ ...d, p: { ...d.p, [k]: -12345 } }));
  const out = handChange(base, shown, next)[0]!;
  expect(out.p.mix).toBe(base[0]!.p.mix); expect(out.p[k]).toBe(-12345);
});
