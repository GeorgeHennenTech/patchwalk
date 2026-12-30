import { describe, expect, it } from "vitest";
import { cleanLabel, describeTarget } from "../src/guide/explain";

// Stand-in elements: just what describeTarget reads (there is no browser in these tests).
interface Fake { nodeType: 1; tagName: string; attrs: Record<string, string>; childNodes: (Fake | Text3)[]; children: Fake[]; parentElement: Fake | null; getAttribute(n: string): string | null; textContent: string; ownerDocument: { getElementById(id: string): Fake | null; querySelector(): Fake | null } }
interface Text3 { nodeType: 3; textContent: string }
const byId = new Map<string, Fake>();
let activeTab: Fake | null = null;
const doc = { getElementById: (id: string) => byId.get(id) ?? null, querySelector: () => activeTab };
function h(tag: string, attrs: Record<string, string> = {}, ...kids: (Fake | string)[]): Fake {
  const el: Fake = {
    nodeType: 1, tagName: tag.toUpperCase(), attrs, childNodes: [], children: [], parentElement: null, ownerDocument: doc,
    getAttribute: (n) => attrs[n] ?? null,
    get textContent() { return this.childNodes.map((c) => c.textContent).join(""); },
  };
  for (const k of kids) {
    if (typeof k === "string") el.childNodes.push({ nodeType: 3, textContent: k });
    else { k.parentElement = el; el.childNodes.push(k); el.children.push(k); }
  }
  if (attrs.id) byId.set(attrs.id, el);
  return el;
}
const ask = (el: Fake, selection = "", area?: string) => describeTarget(el as unknown as Element, selection, area);

describe("explain this: naming what was right-clicked", () => {
  it("names a knob from inside its picture, and says which panel of the synth it is in", () => {
    const path = h("path");
    const knob = h("div", { role: "slider", "aria-label": "Resonance", title: "Resonance: drag up or down." }, h("svg", { "aria-hidden": "true" }, path), h("span", {}, "RES"), h("output", {}, "35%"));
    h("div", { class: "synth whole" }, h("section", { class: "mod mod-filter", "aria-label": "Filter" }, h("div", { class: "knobs" }, knob)));
    const t = ask(path)!;
    expect(t.label).toBe("Resonance");
    expect(t.where).toBe("the Filter panel of the practice synth");
    expect(t.question).toBe('What does "Resonance" do, in the Filter panel of the practice synth?');
    expect(t.context.split("\n")[0]).toBe("Resonance (Filter)");
  });
  it("uses selected words when there are 3 to 200 characters of them", () => {
    const p = h("p", {}, "The filter self-oscillates at high resonance.");
    h("section", { class: "panel" }, h("h2", {}, "Ask the guide"), p);
    const t = ask(p, "  self-oscillates ", "Ask the guide")!;
    expect(t.label).toBe("self-oscillates");
    expect(t.question).toBe('What does "self-oscillates" mean, in the Ask the guide tab?');
    expect(ask(p, "ab", "Lessons")).toBeUndefined(); // too short, and a paragraph has no name
    expect(ask(p, "x".repeat(201), "Lessons")).toBeUndefined();
  });
  it("reads a label for a form control, without the menu's options or an on/off readout", () => {
    const select = h("select", {}, h("option", {}, "Low-pass"), h("option", {}, "High-pass"));
    h("div", { class: "daw2" }, h("section", { "aria-label": "Auto filter" }, h("label", {}, h("span", {}, "Type"), select)));
    expect(ask(select)).toMatchObject({ label: "Type", where: "the Auto filter panel of the Studio" });
    const box = h("input", { type: "checkbox" });
    h("label", { class: "mod-head" }, box, h("span", {}, "Filter"), h("em", {}, "on"));
    expect(ask(box, "", "Lessons")!.label).toBe("Filter");
  });
  it("follows aria-labelledby, a button's own words, a tab, a title and data-explain", () => {
    h("span", { id: "cap1" }, "Level meter");
    expect(ask(h("canvas", { "aria-labelledby": "cap1" }), "", "Lessons")!.label).toBe("Level meter");
    expect(ask(h("button", {}, "Show the whole synth"), "", "Lessons")).toMatchObject({ label: "Show the whole synth", where: "the Lessons tab" });
    expect(ask(h("div", { role: "tab" }, "LFO 1"), "", "Lessons")!.label).toBe("LFO 1");
    expect(ask(h("i", { title: "Hold: keep the note sounding. Click again to let go." }), "", "Lessons")!.label).toBe("Hold");
    expect(ask(h("span", {}, h("b", { "data-explain": "Unison detune" }, "DET")).children[0]!, "", "Lessons")!.label).toBe("Unison detune");
  });
  it("finds the open tab by itself when it is not told", () => {
    activeTab = h("button", { role: "tab", "aria-selected": "true" }, "Rhythm");
    expect(ask(h("button", {}, "Tap along"))!.where).toBe("the Rhythm tab");
    activeTab = null;
    expect(ask(h("button", {}, "Tap along"))!.where).toBe("this app");
  });
  it("gives nothing when there is no name, so the browser's menu appears", () => {
    const span = h("span", {}, "some words");
    h("section", { "aria-label": "Filter" }, h("div", {}, h("p", {}, span)));
    expect(ask(span, "", "Lessons")).toBeUndefined(); // a panel is not "this"
    expect(ask(h("button", {}, "×"), "", "Lessons")).toBeUndefined();
    expect(ask(h("button", { "aria-label": "◀" }, "◀"), "", "Lessons")).toBeUndefined();
  });
  it("leaves text boxes, links and pictures to the browser, and never reads the account panel", () => {
    expect(ask(h("input", { type: "text", "aria-label": "Your question" }), "", "Ask the guide")).toBeUndefined();
    expect(ask(h("input", { "aria-label": "Macro 1 name" }), "", "Lessons")).toBeUndefined();
    expect(ask(h("textarea", { "aria-label": "Formula" }), "", "Lessons")).toBeUndefined();
    const inLink = h("b", {}, "a page");
    h("a", { href: "/x", title: "Open the page" }, inLink);
    expect(ask(inLink, "", "Lessons")).toBeUndefined();
    const mine = h("button", {}, "Change my password");
    h("section", { class: "players open", "aria-label": "Account" }, mine);
    expect(ask(mine, "someone@example.com", "Lessons")).toBeUndefined();
    const off = h("button", {}, "Private thing");
    h("div", { "data-explain": "off" }, off);
    expect(ask(off, "", "Lessons")).toBeUndefined();
    expect(ask(h("input", { type: "range", "aria-label": "Tempo" }), "", "Rhythm")!.label).toBe("Tempo");
  });
  it("keeps labels short and takes readouts off", () => {
    expect(cleanLabel("Cutoff: 1200 Hz")).toBe("Cutoff");
    expect(cleanLabel("Level -12.0 dB")).toBe("Level");
    expect(cleanLabel("Skin: on")).toBe("Skin");
    expect(cleanLabel("Mix 50%")).toBe("Mix");
    expect(cleanLabel("LFO 1")).toBe("LFO 1");
    expect(cleanLabel("Macro 2")).toBe("Macro 2");
    expect(cleanLabel("Note 60")).toBe("Note 60");
    expect(cleanLabel("  Osc   A\n level ")).toBe("Osc A level");
    expect(cleanLabel("Eight-band EQ: level against frequency, 20 Hz to 20 kHz, 18 dB up and down. Drag the dots.")).toBe("Eight-band EQ");
    const long = cleanLabel("word ".repeat(40));
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("…")).toBe(true);
    const t = ask(h("p", {}, "x"), "many words ".repeat(12), "Lessons")!;
    expect(t.label.length).toBeLessThanOrEqual(80);
    expect(t.question).toContain("mean");
  });
  it("sends only the name, the place and the question", () => {
    const t = ask(h("button", {}, "Quantize"), "", "Studio")!;
    expect(Object.keys(t).sort()).toEqual(["context", "label", "question", "where"]);
    expect(t.context).not.toMatch(/@/);
  });
});
