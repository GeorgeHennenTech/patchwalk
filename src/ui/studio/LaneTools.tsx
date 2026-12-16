// The two menus every automation line has, along the song or inside a clip: what it moves, and what can be drawn on it.
import { JOINS, SHAPES, drawJoin, drawShape, fitPoints, simplifyLane, type AutoLane, type AutoTarget, type Join, type Shape } from "../../daw/automation";
import { LINE_COMMANDS, lineCommand, type LineCommand, type LineSel } from "./lineedit";

export function TargetSelect({ targets, value, taken, label, onPick }: { targets: AutoTarget[]; value: string; /** settings that have a line already */ taken: readonly string[]; label: string; onPick: (target: string) => void }) {
  return (
    <select className="auto-target" value={value} aria-label={label} onChange={(e) => onPick(e.target.value)}>
      {!targets.some((t) => t.id === value) && <option value={value}>(setting no longer there)</option>}
      {[...new Set(targets.map((t) => t.group))].map((g) => <optgroup key={g} label={g}>{targets.filter((t) => t.group === g).map((t) => <option key={t.id} value={t.id} disabled={t.id !== value && taken.includes(t.id)}>{t.label}</option>)}</optgroup>)}
    </select>
  );
}

/** What a choice from the Shape menu makes of a line. */
export function shapeLine(what: string, lanes: AutoLane[], index: number, over: { from: number; length: number }, steps: number, target: AutoTarget | undefined, sel: LineSel | undefined): { lanes: AutoLane[]; sel: LineSel | undefined } {
  const pts = lanes[index]?.points ?? [], put = (points: typeof pts) => lanes.map((l, k) => (k === index ? { ...l, points: fitPoints(points, target) } : l));
  if (what === "simplify") return { lanes: sel ? simplifyLane(lanes, index, undefined, sel.from, sel.to) : simplifyLane(lanes, index), sel };
  if (what === "clear") return { lanes: put([]), sel: undefined };
  if (what.startsWith("part:")) { const r = sel && lineCommand(what.slice(5) as LineCommand, pts, sel, steps); return r ? { lanes: put(r.points), sel: r.sel } : { lanes, sel }; }
  const made = what.startsWith("join:") ? drawJoin(lanes, index, what.slice(5) as Join, over.from, over.length, steps) : drawShape(lanes, index, what as Shape, over.from, over.length, steps);
  return { lanes: put(made[index]!.points), sel };
}
export function ShapeSelect({ label, over, count, sel, onPick }: { label: string; /** where a shape is drawn, in words */ over: string; /** points on the line */ count: number; sel?: LineSel; onPick: (what: string) => void }) {
  return (
    <select className="auto-shape" value="" aria-label={label} title={`Draw a ready-made shape over ${over}, replacing what is drawn there. Or tidy the line: Simplify keeps its shape with fewer points.`} onChange={(e) => { if (e.target.value) onPick(e.target.value); }}><option value="">Shape…</option>
      {sel && <optgroup label="The selected part">{(Object.keys(LINE_COMMANDS) as LineCommand[]).map((k) => <option key={k} value={`part:${k}`}>{LINE_COMMANDS[k]}</option>)}</optgroup>}
      <optgroup label={`Draw over ${over}`}>{SHAPES.map((x) => <option key={x}>{x}</option>)}</optgroup>
      <optgroup label="Joined to the line beside it">{(Object.keys(JOINS) as Join[]).map((k) => <option key={k} value={`join:${k}`} disabled={!count}>{JOINS[k]}</option>)}</optgroup>
      <optgroup label="This line"><option value="simplify" disabled={count < 3}>Simplify: fewer points</option><option value="clear" disabled={!count}>Clear: no points</option></optgroup></select>
  );
}
