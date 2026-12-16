// Recording over old automation, tidying a line, drawing by hand, and where an export has to move settings.
import { describe, expect, it } from "vitest";
import { SHAPES, drawShape, finishTake, followTake, movesBetween, newTake, paintLane, recordMoves, shapePoints, simplifyLane, splicePoints, thinPoints, valueAt, type AutoPoint } from "../src/daw/automation";
import { newSong, type Song } from "../src/daw/song";

const withLane = (points: AutoPoint[]): Song => { const s = newSong(); return { ...s, tracks: s.tracks.map((t, i) => (i === 0 ? { ...t, auto: [{ target: "level", points }] } : t)) }; };
const level = (s: Song, v: number): Song => ({ ...s, tracks: s.tracks.map((t, i) => (i === 0 ? { ...t, level: v } : t)) });
const pts = (s: Song) => s.tracks[0]!.auto[0]!.points;

describe("a pass of recording", () => {
  const old = [{ at: 0, v: 0 }, { at: 18, v: 1 }, { at: 22, v: 0 }, { at: 64, v: 1 }];
  it("replaces what it goes over and leaves the line on both sides as it was", () => {
    const start = withLane(old), take = newTake();
    let s = recordMoves(start, level(start, 30), 16, 128, take);
    s = recordMoves(s, level(s, 60), 17, 128, take);
    s = recordMoves(s, level(s, 20), 24, 128, take);
    s = finishTake(s, take, 26, 128);
    const p = pts(s);
    expect(p.some((x) => x.at === 18 && x.v === 1)).toBe(false);
    for (const x of [0, 5, 10, 15]) expect(valueAt(p, x)).toBeCloseTo(valueAt(old, x)!, 3);
    for (const x of [27, 40, 64, 100]) expect(valueAt(p, x)).toBeCloseTo(valueAt(old, x)!, 3);
    expect(valueAt(p, 16)).toBeCloseTo(0.3, 2); expect(valueAt(p, 17)).toBeCloseTo(0.6, 2);
    expect(valueAt(p, 22)).toBeCloseTo(0.6, 2);   // held still until it moved at 24
    expect(valueAt(p, 26)).toBeCloseTo(0.2, 2); expect(take.lanes.size).toBe(0);
  });
  it("keeps a bent line's shape up to the place the pass began", () => {
    const bend = [{ at: 0, v: 0, c: 0.6 }, { at: 32, v: 1 }], start = withLane(bend), take = newTake();
    const s = finishTake(recordMoves(start, level(start, 50), 20, 128, take), take, 20, 128);
    for (const x of [4, 8, 12, 16, 19]) expect(Math.abs(valueAt(pts(s), x)! - valueAt(bend, x)!)).toBeLessThan(0.03);
  });
  it("starts again when the loop goes round, over what the last time round wrote", () => {
    const start = withLane([]), take = newTake();
    let s = recordMoves(start, level(start, 80), 10, 128, take);
    s = followTake(s, take, 15, 128); s = followTake(s, take, 0, 128);
    expect(valueAt(pts(s), 12)).toBeCloseTo(0.8, 2);
    s = recordMoves(s, level(s, 10), 12, 128, take); s = finishTake(s, take, 13, 128);
    expect(valueAt(pts(s), 5)).toBeCloseTo(0.8, 2); expect(valueAt(pts(s), 12)).toBeCloseTo(0.1, 2); expect(valueAt(pts(s), 15)).toBeCloseTo(0.8, 2);
  });
  it("writes few points for a steady movement", () => {
    const take = newTake(); let s = withLane([]);
    for (let i = 0; i <= 40; i++) s = recordMoves(s, level(s, 10 + 2 * i), 8 + i, 128, take);
    expect(pts(finishTake(s, take, 48, 128))).toEqual([{ at: 8, v: 0.1 }, { at: 48, v: 0.9 }]);
  });
  it("says so when there is no lane left", () => {
    const s0 = newSong(), full: Song = { ...s0, tracks: s0.tracks.map((t, i) => (i === 0 ? { ...t, auto: Array.from({ length: 16 }, (_, k) => ({ target: `x${k}`, points: [] })) } : t)) }, take = newTake();
    recordMoves(full, level(full, 12), 4, 128, take); expect(take.full).toBe(true); expect(take.lanes.size).toBe(0);
  });
});

describe("tidying and drawing", () => {
  it("thins a line without moving it further than it may, and leaves bent pieces", () => {
    const wave = Array.from({ length: 65 }, (_, i) => ({ at: i, v: Number((0.5 + 0.5 * Math.sin(i / 8)).toFixed(4)) })), thin = thinPoints(wave, 0.02);
    expect(thin.length).toBeLessThan(25); for (const p of wave) expect(Math.abs(valueAt(thin, p.at)! - p.v)).toBeLessThan(0.0201);
    const bends = [{ at: 0, v: 0 }, { at: 4, v: 0.5, c: 0.5 }, { at: 8, v: 1 }]; expect(thinPoints(bends, 0.5)).toEqual(bends);
    const lanes = [{ target: "level", points: thin }]; expect(simplifyLane(lanes, 0, 0.001)).toBe(lanes);
  });
  it("draws flat steps on the grid, or follows the hand, and keeps the line around it", () => {
    const old = [{ at: 0, v: 0 }, { at: 64, v: 1 }], lanes = [{ target: "level", points: old }];
    const a = paintLane(lanes, 0, { at: 17, v: 0.2 }, { at: 25, v: 0.8 }, 4, 128); expect([a.from, a.to]).toEqual([16, 27]);
    const p = a.lanes[0]!.points; for (const [x, v] of [[16, 0.2], [19, 0.2], [20, 0.5], [23, 0.5], [24, 0.8], [27, 0.8]] as const) expect(valueAt(p, x)).toBeCloseTo(v, 3);
    for (const x of [0, 8, 15, 28, 50]) expect(valueAt(p, x)).toBeCloseTo(x / 64, 3);
    const free = paintLane([{ target: "level", points: [] }], 0, { at: 30, v: 1 }, { at: 20, v: 0 }, 1, 128); expect(free.lanes[0]!.points).toHaveLength(11); expect(valueAt(free.lanes[0]!.points, 25)).toBeCloseTo(0.5, 3);
    const end = paintLane([{ target: "level", points: [] }], 0, { at: 128, v: 1 }, { at: 128, v: 1 }, 4, 128); expect(end.from).toBe(124);
    expect(splicePoints([], [{ at: 3, v: 1 }], 3, 3)).toEqual([{ at: 3, v: 1 }]);
  });
  it("a stroke on an empty lane ends where the hand stopped", () => {
    let lanes = [{ target: "level", points: [] as AutoPoint[] }], at = { at: 3, v: 0.1 };
    for (let i = 1; i <= 20; i++) { const to = { at: 3 + i, v: 0.1 + i * 0.04 }; lanes = paintLane(lanes, 0, at, to, 1, 128, true).lanes; at = to; }
    const p = lanes[0]!.points; expect(p[0]).toEqual({ at: 3, v: 0.1 }); expect(p[p.length - 1]).toEqual({ at: 23, v: 0.9 }); expect(p).toHaveLength(21);
  });
  it("has the two new shapes, with no two points on one step even when short", () => {
    expect(shapePoints("Saw up", 0, 17)[0]).toEqual({ at: 0, v: 0 });
    for (const len of [8, 16, 64]) { const p = shapePoints("Attack and decay", 0, len); expect(new Set(p.map((x) => x.at)).size).toBe(p.length); expect(Math.max(...p.map((x) => x.v))).toBeGreaterThan(0.5); }
    for (const s of SHAPES) expect(drawShape([{ target: "level", points: [] }], 0, s, 0, 16, 128)[0]!.points.length).toBeGreaterThan(1);
  });
  it("knows where an export has settings to move", () => {
    const s = withLane([{ at: 16, v: 0 }, { at: 32, v: 1 }]);
    expect(movesBetween(s, 8, 9)).toBe(false); expect(movesBetween(s, 20, 21)).toBe(true); expect(movesBetween(s, 40, 41)).toBe(false);
  });
});
