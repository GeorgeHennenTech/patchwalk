// "Try it here": a step of a walkthrough turned into settings for the practice synth. The guide only NAMES
// settings from the catalogue it is sent and gives each a value; code checks every one against the synth's
// own list (a knob inside its range, a choice that is on its list) before anything is loaded, and drops what
// does not hold up. The guide never writes code, and nothing it returns is trusted as it stands.
//
// The catalogue is passed in, so this file knows nothing about the synth and can be used by the server too.
// Server files use ".js" import suffixes.
import { z } from "zod";

export const MAX_CATALOGUE = 90000;
export const MAX_TRY_SETTINGS = 24;

const Pair = z.object({ id: z.string().describe("a setting's id, exactly as in the catalogue"), value: z.string().describe("its value: a number as digits, or one of the setting's listed choices") });
/** What the model returns. Every field is always present; unused ones are left empty. */
export const TryModelSchema = z.object({
  fits: z.boolean().describe("false if this step is not something a synthesizer's settings can show (then leave the rest empty)"),
  reason: z.string().describe("when fits is false: one sentence on why. Otherwise empty"),
  title: z.string().describe("a short name for the sound or change, under eight words"),
  start: z.array(Pair).describe("settings that differ from a fresh synth BEFORE the learner does the step: the starting point"),
  target: z.array(Pair).describe("the settings the step asks the learner to make, in the order to make them"),
  note: z.number().describe("the MIDI note to play, 36 to 84; 57 if the step does not say"),
  listen: z.string().describe("one sentence: what to listen for when it is right"),
  mistake: z.array(Pair).describe("the common wrong setting for this step, as changes from the target; empty if there is no well-known one"),
  mistakeNote: z.string().describe("one sentence: what the mistake sounds like and why people make it; empty if no mistake"),
  push: z.array(Pair).describe("ONE setting from the target pushed too far, to hear why the recommended value is where it is; empty if pushing nothing would teach anything"),
  pushNote: z.string().describe("one sentence: what goes wrong when it is pushed; empty if no push"),
});
export type TryModel = z.infer<typeof TryModelSchema>;

export const TRY_SYSTEM = `You turn one step of a walkthrough into settings for a practice synthesizer in a private app that teaches sound synthesis to a beginner. You are given the step as it was written and a catalogue of every setting the synthesizer has: its id, its name, the panel it is on, and its range or its choices.

Rules:
- Use only ids from the catalogue, spelled exactly. A value is a number inside the setting's range, or one of its listed choices. Never invent a setting.
- "start" is the sound before the learner does the step (only what differs from a fresh synth: one plain saw, filter off, nothing connected). "target" is what the step asks them to change, in order. Keep both short: only what the step is about. At most ${MAX_TRY_SETTINGS} settings in each.
- The practice synthesizer is not Serum 2 or Ableton Live. If the step is about a control of one of those, use the practice synth's nearest equivalent from the catalogue. If there is no equivalent, or the step is not about making or changing one sound with a synthesizer or an effect (mixing a whole track, arranging, a menu command, a loudspeaker), set fits to false and say why in one sentence.
- Ids that begin "fx:" are the Studio's effects, which are separate devices placed after the synthesizer (the catalogue says which Ableton Live device each one is like). Naming any setting of an effect puts that effect on the sound: in "start" it is already on before the step, in "target" the learner switches it on and sets it. Use them when the step is about an effect or a device after the instrument (a compressor, an EQ, a delay, a saturator and so on); name only the settings the step is about, and at most three effects. If the catalogue has no "fx:" ids, there are no such devices.
- A filter must be switched on to be heard, an oscillator must be switched on to be heard, and a source (an envelope, an LFO) does nothing until it has a destination and an amount: include those settings when the step relies on them.
- "mistake" and "push" are optional. Give a mistake only when there is a genuinely common one for this step. Give a push only when hearing the setting go too far explains why the step's value is sensible. Leave them empty otherwise.
- Say nothing about what a sound does to a listener's body or mind, and nothing about how any artist works.`;

/** The part of a setting's description the checking needs. */
export interface TrySpec { kind: "range" | "choice" | "toggle" | "menu"; min?: number; max?: number; choices?: readonly string[] }
export type Settings = Record<string, number | string | boolean>;
/** A step's settings after checking: safe to load. */
export interface TrySet {
  fits: boolean; reason: string; title: string; note: number; listen: string;
  start: Settings; target: Settings; /** Target ids in the order to make them. */ order: string[];
  mistake?: { settings: Settings; note: string };
  push?: { settings: Settings; note: string };
  /** How many settings the guide named that were dropped because the synth has no such setting or value. */
  dropped: number;
  remembered?: boolean;
}

const tidy = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * Check what the guide returned against the synth's own settings. `specs` describes every setting and
 * `fresh` is a new synth (the kind of each value is taken from it). Anything unknown, out of kind, or not
 * on a setting's list is dropped and counted; a number outside its range is pulled inside it.
 */
export function cleanTry(raw: unknown, specs: Record<string, TrySpec | undefined>, fresh: Record<string, unknown>): TrySet {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<TryModel>;
  let dropped = 0;
  const read = (pairs: unknown): { settings: Settings; order: string[] } => {
    const settings: Settings = {}, order: string[] = [];
    for (const p of Array.isArray(pairs) ? pairs.slice(0, MAX_TRY_SETTINGS) : []) {
      const id = typeof p?.id === "string" ? p.id.trim() : "", text = typeof p?.value === "string" ? p.value.trim() : typeof p?.value === "number" ? String(p.value) : "";
      const spec = Object.prototype.hasOwnProperty.call(specs, id) ? specs[id] : undefined, was = Object.prototype.hasOwnProperty.call(fresh, id) ? fresh[id] : undefined;
      if (!spec || was === undefined || was === null || text === "") { dropped++; continue; }
      let value: number | string | boolean | undefined;
      if (typeof was === "number") {
        const n = Number(text.replace(/[^\d.eE+-]/g, ""));
        if (Number.isFinite(n) && /\d/.test(text)) value = Math.min(spec.max ?? n, Math.max(spec.min ?? n, n));
      } else if (typeof was === "boolean") {
        if (/^(on|true|yes)$/i.test(text)) value = true; else if (/^(off|false|no)$/i.test(text)) value = false;
      } else if (typeof was === "string") {
        const hit = spec.choices?.find((c) => c.toLowerCase() === text.toLowerCase());
        if (hit !== undefined) value = hit;
      }
      if (value === undefined) { dropped++; continue; }
      if (!(id in settings)) order.push(id);
      settings[id] = value;
    }
    return { settings, order };
  };
  const start = read(r.start), target = read(r.target), mistake = read(r.mistake), push = read(r.push);
  // a starting point may not already hold what the step asks for: the step would have nothing to do
  for (const id of target.order) if (start.settings[id] === target.settings[id]) delete start.settings[id];
  const fits = r.fits === true && target.order.length > 0;
  const note = typeof r.note === "number" && Number.isFinite(r.note) ? Math.round(Math.min(84, Math.max(36, r.note))) : 57;
  const one = Object.keys(push.settings).slice(0, 1);
  return {
    fits, reason: fits ? "" : tidy(r.reason, 300) || "The guide found nothing in this step to set on the practice synth.",
    title: tidy(r.title, 80) || "Try it", note, listen: tidy(r.listen, 300),
    start: fits ? start.settings : {}, target: fits ? target.settings : {}, order: fits ? target.order : [],
    ...(fits && mistake.order.length ? { mistake: { settings: mistake.settings, note: tidy(r.mistakeNote, 300) } } : {}),
    ...(fits && one.length ? { push: { settings: { [one[0]!]: push.settings[one[0]!]! }, note: tidy(r.pushNote, 300) } } : {}),
    dropped,
  };
}
