// Automation: a line drawn along the song that moves a setting while it plays (a track's level or pan, any
// numeric setting of one of its effects, or, on a synth track, any knob of the synth: `s:<knob>`). Plain data and rules; `Transport` reads `automate` as the song plays.
// A lane is a list of points; between two points the setting moves in a straight line, before the first and
// after the last it stays where that point put it. A lane with no points leaves the setting alone.
import { specOf, type Device } from "./devices";
import { MACRO_DESTS, PARAMS } from "../synth/params";

/** `at`: sixteenth steps from the start of the song. `v`: 0 (the setting's lowest) to 1 (its highest). */
export interface AutoPoint { at: number; v: number; /** how the line from this point to the next is bent: 0 straight, towards 1 it leaves late, towards -1 it leaves early */ c?: number }
/** A bent line: where a share of the way along (0 to 1) has got to, for a bend of -1 to 1. */
export const bent = (t: number, c = 0): number => (c === 0 ? t : c > 0 ? t ** (1 + 3 * c) : 1 - (1 - t) ** (1 - 3 * c));
export interface AutoLane { target: string; points: AutoPoint[] }
export interface AutoTarget { id: string; label: string; min: number; max: number; step: number; unit?: string; log?: boolean; /** the heading it is listed under */ group: string }
export const MAX_LANES = 16, MAX_POINTS = 1024;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export type Strip = { level: number; pan: number; devices: Device[]; auto?: AutoLane[]; patch?: object; sampler?: object; /** the master: its level is the song's volume and it has no pan */ master?: boolean };
/** The sampler's knobs a lane can move (`m:<knob>`). */
const SAMPLER: AutoTarget[] = [["start", "Start", 0, 99, "%"], ["length", "Length", 1, 100, "%"], ["tune", "Tune", -24, 24, "st"], ["attack", "Fade in", 1, 2000, "ms"], ["release", "Fade out", 1, 5000, "ms"], ["level", "Level", 0, 100, ""]].map(([id, label, min, max, unit]) => ({ id: `m:${id}`, label: label as string, min: min as number, max: max as number, step: 1, unit: (unit as string) || undefined, log: unit === "ms", group: "Sampler" }));
/**
 * The synth's knobs a lane can move: every continuous one, except the tempo (the song sets it) and two that
 * rebuild something too heavy to do many times a second (random phase, reverb size).
 */
export const SYNTH_TARGETS: string[] = MACRO_DESTS.filter((id) => !["none", "bpm", "randomPhase", "reverbSize"].includes(id));
const SYNTH: AutoTarget[] = SYNTH_TARGETS.map((id) => { const p = PARAMS[id]!; return { id: `s:${id}`, label: p.label, min: p.min!, max: p.max!, step: p.step ?? 1, unit: p.unit, log: p.log, group: `Synth: ${p.group}` }; });

/** What can be automated on a track: its level, its pan, and every slider of every effect on it (not menus or switches). */
export function targetsOf(t: { devices: Device[]; patch?: object; sampler?: object; master?: boolean; /** set on tracks only */ kind?: string }): AutoTarget[] {
  const out: AutoTarget[] = t.master ? [{ id: "level", label: "Master volume", min: 0, max: 100, step: 1, group: "Master" }] : [{ id: "level", label: "Track level", min: 0, max: 100, step: 1, group: "Track" }, { id: "pan", label: "Track pan", min: -100, max: 100, step: 1, group: "Track" }];
  t.devices.forEach((d, i) => { const spec = specOf(d.kind); for (const p of spec?.params ?? []) if (!p.choices) out.push({ id: `d:${d.id}:${p.id}`, label: `${i + 1} ${spec!.name}: ${p.group ? `${p.group} ` : ""}${p.label}`, min: p.min, max: p.max, step: p.step, unit: p.unit, log: p.log, group: "Effects" }); });
  // a track (not a return, not the master) can also have what it sends to each return track moved
  if (t.kind) for (const [id, name] of [["ra", "A"], ["rb", "B"]] as const) out.push({ id: `send:${id}`, label: `Send to return ${name}`, min: 0, max: 100, step: 1, group: "Track" });
  if (t.sampler) out.push(...SAMPLER); else if (t.patch) out.push(...SYNTH);
  return out;
}
/** A lane's 0-to-1 value as the setting's own value (a frequency or time moves in ratios, as its slider does). */
export const fromUnit = (t: Pick<AutoTarget, "min" | "max" | "step" | "log">, v: number): number => { const x = clamp(v, 0, 1), raw = t.log && t.min > 0 ? t.min * (t.max / t.min) ** x : t.min + (t.max - t.min) * x; return Number(clamp(Math.round(raw / t.step) * t.step, t.min, t.max).toFixed(4)); };
export const toUnit = (t: Pick<AutoTarget, "min" | "max" | "log">, value: number): number => clamp(t.log && t.min > 0 ? Math.log(Math.max(t.min, value) / t.min) / Math.log(t.max / t.min) : (value - t.min) / (t.max - t.min), 0, 1);
/** Where a lane puts its setting at a place in the song, 0 to 1; nothing when the lane is empty. */
export function valueAt(points: readonly AutoPoint[], step: number): number | undefined {
  if (!points.length) return undefined;
  if (step <= points[0]!.at) return points[0]!.v;
  for (let i = 1; i < points.length; i++) { const a = points[i - 1]!, b = points[i]!; if (step <= b.at) return b.at === a.at ? b.v : a.v + (b.v - a.v) * bent((step - a.at) / (b.at - a.at), a.c); }
  return points[points.length - 1]!.v;
}
type Lanes = { auto?: AutoLane[] };
const drawn = (x: Lanes) => (x.auto ?? []).some((l) => l.points.length > 0);
type WholeSong = { tracks: Strip[]; returns?: (Omit<Strip, "patch" | "sampler"> & { id: string })[]; volume?: number; masterFx?: Device[]; masterAuto?: AutoLane[] };
export const hasAutomation = (s: { tracks: Lanes[]; returns?: Lanes[]; masterAuto?: AutoLane[] }) => s.tracks.some(drawn) || (s.returns ?? []).some(drawn) || drawn({ auto: s.masterAuto });
/** The master as a strip a lane can move: its level is the song's volume. */
export const masterStrip = (s: { volume?: number; masterFx?: Device[]; masterAuto?: AutoLane[] }): Strip => ({ level: s.volume ?? 85, pan: 0, devices: s.masterFx ?? [], auto: s.masterAuto ?? [], master: true });
// A synth track's sound with its automated knobs moved. The last answer for each sound is kept, so that while
// the values stand still the same object comes back and the synth is not told to change when nothing has.
const patched = new WeakMap<object, { key: string; out: object }>();
function withKnobs(patch: object, moves: [string, number][]): object {
  const real = moves.filter(([id, v]) => (patch as Record<string, unknown>)[id] !== v);
  if (!real.length) return patch;
  const key = real.map(([id, v]) => `${id}=${v}`).join(","), had = patched.get(patch);
  if (had?.key === key) return had.out;
  const out = { ...patch, ...Object.fromEntries(real) }; patched.set(patch, { key, out });
  return out;
}
/** One track with its automation applied for a place in the song. The same object when nothing is automated. */
export function automateTrack<T extends Strip>(t: T, step: number, /** targets whose lanes are switched off for now (the control was moved by hand) */ skip?: (target: string) => boolean): T {
  const lanes = (t.auto ?? []).filter((l) => l.points.length && !skip?.(l.target));
  if (!lanes.length) return t;
  const targets = targetsOf(t), moves: [string, number][] = [];
  for (const lane of lanes) { const target = targets.find((x) => x.id === lane.target), v = valueAt(lane.points, step); if (target && v !== undefined) moves.push([lane.target, fromUnit(target, v)]); }
  return placeTargets(t, moves);
}
/** A strip with some of its settings put at these values. */
export function placeTargets<T extends Strip>(t: T, moves: readonly [string, number][]): T {
  const knobs: [string, number][] = []; let next: T = t;
  for (const [id0, value] of moves) {
    if (id0 === "level") next = { ...next, level: value }; else if (id0 === "pan") next = { ...next, pan: value };
    else if (id0.startsWith("send:")) { const id = id0.slice(5), had = (next as { sends?: Record<string, number> }).sends; if (had?.[id] !== value) next = { ...next, sends: { ...had, [id]: value } }; }
    else if (id0.startsWith("s:")) knobs.push([id0.slice(2), value]);
    else if (id0.startsWith("m:")) { if (next.sampler && (next.sampler as Record<string, unknown>)[id0.slice(2)] !== value) next = { ...next, sampler: { ...next.sampler, [id0.slice(2)]: value } }; }
    else { const [, id, param] = id0.split(":"); next = { ...next, devices: next.devices.map((d) => (d.id === id ? { ...d, p: { ...d.p, [param!]: value } } : d)) }; } }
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
  if (drawn({ auto: song.masterAuto })) { const m = masterStrip(song), moved = automateTrack(m, step, skip("master")); if (moved !== m) next = { ...next, volume: moved.level, masterFx: moved.devices }; }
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
  const end = e.made[e.made.length - 1]!, made = e.last > end.at ? [...e.made, { at: e.last, v: end.v }] : e.made;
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
      if (!take) { const put = putPoint(lanes, i, { at: step, v: toUnit(t, now) }, steps); if (put.index >= 0) { lanes = put.lanes; touched = true; } continue; }
      const key = overKey(strip, t.id), had = take.lanes.get(key), set = (points: AutoPoint[]) => { lanes = lanes.map((l, k) => (k === i ? { ...l, points } : l)); };
      if (had && step < had.last - 1) set(closed(had));   // the song has gone back to the start of its loop: that pass is over
      const e: TakeLane = had && step >= had.last - 1 ? had : { strip, target: t.id, old: lanes[i]!.points, made: [], last: clamp(step, 0, steps) };
      const p = tidyPoint({ at: Math.max(step, e.last), v: toUnit(t, now) }, steps), end = e.made[e.made.length - 1];
      const made = [...e.made.filter((x) => x.at < p.at), ...(end && p.at - end.at > 1 ? [{ at: p.at - 1, v: end.v }] : []), p];   // a control that was held still stays where it was until it moves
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
    const fresh: TakeLane = { ...e, old: pointsOf(next, e), made: [{ at: step, v: e.made[e.made.length - 1]!.v }], last: step };
    take.lanes.set(key, fresh); next = withPoints(next, fresh, written(fresh));
  }
  return next;
}
/** The control was let go (or the song or the recording stopped): each pass is held to where the song is, when that is further on, tidied to as few points as follow the movement, and done. */
export function finishTake<S extends WholeSong>(song: S, take: Take, step: number, steps: number): S {
  let next = song;
  for (const e of take.lanes.values()) next = withPoints(next, e, closed({ ...e, last: clamp(Math.round(step), e.last, Math.max(e.last, steps)) }));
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
  const one = (id: string, a: Strip | undefined, b: Strip) => { if (!a) return; for (const l of b.auto ?? []) if (l.points.length && readTarget(a, l.target) !== readTarget(b, l.target)) out.push(overKey(id, l.target)); };
  after.tracks.forEach((b, i) => { const a = before.tracks[i], id = (b as { id?: string }).id ?? ""; if (a && (a as { id?: string }).id === id) one(id, a, b); });
  (after.returns ?? []).forEach((b) => one(b.id, (before.returns ?? []).find((x) => x.id === b.id), b));
  one("master", masterStrip(before), masterStrip(after));
  return out;
}
/** A strip's present value for a target, by the target's id; nothing when it has no such setting. */
export function readTarget(t: Strip, id: string): number | undefined {
  if (id === "level") return t.level; if (id === "pan") return t.pan;
  if (id.startsWith("send:")) return (t as { sends?: Record<string, number> }).sends?.[id.slice(5)] ?? 0;
  if (id.startsWith("s:")) return (t.patch as Record<string, unknown> | undefined)?.[id.slice(2)] as number | undefined;
  if (id.startsWith("m:")) return (t.sampler as Record<string, unknown> | undefined)?.[id.slice(2)] as number | undefined;
  const [, dev, param] = id.split(":"), d = t.devices.find((x) => x.id === dev); return d ? d.p[param!] ?? specOf(d.kind)?.params.find((p) => p.id === param)?.def : undefined;
}

/**
 * The effects of a track after a change made on screen. While the song plays the screen shows automated knobs
 * where their lines have put them (`shown`), so a change to one knob comes back with all of those in it: only
 * what differs from what was shown is the learner's, and the rest keeps the settings the song holds (`base`).
 */
export function handChange(base: Device[], shown: Device[], next: Device[]): Device[] {
  if (base === shown) return next;
  return next.map((d) => { const was = shown.find((x) => x.id === d.id), own = base.find((x) => x.id === d.id); if (!was || !own || was.kind !== d.kind) return d;
    return { ...d, p: { ...own.p, ...Object.fromEntries(Object.entries(d.p).filter(([k, v]) => was.p[k] !== v)) } }; });
}

// ---- edits ----
const sorted = (points: AutoPoint[]) => points.slice().sort((a, b) => a.at - b.at);
export const tidyPoint = (p: AutoPoint, steps: number): AutoPoint => ({ at: clamp(Math.round(p.at), 0, steps), v: Number(clamp(p.v, 0, 1).toFixed(4)), ...(Number.isFinite(p.c) && Math.abs(p.c!) >= 0.02 ? { c: Number(clamp(p.c!, -1, 1).toFixed(2)) } : {}) });
/** The same line with a point of its own at a place. A bent piece that is cut there becomes short straight pieces, so its shape is kept. */
function cutAt(points: AutoPoint[], at: number): AutoPoint[] {
  if (!points.length || points.some((p) => p.at === at)) return points;
  const i = points.findIndex((p) => p.at > at), a = points[i - 1], b = points[i], here = { at, v: Number(valueAt(points, at)!.toFixed(4)) };
  if (!a || !b || !a.c) return sorted([...points, here]);
  const places = new Set([at]); for (let k = 1; k < 8; k++) places.add(Math.round(a.at + ((b.at - a.at) * k) / 8));
  const between = [...places].filter((x) => x > a.at && x < b.at).map((x) => ({ at: x, v: Number(valueAt(points, x)!.toFixed(4)) }));
  return sorted([...points.slice(0, i - 1), { at: a.at, v: a.v }, ...between, ...points.slice(i)]);
}
/** New points over a stretch (both ends included), with the line on either side of the stretch kept exactly as it was. */
export function splicePoints(old: AutoPoint[], made: AutoPoint[], from: number, to: number): AutoPoint[] {
  if (!old.length) return made;
  const cut = cutAt(from > 0 ? cutAt(old, from - 1) : old, to + 1);
  return [...cut.filter((p) => p.at < from).map((p) => (p.at === from - 1 ? { at: p.at, v: p.v } : p)), ...made, ...cut.filter((p) => p.at > to)];
}
/**
 * As few points as follow the same line to within `slack` (a share of the setting's range). The point furthest
 * from a straight line is kept, and each side of it is looked at again, until nothing is further off than that.
 * A piece that was bent by hand is left as it is.
 */
export function thinPoints(points: AutoPoint[], slack: number): AutoPoint[] {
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
  const lane = lanes[i], w = Math.max(1, Math.round(width)), cell = (x: number) => clamp(Math.floor(x / w), 0, Math.ceil(steps / w) - 1); if (!lane) return { lanes, from: 0, to: 0 };
  const ca = cell(a.at), cb = cell(b.at), lo = Math.min(ca, cb), hi = Math.max(ca, cb), made: AutoPoint[] = [];
  for (let c = lo; c <= hi; c++) { const v = ca === cb ? b.v : a.v + ((b.v - a.v) * (c - ca)) / (cb - ca), first = tidyPoint({ at: c * w, v }, steps), last = Math.min(steps, (c + 1) * w - 1); made.push(first); if (last > first.at) made.push({ at: last, v: first.v }); }
  const from = lo * w, to = Math.min(steps, (hi + 1) * w - 1), points = fresh ? sorted([...lane.points.filter((p) => p.at < from || p.at > to), ...made]) : splicePoints(lane.points, made, from, to);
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
  const length = Math.min(piece.length, steps), from = clamp(Math.round(at), 0, steps - length), to = from + length;
  const made = piece.points.filter((p) => p.at <= length).map((p) => tidyPoint({ ...p, at: p.at + from, v: p.v + lift }, steps)), out = splicePoints(points, made, from, to).filter((p) => p.at <= steps);
  return out.length > MAX_POINTS ? { points, from, to } : { points: out, from, to };
}
/** Take a stretch of a line out: it runs straight across from what came before to what comes after. */
export const cutPiece = (points: AutoPoint[], from: number, to: number, steps: number): AutoPoint[] => (points.some((p) => p.at < from || p.at > to) ? splicePoints(points, [], from, to).filter((p) => p.at <= steps) : []);
/** A piece made longer or shorter. When two points land on one step, the first is kept, and the last point always is. */
export function stretchPiece(piece: LinePiece, length: number): LinePiece {
  const to = Math.max(1, Math.round(length)); if (!piece.length) return piece;
  const out: AutoPoint[] = []; piece.points.forEach((p, i) => { const at = i === piece.points.length - 1 ? to : Math.round((p.at * to) / piece.length); const last = out[out.length - 1]; if (last && last.at >= at) { if (i === piece.points.length - 1) out[out.length - 1] = { ...p, at }; return; } out.push({ ...p, at }); });
  return { length: to, points: out };
}
export const flipPiece = (piece: LinePiece): LinePiece => ({ ...piece, points: piece.points.map((p) => ({ ...p, v: Number((1 - p.v).toFixed(4)) })) });
/** Back to front. A bend belongs to the line that leaves a point, so it goes to the point that was at the line's other end, turned round. */
export const reversePiece = (piece: LinePiece): LinePiece => ({ ...piece, points: piece.points.map((p, i, all) => { const c = all[i - 1]?.c; return { at: piece.length - p.at, v: p.v, ...(c ? { c: -c } : {}) }; }).reverse() });
/** Whether any lane moves its setting between two places in the song. */
export function movesBetween(song: WholeSong, a: number, b: number): boolean {
  const any = (x: Lanes) => (x.auto ?? []).some((l) => l.points.length > 1 && valueAt(l.points, a) !== valueAt(l.points, b));
  return song.tracks.some(any) || (song.returns ?? []).some(any) || any({ auto: song.masterAuto });
}
/** Add a lane for the first setting of the track that has none yet. */
export function addLane(lanes: AutoLane[], t: { devices: Device[]; patch?: object; sampler?: object; master?: boolean }, target?: string): AutoLane[] {
  if (lanes.length >= MAX_LANES) return lanes;
  const free = targetsOf(t).find((x) => (target ? x.id === target : !lanes.some((l) => l.target === x.id)));
  return free && !lanes.some((l) => l.target === free.id) ? [...lanes, { target: free.id, points: [] }] : lanes;
}
export const removeLane = (lanes: AutoLane[], i: number): AutoLane[] => lanes.filter((_, k) => k !== i);
/** Point a lane at another setting. Its points are kept (they are 0 to 1, so they mean "low" and "high" of the new setting). */
export const retargetLane = (lanes: AutoLane[], i: number, target: string): AutoLane[] => (lanes.some((l, k) => k !== i && l.target === target) ? lanes : lanes.map((l, k) => (k === i ? { ...l, target } : l)));
/** Put a point on a lane (replacing one already on that step). Gives the lanes and the point's place in its lane. */
export function putPoint(lanes: AutoLane[], i: number, p: AutoPoint, steps: number): { lanes: AutoLane[]; index: number } {
  const lane = lanes[i]; if (!lane) return { lanes, index: -1 };
  const point = tidyPoint(p, steps), rest = lane.points.filter((x) => x.at !== point.at);
  if (rest.length >= MAX_POINTS) return { lanes, index: -1 };
  const points = sorted([...rest, point]);
  return { lanes: lanes.map((l, k) => (k === i ? { ...l, points } : l)), index: points.indexOf(point) };
}
/** Move a point: up and down freely, sideways only as far as its neighbours. */
export function movePoint(lanes: AutoLane[], i: number, index: number, p: AutoPoint, steps: number): AutoLane[] {
  const lane = lanes[i], old = lane?.points[index]; if (!lane || !old) return lanes;
  const lo = index > 0 ? lane.points[index - 1]!.at + 1 : 0, hi = index < lane.points.length - 1 ? lane.points[index + 1]!.at - 1 : steps, next = tidyPoint({ at: clamp(Math.round(p.at), Math.min(lo, hi), Math.max(lo, hi)), v: p.v, c: old.c }, steps);
  return next.at === old.at && next.v === old.v ? lanes : lanes.map((l, k) => (k === i ? { ...l, points: l.points.map((x, j) => (j === index ? next : x)) } : l));
}
/** Bend the line that leaves a point (-1 to 1; 0 is straight). */
export function bendPoint(lanes: AutoLane[], i: number, index: number, c: number, steps: number): AutoLane[] {
  const lane = lanes[i], old = lane?.points[index]; if (!lane || !old || index >= lane.points.length - 1) return lanes;
  const next = tidyPoint({ ...old, c }, steps);
  return (next.c ?? 0) === (old.c ?? 0) ? lanes : lanes.map((l, k) => (k === i ? { ...l, points: l.points.map((x, j) => (j === index ? next : x)) } : l));
}
/** The line of a lane as places to draw through, bends included: [step, value] pairs from the song's start to its end. */
export function lanePath(points: readonly AutoPoint[], steps: number): [number, number][] {
  if (!points.length) return [];
  const out: [number, number][] = [[0, points[0]!.v]];
  points.forEach((p, i) => { out.push([p.at, p.v]); const q = points[i + 1]; if (q && p.c) for (let k = 1; k < 12; k++) out.push([p.at + ((q.at - p.at) * k) / 12, p.v + (q.v - p.v) * bent(k / 12, p.c)]); });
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
