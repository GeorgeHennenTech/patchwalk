import { describe, expect, it } from "vitest";
import { addClip, addTrack, clearTrack, newSong } from "../src/daw/song";

describe("clearing a track", () => {
  it("empties its clips and automation, keeps its sound and effects, and leaves other tracks alone", () => {
    let s = addTrack(newSong(), "drums");
    const [a, b] = [s.tracks[0]!, s.tracks[s.tracks.length - 1]!];
    s = addClip(s, a.id, 0)?.song ?? s;
    s = addClip(s, b.id, 0)?.song ?? s;
    s = { ...s, tracks: s.tracks.map((t) => (t.id === a.id ? { ...t, auto: [{ target: "level", points: [{ at: 0, v: 0.5 }] }], devices: [{ id: "d1", kind: "utility", on: true, p: {} }] } : t)) as typeof s.tracks };
    const before = s.tracks.find((t) => t.id === a.id)!;
    expect(before.clips.length).toBeGreaterThan(0);
    const c = clearTrack(s, a.id), after = c.tracks.find((t) => t.id === a.id)!;
    expect(after.clips).toEqual([]);
    expect(after.auto).toEqual([]);
    expect(after.devices).toEqual(before.devices);
    expect(after.name).toBe(before.name);
    expect(c.tracks.find((t) => t.id === b.id)).toBe(s.tracks.find((t) => t.id === b.id));
    expect(clearTrack(s, "nope").tracks.map((t) => t.clips.length)).toEqual(s.tracks.map((t) => t.clips.length));
  });
});
