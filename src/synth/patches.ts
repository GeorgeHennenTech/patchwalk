// The learner's own saved sounds on the practice synth. Kept in this browser only. A patch is the synth's
// whole state under a name; loading one fills in anything a newer version of the synth has added.
import { fxOrderOf } from "./fx";
import { INITIAL, isUserTable, MATRIX_MAX, MOD_DESTS, PARAMS, type MatrixRow, type ParamSpec, type SynthState } from "./params";

export interface Patch { name: string; savedAt: number; state: SynthState }
const KEY = "patchwalk.patches.v1";
export const MAX_PATCHES = 40;
type Store = Pick<Storage, "getItem" | "setItem">;
const local = (): Store | undefined => { try { return globalThis.localStorage; } catch { return undefined; } };

const SOURCE_IDS = ["env2", "lfo1", "lfo2", "lfo3", "vel", "key", "wheel"];
const WHOLE = new Set<string>(["voices", "bVoices", "cVoices", "octave", "semitone", "bOctave", "bSemitone", "cOctave", "cSemitone", "subOctave", "bendRange", "arpOctaves"]);
const inRange = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** A matrix as it may be kept: real rows only, each with a source and destination the synth has, amounts in range. */
function cleanMatrix(raw: unknown[]): MatrixRow[] {
  const rows: MatrixRow[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object" || rows.length >= MATRIX_MAX) continue;
    const g = r as Record<string, unknown>;
    if (typeof g.source !== "string" || !SOURCE_IDS.includes(g.source) || typeof g.dest !== "string" || !MOD_DESTS.includes(g.dest)) continue;
    const amount = typeof g.amount === "number" && Number.isFinite(g.amount) ? inRange(g.amount, -100, 100) : 0;
    const row: MatrixRow = { source: g.source as MatrixRow["source"], dest: g.dest, amount, way: g.way === "up" ? "up" : "both" };
    if (typeof g.aux === "string" && SOURCE_IDS.includes(g.aux) && g.aux !== g.source) row.aux = g.aux as MatrixRow["aux"];
    rows.push(row);
  }
  return rows;
}
/**
 * Settings as they should be loaded: only settings the synth knows, each of the right kind AND a value the synth
 * can play (a knob inside its range, a choice that is on its list, a matrix of real rows); the rest from a fresh
 * synth. A file edited by hand, or kept by an older or newer version, must never be able to stop the synth.
 */
export function clean(raw: unknown): SynthState {
  const out = { ...INITIAL } as Record<string, unknown>, given = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const specs = PARAMS as unknown as Record<string, ParamSpec | undefined>;
  for (const k of Object.keys(INITIAL)) {
    const want = (INITIAL as unknown as Record<string, unknown>)[k], got = given[k], spec = specs[k];
    if (got === undefined) continue;
    if (k === "freeHz") { out[k] = typeof got === "number" && Number.isFinite(got) ? inRange(got, 20, 20000) : null; continue; }
    if (got === null) continue;
    if (k === "matrix") { if (Array.isArray(got)) out[k] = cleanMatrix(got); continue; }
    if (k === "fxOrder") { if (Array.isArray(got)) out[k] = fxOrderOf(got.filter((x): x is string => typeof x === "string")); continue; }
    if (Array.isArray(want)) {
      // a drawn LFO shape: the same number of steps, each a number from -1 to 1
      if (Array.isArray(got) && got.length === want.length && got.every((x) => typeof x === "number" && Number.isFinite(x))) out[k] = (got as number[]).map((x) => inRange(x, -1, 1));
      continue;
    }
    if (typeof got !== typeof want) continue;
    if (typeof got === "number") {
      if (!Number.isFinite(got)) continue;
      const v = spec?.kind === "range" ? inRange(got, spec.min ?? got, spec.max ?? got) : got;
      out[k] = WHOLE.has(k) ? Math.round(v) : v;
    } else if (typeof got === "string") {
      if (!spec) out[k] = got.slice(0, 40); // a macro's name
      else if (spec.choices?.includes(got) || (/[tT]able$/.test(k) && isUserTable(got))) out[k] = got;
    } else out[k] = got;
  }
  return out as unknown as SynthState;
}
export function loadPatches(s: Pick<Storage, "getItem"> | undefined = local()): Patch[] {
  try {
    const v = JSON.parse(s?.getItem(KEY) ?? "[]") as Patch[];
    return Array.isArray(v) ? v.filter((p) => p && typeof p.name === "string" && p.state).map((p) => ({ name: p.name, savedAt: Number(p.savedAt) || 0, state: clean(p.state) })) : [];
  } catch { return []; }
}
let changed: (exact?: boolean) => void = () => {};
/** Told after a save or a deletion, so the account's copy can follow. `exact` is true after a deletion. */
export const onPatchesChanged = (fn: (exact?: boolean) => void) => { changed = fn; };
const store = (list: Patch[], s: Store | undefined, exact = false) => { try { s?.setItem(KEY, JSON.stringify(list)); if (s) changed(exact); return true; } catch { return false; } };
/** Replace every saved sound at once (when a person's sounds arrive from the database). Does not report a change. */
export function replacePatches(list: Patch[], s: Store | undefined = local()): void {
  try { s?.setItem(KEY, JSON.stringify(list.slice(0, MAX_PATCHES))); } catch { /* not kept */ }
}
/** Two copies of a person's sounds brought together: each name's newest version, newest first. */
export function mergePatches(a: Patch[], b: Patch[]): Patch[] {
  const by = new Map<string, Patch>();
  for (const p of [...a, ...b]) { if (!p || typeof p.name !== "string" || !p.state) continue; const k = p.name.toLowerCase(), had = by.get(k); if (!had || had.savedAt < p.savedAt) by.set(k, p); }
  return [...by.values()].sort((x, y) => y.savedAt - x.savedAt).slice(0, MAX_PATCHES);
}
/** Save under a name. The same name (in any capitals) is replaced; newest first; the oldest beyond the limit drop off. */
export function savePatch(name: string, state: SynthState, now: number, s: Store | undefined = local()): Patch[] {
  const tidy = name.trim().slice(0, 40) || "Untitled";
  const list = [{ name: tidy, savedAt: now, state }, ...loadPatches(s).filter((p) => p.name.toLowerCase() !== tidy.toLowerCase())].slice(0, MAX_PATCHES);
  return store(list, s) ? list : loadPatches(s); // if the browser refused it, say what is really kept
}
export function deletePatch(name: string, s: Store | undefined = local()): Patch[] {
  const list = loadPatches(s).filter((p) => p.name !== name); store(list, s, true); return list;
}
/** A patch as a file's text, and back. Anything that is not a patch comes back undefined. */
export const toFile = (p: Patch) => JSON.stringify({ patchwalkPatch: 1, name: p.name, state: p.state }, null, 1);
export function fromFile(text: string): { name: string; state: SynthState } | undefined {
  try {
    const v = JSON.parse(text) as { patchwalkPatch?: number; name?: unknown; state?: unknown };
    return v?.patchwalkPatch === 1 && v.state && typeof v.state === "object" ? { name: typeof v.name === "string" ? v.name.slice(0, 40) : "Imported", state: clean(v.state) } : undefined;
  } catch { return undefined; }
}
