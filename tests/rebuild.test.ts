import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodePreset } from "../src/format";
import { collectModules } from "../src/patch/model";
import { clean } from "../src/synth/patches";
import { curveSteps, cutoffHz, embeddedFrames, levelDb, rebuild } from "../src/rebuild/rebuild";

const load = (f: string) => rebuild(collectModules(decodePreset(new Uint8Array(readFileSync(f))).root as never));
const P = "fixtures/patches/";

describe("a preset set up on our synth", () => {
  it("the conversions it leans on", () => {
    expect(levelDb(1)).toBe(0); expect(levelDb(0.5)).toBe(-6); expect(levelDb(0)).toBe(-48);
    expect(cutoffHz(0)).toBe(20); expect(cutoffHz(1)).toBe(20000); expect(cutoffHz(0.5)).toBeCloseTo(632, 0);
    expect(curveSteps({ xVals: [0, 0.5, 1], yVals: [1, 0, 1] })![0]).toBeLessThan(-0.8);
    expect(curveSteps({ xVals: [0, 0.5, 1], yVals: [1, 0, 1] })![8]).toBeGreaterThan(0.8);
    expect(curveSteps({ xVals: [0], yVals: [1] })).toBeUndefined();
    expect(embeddedFrames(Array.from({ length: 4096 }, () => 0.5))!.length).toBe(2);
    expect(embeddedFrames([1, 2, 3])).toBeUndefined();
  });
  it("Init is a plain saw with nothing switched on", () => {
    const r = load("fixtures/init/Initial_Preset.SerumPreset");
    expect(r.state.aOn).toBe(true); expect(r.state.shape).toBe("saw"); expect(r.state.table).toBe("none");
    expect(r.state.bOn).toBe(false); expect(r.state.filterOn).toBe(false); expect(r.state.matrix).toEqual([]);
  });
  it("every fixture gives settings the synth accepts unchanged, and a report in three kinds", () => {
    for (const f of ["TSP_S290V2_Bass_rando", "TSP_S2PNJ_Lead_70s_hype", "TSP_S2PNJ_Lead_g_funk", "TSP_S2UR_bass_reese_wailer"]) {
      const r = load(`${P}${f}.SerumPreset`);
      expect(clean(r.state), f).toEqual(r.state);
      expect(r.counts.exact + r.counts.approx + r.counts.missing).toBe(r.lines.length);
      expect(r.counts.approx, f).toBeGreaterThan(3);
      for (const l of r.lines) expect(l.say.length, l.say).toBeGreaterThan(8);
      expect(r.state.matrix.length).toBeLessThanOrEqual(8);
    }
  });
  it("the bass: octave, filter, noise and sub, macros, and a wavetable it has to ask for", () => {
    const r = load(`${P}TSP_S290V2_Bass_rando.SerumPreset`), s = r.state;
    expect(s.octave).toBe(-3); // octave -2 and a transpose of -12
    expect(s.filterOn).toBe(true); expect(s.slope).toBe("24"); expect(s.cutoff).toBeGreaterThan(20); expect(s.cutoff).toBeLessThan(200);
    expect(s.noiseOn).toBe(true); expect(s.subOn).toBe(true); expect(s.subOctave).toBe(-2);
    expect(s.lfo1Dest).toBe("cutoff"); expect(s.lfo1Shape).toBe("curve");
    expect(s.macro1Name).toBe("TONE"); expect(s.macro1Dest1).toBe("warpAmount");
    expect(r.tables.some((t) => t.osc === "A" && t.path === "Analog/Sweep20.wav" && !t.frames)).toBe(true);
    expect(r.lines.some((l) => l.how === "missing" && /LadderAcid|FAT|second warp/i.test(l.say))).toBe(true);
  });
  it("the lead whose wavetable is inside the file: copied exactly, three unison voices", () => {
    const r = load(`${P}TSP_S2PNJ_Lead_g_funk.SerumPreset`), s = r.state;
    const t = r.tables.find((x) => x.osc === "A")!;
    expect(t.frames!.length).toBe(7); expect(t.frames![0]!.length).toBe(2048);
    expect(s.voices).toBe(3); expect(s.voiceMode).toBe("mono"); expect(s.legato).toBe("on");
    expect(s.bOn).toBe(false); // no on-switch is stored for Osc B, and the report says that rule is inferred
    expect(r.lines.some((l) => /Osc B has settings/.test(l.say))).toBe(true);
    expect(r.lines.some((l) => l.how === "missing" && /Hyper|LFO (9|10)/.test(l.say))).toBe(true);
  });
});
