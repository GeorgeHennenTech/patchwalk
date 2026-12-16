// The last of the automation work: points between the steps, typed values, joined ramps, switches and menus,
// drum pads and note effects, a tempo that moves, and lines that belong to a clip.
import { describe, expect, it } from "vitest";
import { HOLD, automate, automateEvents, automateTrack, cutEnvs, drawJoin, envAt, fitPoints, fromUnit, hasAutomation, masterStrip, movePoint, movedLanes, overKey, parseValue, putPoint, readTarget, recordMoves, retargetLane, stretchPiece, targetsOf, tidyEnvs, toUnit, valueAt, valueText, wholeEnv, type AutoLane, type AutoTarget, type ClipEnv } from "../src/daw/automation";
import { addDevice } from "../src/daw/devices";
import { stepSeconds, stepTime } from "../src/daw/drums";
import { songToMidi } from "../src/daw/midi";
import { canModulate } from "../src/daw/modulate";
import { renderSeconds } from "../src/daw/render";
import { addAudioClip, addClip, addTrack, clipOf, doubleClip, duplicateClip, joinClips, newSong, partOf, placeClip, placePart, setAuto, setClipBars, setClipEnvs, setDevices, setNoteFx, songEvents, splitClip, tidySong, type Song } from "../src/daw/song";
import { clockOf } from "../src/daw/tempo";

const find = (t: Parameters<typeof targetsOf>[0], id: string): AutoTarget => targetsOf(t).find((x) => x.id === id)!;
const withTempo = (points: { at: number; v: number; c?: number }[], s: Song = newSong()): Song => ({ ...s, masterAuto: [{ target: "tempo", points }] });
const bpm = (n: number) => toUnit({ min: 60, max: 200 }, n);

describe("points between the steps", () => {
  it("a point keeps to the grid it is given, down to a twenty-fourth of a step", () => {
    const lanes: AutoLane[] = [{ target: "level", points: [] }];
    expect(putPoint(lanes, 0, { at: 3.4, v: 0.5 }, 64).lanes[0]!.points[0]!.at).toBe(3);
    expect(putPoint(lanes, 0, { at: 3.4, v: 0.5 }, 64, 0.5).lanes[0]!.points[0]!.at).toBe(3.5);
    expect(putPoint(lanes, 0, { at: 3.4, v: 0.5 }, 64, 1 / 24).lanes[0]!.points[0]!.at).toBeCloseTo(3.4167, 3);
    const two = [{ target: "level", points: [{ at: 4, v: 0 }, { at: 5, v: 1 }] }];
    expect(movePoint(two, 0, 1, { at: 4.2, v: 1 }, 64, 0.5)[0]!.points.map((p) => p.at)).toEqual([4, 4.5]);
  });
  it("a short piece can be squeezed between the steps without losing points", () => {
    const p = stretchPiece({ length: 4, points: [{ at: 0, v: 0 }, { at: 1, v: 1 }, { at: 2, v: 0 }, { at: 4, v: 1 }] }, 1);
    expect(p.points.length).toBe(4); expect(p.points.at(-1)!.at).toBe(1);
  });
});
describe("typed values", () => {
  const song = setDevices(newSong(), "t1", addDevice([], "autofilter")), t = song.tracks[0]!, freq = find(t, "d:d1:freq"), type = find(t, "d:d1:type");
  it("reads numbers with their units, sides and names", () => {
    expect(fromUnit(freq, parseValue(freq, "2.5 kHz")!)).toBeCloseTo(2500, -1); expect(fromUnit(freq, parseValue(freq, "440")!)).toBeCloseTo(440, 0);
    const pan = find(t, "pan"); expect(fromUnit(pan, parseValue(pan, "30 left")!)).toBe(-30); expect(fromUnit(pan, parseValue(pan, "centre")!)).toBe(0);
    expect(fromUnit(type, parseValue(type, type.choices![1]!)!)).toBe(1);
    expect(parseValue(freq, "loud")).toBeUndefined(); expect(parseValue(type, "zzz")).toBeUndefined();
  });
  it("what is shown can be typed back", () => { for (const x of targetsOf(t).filter((y) => y.id !== "send:ra")) for (const v of [0, 0.3, 1]) { const back = parseValue(x, valueText(x, v)); expect(back, `${x.id} ${valueText(x, v)}`).toBeDefined(); expect(Math.abs(back! - v)).toBeLessThan(x.choices ? 0.51 : 0.1); } });
});
describe("joined ramps", () => {
  it("begin where the line before them ends, or end where the line after them begins", () => {
    const lanes: AutoLane[] = [{ target: "level", points: [{ at: 0, v: 0.3 }, { at: 64, v: 0.3 }] }], up = drawJoin(lanes, 0, "up", 16, 17, 128)[0]!.points, back = drawJoin(lanes, 0, "fromTop", 16, 17, 128)[0]!.points;
    expect(valueAt(up, 16)).toBeCloseTo(0.3, 3); expect(valueAt(up, 32)).toBe(1); expect(valueAt(up, 24)).toBeCloseTo(0.65, 2); expect(valueAt(up, 40)).toBeCloseTo(0.3, 3);
    expect(valueAt(back, 16)).toBe(1); expect(valueAt(back, 32)).toBeCloseTo(0.3, 3);
  });
});
describe("switches and menus", () => {
  const song = setDevices(newSong(), "t1", addDevice([], "autofilter")), t = song.tracks[0]!, type = find(t, "d:d1:type");
  it("their lines jump from place to place, never through the ones between", () => {
    const n = type.choices!.length - 1, points = fitPoints([{ at: 0, v: 0 }, { at: 16, v: 1 }], type);
    expect(points.every((p) => p.c === HOLD)).toBe(true);
    expect([0, 8, 15.9, 16, 40].map((s) => fromUnit(type, valueAt(points, s)!))).toEqual([0, 0, 0, n, n]);
    expect(fitPoints(points, type)).toBe(points);
    expect(fitPoints(points, find(t, "level")).some((p) => p.c === HOLD)).toBe(false);
    expect(retargetLane([{ target: "level", points: [{ at: 0, v: 0.4 }] }], 0, "d:d1:on", targetsOf(t))[0]!.points).toEqual([{ at: 0, v: 0, c: HOLD }]);
  });
  it("switch an effect off and on, and choose from its menu, as the song plays", () => {
    const s = setAuto(song, "t1", [{ target: "d:d1:on", points: [{ at: 0, v: 1, c: HOLD }, { at: 8, v: 0, c: HOLD }] }, { target: "d:d1:type", points: [{ at: 0, v: 1, c: HOLD }] }]);
    expect(automate(s, 4).tracks[0]!.devices[0]!.on).toBe(true); expect(automate(s, 8).tracks[0]!.devices[0]!.on).toBe(false);
    expect(automate(s, 4).tracks[0]!.devices[0]!.p.type).toBe(type.choices!.length - 1);
    expect(tidySong(JSON.parse(JSON.stringify(s)))!.tracks[0]!.auto).toEqual(s.tracks[0]!.auto);
  });
  it("move the synth's switches and menus by name", () => {
    const synth = newSong().tracks[1]!, id = "s:filterType", x = find(synth, id), moved = automateTrack({ ...synth, auto: [{ target: id, points: [{ at: 0, v: 1, c: HOLD }] }, { target: "s:filterOn", points: [{ at: 0, v: 0, c: HOLD }] }] } as typeof synth, 0) as typeof synth & { patch: Record<string, unknown> };
    expect(moved.patch.filterOn).toBe(false); expect(typeof moved.patch.filterType).toBe("string"); expect(readTarget(moved, id)).toBe(x.choices!.length - 1);
  });
  it("are recorded as jumps", () => {
    const off = setDevices(song, "t1", t.devices.map((d) => ({ ...d, on: false }))), made = recordMoves(song, off, 12, 128);
    expect(made.tracks[0]!.auto).toEqual([{ target: "d:d1:on", points: [{ at: 12, v: 0, c: HOLD }] }]);
  });
  it("cannot be pushed by a modulator where that would rebuild the sound", () => {
    expect(canModulate(type)).toBe(true); expect(canModulate(find(newSong().tracks[1]!, "s:filterOn"))).toBe(false); expect(canModulate({ id: "tempo" })).toBe(false); expect(canModulate({ id: "p:kick:tune" })).toBe(false);
  });
});
describe("drum pads and note effects", () => {
  it("each hit finds its pad as the line has it", () => {
    let s = addClip(newSong(), "t1", 0)!.song; const id = s.tracks[0]!.clips[0]!.id;
    s = { ...s, tracks: s.tracks.map((t) => (t.id === "t1" ? { ...t, clips: t.clips.map((c) => (c.id === id ? { ...c, hits: { kick: Array.from({ length: 16 }, (_, i) => (i % 8 === 0 ? 2 : 0)) } } : c)) } : t)) as Song["tracks"] };
    s = setAuto(s, "t1", [{ target: "p:kick:tune", points: [{ at: 0, v: 0 }, { at: 8, v: 1 }] }]);
    const tune = (n: number) => songEvents(automateEvents(s, n), n, n + 1).flatMap((e) => (e.kind === "hit" ? [e.pad.tune] : []));
    expect(tune(0)).toEqual([-12]); expect(tune(8)).toEqual([12]);
    const off = automateEvents(s, 8, new Set([overKey("t1", "p:kick:tune")])).tracks[0] as unknown as { pads: { id: string; tune: number }[] }; expect(off.pads.find((p) => p.id === "kick")!.tune).toBe(0);
  });
  it("a note effect can be switched on for part of the song", () => {
    const s = setAuto(setNoteFx(newSong(), "t2", addDevice([], "n-pitch")), "t2", [{ target: "n:d1:on", points: [{ at: 0, v: 0, c: HOLD }, { at: 16, v: 1, c: HOLD }] }]), on = (n: number) => (automateEvents(s, n).tracks[1] as unknown as { noteFx: { on: boolean }[] }).noteFx[0]!.on;
    expect(on(4)).toBe(false); expect(on(16)).toBe(true);
  });
});
describe("a tempo that moves", () => {
  it("one tempo gives exactly the times it always gave", () => {
    const s = newSong(), c = clockOf(s); expect(c.moving).toBe(false);
    for (const n of [0, 1, 7, 130]) { expect(c.at(n, 30)).toBeCloseTo(stepTime(n, s.bpm, 30), 12); expect(c.place(c.time(n))).toBeCloseTo(n, 9); }
  });
  it("a line that never moves is the same as that tempo", () => {
    const s = withTempo([{ at: 0, v: bpm(90) }]), c = clockOf(s); expect(c.moving).toBe(true);
    for (const n of [0, 3, 40, 500]) expect(c.at(n, 40)).toBeCloseTo(stepTime(n, 90, 40), 6);
  });
  it("steps get shorter as it speeds up, time and place undo each other, and a loop repeats its own stretch", () => {
    const s = withTempo([{ at: 0, v: bpm(80) }, { at: 64, v: bpm(160) }]), c = clockOf(s), loop = { start: 2, bars: 1 }, l = clockOf(s, loop);
    expect(c.len(0)).toBeGreaterThan(c.len(30)); expect(c.len(30)).toBeGreaterThan(c.len(63)); expect(c.len(100)).toBeCloseTo(stepSeconds(160), 6);
    for (let n = 0; n < 300; n += 7.3) { expect(c.place(c.time(n))).toBeCloseTo(n, 5); expect(l.place(l.time(n))).toBeCloseTo(n, 5); }
    expect(l.time(16)).toBeCloseTo(c.dur(32, 48), 6); expect(l.time(37)).toBeCloseTo(2 * c.dur(32, 48) + c.dur(32, 37), 6);
    expect(c.dur(0, 64)).toBeLessThan(64 * stepSeconds(80)); expect(c.dur(0, 64)).toBeGreaterThan(64 * stepSeconds(160));
  });
  it("switched off, the song goes back to its own tempo", () => { const s = withTempo([{ at: 0, v: 1 }]), key = movedLanes(s, { ...s, bpm: s.bpm + 5 }); expect(key).toHaveLength(1); expect(clockOf(s, undefined, new Set(key)).moving).toBe(false); });
  it("moves what runs in beats, the length of an export, and the MIDI file", () => {
    const s = withTempo([{ at: 0, v: bpm(60), c: HOLD }, { at: 16, v: bpm(120), c: HOLD }]), plain = { ...newSong(), bpm: 120 };
    expect(automate(s, 0).bpm).toBe(60); expect(automate(s, 20).bpm).toBe(120); expect((automate(s, 0).tracks[1] as unknown as { patch: { bpm: number } }).patch.bpm).toBe(60);
    expect(renderSeconds(s) - renderSeconds(plain)).toBeCloseTo(2, 3);                       // one bar at half the speed: two seconds more
    const bytes = [...songToMidi(s)], tempos = bytes.filter((b, i) => b === 0xff && bytes[i + 1] === 0x51 && bytes[i + 2] === 3).length; expect(tempos).toBe(2);
    expect(hasAutomation(s)).toBe(true); expect(readTarget(masterStrip(s), "tempo")).toBe(s.bpm);
  });
  it("a warped sound file keeps to the beat and one that is not keeps its speed", () => {
    const base = addTrack(newSong(), "audio"), id = base.tracks.at(-1)!.id, made = addAudioClip(base, id, { id: "x", name: "x", seconds: 4 })!;
    const put = (beats?: number) => withTempo([{ at: 0, v: bpm(60) }, { at: 32, v: bpm(120) }], { ...made.song, tracks: made.song.tracks.map((t) => (t.id === id ? { ...t, clips: t.clips.map((c) => ({ ...c, bars: 1, ...(beats ? { beats } : {}) })) } : t)) as Song["tracks"] });
    const heard = (s: Song) => songEvents(s, 0, 1).find((e) => e.kind === "audio") as unknown as { seconds: number; rate: number; rates?: [number, number][] };
    const warped = heard(put(4)), loose = heard(put());
    expect(warped.rates!.length).toBe(16); expect(warped.rates!.at(-1)![1]).toBeGreaterThan(warped.rate); expect(warped.seconds).toBeCloseTo(clockOf(put(4)).dur(0, 16), 4);
    const used = warped.rates!.reduce((sum, [at, rate], i, all) => sum + ((all[i + 1]?.[0] ?? warped.seconds) - at) * rate, 0); expect(used).toBeCloseTo(4, 4);
    expect(loose.rates).toBeUndefined(); expect(loose.rate).toBe(1);
  });
});
describe("lines that belong to a clip", () => {
  const start = () => { const a = addClip(newSong(), "t1", 1)!; return { s: a.song, id: a.song.tracks[0]!.clips[0]!.id }; };
  const ramp: ClipEnv = { target: "level", points: [{ at: 0, v: 0 }, { at: 8, v: 1 }], loop: 8 };
  it("move the track only while the clip plays, win over its lane, and go round by themselves", () => {
    const { s, id } = start(), made = setAuto(setClipEnvs(s, "t1", id, [ramp]), "t1", [{ target: "level", points: [{ at: 0, v: 0.2 }] }]), level = (n: number) => automate(made, n).tracks[0]!.level;
    expect(level(4)).toBe(20); expect([16, 20, 24, 28].map(level)).toEqual([0, 50, 0, 50]);
    const off = { ...made, tracks: made.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, off: true })) })) } as Song; expect(automate(off, 20).tracks[0]!.level).toBe(20);
    expect(hasAutomation(setClipEnvs(s, "t1", id, [ramp]))).toBe(true);
  });
  it("go with the clip when it is moved, copied, kept in a part, stored and read back", () => {
    const { s, id } = start(), made = setClipEnvs(s, "t1", id, [ramp]);
    expect(placeClip(made, "t1", id, "t1", 3)!.song.tracks[0]!.clips[0]!.env).toEqual([ramp]);
    const d = duplicateClip(made, "t1", id)!; expect(clipOf(d.song.tracks[0]!, d.clip)!.env).toEqual([ramp]);
    expect(tidySong(JSON.parse(JSON.stringify(made)))!.tracks[0]!.clips[0]!.env).toEqual([ramp]);
    const put = placePart(made, "t1", "drums", partOf(made.tracks[0]!, [id]), 4, true); expect("why" in put).toBe(false); if (!("why" in put)) expect(clipOf(put.song.tracks[0]!, put.clips[0]!)!.env).toEqual([ramp]);
    expect(setClipEnvs(made, "t1", id, []).tracks[0]!.clips[0]!.env).toBeUndefined();
  });
  it("sound the same after the clip is cut in two, joined again or doubled", () => {
    const { s, id } = start(), long = setClipBars(s, "t1", id, 2);
    for (const env of [{ ...ramp, loop: 12 }, { target: "level", points: [{ at: 0, v: 0 }, { at: 32, v: 1 }] }] as ClipEnv[]) {
      const made = setClipEnvs(long, "t1", id, [env]), level = (x: Song, n: number) => automate(x, n).tracks[0]!.level, cut = splitClip(made, "t1", id, 2)!;
      for (let n = 16; n < 48; n++) expect(Math.abs(level(cut.song, n) - level(made, n)), `cut, step ${n}`).toBeLessThanOrEqual(1);
      const joined = joinClips(cut.song, "t1", cut.clips); expect(joined).toBeDefined(); const one = joined!.song;
      for (let n = 16; n < 48; n++) expect(Math.abs(level(one, n) - level(made, n)), `joined, step ${n}`).toBeLessThanOrEqual(4);
      const twice = doubleClip(made, "t1", id); if (clipOf(twice.tracks[0]!, id)!.bars === 4 && !env.loop) for (let n = 16; n < 47; n++) expect(Math.abs(level(twice, n + 32) - level(made, n)), `doubled, step ${n}`).toBeLessThanOrEqual(2);
    }
  });
  it("shorten with the clip, and a turn can begin part-way", () => {
    expect(cutEnvs([ramp], 12, 16)).toEqual([{ ...ramp, from: 4 }]); expect(envAt({ bars: 1 }, { ...ramp, from: 4 }, 0)).toBe(0.5);
    const whole = wholeEnv({ bars: 1 }, ramp); expect(valueAt(whole, 4)).toBeCloseTo(0.5, 1); expect(valueAt(whole, 12)).toBeCloseTo(0.5, 1);
    const { s, id } = start(), long = setClipEnvs(setClipBars(s, "t1", id, 2), "t1", id, [{ target: "pan", points: [{ at: 0, v: 0 }, { at: 32, v: 1 }] }]), cut = setClipBars(long, "t1", id, 1).tracks[0]!.clips[0]!.env![0]!.points;
    expect(cut.at(-1)!.at).toBe(16); expect(cut.at(-1)!.v).toBeCloseTo(0.5, 2);
  });
  it("are made safe when they are read back", () => {
    expect(tidyEnvs([{ target: "level", points: [{ at: 99, v: 4 }], loop: 8, from: 99 }, { target: "level", points: [] }, null, { target: "<b>", points: [] }, { target: "pan", points: "x", loop: 7 }], 16)).toEqual([{ target: "level", points: [{ at: 8, v: 1 }], loop: 8 }, { target: "pan", points: [] }]);
  });
  it("moving the control by hand switches the line off", () => {
    const { s, id } = start(), made = setClipEnvs(s, "t1", id, [ramp]), after = { ...made, tracks: made.tracks.map((t, i) => (i ? t : { ...t, level: 33 })) } as Song, off = new Set(movedLanes(made, after));
    expect(off.size).toBe(1); expect(automate(after, 20, off).tracks[0]!.level).toBe(33);
  });
});
