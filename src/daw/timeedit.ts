// Editing time itself, as in Live's Edit menu (Live 11 manual, pp. 125-127): insert silence, delete time,
// duplicate time. A stretch of the song is cut out or pushed along, and everything in it goes with it:
// clips (cut where the stretch begins and ends), automation, and named places. Plain data; no sound.
import { SONG_BARS, snapBar, splitClip, type Clip, type Song, type Track } from "./song";
import { MAX_LANES, MAX_POINTS, valueAt, type AutoLane } from "./automation";
import { freeId } from "./drums";

const S = 16; // steps in a bar

/** A stretch of the song, in bars. */
export interface Span { start: number; bars: number }

/** Cut every clip that crosses `bar` into two there, so time can be edited cleanly at that place. */
export function cutAt(s: Song, bar: number): Song {
  let out = s;
  for (const t of s.tracks) for (const c of t.clips) if (bar > c.start + 1e-9 && bar < c.start + c.bars - 1e-9) { const made = splitClip(out, t.id, c.id, bar); if (made) out = made.song; }
  return out;
}

const shiftLanes = (lanes: AutoLane[] | undefined, from: number, by: number, room: number): AutoLane[] | undefined =>
  lanes?.map((l) => ({ ...l, points: l.points.map((p) => (p.at >= from ? { ...p, at: p.at + by } : p)).filter((p) => p.at >= 0 && p.at <= room) }));

/** Take steps [from, from + n) out of each lane; whatever the lane read just after the gap it reads from the gap on. */
const cutLanes = (lanes: AutoLane[] | undefined, from: number, n: number): AutoLane[] | undefined =>
  lanes?.map((l) => {
    if (!l.points.length) return l;
    const after = valueAt(l.points, from + n), before = l.points.filter((p) => p.at < from), later = l.points.filter((p) => p.at >= from + n).map((p) => ({ ...p, at: p.at - n }));
    const join = after !== undefined && !later.some((p) => p.at === from) && (before.length > 0 || later.length > 0) && l.points.some((p) => p.at >= from) ? [{ at: from, v: after }] : [];
    return { ...l, points: [...before, ...join, ...later] };
  });

const withLanes = (s: Song, f: (l: AutoLane[] | undefined) => AutoLane[] | undefined): Song => ({
  ...s,
  tracks: s.tracks.map((t) => ({ ...t, auto: f(t.auto) ?? [] }) as Track),
  returns: s.returns.map((r) => (r.auto ? { ...r, auto: f(r.auto) } : r)),
  ...(s.masterAuto ? { masterAuto: f(s.masterAuto) } : {}),
});

/** The shortest song length that holds `bars`, or undefined when even the longest does not. */
const lengthFor = (bars: number): number | undefined => SONG_BARS.find((b) => b >= bars - 1e-9);
const lastEnd = (s: Song) => Math.max(0, ...s.tracks.flatMap((t) => t.clips.map((c) => c.start + c.bars)));

const noRoom = `There is no room: a song is ${SONG_BARS.at(-1)} bars at most, and the clips would run past its end.`;
/** The song made long enough for `n` more bars put in at `at`, or undefined when no length is. */
function roomFor(s: Song, at: number, n: number): Song | undefined {
  const later = s.tracks.some((t) => t.clips.some((c) => c.start + c.bars > at + 1e-9));
  const bars = lengthFor(Math.max(s.bars, at + n, later ? lastEnd(s) + n : 0));
  return bars === undefined ? undefined : bars === s.bars ? s : { ...s, bars };
}

/** Insert silence: `span.bars` of empty time at `span.start`; what was there and after moves later. The song grows to fit when it can. */
export function insertTime(s: Song, span: Span): { song: Song } | { why: string } {
  const at = snapBar(span.start), n = snapBar(span.bars);
  if (n <= 0 || at < 0 || at >= s.bars) return { why: "Choose a stretch of the song first." };
  let out = cutAt(s, at);
  out = { ...out, tracks: out.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.start >= at - 1e-9 ? { ...c, start: c.start + n } : c)) }) as Track) };
  const bars = lengthFor(Math.max(s.bars, lastEnd(out)));
  if (bars === undefined) return { why: noRoom };
  out = withLanes({ ...out, bars }, (l) => shiftLanes(l, at * S, n * S, bars * S));
  if (out.markers) out = { ...out, markers: out.markers.map((m) => (m.bar >= at ? { ...m, bar: m.bar + n } : m)).filter((m) => m.bar < bars) };
  return { song: out };
}

/** Delete time: take the stretch out of the song; what came after closes up the gap. The song keeps its length. */
export function deleteTime(s: Song, span: Span): Song {
  const at = snapBar(span.start), n = Math.min(snapBar(span.bars), s.bars - at);
  if (n <= 0 || at < 0) return s;
  let out = cutAt(cutAt(s, at), at + n);
  out = { ...out, tracks: out.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.start < at - 1e-9 || c.start >= at + n - 1e-9).map((c) => (c.start >= at + n - 1e-9 ? { ...c, start: c.start - n } : c)) }) as Track) };
  out = withLanes(out, (l) => cutLanes(l, at * S, n * S));
  if (out.markers) { const markers = out.markers.filter((m) => m.bar < at || m.bar >= at + n).map((m) => (m.bar >= at + n ? { ...m, bar: m.bar - n } : m)); out = markers.length ? { ...out, markers } : (({ markers: _gone, ...rest }) => rest)(out); }
  return out;
}

/** Duplicate time: a copy of the stretch, clips and automation and all, goes straight after it; what followed moves later. */
export function duplicateTime(s: Song, span: Span): { song: Song } | { why: string } {
  const at = snapBar(span.start), n = Math.min(snapBar(span.bars), s.bars - at);
  if (n <= 0 || at < 0) return { why: "Choose a stretch of the song first." };
  const room = roomFor(s, at + n, n);
  if (!room) return { why: noRoom };
  const edged = cutAt(cutAt(room, at), at + n);
  const made = insertTime(edged, { start: at + n, bars: n });
  if ("why" in made) return made;
  let out = made.song;
  // the copies: every clip that lies inside the stretch, written again one stretch later
  out = { ...out, tracks: out.tracks.map((t) => {
    const inside = t.clips.filter((c) => c.start >= at - 1e-9 && c.start + c.bars <= at + n + 1e-9), taken = t.clips.map((c) => c.id), copies: Clip[] = [];
    for (const c of inside) { const id = freeId([...taken, ...copies.map((x) => x.id)], "c"); copies.push({ ...c, id, start: c.start + n }); }
    return copies.length ? ({ ...t, clips: [...t.clips, ...copies] } as Track) : t;
  }) };
  const copyLane = (l: AutoLane[] | undefined) => l?.map((lane) => {
    const inside = lane.points.filter((p) => p.at >= at * S && p.at < (at + n) * S);
    return inside.length ? { ...lane, points: [...lane.points.filter((p) => !(p.at >= (at + n) * S && p.at < (at + 2 * n) * S)), ...inside.map((p) => ({ ...p, at: p.at + n * S }))].sort((a, b) => a.at - b.at) } : lane;
  });
  out = withLanes(out, copyLane);
  return { song: out };
}

/** Halve or double a loop's length from its start, kept between one beat and the end of the song. */
export function resizeLoop(loop: Span, songBars: number, factor: 0.5 | 2): Span {
  const bars = Math.min(Math.max(0.25, snapBar(loop.bars * factor)), songBars - loop.start);
  return { start: loop.start, bars: bars > 0 ? bars : loop.bars };
}

/** A stretch of time taken out of a song: what each track played and how its automation moved, counted from the stretch's start. */
export interface TimeCopy { bars: number; clips: Record<string, Clip[]>; /** by track or return id, or "master" */ lanes: Record<string, AutoLane[]> }

/** What the stretch holds, for pasting later. */
export function copyTime(s: Song, span: Span): TimeCopy | undefined {
  const at = snapBar(span.start), n = Math.min(snapBar(span.bars), s.bars - at);
  if (n <= 0 || at < 0) return undefined;
  const cut = cutAt(cutAt(s, at), at + n), clips: TimeCopy["clips"] = {}, lanes: TimeCopy["lanes"] = {};
  const take = (id: string, from: AutoLane[] | undefined) => {
    const got = (from ?? []).map((l) => ({ ...l, points: l.points.filter((p) => p.at >= at * S && p.at < (at + n) * S).map((p) => ({ ...p, at: p.at - at * S })) })).filter((l) => l.points.length);
    if (got.length) lanes[id] = got;
  };
  for (const t of cut.tracks) {
    const inside = (t.clips as Clip[]).filter((c) => c.start >= at - 1e-9 && c.start + c.bars <= at + n + 1e-9);
    if (inside.length) clips[t.id] = inside.map((c) => ({ ...c, start: c.start - at }));
    take(t.id, t.auto);
  }
  for (const r of cut.returns) take(r.id, r.auto);
  take("master", cut.masterAuto);
  return { bars: n, clips, lanes };
}

/** Paste time: the stretch goes in at `bar` and what was there moves later. A track that has gone since is left out. */
export function pasteTime(s: Song, copy: TimeCopy, bar: number): { song: Song } | { why: string } {
  const at = snapBar(bar), room = roomFor(s, at, copy.bars);
  if (!room) return { why: noRoom };
  const made = insertTime(room, { start: at, bars: copy.bars });
  if ("why" in made) return made;
  const lay = (id: string, have: AutoLane[] | undefined): AutoLane[] | undefined => {
    const got = copy.lanes[id]; if (!got) return have;
    const out = [...(have ?? [])];
    for (const l of got) {
      const points = l.points.map((p) => ({ ...p, at: p.at + at * S })), i = out.findIndex((x) => x.target === l.target);
      if (i >= 0) out[i] = { ...out[i]!, points: [...out[i]!.points, ...points].sort((a, b) => a.at - b.at).slice(0, MAX_POINTS) };
      else if (out.length < MAX_LANES) out.push({ ...l, points });
    }
    return out;
  };
  const song = made.song, master = lay("master", song.masterAuto);
  return { song: {
    ...song,
    tracks: song.tracks.map((t) => {
      const ids = t.clips.map((c) => c.id), put = (copy.clips[t.id] ?? []).filter((c) => ("hits" in c ? "drums" : "notes" in c ? "synth" : "audio") === t.kind).map((c) => { const id = freeId(ids, "c"); ids.push(id); return { ...c, id, start: c.start + at }; });
      return { ...t, clips: [...t.clips, ...put], auto: lay(t.id, t.auto) ?? [] } as Track;
    }),
    returns: song.returns.map((r) => { const auto = lay(r.id, r.auto); return auto ? { ...r, auto } : r; }),
    ...(master ? { masterAuto: master } : {}),
  } };
}
