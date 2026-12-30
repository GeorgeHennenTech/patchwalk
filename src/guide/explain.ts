// "Explain this": what a right-clicked thing is called, where it sits, and the question to ask the guide
// about it. Pure: it only reads the element it is given and its ancestors, so it is tested with stand-in
// elements. Only the name, the place and the question ever leave the page; never who is signed in.

export interface Target {
  /** What the thing is called, under 80 characters, with readouts taken off. */
  label: string;
  /** Where it sits, in words: "the Filter panel of the practice synth". */
  where: string;
  question: string;
  /** What the guide is told the learner is looking at. Its first line is the search topic. */
  context: string;
}

const MAX_LABEL = 80, MIN_PICK = 3, MAX_PICK = 200, MAX_CLIMB = 6;

const tagOf = (el: Element) => (el.tagName ?? "").toUpperCase();
const attr = (el: Element, name: string) => el.getAttribute?.(name) ?? undefined;
const classes = (el: Element) => (attr(el, "class") ?? "").split(/\s+/).filter(Boolean);
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** The words inside an element, leaving out controls, readouts and pictures that sit inside it. */
function wordsIn(el: Element): string {
  let out = "";
  for (const n of Array.from(el.childNodes ?? [])) {
    if (n.nodeType === 3) out += n.textContent ?? "";
    else if (n.nodeType === 1) {
      const c = n as Element;
      if (["SELECT", "INPUT", "TEXTAREA", "OUTPUT", "SVG", "CANVAS", "IMG", "KBD", "SUP"].includes(tagOf(c)) || attr(c, "aria-hidden") === "true") continue;
      out += ` ${wordsIn(c)} `;
    }
  }
  return tidy(out);
}

const UNIT = "dB|Hz|kHz|ms|s|%|st|ct|bpm|semitones?|cents?|bars?|beats?|steps?|voices?";
/** A name made fit to show and send: one line, no readout on the end, not too long. */
export function cleanLabel(raw: string, fromLabel = false): string {
  let s = tidy(raw);
  // a long description names the thing before its first colon or full stop
  if (s.length > MAX_LABEL) s = s.split(/: |\. /)[0]!.trim();
  s = s.replace(/\s*:\s*(on|off)$/i, "");
  if (fromLabel) s = s.replace(/\s+(on|off)$/i, "");
  // a value with its unit, or a bare value after a colon, is a readout
  s = s.replace(new RegExp(`[\\s:·,(]+[-+−]?\\d+(?:[.,]\\d+)?\\s*(?:${UNIT})\\)?$`, "i"), "").replace(/\s*:\s*[-+−]?\d+(?:[.,]\d+)?$/, "").replace(/[\s:·,]+$/, "");
  if (s.length > MAX_LABEL) s = `${s.slice(0, MAX_LABEL - 1).replace(/\s+\S*$/, "")}…`;
  return s;
}
/** A name is usable when it has at least two letters: "◀" and "×" say nothing. */
const usable = (s: string) => (s.match(/\p{L}/gu)?.length ?? 0) >= 2;

const OWN_TEXT_TAGS = ["BUTTON", "SUMMARY", "LABEL", "H1", "H2", "H3", "H4", "H5", "H6", "TH", "LEGEND", "DT"];
const OWN_TEXT_ROLES = ["tab", "button", "menuitem", "option", "switch", "checkbox", "radio"];
const FIELDS = ["INPUT", "SELECT", "TEXTAREA"];
/** Text boxes keep the browser's own menu (paste, spelling); so do links and pictures. */
function leftAlone(el: Element): boolean {
  const tag = tagOf(el);
  if (tag === "TEXTAREA" || tag === "A" || tag === "IMG" || tag === "VIDEO" || tag === "AUDIO") return true;
  if (attr(el, "contenteditable") === "" || attr(el, "contenteditable") === "true") return true;
  return tag === "INPUT" && !["range", "checkbox", "radio", "button"].includes((attr(el, "type") ?? "text").toLowerCase());
}
/** Places where nothing is explained: our own menu and panel, the account panel, and anything marked off. */
const OFF_CLASSES = ["explain-menu", "explain-panel", "players", "account-gate"];
const shutOut = (el: Element) => attr(el, "data-explain") === "off" || classes(el).some((c) => OFF_CLASSES.includes(c));

function labelledBy(el: Element): string | undefined {
  const ids = attr(el, "aria-labelledby");
  if (!ids) return undefined;
  const text = tidy(ids.split(/\s+/).map((id) => { const t = el.ownerDocument?.getElementById?.(id); return t ? wordsIn(t) : ""; }).join(" "));
  return text || undefined;
}
function labelOfField(el: Element): string | undefined {
  const own = (el as HTMLInputElement).labels;
  if (own?.length) return wordsIn(own[0]!);
  for (let p = el.parentElement; p; p = p.parentElement) if (tagOf(p) === "LABEL") return wordsIn(p);
  return undefined;
}
/** The name this one element gives itself, if any. */
function nameOf(el: Element): string | undefined {
  const tag = tagOf(el), tries: (string | undefined)[] = [attr(el, "data-explain"), attr(el, "aria-label"), labelledBy(el)];
  if (FIELDS.includes(tag)) tries.push(labelOfField(el));
  const own = OWN_TEXT_TAGS.includes(tag) || OWN_TEXT_ROLES.includes(attr(el, "role") ?? "");
  if (own) tries.push(wordsIn(el));
  const title = attr(el, "title");
  if (title) tries.push(title.split(/: |\. /)[0]);
  for (const t of tries) {
    if (!t) continue;
    const s = cleanLabel(t, tag === "LABEL" || FIELDS.includes(tag));
    if (usable(s)) return s;
  }
  return undefined;
}

const REGION_TAGS = ["SECTION", "ARTICLE", "ASIDE", "FORM", "FIELDSET", "DIALOG", "DETAILS", "MAIN", "NAV"];
const REGION_ROLES = ["region", "group", "dialog", "tabpanel", "radiogroup", "tablist"];
const HEADINGS = ["H2", "H3", "H4", "H5", "LEGEND", "SUMMARY"];
const isRegion = (el: Element) => REGION_TAGS.includes(tagOf(el)) || REGION_ROLES.includes(attr(el, "role") ?? "");
/** What a region is called: its own label, or the heading at its top. */
function regionName(el: Element): string | undefined {
  const tries: (string | undefined)[] = [attr(el, "aria-label"), labelledBy(el)];
  for (const c of Array.from(el.children ?? [])) {
    if (HEADINGS.includes(tagOf(c))) { tries.push(wordsIn(c)); break; }
    if (tagOf(c) === "HEADER") { const h = Array.from(c.children ?? []).find((x) => [...HEADINGS, "B", "STRONG"].includes(tagOf(x))); if (h) tries.push(wordsIn(h)); break; }
  }
  for (const t of tries) { if (!t) continue; const s = cleanLabel(t); if (usable(s)) return s; }
  return undefined;
}

/** The part of the app an element is in. */
function areaOf(el: Element, given?: string): string {
  for (let p: Element | null = el; p; p = p.parentElement) {
    const c = classes(p);
    if (c.includes("wted-panel")) return "the wavetable editor";
    if (c.includes("synth")) return "the practice synth";
    if (c.includes("daw2")) return "the Studio";
  }
  let tab = given;
  if (tab === undefined) {
    const on = el.ownerDocument?.querySelector?.('[role="tablist"][aria-label="Mode"] [aria-selected="true"]');
    tab = on ? wordsIn(on) : "";
  }
  tab = cleanLabel(tab);
  return usable(tab) ? `the ${tab} tab` : "this app";
}

/**
 * What was right-clicked, as a question for the guide. Selected words (3 to 200 characters) are the thing;
 * otherwise the nearest element with a name of its own. Nothing with a name gives undefined, and then the
 * browser's own menu must be left to appear. `area` names the open tab when the caller already knows it.
 */
export function describeTarget(el: Element, selection: string, area?: string): Target | undefined {
  for (let p: Element | null = el; p; p = p.parentElement) if (shutOut(p)) return undefined;
  if (leftAlone(el)) return undefined;
  const picked = tidy(selection);
  let label: string | undefined, from = el;
  const selected = picked.length >= MIN_PICK && picked.length <= MAX_PICK && usable(picked);
  if (selected) label = picked.length > MAX_LABEL ? `${picked.slice(0, MAX_LABEL - 1).replace(/\s+\S*$/, "")}…` : picked;
  else {
    let p: Element | null = el;
    for (let i = 0; p && i < MAX_CLIMB; i++, p = p.parentElement) {
      if (leftAlone(p)) return undefined;
      const tag = tagOf(p);
      // a whole panel or page is not "this": stop at the first one that is not itself a control group
      if (i > 0 && REGION_TAGS.includes(tag)) break;
      if (tag === "BODY" || tag === "HTML") break;
      label = nameOf(p);
      if (label) { from = p; break; }
    }
  }
  if (!label) return undefined;
  const place = areaOf(el, area);
  let region: string | undefined;
  for (let p = selected ? el : from.parentElement; p; p = p.parentElement) {
    if (!isRegion(p)) continue;
    const name = regionName(p);
    // a region named like the thing itself, or like the tab it fills, adds nothing
    if (name && name.toLowerCase() !== label.toLowerCase() && name !== "Mode" && place !== `the ${name} tab`) { region = name; break; }
  }
  const where = region ? `the ${region} panel of ${place}` : place;
  const question = `What does "${label}" ${selected ? "mean" : "do"}, in ${where}?`;
  const context = [
    `${label}${region ? ` (${region})` : ""}`,
    `The learner right-clicked ${selected ? "these words" : "this control"} in ${where} of Patchwalk, an app that teaches synthesis with its own practice synth and its own small DAW (the Studio).`,
    "Explain what it is and what it is for. The app's own control may differ from a product's control of the same name: say so where the documents are about a product.",
  ].join("\n");
  return { label, where, question, context };
}
