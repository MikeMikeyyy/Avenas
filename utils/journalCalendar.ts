// The Journal's month calendar (components/JournalCalendar.tsx), worked out
// apart from drawing it: what each day is, the runs drawn under the days, and
// the line under the month's name. Pure, so the training harness can hold it
// to what was logged (scripts/harness/training/checks.ts, journal-calendar/).
// A trainer's view of a client's Journal draws the same calendar from the
// client's history.

import type { CompletedWorkout, SavedProgram } from "../constants/programs";
import { getWorkoutForDate } from "./workout";
import { programRunViews } from "./programRuns";
import { restBeforeStart } from "./programStart";

/** What a day shows. `plain`: gone by with nothing logged and no program
 *  running on it, so there was no plan to miss (every such day used to read as
 *  missed). */
export type CalendarDayState = "workout" | "todayWorkout" | "today" | "rest" | "missed" | "future" | "plain";

/** What the program running on a day gone by planned for it: a workout, rest,
 *  or null when no run of any program covered it. */
export type PastPlan = (date: string) => "workout" | "rest" | null;

/**
 * Days gone by read against the run that was going on them, finished,
 * shelved or replaced since, not only the program active now (user request,
 * 2026-11-06: a program's skipped last workout reads missed once the program
 * has ended by itself, as every day it missed does). Asked of the active
 * program alone, a program that ended took its days with it: plain with
 * nothing active, rest once another was. Each run covers its first day to its
 * last (utils/programRuns.ts programRunViews: a finished run to the day it
 * finished, a shelved one to its last session, the one going on open-ended),
 * read on its own timeline; on a day two cover, the one begun or picked back
 * up later (backOn). A program never made active plans nothing, and an earlier run from before runs were
 * kept has no schedule to read: their days fall through to the active
 * program, as before. The Journal's calendar and Home's both read it.
 */
export function pastPlanFrom(programs: readonly SavedProgram[], history: readonly CompletedWorkout[]): PastPlan {
  const spans = programs.flatMap(p => programRunViews(p, history)
    .filter(v => v.ref.run !== "earlier" && !(v.ref.run === "latest" && v.program.status === "created"))
    .map(v => ({ start: v.startYMD, end: v.endYMD, program: v.program })));
  return date => {
    let hit: (typeof spans)[number] | null = null;
    let hitFrom = "";
    for (const s of spans) {
      if (s.start > date || (s.end !== null && date > s.end)) continue;
      const from = backOn(s, date);
      if (!hit || from > hitFrom) {
        hit = s;
        hitFrom = from;
      }
    }
    if (!hit) return null;
    return getWorkoutForDate(hit.program, date) ? "workout" : "rest";
  };
}

/**
 * The day a run was last begun or picked back up by `date`: its start, or the
 * day it came back from a hold (a resume, or a finished run carried on, which
 * keeps its start and holds the days it was away). One carried on while
 * another program was on its last week covered the same days: the other,
 * finished the day it was let go, had begun later than the run's own start,
 * so it took that day, the first back on the run carried on, and its own
 * workout there read missed after Catch Up had held it (found by the solo
 * flows, 2026-12-23).
 */
function backOn(span: { start: string; end: string | null; program: SavedProgram }, date: string): string {
  let from = span.start;
  for (const h of span.program.holds ?? []) {
    if (h.from < h.to && h.to <= date && h.to > from && (span.end === null || h.to <= span.end)) from = h.to;
  }
  return from;
}

export type CalendarDay = { day: number; date: string; state: CalendarDayState };

/** Days back to back in one week that were all trained, or all missed: drawn
 *  as one band under them. `start` is its first day's column, Monday 0. A run
 *  ends with its week, as the row does. */
export type CalendarRun = { kind: "trained" | "missed"; start: number; length: number };

/** A row of the calendar, Monday to Sunday: null where the month hasn't begun
 *  or has ended. */
export type CalendarWeek = { days: (CalendarDay | null)[]; runs: CalendarRun[] };

/** "YYYY-MM-DD" for a day of a month (`month` from 0). Numbers rather than a
 *  Date, since the calendar walks a month by them. */
export function ymdOf(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function stateOf(
  date: string,
  todayYMD: string,
  workoutDates: ReadonlySet<string>,
  program: SavedProgram | null,
  pastPlan: PastPlan | undefined,
): CalendarDayState {
  if (date === todayYMD) return workoutDates.has(date) ? "todayWorkout" : "today";
  // Still to come before the active program's set start: rest, as it will be
  // once it's gone by (utils/programStart.ts).
  if (date > todayYMD) return restBeforeStart(program, date, todayYMD) ? "rest" : "future";
  if (workoutDates.has(date)) return "workout";
  // The run that was going on the day, ended since or not (pastPlanFrom).
  const planned = pastPlan?.(date);
  if (planned) return planned === "workout" ? "missed" : "rest";
  if (!program) return "plain";
  // Through the shared resolver, so the month agrees with Home's week strip and
  // its calendar: days marked off, moved, held, or before the program began
  // scheduled nothing, so they're rest.
  return getWorkoutForDate(program, date) === null ? "rest" : "missed";
}

function runKind(day: CalendarDay | null): CalendarRun["kind"] | null {
  if (day?.state === "workout" || day?.state === "todayWorkout") return "trained";
  return day?.state === "missed" ? "missed" : null;
}

/** The month as rows of weeks, Monday first, each with its runs. Days gone by
 *  read against the run that covered them (`pastPlan`, pastPlanFrom); a day
 *  no run covered, against the active `program`. */
export function calendarWeeks(
  year: number,
  month: number,
  todayYMD: string,
  workoutDates: ReadonlySet<string>,
  program: SavedProgram | null,
  pastPlan?: PastPlan,
): CalendarWeek[] {
  const slots: (CalendarDay | null)[] = [];
  const padBefore = (new Date(year, month, 1).getDay() + 6) % 7;
  for (let i = 0; i < padBefore; i++) slots.push(null);
  const totalDays = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= totalDays; day++) {
    const date = ymdOf(year, month, day);
    slots.push({ day, date, state: stateOf(date, todayYMD, workoutDates, program, pastPlan) });
  }
  while (slots.length % 7 !== 0) slots.push(null);

  const weeks: CalendarWeek[] = [];
  for (let i = 0; i < slots.length; i += 7) {
    const days = slots.slice(i, i + 7);
    const runs: CalendarRun[] = [];
    days.forEach((day, col) => {
      const kind = runKind(day);
      if (!kind) return;
      const last = runs[runs.length - 1];
      if (last && last.kind === kind && last.start + last.length === col) last.length += 1;
      else runs.push({ kind, start: col, length: 1 });
    });
    weeks.push({ days, runs });
  }
  return weeks;
}

/** What a day on Home's calendar (components/ActivityCalendar.tsx) shows; null
 *  where the month hasn't begun or has ended. */
export type HomeCellState = "workout" | "todayWorkout" | "rest" | "missed" | "future" | "today" | null;

/**
 * Home's month, Monday first, a cell a day. As the Journal's month reads it,
 * but a day gone by that nothing planned (no run covered it, and the active
 * program, if any, schedules nothing there) is rest: Home has no "plain" day.
 * It was missed when no program was active, so making one inactive or
 * finishing one turned every such day from rest to missed (found by a history
 * probe of the solo flows, 2026-11-16): you can't miss a workout nothing
 * planned. Days still to come are future, but for the ones before the active
 * program's set start, which are rest (utils/programStart.ts; user pick,
 * 2026-11-16: "every upcoming day should be shown as rest unless they
 * manually do a workout in between").
 */
export function homeMonthCells(
  year: number,
  month: number,
  todayStr: string,
  workoutSet: ReadonlySet<string>,
  prog: SavedProgram | null,
  pastPlan: PastPlan,
): HomeCellState[] {
  const totalDays = new Date(year, month + 1, 0).getDate();
  const padBefore = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells: HomeCellState[] = Array(padBefore).fill(null);

  for (let day = 1; day <= totalDays; day++) {
    const ds = ymdOf(year, month, day);
    if (ds === todayStr) {
      cells.push(workoutSet.has(ds) ? "todayWorkout" : "today");
    } else if (ds > todayStr) {
      cells.push(restBeforeStart(prog, ds, todayStr) ? "rest" : "future");
    } else if (workoutSet.has(ds)) {
      cells.push("workout");
    } else {
      // The run that was going on the day, ended since or not (pastPlanFrom):
      // a finished program's skipped last workout still reads missed.
      const planned = pastPlan(ds);
      if (planned) {
        cells.push(planned === "workout" ? "missed" : "rest");
      } else if (prog && getWorkoutForDate(prog, ds) !== null) {
        // Through the shared resolver, so this agrees with the week strip above
        // it: days marked off, moved, held, or before the program began
        // scheduled nothing, so only a day it does schedule can be missed.
        cells.push("missed");
      } else {
        cells.push("rest");
      }
    }
  }

  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** The month's workouts: every session logged in it, so two in a day are two. */
export function monthWorkouts(year: number, month: number, history: CompletedWorkout[]): number {
  const prefix = ymdOf(year, month, 1).slice(0, 8);
  return history.filter(w => w.date.startsWith(prefix)).length;
}

/** The line under the month's name: "19 workouts". */
export function summaryLine(workouts: number, isCurrentMonth: boolean): string {
  if (workouts === 0) return isCurrentMonth ? "No workouts yet" : "No workouts";
  return workouts === 1 ? "1 workout" : `${workouts} workouts`;
}
