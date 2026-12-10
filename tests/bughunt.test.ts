// What the bug hunt of 10 Dec 2026 found, each held by a test.
import { describe, expect, it } from "vitest";
import { clean, fromFile } from "../src/synth/patches";
import { INITIAL, PARAMS, spectrumA, waveTrim, type SynthState } from "../src/synth/params";
import { filterResponseDb, formants } from "../src/synth/filter";
import { routes, withRouteAmount } from "../src/synth/mod";
import { applyMacros } from "../src/synth/macros";
import { crushLevels, distort } from "../src/synth/fx";
import { packTable, unpackTable } from "../src/synth/tablestore";
import { fromBins, toBins, readWav } from "../src/synth/wtedit";
import { readFormula } from "../src/synth/wtformula";

const energy = (s: Partial<SynthState>) => spectrumA({ ...INITIAL, ...s }).sin.reduce((t, v) => t + v * v, 0);

describe("a loaded sound can never stop the synth", () => {
  const bad = { filterType: "comb", filter2Type: "vowel", voiceType: "robot", vowelStudy: "2001", table: "oldtable", shape: "pulse", warp: "zap", distType: "q",
    voices: 5000, volumeDb: 200, reverbSize: 1e7, cutoff: -5, bpm: 0, detune: 1e6, envA: -100, matrix: [null, { source: "lfo1", dest: "cutoff" }, 7, { source: "zzz", dest: "cutoff", amount: 30, way: "both" }, { source: "lfo2", dest: "cutoff", amount: 900, way: "up", aux: "lfo2" }],
    lfo1Steps: ["a"], lfo2Steps: [], macro1Dest1: "freeHz", fxOrder: [3, "reverb"] };
  const got = clean(bad);
  it("keeps every choice on its list and every knob in its range", () => {
    for (const [k, v] of Object.entries(got)) {
      const spec = (PARAMS as unknown as Record<string, { kind: string; min?: number; max?: number; choices?: readonly string[] } | undefined>)[k];
      if (spec?.kind === "range" && typeof v === "number") { expect(v, k).toBeGreaterThanOrEqual(spec.min!); expect(v, k).toBeLessThanOrEqual(spec.max!); }
      if ((spec?.kind === "choice" || spec?.kind === "menu") && !String(v).startsWith("u:")) expect(spec.choices, k).toContain(v);
    }
    expect(got.voices).toBe(PARAMS.voices!.max); expect(got.macro1Dest1).toBe(INITIAL.macro1Dest1);
    expect(got.lfo1Steps).toEqual(INITIAL.lfo1Steps); expect(got.lfo2Steps).toEqual(INITIAL.lfo2Steps);
  });
  it("keeps only real matrix rows, amounts in range, and never a row scaled by itself", () => {
    expect(got.matrix).toEqual([{ source: "lfo1", dest: "cutoff", amount: 0, way: "both" }, { source: "lfo2", dest: "cutoff", amount: 100, way: "up" }]);
  });
  it("and everything that draws or plays it works", () => {
    const on = { ...got, filterOn: true, filter2On: true };
    expect(() => routes(on)).not.toThrow(); expect(() => formants(on)).not.toThrow(); expect(() => applyMacros(on)).not.toThrow();
    expect(Number.isFinite(filterResponseDb(on, 440, 60))).toBe(true);
    expect(spectrumA(on).sin.every(Number.isFinite)).toBe(true);
  });
  it("a fixed pitch is kept, and a learner's own table too", () => {
    expect(clean({ freeHz: 440 }).freeHz).toBe(440); expect(clean({ freeHz: "x" }).freeHz).toBeNull();
    expect(clean({ table: "u:abcd1234" }).table).toBe("u:abcd1234");
    expect(fromFile(JSON.stringify({ patchwalkPatch: 1, name: "bad", state: { table: "nope", matrix: [null] } }))!.state.matrix).toEqual([]);
  });
});

describe("sound faults", () => {
  it("the Steps warp is never silent, even at two steps", () => {
    for (const shape of ["sine", "triangle", "square", "saw"] as const) for (const warpAmount of [50, 93, 94, 100]) expect(energy({ shape, warp: "steps", warpAmount }), `${shape} ${warpAmount}`).toBeGreaterThan(0.05);
    for (const table of ["basic", "vowels", "tilt", "fm1"] as const) expect(energy({ table, position: 50, warp: "steps", warpAmount: 100 }), table).toBeGreaterThan(0.01);
  });
  it("crush at full drive still passes a plain note", () => {
    expect(crushLevels(100)).toBe(2); expect(distort("crush", 100, 0.4)).not.toBe(0);
  });
  it("a peak or a shelf is the same size on either slope", () => {
    const peak: SynthState = { ...INITIAL, filterOn: true, filterType: "peak", cutoff: 1000, resonance: 100 };
    expect(filterResponseDb({ ...peak, slope: "24" }, 1000, null)).toBeCloseTo(filterResponseDb({ ...peak, slope: "12" }, 1000, null), 3);
    expect(filterResponseDb({ ...peak, slope: "24" }, 1000, null)).toBeCloseTo(24, 1);
  });
  it("a table that is not on this computer plays the basic shape at the basic shape's level", () => {
    for (const shape of ["sine", "triangle", "square", "saw"] as const) expect(waveTrim({ ...INITIAL, shape, table: "u:gone0000" })).toBe(1);
  });
  it("B, C and the sub can be turned down to silence, like A", () => {
    for (const k of ["bLevelDb", "cLevelDb", "subLevelDb"] as const) expect(PARAMS[k]!.min).toBe(PARAMS.aLevelDb!.min);
  });
});

describe("wavetable editor faults", () => {
  it("a frame built from harmonics comes back from storage as it went in", () => {
    const bins = toBins(new Float32Array(2048));
    for (let q = 1; q <= 16; q++) bins.mag[q] = 1;
    const frame = fromBins(bins), peak = Math.max(...frame.map(Math.abs));
    expect(peak).toBeGreaterThan(2);
    const back = unpackTable(packTable("u:abcd1234", "t", "crossfade", [frame], 1))!.frames[0]!;
    expect(Math.max(...back.map(Math.abs))).toBeCloseTo(peak, 4);
  });
  it("the formula box refuses names that only exist on every object", () => {
    for (const f of ["constructor(1)", "__proto__(1)", "toString(1)", "hasOwnProperty(1)"]) expect(readFormula(f).ok, f).toBe(false);
    expect(readFormula("sin(2*pi*w)").ok).toBe(true);
  });
  it("a 64-bit float WAV is read as what it is", () => {
    const b = new Uint8Array(44 + 24), v = new DataView(b.buffer), put = (at: number, t: string) => [...t].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    put(0, "RIFF"); v.setUint32(4, 36 + 24, true); put(8, "WAVE"); put(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 3, true); v.setUint16(22, 1, true);
    v.setUint32(24, 44100, true); v.setUint32(28, 44100 * 8, true); v.setUint16(32, 8, true); v.setUint16(34, 64, true); put(36, "data"); v.setUint32(40, 24, true);
    [0.5, -0.25, 1].forEach((x, i) => v.setFloat64(44 + i * 8, x, true));
    expect([...readWav(b)!.samples]).toEqual([0.5, -0.25, 1]);
  });
  it("a route's amount is never left as not-a-number", () => {
    expect(withRouteAmount(INITIAL, "lfo1", NaN)).toEqual({ lfo1Amount: 0 });
  });
});
