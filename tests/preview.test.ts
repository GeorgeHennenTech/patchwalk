import { describe, expect, it } from "vitest";
import { STARTERS } from "../src/daw/drums";
import { patternHearable, previewSong } from "../src/daw/preview";

describe("hearing a clip before loading it", () => {
  it("puts a starting pattern alone in a song, twice through, on its own pads", () => {
    const p = STARTERS[0]!, h = patternHearable(p), s = previewSong(h)!;
    expect(s.tracks).toHaveLength(1);
    expect(s.bpm).toBe(p.bpm);
    const t = s.tracks[0]!;
    expect(t.kind).toBe("drums");
    expect(t.clips.map((c) => c.start)).toEqual([0, 1]);
    expect(s.bars).toBe(2);
    if (t.kind !== "drums") throw new Error("drums");
    expect(t.pads.map((x) => x.voice)).toEqual(p.lanes.map((l) => l.voice));
    const hits = (c: (typeof t.clips)[number]) => Object.values(c.hits).flat().filter(Boolean).length;
    const written = p.lanes.flatMap((l) => l.steps).filter(Boolean).length;
    expect(t.clips.map(hits)).toEqual([written, written]);
  });
  it("hears nothing when there is nothing in it", () => {
    expect(previewSong({ kind: "drums", bpm: 120, swing: 0, clips: [] })).toBeUndefined();
  });
});
