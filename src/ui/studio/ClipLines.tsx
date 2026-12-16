// Automation that belongs to a clip: lines that move settings of its track while the clip plays, and go with the
// clip when it is moved or copied. A line can have its own length and start again before the clip ends.
import { useRef, useState } from "react";
import { ENV_LOOPS, MAX_ENVS, copyPiece, envSteps, fitPoints, parseValue, retargetLane, targetsOf, valueText, type AutoPoint, type ClipEnv } from "../../daw/automation";
import type { Clip, Track } from "../../daw/song";
import { LineArea } from "./LineArea";
import { ShapeSelect, TargetSelect, shapeLine } from "./LaneTools";
import type { LineSel } from "./lineedit";

const beats = (at: number) => `beat ${Math.floor(at / 4) + 1}, step ${Number(((at % 4) + 1).toFixed(2))}`;
function Line({ track, clip, env, index, all, onAll, onMark, local, off, pencil, snap, onBack }: { track: Track; clip: Clip; env: ClipEnv; index: number; all: ClipEnv[]; onAll: (next: ClipEnv[]) => void; onMark: () => void; local: number; off: boolean; pencil?: number; snap: number; onBack: () => void }) {
  const latest = useRef(all); latest.current = all;
  const [tip, setTip] = useState(""), [sel, setSel] = useState<LineSel>();
  const targets = targetsOf(track), target = targets.find((t) => t.id === env.target), steps = envSteps(clip, env), what = target?.label ?? "a setting that is gone";
  const put = (next: ClipEnv[]) => { latest.current = next; onAll(next); }, edit = (to: Partial<ClipEnv>) => put(latest.current.map((e, k) => (k === index ? { ...e, ...to } : e)));
  const length = (v: number) => { onMark(); setSel(undefined); const { loop: _l, from: _f, ...rest } = env, size = v || clip.bars * 16; put(latest.current.map((e, k) => (k === index ? { ...rest, points: size < steps ? copyPiece(env.points, 0, size)?.points ?? [] : env.points, ...(v ? { loop: v } : {}) } : e))); };
  const over = sel ? { from: sel.from, length: sel.to - sel.from + 1, name: "the selected part" } : { from: 0, length: steps + 1, name: "the whole line" };
  return (
    <div className={`clip-line arr-auto${off ? " off" : ""}`}>
      <div className="clip-line-area">
        <LineArea points={env.points} steps={steps} onMark={onMark} onPoints={(points: AutoPoint[]) => edit({ points })} fit={(p) => fitPoints(p, target)} snap={snap} pencil={pencil} sel={sel} onSel={setSel} off={!target} onTip={setTip} place={beats}
          now={local < 0 ? undefined : (local + (env.from ?? 0)) % steps} show={(v) => (target ? valueText(target, v) : "")} parse={target && ((s) => parseValue(target, s))}
          label={`Clip automation of ${what}`} empty="Click anywhere on this line to add a point"
          title={off ? "Switched off because you moved this control by hand. Press Re-enable to switch it on again." : "Click to add a point, drag it to move it, double-click to remove it, right-click to type its value. Alt and drag bends the line; Shift and drag selects part of it."} />
      </div>
      <div className="clip-line-side">
        <TargetSelect targets={targets} value={env.target} taken={all.map((e) => e.target)} label={`What clip line ${index + 1} moves`} onPick={(t) => { onMark(); put(retargetLane(latest.current, index, t, targets) as ClipEnv[]); }} />
        <label title="How long the line lasts before it starts again. A length that does not divide the clip makes the line fall differently every time round.">Length <select value={env.loop ?? 0} aria-label={`Length of clip line ${index + 1}`} onChange={(e) => length(Number(e.target.value))}><option value={0}>as the clip</option>{ENV_LOOPS.map((l) => <option key={l.steps} value={l.steps}>{l.name}</option>)}</select></label>
        <ShapeSelect label={`Draw a shape on clip line ${index + 1}`} over={over.name} count={env.points.length} sel={sel} onPick={(w) => { onMark(); const r = shapeLine(w, latest.current, index, over, steps, target, sel); put(r.lanes as ClipEnv[]); setSel(r.sel); }} />
        {off && <button className="auto-back" onClick={onBack} aria-label={`Re-enable clip line ${index + 1}`} title="Let this line move its control again">Re-enable</button>}
        <button aria-label={`Remove clip line ${index + 1}`} title="Remove this line and its points" onClick={() => { onMark(); put(latest.current.filter((_, k) => k !== index)); }}>×</button>
        <span className="auto-tip">{tip}</span>
      </div>
    </div>
  );
}
export function ClipLines({ track, clip, onEnvs, onMark, local, overridden, onEnable, pencil, snap }: { track: Track; clip: Clip; onEnvs: (next: ClipEnv[]) => void; onMark: () => void; /** where the song is inside the clip, in steps, or -1 */ local: number; /** is this setting's line switched off for now? */ overridden: (target: string) => boolean; onEnable: (target: string) => void; pencil?: number; snap: number }) {
  const env = clip.env ?? [], [shown, setShown] = useState(false), open = shown || env.length > 0, targets = targetsOf(track), free = targets.filter((t) => !env.some((e) => e.target === t.id));
  return (
    <section className="clip-lines" aria-label="Clip automation">
      <header><b>Clip automation</b>
        {env.length < MAX_ENVS && <select value="" aria-label="Add a clip line" onChange={(e) => { if (!e.target.value) return; onMark(); setShown(true); onEnvs([...env, { target: e.target.value, points: [] }]); }}><option value="">+ Add a line for…</option>{[...new Set(free.map((t) => t.group))].map((g) => <optgroup key={g} label={g}>{free.filter((t) => t.group === g).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</optgroup>)}</select>}
        {!open && <small>Lines that belong to this clip and go wherever it goes. They win over the track's own automation.</small>}
      </header>
      {env.map((e, i) => <Line key={e.target} track={track} clip={clip} env={e} index={i} all={env} onAll={onEnvs} onMark={onMark} local={local} off={overridden(e.target)} onBack={() => onEnable(e.target)} pencil={pencil} snap={snap} />)}
    </section>
  );
}
