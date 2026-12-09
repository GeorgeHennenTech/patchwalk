import { describe, expect, it } from "vitest";
import { addTrack, moveTrack, newSong, songEvents } from "../src/daw/song";

describe("moving a track", () => {
  const s = addTrack(addTrack(newSong(), "drums"), "audio");
  const ids = (x: typeof s) => x.tracks.map((t) => t.id);
  it("puts the last track at the top and keeps every track as it was", () => {
    const last = s.tracks[s.tracks.length - 1]!, m = moveTrack(s, last.id, 0);
    expect(ids(m)).toEqual([last.id, ...ids(s).slice(0, -1)]);
    expect(m.tracks[0]).toBe(last);
    expect([...ids(m)].sort()).toEqual([...ids(s)].sort());
  });
  it("moves one place down, holds at the ends, and leaves the song alone when nothing moves", () => {
    const first = s.tracks[0]!;
    expect(ids(moveTrack(s, first.id, 1))[1]).toBe(first.id);
    expect(moveTrack(s, first.id, -3)).toBe(s);
    expect(ids(moveTrack(s, first.id, 99)).at(-1)).toBe(first.id);
    expect(moveTrack(s, "nope", 0)).toBe(s);
  });
  it("does not change what is heard", () => {
    const key = (x: typeof s) => songEvents(x, 0, 64).map((e) => JSON.stringify(e)).sort();
    expect(key(moveTrack(s, s.tracks[0]!.id, 2))).toEqual(key(s));
  });
});
