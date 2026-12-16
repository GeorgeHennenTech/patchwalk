// What can be done to the selected part of a line of points: the commands behind the keys and the Shape menu.
import { copyPiece, cutPiece, flipPiece, gapAt, pastePiece, reversePiece, type AutoPoint, type LinePiece } from "../../daw/automation";

export interface LineSel { from: number; to: number }
export const LINE_COMMANDS = { copy: "Copy", cut: "Cut", paste: "Paste here", duplicate: "Duplicate", flip: "Turn upside down", reverse: "Turn back to front", delete: "Delete" } as const;
export type LineCommand = keyof typeof LINE_COMMANDS;
/** What was last copied from a line. Lines are 0 to 1 whatever they move, so a piece can be pasted onto any other line. */
let board: LinePiece | undefined;
/** Do something to the selected part of a line. Gives the line and the selection afterwards, or nothing when there was nothing to do. */
export function lineCommand(what: LineCommand, points: AutoPoint[], sel: LineSel, steps: number): { points: AutoPoint[]; sel: LineSel } | undefined {
  const piece = copyPiece(points, sel.from, sel.to), put = (p: LinePiece, at: number, onto = points) => { const r = pastePiece(onto, p, at, steps); return { points: r.points, sel: { from: r.from, to: r.to } }; };
  if (what === "paste") return board ? put(board, sel.from) : undefined;
  if (!piece) return undefined;
  if (what === "copy") { board = piece; return { points, sel }; }
  if (what === "cut" || what === "delete") { if (what === "cut") board = piece; return { points: cutPiece(points, sel.from, sel.to, steps), sel }; }
  if (what === "duplicate") return sel.to + gapAt(sel.from, sel.to) + piece.length > steps ? undefined : put(piece, sel.to + gapAt(sel.from, sel.to));
  return put(what === "flip" ? flipPiece(piece) : reversePiece(piece), sel.from);
}
