// "Try it here": a walkthrough step done on the practice synth. The guide named the settings; code checked
// each one (library/tryit.ts) before this component ever sees them. The synth starts where the step starts,
// the learner makes the step's changes (or has them made), and the step ticks itself once every setting is
// there and a note has been played. From the same settings: a before and after switch, the common mistake,
// the setting pushed too far, a match-by-ear round, and saving the sound.
import { useEffect, useMemo, useRef, useState } from "react";
import { allMatch, compareToTarget, type MatchVerdict } from "../course/match";
import type { Panel, PlayableLesson } from "../course/types";
import type { TrySet } from "../library/tryit";
import { groupOf, settingName, settingText } from "../synth/catalogue";
import { routes } from "../synth/mod";
import { INITIAL, type Group, type SynthState } from "../synth/params";
import { clean, savePatch } from "../synth/patches";
import { useSynth } from "../synth/useSynth";
import { SynthPanel } from "./PlayView";

type Mode = "mine" | "before" | "after" | "mistake" | "push";
const STUB: PlayableLesson = { id: "try", title: "Try it here", buildsOn: [], minutes: 0, outcome: "", idea: [], cardIds: [], steps: [], recap: [] };

/** The stages a sound passes through, and what moves them: the ones a step touches are lit. */
const PATH: { name: string; groups: Group[] }[] = [
  { name: "Oscillators", groups: ["Oscillator A", "Unison", "Oscillator B", "Oscillator C", "Sub", "Noise"] },
  { name: "Filter", groups: ["Filter", "Filter 2"] },
  { name: "Level", groups: ["Envelope 1", "Master"] },
  { name: "Effects", groups: ["Distortion", "EQ", "Compressor", "Chorus", "Flanger", "Phaser", "Delay", "Reverb"] },
];
const MOVERS: { name: string; groups: Group[]; onto: number }[] = [
  { name: "Envelope 2", groups: ["Envelope 2"], onto: 1 }, { name: "LFOs", groups: ["LFO 1", "LFO 2", "LFO 3"], onto: 1 },
  { name: "Keys and wheel", groups: ["Velocity", "Mod wheel", "Key position", "Voicing"], onto: 0 },
];
export function SignalPath({ ids }: { ids: string[] }) {
  const lit = new Set(ids.map(groupOf)), on = (g: Group[]) => g.some((x) => lit.has(x));
  return (
    <svg className="try-path" viewBox="0 0 560 96" role="img" aria-label={`Where this step acts: ${[...PATH, ...MOVERS].filter((p) => on(p.groups)).map((p) => p.name).join(", ") || "nowhere"}`}>
      {PATH.map((p, i) => (
        <g key={p.name} className={on(p.groups) ? "lit" : ""}>
          <rect x={8 + i * 138} y={8} width={112} height={30} rx={6} />
          <text x={64 + i * 138} y={28} textAnchor="middle">{p.name}</text>
          {i < PATH.length - 1 && <path d={`M${120 + i * 138} 23 h26`} className="wire" />}
        </g>
      ))}
      {MOVERS.map((m, i) => (
        <g key={m.name} className={`mover${on(m.groups) ? " lit" : ""}`}>
          <rect x={8 + i * 150} y={60} width={124} height={28} rx={14} />
          <text x={70 + i * 150} y={79} textAnchor="middle">{m.name}</text>
          <path d={`M${70 + i * 150} 60 L${64 + m.onto * 138} 38`} className="wire" />
        </g>
      ))}
    </svg>
  );
}

const VERDICT: Record<MatchVerdict, string> = { match: "matches", "too low": "too low", "too high": "too high", different: "different" };

export function TryIt({ set, stepTitle, doText, last, done, onDone }: { set: TrySet; stepTitle: string; doText: string; /** the walkthrough's last step: offer the match-by-ear round */ last: boolean; done: boolean; onDone: () => void }) {
  const synth = useSynth();
  const [open, setOpen] = useState(false), [full, setFull] = useState(false);
  const [mode, setMode] = useState<Mode>("mine");
  const [extra, setExtra] = useState<Panel[]>([]);
  const [ear, setEar] = useState(false), [verdicts, setVerdicts] = useState<Record<string, MatchVerdict>>();
  const [name, setName] = useState(set.title), [saved, setSaved] = useState<string>();
  const mine = useRef<SynthState | null>(null);
  const ticked = useRef(done);

  const states = useMemo(() => {
    const before = clean({ ...INITIAL, ...set.start }), after = clean({ ...before, ...set.target });
    return { before, after, mistake: set.mistake ? clean({ ...after, ...set.mistake.settings }) : undefined, push: set.push ? clean({ ...after, ...set.push.settings }) : undefined };
  }, [set]);
  const keys = set.order as (keyof SynthState)[];
  const live = compareToTarget(synth.state, states.after, keys), there = allMatch(live);

  // the step ticks itself: every setting is where the step asks, and a note has sounded with them there
  useEffect(() => {
    if (!open || ear || mode !== "mine" || ticked.current) return;
    if (there && synth.held.length > 0) { ticked.current = true; onDone(); }
  }, [open, ear, mode, there, synth.held.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!full) return; const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [full]);

  const seconds = (s: SynthState) => (routes(s).some((r) => r.source.kind === "lfo") ? 2.8 : 1.5);
  const hear = async (s: SynthState) => { await synth.start(); synth.engine.current?.auditionPatch(s, set.note, seconds(s)); };
  const begin = () => { synth.reset(states.before); mine.current = null; setMode("mine"); setOpen(true); };
  /** Switch what is on the synth without stopping a held note. The learner's own settings are kept and come back on "Mine". */
  const choose = (m: Mode) => {
    if (mode === "mine") mine.current = synth.state;
    const to = m === "mine" ? mine.current ?? states.before : m === "before" ? states.before : m === "after" ? states.after : m === "mistake" ? states.mistake : states.push;
    if (!to) return;
    synth.beginStep(to); setMode(m);
  };
  const startEar = () => { synth.reset(states.before); mine.current = null; setMode("mine"); setVerdicts(undefined); setEar(true); };
  const show: Panel[] = [...keys, "keyboard", "hold", ...(keys.some((k) => groupOf(k)?.startsWith("Filter")) ? ["curve" as Panel] : []), ...(keys.some((k) => groupOf(k) === "Envelope 1") ? ["envelope" as Panel] : []), ...(keys.some((k) => groupOf(k) === "Envelope 2") ? ["envelope2" as Panel] : []), ...(keys.some((k) => (groupOf(k) ?? "").startsWith("Oscillator") || groupOf(k) === "Unison") ? ["scope" as Panel] : [])];

  if (!set.fits) return <p className="note try-none">Nothing to try on the practice synth for this step: {set.reason}</p>;
  return (
    <section className={`try${full ? " try-full" : ""}`} aria-label="Try it here">
      <header className="try-head">
        <strong>Try it here: {set.title}</strong>
        <span className="muted"> on the practice synth. The settings are the guide’s, checked by the app; the practice synth is not Serum 2 or Ableton Live.</span>
      </header>
      <SignalPath ids={[...Object.keys(set.start), ...set.order]} />
      {full && <p className="try-do"><b>{stepTitle}.</b> {doText}</p>}
      {!ear && (
        <ol className="try-list">
          {keys.map((k) => (
            <li key={k} className={open && live[k] === "match" ? "had" : ""}>
              {open && live[k] === "match" ? "✓ " : ""}{settingName(k)} → <b>{settingText(k, states.after[k] as number | string | boolean)}</b>
              {open && mode === "mine" && live[k] !== "match" && <span className="muted"> (now {settingText(k, synth.state[k] as number | string | boolean)})</span>}
            </li>
          ))}
        </ol>
      )}
      {set.listen && !ear && <p className="try-listen"><b>Listen for:</b> {set.listen}</p>}
      <p className="try-row">
        <button onClick={() => void hear(states.before)}>▶ Before</button>
        <button onClick={() => void hear(states.after)}>▶ After</button>
        {states.mistake && <button onClick={() => void hear(states.mistake!)}>▶ The common mistake</button>}
        {states.push && <button onClick={() => void hear(states.push!)}>▶ Pushed too far</button>}
        {!open && <button className="primary" onClick={begin}>Open the instrument</button>}
        {open && <button onClick={() => setFull((v) => !v)} aria-pressed={full}>{full ? "Back to the step" : "Instrument only"}</button>}
        {open && <button onClick={() => { setOpen(false); setFull(false); setEar(false); }}>Close the instrument</button>}
      </p>
      {set.mistake?.note && <p className="try-note"><b>The common mistake:</b> {set.mistake.note}</p>}
      {set.push?.note && <p className="try-note"><b>Pushed too far:</b> {set.push.note}</p>}
      {open && (
        <>
          {!ear && (
            <div className="try-ab" role="radiogroup" aria-label="Which settings are on the synth">
              <span>On the synth:</span>
              {(["mine", "before", "after", ...(states.mistake ? ["mistake"] : []), ...(states.push ? ["push"] : [])] as Mode[]).map((m) => (
                <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? "on" : ""} onClick={() => choose(m)}>{{ mine: "Mine", before: "Before", after: "After", mistake: "The mistake", push: "Too far" }[m]}</button>
              ))}
              <span className="muted">Hold a note (or switch Hold on) and flip between them. Yours come back under “Mine”.</span>
            </div>
          )}
          {!ear && mode === "mine" && (
            <p className="try-status" role="status">
              {there ? (ticked.current ? "Every setting is there, and this step is ticked." : "Every setting is there. Play a note to hear it and tick the step.") : `${keys.filter((k) => live[k] === "match").length} of ${keys.length} settings are there. Turn the lit controls, or `}
              {!there && <button className="link" onClick={() => synth.beginStep(set.target as Partial<SynthState>)}>set them for me</button>}
            </p>
          )}
          {ear && (
            <div className="try-ear">
              <p><b>Match it by ear.</b> The synth is back at the start and the values are hidden. Play the target, then set the controls until yours sounds the same.</p>
              <p className="try-row">
                <button onClick={() => void hear(states.after)}>▶ Play the target</button>
                <button className="primary" onClick={() => setVerdicts(compareToTarget(synth.state, states.after, keys))}>Check mine</button>
                <button onClick={() => { setEar(false); setVerdicts(undefined); }}>Stop matching</button>
              </p>
              {verdicts && <ul className="try-verdicts">{keys.map((k) => <li key={k} className={verdicts[k] === "match" ? "had" : ""}>{settingName(k)}: {VERDICT[verdicts[k]!]}</li>)}</ul>}
              {verdicts && allMatch(verdicts) && <p className="note">That matches. You built it from the sound alone.</p>}
            </div>
          )}
          <SynthPanel synth={synth} show={show} lesson={STUB} all={false} extra={extra} onExtra={(p) => setExtra((v) => (v.includes(p) ? v.filter((x) => x !== p) : [...v, p]))} />
          <p className="try-row">
            {!ear && (last || there) && <button onClick={startEar}>Match it by ear</button>}
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Name for this sound" />
            <button onClick={() => { const tidy = name.trim().slice(0, 40) || "Untitled"; setSaved(savePatch(name, synth.state, Date.now()).some((p) => p.name === tidy) ? `Saved “${tidy}” to My patches.` : "That could not be saved: this browser’s storage is full or switched off."); }}>Save this sound</button>
            {saved && <span className="muted" role="status">{saved}</span>}
          </p>
        </>
      )}
      {set.dropped > 0 && <p className="muted try-dropped">{set.dropped} setting{set.dropped === 1 ? "" : "s"} the guide named {set.dropped === 1 ? "was" : "were"} left out: the practice synth has no such setting or value.</p>}
    </section>
  );
}
