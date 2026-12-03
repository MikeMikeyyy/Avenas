// utils/programHolds.ts
//
// Reading a program's past through the holds it came back from
// (SavedProgram.holds). Resuming a hold (utils/programPause.ts resumeProgram)
// moves startDate forward by the days held, and for "Today" cycleOffset with
// it, which keeps the cycle and the finish date right from then on but
// re-labels every day before the hold. These undo that for a past date. Pure,
// so the program page and the verify scripts can use them.

import type { ProgramCycle, ProgramHold, SavedProgram } from "../constants/programs";
import { daysBetweenYMD, formatStoredDate, parseStoredDate, todayYMD, toYMD } from "./dates";

/** The day this run began, as a Date, or null when startDate can't be read. */
function runStart(program: SavedProgram): Date | null {
  const start = parseStoredDate(program.startDate);
  if (!start) return null;
  start.setDate(start.getDate() - (program.holds ?? []).reduce((n, h) => n + h.shift, 0));
  return start;
}

/**
 * The day this run of `program` began: its start date before every hold it
 * came back from moved it on. Null when the start date can't be read.
 */
export function runStartYMD(program: SavedProgram): string | null {
  const start = runStart(program);
  return start ? toYMD(start) : null;
}

/**
 * The same day in startDate's own format ("07 Oct 2026"), for the "Started …"
 * lines: startDate is where the last resume moved it, so after a pause they
 * showed a start the days held later than the program began. startDate as it
 * is when there's no hold to undo, or it can't be read.
 */
export function runStartDate(program: SavedProgram): string {
  if (!program.holds?.length) return program.startDate;
  const start = runStart(program);
  return start ? formatStoredDate(start) : program.startDate;
}

/**
 * Days with nothing done, counting back from `today` (utils/programPause.ts
 * autoPauseIfIdle holds the program after a week of them): since the last
 * workout logged, the day this run began, or the last time it came back from a
 * hold, whichever is latest. Counted from the last workout alone, a program
 * resumed after a holiday held itself again the next morning (the workout
 * before the holiday was still a week back), and again after every resume,
 * until a workout was logged on the very day of one; and one made active a
 * week after the last workout of the program before it held itself on its
 * second day. Found by scripts/verify-training-months.ts. A resume the same
 * day as its pause is a hold of no days, kept for this (resumeProgram).
 */
/** A week off with nothing logged puts the program on hold by itself
 *  (utils/programPause.ts autoPauseIfIdle). Here, beside the count it's read
 *  against, so the backup's merge (utils/syncMerge.ts undoStaleAutoPause) can
 *  read it too without the storage and prompts of programPause. */
export const AUTO_PAUSE_AFTER_DAYS = 7;

export function idleDays(program: SavedProgram, workoutDates: string[], today: string = todayYMD()): number {
  const marks = [...workoutDates];
  const runStart = runStartYMD(program);
  if (runStart) marks.push(runStart);
  for (const h of program.holds ?? []) marks.push(h.to);
  const latest = marks.sort().at(-1);
  return latest ? Math.max(0, daysBetweenYMD(latest, today) ?? 0) : 0;
}

/**
 * Whether the hold the app put on by itself (`marker`: autoPauseIfIdle's,
 * utils/syncLocal.ts AUTO_PAUSE_KEY) was put on not knowing of workouts that
 * are logged now: one in the week before it began, so it wouldn't have been.
 * An import of another app's workouts does that (user report, 2026-11-30:
 * someone logging in Hevy opened the app to import a week or more of them,
 * and the opening held the program first). Only workouts dated before it
 * count: one after a real week off is training again, and the hold stands.
 * Always false for a hold the person put on, or one since resumed.
 */
export function autoPauseWasStale(
  program: SavedProgram,
  marker: { programId: string; pausedAt: string } | null,
  workoutDates: readonly string[],
): boolean {
  if (!marker || program.id !== marker.programId || program.status !== "active" || program.pausedAt !== marker.pausedAt) return false;
  const before = workoutDates.filter(d => d < marker.pausedAt);
  return idleDays(program, before, marker.pausedAt) < AUTO_PAUSE_AFTER_DAYS;
}

/** Whether `ymd` fell inside a hold the program has come back from. (The hold
 *  it's on now is `pausedAt`.) */
export function heldOn(program: SavedProgram, ymd: string): boolean {
  return (program.holds ?? []).some(h => ymd >= h.from && ymd < h.to);
}

/**
 * `program` as it stood before every hold that began after `ymd` was resumed:
 * what the cycle maths should read for a past date (utils/workout.ts
 * cycleIndexForDate reads every date through it). Each resume moved startDate
 * (and for "Today" cycleOffset) on, which re-labels the days before it;
 * undoing the later ones gives back the day that date actually had. The holds
 * undone leave the copy with it, so reading it again changes nothing. A Set
 * Workout Date since is undone the same way (its offset; the moves before it
 * still count for the days before it, utils/cycleDrift.ts realignedFrom).
 */
export function programAsOf(program: SavedProgram, ymd: string): SavedProgram {
  return timelineOn(program, ymd, h => h.from > ymd);
}

/** The cycle `program` ran with on `ymd`, kept from before its days were
 *  changed (SavedProgram.cycles), or null when it's the one it has now. */
export function cycleOn(program: Pick<SavedProgram, "cycles">, ymd: string): ProgramCycle | null {
  return program.cycles?.find(c => ymd <= c.until) ?? null;
}

/**
 * `program` as `ymd` read on the day itself: programAsOf, and the hold `ymd`
 * is in undone too, since on a held day that hold hadn't been resumed yet.
 * What a session logged on a held day is placed by (utils/sessionTrack.ts
 * placeSessions). Read through the resume instead, a held day replays the days
 * before the hold (the resume moved startDate on by the days held), so
 * resuming a hold, or carrying a finished run on through the days since it
 * ended, moved a session logged in those days to another occurrence (found by
 * the solo flows, 2026-11-21). For a day in no hold it's programAsOf.
 */
export function programAsLogged(program: SavedProgram, ymd: string): SavedProgram {
  return timelineOn(program, ymd, h => h.to > ymd);
}

/**
 * `program` with the holds `undone` picks taken back off (startDate, and
 * cycleOffset, as before they were resumed; the rest kept on the copy), on the
 * cycle it ran with on `ymd` (cycleOn): a day before its days were changed
 * reads the days it had then (user request, 2026-12-03). That cycle's offset
 * is the one it had, so only the holds there were then come off it; every
 * hold since still moved startDate.
 */
function timelineOn(program: SavedProgram, ymd: string, undone: (h: ProgramHold) => boolean): SavedProgram {
  const cycle = cycleOn(program, ymd);
  const holds = program.holds ?? [];
  const later = holds.filter(undone);
  if (later.length === 0 && !cycle) return program;
  const start = parseStoredDate(program.startDate);
  if (!start) return program;
  start.setDate(start.getDate() - later.reduce((n, h) => n + h.shift, 0));
  const days = cycle ? cycle.cycleDays : program.cycleDays;
  const from = cycle ? cycle.cycleOffset ?? 0 : program.cycleOffset ?? 0;
  const back = (cycle ? holds.slice(0, cycle.holdsThen) : holds).filter(undone).reduce((n, h) => n + h.offsetShift, 0);
  const offset = (((from - back) % days) + days) % days;
  const earlier = holds.filter(h => !undone(h));
  return {
    ...program,
    ...(cycle ? { cycleDays: cycle.cycleDays, cyclePattern: cycle.cyclePattern, dayIds: cycle.dayIds } : {}),
    startDate: formatStoredDate(start),
    cycleOffset: offset === 0 ? undefined : offset,
    holds: earlier.length > 0 ? earlier : undefined,
    // Read again for the same day, the copy is already on its cycle.
    cycles: undefined,
  };
}
