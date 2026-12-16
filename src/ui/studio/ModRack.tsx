// The modulators of a track, a return or the master: LFOs, followers and drawn curves, each linked to as many
// as eight knobs. They sit under the effects; while one is being linked, a click on any knob above links it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SHAPES, drawShape, overKey, targetsOf, type Shape, type Strip } from "../../daw/automation";
import { CURVE_STEPS, LFO_SHAPES, LINK_CURVES, MAX_LINKS, MAX_MODS, MOD_KINDS, MOD_NAMES, MOD_RATES, addMod, canModulate, linkMod, setMod, type Mod, type ModKind } from "../../daw/modulate";
import { ModContext } from "./DeviceChain";
import { LineArea } from "./LineArea";

const ABOUT: Record<ModKind, string> = {
  lfo: "A shape that repeats in time with the song and pushes the linked knobs up and down around where they are set.",
  follow: "Follows how loud a track is: the louder it plays, the further the linked knobs are pushed. Listen to the kick and push another track's level down, and the two stop fighting.",
  curve: "A line you draw, repeated in time with the song. It pushes the linked knobs one way only: down for a negative amount.",
};
/** What a modulator gives right now, as a bar: from the middle for an LFO, from the left for the others. */
function Now({ read, both }: { read: () => number | undefined; both: boolean }) {
  const bar = useRef<HTMLSpanElement>(null), get = useRef(read); get.current = read;
  useEffect(() => { let raf = 0; const tick = () => { raf = requestAnimationFrame(tick); const v = get.current() ?? 0, el = bar.current; if (!el) return; el.style.left = `${both ? 50 + Math.min(0, v) * 50 : 0}%`; el.style.width = `${Math.abs(v) * (both ? 50 : 100)}%`; }; raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf); }, [both]);
  return <i className="mod-now" aria-hidden="true"><span ref={bar} /></i>;
}
function Slide({ label, v, min, max, step, text, set }: { label: string; v: number; min: number; max: number; step: number; text: string; set: (v: number) => void }) {
  return <label className="mod-slide"><span>{label}</span><input type="range" min={min} max={max} step={step} value={v} aria-valuetext={text} onChange={(e) => set(Number(e.target.value))} /><b>{text}</b></label>;
}

export function ModRack({ id, strip, mods, tracks, onMods, onMark, read, moved, children }: { /** the track's, return's or master's id */ id: string; strip: Strip & { kind?: string }; mods: Mod[]; /** the tracks a follower can listen to */ tracks: { id: string; name: string }[]; onMods: (next: Mod[]) => void; onMark: () => void; /** what a modulator gives right now */ read: (m: Mod) => number | undefined; /** where each moved knob is right now, by `overKey` */ moved: ReadonlyMap<string, number>; /** the chain of effects whose knobs can be clicked to link them */ children: React.ReactNode }) {
  const [linking, setLinking] = useState<string>(), targets = targetsOf(strip).filter(canModulate), groups = [...new Set(targets.map((t) => t.group))];
  const latest = useRef({ mods, onMods, linking }); latest.current = { mods, onMods, linking };
  useEffect(() => { if (!linking) return; const key = (e: KeyboardEvent) => { if (e.key === "Escape") setLinking(undefined); }; window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key); }, [linking]);
  const pick = useCallback((target: string) => { const l = latest.current; if (l.linking) { onMark(); l.onMods(linkMod(l.mods, l.linking, target)); setLinking(undefined); } }, [onMark]);
  const linked = mods.filter((m) => m.on).flatMap((m) => m.links.map((l) => l.target)).join(" ");
  const context = useMemo(() => { const set = new Set(linked.split(" ")); return { linked: (t: string) => set.has(t), now: (t: string) => moved.get(overKey(id, t)), pick: linking ? pick : undefined }; }, [linked, linking, pick, moved, id]);
  const change = (m: Mod, to: Partial<Mod>) => onMods(setMod(mods, m.id, to));
  return (
    <ModContext.Provider value={context}>
      {children}
      <div className="mods" aria-label="Modulators">
        {mods.map((m) => { const lfo = m.kind === "lfo", name = `${MOD_NAMES[m.kind]} ${m.id.replace(/^m/, "")}`; return (
          <section key={m.id} className={`mod${m.on ? "" : " off"}${linking === m.id ? " linking" : ""}`} aria-label={name}>
            <header title={ABOUT[m.kind]}>
              <button className={`mod-on${m.on ? " on" : ""}`} aria-pressed={m.on} aria-label={`${name} on`} title="Switch this modulator on or off" onClick={() => { onMark(); change(m, { on: !m.on }); }} />
              <b>{name}</b><Now both={lfo} read={() => read(m)} />
              <button className="mod-x" aria-label={`Remove ${name}`} title="Remove" onClick={() => { onMark(); onMods(mods.filter((x) => x.id !== m.id)); }}>×</button>
            </header>
            <div className="mod-set">
              {lfo && <label>Shape <select value={m.shape} aria-label={`${name} shape`} onChange={(e) => change(m, { shape: Number(e.target.value) })}>{LFO_SHAPES.map((s, i) => <option key={s} value={i}>{s}</option>)}</select></label>}
              {m.kind !== "follow" && <><label title="How long one turn lasts. For anything faster than 1/16, use the synth's own LFOs.">Every <select value={m.rate} aria-label={`${name} rate`} onChange={(e) => change(m, { rate: Number(e.target.value) })}>{MOD_RATES.map((r) => <option key={r.name} value={r.steps}>{r.name}</option>)}</select></label>
                <Slide label="Start" v={Math.round(m.phase * 360)} min={0} max={355} step={5} text={`${Math.round(m.phase * 360)}°`} set={(v) => change(m, { phase: v / 360 })} /></>}
              {m.kind === "curve" && <div className="mod-curve"><LineArea points={m.points} steps={CURVE_STEPS} onMark={onMark} onPoints={(points) => change(m, { points })} show={(v) => `${Math.round(v * 100)}%`} place={(at) => `${Math.round((at / CURVE_STEPS) * 100)}% of the way`} label={`The curve of ${name}`} title="One turn of the curve. Click to add a point, drag to move it, double-click to remove it; Alt and drag bends the line." empty="Click to add a point" />
                <select value="" aria-label={`Draw a shape as the curve of ${name}`} onChange={(e) => { if (!e.target.value) return; onMark(); change(m, { points: drawShape([{ target: "", points: [] }], 0, e.target.value as Shape, 0, CURVE_STEPS + 1, CURVE_STEPS)[0]!.points }); }}><option value="">Shape…</option>{SHAPES.map((s) => <option key={s}>{s}</option>)}</select></div>}
              {m.kind === "follow" && <><label>Listens to <select value={m.source} aria-label={`${name} listens to`} onChange={(e) => change(m, { source: e.target.value })}><option value="">this one</option>{tracks.filter((t) => t.id !== id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}{m.source && !tracks.some((t) => t.id === m.source) && <option value={m.source}>(track no longer there)</option>}</select></label>
                <Slide label="Gain" v={m.gain} min={-24} max={36} step={1} text={`${m.gain > 0 ? "+" : ""}${m.gain} dB`} set={(gain) => change(m, { gain })} />
                <Slide label="Rise" v={m.rise} min={1} max={500} step={1} text={`${m.rise} ms`} set={(rise) => change(m, { rise })} />
                <Slide label="Fall" v={m.fall} min={5} max={2000} step={5} text={`${m.fall} ms`} set={(fall) => change(m, { fall })} /></>}
            </div>
            <ul className="mod-links">
              {m.links.map((l) => { const t = targets.find((x) => x.id === l.target), to = (next: Partial<typeof l>) => change(m, { links: m.links.map((x) => (x.target === l.target ? { ...x, ...next } : x)) }), what = t?.label ?? "(setting no longer there)"; return (
                <li key={l.target}><span title={what}>{what}</span>
                  <input type="range" min={-100} max={100} step={1} value={Math.round(l.amount * 100)} aria-label={`How far ${name} moves ${what}`} title="How far it pushes this knob. Left of the middle it pushes the other way. Double-click for none." onChange={(e) => to({ amount: Number(e.target.value) / 100 })} onDoubleClick={() => to({ amount: 0 })} /><b>{Math.round(l.amount * 100)}%</b>
                  <select value={l.curve ?? 0} aria-label={`How ${what} answers ${name}`} title="How the knob answers: straight, late (small pushes count for less), early (small pushes count for more), or one direction only" onChange={(e) => to({ curve: Number(e.target.value) || undefined })}>{LINK_CURVES.map((c, i) => <option key={c} value={i}>{c}</option>)}</select>
                  <button aria-label={`Stop ${name} moving ${what}`} title="Unlink" onClick={() => { onMark(); change(m, { links: m.links.filter((x) => x.target !== l.target) }); }}>×</button></li>); })}
            </ul>
            {m.links.length < MAX_LINKS && <div className="mod-add">
              <button className={linking === m.id ? "on" : ""} aria-pressed={linking === m.id} onClick={() => setLinking(linking === m.id ? undefined : m.id)} title="Press this, then click any knob of the effects above">{linking === m.id ? "Click a knob…" : "Link a knob"}</button>
              <select value="" aria-label={`Link ${name} to a setting`} onChange={(e) => { if (!e.target.value) return; onMark(); onMods(linkMod(mods, m.id, e.target.value)); }}><option value="">or choose…</option>{groups.map((g) => <optgroup key={g} label={g}>{targets.filter((t) => t.group === g && !m.links.some((l) => l.target === t.id)).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</optgroup>)}</select>
            </div>}
          </section>); })}
        {mods.length < MAX_MODS && <div className="mod-new"><span>Modulators</span>{MOD_KINDS.map((k) => <button key={k} title={ABOUT[k]} onClick={() => { onMark(); onMods(addMod(mods, k)); }}>+ {MOD_NAMES[k]}</button>)}{!mods.length && <small>They move any knob by themselves while the song plays.</small>}</div>}
      </div>
    </ModContext.Provider>
  );
}
