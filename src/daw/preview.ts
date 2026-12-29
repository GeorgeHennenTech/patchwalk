// Hearing a clip from the browser before loading it (Live 11 manual, pp. 76-78): the clip is put alone into
// a small song of its own, played twice through, which the Studio renders and plays. Plain data; no sound.
import { newSong, partBars, placePart, type PartClip, type Song, type Track } from "./song";
import type { Pad, Pattern } from "./drums";
import type { SynthState } from "../synth/params";

export interface Hearable { kind: "drums" | "synth"; bpm: number; swing: number; clips: PartClip[]; /** the pads it was written for, when it carries them */ rack?: Pad[] }

/** A starting pattern as something to hear: its rows, with its own pads. */
export const patternHearable = (p: Pattern): Hearable => ({ kind: "drums", bpm: p.bpm, swing: p.swing, clips: [{ at: 0, bars: p.length / (p.grid ?? 16), ...(p.grid && p.grid !== 16 ? { grid: p.grid as 12 | 24 } : {}), rows: p.lanes.map((l) => l.steps) }], rack: p.lanes.map(({ steps: _s, ...pad }) => pad) });

/**
 * The song that plays `h` twice through: drums on the pads it carries (or `pads`, the selected track's,
 * or the built-in kit), notes on `patch` (or the starting sound). Undefined when there is nothing to hear.
 */
export function previewSong(h: Hearable, pads?: Pad[], patch?: SynthState): Song | undefined {
  const long = partBars(h.clips);
  if (!h.clips.length || long <= 0) return undefined;
  const base = newSong("Preview"), keep = base.tracks.find((t) => t.kind === h.kind)!;
  const only = (h.kind === "drums" ? { ...keep, pads: h.rack?.length ? h.rack : pads?.length ? pads : (keep as { pads: Pad[] }).pads } : { ...keep, ...(patch ? { patch } : {}) }) as Track;
  let s: Song = { ...base, bpm: h.bpm, swing: h.swing, tracks: [only] };
  for (const at of [0, long]) { const made = placePart(s, only.id, h.kind, h.clips, at); if ("why" in made) return at === 0 ? undefined : { ...s, bars: long }; s = made.song; }
  return { ...s, bars: 2 * long };
}

/** Every pad of a rack struck once, in order, an eighth note apart. */
export function rackSong(pads: Pad[]): Song | undefined {
  if (!pads.length) return undefined;
  const base = newSong("Preview"), drums = base.tracks.find((t) => t.kind === "drums")!, bars = Math.max(1, Math.ceil((pads.length * 2) / 16));
  const only = { ...drums, pads: pads.map((p) => ({ ...p, mute: false, solo: false })), clips: [] } as Track;
  const made = placePart({ ...base, swing: 0, tracks: [only] }, only.id, "drums", [{ at: 0, bars, rows: pads.map((_, i) => Array.from({ length: bars * 16 }, (_x, n) => (n === i * 2 ? 2 : 0))) }], 0);
  return "why" in made ? undefined : { ...made.song, bars };
}
/** The opening of a saved song: its first eight bars, or all of it when it is shorter. */
export const songOpening = (s: Song): Song => ({ ...s, bars: Math.min(s.bars, 8) });
