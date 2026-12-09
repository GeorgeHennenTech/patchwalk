import { describe, expect, it } from "vitest";
import { appendChain, addDevice, MAX_DEVICES } from "../src/daw/devices";
import { tidyBreak, tidyChain } from "../src/daw/store";
import { newPad } from "../src/daw/drums";

describe("a clip saved with its rack", () => {
  const rows = [[1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 3, 0, 0, 0]];
  it("keeps the pads, with their sound files, beside the pattern", () => {
    const b = tidyBreak({ name: "Mine", bars: 1, bpm: 100, swing: 0, rows, pads: ["Kick"], rack: [{ ...newPad("p1", "kick"), sample: "habc", name: "My kick" }] });
    expect(b?.rack?.[0]?.sample).toBe("habc");
    expect(b?.rack?.[0]?.name).toBe("My kick");
    expect(b?.rows[0]).toEqual(rows[0]);
  });
  it("is still a plain break when it has no rack, or a broken one", () => {
    expect(tidyBreak({ name: "Old", bars: 1, bpm: 100, swing: 0, rows, pads: [] })?.rack).toBeUndefined();
    expect(tidyBreak({ name: "Bad", bars: 1, bpm: 100, swing: 0, rows, pads: [], rack: "nope" })?.rack).toBeUndefined();
  });
});

describe("a saved chain of effects", () => {
  const made = addDevice(addDevice([], "utility"), "reverb").map((d, i) => (i === 0 ? { ...d, on: false, p: { ...d.p, gain: -6 } } : d));
  it("is added after what the track has, with its settings and fresh ids", () => {
    const have = addDevice([], "delay"), out = appendChain(have, made);
    expect(out.map((d) => d.kind)).toEqual(["delay", "utility", "reverb"]);
    expect(out[1]!.p.gain).toBe(-6);
    expect(out[1]!.on).toBe(false);
    expect(new Set(out.map((d) => d.id)).size).toBe(3);
  });
  it("stops at the most a track holds", () => {
    let full = [] as ReturnType<typeof addDevice>;
    for (let i = 0; i < MAX_DEVICES - 1; i++) full = addDevice(full, "utility");
    expect(appendChain(full, made)).toHaveLength(MAX_DEVICES);
  });
  it("is made safe when read back, and refused when empty", () => {
    expect(tidyChain({ name: " Bus ", devices: made })?.name).toBe("Bus");
    expect(tidyChain({ name: "x", devices: [{ kind: "no-such" }] })).toBeUndefined();
  });
});
