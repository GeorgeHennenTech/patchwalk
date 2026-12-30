import { describe, expect, it } from "vitest";
import { cleanTry } from "../src/library/tryit";
import { cleanCards, cleanPlan, labelBlocks, withPref, type PlanModel } from "../src/library/walk";
import { layout, askNotes } from "../src/library/answer";
import { synthCatalogue, TRY_SPECS } from "../src/synth/catalogue";
import { INITIAL } from "../src/synth/params";
import { clean } from "../src/synth/patches";
import { afterAnswer, addCards, dueCards, mergeCards, loadCards } from "../src/guide/cards";
import { vague, loadPrefs, savePrefs } from "../src/guide/prefs";
import { nextQuestions } from "../src/ui/Walkthrough";

const fresh = INITIAL as unknown as Record<string, unknown>;
const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("try it here: what the guide names is checked before it is loaded", () => {
  const raw = { fits: true, reason: "", title: "A closing filter", note: 45, listen: "The top goes away.",
    start: [{ id: "filterOn", value: "on" }, { id: "cutoff", value: "8000" }],
    target: [{ id: "cutoff", value: "400 Hz" }, { id: "resonance", value: "999" }, { id: "filterType", value: "LOW" }, { id: "madeUp", value: "3" }, { id: "shape", value: "banana" }, { id: "constructor", value: "1" }],
    mistake: [{ id: "resonance", value: "100" }], mistakeNote: "It whistles.", push: [{ id: "cutoff", value: "20" }, { id: "resonance", value: "0" }], pushNote: "Nothing is left." };
  const set = cleanTry(raw, TRY_SPECS, fresh);
  it("keeps real settings, pulls numbers into range, matches choices whatever their capitals", () => {
    expect(set.fits).toBe(true);
    expect(set.target).toEqual({ cutoff: 400, resonance: TRY_SPECS.resonance!.max, filterType: "low" });
    expect(set.order).toEqual(["cutoff", "resonance", "filterType"]);
    expect(set.start).toEqual({ filterOn: true, cutoff: 8000 });
  });
  it("drops and counts what the synth does not have", () => { expect(set.dropped).toBe(3); });
  it("keeps one pushed setting and the mistake", () => { expect(set.push?.settings).toEqual({ cutoff: 20 }); expect(set.mistake?.settings).toEqual({ resonance: 100 }); });
  it("gives settings the synth can load unchanged", () => { const s = clean({ ...INITIAL, ...set.start, ...set.target }); expect(s.cutoff).toBe(400); expect(s.filterOn).toBe(true); });
  it("says so when nothing fits, and survives rubbish", () => {
    expect(cleanTry({ fits: true, target: [] }, TRY_SPECS, fresh).fits).toBe(false);
    expect(cleanTry(null, TRY_SPECS, fresh).fits).toBe(false);
    expect(cleanTry({ fits: false, reason: "It is about mixing." }, TRY_SPECS, fresh).reason).toBe("It is about mixing.");
  });
  it("a start that already holds the target is not a start", () => {
    expect(cleanTry({ fits: true, start: [{ id: "cutoff", value: "400" }], target: [{ id: "cutoff", value: "400" }] }, TRY_SPECS, fresh).start).toEqual({});
  });
  it("the catalogue names every setting once and fits in a request", () => {
    const c = synthCatalogue();
    expect(c.length).toBeLessThan(40000);
    expect(c).toContain("cutoff | Filter:");
    expect(c).not.toMatch(/Macro/);
  });
});

describe("walkthrough upgrades", () => {
  const plan: PlanModel = { covered: true, why: "  It lets you   shape a note's start. ", title: "A pluck", tool: "both", steps: [{ title: "What a pluck is", find: "pluck decay", kind: "idea" }, { title: "The envelope", find: "envelope", kind: "idea" }, { title: "Do it", find: "envelope serum", kind: "recipe" }] };
  it("keeps the why line, tidied", () => { expect(cleanPlan("how do I make a pluck", plan).why).toBe("It lets you shape a note's start."); });
  it("narrows a plan for both tools to the learner's own, and only then", () => {
    const p = cleanPlan("q q q", plan);
    expect(withPref(p, "serum").tool).toBe("serum");
    expect(withPref(p, "both").tool).toBe("both");
    expect(withPref({ ...p, tool: "ableton" }, "serum").tool).toBe("ableton");
  });
  it("labels a common-mistakes paragraph and does not flag it for lacking a source", () => {
    const b = labelBlocks([{ text: "DO: Set it.\n\nRECIPE: 1. Turn it.\n\nMISTAKES: Turning it too far: it whistles.", sources: [] }]);
    expect(b.map((x) => x.kind)).toEqual(["do", "recipe", "mistake"]);
    expect(b[2]!.unsourced).toBeUndefined();
  });
  it("cleans flashcards: no duplicates, no empties, steps in range", () => {
    const c = cleanCards({ cards: [{ front: "What does cutoff do?", back: "Sets where the filter starts.", step: 9 }, { front: "what does cutoff do?", back: "x", step: 1 }, { front: "", back: "y", step: 1 }] }, 3);
    expect(c).toEqual([{ front: "What does cutoff do?", back: "Sets where the filter starts.", step: 3 }]);
  });
  it("offers three next questions, the other tool among them", () => {
    const q = nextQuestions({ question: "x", title: "A pluck in Serum 2.", tool: "serum" });
    expect(q).toHaveLength(3); expect(q[1]).toContain("Ableton Live");
  });
});

describe("answers", () => {
  it("lifts common mistakes out of the answer", () => {
    const l = layout([{ text: "Short answer: Turn it down.\n\nDo this.\n\nCommon mistakes: turning the wrong knob.", sources: [] }]);
    expect(l.mistakes?.parts[0]!.text).toBe("Turning the wrong knob.");
    expect(l.paragraphs).toHaveLength(1);
  });
  it("tells the model the goal and the style only when set", () => {
    expect(askNotes({})).toBe("");
    expect(askNotes({ goal: 'a "wobble" bass', style: "shorter" })).toMatch(/four sentences[\s\S]*a 'wobble' bass/);
  });
});

describe("asking back, prefs and flashcards", () => {
  it("a bare topic is vague; a real question is not", () => {
    expect(vague("resonance")).toHaveLength(4);
    expect(vague("the filter")?.[0]).toBe("What is filter, and what does it do to a sound?");
    expect(vague("how do filters work")).toBeUndefined();
    expect(vague("what is resonance in a low-pass filter")).toBeUndefined();
  });
  it("keeps the goal and tools", () => {
    const s = store();
    savePrefs({ goal: "  a wobble bass ", tools: "serum" }, s);
    expect(loadPrefs(s)).toEqual({ goal: "a wobble bass", tools: "serum", notesShut: false });
  });
  it("a known card moves away, an unknown one comes straight back, and copies merge by newest", () => {
    const s = store(), now = new Date("2026-12-30T00:00:00Z");
    const cards = addCards({ id: "w1", title: "A pluck" }, [{ front: "Q one here", back: "A", step: 1 }], now, s);
    expect(addCards({ id: "w1", title: "A pluck" }, [{ front: "Q one here", back: "A", step: 1 }], now, s)).toHaveLength(1);
    const knew = afterAnswer(cards[0]!, true, now);
    expect(knew.box).toBe(1); expect(dueCards([knew], now)).toHaveLength(0);
    expect(dueCards([afterAnswer(knew, false, now)], now)).toHaveLength(1);
    expect(mergeCards(cards, [{ ...knew, seen: "2027-01-01T00:00:00Z" }])[0]!.box).toBe(1);
    expect(loadCards(s)).toHaveLength(1);
  });
});

import { FX_FRESH, FX_TRY_SPECS, fxCatalogue, fxCompare, fxDevices, fxKinds, fxValueOf } from "../src/daw/trycat";
import { tidyDevices } from "../src/daw/devices";

describe("try it here: the Studio's effects", () => {
  const specs = { ...FX_TRY_SPECS }, fresh = { ...FX_FRESH };
  it("lists every setting once, with a fresh value of the right kind", () => {
    const lines = fxCatalogue().split("\n"), ids = lines.map((l) => l.split(" | ")[0]!);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(Object.keys(FX_TRY_SPECS));
    expect(ids.some((id) => id.endsWith(":side") || id.startsWith("fx:spectrum") || id.startsWith("fx:tuner"))).toBe(false);
    for (const id of ids) { const s = FX_TRY_SPECS[id]!, was = FX_FRESH[id]; expect(typeof was).toBe(s.kind === "toggle" ? "boolean" : s.kind === "choice" ? "string" : "number"); }
    expect(fxCatalogue().length).toBeLessThan(60000);
  });
  it("checks effect settings like any other: unknown dropped, numbers held, menus by name", () => {
    const set = cleanTry({ fits: true, title: "x", note: 60, start: [], target: [{ id: "fx:comp:threshold", value: "-500" }, { id: "fx:sat:curve", value: "fold" }, { id: "fx:utility:mono", value: "on" }, { id: "fx:made:up", value: "1" }, { id: "fx:sat:curve2", value: "Fold" }] }, specs, fresh);
    expect(set.target).toEqual({ "fx:comp:threshold": -60, "fx:sat:curve": "Fold", "fx:utility:mono": true });
    expect(set.dropped).toBe(2);
  });
  it("builds a safe chain: every device of the step is there, on only where the step has it on", () => {
    const kinds = fxKinds(["cutoff", "fx:comp:threshold", "fx:sat:curve", "fx:comp:ratio", "fx:nope:x"]);
    expect(kinds).toEqual(["comp", "sat"]);
    const chain = fxDevices(kinds, { "fx:comp:threshold": -30, "fx:sat:curve": "Fold" }, new Set(["sat"]));
    expect(chain.map((d) => [d.kind, d.on])).toEqual([["comp", false], ["sat", true]]);
    expect(chain[0]!.p.threshold).toBe(-30);
    expect(fxValueOf("fx:sat:curve", chain)).toBe("Fold");
    expect(tidyDevices(chain)).toEqual(chain);
  });
  it("judges a knob by how far along its travel it is, and a switched-off device as not there", () => {
    const on = fxDevices(["comp"], { "fx:comp:threshold": -30 }, new Set(["comp"]));
    expect(fxCompare("fx:comp:threshold", on, -30)).toBe("match");
    expect(fxCompare("fx:comp:threshold", on, -29)).toBe("match");
    expect(fxCompare("fx:comp:threshold", on, -10)).toBe("too low");
    expect(fxCompare("fx:comp:threshold", on, -50)).toBe("too high");
    expect(fxCompare("fx:comp:threshold", fxDevices(["comp"], { "fx:comp:threshold": -30 }, new Set()), -30)).toBe("different");
  });
});
