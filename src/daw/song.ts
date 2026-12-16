// A song in the Studio, as plain data and maths: tracks down the side, bars along the top, clips on the grid.
// A drum track owns a rack of pads and its clips hold the hits; a synth track owns a sound (the practice
// synth's whole settings) and its clips hold notes. No sound and no screen here.
import { INITIAL, type SynthState } from "../synth/params";
import { clean } from "../synth/patches";
import { addDevice, tidyDevices, type Device } from "./devices";
import { applyNoteFx, type FxNote } from "./notefx";
import { carryAuto, copyPiece, cutEnvs, envsFor, tidyAuto, tidyEnvs, wholeEnv, MAX_ENVS, type AutoLane, type ClipEnv } from "./automation";
import { clockOf, type Clock } from "./tempo";
import { tidyMods, type Mod } from "./modulate";
import { tidySampler, type SamplerSet } from "./sampler";
import { SLICE_COUNTS, slicePads, BPM_MAX, BPM_MIN, STEPS_PER_BAR, STRENGTH, SWING_MAX, audibleOf, defaultPads, freeId, stepSeconds, tidyPads, tidySteps, type Hit, type Lane, type Pad, type Pattern } from "./drums";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface NoteEv { /** MIDI note number */ note: number; /** steps from the clip's start */ start: number; /** steps */ length: number; /** 1 to 127 */ velocity: number; /** percent chance that it plays each time round (1 to 99); left out means always */ chance?: number; /** switched off: kept and drawn, but silent */ off?: true }
interface ClipBase { id: string; /** the bar it starts on, counting from 0 */ start: number; bars: number; /** switched off: it stays on the grid and makes no sound */ off?: boolean; /** its own name, shown on the clip (else the track's) */ name?: string; /** a colour from COLORS (else the track's) */ color?: number; /** lines that move settings of the track while this clip plays */ env?: ClipEnv[] }
export interface DrumClip extends ClipBase { /** for each pad's id, its row of steps */ hits: Record<string, Hit[]>; /** steps in a bar when it is not 16: 12 (three to a beat) or 24 (six to a beat) */ grid?: 12 | 24 }
export interface SynthClip extends ClipBase { notes: NoteEv[] }
interface TrackBase { id: string; name: string; /** a colour from COLORS, used by its clips that have none of their own */ color?: number; /** 0 to 100 */ level: number; /** -100 (left) to 100 (right) */ pan: number; mute: boolean; solo: boolean; /** the effects after the instrument, in order */ devices: Device[]; /** automation: lines along the song that move this track's settings as it plays */ auto: AutoLane[]; /** how much of this track is sent to each return track, by the return's id: 0 to 100 */ sends?: Record<string, number>; /** modulators: what moves this track's knobs by itself while the song plays */ mods?: Mod[] }
/**
 * A return track: it has no clips and no instrument. Tracks send some of their sound to it (after their own
 * level and pan), it runs that through its effects, and the result joins the song. One reverb can then serve every track.
 */
export interface ReturnTrack { id: string; name: string; level: number; pan: number; mute: boolean; /** heard alone: the tracks' own sound is silenced, what they send here is not */ solo?: boolean; devices: Device[]; /** automation of its level, pan and effects */ auto?: AutoLane[]; mods?: Mod[] }
export const MAX_RETURNS = 2, RETURN_IDS = ["ra", "rb"] as const;
/** A send's 0-to-100 as a gain: 100 sends the track at its full level, 50 a quarter of that (12 dB less). Our own choice of curve. */
export const sendGain = (v: number) => (clamp(v, 0, 100) / 100) ** 2;
/**
 * A fader's 0-to-100 as a gain. 80 is "no change" (0 dB), as it always was, and below it nothing has changed
 * (40 is 6 dB down, 0 is silence). Above 80 the fader now reaches +6 dB at the top, where it used to reach
 * only +2: the same top as the fader in Live.
 */
export const FADER_ZERO = 80, FADER_TOP_DB = 6;
export const faderDb = (level: number): number => { const v = clamp(level, 0, 100); return v <= 0 ? -Infinity : v <= FADER_ZERO ? 20 * Math.log10(v / FADER_ZERO) : ((v - FADER_ZERO) / (100 - FADER_ZERO)) * FADER_TOP_DB; };
export const faderGain = (level: number): number => { const db = faderDb(level); return db === -Infinity ? 0 : 10 ** (db / 20); };
/** A fader's place as words: "0.0 dB", "-6.0 dB", "+3.5 dB", "silent". */
export const faderText = (level: number): string => { const db = faderDb(level); return db === -Infinity ? "silent" : `${db > 0 ? "+" : ""}${db.toFixed(1)} dB`; };
export interface DrumTrack extends TrackBase { kind: "drums"; pads: Pad[]; clips: DrumClip[] }
export interface SynthTrack extends TrackBase { kind: "synth"; patch: SynthState; clips: SynthClip[]; /** note effects, in front of the synth: they change the clip's notes before they are played */ noteFx: Device[]; /** when set, the track's instrument is a sampler playing this sound file, and the synth is silent */ sampler?: SamplerSet }
/** A sound file on the timeline. It plays from `offset` for as long as the clip lasts (or until the file ends). */
export interface AudioClip extends ClipBase { /** the stored sound file's id */ sample: string; /** the file's name, shown on the clip */ label: string; /** how long the file is, in seconds */ seconds: number; /** seconds into the file where the clip starts playing */ offset: number; /** dB, -24 to 12 */ gain: number; /** semitones, -24 to 24: played faster or slower, so the length changes with it */ tune: number; /** warp: when set, the file is this many beats long, and is played at the speed that makes that true at the song's tempo (its pitch moves with the speed) */ beats?: number; /** played backwards: `offset` then counts from the file's end */ reverse?: boolean; /** seconds the clip takes to fade in and out */ fadeIn?: number; fadeOut?: number }
/** An audio track has no instrument: its clips are sound files. */
export interface AudioTrack extends TrackBase { kind: "audio"; clips: AudioClip[] }
export type Track = DrumTrack | SynthTrack | AudioTrack;
export type Clip = DrumClip | SynthClip | AudioClip;
/** How many steps a bar a clip's rows are written in: 16 unless it is a drum clip in threes. */
export const gridOf = (c: Clip): number => ("hits" in c && c.grid ? c.grid : STEPS_PER_BAR);
/** How many steps a drum clip's rows hold. */
export const clipSteps = (c: Clip): number => Math.round(c.bars * gridOf(c));
export const DRUM_GRIDS = [{ steps: 16, name: "1/16" }, { steps: 12, name: "1/8 triplets" }, { steps: 24, name: "1/16 triplets" }] as const;
/** Which kind of track a clip belongs on. */
export const clipKind = (c: Clip): Track["kind"] => ("hits" in c ? "drums" : "notes" in c ? "synth" : "audio");
/** How fast an audio clip's file is played: 1 is as recorded. Tune moves it; warp sets it from the song's tempo. */
export const audioRate = (c: Pick<AudioClip, "seconds" | "tune" | "beats">, bpm: number): number => Math.pow(2, c.tune / 12) * (c.beats && c.seconds > 0 ? c.seconds / ((c.beats * 60) / bpm) : 1);
/** How many bars an audio clip's file lasts from its offset at the song's tempo. */
export const audioBars = (c: Pick<AudioClip, "seconds" | "tune" | "beats" | "offset">, bpm: number): number => (Math.max(0, c.seconds - c.offset) / audioRate(c, bpm)) / ((240) / bpm);
export const AUDIO_GAIN = { min: -24, max: 12 } as const, AUDIO_TUNE = 24;
export interface Song { name: string; bpm: number; swing: number; /** length in bars */ bars: number; tracks: Track[]; /** the master volume, 0 to 100 */ volume: number; /** return tracks: A, then B */ returns: ReturnTrack[]; /** effects on everything, just before the master volume */ masterFx?: Device[]; /** the key the song is in: the piano roll lights these notes' rows */ scale?: { root: number; name: string }; /** named places along the song (intro, drop, break), by the bar they sit on */ markers?: { bar: number; name: string }[]; /** automation of the master volume and the master's effects */ masterAuto?: AutoLane[]; /** modulators of the master */ masterMods?: Mod[]; /** when true, a clip that is moved leaves its automation where it was */ lockAuto?: boolean }
export const MASTER_START = 85;
/** The master volume as a gain: its starting place is a little under full, to leave room when tracks add up. */
export const masterGain = (volume: number) => 0.9 * (clamp(volume, 0, 100) / MASTER_START);

export const SONG_BARS = [4, 8, 16, 32] as const, MAX_TRACKS = 8, NOTE_LOW = 0, NOTE_HIGH = 127;
/** Clip lengths each kind of track allows, in bars. */
/** A drum clip can be 1 to 4 bars; a note clip any whole number of bars up to 16. */
export const CLIP_BARS: Record<Track["kind"], readonly number[]> = { drums: [1, 2, 3, 4], synth: Array.from({ length: 16 }, (_, i) => i + 1), audio: Array.from({ length: 32 }, (_, i) => i + 1) };

/** Sounds a new synth track can start from: the practice synth's own settings, chosen by us. */
export const SOUNDS: { name: string; patch: Partial<SynthState> }[] = [
  { name: "Soft pad", patch: { shape: "saw", voices: 5, detune: 22, spread: 80, filterOn: true, cutoff: 1800, resonance: 10, envA: 600, envD: 800, envS: 80, envR: 1200, chorusOn: true, reverbOn: true, reverbSize: 3, reverbMix: 35, volumeDb: -10 } },
  { name: "Bass", patch: { shape: "saw", octave: -2, subOn: true, filterOn: true, cutoff: 600, resonance: 20, envA: 2, envD: 250, envS: 60, envR: 80, voiceMode: "mono", volumeDb: -6 } },
  { name: "Pluck", patch: { shape: "saw", filterOn: true, cutoff: 700, resonance: 15, env2Dest: "cutoff", env2Amount: 55, env2D: 220, envA: 2, envD: 260, envS: 0, envR: 180, delayOn: true, delayMix: 25, volumeDb: -6 } },
  { name: "Lead", patch: { shape: "square", filterOn: true, cutoff: 4200, resonance: 12, envA: 4, envD: 300, envS: 75, envR: 120, voiceMode: "mono", glide: 60, volumeDb: -8 } },
  { name: "Big saw chords", patch: { shape: "saw", voices: 7, detune: 30, spread: 100, filterOn: true, cutoff: 5200, resonance: 8, envA: 4, envD: 500, envS: 85, envR: 220, reverbOn: true, reverbSize: 2, reverbMix: 20, volumeDb: -11 } },
  { name: "Plain saw", patch: { volumeDb: -6 } },
];
export const soundPatch = (name: string): SynthState => ({ ...INITIAL, ...(SOUNDS.find((s) => s.name === name)?.patch ?? {}) });

export const DRUMS_START = 40;
const track = (id: string, kind: Track["kind"], name: string): Track => (kind === "audio" ? { id, kind, name, level: 80, pan: 0, mute: false, solo: false, auto: [], devices: [], clips: [] } : kind === "drums"
  // a new drum track starts 6 dB down: the drums are much louder than a synth at the same fader place
  ? { id, kind, name, level: DRUMS_START, pan: 0, mute: false, solo: false, auto: [], devices: [], pads: defaultPads(), clips: [] }
  : { id, kind, name, level: 80, pan: 0, mute: false, solo: false, auto: [], devices: [], noteFx: [], patch: soundPatch("Soft pad"), clips: [] });
export const newSong = (name = "New song"): Song => ({ name, bpm: 120, swing: 0, bars: 8, volume: MASTER_START, returns: [], tracks: [track("t1", "drums", "Drums"), track("t2", "synth", "Soft pad")] });

const withTrack = (s: Song, id: string, change: (t: Track) => Track): Song => ({ ...s, tracks: s.tracks.map((t) => (t.id === id ? change(t) : t)) });
const withClip = (s: Song, trackId: string, clipId: string, change: (c: Clip) => Clip): Song => withTrack(s, trackId, (t) => ({ ...t, clips: t.clips.map((c) => (c.id === clipId ? change(c) : c)) } as Track));
export const trackOf = (s: Song, id: string | undefined): Track | undefined => s.tracks.find((t) => t.id === id);
export const clipOf = (t: Track | undefined, id: string | undefined): Clip | undefined => t?.clips.find((c) => c.id === id);
/** The clip of a track that covers a bar. */
/** Clips start and end on a beat: a quarter of a bar. */
export const BEAT = 0.25;
export const snapBar = (x: number) => Math.round(x / BEAT) * BEAT;
/** Whether a clip on this kind of track may be this long: a whole number of beats, up to the longest in `CLIP_BARS`. */
export const okBars = (kind: Track["kind"], bars: number) => bars >= BEAT && bars <= CLIP_BARS[kind].at(-1)! && Number.isInteger(bars / BEAT);
/** A place in the song in words: "bar 3", or "bar 3, beat 2" when it is not on a bar line. */
export const placeName = (start: number) => { const bar = Math.floor(start + 1e-9), beat = Math.round((start - bar) / BEAT); return beat ? `bar ${bar + 1}, beat ${beat + 1}` : `bar ${bar + 1}`; };
export const clipAt = (t: Track, bar: number): Clip | undefined => t.clips.find((c) => bar >= c.start && bar < c.start + c.bars);
/** Whether `bars` bars starting at `bar` are inside the song and free on this track (not counting one clip). */
export const isFree = (s: Song, t: Track, bar: number, bars: number, except?: string): boolean =>
  bar >= 0 && bar + bars <= s.bars && !t.clips.some((c) => c.id !== except && bar < c.start + c.bars && c.start < bar + bars);

export function addTrack(s: Song, kind: Track["kind"], sound = "Soft pad"): Song {
  if (s.tracks.length >= MAX_TRACKS) return s;
  const id = freeId(s.tracks.map((t) => t.id), "t"), t = track(id, kind, kind === "drums" ? "Drums" : kind === "audio" ? "Audio" : sound);
  return { ...s, tracks: [...s.tracks, t.kind === "synth" ? { ...t, patch: { ...soundPatch(sound), bpm: s.bpm } } : t] };
}
/** A copy of a track, put straight under it: its sound, effects, clips, automation and settings. Refused when the song is full. */
export function duplicateTrack(s: Song, id: string): { song: Song; track: string } | undefined {
  const i = s.tracks.findIndex((t) => t.id === id);
  if (i < 0 || s.tracks.length >= MAX_TRACKS) return undefined;
  const made = freeId(s.tracks.map((t) => t.id), "t"), copy = { ...(JSON.parse(JSON.stringify(s.tracks[i])) as Track), id: made };
  return { song: { ...s, tracks: [...s.tracks.slice(0, i + 1), copy, ...s.tracks.slice(i + 1)] }, track: made };
}
/** Move a track to another place in the list (0 is the top). Everything that names a track goes by its id, so nothing else changes. */
export function moveTrack(s: Song, id: string, to: number): Song {
  const from = s.tracks.findIndex((t) => t.id === id);
  if (from < 0) return s;
  const at = Math.max(0, Math.min(s.tracks.length - 1, Math.round(to)));
  if (at === from) return s;
  const tracks = s.tracks.filter((t) => t.id !== id);
  tracks.splice(at, 0, s.tracks[from]!);
  return { ...s, tracks };
}
/** A track emptied to start it again: its clips and automation go; its sound, effects, level and name stay. */
export const clearTrack = (s: Song, id: string): Song => ({ ...s, tracks: s.tracks.map((t) => (t.id === id ? ({ ...t, clips: [], auto: [] } as Track) : t)) });
export const removeTrack = (s: Song, id: string): Song => ({ ...s, tracks: s.tracks.filter((t) => t.id !== id) });
export const setTrack = (s: Song, id: string, change: Partial<Pick<TrackBase, "name" | "level" | "pan" | "mute" | "solo" | "color">>): Song =>
  withTrack(s, id, (t) => ({ ...t, ...change, ...(change.name !== undefined ? { name: change.name.slice(0, 24) } : {}), ...(change.level !== undefined ? { level: clamp(change.level, 0, 100) } : {}) }));
/** Replace a track's chain of effects. */
/**
 * Add a return track. The first starts with a reverb and the second with a delay, each giving only the effect
 * and none of the untouched sound, which is what a return is for; either can be changed.
 */
export function addReturn(s: Song): Song {
  const id = RETURN_IDS.find((x) => !s.returns.some((r) => r.id === x)); if (!id) return s;
  const kind = id === "ra" ? "reverb" : "delay", made = addDevice([], kind), devices = made.map((d) => ({ ...d, p: { ...d.p, mix: 100 } }));
  const returns = [...s.returns, { id, name: id === "ra" ? "A Reverb" : "B Delay", level: 80, pan: 0, mute: false, devices }].sort((a, b) => a.id.localeCompare(b.id));
  return { ...s, returns };
}
export const removeReturn = (s: Song, id: string): Song => ({ ...s, returns: s.returns.filter((r) => r.id !== id), tracks: s.tracks.map((t) => { if (!t.sends || !(id in t.sends)) return t; const { [id]: _gone, ...sends } = t.sends; return { ...t, sends }; }) });
export const setReturn = (s: Song, id: string, change: Partial<Omit<ReturnTrack, "id">>): Song => ({ ...s, returns: s.returns.map((r) => (r.id === id ? { ...r, ...change } : r)) });
export const setSend = (s: Song, trackId: string, returnId: string, v: number): Song => withTrack(s, trackId, (t) => ({ ...t, sends: { ...(t.sends ?? {}), [returnId]: clamp(Math.round(v), 0, 100) } }));
export const setDevices = (s: Song, id: string, devices: Device[]): Song => withTrack(s, id, (t) => ({ ...t, devices }));
export const setPatch = (s: Song, id: string, patch: SynthState): Song => withTrack(s, id, (t) => (t.kind === "synth" ? { ...t, patch } : t));
export const setSongTempo = (s: Song, bpm: number): Song => { const b = clamp(Math.round(bpm), BPM_MIN, BPM_MAX); return { ...s, bpm: b, tracks: s.tracks.map((t) => (t.kind === "synth" ? { ...t, patch: { ...t.patch, bpm: b } } : t)) }; };
export const setSongSwing = (s: Song, swing: number): Song => ({ ...s, swing: clamp(Math.round(swing), 0, SWING_MAX) });
/** Change the song's length. Clips that would no longer fit are removed. */
/**
 * One clip of a saved part: where it sits from the part's first bar, and what is in it. Drum rows go by pad
 * order, not pad id, so a part fits any track's rack.
 */
export interface PartClip { at: number; bars: number; rows?: Hit[][]; grid?: 12 | 24; notes?: NoteEv[]; name?: string; color?: number; env?: ClipEnv[] }
/** The chosen clips of a track as a part: in order, counted from the first one's start. Audio clips are left out. */
export function partOf(t: Track, ids: readonly string[]): PartClip[] {
  if (t.kind === "audio") return [];
  const clips = [...t.clips].filter((c) => ids.includes(c.id)).sort((a, b) => a.start - b.start), from = clips[0]?.start ?? 0;
  return clips.map((c) => ("hits" in c
    ? { at: c.start - from, bars: c.bars, ...tidyLook(c), ...withEnv(c.env), ...(c.grid ? { grid: c.grid } : {}), rows: (t as DrumTrack).pads.map((pad) => tidySteps(c.hits[pad.id], clipSteps(c))) }
    : { at: c.start - from, bars: c.bars, ...tidyLook(c), ...withEnv(c.env), notes: (c as SynthClip).notes.map((n) => ({ ...n })) }));
}
/** A part read from storage, made safe: clips of a legal length that do not overlap, at most 64, within 32 bars. */
export function tidyPart(kind: "drums" | "synth", raw: unknown): PartClip[] {
  const out: PartClip[] = [];
  for (const x of (Array.isArray(raw) ? raw : []).slice(0, 64) as Partial<PartClip>[]) {
    if (!x || typeof x !== "object") continue;
    const at = snapBar(Number(x.at)), bars = snapBar(Number(x.bars));
    if (!Number.isFinite(at) || at < 0 || !okBars(kind, bars) || at + bars > SONG_BARS.at(-1)! || out.some((o) => at < o.at + o.bars && o.at < at + bars)) continue;
    if (kind === "drums") { const grid = x.grid === 12 || x.grid === 24 ? x.grid : undefined, steps = Math.round(bars * (grid ?? STEPS_PER_BAR)); if (!Array.isArray(x.rows)) continue; out.push({ at, bars, ...tidyLook(x), ...withEnv(tidyEnvs(x.env, bars * STEPS_PER_BAR)), ...(grid ? { grid } : {}), rows: x.rows.slice(0, 16).map((r) => tidySteps(r, steps)) }); }
    else { const steps = bars * STEPS_PER_BAR; out.push({ at, bars, ...tidyLook(x), ...withEnv(tidyEnvs(x.env, steps)), notes: (Array.isArray(x.notes) ? x.notes : []).filter((n) => n && [n.note, n.start, n.length].every(Number.isFinite) && n.start >= 0 && n.start < steps).slice(0, 512).map((n) => tidyNote({ ...n, velocity: Number(n.velocity) || 100 }, steps)) }); }
  }
  return out.sort((a, b) => a.at - b.at);
}
/** How many bars a part covers, first clip's start to last clip's end. */
export const partBars = (part: readonly PartClip[]): number => part.reduce((m, c) => Math.max(m, c.at + c.bars), 0);
/**
 * Put a part on a track with its first clip at `atBar`. Every clip must land on empty bars; with `search` the
 * part goes to the first place from there where it fits. A song too short for it grows to the next length
 * that holds it. Says why when it cannot be done.
 */
export function placePart(s: Song, trackId: string, kind: "drums" | "synth", part: readonly PartClip[], atBar: number, search = false): { song: Song; clips: string[]; grew: boolean } | { why: string } {
  const t = trackOf(s, trackId), long = partBars(part), most = SONG_BARS.at(-1)!;
  if (!t) return { why: "Select a track first." };
  if (t.kind !== kind) return { why: kind === "drums" ? "That is a drum clip: it goes on a drum track." : "That is a clip of notes: it goes on a synth track." };
  if (!part.length) return { why: "There is nothing in it." };
  const fits = (bar: number) => bar + long <= most && part.every((c) => isFree({ ...s, bars: most }, t, bar + c.at, c.bars));
  let bar = Math.max(0, snapBar(atBar));
  if (search) while (bar + long <= most && !fits(bar)) bar = Math.floor(bar) + 1;
  if (bar + long > most) return { why: search ? `There is no empty stretch of ${long} bars on this track.` : `It is ${long} bars long, and a song ends at bar ${most}.` };
  if (!fits(bar)) return { why: "Other clips are in the way there. Drop it on empty bars." };
  const bars = SONG_BARS.find((b) => b >= Math.max(s.bars, bar + long)) ?? most, ids: string[] = [];
  const song = withTrack({ ...s, bars }, trackId, (x) => {
    const made = part.map((c): Clip => { const id = freeId([...x.clips.map((k) => k.id), ...ids], "c"); ids.push(id);
      return x.kind === "drums"
        ? { id, start: bar + c.at, bars: c.bars, ...tidyLook(c), ...withEnv(envsFor(c.env, x)), ...(c.grid ? { grid: c.grid } : {}), hits: Object.fromEntries(x.pads.map((pad, i) => [pad.id, tidySteps(c.rows?.[i], Math.round(c.bars * (c.grid ?? STEPS_PER_BAR)))])) }
        : { id, start: bar + c.at, bars: c.bars, ...tidyLook(c), ...withEnv(envsFor(c.env, x)), notes: (c.notes ?? []).map((n) => tidyNote(n, c.bars * STEPS_PER_BAR)) }; });
    return { ...x, clips: [...x.clips, ...made] } as Track; });
  return { song, clips: ids, grew: bars > s.bars };
}
export const setSongBars = (s: Song, bars: number): Song => ({ ...s, bars, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.start + c.bars <= bars) } as Track)) });

/** Put a new one-bar clip on a track at a bar. Gives back the song and the clip's id, or nothing when the bar is taken. */
export function addClip(s: Song, trackId: string, bar: number): { song: Song; clip: string } | undefined {
  const t = trackOf(s, trackId);
  if (!t || t.kind === "audio") return undefined;   // an audio clip is made from a sound file: addAudioClip
  // a bar long, or as long as the room before the next clip (or the song's end) when that is less
  const next = Math.min(s.bars, ...t.clips.filter((c) => c.start >= bar).map((c) => c.start)), bars = Math.min(1, snapBar(next - bar));
  if (bars < BEAT || !isFree(s, t, bar, bars)) return undefined;
  const id = freeId(t.clips.map((c) => c.id), "c");
  const clip: Clip = t.kind === "drums" ? { id, start: bar, bars, hits: {} } : { id, start: bar, bars, notes: [] };
  return { song: withTrack(s, trackId, (x) => ({ ...x, clips: [...x.clips, clip] } as Track)), clip: id };
}
/** Put a sound file on an audio track as a clip: at `bar` or the first free place after it, as long as the file lasts at the song's tempo (to the beat above), cut short where the next clip or the song's end is in the way. */
export function addAudioClip(s: Song, trackId: string, file: { id: string; name: string; seconds: number }, bar = 0): { song: Song; clip: string } | undefined {
  const t = trackOf(s, trackId);
  if (!t || t.kind !== "audio" || !(file.seconds > 0)) return undefined;
  const want = Math.min(CLIP_BARS.audio.at(-1)!, Math.max(BEAT, Math.ceil(file.seconds / (240 / s.bpm) / BEAT - 1e-6) * BEAT));
  for (let at = snapBar(Math.max(0, bar)); at < s.bars; at += BEAT) {
    if (clipAt(t, at)) continue;
    const next = Math.min(s.bars, ...t.clips.filter((c) => c.start >= at).map((c) => c.start)), bars = Math.min(want, snapBar(next - at));
    if (bars < BEAT) continue;
    const id = freeId(t.clips.map((c) => c.id), "c"), clip: AudioClip = { id, start: at, bars, sample: file.id, label: file.name.slice(0, 40), seconds: file.seconds, offset: 0, gain: 0, tune: 0 };
    return { song: withTrack(s, trackId, (x) => ({ ...x, clips: [...x.clips, clip] } as Track)), clip: id };
  }
  return undefined;
}
/** Change an audio clip's settings (gain, tune, offset, warp). */
export const setAudioClip = (s: Song, trackId: string, clipId: string, change: Partial<Pick<AudioClip, "gain" | "tune" | "offset" | "beats" | "sample" | "seconds" | "label" | "reverse" | "fadeIn" | "fadeOut">>): Song => withClip(s, trackId, clipId, (c) => { if (clipKind(c) !== "audio") return c; const a = { ...(c as AudioClip), ...change }; if (!(a.beats! > 0)) delete a.beats; return tidyAudioClip(a); });
/** The longest fade an audio clip can have, in seconds. */
export const FADE_MAX = 8;
const tidyAudioClip = (a: AudioClip): AudioClip => { const seconds = clamp(Number(a.seconds) || 0, 0, 3600), out: AudioClip = { ...a, label: String(a.label ?? "").slice(0, 40), seconds, offset: clamp(Number(a.offset) || 0, 0, Math.max(0, seconds - 0.01)), gain: clamp(Number(a.gain) || 0, AUDIO_GAIN.min, AUDIO_GAIN.max), tune: clamp(Math.round(Number(a.tune) || 0), -AUDIO_TUNE, AUDIO_TUNE) }; if (Number.isFinite(a.beats) && a.beats! > 0) out.beats = clamp(Math.round(a.beats! * 4) / 4, 0.25, 512); else delete out.beats; if (a.reverse === true) out.reverse = true; else delete out.reverse; for (const k of ["fadeIn", "fadeOut"] as const) { const f = clamp(Number(a[k]) || 0, 0, FADE_MAX); if (f > 0) out[k] = f; else delete out[k]; } return out; };
export const removeClip = (s: Song, trackId: string, clipId: string): Song => withTrack(s, trackId, (t) => ({ ...t, clips: t.clips.filter((c) => c.id !== clipId) } as Track));
/** Copy a clip into the first free place after it. Nothing when there is no room. */
export function duplicateClip(s: Song, trackId: string, clipId: string): { song: Song; clip: string } | undefined {
  const t = trackOf(s, trackId), c = clipOf(t, clipId);
  if (!t || !c) return undefined;
  for (let bar = c.start + c.bars; bar + c.bars <= s.bars; bar++) {
    if (!isFree(s, t, bar, c.bars)) continue;
    const id = freeId(t.clips.map((x) => x.id), "c"), copy = JSON.parse(JSON.stringify({ ...c, id, start: bar })) as Clip;
    return { song: withTrack(s, trackId, (x) => ({ ...x, clips: [...x.clips, copy] } as Track)), clip: id };
  }
  return undefined;
}
/** Put a copy of a clip (from anywhere) on a track, in the first free place at or after a bar. Nothing when the kinds differ or there is no room. */
export function pasteClip(s: Song, trackId: string, clip: Clip, atBar: number): { song: Song; clip: string } | undefined {
  const t = trackOf(s, trackId);
  if (!t || clipKind(clip) !== t.kind) return undefined;
  for (let bar = Math.max(0, atBar); bar + clip.bars <= s.bars; bar++) {
    if (!isFree(s, t, bar, clip.bars)) continue;
    const id = freeId(t.clips.map((x) => x.id), "c"), copy = JSON.parse(JSON.stringify({ ...clip, id, start: bar, env: undefined, ...withEnv(envsFor(clip.env, t)) })) as Clip;
    return { song: withTrack(s, trackId, (x) => ({ ...x, clips: [...x.clips, copy] } as Track)), clip: id };
  }
  return undefined;
}
/** Switch a clip off (it stays where it is and is silent) or back on. */
export const toggleClipOff = (s: Song, trackId: string, clipId: string): Song => withClip(s, trackId, clipId, (c) => { const { off, ...rest } = c; return (off ? rest : { ...rest, off: true }) as Clip; });
/** Move a clip by whole bars, if the place is free. */
export function moveClip(s: Song, trackId: string, clipId: string, by: number): Song {
  const t = trackOf(s, trackId), c = clipOf(t, clipId);
  if (!t || !c || !isFree(s, t, c.start + by, c.bars, c.id)) return s;
  return carried(withClip(s, trackId, clipId, (x) => ({ ...x, start: x.start + by })), trackId, c.start, c.start + by, c.bars, false);
}
/** A clip moved along its track: its automation goes with it, unless the song says automation is locked in place. */
const carried = (s: Song, trackId: string, fromBar: number, toBar: number, bars: number, copy: boolean): Song => (s.lockAuto ? s : withTrack(s, trackId, (t) => { const auto = carryAuto(t.auto, fromBar * STEPS_PER_BAR, toBar * STEPS_PER_BAR, bars * STEPS_PER_BAR, copy); return auto === t.auto ? t : { ...t, auto }; }));
/** A clip's lines when the clip gets another length: what lies past a new end goes. */
const fitEnvs = (s: Song, trackId: string, clipId: string, bars: number): Song => withClip(s, trackId, clipId, (c) => (c.env && bars < c.bars ? { ...c, env: c.env.map((e) => (e.loop ? e : { ...e, points: copyPiece(e.points, 0, bars * STEPS_PER_BAR)?.points ?? [] })) } : c));
/** The lines of a clip. An empty list takes them away. */
const withEnv = (env: ClipEnv[] | undefined): { env?: ClipEnv[] } => (env?.length ? { env } : {});
export const setClipEnvs = (s: Song, trackId: string, clipId: string, env: ClipEnv[]): Song => withClip(s, trackId, clipId, (c) => { const { env: _was, ...rest } = c; return { ...rest, ...withEnv(env.slice(0, MAX_ENVS)) } as Clip; });
/** Change a clip's length, if the kind of track allows it and there is room. A drum clip made longer repeats itself. */
export function setClipBars(s: Song, trackId: string, clipId: string, bars: number): Song {
  const t = trackOf(s, trackId), c = clipOf(t, clipId);
  if (!t || !c || bars === c.bars || !okBars(t.kind, bars) || !isFree(s, t, c.start, bars, c.id)) return s;
  const steps = bars * STEPS_PER_BAR;
  return withClip(fitEnvs(s, trackId, clipId, bars), trackId, clipId, (x) => ("hits" in x
    ? { ...x, bars, hits: Object.fromEntries(Object.entries(x.hits).map(([k, row]) => [k, Array.from({ length: Math.round(bars * gridOf(x)) }, (_, i) => row[i % clipSteps(x)] ?? 0)])) }
    : !("notes" in x) ? { ...x, bars }
    : { ...x, bars, notes: x.notes.filter((n) => n.start < steps).map((n) => ({ ...n, length: Math.min(n.length, steps - n.start) })) }));
}

/** A drum clip seen as a pattern (the pads with this clip's rows), so the step grid can edit it. */
export function clipPattern(s: Song, t: DrumTrack, c: DrumClip): Pattern {
  const length = clipSteps(c);
  return { name: t.name, bpm: s.bpm, swing: s.swing, length, ...(c.grid ? { grid: c.grid } : {}), lanes: t.pads.map((pad) => ({ ...pad, steps: tidySteps(c.hits[pad.id], length) })) };
}
/** Put an edited pattern back: the pads go to the track (all its clips share them), the rows to the clip. */
export function withPattern(s: Song, trackId: string, clipId: string, p: Pattern): Song {
  const pads: Pad[] = p.lanes.map(({ steps: _steps, ...pad }: Lane) => pad), bars = p.length / (p.grid ?? STEPS_PER_BAR);
  let next = withTrack(s, trackId, (t) => (t.kind === "drums" ? { ...t, pads } : t));
  const t = trackOf(next, trackId), c = clipOf(t, clipId);
  if (t && c && bars !== c.bars && isFree(next, t, c.start, bars, c.id)) next = withClip(fitEnvs(next, trackId, clipId, bars), trackId, clipId, (x) => ({ ...x, bars }));
  const now = clipOf(trackOf(next, trackId), clipId), steps = now ? clipSteps(now) : STEPS_PER_BAR;
  return withClip(next, trackId, clipId, (x) => ("hits" in x ? { ...x, hits: Object.fromEntries(p.lanes.map((l) => [l.id, tidySteps(l.steps, steps)])) } : x));
}
/** Put a drum clip on another grid (16, 12 or 24 steps a bar). Each hit moves to the nearest step of the new grid; where two land together the harder one stays. */
export function setClipGrid(s: Song, trackId: string, clipId: string, grid: number): Song {
  const was = clipOf(trackOf(s, trackId), clipId);
  if (!was || !("hits" in was) || gridOf(was) === grid || ![12, 16, 24].includes(grid)) return s;
  return withClip(s, trackId, clipId, (x) => { if (!("hits" in x)) return x;
    const from = clipSteps(x), to = Math.round(x.bars * grid), { grid: _old, ...rest } = x;
    const hits = Object.fromEntries(Object.entries(x.hits).map(([k, row]) => { const out = Array.from({ length: to }, () => 0 as Hit); row.slice(0, from).forEach((h, i) => { if (!h) return; const j = Math.min(to - 1, Math.round((i / from) * to)); if (h > out[j]!) out[j] = h; }); return [k, out]; }));
    return (grid === STEPS_PER_BAR ? { ...rest, hits } : { ...rest, hits, grid }) as DrumClip; });
}
/** Change one pad on a drum track without touching any clip. */
export const withPads = (s: Song, trackId: string, pads: Pad[]): Song => withTrack(s, trackId, (t) => (t.kind === "drums" ? { ...t, pads } : t));

// Notes in a synth clip
const sameNote = (a: NoteEv, b: NoteEv) => a.note === b.note && a.start === b.start;
/**
 * Notes need not sit on sixteenths. A place or a length is kept to twenty-fourths of a step, which holds
 * thirty-seconds, sixty-fourths and the triplets of each exactly. `MIN_NOTE` is the shortest a note can be.
 */
export const FINE = 24, MIN_NOTE = 0.25;
export const snapStep = (x: number) => Math.round(x * FINE) / FINE;
/** The grids the piano roll can be set to, in sixteenth steps. */
export const GRIDS: { name: string; steps: number }[] = [{ name: "1/4", steps: 4 }, { name: "1/8", steps: 2 }, { name: "1/16", steps: 1 }, { name: "1/32", steps: 0.5 }, { name: "1/8 triplet", steps: 4 / 3 }, { name: "1/16 triplet", steps: 2 / 3 }, { name: "1/32 triplet", steps: 1 / 3 }];
export const tidyNote = (n: NoteEv, steps: number): NoteEv => { const start = clamp(snapStep(n.start), 0, steps - MIN_NOTE); return { note: clamp(Math.round(n.note), NOTE_LOW, NOTE_HIGH), start, length: clamp(snapStep(n.length), MIN_NOTE, steps - start), velocity: clamp(Math.round(n.velocity), 1, 127), ...(Number.isFinite(n.chance) && n.chance! < 100 ? { chance: clamp(Math.round(n.chance!), 0, 99) } : {}), ...(n.off ? { off: true as const } : {}) }; };
/** Add a note, or replace the one that starts at the same place on the same key. */
export const putNote = (s: Song, trackId: string, clipId: string, n: NoteEv): Song => withClip(s, trackId, clipId, (c) => ("notes" in c ? { ...c, notes: [...c.notes.filter((x) => !sameNote(x, n)), tidyNote(n, c.bars * STEPS_PER_BAR)].sort((a, b) => a.start - b.start || a.note - b.note) } : c));
export const dropNote = (s: Song, trackId: string, clipId: string, n: Pick<NoteEv, "note" | "start">): Song => withClip(s, trackId, clipId, (c) => ("notes" in c ? { ...c, notes: c.notes.filter((x) => !(x.note === n.note && x.start === n.start)) } : c));
/** Replace a clip's notes (each kept inside the clip; two notes cannot start at the same place on the same key). */
export const setNotes = (s: Song, trackId: string, clipId: string, notes: NoteEv[]): Song => withClip(s, trackId, clipId, (c) => { if (!("notes" in c)) return c; const steps = c.bars * STEPS_PER_BAR, seen = new Set<string>(), out: NoteEv[] = []; for (const n of notes.map((x) => tidyNote(x, steps))) { const k = `${n.note}:${n.start}`; if (!seen.has(k)) { seen.add(k); out.push(n); } } return { ...c, notes: out.sort((x, y) => x.start - y.start || x.note - y.note) }; });
// Working on a chosen set of notes (the piano roll's selection). A note is known by its key and where it starts.
export const noteKey = (n: Pick<NoteEv, "note" | "start">) => `${n.note}:${n.start}`;
const span = (picked: NoteEv[]) => ({ from: Math.min(...picked.map((n) => n.start)), to: Math.max(...picked.map((n) => n.start + n.length)), low: Math.min(...picked.map((n) => n.note)), high: Math.max(...picked.map((n) => n.note)) });
/** Move the chosen notes by steps and semitones, as far as the clip and the keyboard allow. Gives back the notes and the chosen notes' new keys. */
export function shiftNotes(notes: NoteEv[], keys: ReadonlySet<string>, bySteps: number, bySemis: number, steps: number): { notes: NoteEv[]; keys: Set<string> } {
  const picked = notes.filter((n) => keys.has(noteKey(n)));
  if (!picked.length) return { notes, keys: new Set(keys) };
  const s = span(picked), dx = snapStep(clamp(bySteps, -s.from, steps - s.to)), dy = clamp(Math.round(bySemis), NOTE_LOW - s.low, NOTE_HIGH - s.high);
  if (!dx && !dy) return { notes, keys: new Set(keys) };
  const moved = picked.map((n) => ({ ...n, start: snapStep(n.start + dx), note: n.note + dy })), taken = new Set(moved.map(noteKey));
  return { notes: [...notes.filter((n) => !keys.has(noteKey(n)) && !taken.has(noteKey(n))), ...moved], keys: taken };
}
/** Make the chosen notes longer or shorter by steps; none goes under one step or past the end of the clip. */
export const stretchNotes = (notes: NoteEv[], keys: ReadonlySet<string>, bySteps: number, steps: number): NoteEv[] => notes.map((n) => (keys.has(noteKey(n)) ? { ...n, length: clamp(snapStep(n.length + bySteps), MIN_NOTE, steps - n.start) } : n));
/** Copy the chosen notes to straight after themselves (what "duplicate" does). Copies that would start past the end are left out. */
export function duplicateNotes(notes: NoteEv[], keys: ReadonlySet<string>, steps: number): { notes: NoteEv[]; keys: Set<string> } {
  const picked = notes.filter((n) => keys.has(noteKey(n)));
  if (!picked.length) return { notes, keys: new Set(keys) };
  const s = span(picked), by = Math.max(1, s.to - s.from);
  const copies = picked.map((n) => ({ ...n, start: n.start + by })).filter((n) => n.start < steps).map((n) => ({ ...n, length: Math.min(n.length, steps - n.start) })), taken = new Set(copies.map(noteKey));
  return copies.length ? { notes: [...notes.filter((n) => !taken.has(noteKey(n))), ...copies], keys: taken } : { notes, keys: new Set(keys) };
}
/** The note of a clip that covers a key at a step. */
export const noteAt = (c: SynthClip, note: number, step: number): NoteEv | undefined => c.notes.find((n) => n.note === note && step >= n.start && step < n.start + n.length);

/**
 * A clip's fades as a line, for the `seconds` heard from `gone` seconds into a clip that sounds for `whole`.
 * Fades that would overlap are shortened together so they meet.
 */
export function fadeLine(fadeIn: number, fadeOut: number, gone: number, whole: number, seconds: number): [number, number][] {
  const fit = Math.min(1, whole / Math.max(1e-9, fadeIn + fadeOut)), i = fadeIn * fit, o = fadeOut * fit;
  const level = (t: number) => Math.max(0, Math.min(1, i > 0 ? t / i : 1, o > 0 ? (whole - t) / o : 1));
  const turns = [i, whole - o].map((t) => t - gone).filter((x, n, all) => x > 1e-6 && x < seconds - 1e-6 && all.findIndex((y) => Math.abs(y - x) < 1e-6) === n);
  return [0, ...turns, seconds].map((x): [number, number] => [x, level(gone + x)]);
}
export type SongEvent = { track: string; /** seconds from the start of playing */ at: number; /** step within the song */ step: number } & ({ kind: "hit"; pad: Pad; strength: number } | { kind: "note"; note: number; seconds: number; velocity: number } | { kind: "audio"; sample: string; /** seconds into the file */ offset: number; /** how long it sounds, in seconds of the song */ seconds: number; rate: number; /** where the tempo moves under a warped clip: [seconds from its start, rate] */ rates?: [number, number][]; /** as a multiplier */ gain: number; reverse?: boolean; /** the clip's fades over this stretch: [seconds from its start, level 0 to 1], joined by straight lines */ fade?: [number, number][] });
/**
 * Everything that sounds from step `from` up to but not including `until`. Steps count on for ever from the
 * moment Play was pressed; the song (or the looped stretch of it, `loop`, in bars) goes round and round.
 * This is the one place that decides what is heard and when.
 */
const played = new WeakMap<NoteEv[], { chain: Device[]; bars: number; out: FxNote[] }>();
/** A clip's notes as they are actually played: after the track's note effects. Worked out once per change. */
const sounding = new WeakMap<NoteEv[], NoteEv[]>();
/** A clip's notes without the ones that are switched off. */
const soundingNotes = (notes: NoteEv[]): NoteEv[] => { if (!notes.some((n) => n.off)) return notes; let f = sounding.get(notes); if (!f) { f = notes.filter((n) => !n.off); sounding.set(notes, f); } return f; };
/** Switch the chosen notes off (silent, but kept) or back on: off if any of them is on. */
export const toggleNotesOff = (notes: NoteEv[], keys: ReadonlySet<string>): NoteEv[] => { const off = notes.some((n) => keys.has(noteKey(n)) && !n.off); return notes.map((n) => { if (!keys.has(noteKey(n)) || !!n.off === off) return n; const { off: _was, ...rest } = n; return off ? { ...rest, off: true as const } : rest; }); };
/** Solo one track and take every other track's solo away (what a plain click on S does); an already-soloed track is un-soloed. */
export const soloOnly = (s: Song, id: string): Song => { const was = trackOf(s, id)?.solo; return { ...s, tracks: s.tracks.map((t) => (t.id === id ? { ...t, solo: !was } : t.solo ? { ...t, solo: false } : t)) as Track[] }; };
export function playedNotes(t: SynthTrack, c: SynthClip): FxNote[] {
  if (!t.noteFx.some((d) => d.on)) return soundingNotes(c.notes);
  const have = played.get(c.notes);
  if (have && have.chain === t.noteFx && have.bars === c.bars) return have.out;
  const out = applyNoteFx(t.noteFx, soundingNotes(c.notes), c.bars * STEPS_PER_BAR);
  played.set(c.notes, { chain: t.noteFx, bars: c.bars, out });
  return out;
}
// ---- note tools: each works on the chosen notes, or on every note when none is chosen ----
const chosen = (notes: NoteEv[], keys: ReadonlySet<string>) => (keys.size ? notes.filter((n) => keys.has(noteKey(n))) : notes);
const swap = (notes: NoteEv[], keys: ReadonlySet<string>, made: NoteEv[]): { notes: NoteEv[]; keys: Set<string> } => { const taken = new Set(made.map(noteKey)), rest = (keys.size ? notes.filter((n) => !keys.has(noteKey(n))) : []).filter((n) => !taken.has(noteKey(n))); return { notes: [...rest, ...made], keys: keys.size ? taken : new Set() }; };
/** Play the chosen notes backwards: the last becomes the first, within the stretch they cover. */
export function reverseNotes(notes: NoteEv[], keys: ReadonlySet<string>): { notes: NoteEv[]; keys: Set<string> } {
  const picked = chosen(notes, keys); if (!picked.length) return { notes, keys: new Set(keys) };
  const s = span(picked); return swap(notes, keys, picked.map((n) => ({ ...n, start: s.from + s.to - (n.start + n.length) })));
}
/** Turn the chosen notes upside down: the highest becomes the lowest. */
export function invertNotes(notes: NoteEv[], keys: ReadonlySet<string>): { notes: NoteEv[]; keys: Set<string> } {
  const picked = chosen(notes, keys); if (!picked.length) return { notes, keys: new Set(keys) };
  const s = span(picked); return swap(notes, keys, picked.map((n) => ({ ...n, note: s.low + s.high - n.note })));
}
/** Twice as fast (factor 0.5) or half as fast (factor 2), from the first chosen note. Notes that no longer fit in the clip are dropped. */
export function scaleTime(notes: NoteEv[], keys: ReadonlySet<string>, factor: number, steps: number): { notes: NoteEv[]; keys: Set<string> } {
  const picked = chosen(notes, keys); if (!picked.length) return { notes, keys: new Set(keys) };
  const from = span(picked).from, made = picked.map((n) => ({ ...n, start: snapStep(from + (n.start - from) * factor), length: Math.max(MIN_NOTE, snapStep(n.length * factor)) })).filter((n) => n.start < steps).map((n) => ({ ...n, length: Math.min(n.length, steps - n.start) }));
  const seen = new Set<string>(); return swap(notes, keys, made.filter((n) => { const k = noteKey(n); if (seen.has(k)) return false; seen.add(k); return true; }));
}
/** Make each chosen note last until the next one starts (the last one to the end of the clip), so nothing is left silent between them. */
export function legatoNotes(notes: NoteEv[], keys: ReadonlySet<string>, steps: number): { notes: NoteEv[]; keys: Set<string> } {
  const picked = chosen(notes, keys); if (!picked.length) return { notes, keys: new Set(keys) };
  const starts = [...new Set(picked.map((n) => n.start))].sort((a, b) => a - b);
  return swap(notes, keys, picked.map((n) => ({ ...n, length: (starts[starts.indexOf(n.start) + 1] ?? steps) - n.start })));
}
/**
 * Quantize: pull the chosen notes' starts onto a grid (all of them when none is chosen). `amount` is how far
 * each goes, 100 being all the way. A note pulled onto another of the same key takes its place.
 */
export function quantizeNotes(notes: NoteEv[], keys: ReadonlySet<string>, grid: number, steps: number, amount = 100): { notes: NoteEv[]; keys: Set<string> } {
  const picked = chosen(notes, keys); if (!picked.length || grid <= 0) return { notes, keys: new Set(keys) };
  const a = clamp(amount, 0, 100) / 100, seen = new Set<string>(), made: NoteEv[] = [];
  for (const n of picked) { let to = Math.round(n.start / grid) * grid; if (to > steps - MIN_NOTE) to -= grid; const start = snapStep(n.start + (to - n.start) * a), m = { ...n, start, length: Math.min(n.length, steps - start) }; if (!seen.has(noteKey(m))) { seen.add(noteKey(m)); made.push(m); } }
  return swap(notes, keys, made);
}
/** Set the chance of the chosen notes (100 or more means always). */
export const setChance = (notes: NoteEv[], keys: ReadonlySet<string>, chance: number): NoteEv[] => notes.map((n) => { if (!keys.has(noteKey(n))) return n; const c = clamp(Math.round(chance), 0, 100); if (c >= 100) { if (n.chance === undefined) return n; const { chance: _always, ...rest } = n; return rest; } return n.chance === c ? n : { ...n, chance: c }; });
/** Double a clip: twice as long, with what was in it written again in the new half. Nothing happens if it cannot be that long or there is no room. */
export function doubleClip(s: Song, trackId: string, clipId: string): Song {
  const t = trackOf(s, trackId), c = clipOf(t, clipId); if (!t || !c) return s;
  const bars = c.bars * 2, steps = "hits" in c ? clipSteps(c) : c.bars * STEPS_PER_BAR;
  if (t.kind === "audio" || !okBars(t.kind, bars) || !isFree(s, t, c.start, bars, c.id)) return s;
  const half = c.bars * STEPS_PER_BAR, twice = c.env?.length ? { env: c.env.map((e) => { if (e.loop || !e.points.length) return e; const one = copyPiece(e.points, 0, half)!.points; return { ...e, points: [...one.slice(0, -1), { ...one.at(-1)!, at: half - 0.25 }, ...one.map((p) => ({ ...p, at: p.at + half }))].filter((p, i, all) => i === 0 || p.at > all[i - 1]!.at) }; }) } : {};
  return withClip(withClip(s, trackId, clipId, (x) => ({ ...x, ...twice })), trackId, clipId, (x) => ("hits" in x
    ? { ...x, bars, hits: Object.fromEntries(Object.entries(x.hits).map(([id, row]) => { const one = row.slice(0, steps); while (one.length < steps) one.push(0); return [id, [...one, ...one]]; })) }
    : "notes" in x ? { ...x, bars, notes: [...x.notes, ...x.notes.map((n) => ({ ...n, start: n.start + steps }))] } : x));
}
/** Scatter loudness: each chosen note (every note when none is chosen) is played up to `amount` harder or softer, as the dice fall. */
export function randomVelocity(notes: NoteEv[], keys: ReadonlySet<string>, amount: number, dice: () => number = Math.random): { notes: NoteEv[]; keys: Set<string> } {
  const a = clamp(Math.round(amount), 0, 126), all = !keys.size;
  return { notes: notes.map((n) => { if (!all && !keys.has(noteKey(n))) return n; const v = clamp(Math.round(n.velocity + (dice() * 2 - 1) * a), 1, 127); return v === n.velocity ? n : { ...n, velocity: v }; }), keys: new Set(keys) };
}
/** The bar of the first marker after a place in the song (`dir` 1) or of the last one before it (`dir` -1); nothing when there is none that way. */
export function markerFrom(s: Song, bar: number, dir: 1 | -1): number | undefined {
  const bars = (s.markers ?? []).map((m) => m.bar);
  return dir > 0 ? bars.find((b) => b > bar + 1e-9) : bars.filter((b) => b < bar - 1e-9).at(-1);
}
/** Name the bar a marker sits on, rename it, or (with an empty name) take it away. */
export function setMarker(s: Song, bar: number, name: string): Song {
  const rest = (s.markers ?? []).filter((m) => m.bar !== bar), n = name.trim().slice(0, 20);
  if (bar < 0 || bar >= s.bars) return s;
  const markers = (n ? [...rest, { bar, name: n }] : rest).sort((a, b) => a.bar - b.bar);
  if (!markers.length) { const { markers: _none, ...without } = s; return without; }
  return { ...s, markers };
}
/** Whether a note belongs to a key: `root` is 0 for C up to 11 for B, `steps` the scale's semitones above it. */
export const inKey = (note: number, root: number, steps: readonly number[]) => steps.includes((((note - root) % 12) + 12) % 12);
/**
 * Slice a sound file onto a new drum track: one pad for each equal slice, and a one-bar clip that plays the
 * slices in order, so the loop sounds as it did and can then be rearranged. Nothing when there is no room for a track.
 */
export function sliceToTrack(s: Song, sample: string, name: string, n: number): { song: Song; track: string; clip: string } | undefined {
  if (s.tracks.length >= MAX_TRACKS || !(SLICE_COUNTS as readonly number[]).includes(n)) return undefined;
  const id = freeId(s.tracks.map((t) => t.id), "t"), pads = slicePads(sample, name, n), steps = STEPS_PER_BAR;
  const hits: Record<string, Hit[]> = Object.fromEntries(pads.map((p, i) => [p.id, Array.from({ length: steps }, (_, k) => (k === Math.round((i * steps) / n) ? 2 : 0) as Hit)]));
  const t: DrumTrack = { id, kind: "drums", name: name.slice(0, 24) || "Slices", level: 80, pan: 0, mute: false, solo: false, auto: [], devices: [], pads, clips: [{ id: "c1", start: 0, bars: 1, hits }] };
  return { song: { ...s, tracks: [...s.tracks, t] }, track: id, clip: "c1" };
}
/** Make a synth track's instrument a sampler (or, with nothing, the synth again). */
export const setSampler = (s: Song, trackId: string, sampler: SamplerSet | undefined): Song => ({ ...s, tracks: s.tracks.map((t) => { if (t.id !== trackId || t.kind !== "synth") return t; if (sampler) return { ...t, sampler }; const { sampler: _gone, ...rest } = t; return rest; }) });
/** Put a new chain of note effects on a synth track. */
export const setNoteFx = (s: Song, trackId: string, noteFx: Device[]): Song => ({ ...s, tracks: s.tracks.map((t) => (t.id === trackId && t.kind === "synth" ? { ...t, noteFx } : t)) });
/** An audio clip where the tempo moves. One that is warped keeps to the beat by changing its speed at every sixteenth; one that is not plays at its own speed. */
function movedAudio(a: AudioClip, track: string, at: number, step: number, until: number, clock: Clock): SongEvent[] {
  const begins = a.start * STEPS_PER_BAR, ends = begins + a.bars * STEPS_PER_BAR, speed = Math.pow(2, a.tune / 12), perStep = a.beats && a.seconds > 0 ? (a.seconds / (a.beats * 4)) * speed : 0, gone = clock.dur(Math.min(begins, step), step);
  const offset = a.offset + (perStep ? Math.max(0, step - begins) * perStep : gone * speed);
  const rates: [number, number][] = []; let whole = 0, left = a.seconds - offset, seconds = 0;
  for (let k = step; k < ends && left > 1e-9; k++) { const d = clock.dur(k, Math.min(ends, k + 1)), rate = perStep ? perStep / clock.dur(k, k + 1) : speed, here = Math.min(d, left / rate); if (!rates.length || rates.at(-1)![1] !== rate) rates.push([whole, rate]); whole += here; left -= here * rate; if (k < until) seconds = whole; }
  return seconds > 0.005 ? [{ track, at, step, kind: "audio", sample: a.sample, offset, seconds, rate: rates[0]![1], ...(rates.length > 1 ? { rates: rates.filter(([x]) => x < seconds) } : {}), gain: Math.pow(10, a.gain / 20), ...(a.reverse ? { reverse: true } : {}), ...(a.fadeIn || a.fadeOut ? { fade: fadeLine(a.fadeIn ?? 0, a.fadeOut ?? 0, gone, gone + whole, seconds) } : {}) }] : [];
}
export function songEvents(s: Song, from: number, until: number, loop?: { start: number; bars: number }, /** the dice for notes that have a chance */ rand: () => number = Math.random, /** true when step `from` is where playing begins: an audio clip already under way there is joined part-way through */ enter = false, /** when each step is played, when the caller has it already */ clock: Clock = clockOf(s, loop)): SongEvent[] {
  const first = (loop?.start ?? 0) * STEPS_PER_BAR, span = Math.max(1, (loop?.bars ?? s.bars)) * STEPS_PER_BAR, on = audibleOf(s.tracks), out: SongEvent[] = [];
  for (let n = from; n < until; n++) {
    const step = first + (((n % span) + span) % span), bar = step / STEPS_PER_BAR, at = clock.at(n, s.swing), one = clock.len(n);
    s.tracks.forEach((t, i) => {
      if (!on[i] || t.level <= 0) return;
      const c = clipAt(t, bar);
      if (!c || c.off) return;
      const local = step - c.start * STEPS_PER_BAR;
      if (t.kind === "audio") {
        // a sound file starts with its clip; a clip already under way where playing begins (or where a loop comes round) is joined there
        const a = c as AudioClip, begins = Math.abs(local) < 1e-6 || (local > 0 && local < 1 && step === Math.ceil(c.start * STEPS_PER_BAR - 1e-9));
        if (!begins && !((enter && n === from) || step === first)) return;
        if (clock.moving) { out.push(...movedAudio(a, t.id, at, step, first + span, clock)); return; }
        const rate = audioRate(a, s.bpm), into = Math.max(0, local) * stepSeconds(s.bpm), offset = a.offset + into * rate;
        const last = Math.min((c.start + c.bars) * STEPS_PER_BAR, first + span), seconds = Math.min((last - step) * stepSeconds(s.bpm), (a.seconds - offset) / rate);
        const gone = Math.max(0, local) * stepSeconds(s.bpm), left = Math.min(((c.start + c.bars) * STEPS_PER_BAR - step) * stepSeconds(s.bpm), (a.seconds - offset) / rate);
        if (seconds > 0.005) out.push({ track: t.id, at, step, kind: "audio", sample: a.sample, offset, seconds, rate, gain: Math.pow(10, a.gain / 20), ...(a.reverse ? { reverse: true } : {}), ...(a.fadeIn || a.fadeOut ? { fade: fadeLine(a.fadeIn ?? 0, a.fadeOut ?? 0, gone, gone + left, seconds) } : {}) });
        return;
      }
      if (t.kind === "drums") {
        const sounding = audibleOf(t.pads);
        const g = gridOf(c);
        if (g === STEPS_PER_BAR) t.pads.forEach((pad, j) => { const hit = (c as DrumClip).hits[pad.id]?.[local] ?? 0; if (hit && sounding[j] && pad.level > 0) out.push({ track: t.id, at, step, kind: "hit", pad, strength: STRENGTH[hit] * (pad.level / 100) }); });
        else {
          // a clip in threes: its cells do not sit on the sixteenths, so each is played at its own place inside this step (swing, which is a matter of sixteenths, is left out)
          const per = STEPS_PER_BAR / g, k0 = Math.ceil(local / per - 1e-9), base = clock.time(n);
          for (let k = k0; k * per < local + 1 - 1e-9; k++) t.pads.forEach((pad, j) => { const hit = (c as DrumClip).hits[pad.id]?.[k] ?? 0; if (hit && sounding[j] && pad.level > 0) out.push({ track: t.id, at: base + (k * per - local) * one, step, kind: "hit", pad, strength: STRENGTH[hit] * (pad.level / 100) }); });
        }
      } else {
        // a note that starts part-way through a step (an arpeggiator's triplet, say) is played that much later
        for (const note of playedNotes(t, c as SynthClip)) if (Math.floor(note.start + 1e-9) === local && (note.chance === undefined || rand() * 100 < note.chance)) out.push({ track: t.id, at: at + (note.start - local) * one, step, kind: "note", note: note.note, seconds: Math.max(0.03, (clock.moving ? clock.dur(step + note.start - local, step + note.start - local + Math.min(note.length, c.bars * STEPS_PER_BAR - note.start)) : Math.min(note.length, c.bars * STEPS_PER_BAR - note.start) * one) - 0.01), velocity: note.velocity });
      }
    });
  }
  return out;
}
/** Whether anything is written in the song apart from some clips of one track (the ones about to be replaced). */
export const hasOtherMusic = (s: Song, trackId: string, clipIds: readonly string[]): boolean => s.tracks.some((t) => t.clips.some((c) => !(t.id === trackId && clipIds.includes(c.id)) && ("hits" in c ? Object.values(c.hits).some((row) => row.some(Boolean)) : "notes" in c ? c.notes.length > 0 : true)));
/** Every sound-file id the song's pads use. */
export const samplesUsed = (s: Song): string[] => [...new Set(s.tracks.flatMap((t) => (t.kind === "drums" ? t.pads.map((p) => p.sample).filter((x): x is string => !!x) : t.kind === "audio" ? t.clips.map((c) => c.sample) : t.sampler ? [t.sampler.sample] : [])))];
/** Change the ids of sound files on every pad (a sound's id became one made from its bytes). */
export const renameSamples = (s: Song, ids: Record<string, string>): Song => (samplesUsed(s).some((id) => ids[id]) ? { ...s, tracks: s.tracks.map((t) => (t.kind === "drums" ? { ...t, pads: t.pads.map((p) => (p.sample && ids[p.sample] ? { ...p, sample: ids[p.sample]! } : p)) } : t.kind === "audio" ? { ...t, clips: t.clips.map((c) => (ids[c.sample] ? { ...c, sample: ids[c.sample]! } : c)) } : t.sampler && ids[t.sampler.sample] ? { ...t, sampler: { ...t.sampler, sample: ids[t.sampler.sample]! } } : t)) } : s);
/** Take a sound off every pad of every track. */
export const dropSongSample = (s: Song, id: string): Song => ({ ...s, tracks: s.tracks.map((t) => (t.kind === "drums" ? { ...t, pads: t.pads.map((p) => { if (p.sample !== id) return p; const { sample: _old, ...rest } = p; return rest; }) } : t.kind === "audio" ? { ...t, clips: t.clips.filter((c) => c.sample !== id) } : t)) });

/** A song read back from storage, made safe. */
/** The clip and track colours (Live p. 156), as a small fixed set that reads on the dark Studio. */
export const COLORS = ["#e0533d", "#ee8a35", "#e6c33f", "#9bc84a", "#3fae6a", "#36b3a8", "#3c9ad6", "#5d6fd8", "#8f62d4", "#c85bb5", "#d9718f", "#8d8d8d"];
const okColor = (c: unknown): c is number => Number.isInteger(c) && (c as number) >= 0 && (c as number) < COLORS.length;
function tidyLook(c: { name?: unknown; color?: unknown }): { name?: string; color?: number } {
  const name = typeof c.name === "string" ? c.name.trim().slice(0, 32) : "";
  return { ...(name ? { name } : {}), ...(okColor(c.color) ? { color: c.color } : {}) };
}
/** Name or colour the given clips of one track. An empty name takes the name away; color undefined leaves it. */
export function setClipLook(s: Song, trackId: string, clipIds: string[], look: { name?: string; color?: number | null }): Song {
  return { ...s, tracks: s.tracks.map((t) => t.id !== trackId ? t : { ...t, clips: (t.clips as Clip[]).map((c) => {
    if (!clipIds.includes(c.id)) return c;
    const next = { ...c } as Clip;
    if (look.name !== undefined) { const n = look.name.trim().slice(0, 32); if (n) next.name = n; else delete next.name; }
    if (look.color === null) delete next.color; else if (okColor(look.color)) next.color = look.color;
    return next;
  }) } as Track) };
}

const withMods = (g: unknown): { mods?: Mod[] } => { const mods = tidyMods((g as { mods?: unknown }).mods); return mods.length ? { mods } : {}; };
export function tidySong(raw: unknown): Song | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<Song>;
  // a length that is not one the Studio offers becomes the next one up (it used to become 8 bars whatever was asked, which dropped every clip after bar 8)
  const asked = Number(r.bars), bars = (SONG_BARS as readonly number[]).includes(asked) ? asked : Number.isFinite(asked) && asked > 0 ? (SONG_BARS.find((b) => b >= asked) ?? SONG_BARS.at(-1)!) : 8;
  const song: Song = { name: typeof r.name === "string" ? r.name.slice(0, 40) : "Song", bpm: clamp(Math.round(Number(r.bpm) || 120), BPM_MIN, BPM_MAX), swing: clamp(Math.round(Number(r.swing) || 0), 0, SWING_MAX), bars, tracks: [], returns: [], volume: r.volume === undefined ? MASTER_START : clamp(Math.round(Number(r.volume) || 0), 0, 100) };
  for (const g of Array.isArray(r.returns) ? r.returns : []) {
    if (!g || typeof g !== "object" || !(RETURN_IDS as readonly string[]).includes(g.id) || song.returns.some((x) => x.id === g.id)) continue;
    song.returns.push({ id: g.id, name: typeof g.name === "string" ? g.name.slice(0, 24) : "Return", level: clamp(Number(g.level ?? 80) || 0, 0, 100), pan: clamp(Math.round(Number(g.pan) || 0), -100, 100), mute: g.mute === true, ...((g as { solo?: unknown }).solo === true ? { solo: true } : {}), devices: tidyDevices(g.devices), ...(tidyAuto((g as { auto?: unknown }).auto, bars * STEPS_PER_BAR).length ? { auto: tidyAuto((g as { auto?: unknown }).auto, bars * STEPS_PER_BAR) } : {}), ...withMods(g) });
  }
  song.returns.sort((a, b) => a.id.localeCompare(b.id));
  const mfx = tidyDevices((r as { masterFx?: unknown }).masterFx); if (mfx.length) song.masterFx = mfx;
  const ma = tidyAuto((r as { masterAuto?: unknown }).masterAuto, bars * STEPS_PER_BAR); if (ma.length) song.masterAuto = ma;
  const mm = tidyMods((r as { masterMods?: unknown }).masterMods); if (mm.length) song.masterMods = mm;
  if ((r as { lockAuto?: unknown }).lockAuto === true) song.lockAuto = true;
  const marks = (r as { markers?: unknown }).markers; if (Array.isArray(marks)) { const out: { bar: number; name: string }[] = []; for (const m of marks) if (m && Number.isInteger(m.bar) && m.bar >= 0 && m.bar < bars && typeof m.name === "string" && m.name.trim() && !out.some((x) => x.bar === m.bar)) out.push({ bar: m.bar, name: m.name.trim().slice(0, 20) }); if (out.length) song.markers = out.sort((a, b) => a.bar - b.bar); }
  const sc = (r as { scale?: { root?: unknown; name?: unknown } }).scale; if (sc && typeof sc.name === "string" && Number.isInteger(sc.root) && (sc.root as number) >= 0 && (sc.root as number) < 12) song.scale = { root: sc.root as number, name: sc.name.slice(0, 30) };
  const tidySends = (raw: unknown) => { const out: Record<string, number> = {}; if (raw && typeof raw === "object") for (const x of song.returns) { const v = Number((raw as Record<string, unknown>)[x.id]); if (Number.isFinite(v) && v > 0) out[x.id] = clamp(Math.round(v), 0, 100); } return out; };
  for (const g of Array.isArray(r.tracks) ? r.tracks.slice(0, MAX_TRACKS) : []) {
    if (!g || typeof g !== "object" || (g.kind !== "drums" && g.kind !== "synth" && (g as { kind?: unknown }).kind !== "audio")) continue;
    const id = typeof g.id === "string" && /^[\w-]{1,24}$/.test(g.id) && !song.tracks.some((t) => t.id === g.id) ? g.id : freeId(song.tracks.map((t) => t.id), "t");
    const base = { id, name: typeof g.name === "string" ? g.name.slice(0, 24) : "Track", level: clamp(Number(g.level ?? 80) || 0, 0, 100), pan: clamp(Math.round(Number((g as { pan?: unknown }).pan) || 0), -100, 100), mute: g.mute === true, solo: g.solo === true, devices: tidyDevices(g.devices), ...(okColor((g as { color?: unknown }).color) ? { color: (g as { color: number }).color } : {}), auto: tidyAuto((g as { auto?: unknown }).auto, bars * STEPS_PER_BAR), ...(Object.keys(tidySends((g as { sends?: unknown }).sends)).length ? { sends: tidySends((g as { sends?: unknown }).sends) } : {}), ...withMods(g) };
    const t: Track = (g as { kind?: unknown }).kind === "audio" ? { ...base, kind: "audio", clips: [] } : g.kind === "drums" ? { ...base, kind: "drums", pads: tidyPads(g.pads).length ? tidyPads(g.pads) : defaultPads(), clips: [] } : { ...base, kind: "synth", noteFx: tidyDevices((g as { noteFx?: unknown }).noteFx, "note"), patch: { ...clean((g as SynthTrack).patch), bpm: song.bpm }, clips: [], ...(tidySampler((g as { sampler?: unknown }).sampler) ? { sampler: tidySampler((g as { sampler?: unknown }).sampler)! } : {}) };
    for (const c of Array.isArray(g.clips) ? g.clips : []) {
      if (!c || typeof c !== "object") continue;
      const cb = okBars(t.kind, Number(c.bars)) ? Number(c.bars) : 1, start = snapBar(Number(c.start));
      if (!Number.isFinite(start) || !isFree(song, t, start, cb)) continue;
      const cid = typeof c.id === "string" && /^[\w-]{1,24}$/.test(c.id) && !t.clips.some((x) => x.id === c.id) ? c.id : freeId(t.clips.map((x) => x.id), "c"), steps = cb * STEPS_PER_BAR;
      const off = { ...(c.off === true ? { off: true } : {}), ...tidyLook(c), ...withEnv(tidyEnvs((c as { env?: unknown }).env, steps)) };
      const cg = (c as DrumClip).grid === 12 || (c as DrumClip).grid === 24 ? (c as DrumClip).grid! : undefined;
      if (t.kind === "audio") { const a = c as unknown as AudioClip; if (typeof a.sample === "string" && /^[\w-]{1,64}$/.test(a.sample) && Number(a.seconds) > 0) t.clips.push(tidyAudioClip({ id: cid, start, bars: cb, ...off, sample: a.sample, label: a.label, seconds: a.seconds, offset: a.offset, gain: a.gain, tune: a.tune, beats: a.beats, reverse: a.reverse, fadeIn: a.fadeIn, fadeOut: a.fadeOut } as AudioClip)); }
      else if (t.kind === "drums") { const hits = (c as DrumClip).hits; t.clips.push({ id: cid, start, bars: cb, ...off, ...(cg ? { grid: cg } : {}), hits: Object.fromEntries(t.pads.map((p) => [p.id, tidySteps(hits && typeof hits === "object" ? hits[p.id] : undefined, cg ? Math.round(cb * cg) : steps)])) }); }
      else { const notes = (c as SynthClip).notes; t.clips.push({ id: cid, start, bars: cb, ...off, notes: (Array.isArray(notes) ? notes : []).filter((n) => n && [n.note, n.start, n.length].every(Number.isFinite) && n.start >= 0 && n.start < steps).slice(0, 512).map((n) => tidyNote({ ...n, velocity: Number(n.velocity) || 100 }, steps)) }); }
    }
    song.tracks.push(t);
  }
  return song.tracks.length ? song : undefined;
}

// ---- moving, copying, splitting and joining clips, as a DAW's arrangement does ----
/** A clip's contents fitted to another track: drum rows go to the pads in the same places; notes go as they are. */
function fitted(c: Clip, from: Track, to: Track): Clip | undefined {
  if (clipKind(c) !== to.kind || !okBars(to.kind, c.bars)) return undefined;
  if (!("hits" in c) || from.id === to.id || from.kind !== "drums" || to.kind !== "drums") return c;
  const steps = c.bars * STEPS_PER_BAR;
  return { ...c, hits: Object.fromEntries(to.pads.map((p, i) => [p.id, (c.hits[from.pads[i]?.id ?? ""] ?? Array.from({ length: steps }, () => 0 as Hit)).slice()])) };
}
/**
 * Put a clip at a bar of the same track or another track of the same kind: moved, or copied when `copy` is set.
 * Nothing happens (undefined) when the place is taken, off the end of the song, or the track is the wrong kind.
 */
export function placeClip(s: Song, fromTrack: string, clipId: string, toTrack: string, bar: number, copy = false): { song: Song; track: string; clip: string } | undefined {
  const from = trackOf(s, fromTrack), to = trackOf(s, toTrack), c = clipOf(from, clipId);
  if (!from || !to || !c || bar < 0 || bar + c.bars > s.bars) return undefined;
  const same = from.id === to.id, fits = fitted(c, from, to), body = fits && !same && fits.env ? { ...fits, env: envsFor(fits.env, to) } : fits;
  if (!body || (same && !copy && bar === c.start) || !isFree(s, to, bar, c.bars, same && !copy ? c.id : undefined)) return undefined;
  const id = same && !copy ? c.id : freeId(to.clips.map((x) => x.id), "c"), placed = JSON.parse(JSON.stringify({ ...body, id, start: bar })) as Clip;
  let song = copy ? s : withTrack(s, from.id, (t) => ({ ...t, clips: t.clips.filter((x) => x.id !== c.id) } as Track));
  song = withTrack(song, to.id, (t) => ({ ...t, clips: [...t.clips, placed] } as Track));
  if (same) song = carried(song, to.id, c.start, bar, c.bars, copy);          // on another track the settings are different ones, so the lines stay
  return { song, track: to.id, clip: id };
}
/**
 * Cut a clip. With `at` (a place in the song, in bars, on a beat inside the clip) it is cut in two there;
 * without it, a clip of several bars is cut at every bar line. A note that crosses a cut is cut off at it.
 */
export function splitClip(s: Song, trackId: string, clipId: string, at?: number): { song: Song; clips: string[] } | undefined {
  const t = trackOf(s, trackId), c = clipOf(t, clipId);
  if (!t || !c) return undefined;
  const end = c.start + c.bars, cuts: number[] = [c.start];
  if (at !== undefined) { const a = snapBar(at); if (a <= c.start || a >= end) return undefined; cuts.push(a); }
  else for (let b = Math.floor(c.start) + 1; b < end; b++) cuts.push(b);
  if (cuts.length < 2) return undefined;
  const taken = t.clips.map((x) => x.id), ids: string[] = [], parts: Clip[] = [];
  for (let b = 0; b < cuts.length; b++) {
    const id = b === 0 ? c.id : freeId([...taken, ...ids], "c"), lo = Math.round((cuts[b]! - c.start) * STEPS_PER_BAR), hi = Math.round(((cuts[b + 1] ?? end) - c.start) * STEPS_PER_BAR); ids.push(id);
    const base = { id, start: cuts[b]!, bars: (hi - lo) / STEPS_PER_BAR, ...(c.off ? { off: true } : {}), ...tidyLook(c), ...withEnv(cutEnvs(c.env, lo, hi)) };
    parts.push("hits" in c ? { ...base, ...(c.grid ? { grid: c.grid } : {}), hits: Object.fromEntries(Object.entries(c.hits).map(([k, row]) => [k, row.slice(Math.round((lo * gridOf(c)) / STEPS_PER_BAR), Math.round((hi * gridOf(c)) / STEPS_PER_BAR))])) }
      // the later part of a sound file starts further into the file
      : !("notes" in c) ? tidyAudioClip({ ...c, ...base, offset: c.offset + (c.beats ? lo * stepSeconds(s.bpm) : clockOf(s).dur(c.start * STEPS_PER_BAR, c.start * STEPS_PER_BAR + lo)) * audioRate(c, s.bpm), fadeIn: b === 0 ? c.fadeIn : 0, fadeOut: b === cuts.length - 1 ? c.fadeOut : 0 })
      : { ...base, notes: c.notes.filter((n) => n.start >= lo && n.start < hi).map((n) => ({ ...n, start: n.start - lo, length: Math.min(n.length, hi - n.start) })) });
  }
  return { song: withTrack(s, trackId, (x) => ({ ...x, clips: [...x.clips.filter((y) => y.id !== c.id), ...parts] } as Track)), clips: ids };
}
/** Join clips that sit next to each other on one track into a single clip, if a clip may be that long. */
export function joinClips(s: Song, trackId: string, clipIds: readonly string[]): { song: Song; clip: string } | undefined {
  const t = trackOf(s, trackId), cs = (t?.clips ?? []).filter((c) => clipIds.includes(c.id)).sort((a, b) => a.start - b.start);
  if (!t || cs.length < 2 || t.kind === "audio" || cs.some((c) => gridOf(c) !== gridOf(cs[0]!))) return undefined;
  const bars = cs.reduce((n, c) => n + c.bars, 0), first = cs[0]!;
  if (!okBars(t.kind, bars) || cs.some((c, i) => i > 0 && c.start !== cs[i - 1]!.start + cs[i - 1]!.bars)) return undefined;
  let at = 0; const steps = bars * STEPS_PER_BAR;
  // each setting that any of them moves gets one line, the clips' own lines written out one after another
  const env = [...new Set(cs.flatMap((c) => (c.env ?? []).map((e) => e.target)))].slice(0, MAX_ENVS).map((target): ClipEnv => { let from = 0; return { target, points: cs.flatMap((c, i) => { const e = c.off ? undefined : c.env?.find((x) => x.target === target), by = from, end = c.bars * STEPS_PER_BAR; from += end; return e?.points.length ? (copyPiece(wholeEnv(c, e), 0, i < cs.length - 1 ? end - 0.25 : end)?.points ?? []).map((p) => ({ ...p, at: p.at + by })) : []; }) }; });
  const joined: Clip = "hits" in first
    ? { id: first.id, start: first.start, bars, ...tidyLook(first), ...withEnv(env), ...(first.grid ? { grid: first.grid } : {}), hits: Object.fromEntries((t as DrumTrack).pads.map((p) => [p.id, cs.flatMap((c) => { const row = (c as DrumClip).hits[p.id] ?? []; return Array.from({ length: clipSteps(c) }, (_, i) => (c.off ? 0 : row[i] ?? 0) as Hit); })])) }
    : { id: first.id, start: first.start, bars, ...tidyLook(first), ...withEnv(env), notes: cs.flatMap((c) => { const off = at; at += c.bars * STEPS_PER_BAR; return c.off ? [] : (c as SynthClip).notes.map((n) => ({ ...n, start: n.start + off })); }).filter((n) => n.start < steps) };
  const gone = new Set(cs.map((c) => c.id));
  return { song: withTrack(s, trackId, (x) => ({ ...x, clips: [...x.clips.filter((y) => !gone.has(y.id)), joined] } as Track)), clip: first.id };
}
/** A straight line of velocities between two places in the clip (Live p. 204): every note that starts between them, or only the chosen ones when some are chosen. */
export function lineVelocity(notes: NoteEv[], keys: ReadonlySet<string>, a: { at: number; v: number }, b: { at: number; v: number }): NoteEv[] {
  const [p, q] = a.at <= b.at ? [a, b] : [b, a], some = notes.some((n) => keys.has(noteKey(n)));
  return notes.map((n) => {
    if (n.start < p.at - 0.15 || n.start > q.at + 1e-9 || (some && !keys.has(noteKey(n)))) return n;
    const part = q.at - p.at > 1e-9 ? clamp((n.start - p.at) / (q.at - p.at), 0, 1) : 1, velocity = clamp(Math.round(p.v + (q.v - p.v) * part), 1, 127);
    return velocity === n.velocity ? n : { ...n, velocity };
  });
}
/** Set how hard the chosen notes are played (1 to 127). */
export const setVelocity = (notes: NoteEv[], keys: ReadonlySet<string>, velocity: number): NoteEv[] => { const v = clamp(Math.round(velocity), 1, 127); return notes.map((n) => (keys.has(noteKey(n)) && n.velocity !== v ? { ...n, velocity: v } : n)); };

/** Put new automation lanes on a track. */
export const setAuto = (s: Song, trackId: string, auto: AutoLane[]): Song => withTrack(s, trackId, (t) => ({ ...t, auto } as Track));
/** The modulators of a track, a return or the master ("master"). */
export const setMods = (s: Song, id: string, mods: Mod[]): Song => (id === "master" ? { ...s, masterMods: mods } : s.returns.some((r) => r.id === id) ? setReturn(s, id, { mods }) : withTrack(s, id, (t) => ({ ...t, mods } as Track)));
