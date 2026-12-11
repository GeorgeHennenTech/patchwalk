import { describe, expect, it } from "vitest";
import { newSong, type Song, type SynthTrack } from "../src/daw/song";
import { deleteTime, duplicateTime, insertTime, resizeLoop } from "../src/daw/timeedit";

/** A song of 8 bars with one synth clip over bars 2-5 holding a note on each bar, a lane and a marker. */
function song(): Song {
  const s = newSong();
  const synth = s.tracks.find((t) => t.kind === "synth") as SynthTrack;
  const notes = [0, 1, 2, 3].map((b) => ({ note: 60 + b, start: b * 16, length: 4, velocity: 100 }));
  return {
    ...s, bars: 8, markers: [{ bar: 6, name: "drop" }],
    tracks: s.tracks.map((t) => (t.id === synth.id ? { ...synth, clips: [{ id: "c1", start: 2, bars: 4, notes }], auto: [{ target: "level", points: [{ at: 0, v: 0 }, { at: 64, v: 1 }, { at: 128, v: 0.5 }] }] } : { ...t, clips: [] })),
  };
}
const synthOf = (s: Song) => s.tracks.find((t) => t.kind === "synth") as SynthTrack;
const notesAt = (s: Song) => synthOf(s).clips.flatMap((c) => c.notes.map((n) => c.start + n.start / 16)).sort((a, b) => a - b);

describe("editing time", () => {
  it("insert silence cuts the clip, pushes the rest later and grows the song", () => {
    const made = insertTime(song(), { start: 3, bars: 2 });
    if ("why" in made) throw new Error(made.why);
    expect(notesAt(made.song)).toEqual([2, 5, 6, 7]);
    expect(made.song.bars).toBe(8);
    expect(made.song.markers).toEqual([{ bar: 8 - 0, name: "drop" }].filter((m) => m.bar < 8));
    const lane = synthOf(made.song).auto[0]!.points.map((p) => p.at);
    expect(lane).toEqual([0, 96]); // the point at bar 8 is now past the end of an 8-bar song
  });
  it("insert silence grows an 8-bar song to 16 when the clips need it", () => {
    const made = insertTime(song(), { start: 2, bars: 4 });
    if ("why" in made) throw new Error(made.why);
    expect(made.song.bars).toBe(16);
    expect(notesAt(made.song)).toEqual([6, 7, 8, 9]);
    expect(made.song.markers).toEqual([{ bar: 10, name: "drop" }]);
  });
  it("refuses when a 32-bar song has no room", () => {
    const s = { ...song(), bars: 32, tracks: song().tracks.map((t) => (t.kind === "synth" ? { ...t, clips: [{ ...(t as SynthTrack).clips[0]!, start: 28 }] } : t)) } as Song;
    expect("why" in insertTime(s, { start: 0, bars: 2 })).toBe(true);
  });
  it("delete time takes the stretch out and closes the gap", () => {
    const out = deleteTime(song(), { start: 3, bars: 2 });
    expect(notesAt(out)).toEqual([2, 3]);
    expect(out.bars).toBe(8);
    expect(out.markers).toEqual([{ bar: 4, name: "drop" }]);
    const pts = synthOf(out).auto[0]!.points;
    expect(pts.map((p) => p.at)).toEqual([0, 48, 96]); // a join at bar 3 reads what bar 5 read
    expect(pts[1]!.v).toBeCloseTo(0.875, 3);
  });
  it("delete time over a marker removes it", () => {
    expect(deleteTime(song(), { start: 6, bars: 1 }).markers).toBeUndefined();
  });
  it("duplicate time writes the stretch again straight after it", () => {
    const made = duplicateTime(song(), { start: 2, bars: 2 });
    if ("why" in made) throw new Error(made.why);
    expect(notesAt(made.song)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(new Set(synthOf(made.song).clips.map((c) => c.id)).size).toBe(synthOf(made.song).clips.length);
    expect(made.song.markers).toEqual([{ bar: 8, name: "drop" }].filter((m) => m.bar < made.song.bars));
  });
  it("halves and doubles a loop inside the song", () => {
    expect(resizeLoop({ start: 2, bars: 4 }, 8, 0.5)).toEqual({ start: 2, bars: 2 });
    expect(resizeLoop({ start: 2, bars: 4 }, 8, 2)).toEqual({ start: 2, bars: 6 });
    expect(resizeLoop({ start: 0, bars: 0.25 }, 8, 0.5)).toEqual({ start: 0, bars: 0.25 });
  });
});
