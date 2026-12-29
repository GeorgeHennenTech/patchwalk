// Capture (Live 11 manual, p. 299): keep what was just played, though Record was off. Every key played is
// remembered for a while; on asking, the last phrase becomes notes. Plain data; no sound.
import { MIN_NOTE, snapStep, type NoteEv } from "./song";
import { STEPS_PER_BAR, stepSeconds } from "./drums";

export interface Played { note: number; velocity: number; /** when it went down and came up, in seconds on any steady clock */ on: number; off?: number; /** where the song was when it went down, in steps, when it was playing */ pos?: number }
/** How many played notes are remembered. */
export const KEPT = 512;

/**
 * The last phrase played: back from the newest note to the first silence of two bars or more. Timed by the
 * song's tempo and not quantized. While the song was playing the notes stay where they fell against it
 * (`bar` is where the clip goes); otherwise the first note is the start of the clip. At most `most` bars
 * are kept: the newest ones.
 */
export function capture(played: readonly Played[], bpm: number, now: number, most: number): { notes: NoteEv[]; bars: number; bar?: number } | undefined {
  const all = [...played].sort((a, b) => a.on - b.on), one = stepSeconds(bpm);
  if (!all.length) return undefined;
  let from = all.length - 1;
  const endsBefore = (i: number) => Math.max(...all.slice(0, i).map((p) => p.off ?? now));
  while (from > 0 && all[from]!.on - endsBefore(from) < 2 * STEPS_PER_BAR * one) from--;
  const phrase = all.slice(from), first = phrase[0]!, lead = first.pos !== undefined ? first.pos % STEPS_PER_BAR : 0;
  let events = phrase.map((p) => ({ p, start: lead + (p.on - first.on) / one })), bars = Math.floor(events.at(-1)!.start / STEPS_PER_BAR + 1e-9) + 1, dropped = 0;
  if (bars > most) { dropped = bars - most; events = events.filter((e) => e.start >= dropped * STEPS_PER_BAR).map((e) => ({ ...e, start: e.start - dropped * STEPS_PER_BAR })); bars = most; }
  const steps = bars * STEPS_PER_BAR, seen = new Set<string>(), notes: NoteEv[] = [];
  for (const { p, start } of events) {
    const at = Math.min(steps - MIN_NOTE, snapStep(start)), key = `${p.note}:${at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    notes.push({ note: p.note, start: at, length: Math.min(steps - at, Math.max(MIN_NOTE, snapStep(((p.off ?? now) - p.on) / one))), velocity: p.velocity });
  }
  return { notes, bars, ...(first.pos !== undefined ? { bar: Math.floor(first.pos / STEPS_PER_BAR) + dropped } : {}) };
}
