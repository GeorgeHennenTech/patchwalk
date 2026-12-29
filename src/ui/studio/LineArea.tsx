// A line of points that is drawn and changed with the mouse: an automation lane along the song, or the curve
// of a modulator. With `onSel`, part of the line can be selected (Shift and drag), then moved, copied,
// stretched, turned over, or pasted onto another line.
import { useEffect, useRef, useState } from "react";
import { FINE, bendPoint, copyPiece, cutPiece, dropPoint, lanePath, movePoint, paintLane, pastePiece, putPoint, simplifyLane, stretchPiece, type AutoLane, type AutoPoint, type LinePiece } from "../../daw/automation";
import { lineCommand, type LineCommand, type LineSel } from "./lineedit";

/** Where a selection is now kept, so that starting one on another line lets go of it. */
let letGo: (() => void) | undefined;
type Grab = { kind: "point"; i: number } | { kind: "bend"; i: number; y: number; c: number; up: boolean } | { kind: "select"; at: number; moved: boolean }
  | { kind: "stroke"; at: number; v: number; from: number; to: number; free: boolean; fresh: boolean }
  | { kind: "move" | "left" | "right"; x: number; y: number; points: AutoPoint[]; piece: LinePiece; sel: LineSel; copy: boolean };

export function LineArea({ points, steps, onPoints, onMark = () => undefined, show, onTip, label, title, empty, pencil, sel, onSel, place, off, snap = 1, fit, parse, now: head }: { /** the grid points keep to, in steps; holding Alt while dragging lets go of it */ snap?: number; /** makes points right for what the line moves (a switch jumps) */ fit?: (points: AutoPoint[]) => AutoPoint[]; /** reads a typed value as a height, 0 to 1; without it values cannot be typed */ parse?: (typed: string) => number | undefined; /** where the song is on this line, in steps */ now?: number; points: AutoPoint[]; steps: number; onPoints: (next: AutoPoint[]) => void; /** called before a new change starts, so that it is its own step to undo */ onMark?: () => void; /** a height (0 to 1) in words */ show: (v: number) => string; onTip?: (text: string) => void; label: string; title: string; /** shown while there are no points */ empty: string; /** Draw mode: the grid the pencil keeps to, in steps; nothing when it is off */ pencil?: number; sel?: LineSel; onSel?: (next: LineSel | undefined) => void; /** a place along the line in words */ place: (at: number) => string; /** the line cannot be changed */ off?: boolean }) {
  const area = useRef<HTMLDivElement>(null), selBox = useRef<HTMLDivElement>(null), grab = useRef<Grab | null>(null), now = useRef(points); now.current = points;
  const lanes = (): AutoLane[] => [{ target: "", points: now.current }];
  const put = (next: AutoLane[] | AutoPoint[]) => { const got = next.length && "points" in next[0]! ? (next as AutoLane[])[0]!.points : (next as AutoPoint[]), p = fit ? fit(got) : got; if (p !== now.current) { now.current = p; onPoints(p); } };
  const at = (e: { clientX: number; clientY: number }) => { const r = area.current!.getBoundingClientRect(); return { at: ((e.clientX - r.left) / r.width) * steps, v: 1 - (e.clientY - r.top - 4) / (r.height - 8) }; };
  const tip = (v?: number) => onTip?.(v === undefined ? "" : show(Math.min(1, Math.max(0, v))));
  const near = Math.min(1, snap), onto = (x: number) => Math.round(Math.round(x / near) * near * FINE) / FINE;
  const [typing, setTyping] = useState<{ i: number; text: string; bad?: boolean }>();   // the point whose value is being typed
  const typed = () => { if (!typing) return; const v = parse?.(typing.text), p = now.current[typing.i]; if (v === undefined || !p) { setTyping({ ...typing, bad: true }); return; } onMark(); put(now.current.map((q, k) => (k === typing.i ? { ...q, v } : q))); setTyping(undefined); };
  const select = (next: LineSel | undefined) => onSel?.(next);
  const paint = (e: { clientX: number; clientY: number; altKey: boolean }) => { const p = at(e), was = grab.current?.kind === "stroke" ? grab.current : undefined, free = e.altKey || pencil === undefined, here = { at: Math.min(steps, Math.max(0, p.at)), v: Math.min(1, Math.max(0, p.v)) };
    const fresh = was ? was.fresh : !now.current.length, r = paintLane(lanes(), 0, was ?? here, here, free ? 1 : pencil, steps, fresh);
    grab.current = { kind: "stroke", ...here, from: Math.min(was?.from ?? r.from, r.from), to: Math.max(was?.to ?? r.to, r.to), free: free || !!was?.free, fresh }; put(r.lanes); tip(here.v); };
  const [live, setLive] = useState(0);   // counts drags, so that the selection is given the keyboard when one ends
  useEffect(() => { if (live) selBox.current?.focus({ preventScroll: true }); }, [live]);
  useEffect(() => {
    const move = (e: MouseEvent) => { const g = grab.current; if (!g) return;
      if (g.kind === "stroke") { paint(e); return; }
      if (g.kind === "bend") { put(bendPoint(lanes(), 0, g.i, g.c + ((e.clientY - g.y) / 50) * (g.up ? 1 : -1), steps)); return; }
      const p = at(e);
      if (g.kind === "point") { put(movePoint(lanes(), 0, g.i, p, steps, e.altKey ? 1 / FINE : snap)); tip(p.v); return; }
      if (g.kind === "select") { const b = Math.min(steps, Math.max(0, onto(p.at))); if (b !== g.at) g.moved = true; if (g.moved) select({ from: Math.min(g.at, b), to: Math.max(g.at, b) }); return; }
      const r = area.current!.getBoundingClientRect(), d = onto(((e.clientX - g.x) / r.width) * steps), bare = g.copy ? g.points : cutPiece(g.points, g.sel.from, g.sel.to, steps);
      if (g.kind === "move") { const dy = g.y - e.clientY, lift = Math.abs(dy) < 5 ? 0 : dy / (r.height - 8); if (!d && !lift) { put(g.points); select(g.sel); return; } const made = pastePiece(bare, g.piece, g.sel.from + d, steps, lift); put(made.points); select({ from: made.from, to: made.to }); return; }
      const from = g.kind === "left" ? Math.min(g.sel.to - near, Math.max(0, g.sel.from + d)) : g.sel.from, to = g.kind === "right" ? Math.max(g.sel.from + near, Math.min(steps, g.sel.to + d)) : g.sel.to;
      const made = pastePiece(bare, stretchPiece(g.piece, to - from), from, steps); put(made.points); select({ from: made.from, to: made.to }); };
    const up = () => { const g = grab.current; if (!g) return; grab.current = null; tip();
      if (g.kind === "stroke") put(simplifyLane(lanes(), 0, g.free ? 0.012 : 0.0005, g.from, g.to));
      if (g.kind === "select" && !g.moved) { const from = Math.min(g.at, Math.max(0, steps - 4)); select({ from, to: Math.min(steps, from + 4) }); }
      if (g.kind === "select" || g.kind === "move" || g.kind === "left" || g.kind === "right") setLive((n) => n + 1); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
    return () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
  });
  const run = (what: LineCommand) => { if (!sel) return; const r = lineCommand(what, now.current, sel, steps); if (!r) return; onMark(); put(r.points); select(r.sel); };
  const take = (kind: "move" | "left" | "right") => (e: React.MouseEvent) => { if (e.button !== 0 || e.shiftKey || !sel) return; e.stopPropagation(); e.preventDefault(); const piece = copyPiece(now.current, sel.from, sel.to); selBox.current?.focus({ preventScroll: true }); if (!piece) return; onMark(); grab.current = { kind, x: e.clientX, y: e.clientY, points: now.current, piece, sel, copy: e.altKey && kind === "move" }; };
  const keys = (e: React.KeyboardEvent) => { if (e.target !== e.currentTarget || !sel) return; const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), what: LineCommand | undefined = mod && !e.shiftKey ? ({ c: "copy", x: "cut", v: "paste", d: "duplicate" } as const)[k as "c"] : e.key === "Delete" || e.key === "Backspace" ? "delete" : undefined;
    if (what) { e.preventDefault(); e.stopPropagation(); run(what); return; }
    if (e.key === "Escape") { e.stopPropagation(); select(undefined); return; }
    if (mod || !e.key.startsWith("Arrow")) return;
    e.preventDefault(); e.stopPropagation(); const piece = copyPiece(now.current, sel.from, sel.to); if (!piece) return;
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, lift = e.key === "ArrowUp" ? 0.02 : e.key === "ArrowDown" ? -0.02 : 0, made = pastePiece(cutPiece(now.current, sel.from, sel.to, steps), piece, sel.from + d * (e.shiftKey ? 4 : near), steps, lift * (e.shiftKey ? 5 : 1)); put(made.points); select({ from: made.from, to: made.to }); };
  const line = lanePath(points, steps).map(([x, v]) => `${Number(((x / steps) * 100).toFixed(3))},${Number(((1 - v) * 100).toFixed(2))}`).join(" ");
  return (
    <div className={`auto-area${pencil === undefined ? "" : " pencil"}`} ref={area} role="group" aria-label={label} title={title}
      onMouseDown={(e) => { if (e.button !== 0 || off) return; e.preventDefault();
        if (e.shiftKey && onSel) { letGo?.(); letGo = () => onSel(undefined); const x = Math.min(steps, Math.max(0, onto(at(e).at))); grab.current = { kind: "select", at: x, moved: false }; return; }
        if (sel) select(undefined);
        onMark();
        if (pencil !== undefined) { paint(e); return; }
        if (e.altKey) { const x = at(e).at, ps = now.current; let i = -1; ps.forEach((p, k) => { if (p.at <= x) i = k; }); if (i < 0 || i >= ps.length - 1) return; if (e.detail >= 2) { put(bendPoint(lanes(), 0, i, 0, steps)); return; } grab.current = { kind: "bend", i, y: e.clientY, c: ps[i]!.c ?? 0, up: ps[i + 1]!.v >= ps[i]!.v }; return; }
        const r = putPoint(lanes(), 0, at(e), steps, snap); if (r.index >= 0) { put(r.lanes); grab.current = { kind: "point", i: r.index }; } }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{line && <polyline points={line} vectorEffect="non-scaling-stroke" />}</svg>
      {sel && <div className="auto-sel" ref={selBox} tabIndex={0} role="group" aria-label={`Selected part of the line: ${place(sel.from)} to ${place(sel.to)}`} style={{ left: `${(sel.from / steps) * 100}%`, width: `${((sel.to - sel.from) / steps) * 100}%` }} title="Drag to move it, up or down too. Hold Alt and drag to copy it. Drag an end to stretch it. Ctrl/Cmd+C, X, V and D, Delete, and the arrow keys work on it; Escape lets go." onMouseDown={take("move")} onKeyDown={keys}>
        <i className="left" onMouseDown={take("left")} /><i className="right" onMouseDown={take("right")} />
      </div>}
      {points.map((p, i) => <button key={`${p.at}`} className="auto-pt" style={{ left: `${(p.at / steps) * 100}%`, top: `calc(4px + (100% - 8px) * ${1 - p.v})` }} aria-label={`Point at ${place(p.at)}: ${show(p.v)}`} title={parse ? `${show(p.v)}. Right-click, or press Enter, to type a value.` : show(p.v)}
        onMouseDown={(e) => { if (off || (e.shiftKey && onSel)) return; e.stopPropagation(); if (e.button !== 0) return; e.preventDefault(); if (e.detail >= 2) { put(dropPoint(lanes(), 0, i)); return; } onMark(); grab.current = { kind: "point", i }; }}
        onContextMenu={(e) => { if (off || !parse) return; e.preventDefault(); e.stopPropagation(); grab.current = null; setTyping({ i, text: show(p.v) }); }}
        onKeyDown={(e) => { const by = e.shiftKey ? 0.1 : 0.02, go = (next: AutoLane[]) => { e.preventDefault(); e.stopPropagation(); put(next); }; if (off) return; if (e.key === "Enter" && parse) { e.preventDefault(); e.stopPropagation(); setTyping({ i, text: show(p.v) }); return; } if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) go(bendPoint(lanes(), 0, i, (p.c ?? 0) + (e.key === "ArrowUp" ? -0.1 : 0.1), steps)); else if (e.key === "Delete" || e.key === "Backspace") go(dropPoint(lanes(), 0, i)); else if (e.key === "ArrowUp" || e.key === "ArrowDown") go(movePoint(lanes(), 0, i, { at: p.at, v: p.v + (e.key === "ArrowUp" ? by : -by) }, steps)); else if (e.key === "ArrowLeft" || e.key === "ArrowRight") go(movePoint(lanes(), 0, i, { at: p.at + (e.key === "ArrowRight" ? 1 : -1) * (e.altKey ? 1 / FINE : snap), v: p.v }, steps, e.altKey ? 1 / FINE : snap)); }} />)}
      {typing && points[typing.i] && <input className={`auto-type${typing.bad ? " bad" : ""}`} autoFocus onFocus={(e) => e.target.select()} value={typing.text} aria-label={`Value of the point at ${place(points[typing.i]!.at)}`} aria-invalid={!!typing.bad} title="Type a value and press Enter. Escape leaves it as it was." style={{ left: `clamp(0px, ${(points[typing.i]!.at / steps) * 100}%, calc(100% - 84px))`, top: points[typing.i]!.v > 0.5 ? "auto" : 2, bottom: points[typing.i]!.v > 0.5 ? 2 : "auto" }}
        onMouseDown={(e) => e.stopPropagation()} onChange={(e) => setTyping({ i: typing.i, text: e.target.value })} onBlur={() => setTyping(undefined)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") typed(); else if (e.key === "Escape") setTyping(undefined); }} />}
      {head !== undefined && <i className="auto-now" aria-hidden="true" style={{ left: `${(head / steps) * 100}%` }} />}
      {!points.length && <span className="auto-empty">{empty}</span>}
    </div>
  );
}
