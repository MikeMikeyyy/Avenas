// utils/programCycles.ts
//
// Keeping the cycle a program ran with when its days are changed (user
// request, 2026-12-03). The cycle maths reads every date through one cycle,
// so a change of days (one added on a rest day, one made a rest day, two
// swapped, the cycle made longer) re-labelled every day gone by: a day added
// in week 4 read as missed in weeks 1 to 3, its first session its 4th, and a
// day taken out renumbered the sessions it had. The cycle being left is kept
// (SavedProgram.cycles) with the last day it was in use, and every date up to
// it reads its day through it (utils/programHolds.ts programAsOf, utils/
// workout.ts cycleDayOn). Today and the days ahead read the cycle the program
// has, as they always did.
//
// Kept by utils/skippedDates.ts marksAfterEdit, which every change of a
// program's days goes through: the builder's Update (and Carry On), a
// trainer's update of a program accepted, a review sent back. A new run starts
// without (its run keeps them, utils/programRuns.ts endingRun), and they're
// never sent on.
//
// Pure: no RN imports, so the verify scripts and the solo flows run it.

import type { ProgramCycle, SavedProgram } from "../constants/programs";
import { addDaysYMD } from "./dates";
import { normalizeDayIds } from "./programDays";
import { runStartYMD } from "./programHolds";

/** The last day the cycle a program has now was in use, were its days changed
 *  `todayYMD` (the app's today, getEffectiveToday): the day before. Today
 *  always reads the cycle the program has, as it always did, trained on or
 *  not: kept on the cycle before once trained, Set Workout Date, Move to
 *  Tomorrow and Change Workout Day, which all read today on the cycle it has,
 *  disagreed with it (found by the solo flows, 2026-12-03). */
export function cycleKeptThrough(todayYMD: string): string {
  return addDaysYMD(todayYMD, -1);
}

/** Whether two versions of a program have the same days: the cycle's length,
 *  its days in order and their ids. */
export function sameCycle(
  a: Pick<SavedProgram, "cycleDays" | "cyclePattern" | "dayIds">,
  b: Pick<SavedProgram, "cycleDays" | "cyclePattern" | "dayIds">,
): boolean {
  if (a.cycleDays !== b.cycleDays || a.cyclePattern.length !== b.cyclePattern.length) return false;
  const ids = (p: typeof a) => normalizeDayIds(p.dayIds, p.cyclePattern.length);
  const ia = ids(a);
  const ib = ids(b);
  return a.cyclePattern.every((n, i) => n === b.cyclePattern[i] && ia[i] === ib[i]);
}

/**
 * `edited`, keeping the cycle `before` ran with when its days changed, read
 * for every date up to `through` (cycleKeptThrough; null for a change that
 * can't change its days). Nothing's kept for a program never run, one whose
 * run hasn't begun by then (set to start later), or when the cycle being left
 * was never lived on: changed again before a day on it went by, the one kept
 * before it already reaches that far.
 */
export function withCycleKept(before: SavedProgram, edited: SavedProgram, through: string | null): SavedProgram {
  if (!through || before.status === "created" || sameCycle(before, edited)) return edited;
  const began = runStartYMD(before);
  if (!began || began > through) return edited;
  const kept = before.cycles ?? [];
  const last = kept[kept.length - 1];
  if (last && last.until >= through) return kept === edited.cycles ? edited : { ...edited, cycles: kept };
  const cycle: ProgramCycle = {
    until: through,
    cycleDays: before.cycleDays,
    cyclePattern: before.cyclePattern,
    ...(before.dayIds ? { dayIds: before.dayIds } : {}),
    ...(before.cycleOffset ? { cycleOffset: before.cycleOffset } : {}),
    holdsThen: before.holds?.length ?? 0,
  };
  return { ...edited, cycles: [...kept, cycle] };
}
