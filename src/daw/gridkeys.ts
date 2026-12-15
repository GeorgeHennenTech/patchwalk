// The grid keys, as in Live (manual p. 128, 854): Cmd/Ctrl+1 narrows the grid, +2 widens it, +3 switches
// between straight and triplet, +4 switches snapping off and back on. Grids are in sixteenth steps.
import { FINE } from "./song";

const STRAIGHT = [4, 2, 1, 0.5], TRIPLET = [4 / 3, 2 / 3, 1 / 3];
/** The grid when snapping is off: the finest step a note can sit on. */
export const SNAP_OFF = 1 / FINE;
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const family = (g: number) => (TRIPLET.some((x) => same(x, g)) ? TRIPLET : STRAIGHT);

/** Cmd+1 (finer) or Cmd+2 (coarser): the next grid of the same kind, stopping at the ends. Off stays off. */
export function stepGrid(g: number, finer: boolean): number {
  if (same(g, SNAP_OFF)) return g;
  const f = family(g), i = f.findIndex((x) => same(x, g));
  if (i < 0) return 1;
  return f[Math.min(f.length - 1, Math.max(0, i + (finer ? 1 : -1)))]!;
}
/** Cmd+3: the triplet grid nearest a straight one, or the straight grid a triplet came from. */
export function tripletGrid(g: number): number {
  if (same(g, SNAP_OFF)) return g;
  const t = TRIPLET.findIndex((x) => same(x, g));
  if (t >= 0) return STRAIGHT[t + 1]!;
  const s = STRAIGHT.findIndex((x) => same(x, g));
  return TRIPLET[Math.max(0, s - 1)] ?? 2 / 3;
}
/** Cmd+4: snapping off, or back to the grid that was in use before. */
export const snapGrid = (g: number, before: number): number => (same(g, SNAP_OFF) ? (same(before, SNAP_OFF) ? 1 : before) : SNAP_OFF);
export const gridName = (g: number): string => same(g, SNAP_OFF) ? "off" : (["1/4", "1/8", "1/16", "1/32"][STRAIGHT.findIndex((x) => same(x, g))] ?? ["1/8 triplet", "1/16 triplet", "1/32 triplet"][TRIPLET.findIndex((x) => same(x, g))] ?? "1/16");
