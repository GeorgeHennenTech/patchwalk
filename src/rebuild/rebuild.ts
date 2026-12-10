// A decoded Serum 2 preset set up on our own synth, as nearly as our synth and our knowledge of the file allow.
//
// Pure: modules in, settings and a report out. Nothing here is "verified" in the sense of rule 7. Every
// conversion from a stored number to one of our knobs is a guess with its reason written beside it, and the
// report says so line by line. Three kinds of line:
//   exact   copied as stored (a count, a switch, a name, an order, wave data that is inside the file)
//   approx  carried over through an unconfirmed conversion, or onto the nearest thing our synth has
//   missing our synth has no place for it, or the file does not hold what is needed
import { clean } from "../synth/patches";
import { isEnabled, readModSlot } from "../patch/activity";
import { labelFor } from "../patch/labels";
import type { ModuleNode, ParamValue } from "../patch/model";
import { resolveSource } from "../patch/sources";
import { INITIAL, LFO_STEPS, MOD_DESTS, type MatrixRow, type SynthState } from "../synth/params";

export type How = "exact" | "approx" | "missing";
export interface Line { area: string; how: How; say: string }
/** A wavetable the rebuilt sound needs. `frames` are there when the wave data is inside the preset. */
export interface TableNeed { osc: "A" | "B" | "C"; name: string; path?: string; frames?: Float32Array[] }
export interface Rebuilt { state: SynthState; lines: Line[]; tables: TableNeed[]; counts: Record<How, number> }

const FRAME = 2048;
const num = (v: ParamValue | undefined): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, places = 0) => { const k = 10 ** places; return Math.round(v * k) / k; };
/** A stored 0 to 1 (or already 0 to 100) as a percentage. */
const percent = (v: number) => clamp(v <= 1 ? v * 100 : v, 0, 100);
/** A stored 0 to 1 level as decibels, read as plain gain. Unconfirmed: Serum may use another curve. */
export const levelDb = (v: number) => (v <= 0.004 ? -48 : clamp(round(20 * Math.log10(v)), -48, 0));
/** A stored 0 to 1 cutoff as Hz, read as an even sweep in octaves from 20 Hz to 20 kHz. Unconfirmed. */
export const cutoffHz = (v: number) => round(clamp(20 * 1000 ** clamp(v, 0, 1), 20, 20000));

type Sets = Record<string, unknown>;
type Src = MatrixRow["source"];
const WARPS: [RegExp, SynthState["warp"]][] = [[/bend/i, "bend"], [/mirror/i, "mirror"], [/sync/i, "sync"], [/flip/i, "flip"], [/quant|step/i, "steps"], [/fold/i, "fold"], [/pwm|squeeze/i, "pd"]];
const FX_OURS: Record<string, string> = { FXDistortion: "dist", FXEQ: "eq", FXComp: "comp", FXChorus: "chorus", FXFlanger: "flanger", FXPhaser: "phaser", FXDelay: "delay", FXReverb: "reverb" };
const FX_NAME: Record<string, string> = { dist: "Distortion", eq: "EQ", comp: "Compressor", chorus: "Chorus", flanger: "Flanger", phaser: "Phaser", delay: "Delay", reverb: "Reverb" };

/** A drawn LFO shape as our sixteen values. Serum stores points with 0 at the top of its picture, so up is 1 - y. */
export function curveSteps(curve: unknown): number[] | undefined {
  const c = curve as { xVals?: unknown; yVals?: unknown } | undefined;
  if (!c || !Array.isArray(c.xVals) || !Array.isArray(c.yVals) || c.xVals.length < 2 || c.xVals.length !== c.yVals.length) return undefined;
  const xs = c.xVals as number[], ys = c.yVals as number[];
  if (![...xs, ...ys].every((v) => typeof v === "number" && Number.isFinite(v))) return undefined;
  const at = (x: number) => {
    let i = 0;
    while (i < xs.length - 2 && x > xs[i + 1]!) i++;
    const x0 = xs[i]!, x1 = xs[i + 1]!, t = x1 > x0 ? clamp((x - x0) / (x1 - x0), 0, 1) : 1;
    return ys[i]! + (ys[i + 1]! - ys[i]!) * t;
  };
  return Array.from({ length: LFO_STEPS }, (_, k) => round(clamp(1 - 2 * at((k + 0.5) / LFO_STEPS), -1, 1), 3));
}
const isDefaultTriangle = (curve: unknown) => { const c = curve as { xVals?: number[]; yVals?: number[] } | undefined; return !!c && JSON.stringify(c.xVals) === "[0,0.5,1]" && JSON.stringify(c.yVals) === "[1,0,1]"; };

/** Wave data stored inside a preset, cut into frames of 2048. */
export function embeddedFrames(data: unknown): Float32Array[] | undefined {
  if (!Array.isArray(data) || data.length < FRAME || data.length % FRAME !== 0 || typeof data[0] !== "number") return undefined;
  const out: Float32Array[] = [];
  for (let i = 0; i < data.length && out.length < 256; i += FRAME) out.push(Float32Array.from(data.slice(i, i + FRAME) as number[]));
  return out;
}
const fileName = (path: string) => path.replace(/^\/+/, "");

export function rebuild(modules: ModuleNode[]): Rebuilt {
  const s: Sets = { ...INITIAL, matrix: [] as MatrixRow[] };
  const lines: Line[] = [], tables: TableNeed[] = [];
  const say = (area: string, how: How, text: string) => { lines.push({ area, how, say: text }); };
  const by = new Map(modules.map((m) => [m.id, m]));
  const get = (id: string) => by.get(id);
  const slots = modules.map(readModSlot).filter((x): x is NonNullable<ReturnType<typeof readModSlot>> => !!x && x.source !== 0);
  const used = new Set<string>();
  for (const x of slots) for (const id of [x.source, x.aux]) { const m = resolveSource(id).moduleId; if (m) used.add(m); }

  // ---- global: voicing, glide, wheels, transpose
  const g = get("Global0")?.params ?? {};
  let shift = 0;
  if (num(g.kParamTranspose)) { shift = Math.round(num(g.kParamTranspose)!); say("Global", "exact", `Transpose of ${shift} semitones, written into each oscillator's pitch (our synth has no transpose knob).`); }
  if (g.kParamMonoToggle === 1) { s.voiceMode = "mono"; say("Voicing", "exact", "Mono: one note at a time."); }
  if (g.kParamLegato === 1) { s.legato = "on"; say("Voicing", "exact", "Legato is on."); }
  if (num(g.kParamPortamentoTime) !== undefined) {
    const ms = clamp(round(num(g.kParamPortamentoTime)! * 1000), 0, 2000);
    s.glide = ms; s.glideMode = g.kParamPortaAlways === 1 ? "always" : "legato";
    say("Voicing", "approx", `Glide of ${ms} ms (the stored ${round(num(g.kParamPortamentoTime)!, 4)} read as seconds), ${g.kParamPortaAlways === 1 ? "on every note" : "on overlapped notes only (no \"always\" switch is stored)"}.`);
  }
  if (num(g.kParamBendRangeUp) !== undefined || num(g.kParamBendRangeDn) !== undefined) {
    const up = Math.abs(num(g.kParamBendRangeUp) ?? 2), dn = Math.abs(num(g.kParamBendRangeDn) ?? up);
    s.bendRange = clamp(Math.round(up), 1, 24);
    say("Voicing", up === dn ? "exact" : "approx", up === dn ? `Bend range of ${up} semitones.` : `Bend range of ${up} semitones up. The preset bends ${dn} down; ours bends the same both ways.`);
  }
  if (num(g.kParamModWheel) !== undefined) { s.wheel = round(clamp(num(g.kParamModWheel)!, 0, 100)); say("Voicing", "approx", `Mod wheel left at ${s.wheel as number}%, as stored.`); }
  if (num(g.kParamMasterVolume) !== undefined) say("Global", "missing", "The preset's master volume was not copied: ours stays where it was, so compare loudness by ear or by the meter, not by the knob.");

  // ---- oscillators A and B
  const pitch = (p: Record<string, ParamValue>, pre: "" | "b" | "c", area: string) => {
    const k = (id: string) => (pre ? `${pre}${id[0]!.toUpperCase()}${id.slice(1)}` : id);
    let oct = Math.round(num(p.kParamOctave) ?? 0), semi = Math.round(num(p.kParamPitch) ?? 0) + shift;
    oct += Math.trunc(semi / 12); semi %= 12;
    if (Math.abs(oct) > 3) { say(area, "approx", `Octave ${oct} is outside ours (3 either way): set to ${clamp(oct, -3, 3)}.`); oct = clamp(oct, -3, 3); }
    s[k("octave")] = oct; s[k("semitone")] = semi;
    if (num(p.kParamOctave) !== undefined || num(p.kParamPitch) !== undefined) say(area, "exact", `Pitch: octave ${oct}, semitone ${semi}.`);
    if (num(p.kParamFine) !== undefined) { s[k("fine")] = round(clamp(num(p.kParamFine)!, -100, 100)); say(area, "approx", `Fine tune ${s[k("fine")] as number} cents (the stored number read as cents).`); }
  };
  const table = (wt: ModuleNode | undefined, osc: "A" | "B" | "C", area: string) => {
    const pre = osc === "A" ? "" : osc.toLowerCase(), K = (id: string) => (pre ? `${pre}${id[0]!.toUpperCase()}${id.slice(1)}` : id);
    const tableKey = K("table"), posKey = K("position"), shapeKey = K("shape");
    const path = typeof wt?.extras.relativePathToWT === "string" ? fileName(wt.extras.relativePathToWT) : undefined;
    const shown = typeof wt?.extras.tableDisplayName === "string" ? wt.extras.tableDisplayName : path?.split("/").pop()?.replace(/\.wav$/i, "");
    const frames = embeddedFrames(wt?.extras.embeddedWTData);
    const pos = num(wt?.params.kParamTablePos);
    if (pos !== undefined) s[posKey] = round(clamp(pos, 0, 100));
    if (frames) {
      tables.push({ osc, name: shown ?? `Osc ${osc} table`, path, frames });
      say(area, "exact", `Wavetable “${shown ?? "embedded"}”: its ${frames.length} frame${frames.length === 1 ? "" : "s"} are stored inside the preset and are copied as they are.`);
    } else if (!path || /default shapes/i.test(path)) {
      if (pos === undefined) { s[tableKey] = "none"; s[shapeKey] = "saw"; say(area, "approx", "Serum's default table at its default position: set to a plain saw, which is what an untouched Serum oscillator is generally known to play. Not checked."); }
      else { s[tableKey] = "basic"; tables.push({ osc, name: "Default Shapes", path }); say(area, "missing", "Serum's own “Default Shapes” table is not in the preset. Our Basic morph table stands in; drop your copy of the file below for the real one."); }
    } else {
      s[tableKey] = "basic"; tables.push({ osc, name: shown ?? path, path });
      say(area, "missing", `Wavetable “${path}” is a Serum file: only its name is in the preset. Our Basic morph table stands in until you drop your own copy of that file below.`);
    }
    if (pos !== undefined) say(area, "approx", `Table position ${s[posKey] as number}% (the stored ${round(pos, 1)} read as a percentage of the way through the table).`);
  };
  const warp = (wt: ModuleNode | undefined, osc: "A" | "B" | "C", area: string) => {
    const p = wt?.params ?? {}, token = typeof p.kParamWarpMenu === "string" ? p.kParamWarpMenu : undefined;
    const kind = osc === "A" ? "warp" : `${osc.toLowerCase()}Warp`, amt = osc === "A" ? "warpAmount" : `${osc.toLowerCase()}WarpAmount`;
    if (token) {
      const ours = /PD_OSC|FM|AM|RM/i.test(token) ? undefined : WARPS.find(([re]) => re.test(token))?.[1];
      if (ours) { s[kind] = ours; if (num(p.kParamWarp) !== undefined) s[amt] = round(percent(num(p.kParamWarp)!)); say(area, "approx", `Warp “${token}” set to our ${ours === "pd" ? "Squeeze" : ours[0]!.toUpperCase() + ours.slice(1)}${num(p.kParamWarp) !== undefined ? ` at ${s[amt] as number}%` : ""}. Matched by name only: ours is not Serum's formula.`); }
      else say(area, "missing", `Warp mode “${token}” has no counterpart on our synth.`);
    }
    if (typeof p.kParamWarpMenu2 === "string") say(area, "missing", `A second warp (“${p.kParamWarpMenu2}”): our oscillators have one warp each.`);
  };
  const oscA = get("Oscillator0"), oscB = get("Oscillator1"), oscC = get("Oscillator2");
  if (oscA) {
    const p = oscA.params, on = isEnabled(oscA) !== false; s.aOn = on;
    say("Osc A", "exact", on ? "Osc A is on." : "Osc A is off.");
    pitch(p, "", "Osc A");
    if (num(p.kParamVolume) !== undefined) { s.aLevelDb = levelDb(num(p.kParamVolume)!); say("Osc A", "approx", `Level ${s.aLevelDb as number} dB (the stored ${round(num(p.kParamVolume)!, 3)} read as plain gain).`); }
    if (num(p.kParamUnison) !== undefined) { const v = Math.round(num(p.kParamUnison)!); s.voices = clamp(v, 1, 7); say("Osc A", v <= 7 ? "exact" : "approx", v <= 7 ? `Unison: ${v} voices.` : `Unison: ${v} voices in the preset; ours stops at 7.`); }
    if (num(p.kParamDetune) !== undefined) { s.detune = round(percent(num(p.kParamDetune)!)); say("Osc A", "approx", `Unison detune ${s.detune as number} (stored ${round(num(p.kParamDetune)!, 3)}; how Serum's detune knob maps to cents is not known).`); }
    if (num(p.kParamUnisonStereo) !== undefined) { s.spread = round(percent(num(p.kParamUnisonStereo)!)); say("Osc A", "approx", `Unison stereo spread ${s.spread as number}%.`); }
    if (num(p.kParamPan) !== undefined) { s.aPan = round(clamp(num(p.kParamPan)! <= 1 ? num(p.kParamPan)! * 200 - 100 : num(p.kParamPan)!, -100, 100)); say("Osc A", "approx", `Pan ${s.aPan as number}.`); }
    const wt = get("Oscillator0.WTOsc0");
    table(wt, "A", "Osc A"); warp(wt, "A", "Osc A");
    if (num(wt?.params.kParamRandomPhase) !== undefined) { s.randomPhase = round(percent(num(wt!.params.kParamRandomPhase)!)); say("Osc A", "approx", `Random phase ${s.randomPhase as number}%.`); }
  }
  if (oscB && isEnabled(oscB)) {
    const p = oscB.params; s.bOn = true; say("Osc B", "exact", "Osc B is on.");
    pitch(p, "b", "Osc B");
    if (num(p.kParamVolume) !== undefined) { s.bLevelDb = levelDb(num(p.kParamVolume)!); say("Osc B", "approx", `Level ${s.bLevelDb as number} dB (stored ${round(num(p.kParamVolume)!, 3)} read as plain gain).`); }
    if (num(p.kParamUnison) !== undefined) { const v = Math.round(num(p.kParamUnison)!); s.bVoices = clamp(v, 1, 7); say("Osc B", v <= 7 ? "exact" : "approx", `Unison: ${v} voices${v > 7 ? "; ours stops at 7" : ""}.`); }
    if (num(p.kParamDetune) !== undefined) { s.bDetune = round(percent(num(p.kParamDetune)!)); say("Osc B", "approx", `Unison detune ${s.bDetune as number}.`); }
    if (num(p.kParamUnisonStereo) !== undefined && num(p.kParamUnisonStereo)! > 0) say("Osc B", "missing", "Unison stereo spread on Osc B: ours has spread on Osc A only.");
    const wt = get("Oscillator1.WTOsc1");
    table(wt, "B", "Osc B"); warp(wt, "B", "Osc B");
  } else {
    if (shift) pitch({}, "b", "Osc B");
    if (oscB && Object.keys(oscB.params).length > 0) say("Osc B", "approx", "Osc B has settings in the preset but no stored on-switch, which this app reads as off. That rule is inferred, not confirmed: if the preset plays two oscillators in Serum, switch our Osc B on.");
  }
  if (oscC && isEnabled(oscC)) {
    const p = oscC.params; s.cOn = true; say("Osc C", "exact", "Osc C is on.");
    pitch(p, "c", "Osc C");
    if (num(p.kParamVolume) !== undefined) { s.cLevelDb = levelDb(num(p.kParamVolume)!); say("Osc C", "approx", `Level ${s.cLevelDb as number} dB (stored ${round(num(p.kParamVolume)!, 3)} read as plain gain).`); }
    if (num(p.kParamUnison) !== undefined) { const v = Math.round(num(p.kParamUnison)!); s.cVoices = clamp(v, 1, 7); say("Osc C", v <= 7 ? "exact" : "approx", `Unison: ${v} voices${v > 7 ? "; ours stops at 7" : ""}.`); }
    if (num(p.kParamDetune) !== undefined) { s.cDetune = round(percent(num(p.kParamDetune)!)); say("Osc C", "approx", `Unison detune ${s.cDetune as number}.`); }
    if (num(p.kParamPan) !== undefined) { s.cPan = round(clamp(num(p.kParamPan)! <= 1 ? num(p.kParamPan)! * 200 - 100 : num(p.kParamPan)!, -100, 100)); say("Osc C", "approx", `Pan ${s.cPan as number}.`); }
    const wt = get("Oscillator2.WTOsc2");
    table(wt, "C", "Osc C"); warp(wt, "C", "Osc C");
  } else if (shift) pitch({}, "c", "Osc C");
  for (const [i, name] of [[0, "A"], [1, "B"], [2, "C"]] as const) {
    for (const kind of ["SampleOsc", "MultiSampleOsc", "GranularOsc", "SpectralOsc"]) {
      const m = get(`Oscillator${i}.${kind}${i}`), osc = get(`Oscillator${i}`);
      if (m && osc && isEnabled(osc) && (Object.keys(m.params).length > 0 || Object.keys(m.extras).some((k) => /path|sample/i.test(k)))) say(`Osc ${name}`, "missing", `${kind.replace("Osc", "")} oscillator settings are stored: our oscillators are wavetable only.`);
    }
  }
  // ---- noise and sub
  const noise = get("Oscillator3"), sub = get("Oscillator4");
  if (noise && isEnabled(noise)) {
    s.noiseOn = true; const n = get("Oscillator3.NoiseOsc3");
    const sample = typeof n?.extras.relativePathToNoiseSample === "string" ? n.extras.relativePathToNoiseSample : undefined;
    if (num(noise.params.kParamVolume) !== undefined) s.noiseLevelDb = levelDb(num(noise.params.kParamVolume)!);
    say("Noise", sample ? "missing" : "approx", sample ? `Noise is on, playing the Serum sample “${sample}”. Ours is plain white noise at ${s.noiseLevelDb as number} dB in its place.` : `Noise is on: white, at ${s.noiseLevelDb as number} dB${num(noise.params.kParamVolume) === 0 ? " (stored level 0: silent until something raises it)" : ""}.`);
    if (num(noise.params.kParamPan) !== undefined) { s.noisePan = round(clamp(num(noise.params.kParamPan)! <= 1 ? num(noise.params.kParamPan)! * 200 - 100 : num(noise.params.kParamPan)!, -100, 100)); say("Noise", "approx", `Pan ${s.noisePan as number}.`); }
    if (num(n?.params.kParamColor) !== undefined) say("Noise", "missing", "Noise colour: ours has white or pink, no colour knob.");
  }
  if (sub && isEnabled(sub)) {
    s.subOn = true;
    const oct = Math.round(num(sub.params.kParamOctave) ?? -1); s.subOctave = clamp(oct, -2, -1);
    if (num(sub.params.kParamVolume) !== undefined) s.subLevelDb = levelDb(num(sub.params.kParamVolume)!);
    if (num(sub.params.kParamPan) !== undefined) { s.subPan = round(clamp(num(sub.params.kParamPan)! <= 1 ? num(sub.params.kParamPan)! * 200 - 100 : num(sub.params.kParamPan)!, -100, 100)); say("Sub", "approx", `Pan ${s.subPan as number}.`); }
    say("Sub", "approx", `Sub is on, ${Math.abs(s.subOctave as number)} octave${s.subOctave === -2 ? "s" : ""} down at ${s.subLevelDb as number} dB. Ours is always a sine; the preset's sub shape is not read.`);
  }

  // ---- filters
  const filter = (m: ModuleNode | undefined, second: boolean) => {
    if (!m || !isEnabled(m)) return;
    const p = m.params, area = second ? "Filter 2" : "Filter", token = typeof p.kParamType === "string" ? p.kParamType : "MgL6";
    const kind = /^(Mg|Ladder).*|^L\d|Low/i.test(token) && !/H\d|High|Band|B\d|Notch|N\d/i.test(token) ? "low" : /High|H\d/i.test(token) ? "high" : /Band|B\d/i.test(token) ? "band" : /Notch|N\d/i.test(token) ? "notch" : undefined;
    const steep = /18|24|Ladder/i.test(token);
    s[second ? "filter2On" : "filterOn"] = true; s[second ? "filter2Type" : "filterType"] = kind ?? "low";
    if (!second) s.slope = steep ? "24" : "12";
    say(area, "approx", kind ? `Filter type “${token}” set to our ${kind}-pass${second ? "" : `, ${steep ? "steep (24)" : "gentle (12)"} slope`}. Ours is a plain filter: it does not copy that model's character.` : `Filter type “${token}” is not one we can place: a low-pass stands in.`);
    if (num(p.kParamFreq) !== undefined) { const hz = cutoffHz(num(p.kParamFreq)!); s[second ? "cutoff2" : "cutoff"] = hz; say(area, "approx", `Cutoff ${hz} Hz (the stored ${round(num(p.kParamFreq)!, 3)} read as an even sweep from 20 Hz to 20 kHz: a guess).`); }
    else say(area, "approx", "Cutoff is at Serum's default, which the file does not store: ours is left where it starts.");
    if (num(p.kParamReso) !== undefined) { s[second ? "resonance2" : "resonance"] = round(clamp(num(p.kParamReso)!, 0, 100)); say(area, "approx", `Resonance ${round(num(p.kParamReso)!)}%. Ours peaks differently, so the same number will not ring the same.`); }
    if (num(p.kParamDrive) !== undefined) { if (second) say(area, "missing", "Drive on the second filter: ours has drive on the first only."); else { s.drive = round(clamp(num(p.kParamDrive)!, 0, 100)); say(area, "approx", `Drive ${s.drive as number}%.`); } }
    if (num(p.kParamVar) !== undefined) say(area, "missing", "The filter's extra knob (FAT, SMOOTH and the like) has no counterpart.");
  };
  filter(get("VoiceFilter0"), false); filter(get("VoiceFilter1"), true);

  // ---- envelopes
  const env = (m: ModuleNode | undefined, pre: "env" | "env2", area: string) => {
    if (!m) return;
    const p = m.params, t = (k: string) => (num(p[k]) !== undefined ? clamp(round(num(p[k])! * 1000), 0, 10000) : undefined);
    const a = t("kParamAttack"), d = t("kParamDecay"), r = t("kParamRelease"), h = t("kParamHold");
    if (a !== undefined) s[`${pre}A`] = a; if (d !== undefined) s[`${pre}D`] = d; if (r !== undefined) s[`${pre}R`] = r; if (h !== undefined) s[`${pre}H`] = clamp(h, 0, 2000);
    if (num(p.kParamSustain) !== undefined) s[`${pre}S`] = round(percent(num(p.kParamSustain)!));
    const parts = [a !== undefined && `attack ${a} ms`, h !== undefined && `hold ${h} ms`, d !== undefined && `decay ${d} ms`, num(p.kParamSustain) !== undefined && `sustain ${s[`${pre}S`] as number}%`, r !== undefined && `release ${r} ms`].filter(Boolean);
    if (parts.length) say(area, "approx", `${parts.join(", ")} (times read as seconds; sustain read as a share of full level, though Serum shows it in dB).`);
    const curved = ["kParamCurve1", "kParamCurve2", "kParamCurve3"].some((k) => num(p[k]) !== undefined && Math.abs(num(p[k])! - (k === "kParamCurve1" ? 50 : 66.6)) > 0.1);
    if (curved) say(area, "missing", "The envelope's curves were reshaped in the preset. Ours has one Fall setting (straight, eased or sharp), left on eased.");
  };
  env(get("Env0"), "env", "Envelope 1"); env(get("Env1"), "env2", "Envelope 2");
  for (const i of [2, 3]) if (used.has(`Env${i}`)) say(`Envelope ${i + 1}`, "missing", `Envelope ${i + 1} is used in the preset. Our synth has two envelopes.`);
  say("Everything", "approx", "A preset stores only what was changed from Serum's own starting values, and those starting values are not in the file. Anything not listed here is at our synth's starting value, which may differ from Serum's.");

  // ---- LFOs
  for (let i = 0; i < 10; i++) {
    const m = get(`LFO${i}`); if (!m || !used.has(`LFO${i}`)) continue;
    const area = `LFO ${i + 1}`;
    if (i > 2) { say(area, "missing", `${area} is used in the preset. Our synth has three LFOs.`); continue; }
    const p = m.params, pre = `lfo${i + 1}`, type = typeof p.kParamType === "string" ? p.kParamType : "Normal";
    if (type !== "Normal") say(area, "missing", `LFO type “${type}” (a random or chaotic movement): ours repeats a fixed shape, so this one will not move the same way.`);
    else {
      const steps = curveSteps(m.extras.curveData);
      if (steps && isDefaultTriangle(m.extras.curveData)) { s[`${pre}Shape`] = "triangle"; say(area, "approx", "Shape: Serum's default triangle, set to our triangle."); }
      else if (steps) { s[`${pre}Shape`] = "curve"; s[`${pre}Steps`] = steps; say(area, "approx", "Drawn shape copied as sixteen points joined by lines (the preset's own points, read with the top of Serum's picture as up). Sharp corners between our points are rounded off."); }
      else say(area, "approx", "No drawn shape is stored: left on our starting shape.");
    }
    if (num(p.kParamRate) !== undefined) {
      if (p.kParamBeatSync === 0) { s[`${pre}Sync`] = "hz"; s[`${pre}Rate`] = round(clamp(num(p.kParamRate)!, 0.05, 30), 2); say(area, "approx", `Speed ${s[`${pre}Rate`] as number} Hz (tempo sync is off in the preset; the stored number read as Hz).`); }
      else say(area, "missing", `Speed is stored as ${round(num(p.kParamRate)!, 2)} with tempo sync on. Which note length that number stands for is not known, so the speed is left at ours.`);
    }
    if (num(p.kParamRise) !== undefined) { s[`${pre}Rise`] = clamp(round(num(p.kParamRise)! * 1000, -1), 0, 3000); say(area, "approx", `Rise ${s[`${pre}Rise`] as number} ms (read as seconds).`); }
    if (typeof p.kParamMode === "string") { s[`${pre}Trig`] = /free/i.test(p.kParamMode) ? "free" : "retrig"; say(area, /free|retrig/i.test(p.kParamMode) ? "exact" : "missing", /free|retrig/i.test(p.kParamMode) ? `Mode: ${p.kParamMode}.` : `Mode “${p.kParamMode}” (play the shape once): ours always repeats.`); }
    if (num(p.kParamSmooth) !== undefined) say(area, "missing", "Smooth: ours has no smoothing knob.");
  }

  // ---- effects: which are in the rack, and in what order
  const rack = modules.filter((m) => m.parentId === "FXRack0" && m.type.startsWith("FX")).sort((a, b) => a.index - b.index);
  const fxAt = new Map<number, ModuleNode>(rack.map((m) => [m.index, m]));
  const order: string[] = [];
  for (const m of rack) {
    const ours = FX_OURS[m.type], p = m.params, area = labelFor(m.type, m.index);
    if (!ours) { say("Effects", "missing", `${area}: our synth has no such effect.`); continue; }
    if (order.includes(ours)) { say("Effects", "missing", `A second ${area}: ours has one of each.`); continue; }
    order.push(ours); s[`${ours}On`] = true;
    const wet = num(p.kParamWet), mixKey = `${ours}Mix`;
    if (wet !== undefined && mixKey in INITIAL) s[mixKey] = round(clamp(wet, 0, 100));
    if (ours === "dist" && num(p.kParamDrive) !== undefined) s.distDrive = round(clamp(num(p.kParamDrive)!, 0, 100));
    if (ours === "delay") {
      if (num(p.kParamFeedback) !== undefined) s.delayFeedback = round(clamp(num(p.kParamFeedback)!, 0, 95));
      if (num(p.kParamTimeL) !== undefined && num(p.kParamTimeL)! > 0 && num(p.kParamTimeL)! <= 2) { s.delaySync = "ms"; s.delayTime = clamp(round(num(p.kParamTimeL)! * 1000), 20, 1000); }
    }
    if (ours === "eq") { if (num(p.kParamGain1) !== undefined) s.eqLow = round(clamp(num(p.kParamGain1)!, -18, 18), 1); if (num(p.kParamGain2) !== undefined) s.eqHigh = round(clamp(num(p.kParamGain2)!, -18, 18), 1); }
    say("Effects", "approx", `${FX_NAME[ours]} is in the rack${wet !== undefined ? `, mix ${round(wet)}%${wet === 0 ? " (silent until a macro turns it up)" : ""}` : ""}. Its other knobs are ours, not the preset's: the two effects are built differently.`);
  }
  if (order.length) { s.fxOrder = [...order, ...INITIAL.fxOrder.filter((f) => !order.includes(f))]; say("Effects", "exact", `Order: ${order.map((o) => FX_NAME[o]).join(", then ")} (the order they are stored in, taken to be the rack's order).`); }

  // ---- connections: the mod matrix, onto our sources, matrix rows and macros
  const destOf = (type: string, index: number, param: string): { id?: string; scale?: number; why?: string } => {
    if (type === "VoiceFilter") { const id = ({ kParamFreq: ["cutoff", "cutoff2"], kParamReso: ["resonance", "resonance2"], kParamDrive: ["drive", undefined] } as Record<string, (string | undefined)[]>)[param]?.[index]; return id ? { id } : {}; }
    if (type === "Oscillator") {
      if (index === 0) { const m: Record<string, { id: string; scale?: number }> = { kParamVolume: { id: "aLevelDb" }, kParamOctave: { id: "aPitchWide", scale: 2 }, kParamPitch: { id: "fine", scale: 2 }, kParamFine: { id: "fine", scale: 1 / 6 }, kParamDetune: { id: "detune" }, kParamUnisonStereo: { id: "spread" }, kParamPan: { id: "aPan" } }; return m[param] ?? {}; }
      if (index === 1) { const m: Record<string, { id: string; scale?: number }> = { kParamVolume: { id: "bLevelDb" }, kParamOctave: { id: "bFine", scale: 8 }, kParamPitch: { id: "bFine", scale: 2 }, kParamFine: { id: "bFine", scale: 1 / 6 }, kParamDetune: { id: "bDetune" }, kParamPan: { id: "bPan" } }; return m[param] ?? {}; }
      if (index === 3 && param === "kParamVolume") return { id: "noiseLevelDb" };
      if (index === 4 && param === "kParamVolume") return { id: "subLevelDb" };
      if (index === 2) { const m: Record<string, { id: string; scale?: number }> = { kParamVolume: { id: "cLevelDb" }, kParamOctave: { id: "cFine", scale: 8 }, kParamPitch: { id: "cFine", scale: 2 }, kParamFine: { id: "cFine", scale: 1 / 6 }, kParamDetune: { id: "cDetune" }, kParamPan: { id: "cPan" } }; return m[param] ?? {}; }
      return {};
    }
    if (type === "WTOsc") { const id = ({ kParamTablePos: ["position", "bPosition", "cPosition"], kParamWarp: ["warpAmount", "bWarpAmount", "cWarpAmount"] } as Record<string, string[]>)[param]?.[index]; return id ? { id } : {}; }
    if (type === "LFO" && param === "kParamRate" && index < 3) return { id: `lfo${index + 1}Rate` };
    if (type.startsWith("FX")) {
      const m = fxAt.get(index), ours = m && m.type === type ? FX_OURS[type] : undefined; if (!ours) return {};
      const id = ({ kParamWet: `${ours}Mix`, kParamDrive: ours === "dist" ? "distDrive" : undefined, kParamFeedback: ours === "delay" ? "delayFeedback" : ours === "flanger" ? "flangerFeedback" : undefined, kParamRate: ["chorus", "flanger", "phaser"].includes(ours) ? `${ours}Rate` : undefined, kParamDepth: ["chorus", "flanger", "phaser"].includes(ours) ? `${ours}Depth` : undefined } as Record<string, string | undefined>)[param];
      return id && id in INITIAL ? { id } : {};
    }
    return {};
  };
  const ourSource = (id: number): Src | undefined => (id === 1 ? "wheel" : id === 3 ? "env2" : id >= 6 && id <= 8 ? (`lfo${id - 5}` as Src) : undefined);
  const destName = (type: string, index: number, param: string) => `${labelFor(type, index)} ${param.replace(/^kParam/, "")}`;
  // macros: Serum has eight, ours four with three slots each. The first four that move something we have are kept.
  const macroOf = new Map<number, number>(), slotsUsed = [0, 0, 0, 0];
  const macroDests: { dest: string; amount: number }[][] = [[], [], [], []];
  const waiting: { src: Src; macro: number; amount: number; way: "both" | "up"; from: string }[] = [];
  const own = new Set<Src>();
  for (const x of slots.sort((a, b) => a.node.index - b.node.index)) {
    const from = resolveSource(x.source), to = destName(x.destType, x.destIndex, x.destParam), area = "Connections";
    const stored = num(x.node.params.kParamAmount), amount = stored ?? 50, both = x.node.params.kParamBipolar === 1;
    const guess = stored === undefined ? " The file stores no amount for it (Serum's default, not known): set to 50." : "";
    const fromName = from.kind === "macro" ? `Macro ${from.id - 24}${typeof get(`Macro${from.id - 25}`)?.extras.name === "string" ? ` (“${get(`Macro${from.id - 25}`)!.extras.name as string}”)` : ""}` : from.label;
    if (x.destType === "Macro" && x.destParam === "kParamValue") {
      const src = ourSource(x.source);
      if (src) waiting.push({ src, macro: x.destIndex, amount, way: both ? "both" : "up", from: fromName }); else say(area, "missing", `${fromName} to Macro ${x.destIndex + 1}: that source is not one of ours.`);
      continue;
    }
    const d = destOf(x.destType, x.destIndex, x.destParam);
    if (!d.id || !(MOD_DESTS.includes(d.id) || d.id in INITIAL)) { say(area, "missing", `${fromName} to ${to}: ${d.why ? `${d.why} is not on our synth` : "our synth has no such knob to move"}.`); continue; }
    const amt = round(clamp(amount * (d.scale ?? 1), -100, 100));
    if (from.kind === "macro") {
      const n = from.id - 25;
      if (!macroOf.has(n)) { if (macroOf.size >= 4) { say(area, "missing", `${fromName} to ${to}: the preset uses more than four macros and ours has four.`); continue; } macroOf.set(n, macroOf.size); }
      const mine = macroOf.get(n)!;
      if (!(d.id in INITIAL)) { say(area, "missing", `${fromName} to ${to}: a macro of ours cannot move that.`); continue; }
      if (slotsUsed[mine]! >= 3) { say(area, "missing", `${fromName} to ${to}: a macro of ours moves three things at most.`); continue; }
      const k = ++slotsUsed[mine]!;
      s[`macro${mine + 1}Dest${k}`] = d.id; s[`macro${mine + 1}Amt${k}`] = amt; macroDests[mine]!.push({ dest: d.id, amount: amt });
      say(area, "approx", `${fromName} to ${to}, amount ${amt}, on our Macro ${mine + 1}.${guess}`);
      continue;
    }
    const src = ourSource(x.source);
    if (!src) { say(area, "missing", `${fromName} to ${to}: ${from.kind === "env" && from.id === 2 ? "our Envelope 1 only shapes loudness and cannot be sent elsewhere" : from.kind === "unknown" ? "the source is not one this app can name yet" : "that source is not on our synth"}.`); continue; }
    const aux = ourSource(x.aux), auxNote = x.aux ? (aux ? `, scaled by ${resolveSource(x.aux).label}` : `. In the preset ${resolveSource(x.aux).label} scales it; ours cannot use that as a scaler, so it runs at full depth`) : "";
    if (!MOD_DESTS.includes(d.id)) { say(area, "missing", `${fromName} to ${to}: that knob of ours cannot be moved by a source.`); continue; }
    if (!own.has(src) && !aux) { own.add(src); s[`${src}Dest`] = d.id; s[`${src}Amount`] = amt; if (`${src}Way` in INITIAL) s[`${src}Way`] = both ? "both" : "up"; }
    else if ((s.matrix as MatrixRow[]).length >= 8) { say(area, "missing", `${fromName} to ${to}: our matrix holds eight extra connections.`); continue; }
    else (s.matrix as MatrixRow[]).push({ source: src, dest: d.id, amount: amt, way: both ? "both" : "up", ...(aux ? { aux } : {}) });
    say(area, "approx", `${fromName} to ${to}, amount ${amt}${both ? ", both ways" : ", one way"}${auxNote}.${guess}${d.scale ? " The amount was rescaled for our knob's reach; the reaches themselves are unconfirmed." : ""}`);
  }
  // a source that moves a macro: ours cannot, so it is wired straight to whatever that macro moves
  for (const w of waiting) {
    const mine = macroOf.get(w.macro), dests = mine === undefined ? [] : macroDests[mine]!.filter((d) => MOD_DESTS.includes(d.dest));
    if (!dests.length) { say("Connections", "missing", `${w.from} to Macro ${w.macro + 1}: nothing that macro moves could be carried over.`); continue; }
    for (const d of dests) if ((s.matrix as MatrixRow[]).length < 8) (s.matrix as MatrixRow[]).push({ source: w.src, dest: d.dest, amount: round(clamp((w.amount * d.amount) / 100, -100, 100)), way: w.way });
    say("Connections", "approx", `${w.from} to Macro ${w.macro + 1}: ours cannot turn a macro from a source, so ${w.from} is wired straight to what that macro moves.`);
  }
  for (const [n, mine] of macroOf) {
    const m = get(`Macro${n}`), name = typeof m?.extras.name === "string" ? m.extras.name : `Macro ${n + 1}`;
    s[`macro${mine + 1}Name`] = name.slice(0, 24); s[`macro${mine + 1}`] = round(clamp(num(m?.params.kParamValue) ?? 0, 0, 100));
    say("Macros", "exact", `Macro ${n + 1} “${name}” is our Macro ${mine + 1}, left at ${s[`macro${mine + 1}`] as number}%.`);
  }

  const order3: How[] = ["exact", "approx", "missing"];
  const counts = { exact: 0, approx: 0, missing: 0 } as Record<How, number>;
  for (const l of lines) counts[l.how]++;
  return { state: clean(s), lines: lines.sort((a, b) => order3.indexOf(a.how) - order3.indexOf(b.how)), tables, counts };
}
