// Patterns kept in this browser: the one being worked on, and the ones saved under a name.
import { tidyPattern, type Pattern } from "./drums";

const WORK = "patchwalk.pattern.v1", SAVED = "patchwalk.patterns.v1", MOST = 40;
const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; } };
const write = (key: string, value: unknown): void => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is full or switched off: the pattern still plays */ } };

export const loadWork = (): Pattern | undefined => tidyPattern(read(WORK));
export const saveWork = (p: Pattern): void => write(WORK, p);
export function loadSaved(): Pattern[] {
  const raw = read(SAVED);
  return Array.isArray(raw) ? raw.map(tidyPattern).filter((p): p is Pattern => !!p) : [];
}
/** Add a pattern to a list of saved ones: the same name replaces the old one, newest first. */
export function withSaved(list: Pattern[], p: Pattern): Pattern[] {
  const name = p.name.trim() || "Pattern";
  return [{ ...p, name }, ...list.filter((x) => x.name !== name)].slice(0, MOST);
}
export const withoutSaved = (list: Pattern[], name: string): Pattern[] => list.filter((x) => x.name !== name);
export const storeSaved = (list: Pattern[]): void => write(SAVED, list);

// Songs: the one being worked on, and the ones saved under a name.
import { tidyPart, tidySong, type PartClip, type Song } from "./song";
import { tidyDevices, type Device } from "./devices";
const SONG = "patchwalk.song.v1", SONGS = "patchwalk.songs.v1", MOST_SONGS = 20;
export const loadSong = (): Song | undefined => tidySong(read(SONG));
export const saveSong = (s: Song): void => write(SONG, s);
export function loadSongs(): Song[] {
  const raw = read(SONGS);
  return Array.isArray(raw) ? raw.map(tidySong).filter((s): s is Song => !!s) : [];
}
export function withSavedSong(list: Song[], s: Song): Song[] {
  const name = s.name.trim() || "Song";
  return [{ ...s, name }, ...list.filter((x) => x.name !== name)].slice(0, MOST_SONGS);
}
export const withoutSavedSong = (list: Song[], name: string): Song[] => list.filter((x) => x.name !== name);
export const storeSongs = (list: Song[]): void => write(SONGS, list);

// Saved breaks (a drum clip's rows, with the pad names they were written for) and saved racks (the pads).
import { tidyPads, tidySteps, type Hit, type Pad } from "./drums";
export interface Break { name: string; /** 1 to 4 */ bars: number; bpm: number; swing: number; /** one row per pad, in pad order */ rows: Hit[][]; /** the pads' names when it was saved */ pads: string[]; /** steps in a bar when it is not 16 (a break written in threes) */ grid?: 12 | 24; /** the rack it was saved with: loading the clip brings its sounds, as a Live Clip brings its devices */ rack?: Pad[] }
export interface Rack { name: string; pads: Pad[] }
const BREAKS = "patchwalk.breaks.v1", RACKS = "patchwalk.racks.v1", MOST_KEPT = 60;
export function tidyBreak(raw: unknown): Break | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<Break>, bars = Math.min(4, Math.max(0.25, Math.round((Number(r.bars) || 1) * 4) / 4));
  if (!Array.isArray(r.rows) || !r.rows.length) return undefined;
  return { name: typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 40) : "Break", bars, bpm: Math.min(200, Math.max(60, Math.round(Number(r.bpm) || 120))), swing: Math.min(75, Math.max(0, Math.round(Number(r.swing) || 0))),
    rows: r.rows.slice(0, 16).map((row) => tidySteps(row, Math.round(bars * (r.grid === 12 || r.grid === 24 ? r.grid : 16)))), pads: (Array.isArray(r.pads) ? r.pads : []).slice(0, 16).map((p) => String(p).slice(0, 24)), ...(r.grid === 12 || r.grid === 24 ? { grid: r.grid } : {}), ...(tidyPads(r.rack).length ? { rack: tidyPads(r.rack) } : {}) };
}
export function tidyRack(raw: unknown): Rack | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<Rack>, pads = tidyPads(r.pads);
  return pads.length ? { name: typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 40) : "Rack", pads } : undefined;
}
const list = <T>(key: string, tidy: (raw: unknown) => T | undefined): T[] => { const raw = read(key); return Array.isArray(raw) ? raw.map(tidy).filter((x): x is T => !!x) : []; };
/** Add to a list of named things: the same name replaces the old one, newest first. */
export const withNamed = <T extends { name: string }>(all: T[], item: T): T[] => [item, ...all.filter((x) => x.name !== item.name)].slice(0, MOST_KEPT);
/**
 * A part: one clip or several kept together, as written (a sixteen-bar drum part is four clips). Drum parts
 * may carry the rack they were written on, as a Live Clip carries its track's devices.
 */
export interface Part { name: string; kind: "drums" | "synth"; bpm: number; swing: number; clips: PartClip[]; /** the pads' names when it was saved */ pads?: string[]; rack?: Pad[] }
const PARTS = "patchwalk.parts.v1";
export function tidySavedPart(raw: unknown): Part | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<Part>, kind = r.kind === "synth" ? "synth" : "drums", clips = tidyPart(kind, r.clips);
  if (!clips.length) return undefined;
  return { name: typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 40) : "Clip", kind, bpm: Math.min(200, Math.max(60, Math.round(Number(r.bpm) || 120))), swing: Math.min(75, Math.max(0, Math.round(Number(r.swing) || 0))), clips,
    ...(kind === "drums" && Array.isArray(r.pads) ? { pads: r.pads.slice(0, 16).map((x) => String(x).slice(0, 24)) } : {}), ...(kind === "drums" && tidyPads(r.rack).length ? { rack: tidyPads(r.rack) } : {}) };
}
/** A saved break as a part of one clip, so it can be dropped on a lane like any other. */
export const breakAsPart = (b: Break): Part => ({ name: b.name, kind: "drums", bpm: b.bpm, swing: b.swing, clips: [{ at: 0, bars: b.bars, ...(b.grid ? { grid: b.grid } : {}), rows: b.rows }], pads: b.pads, ...(b.rack ? { rack: b.rack } : {}) });
export const loadParts = (): Part[] => list(PARTS, tidySavedPart);
export const storeParts = (all: Part[]): void => write(PARTS, all);
export const loadBreaks = (): Break[] => list(BREAKS, tidyBreak);
export const storeBreaks = (all: Break[]): void => write(BREAKS, all);
export const loadRacks = (): Rack[] => list(RACKS, tidyRack);
export const storeRacks = (all: Rack[]): void => write(RACKS, all);
/** A saved rack put onto a track: its pads take the ids of the pads they replace, in order, so the track's clips keep their rows. */
export function rackOnto(now: Pad[], rack: Rack): Pad[] {
  const taken = now.map((p) => p.id);
  return rack.pads.map((p, i) => { const id = now[i]?.id ?? (() => { let n = 1; while (taken.includes(`pad${n}`)) n++; taken.push(`pad${n}`); return `pad${n}`; })(); return { ...p, id }; });
}

// Saved effect chains: a row of effects with their settings, to drop on any track.
export interface Chain { name: string; devices: Device[] }
const CHAINS = "patchwalk.chains.v1";
export function tidyChain(raw: unknown): Chain | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<Chain>, devices = tidyDevices(r.devices);
  return devices.length ? { name: typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 40) : "Chain", devices } : undefined;
}
export const loadChains = (): Chain[] => list(CHAINS, tidyChain);
export const storeChains = (all: Chain[]): void => write(CHAINS, all);

// Template songs (a song to start new ones from) and the default song (what "new song" opens).
const TEMPLATES = "patchwalk.templates.v1", DEFAULT_SONG = "patchwalk.defaultsong.v1";
export const loadTemplates = (): Song[] => list(TEMPLATES, tidySong).slice(0, MOST_SONGS);
export const storeTemplates = (all: Song[]): void => write(TEMPLATES, all.slice(0, MOST_SONGS));
export const loadDefaultSong = (): Song | undefined => tidySong(read(DEFAULT_SONG));
export const saveDefaultSong = (s: Song | undefined): void => { if (s) write(DEFAULT_SONG, s); else { try { localStorage.removeItem(DEFAULT_SONG); } catch { /* nothing kept */ } } };

// Favorites: rows of the browser the learner has starred, as "<category>:<name>".
const FAVS = "patchwalk.favs.v1";
export const loadFavs = (): string[] => { const raw = read(FAVS); return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 500) : []; };
export const storeFavs = (all: string[]): void => write(FAVS, all.slice(0, 500));
