import { describe, expect, it } from "vitest";
import { sortWalks, type Walk } from "../src/guide/walk";

const walk = (id: string, title: string, tool: Walk["tool"], done: number, steps: number, savedAt: string, threads = 0): Walk => ({
  id, title, question: `how do I ${title}`, tool, at: 0, savedAt,
  steps: Array.from({ length: steps }, (_, i) => ({ title: `s${i}`, find: "", kind: "idea" as const, ...(i < done ? { done: true } : {}) })) as Walk["steps"],
  ...(threads ? { threads: Array.from({ length: threads }, (_, i) => ({ id: `t${i}`, step: 0, quote: "q", turns: [], colour: 0 })) } : {}),
});
const W = [
  walk("a", "Sidechain a bass", "ableton", 4, 4, "2026-12-01T00:00:00Z"),
  walk("b", "Assign an LFO", "serum", 1, 4, "2026-12-05T00:00:00Z", 2),
  walk("c", "automate tempo", "ableton", 0, 3, "2026-12-03T00:00:00Z"),
];

describe("saved walkthroughs, sorted and searched", () => {
  it("orders by date, name, tool, what is left, and side questions", () => {
    expect(sortWalks(W, "recent").map((w) => w.id)).toEqual(["b", "c", "a"]);
    expect(sortWalks(W, "title").map((w) => w.id)).toEqual(["b", "c", "a"]);
    expect(sortWalks(W, "tool").map((w) => w.id)).toEqual(["c", "a", "b"]);
    expect(sortWalks(W, "left").map((w) => w.id)).toEqual(["c", "b", "a"]);
    expect(sortWalks(W, "threads").map((w) => w.id)[0]).toBe("b");
  });
  it("keeps only the ones with every word typed, and leaves the list it was given alone", () => {
    expect(sortWalks(W, "recent", "bass side").map((w) => w.id)).toEqual(["a"]);
    expect(sortWalks(W, "recent", "ABLETON").map((w) => w.id)).toEqual(["c", "a"]);
    expect(sortWalks(W, "recent", "nothing like this")).toEqual([]);
    expect(W.map((w) => w.id)).toEqual(["a", "b", "c"]);
  });
});
