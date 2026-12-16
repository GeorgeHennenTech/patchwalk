// The Studio tab: a small DAW, organised the way Ableton Live's Arrangement View is. A control bar across the
// top, a browser down the left, the arrangement in the middle with each track's mixer controls at its right
// end, and a detail view along the bottom that shows either the clip (notes or drum steps) or the device (the
// synth or the drum rack). The keyboard shortcuts are Live's wherever this Studio has the thing they act on.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DrumGrid } from "./DrumGrid";
import { Arrangement, DRAG_PART } from "./studio/Arrangement";
import { AudioClipPanel } from "./studio/AudioClipPanel";
import { KITS, kitFile, kitFor, kitSlots, type DrumKit } from "../daw/kits";
import { DrumRack } from "./studio/DrumRack";
import { automate, handChange, masterStrip, movedLanes, overKey, recordMoves, finishTake, followTake, newTake, MAX_LANES, MAX_POINTS, type ClipEnv } from "../daw/automation";
import { ModRack } from "./studio/ModRack";
import { ClipLines } from "./studio/ClipLines";
import { DRAG_DEVICE, DeviceChain } from "./studio/DeviceChain";
import { SamplerPanel } from "./studio/SamplerPanel";
import { newSampler } from "../daw/sampler";
import { MASTER } from "../daw/transport";
import type { Device } from "../daw/devices";
import { SCALES } from "../daw/notefx";
import { NOTE_FX } from "../daw/notefx";
import { renderSong } from "../daw/render";
import { patternHearable, previewSong, rackSong, songOpening, type Hearable } from "../daw/preview";
import { copyTime, deleteTime, duplicateTime, insertTime, pasteTime, resizeLoop, type Span, type TimeCopy } from "../daw/timeedit";
import { capture, KEPT, type Played } from "../daw/capture";
import { SNAP_OFF, gridName, snapGrid, stepGrid, tripletGrid } from "../daw/gridkeys";
import { isSoundName, listSamples, SAMPLES_MOST } from "../daw/samples";
import { DEVICES, addDevice, appendChain, MAX_DEVICES } from "../daw/devices";
import { PianoRoll } from "./studio/PianoRoll";
import { TrackSynth } from "./studio/TrackSynth";
import { firstSong, useStudio, type SampleInfo } from "./studio/useStudio";
import { addFolder, autoFile, guessFolder, pathHas, fileSounds, folderName, folderOf, FOLDERS_MOST, FOLDER_DEPTH, leafOf, parentOf, grouped, loadFolders, removeFolder, renameFolder, saveFolders, toggleFolder, type Folders } from "../daw/folders";
import { libPut } from "../guide/library";
import { newPad, freeId, TRIPLET_STARTERS, SLICE_COUNTS, BPM_MAX, BPM_MIN, GENRE_STARTERS, STARTERS, STEPS_PER_BAR, setLane, SWING_MAX, VOICES, VOICE_NAMES, addPad, clearAll, setHit, setSample, tidySteps, type Pattern, type Voice } from "../daw/drums";
import { PPQ, hitsToMidi, midiBars, midiToHits, midiToNotes, notesToMidi, readMidi, songToMidi, writeMidi } from "../daw/midi";
import { COLORS, setClipEnvs, setClipLook, setMods, tidySong, partOf, partBars, placePart, duplicateTrack, removeTrack, type PartClip, clearTrack, gridOf, clipSteps, setClipGrid, DRUM_GRIDS, addAudioClip, setAudioClip, clipKind, BEAT, soloOnly, toggleNotesOff, CLIP_BARS, okBars, placeName, MAX_RETURNS, MAX_TRACKS, addReturn, setReturn, SONG_BARS, SOUNDS, addClip, addTrack, clipOf, clipPattern, duplicateClip, duplicateNotes, doubleClip, setMarker, markerFrom, randomVelocity, setSampler, sliceToTrack, quantizeNotes, GRIDS, invertNotes, legatoNotes, reverseNotes, scaleTime, hasOtherMusic, moveClip, newSong, noteKey, pasteClip, removeClip, setClipBars, joinClips, placeClip, splitClip, setDevices, setNoteFx, setNotes, setPatch, setSongBars, setSongSwing, setSongTempo, setTrack, shiftNotes, soundPatch, stretchNotes, toggleClipOff, trackOf, withPads, withPattern, type Clip, type DrumClip, type DrumTrack, type NoteEv, type Song } from "../daw/song";
import { loadParts, storeParts, breakAsPart, type Part, loadChains, storeChains, loadTemplates, storeTemplates, loadDefaultSong, saveDefaultSong, loadFavs, storeFavs, type Chain, loadBreaks, loadRacks, loadSaved, loadSongs, rackOnto, saveSong, storeBreaks, storeRacks, storeSongs, withNamed, withSavedSong, withoutSavedSong, type Break, type Rack } from "../daw/store";
import { loadPatches } from "../synth/patches";
import type { SynthState } from "../synth/params";

const fileName = (name: string) => (name.trim().replace(/[^\w-]+/g, "_") || "patchwalk");
function download(bytes: Uint8Array, name: string, kind: "mid" | "wav" = "mid"): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: kind === "wav" ? "audio/wav" : "audio/midi" })); a.download = `${fileName(name)}.${kind}`; a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const mac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
const MOD = mac ? "Cmd" : "Ctrl";
/** The shortcuts, as shown in the list. Each is the one Ableton Live uses for the same thing. */
const KEYS: [string, string][] = [
  ["Space", "Play and stop. It starts from the time marker (the dashed line a click on a track leaves); Esc takes the marker away"], [`${MOD}+U`, "Quantize the selected notes (or all of them) onto the grid"], ["Shift+Space", "Play on from the bar where the song was stopped"], ["F1 to F8", "Switch tracks 1 to 8 on and off"], ["Home", "Put the time marker at the start (Space then plays from there); while playing, jump to the start"], ["|◀ Set ▶| above the track names", "Jump to the marker before or after; Set names the place (so does a right-click on a bar number)"], ["Double-click ■", "Back to the start: takes the time marker away"], ["F9", "Record on and off"],
  [`${MOD}+Z`, "Undo"], [mac ? "Cmd+Shift+Z" : "Ctrl+Y", "Redo"],
  [`${MOD}+D`, "Duplicate the selected notes, or the selected clip"], [`${MOD}+C / X / V`, "Copy, cut and paste notes or a clip"], ["Delete", "Delete the selected notes, or the selected clip"],
  [`${MOD}+A`, "Select every note in the open clip"], [`${MOD}+L`, "Loop the selected clip's stretch of the song; the loop then stays there until you set another. The Loop button switches it on and off"], [`${MOD}+Shift+M`, "Add an empty clip to the selected track"],
  ["Drag a clip", "Move it to another bar or another track of the same kind; hold Alt to copy it; drag its right edge to change its length"],
  [`${MOD}+E`, "Cut the selected clip at the time marker (click inside the clip first); with no marker inside it, at every bar line"], [`${MOD}+J`, "Consolidate: join the selected clips into one"],
  [`${MOD}+I`, "Insert silence: empty time the length of the loop (or the selected clip) at its start; everything later moves later"], [`${MOD}+Shift+Delete`, "Delete time: take the loop's stretch out of the song and close the gap"], [`${MOD}+Shift+D`, "Duplicate time: copy the loop's stretch, clips and automation, straight after it"],
  [`${MOD}+Shift+X / V`, "Cut time and paste time: take the loop's stretch out of every track, then put it in at the time marker"], [`${MOD}+Shift+C`, "Capture: keep what you just played on the keys as a new clip, though Record was off"], ["Shift+drag in the Velocity lane", "Draw a ramp: a straight line of loudness across the notes"],
  [`${MOD}+Up / Down`, "Double or halve the loop's length"], [`${MOD}+1 / 2 / 3 / 4 (or Alt+1-4)`, "Narrow the grid, widen it, switch triplets on and off, switch snapping off and on. Some browsers keep Cmd+1-4 for their tabs: Alt+1-4 always works"], [`${MOD}+Shift+E`, "Download the song as a MIDI file"],
  ["A", "Automation mode: show or hide the automation lanes (when the computer keyboard is off; the A button above the track names does the same). In a lane: click to add a point, drag it, double-click to remove it, right-click to type its value, hold Alt while dragging to let go of the grid"], ["W", "Fit the whole song in the window (when the computer keyboard is off)"],
  ["Drag in the Velocity lane", "Under the piano roll: set how hard a note is played (selected notes move together)"], ["Drag an EQ dot", "Sideways for frequency, up and down for gain; wheel for sharpness; double-click for zero"],
  [`${MOD}+R`, "Rename the selected track"], [`${MOD}+F`, "Search the browser"], [`${MOD}+Alt+L`, "Show and hide the detail view"], [`${MOD}+Alt+T`, "Add a return track"], [`${MOD}+S`, "Save the song"], ["Shift+click a clip", "Select several clips on one track: copy, cut, paste, duplicate, Delete, 0 and a break then act on all of them. Right-click a clip, an empty bar or a track's controls for a menu"], ["0", "Switch the selected notes off and on; with no notes selected the clip; with no clip the track"], ["S", "Solo the selected track alone (when the computer keyboard is off); Ctrl/Cmd-click an S button to solo several"],
  ["Arrow keys", "Move selected notes a step or a semitone. Left and right: nudge the selected clip a beat, or with no clip the time marker. Up and down: the track above or below"], ["Shift+Up / Down", "Move selected notes an octave"], ["Shift+Left / Right", "Make selected notes shorter or longer"],
  ["+ / -", "Zoom the arrangement in and out"], ["B", "Draw mode on and off"], ["M", "Computer keyboard plays notes, on and off"], ["Z / X, C / V", "Computer keyboard: octave down and up, softer and harder"],
  ["Q", "Hot-Swap: try sounds from the browser on the selected drum pad, in place"], ["Shift+Tab or F12", "Switch the detail view between Clip and Device (a double-click on a clip or a track name does it too)"], ["Browser", "Click a row to choose it and hear it; double-click or Enter to load it"], ["Delete on a fader", "Back to its starting place"], [`${MOD}+Alt+B`, "Show and hide the browser"], ["Esc", "Deselect"],
];
const CATS = ["Sounds", "Drums", "Audio Effects", "MIDI Effects", "Clips", "Samples", "Racks", "Templates", "Songs"] as const;
type Cat = (typeof CATS)[number];
type Board = { kind: "notes"; notes: NoteEv[] } | { kind: "clip"; clip: Clip } | { kind: "part"; of: "drums" | "synth"; part: PartClip[] };
const DRAG_SAMPLE = "application/x-patchwalk-sample";
const remembered = <T extends string>(key: string, among: readonly T[], otherwise: T): T => { try { const v = localStorage.getItem(key); return among.includes(v as T) ? (v as T) : otherwise; } catch { return otherwise; } };
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* not remembered */ } };

/** A clip's length in words: "2 bars", "3 beats", "1 bar and 2 beats". */
const lengthName = (bars: number) => { const whole = Math.floor(bars + 1e-9), beats = Math.round((bars - whole) * 4), a = whole ? `${whole} bar${whole === 1 ? "" : "s"}` : "", b = beats ? `${beats} beat${beats === 1 ? "" : "s"}` : ""; return a && b ? `${a} and ${b}` : a || b; };
const BR_W = { min: 190, max: 760, start: 250 }, BR_H = { min: 240, max: 1100, start: 460 };
const clampBr = (v: number, r: { min: number; max: number; start: number }) => (Number.isFinite(v) ? Math.max(r.min, Math.min(r.max, Math.round(v))) : r.start);

export default function DawView() {
  const studio = useStudio();
  const { song, playing, toggle, playFrom, step, transport, undo, redo, samples } = studio;
  // While Record is on and the song plays, a fader or knob that is moved writes automation where the song has got to.
  const recRef = useRef(false);
  // The arm button: when it is off, Record writes notes only, and a control moved by hand just switches its line off.
  const [autoArm, setAutoArm] = useState(() => remembered("patchwalk.autoarm.v1", ["on", "off"], "on") === "on"), armRef = useRef(autoArm); armRef.current = autoArm;
  // An automated control that is moved by hand (and not being recorded) stays where it was put: its lane is
  // switched off until "Re-enable automation" is pressed, as in a DAW.
  const [over, setOver] = useState<ReadonlySet<string>>(() => new Set()), moved = useRef<string[]>([]);
  // A pass of recording lasts from taking hold of a control to letting go of it. While it lasts the control's own
  // line is switched off, so the old automation does not pull against the hand.
  const take = useRef(newTake()), holding = useRef(false), letGo = useRef(0);
  const [taking, setTaking] = useState<ReadonlySet<string>>(() => new Set());
  const change: typeof studio.change = (next) => {
    studio.change((s) => { const made = typeof next === "function" ? next(s) : next; if (made === s) return made; const at = recRef.current && armRef.current ? transport.position() : -1; if (at >= 0) return recordMoves(s, made, Math.round(at * 4) / 4, made.bars * STEPS_PER_BAR, take.current); moved.current.push(...movedLanes(s, made)); return made; });
    const keys = [...take.current.lanes.keys()];
    if (take.current.full) { take.current.full = false; setNote(`That move could not be recorded: a track holds ${MAX_LANES} automation lanes of ${MAX_POINTS} points at most. Remove a lane, or use Simplify in a lane's Shape menu.`); }
    if (!keys.length) return;
    setTaking((was) => (was.size === keys.length && keys.every((k) => was.has(k)) ? was : new Set(keys)));
    window.clearTimeout(letGo.current); if (!holding.current) letGo.current = window.setTimeout(() => endTake.current(), 300);   // moved from the keyboard: there is nothing to let go of
  };
  const endTake = useRef(() => undefined as void);
  endTake.current = () => {
    window.clearTimeout(letGo.current); const keys = [...take.current.lanes.keys()]; if (!keys.length) return;
    const at = holding.current ? transport.position() : -1;
    studio.change((s) => finishTake(s, take.current, at, s.bars * STEPS_PER_BAR));
    setTaking(new Set()); setOver((o) => (keys.some((k) => o.has(k)) ? new Set([...o].filter((k) => !keys.includes(k))) : o));   // a line that was just recorded is in force again
  };
  useEffect(() => {
    const down = () => { holding.current = true; }, up = () => { endTake.current(); holding.current = false; };
    window.addEventListener("pointerdown", down, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
    return () => { window.removeEventListener("pointerdown", down, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); window.clearTimeout(letGo.current); };
  }, []);
  useEffect(() => { if (step >= 0 && holding.current && take.current.lanes.size) studio.change((s) => followTake(s, take.current, step, s.bars * STEPS_PER_BAR)); }, [step, studio]);
  const offNow = useMemo(() => (taking.size ? new Set([...over, ...taking]) : over), [over, taking]);
  useEffect(() => { if (!moved.current.length) return; const add = moved.current; moved.current = []; setOver((o) => (add.every((k) => o.has(k)) ? o : new Set([...o, ...add]))); });
  const enable = (key: string) => setOver((o) => new Set([...o].filter((k) => k !== key)));
  useEffect(() => { transport.autoOff = offNow; transport.sync(); }, [offNow, transport]);
  /** The time marker: a place in the song, in bars, set by clicking on a track's lane. A clip is cut there. */
  const [mark, setMark] = useState<number>();
  const [picked, setPicked] = useState<{ track?: string; clip?: string }>(() => ({ track: song.tracks[0]?.id, clip: song.tracks[0]?.clips[0]?.id }));
  const [pad, setPad] = useState(0);
  /** more clips of the selected track, picked with Shift or Ctrl/Cmd: a break, Delete and 0 act on all of them */
  const [also, setAlso] = useState<string[]>([]);
  // The loop: a stretch of the song that stays where it was put. Ctrl/Cmd+L puts it on the selected clip; the Loop button switches it on and off.
  const [loopOn, setLoopOn] = useState(false), [loopAt, setLoopAt] = useState<{ start: number; bars: number }>();
  const [detail, setDetail] = useState(true), [chosen, setChosen] = useState("");
  const [rec, setRec] = useState(false);
  recRef.current = rec;
  useEffect(() => { if (!rec || !playing) endTake.current(); }, [rec, playing]);
  // Recording: how many bars of clicks come first, and whether what is played is added to what the clip holds
  // (overdub) or takes its place as the song passes over it (replace).
  const [countIn, setCountInState] = useState(() => Number(remembered("patchwalk.countin.v1", ["0", "1", "2", "4"], "1")));
  const [overdub, setOverdubState] = useState(() => remembered("patchwalk.overdub.v1", ["on", "off"], "on") === "on");
  /** what this take has written, so that replacing does not wipe it when a loop comes round: note keys, and "pad:step" for hits */
  const taken = useRef(new Set<string>()), wiped = useRef(-1);
  const [click, setClick] = useState(false);
  const [draw, setDraw] = useState(false);
  const [keysOn, setKeysOn] = useState(true);
  const [view, setView] = useState<"clip" | "device">("clip");
  const [browser, setBrowser] = useState(() => remembered("patchwalk.studio.browser", ["open", "shut"], "open") === "open");
  const [cat, setCat] = useState<Cat>(() => remembered("patchwalk.studio.cat", CATS, "Sounds"));
  const [keysList, setKeysList] = useState(false);
  const [note, setNote] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string>();
  const [nonce, setNonce] = useState(0);
  const [songs, setSongs] = useState(loadSongs);
  const [breaks, setBreaks] = useState(loadBreaks);
  const [parts, setParts] = useState(loadParts);
  const [racks, setRacks] = useState(loadRacks);
  const [chains, setChains] = useState(loadChains);
  const [templates, setTemplates] = useState(loadTemplates);
  const [hasDefault, setHasDefault] = useState(() => !!loadDefaultSong());
  const [favs, setFavs] = useState(loadFavs);
  const [favOnly, setFavOnly] = useState(false);
  /** Hot-Swap: while on, a double-click on a sound replaces the selected pad's sound */
  const [swap, setSwap] = useState(false);
  const [saveAs, setSaveAs] = useState("");
  const oldPatterns = useMemo(loadSaved, []);
  const patches = useMemo(loadPatches, [nonce]);
  const midiIn = useRef<HTMLInputElement>(null);
  const sampleIn = useRef<HTMLInputElement>(null);
  const [folders, setFoldersState] = useState<Folders>(loadFolders);
  const setFolders = (next: Folders | ((f: Folders) => Folders)) => setFoldersState((f) => { const to = typeof next === "function" ? next(f) : next; if (to !== f) saveFolders(to); return to; });
  const into = useRef(""); // the folder the next upload goes into ("" for none)
  const folderIn = useRef<HTMLInputElement>(null);
  /** The browser panel's size, dragged by its right and bottom edges. */
  const [brSize, setBrSize] = useState(() => { try { const r = JSON.parse(localStorage.getItem("patchwalk.browser.size.v1") ?? "null") as { w?: number; h?: number } | null; return { w: clampBr(r?.w ?? BR_W.start, BR_W), h: clampBr(r?.h ?? BR_H.start, BR_H) }; } catch { return { w: BR_W.start, h: BR_H.start }; } });
  const sizeBr = (next: { w: number; h: number }) => { const to = { w: clampBr(next.w, BR_W), h: clampBr(next.h, BR_H) }; setBrSize(to); try { localStorage.setItem("patchwalk.browser.size.v1", JSON.stringify(to)); } catch { /* not remembered */ } };
  const brGrip = (axis: "w" | "h") => ({
    role: "separator" as const, tabIndex: 0, "aria-orientation": (axis === "w" ? "vertical" : "horizontal") as "vertical" | "horizontal",
    "aria-label": axis === "w" ? "Browser width: drag, or use the left and right arrow keys" : "Browser height: drag, or use the up and down arrow keys",
    "aria-valuenow": brSize[axis], "aria-valuemin": (axis === "w" ? BR_W : BR_H).min, "aria-valuemax": (axis === "w" ? BR_W : BR_H).max,
    title: "Drag to resize the browser. Double-click to put it back.",
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault(); const el = e.currentTarget, from = axis === "w" ? e.clientX : e.clientY, was = brSize[axis];
      el.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent) => sizeBr({ ...brSize, [axis]: was + (axis === "w" ? m.clientX : m.clientY) - from });
      const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
      el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    },
    onDoubleClick: () => sizeBr({ ...brSize, [axis]: (axis === "w" ? BR_W : BR_H).start }),
    onKeyDown: (e: React.KeyboardEvent) => { const d = (axis === "w" ? { ArrowLeft: -16, ArrowRight: 16 } : { ArrowUp: -16, ArrowDown: 16 } as Record<string, number>)[e.key as never] as number | undefined; if (!d) return; e.preventDefault(); e.stopPropagation(); sizeBr({ ...brSize, [axis]: brSize[axis] + d * (e.shiftKey ? 4 : 1) }); },
  });
  const [dropOn, setDropOn] = useState<string>();
  const heldKeys = useRef(new Map<number, { start: number; velocity: number }>());
  const board = useRef<Board | null>(null);
  const timeBoard = useRef<TimeCopy | undefined>(undefined);
  // every key played on a synth track, remembered so Capture can keep it
  const played = useRef<{ track: string; notes: Played[] }>({ track: "", notes: [] });
  const keysOff = useRef(false); keysOff.current = !keysOn;

  const track = trackOf(song, picked.track), clip = clipOf(track, picked.clip);
  const loop = useMemo(() => (loopOn && loopAt && loopAt.start < song.bars ? { start: loopAt.start, bars: Math.min(loopAt.bars, song.bars - loopAt.start) } : undefined), [loopOn, loopAt, song.bars]);
  useEffect(() => { saveSong(song); }, [song]);
  useEffect(() => { studio.setLoop(loop); }, [loop, studio]);
  useEffect(() => { transport.click = click; }, [click, transport]);
  useEffect(() => { setSel(new Set()); }, [picked.track, picked.clip]);
  useEffect(() => { if (renaming) { const t = window.setTimeout(() => setRenaming(undefined), 50); return () => window.clearTimeout(t); } }, [renaming]);
  // the whole synth is shown under the rack only when asked for: in the rack it is a small device at the front
  const [synthOpen, setSynthOpen] = useState(false);
  // a selected return track: the detail view then shows its effects
  const [ret, setRet] = useState<string>();
  const back = ret === MASTER ? { id: MASTER, name: "Master", devices: song.masterFx ?? [] } : song.returns.find((r) => r.id === ret);
  const setBackDevices = (next: Device[]) => change((s) => (ret === MASTER ? { ...s, masterFx: next } : setReturn(s, ret!, { devices: next })));
  // tap tempo: the gaps between the last few clicks of the Tap button, turned into beats a minute
  const taps = useRef<number[]>([]);
  const tap = () => { const now = performance.now(), t = taps.current.filter((x) => now - x < 2500); t.push(now); taps.current = t.slice(-6);
    if (t.length >= 3) { const gaps = taps.current.slice(1).map((x, i) => x - taps.current[i]!), bpm = 60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length); change((s) => setSongTempo(s, bpm)); } };
  const [find, setFind] = useState("");
  // the piano roll's grid, in sixteenth steps: what notes snap to, how far an arrow key moves them, what Quantize pulls them onto
  const [grid, setGridState] = useState(() => { try { const g = Number(localStorage.getItem("patchwalk.grid.v1")); return GRIDS.some((x) => x.steps === g) || g === SNAP_OFF ? g : 1; } catch { return 1; } });
  const gridBefore = useRef(1);
  // how far Quantize pulls notes toward the grid, in percent (Live p. 203)
  const [qAmount, setQAmountState] = useState(() => { try { const q = Number(localStorage.getItem("patchwalk.quantize.v1")); return q >= 25 && q <= 100 ? q : 100; } catch { return 100; } });
  const setQAmount = (q: number) => { setQAmountState(q); try { localStorage.setItem("patchwalk.quantize.v1", String(q)); } catch { /* not remembered */ } };
  const setGrid = (g: number) => { if (g !== SNAP_OFF) gridBefore.current = g; setGridState(g); try { localStorage.setItem("patchwalk.grid.v1", String(g)); } catch { /* not remembered */ } };
  const pick = (t?: string, c?: string, add = false) => {
    setRet(undefined);
    if (add && c && t === picked.track && picked.clip && c !== picked.clip) { setAlso((a) => (a.includes(c) ? a.filter((x) => x !== c) : [...a, c])); return; }
    setPicked({ track: t, clip: c }); setPad(0); setAlso([]);
  };
  const peaksOf = useCallback((id: string) => transport.peaks(id, 240), [transport, samples]);
  const masterStereo = useCallback(() => transport.stereo(), [transport]);
  const open = (s: Song) => { if (playing) toggle(); studio.change(s); moved.current = []; setOver(new Set()); setLoopOn(false); setLoopAt(undefined); setMark(undefined); pick(s.tracks[0]?.id, s.tracks[0]?.clips[0]?.id); };
  const add = (trackId: string, bar: number) => { if (trackOf(song, trackId)?.kind === "audio") { pick(trackId); setMark(bar); setCat("Samples"); setBrowser(true); setNote("An audio track holds sound files. Double-click one under Samples and it lands at the time marker."); return; } const made = addClip(song, trackId, bar); if (made) { change(made.song); pick(trackId, made.clip); setView("clip"); } };
  // while the song plays, sliders and faders are drawn where their automation has put them
  const live = useMemo(() => (playing && step >= 0 ? automate(song, step, offNow) : song), [song, playing, step, offNow]);
  const tempoMark = song.masterAuto?.some((l) => l.target === "tempo" && l.points.length) ? (over.has(overKey("master", "tempo")) ? "off" : "on") : undefined;
  const snap = grid < 1 || grid % 1 ? grid : 1, pencil = draw ? (grid === SNAP_OFF ? 1 : grid) : undefined;   // the grid the lines of automation keep to
  /** Does this setting of a track have a line, along the song or in one of its clips, and is it on? */
  const markOf = (id: string, target: string): "on" | "off" | undefined => { const has = (l: { target: string; points: unknown[] }) => l.target === target && l.points.length > 0, t = song.tracks.find((x) => x.id === id);
    const own = id === MASTER ? song.masterAuto : t ? t.auto : song.returns.find((x) => x.id === id)?.auto, clips: readonly { env?: ClipEnv[] }[] = t?.clips ?? [];
    return (own ?? []).some(has) || clips.some((c) => (c.env ?? []).some(has)) ? (over.has(overKey(id, target)) ? "off" : "on") : undefined; };
  const liveTrack = live.tracks.find((t) => t.id === track?.id) ?? track;
  const local = clip && step >= clip.start * STEPS_PER_BAR && step < (clip.start + clip.bars) * STEPS_PER_BAR ? step - clip.start * STEPS_PER_BAR : -1;
  const steps = clip ? clip.bars * STEPS_PER_BAR : 16;
  // where the play line is in a drum clip's own cells (a clip in threes has 12 or 24 to the bar, not 16)
  /** the pads of the selected drum track that are being struck at this moment, whichever of its clips is playing */
  const padsLit = (() => {
    if (!playing || track?.kind !== "drums") return [];
    const c = track.clips.find((x) => !x.off && step >= x.start * STEPS_PER_BAR && step < (x.start + x.bars) * STEPS_PER_BAR);
    if (!c || !("hits" in c)) return [];
    const cell = Math.floor(((step - c.start * STEPS_PER_BAR) * gridOf(c)) / STEPS_PER_BAR);
    return track.pads.map((p) => (c.hits[p.id]?.[cell] ?? 0) > 0);
  })();
  const cellNow = local < 0 || !clip ? -1 : Math.floor((local * gridOf(clip)) / STEPS_PER_BAR);

  // a drum track's pads as a pattern: with the picked clip's rows, or with empty rows when no clip is picked
  const pattern: Pattern | undefined = track?.kind === "drums" ? (clip && "hits" in clip ? clipPattern(song, track, clip) : { name: track.name, bpm: song.bpm, swing: song.swing, length: 16, lanes: track.pads.map((p) => ({ ...p, steps: tidySteps(undefined, 16) })) }) : undefined;
  const setPattern = (p: Pattern) => { if (!track) return; change((s) => (clip ? withPattern(s, track.id, clip.id, p) : withPads(s, track.id, p.lanes.map(({ steps: _s, ...rest }) => rest)))); };
  // A break from the browser replaces the selected drum clip, or every selected clip, and nothing else:
  // not the other clips, not the song's tempo or swing.
  const targets = clip ? [clip.id, ...also.filter((id) => id !== clip.id && clipOf(track, id))] : [];
  const fillWith = (name: string, bars: number, rowFor: (lane: Pattern["lanes"][number], index: number, used: Set<string>) => unknown, tail = "", tempo?: { bpm: number; swing: number }, /** steps in a bar the rows are written in */ grid = 16) => {
    if (!track || track.kind !== "drums" || !clip) { setNote("Select a drum clip first, then click a break to fill it."); return; }
    studio.mark();
    // the song takes the break's tempo only when nothing else is written in it yet: there is nothing to disturb
    // ... or always, when "Set the song's tempo to the pattern's" is ticked
    const differs = !!tempo && (tempo.bpm !== song.bpm || tempo.swing !== song.swing), alone = !hasOtherMusic(song, track.id, targets);
    const adopt = differs && (tempoToo || alone);
    if (adopt) tail = ` ${alone ? "Nothing else is in the song yet, so its" : "The song's"} tempo is now ${tempo!.bpm} bpm${tempo!.swing ? ` with ${tempo!.swing}% swing` : ""}${alone ? "" : ": everything else in the song plays at that speed too"}.`;
    change((s) => targets.reduce((acc, id) => {
      const sized = setClipGrid(setClipBars(acc, track.id, id, bars), track.id, id, grid), t = trackOf(sized, track.id) as DrumTrack, c = clipOf(t, id);
      if (!c || !("hits" in c)) return acc;
      const p = clipPattern(sized, t, c as DrumClip), used = new Set<string>();
      return withPattern(sized, track.id, id, { ...p, lanes: p.lanes.map((l, i) => ({ ...l, steps: tidySteps(rowFor(l, i, used), p.length) })) });
    }, adopt ? setSongSwing(setSongTempo(s, tempo!.bpm), tempo!.swing) : s));
    setNote(`${targets.length > 1 ? `Filled ${targets.length} clips` : "Filled the clip"} with “${name}”.${tail}`);
  };
  const fill = (from: Pattern) => fillWith(from.name, from.length / (from.grid ?? STEPS_PER_BAR), (l, _i, used) => { const src = used.has(l.voice) ? undefined : from.lanes.find((x) => x.voice === l.voice); if (src) used.add(l.voice); return src?.steps; },
    from.bpm !== song.bpm || from.swing !== song.swing ? ` It was written for ${from.bpm} bpm${from.swing ? ` with ${from.swing}% swing` : ""}; the song stays at ${song.bpm}.` : "", { bpm: from.bpm, swing: from.swing }, from.grid ?? 16);
  const engine = track?.kind === "synth" ? transport.engine(track.id) : undefined;

  // Recording: what is played while the song runs is written into the open clip, on the nearest step.
  const spot = () => { if (!rec || !clip) return undefined; const pos = transport.position(); return pos < 0 ? undefined : { at: pos - clip.start * STEPS_PER_BAR, steps: clip.bars * STEPS_PER_BAR }; };
  const onNote = (key: number, on: boolean, velocity: number) => {
    if (track) {
      if (played.current.track !== track.id) played.current = { track: track.id, notes: [] };
      const all = played.current.notes, now = performance.now() / 1000, pos = transport.position();
      if (on) { all.push({ note: key, velocity, on: now, ...(pos >= 0 ? { pos } : {}) }); if (all.length > KEPT) all.shift(); }
      else { const open = [...all].reverse().find((x) => x.note === key && x.off === undefined); if (open) open.off = now; }
    }
    const p = spot();
    if (!p || !track || !clip || !("notes" in clip)) { if (!on) heldKeys.current.delete(key); return; }
    if (on) { if (p.at > -0.5 && p.at < p.steps - 0.5) heldKeys.current.set(key, { start: Math.max(0, Math.round(p.at / grid) * grid), velocity }); return; }
    const h = heldKeys.current.get(key);
    if (!h) return;
    heldKeys.current.delete(key);
    const end = p.at < h.start - 0.5 ? p.steps : Math.max(h.start + grid, Math.min(p.steps, Math.round(p.at / grid) * grid));
    taken.current.add(noteKey({ note: key, start: h.start }));
    change((s) => { const c = clipOf(trackOf(s, track.id), clip.id); return c && "notes" in c ? setNotes(s, track.id, clip.id, [...c.notes.filter((n) => !(n.note === key && n.start === h.start)), { note: key, start: h.start, length: end - h.start, velocity: h.velocity }]) : s; });
  };
  const onStrike = (lane: number) => { const p = spot(); if (!p || !pattern || !clip || !("hits" in clip) || p.at <= -0.5) return; const g = gridOf(clip), col = Math.round((p.at * g) / STEPS_PER_BAR) % clipSteps(clip); taken.current.add(`${lane}:${col}`); setPattern(setHit(pattern, lane, col, 2)); };
  // Replace: while recording with Overdub off, what the clip already held is taken away as the song passes over it.
  useEffect(() => { if (rec) { taken.current = new Set(); wiped.current = -1; } }, [rec]);
  useEffect(() => {
    if (!rec || overdub || !playing || !track || !clip || local < 0) { wiped.current = -1; return; }
    const from = wiped.current >= 0 && wiped.current < local ? wiped.current + 1 : local, cols = new Set<number>(); for (let c = from; c <= local; c++) cols.add(c);
    wiped.current = local;
    const kept = taken.current, tid = track.id, cid = clip.id;
    change((s) => { const t = trackOf(s, tid), c = clipOf(t, cid); if (!t || !c) return s;
      if ("notes" in c) { const keep = c.notes.filter((n) => kept.has(noteKey(n)) || !cols.has(Math.floor(n.start + 1e-9))); return keep.length === c.notes.length ? s : setNotes(s, tid, cid, keep); }
      if (t.kind !== "drums") return s;
      let p = clipPattern(s, t, c as DrumClip), touched = false;
      p.lanes.forEach((l, i) => { for (const col of cols) if (l.steps[col] && !kept.has(`${i}:${col}`)) { p = setHit(p, i, col, 0); touched = true; } });
      return touched ? withPattern(s, tid, cid, p) : s; });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [local, rec, overdub, playing]);

  // MIDI files out and in
  const [exporting, setExporting] = useState(false);
  const wavOut = async () => {
    setExporting(true); setNote("Working the song out as a sound file…");
    try {
      const stored = new Map((await listSamples().catch(() => [])).map((x) => [x.id, x.bytes])), r = await renderSong(song, (id) => stored.get(id));
      download(r.wav, song.name, "wav");
      setNote(`Saved ${Math.round(r.seconds)} seconds of sound. Its loudest moment is ${r.peak > 0 ? `${r.peak.toFixed(1)} dB over full level, so it clips there: turn the master down by that much and download again` : `${(-r.peak).toFixed(1)} dB under full level`}.${r.missing ? ` ${r.missing} sound file${r.missing === 1 ? " was" : "s were"} not in this browser and played as the built-in drum.` : ""}`);
    } catch { setNote("The song could not be worked out as a sound file in this browser."); }
    setExporting(false);
  };
  const clipOut = () => { if (!track || !clip) return; download(writeMidi({ ppq: PPQ, bpm: song.bpm, tracks: [{ name: track.name, channel: track.kind === "drums" ? 9 : 0, notes: "hits" in clip && pattern ? hitsToMidi(pattern.lanes.map((l) => l.steps), 0, gridOf(clip)) : "notes" in clip ? notesToMidi(clip.notes) : [] }] }), `${track.name}_bar${clip.start + 1}`); };
  const clipIn = async (f: File) => {
    if (!track || !clip) return;
    const file = readMidi(new Uint8Array(await f.arrayBuffer())), notes = file?.tracks.flatMap((t) => t.notes) ?? [];
    if (!file || !notes.length) { setNote("That file has no notes this app can read. It needs to be a MIDI file (.mid)."); return; }
    const want = midiBars(notes, file.ppq), bars = Math.min(CLIP_BARS[track.kind].at(-1)!, want);
    const sized = setClipBars(song, track.id, clip.id, bars), now = clipOf(trackOf(sized, track.id), clip.id)!, n = now.bars * STEPS_PER_BAR;
    if (track.kind === "drums") { const got = midiToHits(notes, file.ppq, track.pads.length, clipSteps(now), gridOf(now)), p = clipPattern(sized, track, now as never); change(withPattern(sized, track.id, clip.id, { ...p, lanes: p.lanes.map((l, i) => ({ ...l, steps: got.rows[i]! })) })); setNote(`Brought in ${notes.length - got.left} hits${got.left ? `; ${got.left} did not fit (outside the pads, or past the end of the clip)` : ""}. Pad 1 is the note C1, pad 2 the next key up, and so on.`); }
    else { const got = midiToNotes(notes, file.ppq, n); change(setNotes(sized, track.id, clip.id, got.notes)); setNote(`Brought in ${got.notes.length} notes${got.left ? `; ${got.left} were past the end of the clip` : ""}.`); }
  };
  const keepBreak = () => { if (!pattern || !clip) return; const b: Break = { name: saveAs.trim() || `${track!.name} ${placeName(clip.start)}`, bars: clip.bars, bpm: song.bpm, swing: song.swing, rows: pattern.lanes.map((l) => l.steps), pads: pattern.lanes.map((l) => l.name), ...("hits" in clip && clip.grid ? { grid: clip.grid } : {}), ...(track?.kind === "drums" ? { rack: track.pads } : {}) }; const next = withNamed(breaks, b); setBreaks(next); storeBreaks(next); setNote(`Saved the clip “${b.name}” with its rack: loading it brings the pattern and the sounds together.`); void libPut("break", b.name, b, `${b.bars} bar${b.bars === 1 ? "" : "s"}, ${b.rows.length} pads, ${b.bpm} bpm`).then((r) => { if (r.ok && r.value.entry) setNote(`Saved the break “${b.name}”, here and in the library.`); }); };
  const useBreak = (b: Break) => { if (b.rack && track?.kind === "drums" && clip) { studio.mark(); change((s) => { const t = trackOf(s, track.id); return t?.kind === "drums" ? withPads(s, track.id, rackOnto(t.pads, { name: b.name, pads: b.rack! })) : s; }); onKit.current.delete(track.id); } fillWith(b.name, b.bars, (_l, i) => b.rows[i], track?.kind === "drums" && b.rows.length > track.pads.length ? ` It was written for ${b.rows.length} pads; this rack has ${track.pads.length}, so the rest were left out.` : "", { bpm: b.bpm, swing: b.swing }, b.grid ?? 16); };
  // Your clips: one clip or several kept together under a name, to drop on a track in any song. Ableton's way
  // is a Live Clip (drag a clip into the browser; manual pp. 92-93): one clip a file, bringing its track's
  // devices when dropped on an empty track. Ours can hold several clips, because a drum clip is 4 bars at most.
  const keepPart = (whole: boolean) => {
    if (!track || track.kind === "audio") { setNote("Select a drum or synth clip first."); return; }
    const ids = whole ? track.clips.map((c) => c.id) : [picked.clip, ...also].filter((x): x is string => !!x), clips = partOf(track, ids);
    if (!clips.length) { setNote(whole ? "This track has no clips to save." : "Select the clip to save first (Shift-click for several)."); return; }
    const long = partBars(clips), name = window.prompt(`Name for ${clips.length === 1 ? "this clip" : `these ${clips.length} clips (${long} bars)`}:`, `${track.name} ${long} bars`)?.trim();
    if (!name) return;
    const p: Part = { name: name.slice(0, 40), kind: track.kind, bpm: song.bpm, swing: song.swing, clips, ...(track.kind === "drums" ? { pads: track.pads.map((x) => x.name), rack: track.pads } : {}) };
    const next = withNamed(parts, p); setParts(next); storeParts(next); setCat("Clips");
    setNote(`Saved “${p.name}” (${long} bar${long === 1 ? "" : "s"}) under Clips, “Your clips”. Drag it onto a track, or double-click it.`);
  };
  /** Put a saved clip on a track: at the bar it was dropped on, or (a double-click) at the first place it fits. */
  const usePart = (key: string, trackId: string | undefined, bar: number, search: boolean) => {
    const br = key.startsWith("break:") ? breaks.find((b) => b.name === key.slice(6)) : undefined, p = br ? breakAsPart(br) : parts.find((x) => x.name === key.slice(5));
    if (!p) return;
    const want = trackOf(song, trackId), to = want?.kind === p.kind ? want : search ? song.tracks.find((t) => t.kind === p.kind) : want;
    const made = placePart(song, to?.id ?? "", p.kind, p.clips, bar, search);
    if ("why" in made) { setNote(made.why); return; }
    const empty = to!.clips.length === 0, sounds = !!p.rack && to!.kind === "drums" && empty;
    studio.mark();
    change(() => { const t = trackOf(made.song, to!.id); return sounds && t?.kind === "drums" ? withPads(made.song, t.id, rackOnto(t.pads, { name: p.name, pads: p.rack! })) : made.song; });
    pick(to!.id, made.clips[0]); setAlso(made.clips.slice(1)); setView("clip");
    setNote(`Put “${p.name}” on ${to!.name}.${sounds ? " The track was empty, so its sounds came too." : p.rack ? " The track keeps its own sounds (a saved clip brings its sounds only to a track with no clips)." : ""}${made.grew ? ` The song is now ${made.song.bars} bars long to hold it.` : ""}${p.bpm !== song.bpm ? ` It was written at ${p.bpm} bpm; the song stays at ${song.bpm}.` : ""}`);
  };
  const keepRack = () => { if (!track || track.kind !== "drums") return; const r: Rack = { name: saveAs.trim() || track.name, pads: track.pads }; const next = withNamed(racks, r); setRacks(next); storeRacks(next); setNote(`Saved the rack “${r.name}”.`); void libPut("rack", r.name, r, `${r.pads.length} pads${r.pads.some((p) => p.sample) ? ", with sound files" : ""}`).then((x) => { if (x.ok && x.value.entry) setNote(`Saved the rack “${r.name}”, here and in the library.`); }); };
  const chainHere = () => (back ? { name: back.name, devices: back.devices } : track ? { name: track.name, devices: track.devices } : undefined);
  const keepChain = () => { const from = chainHere(); if (!from || !from.devices.length) { setNote("Select a track that has effects on it first."); return; } const name = window.prompt("Name for this chain of effects:", `${from.name} chain`)?.trim(); if (!name) return; const next = withNamed(chains, { name: name.slice(0, 40), devices: from.devices }); setChains(next); storeChains(next); setNote(`Saved the chain “${name}”: ${from.devices.length} effect${from.devices.length === 1 ? "" : "s"} with their settings. It is under Audio Effects, “Your chains”.`); };
  const useChain = (c: Chain) => { const from = chainHere(); if (!from) { setNote("Select a track first."); return; } const next = appendChain(from.devices, c.devices), added = next.length - from.devices.length; if (!added) { setNote(`A track holds ${MAX_DEVICES} effects at most.`); return; } studio.mark(); if (back) setBackDevices(next); else { change((s) => setDevices(s, track!.id, next)); setView("device"); } setNote(`Added “${c.name}” to ${from.name}: ${added} of its ${c.devices.length} effect${c.devices.length === 1 ? "" : "s"}${added < c.devices.length ? ` (a track holds ${MAX_DEVICES} at most)` : ""}.`); };
  const keepTemplate = () => { const name = window.prompt("Name for this template:", song.name.trim() || "Template")?.trim(); if (!name) return; const next = [{ ...song, name: name.slice(0, 40) }, ...templates.filter((x) => x.name !== name)].slice(0, 20); setTemplates(next); storeTemplates(next); setNote(`Saved “${name}” as a template. Double-click it under Templates to start a new song from it.`); };
  const keepDefault = () => { if (!window.confirm("Use this song, as it is now, as the song every new song starts from?")) return; saveDefaultSong(song); setHasDefault(true); setNote("Saved as the default song: “New song” now opens a copy of this."); };
  const doClear = () => {
    if (!clearing || clearing.typed.trim().toLowerCase() !== "confirm") return;
    studio.mark();
    if (clearing.what === "track" && track) { change((s) => clearTrack(s, track.id)); pick(track.id, undefined); setNote(`Cleared “${track.name}”: its clips and automation are gone, its sound and effects are kept. Ctrl+Z brings it back.`); }
    else { open({ ...newSong(), name: song.name }); setNote("Cleared the song: an empty song to start again. Ctrl+Z brings the old one back."); }
    setClearing(undefined);
  };
  const freshSong = () => { const d = loadDefaultSong(); return d ? { ...d, name: "New song" } : newSong(); };
  const toggleFav = (key: string) => { const next = favs.includes(key) ? favs.filter((x) => x !== key) : [key, ...favs]; setFavs(next); storeFavs(next); };
  /** a row of the browser that the search box or "Favorites only" hides */
  const hidden = (label: string) => (!!find.trim() && !find.toLowerCase().split(/\s+/).filter(Boolean).every((w) => label.toLowerCase().includes(w))) || (favOnly && !favs.includes(`${cat}:${label}`));
  const star = (label: string) => { const on = favs.includes(`${cat}:${label}`); return <button className={`br-x br-star${on ? " on" : ""}`} aria-pressed={on} aria-label={`Favorite ${label}`} title={on ? "A favorite: click to take the star off" : "Add to your favorites"} onClick={() => toggleFav(`${cat}:${label}`)}>★</button>; };
  const keepSong = () => { const next = withSavedSong(songs, song); setSongs(next); storeSongs(next); setNote(`Saved the song “${song.name.trim() || "Song"}”.`); void libPut("song", song.name, song, `${song.tracks.length} tracks, ${song.bars} bars, ${song.bpm} bpm`); };

  // sound files chosen in the browser's Samples list: kept here and sent to the library, ready to put on a pad
  const upload = async (files: File[], folder = "") => {
    let have = samples.length, ok = 0, last = ""; const ids: string[] = [];
    for (const f of files) { try { const s = await studio.addSample(f, have); ids.push(s.id); have++; ok++; last = await s.shared; } catch (e) { setNote(`${f.name}: ${e instanceof Error ? e.message : "could not be used."}`); if (files.length === 1) return; } }
    if (ok) setNote(ok === 1 ? `Added “${files.length === 1 ? files[0]!.name : "1 sound"}”. ${last}` : `Added ${ok} of ${files.length} sounds. They are kept in this browser, and those of 2 MB or under are in the library too.`);
    if (folder && ids.length) setFolders((f) => fileSounds(f, ids, folder));
  };
  /** A whole folder from the computer: each sound goes where its name and path suggest, else into a folder named after the one it sat in. */
  const uploadFolder = async (all: File[]) => {
    const sounds = all.filter((f) => isSoundName(f.name));
    if (!sounds.length) { setNote("No sound files were found in that folder."); return; }
    const asked = window.prompt(`${sounds.length} sound file${sounds.length === 1 ? "" : "s"} found. To take only some, type words their file or folder names must carry, with commas between (for example: JC, RL). Leave it empty to take them all.`, "");
    if (asked === null) return;
    const want = asked.split(",").map((x) => x.trim()).filter(Boolean), path = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const take = sounds.filter((f) => pathHas(path(f), want)).sort((a, b) => path(a).localeCompare(path(b)));   // in the order of their paths, whatever order the computer lists them in
    if (!take.length) { setNote(`None of the ${sounds.length} sound files carries ${want.map((x) => `“${x}”`).join(" or ")} in its name or folders.`); return; }
    const had = new Set(samples.map((x) => x.id)), filing: Record<string, string[]> = {};
    let have = samples.length, fresh = 0, again = 0, bad = 0, full = 0;
    for (const [i, f] of take.entries()) {
      if (i % 5 === 0) setNote(`Taking in sound ${i + 1} of ${take.length}…`);
      if (have >= SAMPLES_MOST) { full = take.length - i; break; }
      try {
        const made = await studio.addSample(f, have, false);
        if (had.has(made.id)) again++; else { had.add(made.id); have++; fresh++; }
        const dirs = path(f).split("/").slice(0, -1), to = guessFolder(made.name, path(f)) || folderName(dirs[dirs.length - 1] ?? "");
        if (to) (filing[to] ??= []).push(made.id);
      } catch { bad++; }
    }
    setFolders((fo) => Object.entries(filing).reduce((acc, [name, ids]) => { const loose = ids.filter((id) => !acc.of[id]); return loose.length ? fileSounds(acc, loose, name) : acc; }, fo));
    setNote(`Took in ${fresh} new sound${fresh === 1 ? "" : "s"}${again ? `; ${again} you already had` : ""}${bad ? `; ${bad} could not be read or are over 12 MB` : ""}${full ? `; ${full} left out because ${SAMPLES_MOST} sounds is the most kept here` : ""}. They are sorted into folders and kept in this browser only (not sent to the shared library).`);
  };
  const sortByName = () => {
    const r = autoFile(folders, samples);
    if (!r.moved) { setNote(r.left ? `Nothing moved: the ${r.left} loose sound${r.left === 1 ? "'s name does" : "s' names do"} not say what kind of sound it is.` : "Nothing is loose: every sound is already in a folder."); return; }
    setFolders(r.folders);
    setNote(`Sorted ${r.moved} sound${r.moved === 1 ? "" : "s"} into folders by name${r.left ? `; ${r.left} stayed loose because the name does not say what it is` : ""}. Sounds already in a folder were left where they were.`);
  };
  // the browser: one click puts a thing where it belongs
  const useSound = (name: string, patch: SynthState) => {
    if (track?.kind === "synth") { change((s) => setPatch(s, track.id, { ...patch, bpm: s.bpm })); setNonce((n) => n + 1); setNote(`“${name}” is now the sound of ${track.name}.`); return; }
    const made = addTrack(song, "synth", name), id = made.tracks.at(-1)!.id;
    if (made === song) { setNote("A song holds eight tracks at most."); return; }
    change(setPatch(made, id, { ...patch, bpm: song.bpm })); pick(id); setNote(`Added a synth track with the sound “${name}”.`);
  };
  // A built-in kit: its sound files are fetched, kept like uploaded sounds, and put on the selected drum track's pads.
  // Each goes on the first pad of its kind (the kick's file on the kick pad), so the starting patterns still fit.
  const [kitBusy, setKitBusy] = useState("");
  /** A starting pattern, and with it the kit of its style when "Use each style's own kit" is on. */
  const fillStyled = (from: Pattern) => {
    if (!track || track.kind !== "drums" || !clip) { fill(from); return; }
    fill(from);
    const kit = styleKit ? kitFor(from.name) : undefined;
    if (kit && onKit.current.get(track.id) !== kit.id) void useKit(kit, from.name);
  };
  const [tempoToo, setTempoToo] = useState(() => { try { return localStorage.getItem("patchwalk.patterntempo.v1") === "on"; } catch { return false; } });
  /** The "Revert…" box: what has been typed into it. The save it goes back to is the saved song of the same name. */
  const [reverting, setReverting] = useState<string | undefined>();
  const savedCopy = songs.find((s) => (s.name.trim() || "Song").toLowerCase() === (song.name.trim() || "Song").toLowerCase());
  const doRevert = () => {
    if (reverting === undefined || reverting.trim().toLowerCase() !== "confirm" || !savedCopy) return;
    const back = tidySong(JSON.parse(JSON.stringify(savedCopy))); if (!back) return;
    studio.mark(); open(back);
    setNote(`Went back to the last save of “${savedCopy.name}”. Ctrl+Z brings back what you had.`); setReverting(undefined);
  };
  /** The "Clear…" box: what to clear and what has been typed into it. */
  const [clearing, setClearing] = useState<{ what: "song" | "track"; typed: string } | undefined>();
  /** The piano roll's right-click menu: where it is, and the step that was clicked. */
  const [arrMenu, setArrMenu] = useState<{ x: number; y: number; track: string; where: "clip" | "lane" | "side"; bar: number } | undefined>();
  useEffect(() => { if (!arrMenu) return; const shut = () => setArrMenu(undefined), key = (e: KeyboardEvent) => { if (e.key === "Escape") shut(); }; window.addEventListener("mousedown", shut); window.addEventListener("keydown", key); window.addEventListener("blur", shut); return () => { window.removeEventListener("mousedown", shut); window.removeEventListener("keydown", key); window.removeEventListener("blur", shut); }; }, [arrMenu]);
  const [rollMenu, setRollMenu] = useState<{ x: number; y: number; col: number } | undefined>();
  useEffect(() => { if (!rollMenu) return; const shut = () => setRollMenu(undefined), key = (e: KeyboardEvent) => { if (e.key === "Escape") shut(); }; window.addEventListener("mousedown", shut); window.addEventListener("keydown", key); window.addEventListener("blur", shut); return () => { window.removeEventListener("mousedown", shut); window.removeEventListener("keydown", key); window.removeEventListener("blur", shut); }; }, [rollMenu]);
  const [styleKit, setStyleKit] = useState(() => { try { return localStorage.getItem("patchwalk.stylekit.v1") !== "off"; } catch { return true; } });
  const onKit = useRef(new Map<string, string>()); // which kit each drum track was last given here, so a second pattern of one style does not fetch it again
  const useKit = async (kit: DrumKit, withPattern = "") => {
    if (!track || track.kind !== "drums" || !pattern) { setNote("Select a drum track first, then double-click a kit."); return; }
    if (kitBusy) return;
    setKitBusy(kit.id); setNote(`Fetching the ${kit.name} kit…`);
    try {
      const got: [Voice, { id: string }][] = [];
      for (const [voice, slot] of kitSlots(kit)) {
        const url = await kitFile(kit, slot); if (!url) continue;
        const bytes = await (await fetch(url)).arrayBuffer();
        const made = await studio.addSample(new File([bytes], `${kit.name} ${VOICE_NAMES[voice] ?? voice}.wav`, { type: "audio/wav" }), 0, false);
        got.push([voice, made]);
      }
      if (!got.length) { setNote(`The ${kit.name} kit's sound files are not on this copy of the site.`); return; }
      setFolders((f) => fileSounds(f, got.map(([, made]) => made.id).filter((id) => !folderOf(f, id)), `Kit: ${kit.name}`)); // a kit's sounds arrive in a folder of their own, unless already filed
      if (!withPattern) studio.mark();
      change((s) => { const t = trackOf(s, track.id); if (!t || t.kind !== "drums") return s; let pads = t.pads.slice();
        for (const [voice, made] of got) { const i = pads.findIndex((p) => p.voice === voice); if (i >= 0) pads[i] = { ...pads[i]!, sample: made.id, name: VOICE_NAMES[voice] ?? pads[i]!.name, tune: 0, start: 0, length: 100, fade: 0 }; else if (pads.length < 16) pads = [...pads, { ...newPad(freeId(pads.map((p) => p.id), "p"), voice), sample: made.id }]; }
        return withPads(s, track.id, pads); });
      onKit.current.set(track.id, kit.id);
      if (withPattern) setNote(`Filled the clip with “${withPattern}” and put the ${kit.name} kit on ${track.name}. Every clip on this track now plays that kit: a track has one rack. For two styles at once, use two drum tracks.`);
      else { setView("device"); setNote(`Put the ${kit.name} kit on ${track.name}: ${got.length} of its pads now play the kit's sounds, the rest keep the built-in drums. The starting patterns under Clips fit it.`); }
    } catch (e) { setNote(e instanceof Error ? e.message : "The kit could not be loaded."); } finally { setKitBusy(""); }
  };
  const usePad = (voice: Voice, sample?: { id: string; name: string }) => {
    if (!track || track.kind !== "drums" || !pattern) { setNote("Select a drum track first, then click a drum to add it as a pad."); return; }
    let next = addPad(pattern, voice, sample?.name.slice(0, 24) ?? VOICE_NAMES[voice]);
    if (next === pattern) { setNote("A rack holds sixteen pads at most."); return; }
    if (sample) next = setSample(next, next.lanes.length - 1, sample.id);
    setPattern(next); setPad(next.lanes.length - 1); setView("device"); transport.hitPad(track.id, next.lanes.at(-1)!);
  };

  // Editing commands, as the keys and the buttons call them. Notes come first when any are selected.
  const notesNow = clip && "notes" in clip ? clip.notes : undefined;
  const hasSel = !!notesNow && sel.size > 0;
  const tool = (r: { notes: NoteEv[]; keys: Set<string> }) => { studio.mark(); putNotes(r.notes, r.keys); };
  const putNotes = (notes: NoteEv[], keys?: Set<string>) => { if (track && clip) { change((s) => setNotes(s, track.id, clip.id, notes)); if (keys) setSel(keys); } };
  const act = {
    duplicate: () => { if (hasSel) { const r = duplicateNotes(notesNow!, sel, steps); if (r.notes === notesNow) setNote("There is no room after the selected notes in this clip. Make the clip longer first."); else putNotes(r.notes, r.keys); } else if (track && clip && targets.length > 1 && track.kind !== "audio") { const made = placePart(song, track.id, track.kind, partOf(track, targets), targets.map((id) => clipOf(track, id)!).reduce((m, c) => Math.max(m, c.start + c.bars), 0), true); if ("why" in made) setNote(made.why); else { change(made.song); pick(track.id, made.clips[0]); setAlso(made.clips.slice(1)); } }
      else if (track && !clip) act.dupTrack(track.id);
      else if (track && clip) { const made = duplicateClip(song, track.id, clip.id); if (made) { change(made.song); pick(track.id, made.clip); } else setNote("There is no free place after this clip to duplicate it into."); } },
    dupTrack: (id: string) => { const made = duplicateTrack(song, id); if (!made) { setNote(`A song holds ${MAX_TRACKS} tracks at most.`); return; } change(made.song); pick(made.track); setNote("Duplicated the track, with its sound, effects and clips."); },
    copy: (): boolean => { if (hasSel) { board.current = { kind: "notes", notes: notesNow!.filter((n) => sel.has(noteKey(n))) }; setNote(`Copied ${sel.size} note${sel.size === 1 ? "" : "s"}.`); return true; } if (clip && track) { if (track.kind === "audio") { board.current = { kind: "clip", clip }; setNote("Copied the clip."); } else { board.current = { kind: "part", of: track.kind, part: partOf(track, targets) }; setNote(targets.length > 1 ? `Copied ${targets.length} clips. Click the track and bar you want them at, then paste.` : "Copied the clip."); } return true; } return false; },
    del: (): boolean => { if (hasSel) { putNotes(notesNow!.filter((n) => !sel.has(noteKey(n))), new Set()); return true; } if (track && clip) { change((s) => targets.reduce((acc, id) => removeClip(acc, track.id, id), s)); pick(track.id); return true; } return false; },
    paste: (onto?: string, bar?: number) => { const b = board.current, to = onto ? song.tracks.find((t) => t.id === onto) : track; if (!b || !to) return;
      if (b.kind === "part") { const last = to === track ? targets.map((id) => clipOf(to, id)!).reduce((m, c) => Math.max(m, c.start + c.bars), 0) : 0, made = placePart(song, to.id, b.of, b.part, bar ?? mark ?? last, true);
        if ("why" in made) { setNote(made.why); return; } change(made.song); pick(to.id, made.clips[0]); setAlso(made.clips.slice(1)); setNote(`Pasted ${made.clips.length} clip${made.clips.length === 1 ? "" : "s"} on “${to.name}”${made.grew ? "; the song grew to hold them" : ""}.`); return; }
      if (onto && b.kind === "clip") { const made = pasteClip(song, to.id, b.clip, bar ?? 0); if (made) { change(made.song); pick(to.id, made.clip); } else setNote("That clip cannot go there."); return; }
      if (b.kind === "notes") { if (!notesNow) { setNote("Open a synth clip to paste notes into."); return; } const fit = b.notes.filter((n) => n.start < steps), keys = new Set(fit.map(noteKey)); putNotes([...notesNow.filter((n) => !keys.has(noteKey(n))), ...fit], keys); return; }
      const made = pasteClip(song, to.id, b.clip, mark !== undefined ? mark : clip ? clip.start + clip.bars : 0); if (made) { change(made.song); pick(to.id, made.clip); } else setNote(clipKind(b.clip) !== to.kind ? "A clip can only go on its own kind of track: drums, notes or audio." : "There is no free place on this track to paste the clip."); },
    /** The copied notes put down so that the earliest starts at this step; one that would pass the clip's end is cut short there, one that would start past it is left out. */
    pasteAt: (col: number) => { const b = board.current; if (!b || b.kind !== "notes" || !b.notes.length) { setNote("Copy some notes first."); return; } if (!notesNow) return;
      const by = col - Math.min(...b.notes.map((n) => n.start)), moved = b.notes.map((n) => ({ ...n, start: n.start + by })).filter((n) => n.start >= 0 && n.start < steps).map((n) => ({ ...n, length: Math.min(n.length, steps - n.start) })), keys = new Set(moved.map(noteKey));
      if (!moved.length) { setNote("The copied notes would all start past the end of the clip from there."); return; }
      studio.mark(); putNotes([...notesNow.filter((n) => !keys.has(noteKey(n))), ...moved], keys); setNote(`Pasted ${moved.length} note${moved.length === 1 ? "" : "s"}${moved.length < b.notes.length ? `; ${b.notes.length - moved.length} did not fit` : ""}.`); },
    all: () => { if (notesNow) setSel(new Set(notesNow.map(noteKey))); },
    quantize: () => { if (notesNow) tool(quantizeNotes(notesNow, sel, grid, steps, qAmount)); },
    arrow: (dx: number, dy: number, shift: boolean) => {
      if (hasSel) { if (shift && dx) putNotes(stretchNotes(notesNow!, sel, dx * grid, steps)); else { const r = shiftNotes(notesNow!, sel, dx * grid, dy * (shift ? 12 : 1), steps); if (r.notes !== notesNow) { putNotes(r.notes, r.keys); if (dy && track) { const n = r.notes.find((x) => r.keys.has(noteKey(x))); if (n) transport.note(track.id, n.note, 0.2); } } } return; }
      if (dx && track && clip) { const next = moveClip(song, track.id, clip.id, dx * BEAT); if (next === song) setNote("There is no free room to nudge the clip that way."); else { studio.mark(); change(next); } return; }
      if (dx) { setMark(Math.min(song.bars, Math.max(0, (mark ?? 0) + dx * BEAT))); return; }
      if (dy) { const i = song.tracks.findIndex((t) => t.id === picked.track), t = song.tracks[Math.min(song.tracks.length - 1, Math.max(0, i - dy))]; if (t) pick(t.id, t.clips.slice().sort((a, b) => a.start - b.start)[0]?.id); }
    },
    off: () => { if (hasSel) { putNotes(toggleNotesOff(notesNow!, sel), sel); return; } if (track && clip) change((s) => targets.reduce((acc, id) => toggleClipOff(acc, track.id, id), s)); else if (track) change((s) => setTrack(s, track.id, { mute: !track.mute })); },
    solo: () => { if (track) change((s) => soloOnly(s, track.id)); },
    loop: () => { if (clip && !(loopOn && loopAt && loopAt.start === clip.start && loopAt.bars === clip.bars)) { setLoopAt({ start: clip.start, bars: clip.bars }); setLoopOn(true); setNote(`Looping ${lengthName(clip.bars)} from ${placeName(clip.start)}. The loop stays there until you set another.`); } else setLoopOn((v) => !v && !!loopAt); },
    // Editing time (Live's Edit menu): the stretch is the loop's, or with no loop set the selected clip's
    gridKey: (n: number) => { const g = n === 1 ? stepGrid(grid, true) : n === 2 ? stepGrid(grid, false) : n === 3 ? tripletGrid(grid) : snapGrid(grid, gridBefore.current); setGrid(g); setNote(g === SNAP_OFF ? "Snapping is off: notes go exactly where you put them." : `Grid: ${gridName(g)}.`); },
    loopSize: (f: 0.5 | 2) => { if (!loopAt) { setNote(`Set a loop first: select a clip and press ${MOD}+L.`); return; } const next = resizeLoop(loopAt, song.bars, f); setLoopAt(next); setLoopOn(true); setNote(`The loop is now ${lengthName(next.bars)} from ${placeName(next.start)}.`); },
    capture: () => {
      if (track?.kind !== "synth") { setNote("Select a synth track and play something first: Capture keeps the notes you just played on it."); return; }
      const got = played.current.track === track.id ? capture(played.current.notes, song.bpm, performance.now() / 1000, CLIP_BARS.synth.at(-1)!) : undefined;
      if (!got) { setNote("Nothing has been played on this track yet. Play the keys, then press Capture."); return; }
      const made = placePart(song, track.id, "synth", [{ at: 0, bars: got.bars, notes: got.notes }], got.bar ?? Math.floor(mark ?? 0), true);
      if ("why" in made) { setNote(made.why); return; }
      studio.mark(); change(made.song); pick(track.id, made.clips[0]); setView("clip"); played.current = { track: track.id, notes: [] };
      const at = clipOf(trackOf(made.song, track.id), made.clips[0]!)!.start;
      setNote(`Captured ${got.notes.length} note${got.notes.length === 1 ? "" : "s"} into a new clip at ${placeName(at)}, timed by the song's ${song.bpm} bpm. ${MOD}+U quantizes them.`);
    },
    cutTime: () => {
      const span: Span | undefined = loopAt ?? (clip ? { start: clip.start, bars: clip.bars } : undefined), got = span && copyTime(song, span);
      if (!span || !got) { setNote(`Choose the stretch of time first: set a loop (${MOD}+L on a clip), or select a clip.`); return; }
      timeBoard.current = got; studio.mark(); change((x) => deleteTime(x, span)); setMark(span.start);   // so pasting straight away puts it back
      setNote(`Cut ${lengthName(span.bars)} from ${placeName(span.start)}. Click where it should go, then press ${MOD}+Shift+V.`);
    },
    pasteTime: () => {
      const got = timeBoard.current; if (!got) { setNote(`Cut a stretch of time first (${MOD}+Shift+X).`); return; }
      const at = mark ?? loopAt?.start ?? clip?.start ?? 0, made = pasteTime(song, got, at);
      if ("why" in made) { setNote(made.why); return; }
      studio.mark(); change(made.song); setNote(`Pasted ${lengthName(got.bars)} at ${placeName(at)}: everything from there on moved later.`);
    },
    timeEdit: (what: "insert" | "delete" | "duplicate") => {
      const span: Span | undefined = loopAt ?? (clip ? { start: clip.start, bars: clip.bars } : undefined);
      if (!span) { setNote(`Choose the stretch of time first: set a loop (${MOD}+L on a clip), or select a clip.`); return; }
      const where = `${lengthName(span.bars)} from ${placeName(span.start)}`;
      if (what === "delete") { studio.mark(); change((x) => deleteTime(x, span)); setNote(`Deleted ${where}: everything after it moved earlier to close the gap.`); return; }
      const made = what === "insert" ? insertTime(song, span) : duplicateTime(song, span);
      if ("why" in made) { setNote(made.why); return; }
      studio.mark(); change(made.song);
      setNote(what === "insert" ? `Inserted ${lengthName(span.bars)} of silence at ${placeName(span.start)}: everything from there on moved later.${made.song.bars > song.bars ? ` The song grew to ${made.song.bars} bars.` : ""}` : `Duplicated ${where}: the copy follows straight after it.${made.song.bars > song.bars ? ` The song grew to ${made.song.bars} bars.` : ""}`);
    },
    loopSwitch: () => { if (loopOn) { setLoopOn(false); return; } if (!loopAt) setLoopAt(clip ? { start: clip.start, bars: clip.bars } : { start: 0, bars: song.bars }); setLoopOn(true); },
    addReturn: () => { if (song.returns.length >= MAX_RETURNS) { setNote("A song holds two return tracks at most."); return; } studio.mark(); const next = addReturn(song); change(next); setRet(next.returns.find((r) => !song.returns.some((x) => x.id === r.id))?.id); },
    insert: () => { if (!track) return; for (let b = clip ? clip.start + clip.bars : 0; b < song.bars; b++) if (addClip(song, track.id, b)) { add(track.id, b); return; } setNote("This track has no free bar for a new clip."); },
    rename: () => { if (track) setRenaming(track.id); },
    split: () => { if (!track || !clip) return; const here = mark !== undefined && mark > clip.start && mark < clip.start + clip.bars, made = splitClip(song, track.id, clip.id, here ? mark : undefined); if (!made) { setNote("Click inside the clip where you want the cut (a dashed line shows the place), then split. Cuts land on a beat."); return; } change(made.song); pick(track.id, made.clips[here ? 1 : 0]); setNote(here ? `Cut the clip in two at ${placeName(mark!)}.` : `Split into ${made.clips.length} clips at the bar lines. To cut somewhere else, click inside the clip first.`); },
    join: () => { if (!track || targets.length < 2) { setNote("Select two or more clips on one track first (Shift-click), then consolidate."); return; } const made = joinClips(song, track.id, targets); if (!made) { setNote(`To consolidate, the clips must sit next to each other and add up to no more than ${CLIP_BARS[track.kind].at(-1)} bars.`); return; } change(made.song); pick(track.id, made.clip); setNote("Joined into one clip."); },
    record: () => { if (!rec && !playing) { playFrom(clip && !transport.loop ? clip.start * STEPS_PER_BAR : 0, countIn); setNote(`${countIn ? `Recording after ${countIn === 1 ? "one bar" : `${countIn} bars`} of clicks.` : "Recording."} ${overdub ? "What you play is added to the clip." : "What you play replaces what the clip held, as the song passes over it."}`); } setRec(!rec); },
    // Home: the time marker goes to the start; a playing song jumps there
    restart: () => { setMark(0); if (playing) playFrom(0); },
    toStart: () => { if (playing) toggle(); setMark(undefined); transport.stoppedAt = 0; setNote("Back at the start."); },
    // Space: stop, or play from the time marker when one is set (from the start otherwise; a loop starts at its own beginning)
    play: () => { if (playing) toggle(); else if (mark !== undefined && !transport.loop) playFrom(Math.round(mark * STEPS_PER_BAR)); else toggle(); },
    resume: () => { playFrom(Math.floor(transport.stoppedAt / STEPS_PER_BAR) * STEPS_PER_BAR); },
    // to the marker before or after where the song is (or, stopped, where the time marker is)
    jump: (dir: 1 | -1) => { const here = playing && step >= 0 ? step / STEPS_PER_BAR : mark ?? 0, bar = markerFrom(song, here, dir); if (bar === undefined) { setNote(song.markers?.length ? `There is no marker ${dir > 0 ? "after" : "before"} this place.` : "The song has no markers yet. Right-click a bar number to name a place."); return; } setMark(bar); if (playing) playFrom(bar * STEPS_PER_BAR); setNote(`At “${song.markers!.find((m) => m.bar === bar)!.name}”, bar ${bar + 1}.${playing ? "" : " Space plays from here."}`); },
    browser: () => setBrowser((b) => { remember("patchwalk.studio.browser", b ? "shut" : "open"); return !b; }),
    swap: () => { if (swap) { setSwap(false); setNote("Hot-Swap is off."); return; } if (track?.kind !== "drums") { setNote("Hot-Swap works on a drum pad: select a drum track and a pad first."); return; } setSwap(true); setBrowser(true); setCat("Samples"); setView("device"); setNote(`Hot-Swap is on for pad ${Math.min(pad, track.pads.length - 1) + 1}: click a sound under Samples to hear it, double-click to put it on the pad. Click another pad to swap that one. Q to finish.`); },
    keepSong,
  };
  // each command is its own step to undo
  for (const name of ["duplicate", "del", "paste", "off", "solo", "insert", "split", "join"] as const) { const run = act[name] as () => unknown; (act as Record<string, unknown>)[name] = () => { studio.mark(); return run(); }; }
  const acts = useRef(act); acts.current = act;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null, a = acts.current, k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      const field = !!t && ((t.tagName === "INPUT" && !["range", "checkbox", "radio", "button", "file"].includes((t as HTMLInputElement).type)) || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (field) { if (mod && k === "s") { e.preventDefault(); a.keepSong(); } return; }
      const menu = t?.tagName === "SELECT", slider = t?.tagName === "INPUT", grid = !!t?.closest?.(".drum-grid");
      const done = () => e.preventDefault();
      if (mod) {
        if (k === "z") { done(); if (e.shiftKey) redo(); else undo(); }
        else if (k === "y") { done(); redo(); }
        else if (k === "d" && e.shiftKey) { done(); a.timeEdit("duplicate"); }
        else if (k === "d") { done(); a.duplicate(); }
        else if (k === "i") { done(); a.timeEdit("insert"); }
        else if ((k === "delete" || k === "backspace") && e.shiftKey) { done(); a.timeEdit("delete"); }
        else if (k === "arrowup" || k === "arrowdown") { done(); a.loopSize(k === "arrowup" ? 2 : 0.5); }
        else if (k === "e" && e.shiftKey) { done(); download(songToMidi(song), song.name); }
        else if (/^Digit[1-4]$/.test(e.code)) { done(); a.gridKey(Number(e.code.slice(5))); }
        else if (k === "x" && e.shiftKey) { done(); a.cutTime(); }
        else if (k === "v" && e.shiftKey) { done(); a.pasteTime(); }
        else if (k === "c" && e.shiftKey) { done(); a.capture(); }
        else if (k === "c") { if (!window.getSelection()?.toString() && a.copy()) done(); }
        else if (k === "x") { if (!window.getSelection()?.toString() && a.copy()) { done(); a.del(); } }
        else if (k === "v") { done(); a.paste(); }
        else if (k === "a") { done(); a.all(); }
        else if (k === "l" && e.altKey) { done(); setDetail((v) => !v); }
        else if (k === "l") { done(); a.loop(); }
        else if (k === "f") { done(); setBrowser(true); window.setTimeout(() => document.querySelector<HTMLInputElement>(".daw2 .br-find")?.focus(), 30); }
        else if (k === "t" && e.altKey) { done(); a.addReturn(); }
        else if (k === "s") { done(); a.keepSong(); }
        else if (k === "r") { done(); a.rename(); }
        else if (k === "u") { done(); a.quantize(); }
        else if (k === "e") { done(); a.split(); }
        else if (k === "j") { done(); a.join(); }
        else if (k === "m" && e.shiftKey) { done(); a.insert(); }
        else if (k === "b" && e.altKey) { done(); a.browser(); }
        return;
      }
      if (e.altKey && /^Digit[1-4]$/.test(e.code)) { done(); a.gridKey(Number(e.code.slice(5))); return; }
      if (e.altKey || menu) return;
      if (e.code === "Space") { done(); if (e.shiftKey) a.resume(); else a.play(); return; }
      if (/^F[1-8]$/.test(e.key)) { const t = song.tracks[Number(e.key.slice(1)) - 1]; if (t) { done(); change((s) => setTrack(s, t.id, { mute: !t.mute })); } return; }
      if ((e.key === "Tab" && e.shiftKey) || e.key === "F12") { done(); setView((v) => (v === "clip" ? "device" : "clip")); return; }
      if (e.key === "F9") { done(); a.record(); return; }
      if (e.key === "Escape") { setSel(new Set()); setMark(undefined); return; }
      if (grid) return; // the step grid has its own keys for the box that has the keyboard
      if (slider && (t as HTMLInputElement).type === "range" && (e.key === "Delete" || e.key === "Backspace")) { done(); t!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); return; }
      if (e.key === "Delete" || e.key === "Backspace") { if (a.del()) done(); return; }
      if (k === "b") { setDraw((v) => !v); return; }
      if (k === "q") { a.swap(); return; }
      if (k === "m") { setKeysOn((v) => !v); return; }
      if (k === "0") { a.off(); return; }
      if (k === "s" && keysOff.current) { a.solo(); return; }
      if (slider) return;
      if (e.key === "Home") { done(); a.restart(); return; }
      if (e.key.startsWith("Arrow")) { done(); a.arrow(e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0, e.shiftKey); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toggle, undo, redo]);

  const where = step >= 0 ? `${Math.floor(step / 16) + 1}. ${Math.floor((step % 16) / 4) + 1}. ${(step % 4) + 1}` : "1. 1. 1";
  // Hearing a break, a clip or a starting pattern before loading it: rendered alone, twice through, and played
  const hearing = useRef<HTMLAudioElement | undefined>(undefined);
  const hearKey = useRef("");
  const hearSong = async (made: Song | undefined, key: string) => {
    hearing.current?.pause();
    if (hearKey.current === key && key) { hearKey.current = ""; return; }   // pressed again: stop
    hearKey.current = key;
    if (!made) { setNote("There is nothing in it to hear."); return; }
    const stored = new Map((await listSamples().catch(() => [])).map((x) => [x.id, x.bytes])), r = await renderSong(made, (id) => stored.get(id));
    if (hearKey.current !== key) return;                                      // stopped, or something else was asked for, while it was worked out
    const url = URL.createObjectURL(new Blob([r.wav], { type: "audio/wav" })), a = new Audio(url);
    hearing.current?.pause(); hearing.current = a; a.onended = () => { URL.revokeObjectURL(url); if (hearKey.current === key) hearKey.current = ""; }; void a.play().catch(() => setNote("The browser would not play it: click the page once, then try again."));
  };
  const hearIt = (h: Hearable) => { hearKey.current = ""; return hearSong(previewSong(h, track?.kind === "drums" ? track.pads : undefined, track?.kind === "synth" ? track.patch : undefined), ""); };
  const item = (label: string, onUse: () => void, title?: string, onDrop?: () => void, drag?: string, hear?: () => void, extra?: React.ReactNode, sample?: string, part?: string) => (hidden(label) ? null : <li key={sample ?? label} className={chosen === `${cat}:${label}` ? "chosen" : undefined}><button onClick={() => { setChosen(`${cat}:${label}`); hear?.(); }} onDoubleClick={onUse} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) hear?.(); else onUse(); } }} title={title ? `${title} (double-click to load)` : "Double-click or press Enter to load"} draggable={!!drag || !!sample || !!part} onDragStart={part ? (e) => { e.dataTransfer.setData(DRAG_PART, part); e.dataTransfer.effectAllowed = "copy"; } : drag ? (e) => { e.dataTransfer.setData(DRAG_DEVICE, `add:${drag}`); e.dataTransfer.effectAllowed = "copy"; } : sample ? (e) => { e.dataTransfer.setData(DRAG_SAMPLE, sample); e.dataTransfer.effectAllowed = "move"; } : undefined}>{label}</button>{hear && <button className="br-x br-hear" aria-label={`Hear ${label}`} title="Hear it" onClick={hear}>▶</button>}{extra}{star(label)}{onDrop && <button className="br-x" aria-label={`Delete ${label}`} title="Delete" onClick={onDrop}>×</button>}</li>);
  // Folders for the sound files: only where a sound is listed, never the sound itself
  const moveMenu = (x: SampleInfo) => (
    <select className="br-move" value="" aria-label={`Move ${x.name} to a folder`} title="Move to a folder" onChange={(e) => { const v = e.target.value; e.target.value = "";
      if (v === "+") { const name = folderName(window.prompt(`A new folder for “${x.name}”. Its name:`, "") ?? ""); if (name) { setFolders((f) => fileSounds(f, [x.id], name)); setNote(`Moved “${x.name}” to the folder “${name}”.`); } }
      else if (v === "-") { setFolders((f) => fileSounds(f, [x.id], "")); setNote(`Took “${x.name}” out of its folder.`); }
      else if (v) { setFolders((f) => fileSounds(f, [x.id], v.slice(1))); setNote(`Moved “${x.name}” to the folder “${v.slice(1)}”.`); } }}>
      <option value="">→</option>
      {folders.names.filter((n) => n !== folderOf(folders, x.id)).map((n) => <option key={n} value={`=${n}`}>{n}</option>)}
      <option value="+">New folder…</option>
      {folderOf(folders, x.id) && <option value="-">Out of its folder</option>}
    </select>);
  const sampleRow = (s: SampleInfo) => item(s.name, () => { if (track?.kind === "audio") { const made = addAudioClip(song, track.id, { id: s.id, name: s.name, seconds: transport.seconds(s.id) }, mark !== undefined ? mark : clip ? clip.start + clip.bars : 0); if (!made) { setNote(transport.seconds(s.id) > 0 ? "There is no free room on this track from there on." : "That sound is still being read. Try again in a moment."); return; } studio.mark(); change(made.song); pick(track.id, made.clip); setView("clip"); setNote(`Put “${s.name}” on ${track.name}.`); } else if (track?.kind === "synth") { studio.mark(); change((x) => setSampler(x, track.id, { ...(track.sampler ?? newSampler(s.id)), sample: s.id })); setView("device"); setNote(`${track.name} now plays “${s.name}” across the keys.`); } else if ((swap || view === "device") && track?.kind === "drums" && pattern) { const i = Math.min(pad, pattern.lanes.length - 1), next = setLane(setSample(pattern, i, s.id), i, { name: s.name.slice(0, 24), start: 0, length: 100, fade: 0 }); studio.mark(); setPattern(next); transport.hitPad(track.id, next.lanes[i]!); setNote(swap ? `Pad ${i + 1} now plays “${s.name}”. Hot-Swap is still on: double-click another sound to try it, or press Q to finish.` : `Pad ${i + 1} now plays “${s.name}”. Click another pad to fill that one. (In Clip view a double-click adds a new pad instead.) Ctrl+Z puts the old sound back.`); } else usePad("kick", s); }, undefined, () => { if (window.confirm(`Delete “${s.name}” from this browser? Pads that use it go back to a built-in drum.`)) studio.removeSample(s.id); }, undefined, () => transport.hitPad("", { ...newPad("hear", "kick"), sample: s.id }),
              <><button className="br-x br-hear" aria-label={`Slice ${s.name} onto pads`} title="Slice it onto pads: a new drum track with one pad for each equal slice, and a clip that plays them in order" onClick={() => { const n = Number(window.prompt(`Cut “${s.name}” into how many equal slices? 4, 8 or 16`, "8")); if (!n) return; const made = sliceToTrack(song, s.id, s.name, n); if (!made) { setNote((SLICE_COUNTS as readonly number[]).includes(n) ? "A song holds eight tracks at most." : "Choose 4, 8 or 16 slices."); return; } studio.mark(); change(made.song); pick(made.track, made.clip); setView("clip"); setNote(`Sliced “${s.name}” into ${n} pads on a new track. Its clip plays them in order: move the hits to rearrange the loop.`); }}>✂</button>{moveMenu(s)}</>, s.id);
  const newFolder = () => { const name = folderName(window.prompt("Name the new folder. For a folder inside a folder, write both with a slash: JC/Kicks", "") ?? ""); if (!name) return; if (folders.names.some((n) => n.toLowerCase() === name.toLowerCase())) { setNote(`There is already a folder called “${name}”.`); return; } if (folders.names.length >= FOLDERS_MOST) { setNote(`There is room for ${FOLDERS_MOST} folders.`); return; } setFolders((f) => addFolder(f, name)); setNote(`Made the folder “${name}”. Drag sounds onto it, or press its + to upload into it.`); };
  const dropZone = (name: string) => ({
    onDragOver: (e: React.DragEvent) => { if (!e.dataTransfer.types.includes(DRAG_SAMPLE)) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (dropOn !== name) setDropOn(name); },
    onDragLeave: (e: React.DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setDropOn(undefined); },
    onDrop: (e: React.DragEvent) => { const id = e.dataTransfer.getData(DRAG_SAMPLE); setDropOn(undefined); if (!id) return; e.preventDefault(); setFolders((f) => fileSounds(f, [id], name)); setNote(name ? `Moved it to the folder “${name}”.` : "Took it out of its folder."); },
  });
  const sampleList = () => {
    if (find.trim() || folders.names.length === 0) return <ul>{samples.map(sampleRow)}</ul>; // a search looks in every folder
    const g = grouped(folders, samples);
    return (<>
      {g.folders.filter((fo) => !fo.hidden).map((fo) => (
        <div key={fo.name} className={`br-folder${dropOn === fo.name ? " over" : ""}`} style={{ paddingLeft: fo.depth * 12 }} {...dropZone(fo.name)}>
          <div className="br-fhead">
            <button className="br-fname" aria-expanded={!fo.shut} title={fo.shut ? "Open this folder" : "Fold this folder shut"} onClick={() => setFolders((f) => toggleFolder(f, fo.name))}><span aria-hidden="true">{fo.shut ? "▸" : "▾"}</span> {fo.label} <small>{fo.count}</small></button>
            {fo.depth < FOLDER_DEPTH - 1 && <button className="br-x" aria-label={`New folder inside ${fo.name}`} title="New folder inside this one" onClick={() => { const leaf = leafOf(folderName(window.prompt(`A new folder inside “${fo.label}”. Its name:`, "") ?? "")); if (!leaf) return; const next = addFolder(folders, `${fo.name}/${leaf}`); if (next === folders) { setNote(`“${fo.label}” already has a folder called “${leaf}”, or there is no room for more folders.`); return; } setFolders({ ...next, shut: next.shut.filter((n) => n !== fo.name) }); }}>⊞</button>}
            <button className="br-x" aria-label={`Upload into ${fo.name}`} title="Upload sound files into this folder" onClick={() => { into.current = fo.name; sampleIn.current?.click(); }}>+</button>
            <button className="br-x" aria-label={`Rename ${fo.name}`} title="Rename this folder" onClick={() => { const leaf = leafOf(folderName(window.prompt("Rename the folder:", fo.label) ?? "")), to = leaf && (parentOf(fo.name) ? `${parentOf(fo.name)}/${leaf}` : leaf); if (!to || to === fo.name) return; const next = renameFolder(folders, fo.name, to); if (next === folders) { setNote(`There is already a folder called “${to}”.`); return; } setFolders(next); }}>✎</button>
            <button className="br-x" aria-label={`Remove the folder ${fo.name}`} title="Remove this folder (its sounds are kept)" onClick={() => { if (fo.count === 0 || window.confirm(`Remove the folder “${fo.label}” and any folders inside it? Its ${fo.count} sound${fo.count === 1 ? " is" : "s are"} kept, outside any folder.`)) setFolders((f) => removeFolder(f, fo.name)); }}>×</button>
          </div>
          {!fo.shut && (fo.sounds.length ? <ul>{fo.sounds.map(sampleRow)}</ul> : <p className="br-none">Empty. Drag sounds onto it, or press + to upload into it.</p>)}
        </div>))}
      <div className={`br-folder loose${dropOn === "" ? " over" : ""}`} {...dropZone("")}>
        <div className="br-fhead"><span className="br-fname">Not in a folder <small>{g.loose.length}</small></span></div>
        {g.loose.length ? <ul>{g.loose.map(sampleRow)}</ul> : <p className="br-none">Nothing loose. Drag a sound here to take it out of its folder.</p>}
      </div>
    </>);
  };
  return (
    <section className={`daw2${browser ? "" : " no-browser"}`} aria-label="Studio" style={{ "--br-w": `${brSize.w}px`, "--br-h": `${brSize.h}px` } as React.CSSProperties}>
      <header className="tb">
        <div className="tb-group">
          <button className="tb-tog" onClick={tap} title="Tap tempo: click in time with the beat you want, three or more times">Tap</button>
          <label className={`tb-num${tempoMark ? ` automated ${tempoMark}` : ""}`} title={tempoMark ? "Tempo, in beats a minute. It has automation: show it with the A button on the master. Typing here switches the line off until you re-enable it." : "Tempo, in beats a minute. To make it change along the song, add a Tempo lane to the master (its A button)."}><input type="number" min={BPM_MIN} max={BPM_MAX} value={Math.round(live.bpm * 10) / 10} aria-label="Tempo" onChange={(e) => change((s) => setSongTempo(s, Number(e.target.value) || s.bpm))} /> bpm</label>
          <label className="tb-num" title="Swing: plays every second step late. 0 is straight; around 55 to 65 is a shuffle."><input type="number" min={0} max={SWING_MAX} value={song.swing} aria-label="Swing" onChange={(e) => change((s) => setSongSwing(s, Number(e.target.value) || 0))} /> % swing</label>
          <button className={`tb-tog${click ? " on" : ""}`} aria-pressed={click} onClick={() => setClick(!click)} title="Metronome: a click on every beat while the song plays">Click</button>
          <label className="tb-num" title="Count-in: bars of clicks before the song starts when you press Record"><select value={countIn} aria-label="Count-in" onChange={(e) => { setCountInState(Number(e.target.value)); remember("patchwalk.countin.v1", e.target.value); }}><option value={0}>none</option><option value={1}>1 bar</option><option value={2}>2 bars</option><option value={4}>4 bars</option></select></label>
        </div>
        <div className="tb-group tb-mid">
          <output className="tb-pos" title="Where the song has got to: bar, beat, sixteenth" aria-label="Position">{where}</output>
          <button className={`tb-play${playing ? " on" : ""}`} onClick={() => { if (!playing) act.play(); }} aria-label="▶ Play" title="Play (Space): from the time marker when one is set, otherwise from the start">▶</button>
          <button className="tb-stop" onClick={() => { if (playing) toggle(); }} onDoubleClick={act.toStart} aria-label="■ Stop" title="Stop (Space). Double-click: back to the start.">■</button>
          <button className={`tb-rec${rec ? " on" : ""}`} aria-pressed={rec} onClick={act.record} aria-label={rec ? "Recording" : "Record"} title="Record what you play into the selected clip (F9). There is no arming here: it always goes into the clip that is selected.">●</button>
          <button className="tb-tog" onClick={act.capture} title={`Capture: keep what you just played on the keys as a new clip, though Record was off (${MOD}+Shift+C)`}>Capture</button>
          <button className={`tb-tog${overdub ? " on" : ""}`} aria-pressed={overdub} onClick={() => { setOverdubState(!overdub); remember("patchwalk.overdub.v1", overdub ? "off" : "on"); }} title="Overdub: when on, what you record is added to what the clip already holds. When off, recording replaces it: the old notes or hits are taken away as the song passes over them.">Overdub</button>
          <button className={`tb-tog${autoArm ? " on" : ""}`} aria-pressed={autoArm} aria-label="Automation arm" onClick={() => { endTake.current(); setAutoArm(!autoArm); remember("patchwalk.autoarm.v1", autoArm ? "off" : "on"); }} title="Automation arm: when on, Record also writes down the knobs and faders you move, as automation. When off, Record takes notes and hits only.">Auto</button>
          {over.size > 0 && <button className="tb-tog tb-back" onClick={() => { setOver(new Set()); setNote("Automation is switched on again for every control."); }} title="You moved a control that has automation, so its line was switched off and the control stays where you put it. Click to let the automation move it again.">Re-enable automation</button>}
          <button className={`tb-tog${loop ? " on" : ""}`} aria-pressed={!!loop} onClick={act.loopSwitch} title={`Loop: switch the looped stretch on and off. ${MOD}+L puts the loop on the selected clip.`}>Loop</button>{loopAt && <span className="tb-loopnums"><label title="The bar the loop starts on (a quarter is one beat)">from<input type="number" min={1} max={song.bars} step={0.25} value={loopAt.start + 1} onChange={(e) => { const v = Number(e.target.value) - 1; if (Number.isFinite(v)) { const st = Math.min(Math.max(0, Math.round(v * 4) / 4), song.bars - 0.25); setLoopAt({ start: st, bars: Math.min(loopAt.bars, song.bars - st) }); } }} /></label><label title="The loop's length in bars (a quarter is one beat)">for<input type="number" min={0.25} max={song.bars} step={0.25} value={loopAt.bars} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) setLoopAt({ start: loopAt.start, bars: Math.min(Math.max(0.25, Math.round(v * 4) / 4), song.bars - loopAt.start) }); }} /></label></span>}
        </div>
        <div className="tb-group">
          <button className={`tb-tog${draw ? " on" : ""}`} aria-pressed={draw} onClick={() => setDraw(!draw)} title="Draw mode (B): click and drag in the piano roll to write notes, or on an automation lane to draw its line. The line keeps to the grid; hold Alt to draw freely.">✎ Draw</button>
          <button className={`tb-tog${keysOn ? " on" : ""}`} aria-pressed={keysOn} onClick={() => setKeysOn(!keysOn)} title="Computer keyboard: the letter keys A to K play the selected synth track (M)">⌨ Keys</button>
          <button onClick={undo} disabled={!studio.canUndo} title={`Undo (${MOD}+Z)`} aria-label="Undo">↶</button>
          <button onClick={redo} disabled={!studio.canRedo} title={`Redo (${mac ? "Cmd+Shift+Z" : "Ctrl+Y"})`} aria-label="Redo">↷</button>
          <button className={`tb-tog${keysList ? " on" : ""}`} aria-expanded={keysList} onClick={() => setKeysList(!keysList)} title="The keyboard shortcuts">Shortcuts</button>
          <button className="tb-tog tb-clear" onClick={() => setReverting("")} title={savedCopy ? "Throw away everything since this song was last saved and open the saved one again. You type the word confirm first." : "Nothing to go back to yet: this song has not been saved under this name (Ctrl+S)."}>Revert…</button>
          <button className="tb-tog tb-clear" onClick={() => setClearing({ what: "song", typed: "" })} title="Empty the song, or one track, to start again. You type the word confirm first.">Clear…</button>
        </div>
      </header>
      {reverting !== undefined && <div className="daw-clear" role="dialog" aria-modal="true" aria-label="Revert" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setReverting(undefined); } }}>
        <form onSubmit={(e) => { e.preventDefault(); doRevert(); }}>
          <h3>Go back to the last save</h3>
          {savedCopy ? <p>Everything changed in “{song.name.trim() || "Song"}” since you last saved it (Ctrl+S) is thrown away and the saved song is opened again. Type <b>confirm</b> to go ahead.</p> : <p>This song has never been saved under the name “{song.name.trim() || "Song"}”, so there is nothing to go back to. Save it first with Ctrl+S.</p>}
          <input type="text" autoFocus aria-label="Type confirm" placeholder="confirm" disabled={!savedCopy} value={reverting} onChange={(e) => setReverting(e.target.value)} />
          <div className="daw-clear-row"><button type="button" onClick={() => setReverting(undefined)}>Cancel</button><button type="submit" className="danger" disabled={!savedCopy || reverting.trim().toLowerCase() !== "confirm"}>Revert</button></div>
        </form>
      </div>}
      {clearing && <div className="daw-clear" role="dialog" aria-modal="true" aria-label="Clear" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setClearing(undefined); } }}>
        <form onSubmit={(e) => { e.preventDefault(); doClear(); }}>
          <h3>Clear and start again</h3>
          <label><input type="radio" name="clear-what" checked={clearing.what === "song"} onChange={() => setClearing({ ...clearing, what: "song" })} /> The whole song: every track, clip, effect and automation line. You get an empty song.</label>
          <label className={track ? "" : "off"}><input type="radio" name="clear-what" disabled={!track} checked={clearing.what === "track"} onChange={() => setClearing({ ...clearing, what: "track" })} /> Only the selected track{track ? ` (“${track.name}”)` : " (none is selected)"}: its clips and automation. Its sound and effects stay.</label>
          <p>Saved songs, clips, racks, chains and sound files are not touched. Type <b>confirm</b> to go ahead.</p>
          <input type="text" autoFocus aria-label="Type confirm" placeholder="confirm" value={clearing.typed} onChange={(e) => setClearing({ ...clearing, typed: e.target.value })} />
          <div className="daw-clear-row"><button type="button" onClick={() => setClearing(undefined)}>Cancel</button><button type="submit" className="danger" disabled={clearing.typed.trim().toLowerCase() !== "confirm"}>Clear</button></div>
        </form>
      </div>}
      {arrMenu && (() => { const m = arrMenu, t = song.tracks.find((x) => x.id === m.track), held = board.current, canPaste = !!held && held.kind !== "notes", n = targets.length;
        const rows: [string, string, boolean, () => void][] = m.where === "side"
          ? [["Duplicate track", `${MOD}+D`, song.tracks.length < MAX_TRACKS, () => { studio.mark(); act.dupTrack(m.track); }], ["Rename", `${MOD}+R`, true, () => { pick(m.track); setRenaming(m.track); }], ["Delete track", "", song.tracks.length > 1, () => { if (t && window.confirm(`Delete the track “${t.name}” and its clips?`)) { studio.mark(); change((s) => removeTrack(s, m.track)); } }]]
          : m.where === "clip"
            ? [[n > 1 ? `Cut ${n} clips` : "Cut", `${MOD}+X`, true, () => { if (act.copy()) { studio.mark(); act.del(); } }], [n > 1 ? `Copy ${n} clips` : "Copy", `${MOD}+C`, true, () => { act.copy(); }], [n > 1 ? `Duplicate ${n} clips` : "Duplicate", `${MOD}+D`, true, () => { studio.mark(); act.duplicate(); }], [n > 1 ? `Delete ${n} clips` : "Delete", "Del", true, () => { studio.mark(); act.del(); }], [n > 1 ? `Name ${n} clips` : "Rename clip", "", true, () => { const ids = targets.length ? targets : []; const first = t?.clips.find((c) => ids.includes(c.id)); const name = window.prompt("Clip name (empty for none):", first?.name ?? ""); if (name !== null && t) { studio.mark(); change((s) => setClipLook(s, t.id, ids, { name })); } }]]
            : [["Paste here", `${MOD}+V`, canPaste, () => { studio.mark(); act.paste(m.track, m.bar); }]];
        return <ul className="roll-menu" role="menu" aria-label={m.where === "side" ? "Track" : "Clips"} style={{ left: Math.min(m.x, window.innerWidth - 210), top: Math.min(m.y, window.innerHeight - 170) }} onMouseDown={(e) => e.stopPropagation()}>
          {rows.map(([name, key, on, run]) => <li key={name} role="none"><button role="menuitem" disabled={!on} onClick={() => { setArrMenu(undefined); run(); }}><span>{name}</span><kbd>{key}</kbd></button></li>)}
          {t && m.where !== "lane" && <li role="none" className="roll-menu-colors" aria-label={m.where === "side" ? "Track colour" : "Clip colour"}>{COLORS.map((c, i) => <button key={c} role="menuitem" aria-label={`Colour ${i + 1}`} style={{ background: c }} onClick={() => { setArrMenu(undefined); studio.mark(); change((s) => m.where === "side" ? setTrack(s, t.id, { color: i }) : setClipLook(s, t.id, targets, { color: i })); }} />)}<button role="menuitem" aria-label="No colour" title="Back to the usual colour" onClick={() => { setArrMenu(undefined); studio.mark(); change((s) => m.where === "side" ? { ...s, tracks: s.tracks.map((x) => { if (x.id !== t.id) return x; const { color: _c, ...rest } = x; return rest as typeof x; }) } : setClipLook(s, t.id, targets, { color: null })); }}>×</button></li>}
        </ul>; })()}
      {keysList && <div className="daw-keys"><p>These follow Ableton Live's shortcuts wherever this Studio has the same thing. Letter keys (A, S, W) are shortcuts only while the computer keyboard is off (M), as in Live. The browser keeps a few for itself and they cannot be taken over: new track ({MOD}+T), and anything that closes or opens tabs and windows.</p><dl>{KEYS.map(([k, what]) => <div key={k}><dt>{k}</dt><dd>{what}</dd></div>)}</dl></div>}

      <div className="daw-body">
        {browser && <aside className="br" aria-label="Browser">
          <div className="br-grip br-grip-w" {...brGrip("w")} /><div className="br-grip br-grip-h" {...brGrip("h")} />
          <ul className="br-cats" role="tablist" aria-label="Kinds of thing">{CATS.map((c) => <li key={c}><button role="tab" aria-selected={cat === c} className={cat === c ? "on" : ""} onClick={() => { setCat(c); remember("patchwalk.studio.cat", c); }}>{c}</button></li>)}</ul>
          <div className="br-items">
            <input type="search" className="br-find" value={find} placeholder="Search this list" aria-label="Search this list" onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setFind(""); e.stopPropagation(); }} />
            <button className={`br-fav${favOnly ? " on" : ""}`} aria-pressed={favOnly} title="Show only the rows you have starred in this list" onClick={() => setFavOnly((v) => !v)}>★ Favorites only</button>
            {cat === "Sounds" && <><p className="br-hint">Double-click a sound to put it on the selected synth track, or to add a synth track.</p><ul>{SOUNDS.map((s) => item(s.name, () => useSound(s.name, soundPatch(s.name))))}</ul>{patches.length > 0 && <><h4>Your sounds</h4><ul>{patches.map((p) => item(p.name, () => useSound(p.name, p.state)))}</ul></>}</>}
            {cat === "Drums" && <>{KITS.length > 0 && <><h4>Kits</h4><p className="br-hint">Sets of recorded drum sounds, one for each style. Double-click a kit to put it on the selected drum track.</p><ul>{KITS.map((k) => item(`${k.name} kit`, () => { void useKit(k); }, `${kitSlots(k).length} sounds: ${kitSlots(k).map(([v]) => VOICE_NAMES[v] ?? v).join(", ")}`))}</ul><h4>Single drums</h4></>}<p className="br-hint">Click a drum to hear it. Double-click to add it as a pad on the selected drum track.</p><ul>{VOICES.map((v) => item(VOICE_NAMES[v], () => usePad(v), undefined, undefined, undefined, () => transport.hitPad("", newPad("hear", v))))}</ul></>}
            {cat === "Samples" && <><input ref={sampleIn} type="file" multiple accept="audio/*,.wav,.mp3,.flac,.ogg,.aif,.aiff,.m4a" hidden onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; const to = into.current; into.current = ""; if (files.length) void upload(files, to); }} /><button className="br-up primary" onClick={() => { into.current = ""; sampleIn.current?.click(); }}>Upload sound files…</button><p className="br-hint">Your sound files. Click one to hear it. Sort them into folders with “New folder…”, the → menu on a sound, or by dragging a sound onto a folder. Double-click to add it as a pad on the selected drum track; with a synth track selected, to play it across the keys (a sampler); with an audio track selected, to put it on the timeline as a clip at the time marker. You can choose several files at once.</p><input ref={folderIn} type="file" multiple hidden {...({ webkitdirectory: "", directory: "" } as Record<string, string>)} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) void uploadFolder(files); }} /><button className="br-up" onClick={() => folderIn.current?.click()} title="Choose a folder on your computer: every sound file in it, and in the folders inside it, is taken in and sorted into folders here. Sounds you already have are not added twice.">Upload a folder…</button><button className="br-up" onClick={newFolder}>New folder…</button><button className="br-up" onClick={sortByName} title="Put every sound that is not in a folder into one named for what its name says it is (Kicks, Snares, Hats, Bass, FX and so on). Sounds already in a folder are left alone.">Sort loose sounds by name</button>{samples.length === 0 && folders.names.length === 0 ? <p className="br-none">None yet.</p> : sampleList()}</>}
            {cat === "Audio Effects" && <><p className="br-hint">Double-click an effect to add it to the end of the selected track's chain, or drag it into the chain where you want it.</p><button className="br-up" onClick={keepChain} title="Keep the selected track's effects, with their settings, to drop on any track">Save this track's chain…</button>{chains.length > 0 && <><h4>Your chains</h4><ul>{chains.map((c) => item(c.name, () => useChain(c), c.devices.map((d) => DEVICES.find((x) => x.kind === d.kind)?.name ?? d.kind).join(", "), () => { const next = chains.filter((x) => x.name !== c.name); setChains(next); storeChains(next); }))}</ul><h4>Effects</h4></>}<ul>{DEVICES.map((d) => item(d.name, () => { if (back) { const next = addDevice(back.devices, d.kind); if (next === back.devices) { setNote("A track holds eight effects at most."); return; } studio.mark(); setBackDevices(next); setNote(`Added ${d.name} to ${back.name}.`); return; } if (!track) { setNote("Select a track first."); return; } const next = addDevice(track.devices, d.kind); if (next === track.devices) { setNote("A track holds eight effects at most."); return; } studio.mark(); change((s) => setDevices(s, track.id, next)); setView("device"); setNote(`Added ${d.name} to ${track.name}.`); }, d.about, undefined, d.kind))}</ul></>}
            {cat === "MIDI Effects" && <><p className="br-hint">MIDI effects go in front of a synth and change its clips' notes. Double-click one to add it to the selected synth track.</p><ul>{NOTE_FX.map((d) => item(d.name, () => { if (!track || track.kind !== "synth") { setNote("Select a synth track first: MIDI effects change notes."); return; } const next = addDevice(track.noteFx, d.kind); if (next === track.noteFx) { setNote("A track holds eight MIDI effects at most."); return; } studio.mark(); change((s) => setNoteFx(s, track.id, next)); setView("device"); setNote(`Added ${d.name} in front of ${track.name}.`); }, d.about, undefined, d.kind))}</ul></>}
            {cat === "Clips" && <><p className="br-hint">Drum clips (breaks). Double-click one to replace the selected drum clip. Shift-click clips to select several and replace them all. Nothing else changes. The song's tempo is left alone unless nothing else is written in the song yet, or the tick box below is on.</p>{parts.length > 0 && <><h4>Your clips</h4><p className="br-hint">Drag one onto a track at the bar you want, or double-click to put it at the first empty place on the selected track.</p><ul>{parts.map((x) => item(x.name, () => usePart(`part:${x.name}`, picked.track, mark ?? 0, true), `${x.kind === "drums" ? "Drums" : "Notes"}, ${partBars(x.clips)} bar${partBars(x.clips) === 1 ? "" : "s"}${x.clips.length > 1 ? ` in ${x.clips.length} clips` : ""}, written at ${x.bpm} bpm`, () => { const next = parts.filter((y) => y.name !== x.name); setParts(next); storeParts(next); }, undefined, () => void hearIt(x), undefined, undefined, `part:${x.name}`))}</ul></>}{breaks.length > 0 && <><h4>Your breaks</h4><ul>{breaks.map((b) => item(b.name, () => useBreak(b), `${b.bars} bar${b.bars === 1 ? "" : "s"}, written at ${b.bpm} bpm: double-click replaces the selected clip, or drag it onto a track`, () => { const next = breaks.filter((x) => x.name !== b.name); setBreaks(next); storeBreaks(next); }, undefined, () => void hearIt(breakAsPart(b)), undefined, undefined, `break:${b.name}`))}</ul></>}<h4>Starting points</h4><label className="br-hint br-check"><input type="checkbox" checked={tempoToo} onChange={(e) => { setTempoToo(e.target.checked); try { localStorage.setItem("patchwalk.patterntempo.v1", e.target.checked ? "on" : "off"); } catch { /* not remembered */ } }} /> Set the song's tempo to the pattern's (everything else in the song changes speed with it)</label>{KITS.length > 0 && <label className="br-hint br-check"><input type="checkbox" checked={styleKit} onChange={(e) => { setStyleKit(e.target.checked); try { localStorage.setItem("patchwalk.stylekit.v1", e.target.checked ? "on" : "off"); } catch { /* not remembered */ } }} /> Use each style's own kit (a jungle pattern brings the jungle sounds)</label>}<ul>{[...STARTERS, ...GENRE_STARTERS, ...oldPatterns].map((s, i) => hidden(s.name) ? null : <li key={`${s.name}${i}`} className={chosen === `start:${i}` ? "chosen" : undefined}><button onClick={() => setChosen(`start:${i}`)} onDoubleClick={() => fillStyled(s)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); fillStyled(s); } }} title={`${s.bpm} bpm${s.swing ? `, swing ${s.swing}%` : ""}${s.length === 32 ? ", 2 bars" : ""}`}>{s.name}</button><button className="br-x br-hear" aria-label={`Hear ${s.name}`} title="Hear it" onClick={() => void hearIt(patternHearable(s))}>▶</button>{star(s.name)}</li>)}</ul><h4>In threes</h4><ul>{TRIPLET_STARTERS.map((s, i) => hidden(s.name) ? null : <li key={s.name} className={chosen === `three:${i}` ? "chosen" : undefined}><button onClick={() => setChosen(`three:${i}`)} onDoubleClick={() => fill(s)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); fill(s); } }} title={`${s.bpm} bpm, ${s.grid === 24 ? "six" : "three"} steps to a beat${s.length > (s.grid ?? 16) ? ", 2 bars" : ""} (double-click to load)`}>{s.name}</button><button className="br-x br-hear" aria-label={`Hear ${s.name}`} title="Hear it" onClick={() => void hearIt(patternHearable(s))}>▶</button>{star(s.name)}</li>)}</ul><p className="br-hint">Common shapes for each style, written for this page: not anyone's recorded beat.</p></>}
            {cat === "Racks" && <><p className="br-hint">Double-click a rack to put its pads on the selected drum track.</p>{racks.length === 0 ? <p className="br-none">None saved yet. Save one from a drum track's Device view.</p> : <ul>{racks.map((r) => item(r.name, () => { if (track?.kind === "drums") { change((s) => withPads(s, track.id, rackOnto(track.pads, r))); setNote(`Put the rack “${r.name}” on ${track.name}.`); } else setNote("Select a drum track first."); }, `${r.pads.length} pads`, () => { const next = racks.filter((x) => x.name !== r.name); setRacks(next); storeRacks(next); }, undefined, () => void hearSong(rackSong(r.pads), `rack:${r.name}`)))}</ul>}</>}
            {cat === "Templates" && <><p className="br-hint">A template is a song to start new songs from: your tracks, sounds, effects and returns already set up. Double-click one to open a copy of it as a new song.</p><button className="br-up" onClick={keepTemplate} title="Keep this song, as it is now, to start new songs from">Save this song as a template…</button><button className="br-up" onClick={keepDefault} title="Every new song will start as a copy of this one">Save this song as the default song</button>{hasDefault && <button className="br-up" onClick={() => { saveDefaultSong(undefined); setHasDefault(false); setNote("New songs start from the built-in empty song again."); }}>Go back to the built-in default</button>}{templates.length === 0 ? <p className="br-none">None saved yet.</p> : <ul>{templates.map((s) => item(s.name, () => { if (window.confirm(`Start a new song from the template “${s.name}”? Save this one first if you want to keep it.`)) open({ ...s, name: "New song" }); }, `${s.tracks.length} tracks, ${s.bars} bars, ${s.bpm} bpm`, () => { const next = templates.filter((x) => x.name !== s.name); setTemplates(next); storeTemplates(next); }))}</ul>}<ul>{item("New song", () => { if (window.confirm("Start a new song? Save this one first if you want to keep it.")) open(freshSong()); }, hasDefault ? "A copy of your default song" : "The built-in empty song")}</ul></>}
            {cat === "Songs" && <><p className="br-hint">Double-click a song to open it. Save the one you are working on first if you want to keep it.</p><ul>{songs.map((s) => item(s.name, () => open(s), `${s.tracks.length} tracks, ${s.bars} bars`, () => { const next = withoutSavedSong(songs, s.name); setSongs(next); storeSongs(next); }, undefined, () => { setNote("Working out the first bars… Press it again to stop."); void hearSong(songOpening(s), `song:${s.name}`); }))}{item("Stitch Glitch (demo)", () => { if (window.confirm("Open the demo song? Save this one first if you want to keep it.")) void import("../daw/demos/glitchhop.json").then((m) => { const demo = tidySong(m.default); if (demo) open(demo); }); }, "A finished 16-bar glitch-hop piece: 6 tracks, effects, automation")}{item("Deep Stitch (demo)", () => { if (window.confirm("Open the demo song? Save this one first if you want to keep it.")) void import("../daw/demos/psydub.json").then((m) => { const demo = tidySong(m.default); if (demo) open(demo); }); }, "A 32-bar psydub piece at the Studio's limits: 8 tracks, 60 effects, 26 automation lanes")}{item("Example song", () => { if (window.confirm("Open the example song? Save this one first if you want to keep it.")) open(firstSong()); })}{item("New song", () => { if (window.confirm("Start a new song? Save this one first if you want to keep it.")) open(freshSong()); }, hasDefault ? "A copy of your default song (set under Templates)" : "The built-in empty song")}</ul></>}
          </div>
        </aside>}
        <div className="daw-main">
          <div className="daw-song">
            <button className="tb-tog" onClick={act.browser} aria-pressed={browser} title={`Show or hide the browser (${MOD}+Alt+B)`}>{browser ? "◀ Browser" : "▶ Browser"}</button>
            <input type="text" value={song.name} maxLength={40} aria-label="Song name" onChange={(e) => change((s) => ({ ...s, name: e.target.value }))} />
            <button onClick={keepSong} title={`Save the song here and in the library (${MOD}+S)`}>{songs.some((s) => s.name === song.name.trim()) ? "Save over it" : "Save"}</button>
            <button onClick={() => download(songToMidi(song), song.name)} title="The whole song as one MIDI file: a track per track. It carries the notes and the tempo, not the sounds.">Download .mid</button>
            <button disabled={exporting} onClick={() => { void wavOut(); }} title="The whole song as a sound file (WAV, 16-bit, 44.1 kHz) with every track, effect and the master volume, plus a short tail for echoes. Any DAW or player opens it.">{exporting ? "Working it out…" : "Download .wav"}</button>
            <label>Length <select value={song.bars} onChange={(e) => { const bars = Number(e.target.value); if (bars > song.bars || !song.tracks.some((t) => t.clips.some((c) => c.start + c.bars > bars)) || window.confirm("Clips past the new end will be removed. Go on?")) change((s) => setSongBars(s, bars)); }}>{SONG_BARS.map((b) => <option key={b} value={b}>{b} bars</option>)}</select></label>
            <span className="daw-song-add">
              <button onClick={() => { const next = addTrack(song, "drums"); change(next); pick(next.tracks.at(-1)?.id); }} disabled={song.tracks.length >= MAX_TRACKS}>+ Drum track</button>
              <button onClick={() => { const next = addTrack(song, "synth", SOUNDS[0]!.name); change(next); pick(next.tracks.at(-1)?.id); }} disabled={song.tracks.length >= MAX_TRACKS}>+ Synth track</button>
              <button onClick={() => { const next = addTrack(song, "audio"); change(next); pick(next.tracks.at(-1)?.id); setNote("An audio track: double-click a sound under Samples in the browser to put it on the timeline."); }} disabled={song.tracks.length >= MAX_TRACKS} title="A track of sound files laid along the timeline">+ Audio track</button>
              <button onClick={() => { studio.mark(); const next = addReturn(song); change(next); setRet(next.returns.find((r) => !song.returns.some((x) => x.id === r.id))?.id); }} disabled={song.returns.length >= MAX_RETURNS} title="A return track has no clips: tracks send some of their sound to it and it comes back through its effects, so one reverb or delay can serve every track">+ Return track</button>
            </span>
          </div>
          <Arrangement song={song} peaksOf={peaksOf} lettersFree={() => keysOff.current} onOpen={setView} onJump={act.jump} mark={mark} onMarkAt={setMark} overridden={over} onEnable={enable} snap={snap} pencil={pencil} onMarker={(bar) => { const had = song.markers?.find((m) => m.bar === bar)?.name ?? ""; const name = window.prompt(had ? `Rename the marker on bar ${bar + 1}, or empty the box to remove it` : `Name this place (bar ${bar + 1}): intro, drop, break…`, had); if (name !== null) { studio.mark(); change((s) => setMarker(s, bar, name)); } }} live={live} back={back?.id} onBack={setRet} onSeek={(bar) => playFrom(bar * STEPS_PER_BAR)} onChange={change} onMark={() => studio.mark()} levelOf={(id) => transport.trackLevel(id)} masterLevel={() => { const l = transport.levels(); return Math.max(l.left, l.right) + 3; }} masterStereo={masterStereo} picked={picked} also={also} onPick={pick} onAdd={add} onPlace={(from, c, to, bar, copy) => { const made = placeClip(song, from, c, to, bar, copy); if (!made) { studio.mark(); return; }   /* a drop where it already is: the start of a length drag, its own step to undo */ studio.mark(); change(made.song); pick(made.track, made.clip); setNote(copy ? "Copied the clip." : "Moved the clip."); }} onBars={(t, c, bars) => change((s) => setClipBars(s, t, c, bars))} onDropPart={(t, bar, key) => usePart(key, t, bar, false)} onMenu={(at, t, where, bar) => setArrMenu({ ...at, track: t, where, bar })} step={step} loop={loop} brace={loopAt && loopAt.start < song.bars ? loopAt : undefined} onBrace={(b) => { setLoopAt(b); setLoopOn(true); }} renaming={renaming} />
        </div>
      </div>

      {back && detail && <div className="detail k-return">
        <div className="detail-head"><h3>{back.name}<small>{back.id === MASTER ? " · effects on everything" : " · return track"}</small></h3><span className="daw-hint">{back.id === MASTER ? "Every track and return passes through these effects, in order, just before the master volume. A limiter last in line is the usual choice." : "Tracks send sound here with their send sliders. Keep each effect giving only the effect (Dry / wet at 100), because the untouched sound is already heard from the track itself."}</span></div>
<ModRack key={back.id} id={back.id} strip={back.id === MASTER ? masterStrip(song) : song.returns.find((r) => r.id === back.id)!} mods={(back.id === MASTER ? song.masterMods : song.returns.find((r) => r.id === back.id)?.mods) ?? []} tracks={song.tracks} onMods={(next) => change((s) => setMods(s, back.id, next))} onMark={() => studio.mark()} read={(m) => transport.modNow(back.id, m)} moved={transport.moved}>
        <DeviceChain marks={(dev, param) => markOf(back.id, `d:${dev}:${param}`)} devices={back.devices} reduction={(id) => studio.transport.reduction(back.id, id)} analyser={(id) => studio.transport.analyser(back.id, id)} onChange={setBackDevices} />
        </ModRack>
        {!back.devices.length && back.id !== MASTER && <p className="daw-hint">No effects on this return track yet. Double-click one under Audio Effects in the browser.</p>}
      </div>}
      {track && <div className={`detail k-${track.kind}`} style={back || !detail ? { display: "none" } : undefined}>
        <div className="detail-head">
          <div className="detail-tabs" role="tablist" aria-label="Detail view"><button role="tab" aria-selected={view === "clip"} className={view === "clip" ? "on" : ""} onClick={() => setView("clip")} title="The clip's notes or drum steps (Shift+Tab)">Clip</button><button role="tab" aria-selected={view === "device"} className={view === "device" ? "on" : ""} onClick={() => setView("device")} title={`${track.kind === "drums" ? "The drum rack" : track.kind === "audio" ? "The track's effects" : "The synth"} (Shift+Tab)`}>Device</button></div>
          <h3>{track.name}{clip ? <small> · {placeName(clip.start)}, {lengthName(clip.bars)} long{clip.off ? " · switched off" : ""}</small> : null}</h3>
          {clip && view === "clip" && <>
            <label className="clip-bars" title={`How long the clip is, in bars (1 to ${CLIP_BARS[track.kind].at(-1)}). It can only grow into empty bars.`}>Length <select value={clip.bars} aria-label="Clip length in bars" onChange={(e) => { studio.mark(); change((s) => setClipBars(s, track.id, clip.id, Number(e.target.value))); }}>{!CLIP_BARS[track.kind].includes(clip.bars) && <option value={clip.bars}>{lengthName(clip.bars)}</option>}{CLIP_BARS[track.kind].map((b) => <option key={b} value={b}>{b} bar{b === 1 ? "" : "s"}</option>)}</select></label>
            <button onClick={() => change((s) => moveClip(s, track.id, clip.id, -1))} title="Move the clip one bar earlier" aria-label="Move clip earlier">◀</button>
            <button onClick={() => change((s) => moveClip(s, track.id, clip.id, 1))} title="Move the clip one bar later" aria-label="Move clip later">▶</button>
            <button onClick={act.duplicate} title={`Duplicate the clip into the next free place (${MOD}+D)`}>Duplicate clip</button>
            <button onClick={() => { studio.mark(); change((s) => doubleClip(s, track.id, clip.id)); }} disabled={track.kind === "audio" || !okBars(track.kind, clip.bars * 2)} title="Double the clip: twice as long, with its contents written again in the new half">Duplicate loop</button>
            <button aria-label="Go to clip automation" onClick={() => document.querySelector(".clip-lines")?.scrollIntoView({ block: "center" })} title="Lines that move this track's settings while this clip plays, and go wherever the clip goes. They are under the notes.">Automation{clip.env?.length ? ` (${clip.env.length})` : ""}</button>
            <button onClick={act.off} title="Switch the clip off or on (0)">{clip.off ? "Switch on" : "Switch off"}</button>
            {"hits" in clip && pattern && <button onClick={() => setPattern(clearAll(pattern))}>Clear</button>}
            {"hits" in clip && <label title="The grid this drum clip is written on: sixteenths, or threes (three steps to a beat, or six). Changing it moves each hit to the nearest step of the new grid. Swing only applies to sixteenths.">Grid <select value={gridOf(clip)} aria-label="Drum grid" onChange={(e) => { studio.mark(); change((s) => setClipGrid(s, track.id, clip.id, Number(e.target.value))); }}>{DRUM_GRIDS.map((g) => <option key={g.steps} value={g.steps}>{g.name}</option>)}</select></label>}
            {"notes" in clip && <button onClick={() => putNotes([], new Set())}>Clear</button>}
            {"notes" in clip && <span className="note-tools" role="group" aria-label="Note tools: they change the selected notes, or all of them when none is selected">
              <label title="The grid: what notes snap to when you write or move them, and how far an arrow key moves them">Grid <select value={grid} aria-label="Grid" onChange={(e) => setGrid(Number(e.target.value))}>{GRIDS.map((g) => <option key={g.name} value={g.steps}>{g.name}</option>)}<option value={SNAP_OFF}>Off (no snap)</option></select></label>
              <button onClick={() => tool(quantizeNotes(clip.notes, sel, grid, clip.bars * STEPS_PER_BAR, qAmount))} title={`Quantize: pull the notes' starts onto the grid (${MOD}+U)`}>Quantize</button><select value={qAmount} aria-label="Quantize amount" title="How far Quantize pulls the notes: 100% puts them exactly on the grid, less keeps some of the feel" onChange={(e) => setQAmount(Number(e.target.value))}>{[100, 90, 80, 70, 60, 50, 25].map((x) => <option key={x} value={x}>{x}%</option>)}</select>
              <button onClick={() => tool(reverseNotes(clip.notes, sel))} title="Play the notes backwards">Reverse</button>
              <button onClick={() => tool(invertNotes(clip.notes, sel))} title="Turn the notes upside down: the highest becomes the lowest">Invert</button>
              <button onClick={() => tool(scaleTime(clip.notes, sel, 0.5, clip.bars * STEPS_PER_BAR))} title="Twice as fast">÷2</button>
              <button onClick={() => tool(scaleTime(clip.notes, sel, 2, clip.bars * STEPS_PER_BAR))} title="Half as fast">×2</button>
              <button onClick={() => tool(legatoNotes(clip.notes, sel, clip.bars * STEPS_PER_BAR))} title="Stretch each note until the next one starts">Legato</button>
              <button onClick={() => tool(randomVelocity(clip.notes, sel, 20))} title="Randomize velocity: each note is played a little harder or softer, by up to 20 of 127 either way. Click again for more.">Randomize</button>
              <label title="The scale of the song: the piano roll lights the rows that belong to it, and its Scale button shows only those rows">Scale <select value={song.scale ? song.scale.root : -1} aria-label="Key note" onChange={(e) => { const root = Number(e.target.value); change((s) => (root < 0 ? (({ scale: _none, ...rest }) => rest)(s) as Song : { ...s, scale: { root, name: s.scale?.name ?? "Minor" } })); }}><option value={-1}>none</option>{["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"].map((n, i) => <option key={n} value={i}>{n}</option>)}</select></label>
              {song.scale && <select value={song.scale.name} aria-label="Scale" onChange={(e) => change((s) => ({ ...s, scale: { root: s.scale!.root, name: e.target.value } }))}>{SCALES.map((x) => <option key={x.name}>{x.name}</option>)}</select>}
            </span>}
            {track.kind !== "audio" && <button onClick={clipOut} title="Save this clip as a MIDI file that Ableton and other DAWs open">Download .mid</button>}
            <input ref={midiIn} type="file" accept=".mid,.midi,audio/midi" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void clipIn(f); }} />
            {track.kind !== "audio" && <button onClick={() => midiIn.current?.click()} title="Read a MIDI file into this clip, replacing what is in it">Bring in .mid</button>}
            {track.kind !== "audio" && <button onClick={() => keepPart(false)} title="Keep the selected clip (or all the clips you have Shift-clicked) under Clips in the browser, to drag onto a track in any song. In Ableton: drag the clip into the browser to make a Live Clip.">{also.length ? `Save these ${also.length + 1} clips…` : "Save to Your clips…"}</button>}
            {track.kind !== "audio" && track.clips.length > 1 && <button onClick={() => keepPart(true)} title="Keep every clip on this track together, as written, to drag onto a track in any song">Save all {track.clips.length} clips on this track…</button>}
            <button className="linkish" onClick={() => act.del()}>Delete clip</button>
          </>}
        </div>
        {view === "device" && track.kind === "synth" && <DeviceChain kind="note" marks={(dev, param) => markOf(track.id, `n:${dev}:${param}`)} devices={track.noteFx} onChange={(next) => change((s) => setNoteFx(s, track.id, next))} />}
        {view === "device" && <ModRack key={track.id} id={track.id} strip={track} mods={track.mods ?? []} tracks={song.tracks} onMods={(next) => change((s) => setMods(s, track.id, next))} onMark={() => studio.mark()} read={(m) => transport.modNow(track.id, m)} moved={transport.moved}><DeviceChain lead={track.kind === "synth" && track.sampler ? <SamplerPanel set={track.sampler} samples={samples} peaks={transport.peaks(track.sampler.sample)} seconds={transport.seconds(track.sampler.sample)} onChange={(next) => change((s) => setSampler(s, track.id, next))} onSynth={() => { studio.mark(); change((s) => setSampler(s, track.id, undefined)); }} /> : track.kind === "synth" ? <section className="dev inst" aria-label="Synth">
          <header><span className="dev-on on" aria-hidden="true" /><b>Synth</b></header>
          <div className="dev-body">
            <button className={`dev-open${synthOpen ? " on" : ""}`} aria-pressed={synthOpen} onClick={() => setSynthOpen(!synthOpen)} title="Show or hide the whole synth under the rack">{synthOpen ? "Close" : "Open"}</button>
            <small>This track's instrument. The keys play it whether it is open or not. To play a sound file across the keys instead, click one under Samples in the browser.</small>
          </div>
        </section> : undefined} marks={(dev, param) => markOf(track.id, `d:${dev}:${param}`)} devices={(liveTrack ?? track).devices} reduction={(id) => studio.transport.reduction(track.id, id)} analyser={(id) => studio.transport.analyser(track.id, id)} onChange={(next) => change((s) => setDevices(s, track.id, handChange(trackOf(s, track.id)?.devices ?? [], (liveTrack ?? track).devices, next)))} /></ModRack>}
        {track.kind === "synth" && engine && <TrackSynth key={`${track.id}:${nonce}`} engine={engine} patch={track.patch} bpm={song.bpm} show={view === "device" && synthOpen && !back && !track.sampler} keysOff={() => keysOff.current} onNote={(k, on, v) => { transport.samplerKey(track.id, k, on, v); onNote(k, on, v); }} onPatch={(p) => change((s) => setPatch(s, track.id, { ...p, bpm: s.bpm }))} />}
        {view === "clip" && !clip && <p className="daw-hint">No clip is selected. Double-click an empty bar of this track to add one ({MOD}+Shift+M){track.clips.length ? ", or click one of its clips" : ""}.{track.kind === "audio" ? " On an audio track, double-click a sound under Samples in the browser instead." : ""}</p>}
        {view === "clip" && clip && "notes" in clip && <>
          <PianoRoll clip={clip} grid={grid} scale={song.scale ? { root: song.scale.root, steps: (SCALES.find((x) => x.name === song.scale!.name) ?? SCALES[0]!).steps } : undefined} step={local} sel={sel} onSel={setSel} draw={draw} onNotes={(notes) => change((s) => setNotes(s, track.id, clip.id, notes))} onHear={(n) => transport.note(track.id, n)} onMenu={setRollMenu} />
          {rollMenu && <ul className="roll-menu" role="menu" aria-label="Notes" style={{ left: Math.min(rollMenu.x, window.innerWidth - 190), top: Math.min(rollMenu.y, window.innerHeight - 190) }} onMouseDown={(e) => e.stopPropagation()}>
            {([["Cut", "Ctrl+X", hasSel, () => { if (act.copy()) { studio.mark(); act.del(); } }], ["Copy", "Ctrl+C", hasSel, () => { act.copy(); }], ["Paste here", "Ctrl+V", board.current?.kind === "notes", () => act.pasteAt(rollMenu.col)], ["Duplicate", "Ctrl+D", hasSel, () => { studio.mark(); act.duplicate(); }], ["Delete", "Del", hasSel, () => { studio.mark(); act.del(); }], ["Select all", "Ctrl+A", !!notesNow?.length, () => act.all()]] as [string, string, boolean, () => void][])
              .map(([name, key, on, run]) => <li key={name} role="none"><button role="menuitem" disabled={!on} onClick={() => { setRollMenu(undefined); run(); }}><span>{name}</span><kbd>{key}</kbd></button></li>)}
          </ul>}
          <p className="daw-roll-help">{draw ? "Draw mode: click or drag to write notes, click a note to remove it." : "Drag to select notes, drag a note to move it, drag its right end for length. Double-click an empty place to add a note, double-click a note to remove it. 0 switches the selected notes off and on."} {sel.size > 0 && <b>{sel.size} selected.</b>}</p>
        </>}
        {view === "clip" && clip && "sample" in clip && <AudioClipPanel clip={clip} bpm={song.bpm} peaks={peaksOf(clip.sample)} onChange={(c) => change((s) => setAudioClip(s, track.id, clip.id, c))} onFit={async (beats) => { const made = await studio.fitSample(clip.sample, clip.label, song.bpm, samples.length, beats); studio.mark(); change((s) => setAudioClip(s, track.id, clip.id, { sample: made.id, label: made.name, seconds: (made.beats * 60) / song.bpm, offset: 0, tune: 0, beats: undefined })); }} />}
        {view === "clip" && clip && "hits" in clip && pattern && <>
          <DrumGrid pattern={pattern} onChange={setPattern} step={cellNow} onAudition={(i) => { const l = pattern.lanes[i]; if (l) transport.hitPad(track.id, l); }} open={pad} onSound={setPad} />
          <div className="daw-keep"><span className="daw-key"><span className="cell h1" /> soft <span className="cell h2" /> normal <span className="cell h3" /> accent</span><input type="text" value={saveAs} maxLength={40} placeholder="Name to save under" aria-label="Name to save a break or rack under" onChange={(e) => setSaveAs(e.target.value)} /><button onClick={keepBreak} title="Keep this clip's hits to use again in any song">Save this clip with its sounds</button></div>
        </>}
        {view === "clip" && clip && <ClipLines key={clip.id} track={track} clip={clip} local={local} pencil={pencil} snap={snap} onMark={() => studio.mark()} onEnvs={(env) => change((s) => setClipEnvs(s, track.id, clip.id, env))} overridden={(t) => over.has(overKey(track.id, t))} onEnable={(t) => enable(overKey(track.id, t))} />}
        {view === "device" && track.kind === "drums" && pattern && <>
          <DrumRack pattern={pattern} onChange={setPattern} studio={studio} trackId={track.id} picked={Math.min(pad, pattern.lanes.length - 1)} onPick={setPad} lit={padsLit} onStrike={onStrike} />
          <div className="daw-keep"><input type="text" value={saveAs} maxLength={40} placeholder="Name to save under" aria-label="Name to save a break or rack under" onChange={(e) => setSaveAs(e.target.value)} /><button onClick={keepRack} title="Keep these pads and their settings to use on any drum track">Save this rack</button><button className={swap ? "on" : ""} aria-pressed={swap} onClick={act.swap} title="Hot-Swap (Q): pick a pad, then double-click sounds under Samples to try them on it, in place. The pattern stays as written.">Hot-Swap</button></div>
        </>}
      </div>}
      <footer className="daw-status" role="status">{note || (rec ? (overdub ? "Recording: what you play is added to the selected clip." : "Recording: what you play replaces what the selected clip held.") : "Double-click an empty bar to add a clip. Click a clip to select it. Open Shortcuts for the keys.")}
        <details className="daw-missing"><summary>What is missing here</summary>
          <p>The built-in drums are made by the browser from tones and noise as they play: our own recipes, not recordings and not a model of any drum machine, and nobody has tuned them by ear yet. The synth tracks are the practice synth from the lessons. The layout and the keys follow Ableton Live's Arrangement View. Clips start and end on a beat, not anywhere; there is no Session View, audio tracks are a first version (no fades or warp markers), and the synth's own knobs do not show a mark when they are automated. A MIDI file carries notes and tempo only. Saved songs, breaks and racks, and sound files of 2 MB or under, are kept in this browser and in the site's library.</p>
        </details>
      </footer>
    </section>
  );
}
