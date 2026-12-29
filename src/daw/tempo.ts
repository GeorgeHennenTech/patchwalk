// When each step of a song is played. With one tempo that is a multiplication; when the tempo has a line of its
// own (a lane of the master), every sixteenth has its own length, worked out from the line at the middle of that
// step. Steps "count on for ever" from the moment Play was pressed, round and round the song or its loop.
import { TEMPO, fromUnit, overKey, valueAt, type AutoLane, type AutoPoint } from "./automation";
import { SWING_MAX, stepSeconds } from "./drums";

export interface Clock {
  /** the tempo changes along the song */ moving: boolean;
  /** seconds from step 0 to a step that counts on for ever (parts of a step too) */ time(n: number): number;
  /** the same, with the swing of every second step: when that step is heard */ at(n: number, swing: number): number;
  /** how long a step that counts on for ever lasts */ len(n: number): number;
  /** the other way round: which step it is, parts included, so many seconds in */ place(seconds: number): number;
  /** seconds between two places in the song itself */ dur(from: number, to: number): number;
  /** beats a minute at a place in the song itself */ bpm(step: number): number;
}
type Timed = { bpm: number; bars: number; masterAuto?: AutoLane[] };
/** The line of the song's tempo, when it has one that is switched on. */
export const tempoLine = (s: { masterAuto?: AutoLane[] }, off?: ReadonlySet<string>): AutoPoint[] | undefined => { const l = s.masterAuto?.find((x) => x.target === TEMPO.id); return l?.points.length && !off?.has(overKey("master", TEMPO.id)) ? l.points : undefined; };

/** Seconds from the start of the song to each of its steps, and one more for its end. Kept for as long as the line is the same. */
const tables = new WeakMap<AutoPoint[], Float64Array>();
function table(points: AutoPoint[], steps: number): Float64Array {
  const had = tables.get(points); if (had?.length === steps + 1) return had;
  const t = new Float64Array(steps + 1); for (let k = 0; k < steps; k++) t[k + 1] = t[k]! + stepSeconds(fromUnit(TEMPO, valueAt(points, k + 0.5)!));
  tables.set(points, t); return t;
}
const late = (n: number, swing: number, len: number) => (n % 2 === 1 ? (Math.min(SWING_MAX, Math.max(0, swing)) / 100) * len : 0);

export function clockOf(s: Timed, loop?: { start: number; bars: number }, off?: ReadonlySet<string>): Clock {
  const points = tempoLine(s, off);
  if (!points) { const one = stepSeconds(s.bpm); return { moving: false, time: (n) => n * one, at: (n, swing) => n * one + late(n, swing, one), len: () => one, place: (x) => x / one, dur: (a, b) => (b - a) * one, bpm: () => s.bpm }; }
  const steps = Math.round(s.bars * 16), t = table(points, steps), first = (loop?.start ?? 0) * 16, span = Math.max(1, (loop?.bars ?? s.bars) * 16);
  const one = (k: number) => { const i = Math.min(steps - 1, Math.max(0, Math.floor(k))); return t[i + 1]! - t[i]!; };
  const song = (x: number) => { if (x <= 0) return x * one(0); if (x >= steps) return t[steps]! + (x - steps) * one(steps); const i = Math.floor(x); return t[i]! + (x - i) * one(i); };
  const round = song(first + span) - song(first), place = (n: number) => first + (n - Math.floor(n / span) * span);
  const time = (n: number) => Math.floor(n / span) * round + song(place(n)) - song(first), len = (n: number) => one(place(n));
  return { moving: true, time, len, at: (n, swing) => time(n) + late(n, swing, len(n)), dur: (a, b) => song(b) - song(a), bpm: (k) => fromUnit(TEMPO, valueAt(points, k)!),
    place(x) {
      const turns = Math.floor(x / round), want = song(first) + x - turns * round; let lo = first, hi = first + span;
      while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (song(mid) <= want) lo = mid; else hi = mid; }
      return turns * span + lo - first + Math.min(1, Math.max(0, (want - song(lo)) / one(lo)));
    } };
}
