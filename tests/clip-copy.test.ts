import { describe, expect, it } from "vitest";
import { addClip, addTrack, duplicateTrack, newSong, partOf, placePart, MAX_TRACKS, type Song } from "../src/daw/song";

describe("copying several clips, and duplicating a track", () => {
  it("copies four clips from one drum track to the same bars of another", () => {
    let s: Song = { ...newSong(), bars: 16 };
    s = addTrack(s, "drums"); s = addTrack(s, "drums");
    const [a, b] = s.tracks.filter((t) => t.kind === "drums").slice(-2);
    for (const bar of [0, 4, 8, 12]) { s = addClip(s, a!.id, bar)!.song; }
    const from = s.tracks.find((t) => t.id === a!.id)!;
    const part = partOf(from, from.clips.map((c) => c.id));
    expect(part.map((c) => c.at)).toEqual(from.clips.map((c) => c.start - from.clips[0]!.start));
    const made = placePart(s, b!.id, "drums", part, 0, true);
    if ("why" in made) throw new Error(made.why);
    const to = made.song.tracks.find((t) => t.id === b!.id)!;
    expect(to.clips.map((c) => [c.start, c.bars])).toEqual(from.clips.map((c) => [c.start, c.bars]));
    expect(made.clips).toHaveLength(from.clips.length);
  });
  it("duplicates a track straight under it, with its clips, and refuses when the song is full", () => {
    let s: Song = newSong();
    const first = s.tracks[0]!;
    const made = duplicateTrack(s, first.id)!;
    expect(made.song.tracks[1]!.id).toBe(made.track);
    expect(made.track).not.toBe(first.id);
    expect(made.song.tracks[1]!.name).toBe(first.name);
    expect(JSON.stringify(made.song.tracks[1]!.clips)).toBe(JSON.stringify(first.clips));
    expect(new Set(made.song.tracks.map((t) => t.id)).size).toBe(made.song.tracks.length);
    s = made.song; while (s.tracks.length < MAX_TRACKS) s = addTrack(s, "drums");
    expect(duplicateTrack(s, first.id)).toBeUndefined();
    expect(duplicateTrack(s, "nope")).toBeUndefined();
  });
});
