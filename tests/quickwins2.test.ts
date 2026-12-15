// The second round of Studio quick wins: names and colours, cut and paste time, Capture, velocity ramps,
// reverse and fades on audio clips, and hearing a rack or a song.
import { describe, expect, it } from "vitest";
import { addAudioClip, addTrack, clipOf, fadeLine, lineVelocity, newSong, noteKey, partOf, placePart, setAudioClip, setClipLook, setReturn, addReturn, setTrack, songEvents, splitClip, tidySong, trackOf, type AudioClip, type NoteEv, type Song } from "../src/daw/song";
import { copyTime, deleteTime, duplicateTime, pasteTime } from "../src/daw/timeedit";
import { capture, type Played } from "../src/daw/capture";
import { rackSong, songOpening } from "../src/daw/preview";
import { defaultPads, stepSeconds } from "../src/daw/drums";

const note = (n: number, start: number, velocity = 100): NoteEv => ({ note: n, start, length: 1, velocity });
const kept = (s: Song) => tidySong(JSON.parse(JSON.stringify(s)))!;
/** An 8-bar song with one synth track holding a 2-bar clip at bar 0 and another at bar 4. */
function two(): { s: Song; id: string; ids: string[] } {
  const base = newSong(), id = base.tracks.find((t) => t.kind === "synth")!.id, bare: Song = { ...base, bars: 8, tracks: base.tracks.map((t) => ({ ...t, clips: [] }) as typeof t) };
  const made = placePart(bare, id, "synth", [{ at: 0, bars: 2, notes: [note(60, 0)] }, { at: 4, bars: 2, notes: [note(64, 0)] }], 0);
  if ("why" in made) throw new Error(made.why);
  return { s: made.song, id, ids: made.clips };
}

describe("names and colours", () => {
  it("are kept with the song, travel with copies and cuts, and can be taken away", () => {
    const { s, id, ids } = two();
    let a = setTrack(setClipLook(s, id, [ids[0]!], { name: "  Intro  ", color: 3 }), id, { color: 5 });
    a = kept(a);
    expect(clipOf(trackOf(a, id), ids[0]!)).toMatchObject({ name: "Intro", color: 3 });
    expect(trackOf(a, id)!.color).toBe(5);
    expect(partOf(trackOf(a, id)!, [ids[0]!])[0]).toMatchObject({ name: "Intro", color: 3 });
    expect(trackOf(splitClip(a, id, ids[0]!, 1)!.song, id)!.clips.filter((c) => c.name === "Intro")).toHaveLength(2);
    const off = clipOf(trackOf(setClipLook(a, id, [ids[0]!], { name: "", color: null }), id), ids[0]!)!;
    expect("name" in off || "color" in off).toBe(false);
    expect(trackOf(kept(setTrack(a, id, { color: 99 })), id)!.color).toBeUndefined();
  });
});

describe("cut and paste time", () => {
  it("puts a cut stretch back exactly where it was", () => {
    const { s, id } = two(), span = { start: 0, bars: 4 }, copy = copyTime(s, span)!, back = pasteTime(deleteTime(s, span), copy, 0);
    if ("why" in back) throw new Error(back.why);
    const shape = (x: Song) => trackOf(x, id)!.clips.map((c) => [c.start, c.bars]).sort((a, b) => a[0]! - b[0]!);
    expect(shape(back.song)).toEqual(shape(s)); expect(back.song.bars).toBe(8);
  });
  it("carries automation, and grows the song when pasted at its end", () => {
    const { s, id } = two(), lined: Song = { ...s, tracks: s.tracks.map((t) => (t.id === id ? { ...t, auto: [{ target: "pan", points: [{ at: 8, v: 0.25 }] }] } : t)) };
    const made = pasteTime(lined, copyTime(lined, { start: 0, bars: 2 })!, 8);
    if ("why" in made) throw new Error(made.why);
    expect(made.song.bars).toBe(16);
    expect(trackOf(made.song, id)!.auto[0]!.points.map((p) => p.at)).toEqual([8, 8 * 16 + 8]);
    expect(trackOf(made.song, id)!.clips.some((c) => c.start === 8)).toBe(true);
  });
  it("duplicates the last stretch of a song by growing it, and says so when there is no room", () => {
    const { s, id } = two(), made = duplicateTime(s, { start: 4, bars: 4 });
    if ("why" in made) throw new Error(made.why);
    expect(made.song.bars).toBe(16); expect(trackOf(made.song, id)!.clips.map((c) => c.start).sort((a, b) => a - b)).toEqual([0, 4, 8]);
    expect("why" in duplicateTime({ ...s, bars: 32 }, { start: 0, bars: 32 })).toBe(true);
  });
});

describe("capture", () => {
  const one = stepSeconds(120), key = (n: number, step: number, long = 1, pos?: number): Played => ({ note: n, velocity: 90, on: 100 + step * one, off: 100 + (step + long) * one, ...(pos !== undefined ? { pos } : {}) });
  it("keeps the last phrase, timed by the song and not quantized", () => {
    const got = capture([key(50, 0), key(60, 100), key(62, 104.5, 2), key(64, 117)], 120, 200, 16)!;
    expect(got.bars).toBe(2); expect(got.bar).toBeUndefined();
    expect(got.notes.map((n) => [n.note, n.start])).toEqual([[60, 0], [62, 4.5], [64, 17]]);
    expect(got.notes[1]!.length).toBeCloseTo(2);
  });
  it("keeps notes against the song when it was playing", () => {
    const got = capture([key(60, 0, 1, 36), key(62, 4, 1, 40)], 120, 200, 16)!;
    expect(got.bar).toBe(2); expect(got.notes.map((n) => n.start)).toEqual([4, 8]);
  });
  it("keeps the newest bars of a long one, and has nothing to give when nothing was played", () => {
    const got = capture(Array.from({ length: 10 }, (_, i) => key(60, i * 16)), 120, 200, 4)!;
    expect(got.bars).toBe(4); expect(got.notes).toHaveLength(4);
    expect(capture([], 120, 0, 4)).toBeUndefined();
  });
});

describe("velocity ramps", () => {
  const notes = [note(60, 0), note(62, 4), note(64, 8), note(65, 12)];
  it("draws a straight line across the notes between two places, either way round", () => {
    expect(lineVelocity(notes, new Set(), { at: 0, v: 20 }, { at: 8, v: 100 }).map((n) => n.velocity)).toEqual([20, 60, 100, 100]);
    expect(lineVelocity(notes, new Set(), { at: 8, v: 100 }, { at: 0, v: 20 }).map((n) => n.velocity)).toEqual([20, 60, 100, 100]);
  });
  it("touches only the chosen notes when some are chosen", () => {
    expect(lineVelocity(notes, new Set([noteKey(notes[1]!)]), { at: 0, v: 20 }, { at: 8, v: 100 }).map((n) => n.velocity)).toEqual([100, 60, 100, 100]);
  });
});

describe("audio clips", () => {
  it("draws fades as a line, wherever in the clip playing begins", () => {
    expect(fadeLine(1, 1, 0, 4, 4)).toEqual([[0, 0], [1, 1], [3, 1], [4, 0]]);
    expect(fadeLine(1, 0, 0.5, 4, 3.5)).toEqual([[0, 0.5], [0.5, 1], [3.5, 1]]);
    expect(fadeLine(4, 4, 0, 4, 4)).toEqual([[0, 0], [2, 1], [4, 0]]);
  });
  it("keeps reverse and fades with the song, and gives each end of a cut its own fade", () => {
    const t = addTrack(newSong(), "audio")!, id = t.song.tracks.at(-1)!.id, a = addAudioClip(t.song, id, { id: "h1", name: "x", seconds: 4 }, 0)!;
    const s = kept(setAudioClip(a.song, id, a.clip, { reverse: true, fadeIn: 1, fadeOut: 0.5 })), c = clipOf(trackOf(s, id), a.clip) as AudioClip;
    expect(c).toMatchObject({ reverse: true, fadeIn: 1, fadeOut: 0.5 });
    const e = songEvents(s, 0, 1).find((x) => x.kind === "audio"); expect(e).toMatchObject({ reverse: true }); expect((e as { fade?: unknown[] }).fade![0]).toEqual([0, 0]);
    const parts = (trackOf(splitClip(s, id, a.clip, 1)!.song, id)!.clips as AudioClip[]).sort((x, y) => x.start - y.start);
    expect([parts[0]!.fadeIn, parts[0]!.fadeOut, parts[1]!.fadeIn, parts[1]!.fadeOut]).toEqual([1, undefined, undefined, 0.5]);
  });
});

describe("hearing and soloing", () => {
  it("strikes every pad of a rack once", () => {
    const pads = defaultPads(), s = rackSong(pads)!, hits = songEvents(s, 0, s.bars * 16).filter((e) => e.kind === "hit");
    expect(hits).toHaveLength(pads.length);
    expect(songOpening({ ...newSong(), bars: 32 }).bars).toBe(8);
  });
  it("keeps a soloed return with the song", () => {
    const s = addReturn(newSong())!, whole = (("song" in (s as object) ? (s as unknown as { song: Song }).song : s) as Song), id = whole.returns[0]!.id;
    expect(kept(setReturn(whole, id, { solo: true })).returns[0]!.solo).toBe(true);
  });
});
