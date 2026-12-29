// Automation: a line drawn along the song that moves a setting while it plays (a track's level or pan, any
// numeric setting of one of its effects, or, on a synth track, any knob of the synth: `s:<knob>`). Plain data and rules; `Transport` reads `automate` as the song plays.
// A lane is a list of points; between two points the setting moves in a straight line, before the first and
// after the last it stays where that point put it. A lane with no points leaves the setting alone.
import { specOf, type Device } from "./devices";
import { MACRO_DESTS, PARAMS } from "../synth/params";
import { BPM_MAX, BPM_MIN, FADE_MAX, TUNE_MAX, type Pad } from "./drums";

/** `at`: sixteenth steps from the start of the song. `v`: 0 (the setting's lowest) to 1 (its highest). */
export interface AutoPoint { at: number; v: number; /** how the line from this point to the next is bent: 0 straight, towards 1 it leaves late, towards -1 it leaves early */ c?: number }
/** A bend of this much means the line does not travel at all: it stays at its point until the next one, and jumps. Lines that move a switch or a menu are made of these. */
export const HOLD = 2;
/** Points sit on twenty-fourths of a step, as notes do: that holds thirty-seconds, sixty-fourths and their triplets exactly. */
export const FINE = 24;
const fine = (x: number) => Math.round(x * FINE) / FINE;
/** A bent line: where a share of the way along (0 to 1) has got to, for a bend of -1 to 1. */
export const bent = (t: number, c = 0): number => (c === HOLD ? (t < 1 ? 0 : 1) : c === 0 ? t : c > 0 ? t ** (1 + 3 * c) : 1 - (1 - t) ** (1 - 3 * c));
export interface AutoLane { target: string; points: AutoPoint[] }
export interface AutoTarget { id: string; label: string; min: number; max: number; step: number; unit?: string; log?: boolean; /** the heading it is listed under */ group: string; /** a switch or a menu: the names of its places, and its line moves in jumps */ choices?: readonly string[] }
export const MAX_LANES = 16, MAX_POINTS = 1024;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/**
 * A line that belongs to a clip: it moves a setting of the clip's track while the clip plays, and wins over the
 * track's own lane for that setting. `loop`: how many steps it lasts before it starts again (left out: as long as
 * the clip), so a line of three beats can turn under a clip of four. `from`: how far into itself it begins.
 */
export interface ClipEnv { target: string; points: AutoPoint[]; loop?: number; from?: number }
/** What is needed of a clip to play its lines. */
export interface EnvClip { start: number; bars: number; off?: boolean; env?: ClipEnv[] }
export type Strip = { level: number; pan: number; devices: Device[]; auto?: AutoLane[]; patch?: object; sampler?: object; pads?: Pad[]; noteFx?: Device[]; clips?: readonly EnvClip[]; /** the master: its level is the song's volume and it has no pan */ master?: boolean; /** the master: the song's tempo */ tempo?: number };
/** The sampler's knobs a lane can move (`m:<knob>`). */
const SAMPLER: AutoTarget[] = [["start", "Start", 0, 99, "%"], ["length", "Length", 1, 100, "%"], ["tune", "Tune", -24, 24, "st"], ["attack", "Fade in", 1, 2000, "ms"], ["release", "Fade out", 1, 5000, "ms"], ["level", "Level", 0, 100, ""]].map(([id, label, min, max, unit]) => ({ id: `m:${id}`, label: label as string, min: min as number, max: max as number, step: 1, unit: (unit as string) || undefined, log: unit === "ms", group: "Sampler" }));
/**
 * The synth's knobs a lane can move: every continuous one, except the tempo (the song sets it) and two that
 * rebuild something too heavy to do many times a second (random phase, reverb size).
 */
export const SYNTH_TARGETS: string[] = MACRO_DESTS.filter((id) => !["none", "bpm", "randomPhase", "reverbSize"].includes(id));
const SYNTH: AutoTarget[] = SYNTH_TARGETS.map((id) => { const p = PARAMS[id]!; return { id: `s:${id}`, label: p.label, min: p.min!, max: p.max!, step: p.step ?? 1, unit: p.unit, log: p.log, group: `Synth: ${p.group}` }; });

/** The synth's switches and menus a lane can move. The ones left out choose where a source is sent, belong to the keys (the arpeggiator), or are not part of the sound. */
const SYNTH_STEPS = new Map<string, readonly (string | boolean)[]>(Object.values(PARAMS).filter((p) => p.kind !== "range" && !/Dest|^clickOn$|^arp|^vowel|^voiceMode$|^legato$|^glideMode$|Trig$|Table$|^table$/.test(p.id)).map((p) => [p.id as string, p.kind === "toggle" ? [false, true] : p.choices ?? []] as [string, readonly (string | boolean)[]]).filter(([, c]) => c.length > 1));
const SYNTH_SWITCHES: AutoTarget[] = [...SYNTH_STEPS].map(([id, values]) => { const p = PARAMS[id]!; return { id: `s:${id}`, label: p.label, min: 0, max: values.length - 1, step: 1, group: `Synth: ${p.group}`, choices: p.kind === "toggle" ? ["Off", "On"] : values.map((v) => p.names?.[v as string] ?? String(v)) }; });
const SYNTH_ALL = [...SYNTH, ...SYNTH_SWITCHES].map((t, i) => ({ t, i })).sort((a, b) => (a.t.group === b.t.group ? a.i - b.i : 0)).map((x) => x.t);
/** The song's tempo, on the master only. */
export const TEMPO: AutoTarget = { id: "tempo", label: "Tempo", min: BPM_MIN, max: BPM_MAX, step: 0.1, unit: "bpm", group: "Song" };
const PAD: [keyof Pad, string, number, number, number, string?, boolean?][] = [["level", "Level", 0, 100, 1], ["pan", "Pan", -100, 100, 1], ["tune", "Tune", -TUNE_MAX, TUNE_MAX, 1, "st"], ["decay", "Decay", 25, 400, 1, "%", true], ["tone", "Tone", -100, 100, 1], ["start", "Start", 0, 95, 1, "%"], ["length", "Length", 5, 100, 1, "%"], ["fade", "Fade out", 0, FADE_MAX, 10, "ms"]];
/** The settings of one effect: its switch, its knobs, its switches and menus. Which track it listens to is left out: changing that plugs it in afresh. */
const ofDevice = (d: Device, i: number, pre: "d" | "n"): AutoTarget[] => { const spec = specOf(d.kind); if (!spec) return []; const name = `${i + 1} ${spec.name}`, group = pre === "n" ? "Note effects" : "Effects";
  return [{ id: `${pre}:${d.id}:on`, label: `${name}: on or off`, min: 0, max: 1, step: 1, group, choices: ["Off", "On"] }, ...spec.params.filter((p) => p.id !== "side").map((p): AutoTarget => ({ id: `${pre}:${d.id}:${p.id}`, label: `${name}: ${p.group ? `${p.group} ` : ""}${p.label}`, min: p.min, max: p.max, step: p.step, unit: p.unit, log: p.log, group, ...(p.choices ? { choices: p.choices } : {}) }))]; };
/** What can be automated on a track: its level, pan and sends, every setting of every effect, its synth or sampler, its drum pads and its note effects. On the master: the volume, the tempo and the effects. */
export function targetsOf(t: { devices: Device[]; patch?: object; sampler?: object; pads?: Pad[]; noteFx?: Device[]; master?: boolean; /** set on tracks only */ kind?: string }): AutoTarget[] {
  const out: AutoTarget[] = t.master ? [{ id: "level", label: "Master volume", min: 0, max: 100, step: 1, group: "Master" }, TEMPO] : [{ id: "level", label: "Track level", min: 0, max: 100, step: 1, group: "Track" }, { id: "pan", label: "Track pan", min: -100, max: 100, step: 1, group: "Track" }];
  t.devices.forEach((d, i) => out.push(...ofDevice(d, i, "d")));
  // a track (not a return, not the master) can also have what it sends to each return track moved
  if (t.kind) for (const [id, name] of [["ra", "A"], ["rb", "B"]] as const) out.push({ id: `send:${id}`, label: `Send to return ${name}`, min: 0, max: 100, step: 1, group: "Track" });
  if (t.sampler) out.push(...SAMPLER); else if (t.patch) out.push(...SYNTH_ALL);
  for (const p of t.pads ?? []) for (const [id, label, min, max, step, unit, log] of PAD) if (p.sample ? id !== "decay" && id !== "tone" : id !== "start" && id !== "length" && id !== "fade") out.push({ id: `p:${p.id}:${id}`, label: `${p.name}: ${label}`, min, max, step, unit, log, group: "Drum pads" });
  (t.noteFx ?? []).forEach((d, i) => out.push(...ofDevice(d, i, "n")));
  return out;
}
/** A lane's 0-to-1 value as the setting's own value (a frequency or time moves in ratios, as its slider does). */
export const fromUnit = (t: Pick<AutoTarget, "min" | "max" | "step" | "log">, v: number): number => { const x = clamp(v, 0, 1), raw = t.log && t.min > 0 ? t.min * (t.max / t.min) ** x : t.min + (t.max - t.min) * x; return Number(clamp(Math.round(raw / t.step) * t.step, t.min, t.max).toFixed(4)); };
export const toUnit = (t: Pick<AutoTarget, "min" | "max" | "log">, value: number): number => clamp(t.log && t.min > 0 ? Math.log(Math.max(t.min, value) / t.min) / Math.log(t.max / t.min) : (value - t.min) / (t.max - t.min), 0, 1);
/** A 0-to-1 value of a setting in words, as its knob shows it. */
export const valueText = (t: AutoTarget, v: number): string => { const x = fromUnit(t, v); return t.choices ? t.choices[x] ?? String(x) : /(^|:)pan$/.test(t.id) ? (x === 0 ? "centre" : `${Math.abs(x)} ${x < 0 ? "left" : "right"}`) : t.unit === "Hz" && x >= 1000 ? `${Number((x / 1000).toFixed(2))} kHz` : `${x}${t.unit ? ` ${t.unit}` : ""}`; };
/** What someone typed for a setting ("2.5 kHz", "-6", "30 left", "High-pass"), as its 0-to-1 value; nothing when it cannot be read. */
export function parseValue(t: AutoTarget, typed: string): number | undefined {
  const s = typed.trim().toLowerCase(); if (!s) return undefined;
  if (t.choices) { const names = t.choices.map((c) => c.toLowerCase()), i = names.includes(s) ? names.indexOf(s) : names.findIndex((c) => c.startsWith(s)); return i < 0 ? undefined : i / (names.length - 1); }
  if (/(^|:)pan$/.test(t.id) && /^(c|centre|center)$/.test(s)) return toUnit(t, 0);
  const m = /^([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+))\s*([a-z%]*)/.exec(s.replace("−", "-")); if (!m) return undefined;
  const n = Number(m[1]!.replace(",", ".")), word = m[2]!; if (!Number.isFinite(n)) return undefined;
  return toUnit(t, n * (/^k/.test(word) && t.unit === "Hz" ? 1000 : word === "s" && t.unit === "ms" ? 1000 : /^l/.test(word) && t.min < 0 ? -1 : 1));
}
/** Points made right for what they move: on a switch or a menu each sits exactly on one of its places and the line jumps; on anything else no piece of the line does. */
export function fitPoints(points: AutoPoint[], t: Pick<AutoTarget, "choices"> | undefined): AutoPoint[] {
  if (!t) return points;
  const n = (t.choices?.length ?? 1) - 1, right = (p: AutoPoint) => (t.choices ? p.c === HOLD && Math.abs(p.v * n - Math.round(p.v * n)) < 1e-9 : p.c !== HOLD);
  return points.every(right) ? points : points.map((p) => (right(p) ? p : t.choices ? { at: p.at, v: Math.round(p.v * n) / n, c: HOLD } : { at: p.at, v: p.v }));
}
/** Where a lane puts its setting at a place in the song, 0 to 1; nothing when the lane is empty. */
export function valueAt(points: readonly AutoPoint[], step: number): number | undefined {
  if (!points.length) return undefined;
  if (step <= points[0]!.at) return points[0]!.v;
  for (let i = 1; i < points.length; i++) { const a = points[i - 1]!, b = points[i]!; if (step <= b.at) return b.at === a.at ? b.v : a.v + (b.v - a.v) * bent((step - a.at) / (b.at - a.at), a.c); }
  return points[points.length - 1]!.v;
}
type Lanes = { auto?: AutoLane[]; clips?: readonly EnvClip[] };
const drawn = (x: Lanes) => (x.auto ?? []).some((l) => l.points.length > 0) || (x.clips ?? []).some((c) => !c.off && (c.env ?? []).some((e) => e.points.length > 0));
type WholeSong = { bpm?: number; tracks: Strip[]; returns?: (Omit<Strip, "patch" | "sampler"> & { id: string })[]; volume?: number; masterFx?: Device[]; masterAuto?: AutoLane[] };
export const hasAutomation = (s: { tracks: Lanes[]; returns?: Lanes[]; masterAuto?: AutoLane[] }) => s.tracks.some(drawn) || (s.returns ?? []).some(drawn) || drawn({ auto: s.masterAuto });
/** The master as a strip a lane can move: its level is the song's volume. */
export const masterStrip = (s: { bpm?: number; volume?: number; masterFx?: Device[]; masterAuto?: AutoLane[] }): Strip => ({ level: s.volume ?? 85, pan: 0, devices: s.masterFx ?? [], auto: s.masterAuto ?? [], master: true, tempo: s.bpm });
/** How long one turn of a clip's line is, in steps. */
export const envSteps = (c: Pick<EnvClip, "bars">, e: Pick<ClipEnv, "loop">): number => e.loop ?? c.bars * 16;
/** Where a clip's line puts its setting, so many steps into the clip. */
export function envAt(c: Pick<EnvClip, "bars">, e: ClipEnv, local: number): number | undefined { const len = envSteps(c, e), x = local + (e.from ?? 0); return valueAt(e.points, e.loop ? x - Math.floor(x / len) * len : x); }
// A synth track's sound with its automated knobs moved. The last answer for each sound is kept, so that while
// the values stand still the same object comes back and the synth is not told to change when nothing has.
const patched = new WeakMap<object, { key: string; out: object }>();
function withKnobs(patch: object, moves: [string, unknown][]): object {
  const real = moves.filter(([id, v]) => (patch as Record<string, unknown>)[id] !== v);
  if (!real.length) return patch;
  const key = real.map(([id, v]) => `${id}=${v}`).join(","), had = patched.get(patch);
  if (had?.key === key) return had.out;
  const out = { ...patch, ...Object.fromEntries(real) }; patched.set(patch, { key, out });
  return out;
}
/** One track with its automation applied for a place in the song. The same object when nothing is automated. */
export function automateTrack<T extends Strip>(t: T, step: number, /** targets whose lanes are switched off for now (the control was moved by hand) */ skip?: (target: string) => boolean): T {
  const put = new Map<string, number>();
  for (const l of t.auto ?? []) { if (skip?.(l.target)) continue; const v = valueAt(l.points, step); if (v !== undefined) put.set(l.target, v); }
  // the clip that is playing here has the last word
  const clip = t.clips?.find((c) => step >= c.start * 16 && step < (c.start + c.bars) * 16);
  if (clip && !clip.off) for (const e of clip.env ?? []) { if (skip?.(e.target)) continue; const v = envAt(clip, e, step - clip.start * 16); if (v !== undefined) put.set(e.target, v); }
  if (!put.size) return t;
  const moves: [string, number][] = [];
  for (const target of targetsOf(t)) { const v = put.get(target.id); if (v !== undefined) moves.push([target.id, fromUnit(target, v)]); }
  return placeTargets(t, moves);
}
/** Settings that are read when a hit or a note is handed over, not while it sounds. */
const atStart = (target: string) => target.startsWith("p:") || target.startsWith("n:");
/** The song as its hits and notes at one step should find it: the drum pads and note effects moved to where their lines say. The rest is left alone. */
export function automateEvents<S extends WholeSong>(song: S, step: number, off?: ReadonlySet<string>): S {
  const has = (t: Strip) => (t.auto ?? []).some((l) => atStart(l.target) && l.points.length) || (t.clips ?? []).some((c) => (c.env ?? []).some((e) => atStart(e.target)));
  return song.tracks.some(has) ? { ...song, tracks: song.tracks.map((t) => (has(t) ? automateTrack(t, step, (target) => !atStart(target) || !!off?.has(overKey((t as { id?: string }).id ?? "", target))) : t)) } : song;
}
/** A strip with some of its settings put at these values. */
export function placeTargets<T extends Strip>(t: T, moves: readonly [string, number][]): T {
  const knobs: [string, unknown][] = []; let next: T = t;
  for (const [id0, value] of moves) {
    if (id0 === "level") next = { ...next, level: value }; else if (id0 === "tempo") next = { ...next, tempo: value }; else if (id0 === "pan") next = { ...next, pan: value };
    else if (id0.startsWith("send:")) { const id = id0.slice(5), had = (next as { sends?: Record<string, number> }).sends; if (had?.[id] !== value) next = { ...next, sends: { ...had, [id]: value } }; }
    else if (id0.startsWith("s:")) { const id = id0.slice(2); knobs.push([id, SYNTH_STEPS.get(id)?.[value] ?? value]); }
    else if (id0.startsWith("m:")) { if (next.sampler && (next.sampler as Record<string, unknown>)[id0.slice(2)] !== value) next = { ...next, sampler: { ...next.sampler, [id0.slice(2)]: value } }; }
    else if (id0.startsWith("p:")) { const [, id, param] = id0.split(":"); if (next.pads) next = { ...next, pads: next.pads.map((p) => (p.id === id ? { ...p, [param!]: value } : p)) }; }
    else { const [pre, id, param] = id0.split(":"), move = (d: Device): Device => (d.id !== id ? d : param === "on" ? { ...d, on: value > 0 } : { ...d, p: { ...d.p, [param!]: value } });
      next = pre === "n" ? { ...next, noteFx: (next.noteFx ?? []).map(move) } : { ...next, devices: next.devices.map(move) }; } }
  if (knobs.length && t.patch) { const patch = withKnobs(t.patch, knobs); if (patch !== t.patch) next = { ...next, patch }; }
  return next;
}
/** The song as it stands at a place along it: every automated setting moved to where its lane says. */
export function automate<S extends WholeSong>(song: S, step: number, /** lanes switched off for now, as `overKey` names them */ off?: ReadonlySet<string>): S {
  if (!hasAutomation(song)) return song;
  const skip = (id: string) => (off?.size ? (target: string) => off.has(overKey(id, target)) : undefined);
  const tracks = song.tracks.map((t) => automateTrack(t, step, skip((t as { id?: string }).id ?? ""))), returns = (song.returns ?? []).map((r) => automateTrack(r, step, skip(r.id)));
  let next: S = tracks.every((t, i) => t === song.tracks[i]) ? song : { ...song, tracks };
  if (returns.some((r, i) => r !== song.returns![i])) next = { ...next, returns };
  if (drawn({ auto: song.masterAuto })) { const m = masterStrip(song), moved = automateTrack(m, step, skip("master")); if (moved !== m) next = { ...next, volume: moved.level, masterFx: moved.devices };
    // a synth keeps the tempo in its sound, for its own LFOs and echoes that run in beats
    if (moved.tempo !== undefined && moved.tempo !== song.bpm) next = { ...next, bpm: moved.tempo, tracks: next.tracks.map((t) => (t.patch ? { ...t, patch: withKnobs(t.patch, [["bpm", moved.tempo]]) } : t)) }; }
  return next;
}
/**
 * A stretch of the song has moved (a clip was dragged): its automation goes with it. Points inside the old
 * stretch are moved by the same distance (copied when the clip was copied), replacing whatever was drawn
 * where they land. A lane with nothing in the old stretch is left alone.
 */
export function carryAuto(lanes: AutoLane[], from: number, to: number, length: number, copy = false): AutoLane[] {
  if (from === to) return lanes;
  let changed = false;
  const out = lanes.map((l) => { const moved = l.points.filter((p) => p.at >= from && p.at < from + length); if (!moved.length) return l; changed = true;
    const keep = l.points.filter((p) => (copy || !moved.includes(p)) && !(p.at >= to && p.at < to + length));
    return { ...l, points: sorted([...keep, ...moved.map((p) => ({ ...p, at: p.at + to - from }))]).slice(0, MAX_POINTS) }; });
  return changed ? out : lanes;
}
/**
 * A pass of recording: one control being held and moved, from the moment it is taken hold of to the moment it
 * is let go. `old` is the lane as it was before the pass, so that what the pass goes over is replaced and the
 * line on either side of it stays exactly as it was.
 */
interface TakeLane { strip: string; target: string; old: AutoPoint[]; made: AutoPoint[]; last: number }
export interface Take { lanes: Map<string, TakeLane>; /** something could not be written: every lane is used, or a lane holds all the points it can */ full: boolean }
export const newTake = (): Take => ({ lanes: new Map(), full: false });
/** How far a recorded line may be from the movement that was made, as a share of the setting's range, when it is tidied to fewer points. */
export const RECORD_SLACK = 0.008;
const written = (e: TakeLane) => splicePoints(e.old, e.made, e.made[0]!.at, e.last);
/** A pass that is over: the value is held to where the control was let go, and the points it does not need are taken out. */
function closed(e: TakeLane): AutoPoint[] {
  const end = e.made[e.made.length - 1]!, made = e.last > end.at ? [...e.made, { ...end, at: e.last }] : e.made;
  return splicePoints(e.old, thinPoints(made, RECORD_SLACK), made[0]!.at, e.last);
}
/**
 * Recording automation: the song was `before`, a control was moved and it is now `after`. Every setting that
 * a lane could move and that differs gets a point at this place in the song, on its lane (a new lane when
 * the track has room; when it has none, that setting is not recorded and the take says it is full). With a
 * `take`, what the lane held where the pass goes over is replaced; without one, the point is just added.
 */
export function recordMoves<S extends WholeSong>(before: S, after: S, step: number, steps: number, take?: Take): S {
  const one = <T extends Strip>(a: T, b: T, strip: string): AutoLane[] | undefined => {
    let lanes = b.auto ?? [], touched = false;
    for (const t of targetsOf(b)) { const was = readTarget(a, t.id), now = readTarget(b, t.id); if (was === undefined || now === undefined || was === now) continue;
      let i = lanes.findIndex((l) => l.target === t.id); if (i < 0) { const grown = addLane(lanes, b, t.id); if (grown === lanes) { if (take) take.full = true; continue; } lanes = grown; i = lanes.length - 1; }
      if (!take) { const put = putPoint(lanes, i, { at: step, v: toUnit(t, now), ...(t.choices ? { c: HOLD } : {}) }, steps); if (put.index >= 0) { lanes = put.lanes; touched = true; } continue; }
      const key = overKey(strip, t.id), had = take.lanes.get(key), set = (points: AutoPoint[]) => { lanes = lanes.map((l, k) => (k === i ? { ...l, points } : l)); };
      if (had && step < had.last - 1) set(closed(had));   // the song has gone back to the start of its loop: that pass is over
      const e: TakeLane = had && step >= had.last - 1 ? had : { strip, target: t.id, old: lanes[i]!.points, made: [], last: clamp(step, 0, steps) };
      const jumps = !!t.choices, p = tidyPoint({ at: Math.max(step, e.last), v: toUnit(t, now), ...(jumps ? { c: HOLD } : {}) }, steps), end = e.made[e.made.length - 1];
      const made = [...e.made.filter((x) => x.at < p.at), ...(end && !jumps && p.at - end.at > 1 ? [{ at: p.at - 1, v: end.v }] : []), p];   // a control that was held still stays where it was until it moves
      const next = { ...e, made, last: p.at }, points = written(next); if (points.length > MAX_POINTS) { take.full = true; continue; }
      take.lanes.set(key, next); set(points); touched = true; }
    return touched ? lanes : undefined;
  };
  let next = after;
  const tracks = after.tracks.map((b, i) => { const a = before.tracks[i], id = (b as { id?: string }).id; const lanes = a && (a as { id?: string }).id === id ? one(a, b, id ?? "") : undefined; return lanes ? { ...b, auto: lanes } : b; });
  if (tracks.some((t, i) => t !== after.tracks[i])) next = { ...next, tracks };
  const returns = (after.returns ?? []).map((b) => { const a = (before.returns ?? []).find((x) => x.id === b.id); const lanes = a ? one(a, b, b.id) : undefined; return lanes ? { ...b, auto: lanes } : b; });
  if (returns.some((r, i) => r !== after.returns![i])) next = { ...next, returns };
  const m = one(masterStrip(before), masterStrip(after), "master"); if (m) next = { ...next, masterAuto: m };
  return next;
}
/** One lane's points put in place, wherever in the song the lane is. */
function withPoints<S extends WholeSong>(song: S, e: TakeLane, points: AutoPoint[]): S {
  const put = (lanes: AutoLane[] | undefined) => (lanes ?? []).map((l) => (l.target === e.target ? { ...l, points: points.slice(0, MAX_POINTS) } : l));
  if (e.strip === "master") return { ...song, masterAuto: put(song.masterAuto) };
  return { ...song, tracks: song.tracks.map((t) => ((t as { id?: string }).id === e.strip ? { ...t, auto: put(t.auto) } : t)), ...(song.returns ? { returns: song.returns.map((r) => (r.id === e.strip ? { ...r, auto: put(r.auto) } : r)) } : {}) };
}
const pointsOf = (song: WholeSong, e: TakeLane): AutoPoint[] => (e.strip === "master" ? song.masterAuto : (song.tracks.find((t) => (t as { id?: string }).id === e.strip) ?? song.returns?.find((r) => r.id === e.strip))?.auto)?.find((l) => l.target === e.target)?.points ?? [];
/** The song has played on while a control is held: the pass reaches this far now. When a loop has gone round, the pass is written and a new one starts where the loop does. */
export function followTake<S extends WholeSong>(song: S, take: Take, step: number, steps: number): S {
  let next = song;
  for (const [key, e] of take.lanes) {
    if (step >= e.last - 1) { if (step > e.last) take.lanes.set(key, { ...e, last: Math.min(step, steps) }); continue; }
    next = withPoints(next, e, closed(e));
    const fresh: TakeLane = { ...e, old: pointsOf(next, e), made: [{ ...e.made[e.made.length - 1]!, at: step }], last: step };
    take.lanes.set(key, fresh); next = withPoints(next, fresh, written(fresh));
  }
  return next;
}
/** The control was let go (or the song or the recording stopped): each pass is held to where the song is, when that is further on, tidied to as few points as follow the movement, and done. */
export function finishTake<S extends WholeSong>(song: S, take: Take, step: number, steps: number): S {
  let next = song;
  for (const e of take.lanes.values()) next = withPoints(next, e, closed({ ...e, last: clamp(fine(step), e.last, Math.max(e.last, steps)) }));
  take.lanes.clear(); take.full = false;
  return next;
}
/** The name of one lane of one strip (a track's id, a return's id, or "master"), for the list of lanes switched off. */
export const overKey = (strip: string, target: string) => `${strip}|${target}`;
/**
 * A control was moved by hand: the song was `before` and is now `after`. Gives the lanes (as `overKey` names
 * them) that have points and whose setting was changed, so that they can be switched off until the learner
 * asks for the automation back.
 */
export function movedLanes<S extends WholeSong>(before: S, after: S): string[] {
  const out: string[] = [];
  const one = (id: string, a: Strip | undefined, b: Strip) => { if (!a) return; const seen = new Set<string>(); for (const l of [...(b.auto ?? []), ...(b.clips ?? []).flatMap((c) => c.env ?? [])]) if (l.points.length && !seen.has(l.target)) { seen.add(l.target); if (readTarget(a, l.target) !== readTarget(b, l.target)) out.push(overKey(id, l.target)); } };
  after.tracks.forEach((b, i) => { const a = before.tracks[i], id = (b as { id?: string }).id ?? ""; if (a && (a as { id?: string }).id === id) one(id, a, b); });
  (after.returns ?? []).forEach((b) => one(b.id, (before.returns ?? []).find((x) => x.id === b.id), b));
  one("master", masterStrip(before), masterStrip(after));
  return out;
}
/** A strip's present value for a target, by the target's id; nothing when it has no such setting. */
export function readTarget(t: Strip, id: string): number | undefined {
  if (id === "level") return t.level; if (id === "tempo") return t.tempo; if (id === "pan") return t.pan;
  if (id.startsWith("send:")) return (t as { sends?: Record<string, number> }).sends?.[id.slice(5)] ?? 0;
  if (id.startsWith("s:") && SYNTH_STEPS.has(id.slice(2))) { const i = t.patch ? SYNTH_STEPS.get(id.slice(2))!.indexOf((t.patch as Record<string, string | boolean>)[id.slice(2)]!) : -1; return i < 0 ? undefined : i; }
  if (id.startsWith("s:")) return (t.patch as Record<string, unknown> | undefined)?.[id.slice(2)] as number | undefined;
  if (id.startsWith("m:")) return (t.sampler as Record<string, unknown> | undefined)?.[id.slice(2)] as number | undefined;
  const [pre, dev, param] = id.split(":");
  if (pre === "p") { const p = t.pads?.find((x) => x.id === dev); return p ? (p[param as keyof Pad] as number | undefined) ?? (param === "decay" ? 100 : 0) : undefined; }
  const d = (pre === "n" ? t.noteFx ?? [] : t.devices).find((x) => x.id === dev); if (d && param === "on") return d.on ? 1 : 0; return d ? d.p[param!] ?? specOf(d.kind)?.params.find((p) => p.id === param)?.def : undefined;
}

/**
 * The effects of a track after a change made on screen. While the song plays the screen shows automated knobs
 * where their lines have put them (`shown`), so a change to one knob comes back with all of those in it: only
 * what differs from what was shown is the learner's, and the rest keeps the settings the song holds (`base`).
 */
export function handChange(base: Device[], shown: Device[], next: Device[]): Device[] {
  if (base === shown) return next;
  return next.map((d) => { const was = shown.find((x) => x.id === d.id), own = base.find((x) => x.id === d.id); if (!was || !own || was.kind !== d.kind) return d;
    return { ...d, on: d.on === was.on ? own.on : d.on, p: { ...own.p, ...Object.fromEntries(Object.entries(d.p).filter(([k, v]) => was.p[k] !== v)) } }; });
}

// ---- edits ----
const sorted = (points: AutoPoint[]) => points.slice().sort((a, b) => a.at - b.at);
export const tidyPoint = (p: AutoPoint, steps: number): AutoPoint => ({ at: clamp(fine(p.at), 0, steps), v: Number(clamp(p.v, 0, 1).toFixed(6)), ...(p.c === HOLD ? { c: HOLD } : Number.isFinite(p.c) && Math.abs(p.c!) >= 0.02 ? { c: Number(clamp(p.c!, -1, 1).toFixed(2)) } : {}) });
const onGrid = (x: number, snap: number) => fine(Math.round(x / snap) * snap);
/** The same line with a point of its own at a place. A bent piece that is cut there becomes short straight pieces, so its shape is kept. */
function cutAt(points: AutoPoint[], at: number): AutoPoint[] {
  if (!points.length || points.some((p) => p.at === at)) return points;
  const i = points.findIndex((p) => p.at > at), a = points[i - 1], b = points[i], here: AutoPoint = { at, v: Number(valueAt(points, at)!.toFixed(6)), ...((a ?? b)?.c === HOLD ? { c: HOLD } : {}) };
  if (!a || !b || !a.c || a.c === HOLD) return sorted([...points, here]);
  const places = new Set([at]); for (let k = 1; k < 8; k++) places.add(b.at - a.at >= 8 ? Math.round(a.at + ((b.at - a.at) * k) / 8) : fine(a.at + ((b.at - a.at) * k) / 8));
  const between = [...places].filter((x) => x > a.at && x < b.at).map((x) => ({ at: x, v: Number(valueAt(points, x)!.toFixed(4)) }));
  return sorted([...points.slice(0, i - 1), { at: a.at, v: a.v }, ...between, ...points.slice(i)]);
}
/** A line is pinned a step outside a stretch that sits on whole steps, and closer when it does not. */
export const gapAt = (from: number, to: number) => (Number.isInteger(from) && Number.isInteger(to) ? 1 : 0.25);
/** New points over a stretch (both ends included), with the line on either side of the stretch kept exactly as it was. */
export function splicePoints(old: AutoPoint[], made: AutoPoint[], from: number, to: number, /** how far outside the stretch the old line is pinned, in steps */ gap = gapAt(from, to)): AutoPoint[] {
  if (!old.length) return made;
  const left = Math.max(0, fine(from - gap)), cut = cutAt(from > 0 ? cutAt(old, left) : old, fine(to + gap));
  return [...cut.filter((p) => p.at < from).map((p, i, all) => (i === all.length - 1 && p.c && p.c !== HOLD ? { at: p.at, v: p.v } : p)), ...made, ...cut.filter((p) => p.at > to)];
}
/**
 * As few points as follow the same line to within `slack` (a share of the setting's range). The point furthest
 * from a straight line is kept, and each side of it is looked at again, until nothing is further off than that.
 * A piece that was bent by hand is left as it is.
 */
export function thinPoints(points: AutoPoint[], slack: number): AutoPoint[] {
  // a line that jumps needs a point only where it jumps
  if (points.length && points.every((p) => p.c === HOLD)) return points.filter((p, i) => i === 0 || p.v !== points[i - 1]!.v);
  if (points.length < 3) return points;
  const keep = new Set([0, points.length - 1]); points.forEach((p, i) => { if (p.c && i < points.length - 1) { keep.add(i); keep.add(i + 1); } });
  const fixed = [...keep].sort((a, b) => a - b), todo: [number, number][] = fixed.slice(1).map((b, i) => [fixed[i]!, b]);
  while (todo.length) { const [a, b] = todo.pop()!, p = points[a]!, q = points[b]!; let worst = -1, far = slack + 1e-9;
    for (let i = a + 1; i < b; i++) { const x = points[i]!, off = Math.abs(x.v - (p.v + ((q.v - p.v) * (x.at - p.at)) / (q.at - p.at))); if (off > far) { far = off; worst = i; } }
    if (worst > 0) { keep.add(worst); todo.push([a, worst], [worst, b]); } }
  return points.filter((_, i) => keep.has(i));
}
/** How far Simplify may move a line: two hundredths of the setting's range. */
export const SIMPLIFY_SLACK = 0.02;
/** A lane with the points it does not need taken out, over the whole song or one stretch of it. The same lanes when there is nothing to take out. */
export function simplifyLane(lanes: AutoLane[], i: number, slack = SIMPLIFY_SLACK, from = 0, to = Infinity): AutoLane[] {
  const lane = lanes[i]; if (!lane) return lanes;
  const inside = lane.points.filter((p) => p.at >= from && p.at <= to), thin = thinPoints(inside, slack);
  return thin.length === inside.length ? lanes : lanes.map((l, k) => (k === i ? { ...l, points: [...lane.points.filter((p) => p.at < from), ...thin, ...lane.points.filter((p) => p.at > to)] } : l));
}
/**
 * Drawing by hand: the pointer went from one place to another, and the line follows it. With a `width` of more
 * than one step the line is made of flat stretches that wide, as a pencil that keeps to the grid draws it; a
 * width of one follows the hand. Gives the lanes and the stretch that was drawn on.
 */
export function paintLane(lanes: AutoLane[], i: number, a: { at: number; v: number }, b: { at: number; v: number }, width: number, steps: number, /** the lane was empty when the stroke began: there is no older line to go back to on either side */ fresh = false): { lanes: AutoLane[]; from: number; to: number } {
  const lane = lanes[i], w = Math.max(1 / FINE, width), edge = Math.min(1, w), cell = (x: number) => clamp(Math.floor(x / w + 1e-9), 0, Math.ceil(steps / w) - 1); if (!lane) return { lanes, from: 0, to: 0 };
  const ca = cell(a.at), cb = cell(b.at), lo = Math.min(ca, cb), hi = Math.max(ca, cb), made: AutoPoint[] = [];
  for (let c = lo; c <= hi; c++) { const v = ca === cb ? b.v : a.v + ((b.v - a.v) * (c - ca)) / (cb - ca), first = tidyPoint({ at: c * w, v }, steps), last = fine(Math.min(steps, (c + 1) * w - edge)); made.push(first); if (last > first.at) made.push({ at: last, v: first.v }); }
  const from = fine(lo * w), to = fine(Math.min(steps, (hi + 1) * w - edge)), points = fresh ? sorted([...lane.points.filter((p) => p.at < from || p.at > to), ...made]) : splicePoints(lane.points, made, from, to, edge);
  return points.length > MAX_POINTS ? { lanes, from, to } : { lanes: lanes.map((l, k) => (k === i ? { ...l, points } : l)), from, to };
}
// ---- part of a line: copied, pasted, moved, stretched ----
/** A piece of a line on its own: its length in steps, and its points counted from its start. Both ends always have a point. */
export interface LinePiece { length: number; points: AutoPoint[] }
export function copyPiece(points: AutoPoint[], from: number, to: number): LinePiece | undefined {
  if (!points.length || to < from) return undefined;
  const inside = cutAt(cutAt(points, from), to).filter((p) => p.at >= from && p.at <= to);
  return { length: to - from, points: inside.map((p, i) => ({ at: p.at - from, v: p.v, ...(p.c && i < inside.length - 1 ? { c: p.c } : {}) })) };
}
/** Put a piece down with its start at a place, moved up or down by `lift`, over whatever was there. A piece that would run past the end of the song is moved back to fit. */
export function pastePiece(points: AutoPoint[], piece: LinePiece, at: number, steps: number, lift = 0): { points: AutoPoint[]; from: number; to: number } {
  const length = Math.min(piece.length, steps), from = clamp(fine(at), 0, steps - length), to = from + length;
  const made = piece.points.filter((p) => p.at <= length).map((p) => tidyPoint({ ...p, at: p.at + from, v: p.v + lift }, steps)), out = splicePoints(points, made, from, to).filter((p) => p.at <= steps);
  return out.length > MAX_POINTS ? { points, from, to } : { points: out, from, to };
}
/** Take a stretch of a line out: it runs straight across from what came before to what comes after. */
export const cutPiece = (points: AutoPoint[], from: number, to: number, steps: number): AutoPoint[] => (points.some((p) => p.at < from || p.at > to) ? splicePoints(points, [], from, to).filter((p) => p.at <= steps) : []);
/** A piece made longer or shorter. When two points land on one step, the first is kept, and the last point always is. */
export function stretchPiece(piece: LinePiece, length: number): LinePiece {
  const to = Math.max(0.25, fine(length)), whole = Number.isInteger(to) && to >= piece.points.length, put = (x: number) => (whole ? Math.round(x) : fine(x)); if (!piece.length) return piece;
  const out: AutoPoint[] = []; piece.points.forEach((p, i) => { const at = i === piece.points.length - 1 ? to : put((p.at * to) / piece.length); const last = out[out.length - 1]; if (last && last.at >= at) { if (i === piece.points.length - 1) out[out.length - 1] = { ...p, at }; return; } out.push({ ...p, at }); });
  return { length: to, points: out };
}
export const flipPiece = (piece: LinePiece): LinePiece => ({ ...piece, points: piece.points.map((p) => ({ ...p, v: Number((1 - p.v).toFixed(4)) })) });
/** Back to front. A bend belongs to the line that leaves a point, so it goes to the point that was at the line's other end, turned round. */
export const reversePiece = (piece: LinePiece): LinePiece => ({ ...piece, points: piece.points.map((p, i, all) => { const c = all[i - 1]?.c; if (p.c === HOLD || c === HOLD) return { at: piece.length - p.at, v: (all[i - 1] ?? p).v, c: HOLD }; return { at: piece.length - p.at, v: p.v, ...(c ? { c: -c } : {}) }; }).reverse() });
/** Whether any lane moves its setting between two places in the song. */
export function movesBetween(song: WholeSong, a: number, b: number): boolean {
  const any = (x: Lanes) => (x.auto ?? []).some((l) => l.points.length > 1 && (valueAt(l.points, a) !== valueAt(l.points, b) || l.points.some((p) => p.at > a && p.at < b))) || (x.clips ?? []).some((c) => !c.off && c.start * 16 < b && (c.start + c.bars) * 16 > a && (c.env ?? []).some((e) => e.points.length > 1));
  return song.tracks.some(any) || (song.returns ?? []).some(any) || any({ auto: song.masterAuto });
}
/** Add a lane for the first setting of the track that has none yet. */
export function addLane(lanes: AutoLane[], t: Parameters<typeof targetsOf>[0], target?: string): AutoLane[] {
  if (lanes.length >= MAX_LANES) return lanes;
  const free = targetsOf(t).find((x) => (target ? x.id === target : !lanes.some((l) => l.target === x.id)));
  return free && !lanes.some((l) => l.target === free.id) ? [...lanes, { target: free.id, points: [] }] : lanes;
}
export const removeLane = (lanes: AutoLane[], i: number): AutoLane[] => lanes.filter((_, k) => k !== i);
/** Point a lane at another setting. Its points are kept (they are 0 to 1, so they mean "low" and "high" of the new setting). */
export const retargetLane = (lanes: AutoLane[], i: number, target: string, /** the settings there are, so that the points can be fitted to a switch */ targets: readonly AutoTarget[] = []): AutoLane[] => (lanes.some((l, k) => k !== i && l.target === target) ? lanes : lanes.map((l, k) => (k === i ? { ...l, target, points: fitPoints(l.points, targets.find((t) => t.id === target)) } : l)));
/** Put a point on a lane (replacing one already on that step). Gives the lanes and the point's place in its lane. */
export function putPoint(lanes: AutoLane[], i: number, p: AutoPoint, steps: number, /** the grid the point keeps to, in steps */ snap = 1): { lanes: AutoLane[]; index: number } {
  const lane = lanes[i]; if (!lane) return { lanes, index: -1 };
  const point = tidyPoint({ ...p, at: onGrid(p.at, snap) }, steps), rest = lane.points.filter((x) => x.at !== point.at);
  if (rest.length >= MAX_POINTS) return { lanes, index: -1 };
  const points = sorted([...rest, point]);
  return { lanes: lanes.map((l, k) => (k === i ? { ...l, points } : l)), index: points.indexOf(point) };
}
/** Move a point: up and down freely, sideways only as far as its neighbours. */
export function movePoint(lanes: AutoLane[], i: number, index: number, p: AutoPoint, steps: number, /** the grid it keeps to, in steps */ snap = 1): AutoLane[] {
  const lane = lanes[i], old = lane?.points[index]; if (!lane || !old) return lanes;
  const lo = index > 0 ? lane.points[index - 1]!.at + Math.min(1, snap) : 0, hi = index < lane.points.length - 1 ? lane.points[index + 1]!.at - Math.min(1, snap) : steps, next = tidyPoint({ at: clamp(onGrid(p.at, snap), Math.min(lo, hi), Math.max(lo, hi)), v: p.v, c: old.c }, steps);
  return next.at === old.at && next.v === old.v ? lanes : lanes.map((l, k) => (k === i ? { ...l, points: l.points.map((x, j) => (j === index ? next : x)) } : l));
}
/** Bend the line that leaves a point (-1 to 1; 0 is straight). */
export function bendPoint(lanes: AutoLane[], i: number, index: number, c: number, steps: number): AutoLane[] {
  const lane = lanes[i], old = lane?.points[index]; if (!lane || !old || index >= lane.points.length - 1 || old.c === HOLD) return lanes;
  const next = tidyPoint({ ...old, c }, steps);
  return (next.c ?? 0) === (old.c ?? 0) ? lanes : lanes.map((l, k) => (k === i ? { ...l, points: l.points.map((x, j) => (j === index ? next : x)) } : l));
}
/** The line of a lane as places to draw through, bends included: [step, value] pairs from the song's start to its end. */
export function lanePath(points: readonly AutoPoint[], steps: number): [number, number][] {
  if (!points.length) return [];
  const out: [number, number][] = [[0, points[0]!.v]];
  points.forEach((p, i) => { out.push([p.at, p.v]); const q = points[i + 1]; if (q && p.c === HOLD) out.push([q.at, p.v]); else if (q && p.c) for (let k = 1; k < 12; k++) out.push([p.at + ((q.at - p.at) * k) / 12, p.v + (q.v - p.v) * bent(k / 12, p.c)]); });
  out.push([steps, points[points.length - 1]!.v]);
  return out;
}
export const dropPoint = (lanes: AutoLane[], i: number, index: number): AutoLane[] => lanes.map((l, k) => (k === i ? { ...l, points: l.points.filter((_, j) => j !== index) } : l));
/** Ready-made shapes that can be dropped onto a stretch of a lane. */
export const SHAPES = ["Ramp up", "Ramp down", "Triangle", "Sine", "Square", "Saw", "Saw up", "Attack and decay"] as const;
export type Shape = (typeof SHAPES)[number];
/** The points of a shape over a stretch `length` steps long starting at `from`. A sine is drawn with short straight pieces. */
export function shapePoints(shape: Shape, from: number, length: number): AutoPoint[] {
  const end = from + Math.max(2, length) - 1, mid = Math.round((from + end) / 2), at = (f: number) => Math.round(from + f * (end - from));
  switch (shape) {
    case "Ramp up": return [{ at: from, v: 0 }, { at: end, v: 1 }];
    case "Ramp down": return [{ at: from, v: 1 }, { at: end, v: 0 }];
    case "Triangle": return [{ at: from, v: 0 }, { at: mid, v: 1 }, { at: end, v: 0 }];
    case "Square": return [{ at: from, v: 1 }, { at: mid - 1, v: 1 }, { at: mid, v: 0 }, { at: end, v: 0 }];
    case "Saw": return [{ at: from, v: 1 }, { at: mid - 1, v: 0 }, { at: mid, v: 1 }, { at: end, v: 0 }];
    case "Saw up": return [{ at: from, v: 0 }, { at: mid - 1, v: 1 }, { at: mid, v: 0 }, { at: end, v: 1 }];
    case "Attack and decay": return [{ at: from, v: 0 }, { at: at(0.08), v: 1 }, { at: at(0.3), v: 0.6 }, { at: at(0.75), v: 0.6 }, { at: end, v: 0 }].filter((p, i, all) => all.findIndex((x) => x.at === p.at) === i);
    case "Sine": { const n = Math.min(16, Math.max(4, end - from)), out: AutoPoint[] = []; for (let k = 0; k <= n; k++) { const p = { at: at(k / n), v: Number((0.5 - 0.5 * Math.cos((2 * Math.PI * k) / n)).toFixed(4)) }; if (!out.some((x) => x.at === p.at)) out.push(p); } return out; }
  }
}
/** Draw a shape on a lane over a stretch, replacing what was drawn there. */
export function drawShape(lanes: AutoLane[], i: number, shape: Shape, from: number, length: number, steps: number): AutoLane[] {
  const lane = lanes[i]; if (!lane) return lanes;
  const a = clamp(Math.round(from), 0, steps - 2), len = clamp(Math.round(length), 2, steps - a + 1), made = shapePoints(shape, a, len).map((p) => tidyPoint(p, steps));
  const points = sorted([...lane.points.filter((p) => p.at < a || p.at > a + len - 1), ...made]).slice(0, MAX_POINTS);
  return lanes.map((l, k) => (k === i ? { ...l, points } : l));
}
/** Ready-made lines that begin or end where the line beside them does, so that nothing jumps at that side. */
export const JOINS = { up: "From the line up to the top", down: "From the line down to the bottom", fromTop: "From the top back to the line", fromBottom: "From the bottom back to the line", across: "Straight across" } as const;
export type Join = keyof typeof JOINS;
export function drawJoin(lanes: AutoLane[], i: number, join: Join, from: number, length: number, steps: number): AutoLane[] {
  const lane = lanes[i]; if (!lane) return lanes;
  const a = clamp(fine(from), 0, steps - 1), b = clamp(fine(from + Math.max(2, length) - 1), a + 0.25, steps), before = valueAt(lane.points, Math.max(0, a - 0.25)) ?? 0, after = valueAt(lane.points, b + 0.25) ?? 0;
  const [x, y] = { up: [before, 1], down: [before, 0], fromTop: [1, after], fromBottom: [0, after], across: [before, after] }[join] as [number, number];
  const points = splicePoints(lane.points, [tidyPoint({ at: a, v: x }, steps), tidyPoint({ at: b, v: y }, steps)], a, b, 0.25).filter((p) => p.at <= steps);
  return points.length > MAX_POINTS ? lanes : lanes.map((l, k) => (k === i ? { ...l, points } : l));
}
// ---- the lines of a clip ----
export const MAX_ENVS = 8;
/** The lengths a clip's line can have, in steps, besides the clip's own. */
export const ENV_LOOPS: readonly { steps: number; name: string }[] = [{ steps: 2, name: "1/8" }, { steps: 4, name: "1 beat" }, { steps: 6, name: "1 1/2 beats" }, { steps: 8, name: "2 beats" }, { steps: 12, name: "3 beats" }, { steps: 16, name: "1 bar" }, { steps: 20, name: "5 beats" }, { steps: 24, name: "6 beats" }, { steps: 28, name: "7 beats" }, { steps: 32, name: "2 bars" }, { steps: 48, name: "3 bars" }, { steps: 64, name: "4 bars" }, { steps: 128, name: "8 bars" }];
/** The part of a clip's lines that falls in one stretch of it (steps from its start): for cutting a clip in two. */
export const cutEnvs = (env: ClipEnv[] | undefined, lo: number, hi: number): ClipEnv[] => (env ?? []).map((e) => { if (e.loop) { const from = ((e.from ?? 0) + lo) % e.loop, { from: _was, ...rest } = e; return from ? { ...rest, from } : rest; }
  const piece = copyPiece(e.points, lo, hi); return { ...e, points: piece ? piece.points : [] }; });
/** A clip's line written out from the start of the clip to its end, turns and all. */
export function wholeEnv(c: Pick<EnvClip, "bars">, e: ClipEnv): AutoPoint[] {
  const end = c.bars * 16; if (!e.loop || !e.points.length) return e.points.filter((p) => p.at <= end);
  const out: AutoPoint[] = [], turn = copyPiece(e.points, 0, e.loop)!.points, from = e.from ?? 0;
  for (let at = 0; at < from + end; at += e.loop) for (const p of turn) { const x = fine(p.at === e.loop ? p.at + at - 1 / FINE : p.at + at); if (!out.some((q) => q.at === x)) out.push({ ...p, at: x }); }
  return copyPiece(sorted(out), from, from + end)!.points.slice(0, MAX_POINTS);
}
/** A clip's lines that mean something on this track; lines for settings it does not have are left behind. */
export const envsFor = (env: ClipEnv[] | undefined, t: Parameters<typeof targetsOf>[0]): ClipEnv[] => { if (!env?.length) return []; const ids = new Set(targetsOf(t).map((x) => x.id)); return env.filter((e) => ids.has(e.target)); };
/** A clip's lines read back from storage, made safe. */
export function tidyEnvs(raw: unknown, steps: number): ClipEnv[] {
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_ENVS * 2).flatMap((g): ClipEnv[] => { const loop = ENV_LOOPS.find((l) => l.steps === Number(g?.loop))?.steps, lane = tidyAuto([g], loop ?? steps)[0]; if (!lane) return []; const from = Number(g.from);
    return [{ ...lane, ...(loop ? { loop } : {}), ...(loop && from > 0 && from < loop ? { from: fine(from) } : {}) }]; }).filter((e, i, all) => all.findIndex((x) => x.target === e.target) === i).slice(0, MAX_ENVS);
}
/** Lanes read back from storage, made safe. */
export function tidyAuto(raw: unknown, steps: number): AutoLane[] {
  const out: AutoLane[] = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    if (!g || typeof g !== "object" || typeof g.target !== "string" || !/^[\w:.-]{1,60}$/.test(g.target) || out.length >= MAX_LANES || out.some((l) => l.target === g.target)) continue;
    const points: AutoPoint[] = [];
    for (const p of Array.isArray(g.points) ? g.points.slice(0, MAX_POINTS * 2) : []) { const at = Number(p?.at), v = Number(p?.v); if (Number.isFinite(at) && Number.isFinite(v)) { const t = tidyPoint({ at, v, c: p?.c === undefined ? undefined : Number(p.c) }, steps); if (!points.some((x) => x.at === t.at)) points.push(t); } }
    out.push({ target: g.target, points: sorted(points).slice(0, MAX_POINTS) });
  }
  return out;
}
