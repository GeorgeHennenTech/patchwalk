import { describe, expect, it } from "vitest";
import { PRESETS, PRESET_FOLDERS } from "../src/synth/presets";
import { clean } from "../src/synth/patches";
import { MACRO_DESTS, MOD_DESTS } from "../src/synth/params";
import { routes } from "../src/synth/mod";
import { applyMacros } from "../src/synth/macros";

describe("built-in presets", () => {
  it("have unique names, a folder, and words about them", () => {
    expect(new Set(PRESETS.map((p) => p.name)).size).toBe(PRESETS.length);
    for (const p of PRESETS) { expect(PRESET_FOLDERS).toContain(p.folder); expect(p.about.length).toBeGreaterThan(30); }
  });
  it("are already safe: cleaning one changes nothing", () => { for (const p of PRESETS) expect(clean(p.state)).toEqual(p.state); });
  it("the acid ones are one voice with a slide, an envelope and velocity on the cutoff, and four working macros", () => {
    const acid = PRESETS.filter((p) => p.folder === "Acid"); expect(acid.length).toBeGreaterThanOrEqual(6);
    for (const p of acid) {
      const s = p.state, r = routes(s);
      expect(s.voiceMode).toBe("mono"); expect(s.filterOn).toBe(true); expect(s.slope).toBe("24"); expect(s.env2S).toBe(0);
      expect(r.some((x) => x.source.id === "env2" && x.dest === "cutoff")).toBe(true);
      expect(r.some((x) => x.source.id === "vel" && x.dest === "cutoff")).toBe(true);
      expect(r.some((x) => x.source.id === "vel" && x.dest === "noteLevel")).toBe(true);
      for (const x of r) expect(MOD_DESTS).toContain(x.dest);
      for (const m of [s.macro1Dest1, s.macro2Dest1, s.macro3Dest1, s.macro4Dest1]) { expect(m).not.toBe("none"); expect(MACRO_DESTS).toContain(m); }
      expect(applyMacros({ ...s, macro1: 100 }).cutoff).toBeGreaterThan(s.cutoff * 2);
    }
  });
  it("every preset has four named macros that push real knobs, and every connection lands on a real destination", () => {
    expect(PRESET_FOLDERS).toEqual(["Acid", "Sub", "Reese", "Wobble", "Talking and growl", "Yoi", "808-style", "Dub and atmosphere"]);
    expect(PRESETS.length).toBeGreaterThanOrEqual(44);
    for (const p of PRESETS) {
      const s = p.state as unknown as Record<string, unknown>;
      for (const x of routes(p.state)) expect(MOD_DESTS, `${p.name}: ${x.dest}`).toContain(x.dest);
      for (const n of [1, 2, 3, 4]) {
        expect(s[`macro${n}Name`], p.name).not.toBe(`Macro ${n}`);
        expect(MACRO_DESTS, `${p.name} macro ${n}`).toContain(s[`macro${n}Dest1`]);
        for (const k of [2, 3]) if (s[`macro${n}Dest${k}`] !== "none") expect(MACRO_DESTS, `${p.name} macro ${n} slot ${k}`).toContain(s[`macro${n}Dest${k}`]);
        expect(JSON.stringify(applyMacros({ ...p.state, [`macro${n}`]: 100 })), `${p.name} macro ${n} does something`).not.toBe(JSON.stringify(applyMacros(p.state)));
      }
      expect(p.name).not.toMatch(/303|tb-|roland|moog|serum|tipper/i);
    }
  });
});
