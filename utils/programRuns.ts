// utils/programRuns.ts
//
// A program's runs: the one it's on (the program's own fields) and the ones it
// was started again after (SavedProgram.runs, migration 0047). Making a
// finished or shelved program active again starts it over under the same
// program, re-dating its own fields, so activateProgram keeps the run that's
// ending here (endingRun) and everything that reads a past run reads it
// through programAsRun, the program as that run left it.
//
// A program run again before runs were kept has sessions from before its
// current run and no record of when that run began: they're one "earlier run"
// (earlierRun), dated by its own sessions.
//
// Pure: no RN imports, so the verify scripts can run it.

import type { CompletedWorkout, ProgramRun, SavedProgram } from "../constants/programs";
import { addDaysYMD, formatStoredDate, parseStoredDate, toYMD } from "./dates";
import { runStartYMD } from "./programHolds";
import { workoutBelongsToProgram } from "./progressStats";

const ymdOf = (stored: string | undefined): string | null => {
  const d = parseStoredDate(stored);
  return d ? toYMD(d) : null;
};

/**
 * The run `program` is ending as it's made active again, the new run starting
 * `startStr` (stored format; today, or a day picked ahead, utils/
 * programStart.ts), or null when there's nothing to keep: it never ran (not
 * started), it's the active one, or its start can't be read. A finished run
 * ends on the day it was finished; a shelved one, the day before the new run
 * (the day it was shelved isn't recorded, and nothing of it is logged after).
 * The day before the new run, not before today: with the new one starting
 * later, a workout logged today in the run ending fell in neither. And never
 * on or after the day the new run starts: finished and started again the same
 * day, that day was in both runs, a session logged on it counted in each
 * (found by the solo flows, 2026-11-17).
 */
export function endingRun(program: SavedProgram, startStr: string): ProgramRun | null {
  if (program.status !== "completed" && program.status !== "paused") return null;
  const start = runStartYMD(program);
  const newStart = ymdOf(startStr);
  if (!start || !newStart) return null;
  const finished = program.status === "completed" ? ymdOf(program.completedDate) : null;
  const endDate = finished && finished < newStart ? finished : addDaysYMD(newStart, -1);
  if (endDate < start) return null;
  return {
    startDate: program.startDate,
    // The cycles it ran with before its days were last changed go with it.
    ...(program.cycles?.length ? { cycles: program.cycles } : {}),
    ...(program.cycleOffset !== undefined ? { cycleOffset: program.cycleOffset } : {}),
    ...(program.holds?.length ? { holds: program.holds } : {}),
    ...(program.skippedDates?.length ? { skippedDates: program.skippedDates } : {}),
    ...(program.pushedDates?.length ? { pushedDates: program.pushedDates } : {}),
    ...(program.pulledDates?.length ? { pulledDates: program.pulledDates } : {}),
    totalWeeks: program.totalWeeks,
    cycleDays: program.cycleDays,
    cyclePattern: program.cyclePattern,
    ...(program.dayIds ? { dayIds: program.dayIds } : {}),
    currentWeek: program.currentWeek,
    status: program.status,
    endDate,
  };
}

/**
 * `program`'s kept runs as they stand once a new run starts `startStr`
 * (stored format): each ending before it, so no day is in two runs. A shelved
 * run ends the day before the run that followed it (endingRun), and when that
 * run was let go before it began (utils/programLifecycle.ts unbegun) and the
 * program was started again sooner, the shelved run's days ran on into the
 * new one's (found by the solo flows, 2026-11-17). A run left with no days
 * (from the day it BEGAN, runStartYMD: its startDate is where its last resume
 * moved it) is dropped.
 */
export function runsBefore(program: SavedProgram, startStr: string): ProgramRun[] | undefined {
  const runs = program.runs;
  const newStart = ymdOf(startStr);
  if (!runs?.length || !newStart) return runs ? [...runs] : undefined;
  const last = addDaysYMD(newStart, -1);
  const kept = runs
    .map(r => (r.endDate > last ? { ...r, endDate: last } : r))
    .filter(r => {
      const began = runStartYMD(programAsRun(program, r));
      return !began || began <= r.endDate;
    });
  return kept.length > 0 ? kept : undefined;
}

/** `program` as `run` left it: its timeline, cycle and how it ended, with the
 *  program's own name and exercises. Read a past run through this wherever the
 *  program's own fields would be read (the cycle maths, its week, its page). */
export function programAsRun(program: SavedProgram, run: ProgramRun): SavedProgram {
  return {
    ...program,
    startDate: run.startDate,
    cycleOffset: run.cycleOffset,
    holds: run.holds,
    skippedDates: run.skippedDates,
    pushedDates: run.pushedDates,
    pulledDates: run.pulledDates,
    totalWeeks: run.totalWeeks,
    cycleDays: run.cycleDays,
    cyclePattern: run.cyclePattern,
    dayIds: run.dayIds,
    // Its own cycles from before its days were changed, never the latest run's.
    cycles: run.cycles,
    currentWeek: run.currentWeek,
    status: run.status,
    completedDate: run.status === "completed" ? formatStoredDate(new Date(`${run.endDate}T12:00:00`)) : undefined,
    pausedAt: undefined,
    runs: undefined,
  };
}

/** Which run of which program: an index into its `runs`, its current run
 *  ("latest"), or the sessions from before runs were kept ("earlier"). */
export type RunRef = { programId: string; run: number | "latest" | "earlier" };

export const sameRun = (a: RunRef | null | undefined, b: RunRef | null | undefined): boolean =>
  !!a && !!b && a.programId === b.programId && a.run === b.run;

/** One run, ready to read. */
export type ProgramRunView = {
  ref: RunRef;
  /** The program as the run left it (programAsRun), or as it is for the
   *  latest; an earlier run's is dated by its own sessions. */
  program: SavedProgram;
  /** Its first and last days, "YYYY-MM-DD"; the last is null while it runs
   *  (one made inactive stopped at its last session). */
  startYMD: string;
  endYMD: string | null;
  /** Finished, rather than shelved or still going. */
  finished: boolean;
  /** Its sessions, oldest first. */
  sessions: CompletedWorkout[];
  /** Which run of this program it was, from 1 (the AI's "run 2"; a name on
   *  screen says which time through it is, programCompare.ts runTimes); null when the
   *  program has only ever had the one. */
  number: number | null;
};

const byCompleted = (a: CompletedWorkout, b: CompletedWorkout) => a.completedAt.localeCompare(b.completedAt);

/** The first and the last day `sessions` were trained on. Not the dates of the
 *  first and last logged: a session logged later can be dated earlier (the
 *  Journal logs a past one), and a run read as ending on its date stopped a
 *  week short of the cards and the program page. */
function trainedSpan(sessions: readonly CompletedWorkout[]): { first: string; last: string } | null {
  if (sessions.length === 0) return null;
  let first = sessions[0].date;
  let last = first;
  for (const w of sessions) {
    if (w.date < first) first = w.date;
    if (w.date > last) last = w.date;
  }
  return { first, last };
}

/** `history`'s sessions of `program` dated `startYMD` to `endYMD` (open-ended
 *  when null), oldest first. */
export function sessionsBetween(
  program: SavedProgram,
  history: readonly CompletedWorkout[],
  startYMD: string,
  endYMD: string | null,
): CompletedWorkout[] {
  return history
    .filter(w => workoutBelongsToProgram(w, program) && w.date >= startYMD && (endYMD === null || w.date <= endYMD))
    .sort(byCompleted);
}

/**
 * Whether a session dated `ymd` can be part of `program`: on or after the day
 * its latest run began, or inside one of its kept runs. One dated before them
 * all reads as a run of its own (earlierRun), finished, that never happened: a
 * program set to start later with a custom workout added to it the week before
 * came up on Compare as a finished run to compare with, and as the green one
 * (found by verify-training-months --deep, 2026-11-21). Where a session is
 * added to a program (the Workout tab's custom workout, the Journal's picker)
 * it's offered only on a day the program takes. A program never made active
 * takes any day: it's read from what's logged onto it.
 */
export function takesSessionOn(program: SavedProgram, ymd: string): boolean {
  if (program.status === "created") return true;
  const latest = runStartYMD(program);
  if (latest === null || ymd >= latest) return true;
  return (program.runs ?? []).some(run => {
    const start = runStartYMD(programAsRun(program, run));
    return start !== null && ymd >= start && ymd <= run.endDate;
  });
}

/**
 * The sessions of a program run again before runs were kept: its own sessions
 * dated before its first recorded run (or before its current run, with none
 * recorded), read as one run dated by them. Null when there are none.
 */
export function earlierRun(program: SavedProgram, history: readonly CompletedWorkout[]): ProgramRunView | null {
  // The day the first kept run BEGAN: its startDate is where its last resume
  // moved it, and read from there, its own days before a hold came back as an
  // earlier run beside it.
  const firstKept = runStartYMD(program.runs?.length ? programAsRun(program, program.runs[0]) : program);
  if (!firstKept) return null;
  const sessions = history
    .filter(w => w.programId === program.id && w.date < firstKept)
    .sort(byCompleted);
  const span = trainedSpan(sessions);
  if (!span) return null;
  const startYMD = span.first;
  const endYMD = span.last;
  return {
    ref: { programId: program.id, run: "earlier" },
    program: {
      ...program,
      startDate: formatStoredDate(new Date(`${startYMD}T12:00:00`)),
      cycleOffset: undefined,
      holds: undefined,
      skippedDates: undefined,
      pushedDates: undefined,
      pulledDates: undefined,
      status: "completed",
      completedDate: formatStoredDate(new Date(`${endYMD}T12:00:00`)),
      pausedAt: undefined,
      runs: undefined,
      // The latest run's cycles are its own; this one kept none.
      cycles: undefined,
    },
    startYMD,
    endYMD,
    finished: true,
    sessions,
    number: null,
  };
}

/**
 * Every run of `program` with its sessions: the earlier one from before runs
 * were kept (if any), each recorded run, then the latest (the program's own
 * fields). A run that hasn't started (a program never made active) is left out.
 */
export function programRunViews(program: SavedProgram, history: readonly CompletedWorkout[]): ProgramRunView[] {
  const out: ProgramRunView[] = [];
  const earlier = earlierRun(program, history);
  if (earlier) out.push(earlier);
  (program.runs ?? []).forEach((run, i) => {
    const asRun = programAsRun(program, run);
    const startYMD = runStartYMD(asRun);
    if (!startYMD) return;
    const sessions = sessionsBetween(asRun, history, startYMD, run.endDate);
    out.push({
      ref: { programId: program.id, run: i },
      program: asRun,
      startYMD,
      // A shelved run kept no record of the day it was shelved (its endDate
      // is the day before it started again): its last session stands in, as
      // on the program page.
      endYMD: run.status === "completed" ? run.endDate : trainedSpan(sessions)?.last ?? startYMD,
      finished: run.status === "completed",
      sessions,
      number: null,
    });
  });
  const latestStart = runStartYMD(program);
  if (latestStart) {
    const finishedOn = program.status === "completed" ? ymdOf(program.completedDate) : null;
    const sessions = sessionsBetween(program, history, latestStart, finishedOn);
    // Made inactive, it stopped where it stopped: its last session stands in
    // for the day, as for a shelved run above. Open-ended, it went on counting
    // the weeks since (user request, 2026-10-16).
    const end = program.status === "active" ? null : finishedOn ?? trainedSpan(sessions)?.last ?? latestStart;
    // One never made active has nothing to read, unless the Journal logged a
    // session onto it.
    if (program.status !== "created" || sessions.length > 0) {
      out.push({
        ref: { programId: program.id, run: "latest" },
        program,
        startYMD: latestStart,
        endYMD: end,
        finished: program.status === "completed",
        sessions,
        number: null,
      });
    }
  }
  // Numbered only when there's more than one to tell apart.
  if (out.length > 1) out.forEach((v, i) => { v.number = i + 1; });
  return out;
}

/**
 * Which program was being run on a day: each run of every program from the
 * day it began to the day it ended (a finished one's), never past the day
 * before the next run of any program began, as one runs at a time. A shelved
 * run kept no record of the day it was shelved, so the next run begun stands
 * in for it, and with none its last session (programRunViews). Its last
 * session alone stood in before: a one-off of a shelved program's day long
 * after (Change Workout Day) stretched its run over days another program had
 * (found by a code review, 2026-11-26). The id of the one being run, or null.
 */
export function programRunOn(
  programs: readonly SavedProgram[],
  history: readonly CompletedWorkout[],
): (ymd: string) => string | null {
  const views = programs.flatMap(p => programRunViews(p, history).map(v => ({ id: p.id, v })));
  const starts = views.map(({ v }) => v.startYMD).sort();
  const spans = views.map(({ id, v }) => {
    const next = starts.find(s => s > v.startYMD);
    const cap = next ? addDaysYMD(next, -1) : null;
    const shelved = !v.finished && v.endYMD !== null;
    const to = shelved ? cap ?? v.endYMD : cap && (v.endYMD === null || v.endYMD > cap) ? cap : v.endYMD;
    return { id, from: v.startYMD, to };
  });
  return ymd => spans.find(s => s.from <= ymd && (s.to === null || ymd <= s.to))?.id ?? null;
}

/** The run `ref` names, or null when it's gone (the program deleted, or a run
 *  that no longer has sessions to read). */
export function findRunView(
  ref: RunRef,
  programs: readonly SavedProgram[],
  history: readonly CompletedWorkout[],
): ProgramRunView | null {
  const program = programs.find(p => p.id === ref.programId);
  if (!program) return null;
  return programRunViews(program, history).find(v => v.ref.run === ref.run) ?? null;
}
