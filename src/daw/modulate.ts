// Modulators: an LFO, a follower of a track's loudness, or a drawn curve, that moves any knob of its track
// while the song plays. A knob's place is where it was set (or where automation has put it) plus, for every
// modulator linked to it, the modulator's value times the link's amount. Everything here works from the place
// in the song, so a song moves the same way every time it plays and in an exported file. `Transport` applies it.
import { bent, placeTargets, readTarget, targetsOf, tidyPoint, toUnit, fromUnit, valueAt, masterStrip, overKey, type AutoPoint, type AutoLane, type AutoTarget, type Strip } from "./automation";
import type { Device } from "./devices";

export const MOD_KINDS = ["lfo", "follow", "curve"] as const;
export type ModKind = (typeof MOD_KINDS)[number];
export const MOD_NAMES: Record<ModKind, string> = { lfo: "LFO", follow: "Follower", curve: "Curve" };
/** How long one turn lasts, in sixteenth steps. */
export const MOD_RATES: readonly { steps: number; name: string }[] = [{ steps: 128, name: "8 bars" }, { steps: 64, name: "4 bars" }, { steps: 32, name: "2 bars" }, { steps: 16, name: "1 bar" }, { steps: 8, name: "1/2" }, { steps: 6, name: "1/4 dotted" }, { steps: 4, name: "1/4" }, { steps: 3, name: "1/8 dotted" }, { steps: 8 / 3, name: "1/4 triplet" }, { steps: 2, name: "1/8" }, { steps: 4 / 3, name: "1/8 triplet" }, { steps: 1, name: "1/16" }];
export const LFO_SHAPES = ["Sine", "Triangle", "Saw down", "Saw up", "Square", "Random steps", "Random glide"] as const;
/** How a link answers its modulator. "late" and "early" bend it as an automation line is bent; the last two pass only one direction. */
export const LINK_CURVES = ["Straight", "Late", "Early", "Up only", "Down only"] as const;
export interface ModLink { target: string; /** -1 to 1: how far along the knob's travel a full swing moves it */ amount: number; /** a place in LINK_CURVES */ curve?: number }
export interface Mod {
  id: string; kind: ModKind; on: boolean; links: ModLink[];
  /** LFO and curve: the length of one turn in steps, and where in the turn bar 1 starts (0 to 1) */ rate: number; phase: number;
  /** LFO: a place in LFO_SHAPES */ shape: number;
  /** follower: the track it listens to ("" is its own), how much its level is turned up first (dB), and how fast it rises and falls (ms) */ source: string; gain: number; rise: number; fall: number;
  /** curve: its line, over CURVE_STEPS places */ points: AutoPoint[];
}
export const MAX_MODS = 8, MAX_LINKS = 8, CURVE_STEPS = 64;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, lo: number, hi: number, or: number) => { const n = Number(v); return v !== null && v !== undefined && Number.isFinite(n) ? clamp(n, lo, hi) : or; };

/** A new modulator with settings that do something useful as soon as it is linked. */
export function addMod(mods: Mod[], kind: ModKind): Mod[] {
  if (mods.length >= MAX_MODS) return mods;
  let n = 1; while (mods.some((m) => m.id === `m${n}`)) n++;
  return [...mods, { id: `m${n}`, kind, on: true, links: [], rate: kind === "curve" ? 16 : 4, phase: 0, shape: 0, source: "", gain: 6, rise: 5, fall: 150, points: kind === "curve" ? [{ at: 0, v: 1 }, { at: CURVE_STEPS, v: 0 }] : [] }];
}
export const setMod = (mods: Mod[], id: string, change: Partial<Omit<Mod, "id" | "kind">>): Mod[] => mods.map((m) => (m.id === id ? { ...m, ...change } : m));
/** Link a modulator to a setting (a third of the knob's travel to start with). The same list when it is linked already or is full. */
export function linkMod(mods: Mod[], id: string, target: string, amount = 0.33): Mod[] {
  const m = mods.find((x) => x.id === id);
  return !m || m.links.length >= MAX_LINKS || m.links.some((l) => l.target === target) ? mods : setMod(mods, id, { links: [...m.links, { target, amount }] });
}

// A number from 0 to 1 that looks random but is always the same for the same place: so "random" repeats exactly.
function dice(seed: string, n: number): number { let h = 2166136261 ^ n; for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
/** What an LFO or a curve gives at a place in the song. An LFO goes from -1 to 1, a curve from 0 to 1. */
export function modValue(m: Mod, place: number): number {
  const turns = place / m.rate + m.phase, n = Math.floor(turns), x = turns - n;
  if (m.kind === "curve") return valueAt(m.points, x * CURVE_STEPS) ?? 0;
  switch (LFO_SHAPES[m.shape]) {
    case "Triangle": return x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4;
    case "Saw down": return 1 - 2 * x;
    case "Saw up": return 2 * x - 1;
    case "Square": return x < 0.5 ? 1 : -1;
    case "Random steps": return dice(m.id, n) * 2 - 1;
    case "Random glide": { const a = dice(m.id, n), b = dice(m.id, n + 1); return (a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * x))) * 2 - 1; }
    default: return Math.sin(2 * Math.PI * x);
  }
}
/** A modulator's value after its link's own curve. */
export function linkValue(v: number, curve = 0): number {
  switch (LINK_CURVES[curve]) { case "Late": return Math.sign(v) * bent(Math.abs(v), 0.6); case "Early": return Math.sign(v) * bent(Math.abs(v), -0.6); case "Up only": return Math.max(0, v); case "Down only": return Math.min(0, v); default: return v; }
}
/** One turn of the crank for a follower: from where it was towards the level it hears, `seconds` later. */
export const followStep = (was: number, level: number, m: Pick<Mod, "gain" | "rise" | "fall">, seconds: number): number => { const to = clamp(level * 10 ** (m.gain / 20), 0, 1); return to + (was - to) * Math.exp(-seconds / (Math.max(1, to > was ? m.rise : m.fall) / 1000)); };

type Modded = { mods?: Mod[] };
/** What a modulator can move: anything but the tempo (the modulators themselves run by it), the settings that are read when a hit or a note starts, and the synth's own switches (each change would build its notes anew). */
export const canModulate = (t: Pick<AutoTarget, "id" | "choices">): boolean => t.id !== "tempo" && !/^[pn]:/.test(t.id) && !(t.choices && t.id.startsWith("s:"));
type SongLike = { bpm?: number; tracks: (Strip & Modded & { id?: string })[]; returns?: (Strip & Modded & { id: string })[]; volume?: number; masterFx?: Device[]; masterAuto?: AutoLane[]; masterMods?: Mod[] };
const working = (mods?: Mod[]) => (mods ?? []).some((m) => m.on && m.links.some((l) => l.amount));
export const hasMods = (s: SongLike): boolean => s.tracks.some((t) => working(t.mods)) || (s.returns ?? []).some((r) => working(r.mods)) || working(s.masterMods);

/** What a modulator gives right now, for the audio side to answer when it is a follower. */
export type Hear = (strip: string, m: Mod) => number;
function modulateStrip<T extends Strip>(t: T, id: string, mods: Mod[] | undefined, place: number, hear: Hear, now?: Map<string, number>): T {
  if (!working(mods)) return t;
  const push = new Map<string, number>();
  for (const m of mods!) { if (!m.on || !m.links.length) continue; const v = m.kind === "follow" ? hear(id, m) : modValue(m, place); for (const l of m.links) push.set(l.target, (push.get(l.target) ?? 0) + l.amount * linkValue(v, l.curve)); }
  const moves: [string, number][] = [];
  for (const target of targetsOf(t)) { const by = push.get(target.id); if (by === undefined || !canModulate(target)) continue; const was = readTarget(t, target.id); if (was === undefined) continue; const to = clamp(toUnit(target, was) + by, 0, 1); now?.set(overKey(id, target.id), to); moves.push([target.id, fromUnit(target, to)]); }
  return moves.length ? placeTargets(t, moves) : t;
}
/** The song as it stands at a place along it, with its modulators' pushes added. `now`, when given, is told where each moved knob is (0 to 1), by `overKey`. */
export function modulate<S extends SongLike>(song: S, place: number, hear: Hear, now?: Map<string, number>): S {
  if (!hasMods(song)) return song;
  let next: S = { ...song, tracks: song.tracks.map((t) => modulateStrip(t, t.id ?? "", t.mods, place, hear, now)) };
  if (song.returns) next = { ...next, returns: song.returns.map((r) => modulateStrip(r, r.id, r.mods, place, hear, now)) };
  if (working(song.masterMods)) { const m = modulateStrip(masterStrip(song), "master", song.masterMods, place, hear, now); next = { ...next, volume: m.level, masterFx: m.devices }; }
  return next;
}

/** Modulators read back from storage, made safe. */
export function tidyMods(raw: unknown): Mod[] {
  const out: Mod[] = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    if (!g || typeof g !== "object" || !(MOD_KINDS as readonly string[]).includes(g.kind) || typeof g.id !== "string" || !/^[\w-]{1,24}$/.test(g.id) || out.length >= MAX_MODS || out.some((m) => m.id === g.id)) continue;
    const links: ModLink[] = [], points: AutoPoint[] = [];
    for (const l of Array.isArray(g.links) ? g.links : []) { if (!l || typeof l.target !== "string" || !/^[\w:.-]{1,60}$/.test(l.target) || links.length >= MAX_LINKS || links.some((x) => x.target === l.target)) continue; const curve = Math.round(num(l.curve, 0, LINK_CURVES.length - 1, 0)); links.push({ target: l.target, amount: Number(num(l.amount, -1, 1, 0).toFixed(3)), ...(curve ? { curve } : {}) }); }
    for (const p of Array.isArray(g.points) ? g.points.slice(0, CURVE_STEPS * 2) : []) { const at = Number(p?.at), v = Number(p?.v); if (!Number.isFinite(at) || !Number.isFinite(v)) continue; const t = tidyPoint({ at, v, c: p.c === undefined ? undefined : Number(p.c) }, CURVE_STEPS); if (!points.some((x) => x.at === t.at)) points.push(t); }
    const rate = Number(g.rate);
    out.push({ id: g.id, kind: g.kind, on: g.on !== false, links, rate: (MOD_RATES.find((r) => Math.abs(r.steps - rate) < 0.01) ?? MOD_RATES[6]!).steps, phase: num(g.phase, 0, 0.99, 0), shape: Math.round(num(g.shape, 0, LFO_SHAPES.length - 1, 0)), source: typeof g.source === "string" && /^[\w-]{0,24}$/.test(g.source) ? g.source : "", gain: num(g.gain, -24, 36, 6), rise: num(g.rise, 1, 1000, 5), fall: num(g.fall, 5, 4000, 150), points: points.sort((a, b) => a.at - b.at) });
  }
  return out;
}
