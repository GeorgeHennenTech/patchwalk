// Modulators: what each gives at a place in the song, how far it pushes a knob, and how a song keeps them.
import { describe, expect, it } from "vitest";
import { CURVE_STEPS, LFO_SHAPES, MAX_LINKS, MAX_MODS, addMod, followStep, hasMods, linkMod, linkValue, modValue, modulate, setMod, tidyMods, type Mod } from "../src/daw/modulate";
import { duplicateTrack, newSong, setMods, tidySong, type Song } from "../src/daw/song";

const lfo = (change: Partial<Mod> = {}): Mod => ({ ...addMod([], "lfo")[0]!, rate: 4, ...change });
const none = () => 0;
const withMod = (m: Mod): Song => { const s = newSong(); return setMods({ ...s, tracks: s.tracks.map((t, i) => (i ? t : { ...t, level: 50 })) }, s.tracks[0]!.id, [m]); };

describe("what a modulator gives", () => {
  it("every LFO shape stays between -1 and 1 and repeats, except the random ones", () => {
    LFO_SHAPES.forEach((name, shape) => { const m = lfo({ shape }); for (let x = 0; x < 64; x += 0.37) { const v = modValue(m, x); expect(Math.abs(v)).toBeLessThanOrEqual(1.0001); expect(modValue(m, x)).toBe(v); if (!name.startsWith("Random")) expect(modValue(m, x + 4)).toBeCloseTo(v, 6); } });
    expect(modValue(lfo(), 1)).toBeCloseTo(1, 6); expect(modValue(lfo({ phase: 0.5 }), 1)).toBeCloseTo(-1, 6);
  });
  it("random steps hold still for a turn and then change; the glide has no jumps", () => {
    const step = lfo({ shape: 5 }), glide = lfo({ shape: 6 }), seen = new Set<number>();
    for (let n = 0; n < 32; n++) { expect(modValue(step, n * 4 + 0.1)).toBe(modValue(step, n * 4 + 3.9)); seen.add(modValue(step, n * 4 + 1)); expect(Math.abs(modValue(glide, n * 4 - 0.001) - modValue(glide, n * 4 + 0.001))).toBeLessThan(0.01); }
    expect(seen.size).toBeGreaterThan(28);
  });
  it("a curve is read from its line", () => {
    const m = addMod([], "curve")[0]!; expect(modValue(m, 0)).toBe(1); expect(modValue(m, 8)).toBeCloseTo(0.5, 6); expect(modValue(m, 16)).toBe(1);
    expect(modValue({ ...m, points: [] }, 3)).toBe(0);
  });
  it("a follower rises fast, falls slowly, and never passes 1", () => {
    const m = { gain: 6, rise: 5, fall: 500 }, up = followStep(0, 0.4, m, 0.025), down = followStep(0.8, 0, m, 0.025);
    expect(up).toBeGreaterThan(0.75); expect(down).toBeGreaterThan(0.7); expect(followStep(0, 5, m, 10)).toBeLessThanOrEqual(1);
  });
  it("a link's curve keeps the ends and the sign", () => {
    for (const c of [0, 1, 2]) { expect(linkValue(1, c)).toBeCloseTo(1, 6); expect(linkValue(-1, c)).toBeCloseTo(-1, 6); expect(linkValue(0, c)).toBeCloseTo(0, 6); }
    expect(linkValue(0.5, 1)).toBeLessThan(0.5); expect(linkValue(0.5, 2)).toBeGreaterThan(0.5); expect(linkValue(-0.5, 3)).toBe(0); expect(linkValue(0.5, 4)).toBe(0);
  });
});

describe("a modulated song", () => {
  it("pushes the knob around where it is set, and stops at its ends", () => {
    const s = withMod(lfo({ links: [{ target: "level", amount: 0.2 }] })), now = new Map<string, number>();
    expect(modulate(s, 1, none, now).tracks[0]!.level).toBe(70); expect(modulate(s, 3, none).tracks[0]!.level).toBe(30); expect(s.tracks[0]!.level).toBe(50);
    expect([...now.values()][0]).toBeCloseTo(0.7, 6);
    expect(modulate(withMod(lfo({ links: [{ target: "level", amount: 1 }] })), 1, none).tracks[0]!.level).toBe(100);
  });
  it("adds up several links to one knob, and leaves out what is off, gone or at nothing", () => {
    const a = lfo({ links: [{ target: "level", amount: 0.1 }] }), s = withMod(a), id = s.tracks[0]!.id;
    expect(modulate(setMods(s, id, [a, { ...a, id: "m2" }]), 1, none).tracks[0]!.level).toBe(70);
    for (const m of [{ ...a, on: false }, { ...a, links: [] }, { ...a, links: [{ target: "level", amount: 0 }] }]) { const x = setMods(s, id, [m]); expect(hasMods(x)).toBe(false); expect(modulate(x, 1, none)).toBe(x); }
    expect(modulate(setMods(s, id, [{ ...a, links: [{ target: "d:gone:mix", amount: 1 }] }]), 1, none).tracks[0]!.level).toBe(50);
  });
  it("asks the audio side for a follower, and moves the master and a track's sends", () => {
    const f: Mod = { ...addMod([], "follow")[0]!, links: [{ target: "level", amount: -0.5 }] }, s = setMods(newSong(), "master", [f]);
    expect(modulate(s, 0, (strip, m) => { expect([strip, m.kind]).toEqual(["master", "follow"]); return 1; }).volume).toBeCloseTo(s.volume - 50, 5);
    const t = withMod(lfo({ links: [{ target: "send:ra", amount: 0.5 }] })); expect(modulate(t, 1, none).tracks[0]!.sends).toEqual({ ra: 50 });
  });
  it("is kept when the song is stored and read back, and when a track is duplicated", () => {
    const m = { ...addMod([], "curve")[0]!, links: [{ target: "level", amount: -0.3, curve: 2 }] }, s = setMods(withMod(m), "master", [m]), back = tidySong(JSON.parse(JSON.stringify(s)))!;
    expect(back.tracks[0]!.mods).toEqual([m]); expect(back.masterMods).toEqual([m]);
    expect(duplicateTrack(s, s.tracks[0]!.id)!.song.tracks[1]!.mods).toEqual([m]);
  });
});

describe("the list of modulators", () => {
  it("holds so many, each with so many links, none twice", () => {
    let mods: Mod[] = []; for (let i = 0; i < 12; i++) mods = addMod(mods, "lfo"); expect(mods.length).toBe(MAX_MODS); expect(new Set(mods.map((m) => m.id)).size).toBe(MAX_MODS);
    let one = addMod([], "lfo"); one = linkMod(one, "m1", "level"); expect(linkMod(one, "m1", "level")).toBe(one); for (let i = 0; i < 12; i++) one = linkMod(one, "m1", `s:k${i}`); expect(one[0]!.links.length).toBe(MAX_LINKS);
    expect(setMod(one, "m1", { on: false })[0]!.on).toBe(false);
  });
  it("is made safe when it is read back", () => {
    expect(tidyMods("x")).toEqual([]); expect(tidyMods([null, { id: "a", kind: "bomb" }, { id: "<b>", kind: "lfo" }])).toEqual([]);
    const m = tidyMods([{ id: "m1", kind: "lfo", rate: 0, shape: 99, phase: "x", gain: 1e9, links: [{ target: "level", amount: 9 }, { target: "level", amount: 1 }, { target: "<i>", amount: 1 }], points: [{ at: 999, v: 4 }, { at: "q", v: 1 }] }])[0]!;
    expect(m.rate).toBeGreaterThan(0); expect(m.shape).toBeLessThan(LFO_SHAPES.length); expect(m.gain).toBe(36); expect(m.phase).toBe(0); expect(m.links).toEqual([{ target: "level", amount: 1 }]); expect(m.points).toEqual([{ at: CURVE_STEPS, v: 1 }]);
  });
});
