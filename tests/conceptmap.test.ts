import { describe, expect, it } from "vitest";
import { buildMap, layout, linkPath, loadMet, metIds, noteMet, stateWords, summary, WALK_BAND, type MapWalk } from "../src/course/conceptmap";
import { CHAPTER_ORDER, CHAPTERS, LESSONS } from "../src/course/lessons/index";
import type { PlayableLesson } from "../src/course/types";

const lesson = (id: string, title: string, buildsOn: string[] = [], words = ""): PlayableLesson =>
  ({ id, title, buildsOn, outcome: words, idea: [], recap: [], steps: [] }) as unknown as PlayableLesson;
const FEW = [
  lesson("C1.1", "Wave shapes"),
  lesson("C1.2", "Detune and unison", ["C1.1"], "two voices a few cents apart beat"),
  lesson("C2.1", "Low-pass cutoff", ["C1.1"], "a filter removes the highs"),
  lesson("C2.2", "Resonance", ["C2.1", "C1.2"]),
];
const chapters = { "1": "Oscillators", "2": "Filters" }, order = ["1", "2"];
const memory = (start: Record<string, string> = {}) => {
  const data = { ...start };
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; }, data };
};

describe("the concept map", () => {
  it("starts with nothing done: lessons that build on nothing are ready, the rest are gaps", () => {
    const map = buildMap({ lessons: FEW, chapters, order, done: [] });
    expect(map.nodes.map((n) => n.state)).toEqual(["next", "gap", "gap", "gap"]);
    expect(map.counts).toMatchObject({ lessons: 4, done: 0, next: 1, walks: 0 });
    expect(map.bands.map((b) => b.name)).toEqual(["Oscillators", "Filters"]);
  });

  it("a finished lesson is done and opens what builds on it; all of them must be done", () => {
    const one = buildMap({ lessons: FEW, chapters, order, done: ["C1.1"] });
    expect(Object.fromEntries(one.nodes.map((n) => [n.id, n.state]))).toEqual({ "C1.1": "done", "C1.2": "next", "C2.1": "next", "C2.2": "gap" });
    const three = buildMap({ lessons: FEW, chapters, order, done: ["C1.1", "C1.2", "C2.1", "not-a-lesson"] });
    expect(three.nodes.find((n) => n.id === "C2.2")!.state).toBe("next");
    expect(three.counts.done).toBe(3);
  });

  it("links are the builds-on lines, and each node knows its place in its chapter", () => {
    const map = buildMap({ lessons: FEW, chapters, order, done: [] });
    expect(map.links).toEqual([
      { from: "C1.1", to: "C1.2", kind: "builds" },
      { from: "C1.1", to: "C2.1", kind: "builds" },
      { from: "C2.1", to: "C2.2", kind: "builds" },
      { from: "C1.2", to: "C2.2", kind: "builds" },
    ]);
    expect(map.nodes.find((n) => n.id === "C2.2")).toMatchObject({ chapter: "Filters", number: 2, of: 2, band: "2" });
  });

  it("a saved walkthrough is a node joined to at most two matching lessons", () => {
    const walks: MapWalk[] = [
      { id: "a", question: "how do I detune two voices for unison", title: "Detune and unison", steps: [{ body: {} }, {}] },
      { id: "b", question: "what is the weather", title: "Weather", steps: [{}, {}] },
      { id: "c", question: "low-pass cutoff", title: "Low-pass cutoff", steps: [{ body: {} }] },
    ];
    const map = buildMap({ lessons: FEW, chapters, order, done: [], walks });
    const [a, b, c] = map.nodes.filter((n) => n.kind === "walk");
    expect(a).toMatchObject({ id: "w:a", band: WALK_BAND, state: "next", read: 1, steps: 2 });
    expect(a!.from).toContain("C1.2");
    expect(a!.from.length).toBeLessThanOrEqual(2);
    expect(b).toMatchObject({ state: "gap", from: [] });
    expect(c).toMatchObject({ state: "done", from: ["C2.1"] });
    expect(map.links.filter((l) => l.kind === "walk").every((l) => l.to.startsWith("w:"))).toBe(true);
    expect(map.counts).toMatchObject({ walks: 3, walksRead: 2 });
    expect(map.bands.at(-1)!.key).toBe(WALK_BAND);
    expect(stateWords(a!)).toBe("1 of 2 steps read.");
  });

  it("remembers when each node was first met and never moves an earlier date", () => {
    const store = memory();
    const first = noteMet(["C1.1"], new Date("2026-12-01T10:00:00Z"), store);
    expect(first).toEqual({ "C1.1": "2026-12-01T10:00:00.000Z" });
    const later = noteMet(["C1.1", "w:a"], new Date("2026-12-29T10:00:00Z"), store);
    expect(later["C1.1"]).toBe("2026-12-01T10:00:00.000Z");
    expect(later["w:a"]).toBe("2026-12-29T10:00:00.000Z");
    expect(loadMet(store)).toEqual(later);
    // only ids and dates are kept
    expect(Object.keys(JSON.parse(store.data["patchwalk.map.v1"]!))).toEqual(["C1.1", "w:a"]);
    const map = buildMap({ lessons: FEW, chapters, order, done: ["C1.1"], walks: [{ id: "a", question: "q", title: "t", steps: [{ body: {} }] }], met: later, now: new Date("2026-12-30T10:00:00Z") });
    expect(map.nodes.find((n) => n.id === "C1.1")!.fresh).toBe(false);
    expect(map.nodes.find((n) => n.id === "w:a")!.fresh).toBe(true);
    expect(map.counts.fresh).toBe(1);
  });

  it("reads a damaged record as empty, and counts a walkthrough as met only once a step is read", () => {
    expect(loadMet(memory({ "patchwalk.map.v1": "[1,2]" }))).toEqual({});
    expect(loadMet(memory({ "patchwalk.map.v1": "{oops" }))).toEqual({});
    expect(loadMet(memory({ "patchwalk.map.v1": JSON.stringify({ a: "not a date", b: 4, c: "2026-12-01T00:00:00Z" }) }))).toEqual({ c: "2026-12-01T00:00:00Z" });
    expect(metIds(["C1.1"], [{ id: "a", question: "", title: "", steps: [{}] }, { id: "b", question: "", title: "", steps: [{ body: 1 }] }])).toEqual(["C1.1", "w:b"]);
  });

  it("says the counts in plain words", () => {
    expect(summary({ lessons: 130, done: 2, next: 5, walks: 0, walksRead: 0, fresh: 0 })).toBe("2 of 130 lessons done · 5 ready next · no walkthroughs yet.");
    expect(summary({ lessons: 130, done: 2, next: 5, walks: 1, walksRead: 1, fresh: 3 })).toBe("2 of 130 lessons done · 5 ready next · 1 walkthrough (1 read) · 3 added this week.");
  });

  it("lays every node out inside the picture, no two in one place", () => {
    const map = buildMap({ lessons: FEW, chapters, order, done: [], walks: [{ id: "a", question: "q", title: "t", steps: [] }] });
    const l = layout(map, 1);
    const places = map.nodes.map((n) => l.at[n.id]!);
    expect(new Set(places.map((p) => `${p.x},${p.y}`)).size).toBe(places.length);
    for (const p of places) { expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(l.width); expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(l.height); }
    expect(l.bands.map((b) => b.y)).toEqual([...l.bands.map((b) => b.y)].sort((a, b) => a - b));
    expect(linkPath({ x: 10, y: 10 }, { x: 60, y: 10 })).toMatch(/^M10 /);
    expect(linkPath({ x: 10, y: 10 }, { x: 60, y: 90 })).toMatch(/^M10 20 C/);
  });
});

describe("the map of the real course", () => {
  const map = buildMap({ lessons: LESSONS, chapters: CHAPTERS, order: CHAPTER_ORDER, done: [] });
  it("has every lesson once, in a named chapter, and at least one to start from", () => {
    expect(map.nodes.length).toBe(LESSONS.length);
    expect(new Set(map.nodes.map((n) => n.id)).size).toBe(LESSONS.length);
    expect(map.nodes.every((n) => !/^Chapter /.test(n.chapter))).toBe(true);
    expect(map.counts.next).toBeGreaterThan(0);
    expect(map.counts.done).toBe(0);
  });
  it("only links lessons that exist, and finishing everything leaves no gaps", () => {
    const ids = new Set(LESSONS.map((l) => l.id));
    expect(map.links.every((l) => ids.has(l.from) && ids.has(l.to))).toBe(true);
    const all = buildMap({ lessons: LESSONS, chapters: CHAPTERS, order: CHAPTER_ORDER, done: LESSONS.map((l) => l.id) });
    expect(all.nodes.every((n) => n.state === "done")).toBe(true);
  });
  it("shows no lesson codes in what the learner reads", () => {
    for (const n of map.nodes) expect(`${n.title} ${n.chapter} ${stateWords(n)}`).not.toMatch(/\bC[0-9A-Z]+\.[0-9A-Z]+\b/);
  });
});
