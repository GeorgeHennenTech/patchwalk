// The concept map: every practice lesson as a node, joined to the lessons it builds on, plus the walkthroughs
// saved in this browser. It starts nearly empty and fills in as lessons are finished and walkthroughs read;
// what has not been touched stays grey. Code decides everything here: nothing is asked of the guide.
import { relatedLessons } from "./related";
import type { PlayableLesson } from "./types";

/** done: finished. next: not finished, but everything it builds on is. gap: not reached yet. */
export type NodeState = "done" | "next" | "gap";

export interface MapNode {
  /** A lesson's id, or "w:" and a walkthrough's id. Never shown to the learner. */
  id: string;
  kind: "lesson" | "walk";
  title: string;
  /** The chapter's key (a band of the map); walkthroughs share the band WALK_BAND. */
  band: string;
  /** The chapter's name as the learner sees it. */
  chapter: string;
  /** Its number within the chapter, from 1. */
  number: number;
  /** How many lessons the chapter has. */
  of: number;
  state: NodeState;
  /** Ids of the nodes this one hangs from: the lessons a lesson builds on, or the lessons a walkthrough matches. */
  from: string[];
  /** Walkthroughs only: steps read, and steps in all. */
  read?: number;
  steps?: number;
  /** When it was first met (finished, or first read), as an ISO date, if it has been. */
  met?: string;
  /** Met within the last week. */
  fresh: boolean;
}
export interface MapLink { from: string; to: string; kind: "builds" | "walk" }
export interface ConceptMap {
  nodes: MapNode[];
  links: MapLink[];
  /** Bands in the order they are drawn, each with its name. */
  bands: { key: string; name: string }[];
  counts: { lessons: number; done: number; next: number; walks: number; walksRead: number; fresh: number };
}

/** What the map needs to know of a saved walkthrough (a `Walk` from src/guide/walk.ts fits). */
export interface MapWalk { id: string; question: string; title: string; steps: { body?: unknown }[] }

export const WALK_BAND = "walks";
export const WALK_BAND_NAME = "Your walkthroughs";
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** The chapter key inside a lesson id ("C5M.3" is chapter "5M"). */
const chapterKey = (id: string) => id.slice(1, id.indexOf("."));

// ---- when each node was first met -------------------------------------------------------------------------
const KEY = "patchwalk.map.v1";
/** Node id to the ISO date it was first met. Ids and dates only. */
export type Met = Record<string, string>;
type Store = Pick<Storage, "getItem" | "setItem">;

export function loadMet(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Met {
  try {
    const raw = JSON.parse(storage?.getItem(KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string" && !Number.isNaN(Date.parse(v as string)))) as Met;
  } catch {
    return {};
  }
}
/** The ids met so far: finished lessons, and walkthroughs with a step read. */
export function metIds(done: readonly string[], walks: readonly MapWalk[]): string[] {
  return [...done, ...walks.filter((w) => w.steps.some((s) => s.body)).map((w) => `w:${w.id}`)];
}
/** Add today's date for anything met that has no date yet. Earlier dates are never changed. Returns the record. */
export function noteMet(ids: readonly string[], now = new Date(), storage: Store | undefined = globalThis.localStorage): Met {
  const met = loadMet(storage);
  let changed = false;
  for (const id of ids) if (!met[id]) { met[id] = now.toISOString(); changed = true; }
  if (changed) try { storage?.setItem(KEY, JSON.stringify(met)); } catch { /* not kept: the map still draws */ }
  return met;
}

// ---- the map ----------------------------------------------------------------------------------------------
export interface MapInput {
  lessons: readonly PlayableLesson[];
  /** Chapter key to name, and the order chapters are listed in. */
  chapters: Record<string, string>;
  order: readonly string[];
  /** Ids of finished lessons. */
  done: readonly string[];
  walks?: readonly MapWalk[];
  met?: Met;
  now?: Date;
}

export function buildMap({ lessons, chapters, order, done, walks = [], met = {}, now = new Date() }: MapInput): ConceptMap {
  const known = new Set(lessons.map((l) => l.id)), finished = new Set(done.filter((id) => known.has(id)));
  const fresh = (id: string) => { const at = met[id]; return !!at && now.getTime() - Date.parse(at) < WEEK; };
  // chapters in their listed order, then any chapter the list forgot, so no lesson is ever left off the map
  const keys = [...order.filter((k) => lessons.some((l) => chapterKey(l.id) === k)), ...new Set(lessons.map((l) => chapterKey(l.id)).filter((k) => !order.includes(k)))];
  const nodes: MapNode[] = [], links: MapLink[] = [];
  for (const key of keys) {
    const mates = lessons.filter((l) => chapterKey(l.id) === key);
    mates.forEach((l, i) => {
      const from = l.buildsOn.filter((b) => known.has(b) && b !== l.id);
      const state: NodeState = finished.has(l.id) ? "done" : from.every((b) => finished.has(b)) ? "next" : "gap";
      nodes.push({ id: l.id, kind: "lesson", title: l.title, band: key, chapter: chapters[key] ?? `Chapter ${key}`, number: i + 1, of: mates.length, state, from, ...(met[l.id] ? { met: met[l.id] } : {}), fresh: fresh(l.id) });
      for (const b of from) links.push({ from: b, to: l.id, kind: "builds" });
    });
  }
  walks.forEach((w, i) => {
    const id = `w:${w.id}`, read = w.steps.filter((s) => s.body).length;
    // the same matcher the guide uses to offer lessons under an answer: at most two lessons whose subject fits
    const from = relatedLessons(`${w.title} ${w.question}`, lessons as PlayableLesson[], 2).map((l) => l.id);
    const state: NodeState = w.steps.length > 0 && read === w.steps.length ? "done" : read > 0 ? "next" : "gap";
    nodes.push({ id, kind: "walk", title: w.title || w.question, band: WALK_BAND, chapter: WALK_BAND_NAME, number: i + 1, of: walks.length, state, from, read, steps: w.steps.length, ...(met[id] ? { met: met[id] } : {}), fresh: fresh(id) });
    for (const b of from) links.push({ from: b, to: id, kind: "walk" });
  });
  const lessonNodes = nodes.filter((n) => n.kind === "lesson"), walkNodes = nodes.filter((n) => n.kind === "walk");
  return {
    nodes, links,
    bands: [...keys.map((key) => ({ key, name: chapters[key] ?? `Chapter ${key}` })), ...(walkNodes.length ? [{ key: WALK_BAND, name: WALK_BAND_NAME }] : [])],
    counts: {
      lessons: lessonNodes.length,
      done: lessonNodes.filter((n) => n.state === "done").length,
      next: lessonNodes.filter((n) => n.state === "next").length,
      walks: walkNodes.length,
      walksRead: walkNodes.filter((n) => (n.read ?? 0) > 0).length,
      fresh: nodes.filter((n) => n.fresh).length,
    },
  };
}

/** The line of plain words above the map. */
export function summary(c: ConceptMap["counts"]): string {
  const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const parts = [`${c.done} of ${s(c.lessons, "lesson")} done`, `${c.next} ready next`, c.walks ? `${s(c.walks, "walkthrough")} (${c.walksRead} read)` : "no walkthroughs yet"];
  if (c.fresh) parts.push(`${c.fresh} added this week`);
  return `${parts.join(" · ")}.`;
}

/** What a node's state means, in words. */
export function stateWords(n: MapNode): string {
  if (n.kind === "walk") return n.read === n.steps && n.steps ? "Read all the way through." : n.read ? `${n.read} of ${n.steps} steps read.` : "Saved, not read yet.";
  return n.state === "done" ? "Finished." : n.state === "next" ? "Ready: everything it builds on is done." : "Not reached yet: it builds on lessons still to do.";
}

// ---- where each node is drawn -----------------------------------------------------------------------------
export interface Layout {
  width: number;
  height: number;
  /** Centre of every node, by id. */
  at: Record<string, { x: number; y: number }>;
  /** Each band's name and the top and height of its strip. */
  bands: { key: string; name: string; y: number; height: number }[];
}
export const BOX = { w: 30, h: 20, gapX: 8, gapY: 10, label: 150, pad: 10 };

/** One band per chapter, top to bottom; a chapter's lessons run left to right and wrap after `perRow`. */
export function layout(map: ConceptMap, perRow = 18): Layout {
  const at: Layout["at"] = {}, bands: Layout["bands"] = [];
  let y = 0;
  for (const band of map.bands) {
    const mates = map.nodes.filter((n) => n.band === band.key), rows = Math.max(1, Math.ceil(mates.length / perRow));
    const height = rows * BOX.h + (rows - 1) * BOX.gapY + 2 * BOX.pad;
    mates.forEach((n, i) => {
      at[n.id] = { x: BOX.label + (i % perRow) * (BOX.w + BOX.gapX) + BOX.w / 2, y: y + BOX.pad + Math.floor(i / perRow) * (BOX.h + BOX.gapY) + BOX.h / 2 };
    });
    bands.push({ ...band, y, height });
    y += height;
  }
  return { width: BOX.label + perRow * (BOX.w + BOX.gapX) + BOX.pad, height: y, at, bands };
}

/** A curved line between two nodes: bowed upward inside a band, an S-curve between bands. */
export function linkPath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  if (Math.abs(a.y - b.y) < 1) {
    const lift = Math.min(BOX.h * 0.9, 6 + Math.abs(b.x - a.x) * 0.12), top = a.y - BOX.h / 2;
    return `M${a.x} ${top} C${a.x} ${top - lift} ${b.x} ${top - lift} ${b.x} ${top}`;
  }
  const down = b.y > a.y, ya = a.y + (down ? BOX.h / 2 : -BOX.h / 2), yb = b.y + (down ? -BOX.h / 2 : BOX.h / 2), mid = (ya + yb) / 2;
  return `M${a.x} ${ya} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${yb}`;
}
