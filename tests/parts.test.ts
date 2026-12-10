import { describe, expect, it } from "vitest";
import { addClip, addTrack, newSong, partBars, partOf, placePart, setClipBars, trackOf, tidyPart, type DrumClip, type Song, type SynthClip } from "../src/daw/song";
import { breakAsPart, tidySavedPart } from "../src/daw/store";

/** A song with one drum track holding four 4-bar clips, each with a hit on a different step. */
function sixteen(): { song: Song; track: string } {
  let s: Song = { ...newSong(), bars: 16, tracks: [] };
  s = addTrack(s, "drums");
  const id = s.tracks[0]!.id;
  for (let i = 0; i < 4; i++) {
    const made = addClip(s, id, i * 4)!; s = setClipBars(made.song, id, made.clip, 4);
    const t = trackOf(s, id)!, pad = (t as { pads: { id: string }[] }).pads[0]!.id;
    s = { ...s, tracks: s.tracks.map((x) => (x.id === id ? { ...x, clips: x.clips.map((c) => (c.id === made.clip ? { ...c, hits: { ...(c as DrumClip).hits, [pad]: Array.from({ length: 64 }, (_, k) => (k === i ? 3 : 0)) } } : c)) } : x)) } as Song;
  }
  return { song: s, track: id };
}

describe("a saved part: clips kept together", () => {
  const { song, track } = sixteen(), t = trackOf(song, track)!, part = partOf(t, t.clips.map((c) => c.id));
  it("keeps sixteen bars of drums as four clips, counted from the first", () => {
    expect(part.map((c) => [c.at, c.bars])).toEqual([[0, 4], [4, 4], [8, 4], [12, 4]]);
    expect(partBars(part)).toBe(16);
    expect(part.map((c) => c.rows![0]!.indexOf(3))).toEqual([0, 1, 2, 3]);
  });
  it("counts from the first chosen clip when only some are chosen", () => {
    const two = partOf(t, [t.clips[2]!.id, t.clips[1]!.id]);
    expect(two.map((c) => c.at)).toEqual([0, 4]);
  });
  it("goes onto an empty track of another song where it is dropped, with the same hits", () => {
    const other = addTrack({ ...newSong(), bars: 32, tracks: [] }, "drums"), to = other.tracks[0]!.id, made = placePart(other, to, "drums", part, 8);
    if ("why" in made) throw new Error(made.why);
    const clips = trackOf(made.song, to)!.clips as DrumClip[], pad = (trackOf(made.song, to) as { pads: { id: string }[] }).pads[0]!.id;
    expect(clips.map((c) => [c.start, c.bars])).toEqual([[8, 4], [12, 4], [16, 4], [20, 4]]);
    expect(clips.map((c) => c.hits[pad]!.indexOf(3))).toEqual([0, 1, 2, 3]);
    expect(made.clips).toHaveLength(4); expect(made.grew).toBe(false);
  });
  it("makes a short song longer to hold it", () => {
    const other = addTrack({ ...newSong(), bars: 4, tracks: [] }, "drums"), made = placePart(other, other.tracks[0]!.id, "drums", part, 0);
    if ("why" in made) throw new Error(made.why);
    expect(made.song.bars).toBe(16); expect(made.grew).toBe(true);
  });
  it("refuses a drop on clips, the wrong kind of track, and past the longest song", () => {
    expect(placePart(song, track, "drums", part, 0)).toHaveProperty("why");
    const synth = addTrack(song, "synth"), sid = synth.tracks.at(-1)!.id;
    expect(placePart(synth, sid, "drums", part, 0)).toHaveProperty("why");
    const other = addTrack({ ...newSong(), bars: 32, tracks: [] }, "drums");
    expect(placePart(other, other.tracks[0]!.id, "drums", part, 20)).toHaveProperty("why");
    expect(placePart(other, "nope", "drums", part, 0)).toHaveProperty("why");
  });
  it("a double-click finds the first place it fits", () => {
    const one = part.slice(0, 1), made = placePart(song, track, "drums", [{ ...one[0]!, at: 0 }], 0, true);
    if ("why" in made) throw new Error(made.why);   // the track is full: it goes after the last clip and the song grows
    expect((trackOf(made.song, track)!.clips.at(-1) as DrumClip).start).toBe(16);
    expect(made.song.bars).toBe(32); expect(made.grew).toBe(true);
    const full = placePart(made.song, track, "drums", part, 0, true);
    expect(full).toHaveProperty("why");   // sixteen more bars do not fit in what is left
  });
  it("keeps a sixteen-bar clip of notes", () => {
    let s = addTrack({ ...newSong(), bars: 16, tracks: [] }, "synth"); const id = s.tracks[0]!.id, made = addClip(s, id, 0)!;
    s = setClipBars(made.song, id, made.clip, 16);
    s = { ...s, tracks: s.tracks.map((x) => ({ ...x, clips: x.clips.map((c) => ({ ...c, notes: [{ note: 60, start: 0, length: 2, velocity: 90 }, { note: 67, start: 250, length: 4, velocity: 100 }] })) })) } as Song;
    const p = partOf(trackOf(s, id)!, [made.clip]); expect(p[0]!.bars).toBe(16);
    const other = addTrack({ ...newSong(), bars: 16, tracks: [] }, "synth"), put = placePart(other, other.tracks[0]!.id, "synth", p, 0);
    if ("why" in put) throw new Error(put.why);
    expect((trackOf(put.song, other.tracks[0]!.id)!.clips[0] as SynthClip).notes.map((n) => [n.note, n.start])).toEqual([[60, 0], [67, 250]]);
  });
  it("is made safe when read from storage", () => {
    expect(tidyPart("drums", [{ at: 0, bars: 4, rows: [[1, 9, 2]] }, { at: 2, bars: 4, rows: [] }, { at: -1, bars: 1, rows: [] }, { at: 4, bars: 99, rows: [] }, "x"])).toEqual([{ at: 0, bars: 4, rows: [[1, 0, 2, ...Array(61).fill(0)]] }]);
    expect(tidySavedPart({ name: "", kind: "drums", clips: [] })).toBeUndefined();
    const ok = tidySavedPart({ name: "  Mine ", kind: "synth", bpm: 999, clips: [{ at: 0, bars: 2, notes: [{ note: 300, start: 1, length: 1 }] }] })!;
    expect(ok.name).toBe("Mine"); expect(ok.bpm).toBe(200); expect(ok.clips[0]!.notes![0]).toMatchObject({ note: 127, velocity: 100 });
  });
  it("a saved break is a part of one clip", () => {
    const p = breakAsPart({ name: "B", bars: 2, bpm: 120, swing: 0, rows: [[1, 0]], pads: ["Kick"] });
    expect(p.clips).toEqual([{ at: 0, bars: 2, rows: [[1, 0]] }]); expect(p.kind).toBe("drums");
  });
});
