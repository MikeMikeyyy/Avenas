// utils/programCopies.ts
//
// The same program in My Programs more than once, and which of them is which.
//
// SavedProgram.shareOrigin says whose program a copy is ("<whose>|<their id for
// it>"), from a send or a group's board; one of my own is named the same way,
// by my uid and its id. There's one of each still to be done, however many
// times it's sent or joined (user decision, 2026-10-01). But a FINISHED one is
// a record: its dates, its weeks, its Completed badge. Neither joining the
// program nor accepting it, sent again or updated, starts that one over, changes
// it or takes it out of the archive: doing it again is a new copy beside it, as
// My Programs offers Duplicate on a finished one and never Make Active (user
// report, 2026-12-17: joining a program on a group's board took the finished one
// for the copy to do it with, so its author had nothing new in My Programs, and
// starting it on another account took it out of Completed. An accept changed the
// finished one and left nothing new to start: a new copy there too by user
// decision, the same day).
//
// The two go by the same name, so a card says which time through it is ("2nd
// time", timeThrough; the same report: "some sort of identifier for this to
// separate it from what we already have completed").
//
// Pure (scripts/verify-group-board.ts).

import type { SavedProgram } from "../constants/programs";
import { parseStoredDate, toYMD } from "./dates";
import { ordinal } from "./workoutSummary";

type Finish = Pick<SavedProgram, "status" | "completedDate">;

export const isFinished = (p: Pick<SavedProgram, "status">): boolean => p.status === "completed";

/** "YYYY-MM-DD" a finished program was finished; null for one that isn't, or
 *  with no day that can be read. */
export function finishedOn(p: Finish): string | null {
  const d = isFinished(p) ? parseStoredDate(p.completedDate) : null;
  return d ? toYMD(d) : null;
}

/** Every program of mine that `origin` names: its copies, then, when it's one
 *  of my own (`uid`), the program itself. */
export function copiesOf(origin: string, programs: readonly SavedProgram[], uid: string | null): SavedProgram[] {
  const itself = (p: SavedProgram) => uid !== null && origin === `${uid}|${p.id}`;
  return [...programs.filter(p => p.shareOrigin === origin && !itself(p)), ...programs.filter(itself)];
}

/** The one still to be done: `own`, the copy a send made here, while that's
 *  to do; else the one being run, else the last of them. Null when there's none,
 *  or they're all finished: what's joined or accepted is a new copy then. */
export function copyInUse<P extends Pick<SavedProgram, "id" | "status">>(copies: readonly P[], own?: string): P | null {
  const open = copies.filter(p => !isFinished(p));
  return open.find(p => p.id === own) ?? open.find(p => p.status === "active") ?? open[open.length - 1] ?? null;
}

/** The one finished last. */
export function lastFinished<P extends Finish>(copies: readonly P[]): P | null {
  return copies.filter(isFinished).reduce<P | null>(
    (last, p) => (last && (finishedOn(p) ?? "") < (finishedOn(last) ?? "") ? last : p), null);
}

/** The one that stands for the program, to show or to pass on: the one still to
 *  be done, else the one finished last. */
export function copyFor<P extends Finish & Pick<SavedProgram, "id">>(copies: readonly P[]): P | null {
  return copyInUse(copies) ?? lastFinished(copies);
}

/**
 * Whether deleting `gone` was giving its program up, `left` being the others of
 * it still here: none of them is still to be done, or was finished since. A new
 * copy deleted is, whatever was finished before it; a finished one cleared away
 * while it's being done again isn't.
 */
export function gaveUp(gone: Finish, left: readonly Finish[]): boolean {
  if (left.some(p => !isFinished(p))) return false;
  return !isFinished(gone) || left.every(p => (finishedOn(p) ?? "") < (finishedOn(gone) ?? ""));
}

/** Two copies of the same program, or one of my own and a copy of that. */
export function sameProgram(a: SavedProgram, b: SavedProgram, uid: string | null): boolean {
  if (a.shareOrigin && a.shareOrigin === b.shareOrigin) return true;
  return uid !== null && (a.shareOrigin === `${uid}|${b.id}` || b.shareOrigin === `${uid}|${a.id}`);
}

/** The days `p` was finished on: in the runs it was started again after, and in
 *  the one it's on. "" for a day that isn't known. */
const finishes = (p: SavedProgram): string[] => [
  ...(p.runs ?? []).filter(r => r.status === "completed").map(r => r.endDate),
  ...(isFinished(p) ? [finishedOn(p) ?? ""] : []),
];

/** Which time through its program `p` is, from 1: one more than the times it
 *  had been finished by then, as this program or another copy of it. */
export function timeThrough(p: SavedProgram, programs: readonly SavedProgram[], uid: string | null): number {
  const mine = finishes(p).length;
  const end = isFinished(p) ? finishedOn(p) ?? "" : null;
  const at = programs.findIndex(x => x.id === p.id);
  const others = programs.reduce((n, other, i) => {
    if (i === at || !sameProgram(p, other, uid)) return n;
    // Finished on the same day, the older in the list came first.
    return n + finishes(other).filter(day => end === null || day < end || (day === end && i < at)).length;
  }, 0);
  return others + (end === null ? mine + 1 : mine);
}

/** "2nd time"; null the first time through, with nothing to tell it from. */
export const timeLabel = (time: number): string | null => (time > 1 ? `${ordinal(time)} time` : null);

/** What's said once a program someone sent is taken. `again`: it's a new copy,
 *  beside the one I finished, which has its name. */
export const acceptedWords = (name: string, again: boolean): { title: string; body: string } => ({
  title: "Program Added",
  body: again
    ? `A new copy of "${name}" was added to your programs. The one you finished stays as it is.`
    : `"${name}" was added to your programs.`,
});
