// utils/programCompare.ts
//
// The Progress page's comparison of two programs (user request and design,
// 2026-10-14, on the Program Compare canvas): the program picked first (green:
// the one on the go, or a finished one) against a FINISHED one (periwinkle),
// which can be another program or an earlier run of the same one
// (utils/programRuns.ts).
//
// Two ways things line up, each where it reads naturally:
//
//   - An exercise lines up by its SESSIONS: the Nth time it came round in
//     each program, 4th against 4th, every day it's on counted in date order.
//     A session that came round and wasn't done keeps its place and its number
//     (liftSlots), so the line goes dotted through it (user decision, 2026-10-14,
//     after seeing misses squeezed between the sessions done: "if we miss
//     session 5 and 6 it should just be dotted lines through there").
//   - The program's whole week (its volume, the radar, At a glance) lines up
//     by program day and week: day 1 is the day the run began, and held and
//     pushed days don't count, the timeline "Week 3 of 8" counts.
//
// "Same point" reads both over the first days of each, as many as the
// shorter has run (the green one's so far, while it runs); "Whole program"
// reads each as far as it went.
//
// Pure: no RN imports, so scripts/verify-program-compare.ts and the training
// simulation run it.

import { getCurrentWeek, type CompletedWorkout, type SavedProgram } from "../constants/programs";
import type { CustomExercise, SelectableMuscle } from "../constants/exercises";
import type { ExerciseDataPoint, MetricKey, MuscleGroupStat, ProgramScope } from "../constants/progress";
import { achievementsForWorkout } from "./achievements";
import { muscleCardOf, OTHER_MUSCLES } from "./allExercises";
import { MUSCLE_ORDER } from "./exerciseFavourites";
import { cycleDrift } from "./cycleDrift";
import { addDaysYMD, daysBetweenYMD, MONTH_NAMES, parseStoredDate, toYMD } from "./dates";
import { planForDay } from "./exerciseChanges";
import { currentExerciseName, exerciseIdentity, type ExerciseRef } from "./exerciseNames";
import { chartValue, drawsOn, hasTopWeight, percentChange } from "./exerciseChartLayout";
import { dayIdAt, workoutKey } from "./programDays";
import { programAsOf } from "./programHolds";
import { startsLabel, startsLater } from "./programStart";
import { buildProgramHistory, sessionStats } from "./programHistory";
import {
  collectExerciseHistory, computeMuscleGroupStats, computeWorkoutDurationMinutes, computeWorkoutReps,
  computeWorkoutTonnage, currentScopeProgram, workoutBelongsToProgram,
} from "./progressStats";
import { programRunViews, sameRun, type ProgramRunView, type RunRef } from "./programRuns";
import { sameProgram, timeLabel } from "./programCopies";
import { placeSessions, placingOccurrences } from "./sessionTrack";
import { ordinal } from "./workoutSummary";

// ─── The two sides ───────────────────────────────────────────────────────────

/** The run the page reads as green when a comparison starts: the latest run of
 *  the program picked at the top; with none picked ("Current program", "All
 *  programs"), Current program's (currentScopeProgram: the active program
 *  once a workout's logged in it, else the one finished last, so it starts
 *  from what the page shows, never a new program with nothing in it; user
 *  request, 2026-11-19); with neither, the run that finished last, so two
 *  finished programs can be compared with nothing on the go (user request,
 *  2026-10-14). Green's row changes it from there. */
export function greenRunFor(
  scope: ProgramScope,
  programs: readonly SavedProgram[],
  history: readonly CompletedWorkout[],
): ProgramRunView | null {
  if (scope.kind === "program") {
    const p = programs.find(q => q.id === scope.programId);
    return p ? programRunViews(p, history).find(v => v.ref.run === "latest") ?? null : null;
  }
  const current = currentScopeProgram(programs, history);
  if (current) return programRunViews(current, history).find(v => v.ref.run === "latest") ?? null;
  return compareCandidates(programs, history, null)[0] ?? null;
}

/** What green can be compared with: every FINISHED run with a session in it
 *  (the user's rule), any program's, an earlier run of green's own included,
 *  but not green itself. The most recently finished first. */
export function compareCandidates(
  programs: readonly SavedProgram[],
  history: readonly CompletedWorkout[],
  green: RunRef | null,
): ProgramRunView[] {
  const out: ProgramRunView[] = [];
  for (const p of programs) {
    for (const v of programRunViews(p, history)) {
      if (!v.finished || v.sessions.length === 0) continue;
      if (green && sameRun(v.ref, green)) continue;
      out.push(v);
    }
  }
  return out.sort((a, b) => (b.endYMD ?? "").localeCompare(a.endYMD ?? ""));
}

/** The active program's run on the go, if it has one. */
function currentRun(programs: readonly SavedProgram[], history: readonly CompletedWorkout[]): ProgramRunView | null {
  const active = programs.find(q => q.status === "active");
  return active ? programRunViews(active, history).find(v => v.ref.run === "latest") ?? null : null;
}

/** Green when the compare button is tapped: `greenRunFor`, unless that has
 *  nothing to be compared with (the program picked at the top is the one
 *  finished program), when the current program takes green so the picked one
 *  can go in blue, and failing that the run that finished last. So the page
 *  can compare whenever `compareReadiness` says both steps are done. */
export function compareStartGreen(
  scope: ProgramScope,
  programs: readonly SavedProgram[],
  history: readonly CompletedWorkout[],
): ProgramRunView | null {
  const picked = greenRunFor(scope, programs, history);
  const fallbacks = [picked, currentRun(programs, history), compareCandidates(programs, history, null)[0] ?? null];
  return fallbacks.find(v => v && compareCandidates(programs, history, v.ref).length > 0) ?? picked;
}

/** What can go green as a comparison starts, its first pick (user request,
 *  2026-10-16: the program picked first is green, the one it's compared with
 *  blue): the run on the go, the one picked at the top, then every finished
 *  run, the most recently finished first, each only while there's a finished
 *  run left to set beside it. Empty, there's nothing to compare yet; with one,
 *  the sheet skips the first pick. `compareStartGreen` is among them, ticked. */
export function compareFirstPicks(
  scope: ProgramScope,
  programs: readonly SavedProgram[],
  history: readonly CompletedWorkout[],
): ProgramRunView[] {
  const pickedAtTop = scope.kind === "program" ? greenRunFor(scope, programs, history) : null;
  const out: ProgramRunView[] = [];
  for (const v of [currentRun(programs, history), pickedAtTop, ...compareCandidates(programs, history, null)]) {
    if (!v || out.some(o => sameRun(o.ref, v.ref))) continue;
    if (compareCandidates(programs, history, v.ref).length > 0) out.push(v);
  }
  return out;
}

/** What comparing needs, for the compare sheet's checklist while it can't
 *  (user request, 2026-10-15): a FINISHED program with a session in it, and
 *  another to set beside it, the one on the go (the same program run again
 *  counts) or a second finished one. The second step only counts once the
 *  first is done: before anything is finished, the program on the go is the
 *  one to finish, not "another". */
export function compareReadiness(
  programs: readonly SavedProgram[],
  history: readonly CompletedWorkout[],
): { finished: boolean; another: boolean } {
  const finished = compareCandidates(programs, history, null);
  return {
    finished: finished.length > 0,
    another: finished.length > 0 && (currentRun(programs, history) !== null || finished.length > 1),
  };
}

/** Which time through its program each run is, and which runs are of one
 *  program (runTimes). */
export type RunTimes = {
  /** From 1. */
  of: (view: ProgramRunView) => number;
  /** The same program, or a copy of it (utils/programCopies.ts sameProgram). */
  same: (a: ProgramRunView, b: ProgramRunView) => boolean;
};

/**
 * Which time through its program each run is, counted as My Programs counts a
 * copy (utils/programCopies.ts timeThrough): one more than the times it was
 * finished before, as a run of the same program (an earlier run included) or
 * as another copy of it, a run going on or shelved after them all. Two copies
 * of one program (joined again on a Board, accepted again) were two runs of
 * one name, both "Block" in the sheet; and a program's own runs said "1st
 * run" where My Programs said "2nd time" (found in bug testing, 2026-12-23).
 * `uid`: whose programs these are.
 */
export function runTimes(programs: readonly SavedProgram[], history: readonly CompletedWorkout[], uid: string | null): RunTimes {
  const all = programs.flatMap((p, i) => programRunViews(p, history).map((v, j) => ({ p, v, i, j })));
  const sameAs = (a: SavedProgram, b: SavedProgram) => a.id === b.id || sameProgram(a, b, uid);
  return {
    of: view => {
      const me = all.find(x => sameRun(x.v.ref, view.ref));
      if (!me) return 1;
      const end = me.v.finished ? me.v.endYMD ?? "" : null;
      let time = 1;
      for (const x of all) {
        if (x === me || !x.v.finished || !sameAs(x.p, me.p)) continue;
        const day = x.v.endYMD ?? "";
        // Finished on the same day: the one before it in the list came first.
        if (end === null || day < end || (day === end && (x.i < me.i || (x.i === me.i && x.j < me.j)))) time += 1;
      }
      return time;
    },
    same: (a, b) => sameAs(a.program, b.program),
  };
}

/** A run's name: the program's, with which time through it is from the second
 *  on ("Push Pull Legs, 2nd time"), as My Programs' card says it. */
export function runName(view: ProgramRunView, times: RunTimes): string {
  const time = timeLabel(times.of(view));
  return time ? `${view.program.name}, ${time}` : view.program.name;
}

/** "26 Jul", or "3 May 2025" when it isn't this year. */
function shortDate(ymd: string, todayYMD: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const mon = MONTH_NAMES[(m - 1) % 12];
  return ymd.slice(0, 4) === todayYMD.slice(0, 4) ? `${d} ${mon}` : `${d} ${mon} ${y}`;
}

/** Where a run is up to, beside its name: "Week 5 of 8", "On hold",
 *  "Finished 26 Jul", "Stopped in week 3". */
export function runStatus(view: ProgramRunView, todayYMD: string): string {
  const p = view.program;
  if (view.finished) return view.endYMD ? `Finished ${shortDate(view.endYMD, todayYMD)}` : "Finished";
  if (view.ref.run === "latest" && p.status === "active") {
    if (p.pausedAt) return "On hold";
    // Set to start later (utils/programStart.ts): when, not "Week 0".
    const startsOn = startsLater(p, todayYMD);
    if (startsOn) return startsLabel(startsOn);
    return `Week ${getCurrentWeek(p, new Date(`${todayYMD}T12:00:00`))} of ${p.totalWeeks}`;
  }
  return `Stopped in week ${Math.max(1, p.currentWeek)}`;
}

/** When a finished run ran, beside its name at the top, which tells two
 *  programs of one name apart (user request, 2026-10-14): "1 Jun – 26 Jul",
 *  the year once when it isn't this year ("1 Jun – 26 Jul 2025"), and on each
 *  date when it ran into the next ("3 Nov 2025 – 26 Jan 2026"). */
export function runDates(view: ProgramRunView, todayYMD: string): string {
  const start = view.startYMD;
  const end = view.endYMD ?? todayYMD;
  const fmt = (ymd: string, withYear: boolean) => {
    const [y, m, d] = ymd.split("-").map(Number);
    return `${d} ${MONTH_NAMES[(m - 1) % 12]}${withYear ? ` ${y}` : ""}`;
  };
  const otherYear = end.slice(0, 4) !== todayYMD.slice(0, 4);
  if (start === end) return fmt(end, otherYear);
  if (start.slice(0, 4) === end.slice(0, 4)) return `${fmt(start, false)} – ${fmt(end, otherYear)}`;
  return `${fmt(start, true)} – ${fmt(end, true)}`;
}

/** A finished run in the picker: "Finished 26 Jul · 8 weeks · 31 workouts". */
export function runSummary(view: ProgramRunView, todayYMD: string): string {
  const weeks = weekOfDay(runDays(view, todayYMD));
  const n = view.sessions.length;
  return `${runStatus(view, todayYMD)} · ${weeks} ${weeks === 1 ? "week" : "weeks"} · ${n} ${n === 1 ? "workout" : "workouts"}`;
}

// ─── Program days and weeks ──────────────────────────────────────────────────

/**
 * Which day of its run `ymd` is for `program`, from 1, on the program's own
 * timeline: a day held or pushed doesn't move it on, a rest day spent moves it
 * on by two (the "Week 3 of 8" counting, getCurrentWeek). A date before a hold
 * is read as the program stood then. Null before the run began, or when its
 * start can't be read.
 */
export function programDayOf(program: SavedProgram, ymd: string): number | null {
  const p = programAsOf(program, ymd);
  const start = parseStoredDate(p.startDate);
  if (!start) return null;
  const days = daysBetweenYMD(toYMD(start), ymd);
  if (days === null) return null;
  const day = days - cycleDrift(p, ymd) + 1;
  return day >= 1 ? day : null;
}

/** The program week a program day is in, from 1. */
export const weekOfDay = (day: number): number => Math.floor((Math.max(1, day) - 1) / 7) + 1;

/** How many days `view` has run: to its last day, or for one still going, to
 *  `todayYMD` (to the day before a hold it's on). A session logged past the
 *  end still counts. At least 1. */
export function runDays(view: ProgramRunView, todayYMD: string): number {
  const p = view.program;
  let end = view.endYMD ?? todayYMD;
  if (!view.endYMD && p.pausedAt && p.pausedAt <= end) end = addDaysYMD(p.pausedAt, -1);
  const last = view.sessions.at(-1)?.date;
  if (last && last > end) end = last;
  return Math.max(1, programDayOf(p, end) ?? 1);
}

export type CompareSpan = "same" | "whole";

/** The days each side is read over: "same", the first days of each, as many
 *  as the shorter has run; "whole", each as far as it went. */
export function spanDays(
  green: ProgramRunView,
  blue: ProgramRunView,
  span: CompareSpan,
  todayYMD: string,
): { green: number; blue: number } {
  const g = runDays(green, todayYMD);
  const b = runDays(blue, todayYMD);
  if (span === "whole") return { green: g, blue: b };
  const n = Math.min(g, b);
  return { green: n, blue: n };
}

/** A run as a sentence names it: "the current Push Pull Legs program", "the
 *  2nd time through Upper Lower", or its name. Set beside `other`, a run of
 *  the same program (or a copy of it) goes by "its": "its 1st time through". */
function runPhrase(view: ProgramRunView, times: RunTimes, other?: ProgramRunView): string {
  const name = view.program.name.trim();
  if (view.ref.run === "latest" && !view.finished && view.program.status === "active") {
    return `the current ${/\bprogram(me)?$/i.test(name) ? name : `${name} program`}`;
  }
  const time = times.of(view);
  if (other && times.same(view, other)) return `its ${ordinal(time)} time through`;
  return time > 1 ? `the ${ordinal(time)} time through ${name}` : name;
}

/**
 * What At a glance reads, in words, under its title (user request, 2026-10-14):
 * "First 5 weeks of the current Push Pull Legs program, against the first 5
 * weeks of Upper Lower". Each side says how many program weeks it's read over
 * and which run it is; a side read to its end says "all", one still going "so
 * far".
 */
export function spanCaption(green: ProgramRunView, blue: ProgramRunView, span: CompareSpan, todayYMD: string, times: RunTimes): string {
  const days = spanDays(green, blue, span, todayYMD);
  const part = (view: ProgramRunView, read: number, phrase: string) => {
    const n = weekOfDay(read);
    const running = !view.finished && view.ref.run === "latest" && view.program.status === "active";
    if (read >= runDays(view, todayYMD) && (!running || span === "whole")) {
      const all = n === 1 ? (running ? "the first week" : "the one week") : `all ${n} weeks`;
      return `${all} of ${phrase}${running ? " so far" : ""}`;
    }
    return `the first ${n === 1 ? "week" : `${n} weeks`} of ${phrase}`;
  };
  const lead = part(green, days.green, runPhrase(green, times)).replace(/^the first/, "first").replace(/^the one/, "one");
  return `${lead.charAt(0).toUpperCase()}${lead.slice(1)}, against ${part(blue, days.blue, runPhrase(blue, times, green))}`;
}

/** `view`'s sessions in its first `days` program days, oldest first. */
export function sessionsWithin(view: ProgramRunView, days: number): CompletedWorkout[] {
  return view.sessions.filter(w => {
    const d = programDayOf(view.program, w.date);
    return d !== null && d <= days;
  });
}

// ─── At a glance ─────────────────────────────────────────────────────────────

export type GlanceStats = {
  /** Days trained, and days that asked for a workout (trained, missed, or
   *  trained with something else), within the span. Today's workout, not done
   *  yet, isn't counted against it. */
  workoutsDone: number;
  workoutsPlanned: number;
  /** The sessions' average length, of the ones that recorded one. */
  avgSessionSeconds: number | null;
  /** Kilos moved and working sets done, per program week of the span. */
  volumePerWeekKg: number;
  setsPerWeek: number;
  /** Personal records set (a lift's new heaviest), each one counted, as the
   *  session's PR card lists them. */
  prs: number;
};

/** `history` without the sessions of `view`'s program after its last day:
 *  those are a later run's. */
function historyForRun(view: ProgramRunView, history: readonly CompletedWorkout[]): CompletedWorkout[] {
  const end = view.endYMD;
  if (!end) return [...history];
  return history.filter(w => !(w.date > end && workoutBelongsToProgram(w, view.program)));
}

/** At a glance for one side, over its first `days` program days. */
export function glanceStats(
  view: ProgramRunView,
  days: number,
  history: readonly CompletedWorkout[],
  todayYMD: string,
): GlanceStats {
  const p = view.program;
  const runHistory = historyForRun(view, history);
  // The day states the program page draws, so the two can't disagree.
  const page = buildProgramHistory(p, runHistory, todayYMD);
  let done = 0;
  let planned = 0;
  for (const week of page.weeks) {
    for (const d of week.days) {
      const day = programDayOf(p, d.ymd);
      if (day === null || day > days) continue;
      if (d.state === "trained") done += 1;
      if (d.state === "trained" || d.state === "missed" || d.state === "replaced") planned += 1;
    }
  }
  const sessions = sessionsWithin(view, days);
  const timed = sessions.filter(w => w.durationSeconds > 0);
  const weeks = Math.max(1, days / 7);
  let volume = 0;
  let sets = 0;
  let prs = 0;
  for (const w of sessions) {
    volume += computeWorkoutTonnage(w);
    sets += sessionStats(w).sets;
    for (const a of achievementsForWorkout(w, runHistory)) if (a.category === "pr") prs += a.prs.length;
  }
  return {
    workoutsDone: done,
    workoutsPlanned: planned,
    avgSessionSeconds: timed.length ? timed.reduce((s, w) => s + w.durationSeconds, 0) / timed.length : null,
    volumePerWeekKg: volume / weeks,
    setsPerWeek: sets / weeks,
    prs,
  };
}

// ─── The program's weeks: volume and the radar ───────────────────────────────

/** `view`'s totals per program week over its first `days` days (Volume, Reps
 *  or Duration in minutes, as the Volume card reads them), week 1 first. */
export function weeklyTotals(view: ProgramRunView, days: number, metric: MetricKey): number[] {
  const out = new Array<number>(weekOfDay(days)).fill(0);
  const total = metric === "volume" ? computeWorkoutTonnage : metric === "reps" ? computeWorkoutReps : computeWorkoutDurationMinutes;
  for (const w of sessionsWithin(view, days)) {
    const day = programDayOf(view.program, w.date);
    if (day === null) continue;
    out[weekOfDay(day) - 1] += total(w);
  }
  return out;
}

/** The radar's numbers for one side, per program week of its first `days`
 *  days, so a longer program doesn't win by being longer. */
export function muscleStatsPerWeek(
  view: ProgramRunView,
  days: number,
  customExercises: CustomExercise[],
): Record<SelectableMuscle, MuscleGroupStat> {
  const stats = computeMuscleGroupStats(sessionsWithin(view, days), customExercises);
  const weeks = Math.max(1, days / 7);
  const out = { ...stats };
  for (const k of Object.keys(out) as SelectableMuscle[]) {
    out[k] = { volume: out[k].volume / weeks, sessions: out[k].sessions / weeks, sets: out[k].sets / weeks };
  }
  return out;
}

// ─── Exercises ───────────────────────────────────────────────────────────────

/** One exercise in the comparison: each side's sessions of it, oldest first
 *  (empty on the side that doesn't have it). */
export type CompareLift = {
  /** Its identity (utils/exerciseNames.ts exerciseIdentity). */
  key: string;
  /** The name it goes by now. */
  name: string;
  /** Which custom exercise of that name it is. */
  customId?: string;
  green: ExerciseDataPoint[];
  blue: ExerciseDataPoint[];
};

/** A run's exercises in the order it first did them, each with its sessions
 *  (collectExerciseHistory, every day it's on). */
function liftsOf(view: ProgramRunView): Map<string, { name: string; customId?: string; points: ExerciseDataPoint[] }> {
  const out = new Map<string, { name: string; customId?: string; points: ExerciseDataPoint[] }>();
  for (const w of view.sessions) {
    for (const ex of w.exercises) {
      const key = ex.name ? exerciseIdentity(ex) : "";
      if (!key || out.has(key)) continue;
      const points = collectExerciseHistory(view.sessions, ex);
      if (points.length > 0) {
        out.set(key, {
          name: ex.customId ? ex.name : currentExerciseName(ex.name),
          ...(ex.customId ? { customId: ex.customId } : {}),
          points,
        });
      }
    }
  }
  return out;
}

/** The exercises both runs did, in green's order, then each one's own. Matched
 *  by the exercise's identity, so a renamed one still matches. */
export function compareLifts(green: ProgramRunView, blue: ProgramRunView): {
  both: CompareLift[];
  onlyGreen: CompareLift[];
  onlyBlue: CompareLift[];
} {
  const g = liftsOf(green);
  const b = liftsOf(blue);
  const both: CompareLift[] = [];
  const onlyGreen: CompareLift[] = [];
  const ided = (v: { customId?: string }) => (v.customId ? { customId: v.customId } : {});
  for (const [key, v] of g) {
    const other = b.get(key);
    (other ? both : onlyGreen).push({ key, name: v.name, ...ided(v), green: v.points, blue: other?.points ?? [] });
  }
  const onlyBlue: CompareLift[] = [];
  for (const [key, v] of b) if (!g.has(key)) onlyBlue.push({ key, name: v.name, ...ided(v), green: [], blue: v.points });
  return { both, onlyGreen, onlyBlue };
}

/** One muscle's exercises on the comparison's exercise list. */
export type LiftMuscleGroup = { label: string; lifts: CompareLift[] };

/**
 * A list of the comparison's exercises in one group per muscle (user pick,
 * 2026-11-29, D on the Compare Exercise List canvas): the muscle each is under
 * on All programs' list (utils/allExercises.ts muscleCardOf, a custom one's
 * first muscle, else Other), in the exercise picker's order, Other last, a
 * muscle with none left out, each group's exercises in the order given.
 * `customs` is every custom exercise a lift can be, deleted ones included.
 */
export function liftsByMuscle(lifts: readonly CompareLift[], customs: CustomExercise[]): LiftMuscleGroup[] {
  const byMuscle = new Map<string, CompareLift[]>();
  for (const l of lifts) {
    const muscle = muscleCardOf(l, customs);
    const list = byMuscle.get(muscle);
    if (list) list.push(l);
    else byMuscle.set(muscle, [l]);
  }
  return [...MUSCLE_ORDER, OTHER_MUSCLES].flatMap(label => {
    const list = byMuscle.get(label);
    return list ? [{ label, lifts: list }] : [];
  });
}

/** How many of a list's muscle groups show before its Show all: whole
 *  muscles, until at least `rows` exercises are in, so Show all never splits
 *  a muscle (the same pick). Every group when they all fit. */
export function wholeGroupsShown(groups: readonly LiftMuscleGroup[], rows: number): number {
  let count = 0;
  for (let i = 0; i < groups.length; i++) {
    if (count >= rows) return i;
    count += groups[i].lifts.length;
  }
  return groups.length;
}

/** Whether a day's exercises (a session's plan, or the program's now:
 *  utils/exerciseChanges.ts planForDay) have the exercise `key`. */
export function planHas(plan: readonly { name: string; customId?: string }[] | undefined, key: string): boolean {
  return !!plan?.some(p => !!p.name && exerciseIdentity(p) === key);
}

/** A session's planned exercises: its plan when it saved one (0046), else
 *  what it swapped out (an exercise left out without a plan leaves no trace).
 *  `key` is the exercise's exerciseIdentity. */
export function plannedIn(w: CompletedWorkout, key: string): boolean {
  if (w.plan) return planHas(w.plan, key);
  return w.exercises.some(e => !!e.swappedFrom && exerciseIdentity({ name: e.swappedFrom, customId: e.swappedFromId }) === key);
}

/** Whether a session's day had the exercise `key` in it when it was trained:
 *  its plan says; one saved before plans (0046), with nothing else to go by,
 *  had it when it did it (`did`) or swapped it out. */
export function plannedThen(w: CompletedWorkout, key: string, did: boolean): boolean {
  return w.plan ? planHas(w.plan, key) : did || plannedIn(w, key);
}

/**
 * Whether a time a program day came round with nothing logged in it missed an
 * exercise: only when the day had it then, which nothing records for a day
 * skipped, so it's read off the times either side of it the day was trained,
 * the nearest before and the nearest after (past the last, the day as the
 * program has it now, `heldNow`), both having it; with none trained before
 * it, the one after says. Where the two differ, the program was changed
 * somewhere between, and the day isn't called a miss (user report,
 * 2026-12-03: changed a few weeks in, an exercise taken out was missed on
 * every day skipped after it went, and one put in on every day skipped before
 * it came). `held` is what each time the day was trained had (plannedThen),
 * by its place among the times it came round; `at` is the skipped one's.
 */
export function plannedWhenSkipped(held: ReadonlyMap<number, boolean>, at: number, heldNow: boolean): boolean {
  let before = -1;
  let after = Infinity;
  for (const k of held.keys()) {
    if (k < at && k > before) before = k;
    if (k > at && k < after) after = k;
  }
  const later = after === Infinity ? heldNow : held.get(after) === true;
  return before < 0 ? later : held.get(before) === true && later;
}

/**
 * The days a run missed `name` on, oldest first: each time a day that has the
 * exercise came round in the run (occurrencesOfDay, the session track's
 * schedule) and it wasn't done: the day missed while it had the exercise
 * (plannedWhenSkipped: never a day skipped after it was taken out of the
 * program, or before it was put in), trained without it while it was planned
 * (nothing ticked counts), or with something else in its place. A day has it
 * when the run did it there, or the program plans it there now. The
 * day's session is the one the workout cards put there (placeSessions), so a
 * session logged a day late still fills it, and one done ahead of it, its day
 * picked earlier in the week, does too. A day it was done on anyway, in
 * another session (another of its days, a custom workout), isn't missed: that
 * session stands in the row instead. Only days already past count (today's
 * isn't missed yet). An earlier run from before runs were kept has no
 * schedule to read, so it has none. The exercise chart reads a miss the same
 * way, one program day at a time (utils/exerciseDaySlots.ts).
 */
export function missedDates(
  view: ProgramRunView,
  exercise: string | ExerciseRef,
  points: readonly ExerciseDataPoint[],
  todayYMD: string,
): string[] {
  const missed: string[] = [];
  if (view.ref.run === "earlier" || points.length === 0) return missed;
  const key = exerciseIdentity(typeof exercise === "string" ? { name: exercise } : exercise);
  const p = view.program;
  const doneIds = new Set(points.map(q => q.workoutId));
  const doneOn = new Set(points.map(q => q.date));

  const dayIds = new Set<string>();
  for (const w of view.sessions) if (w.dayId && doneIds.has(w.id)) dayIds.add(w.dayId);
  p.cyclePattern.forEach((label, i) => {
    if (!label || label.trim().toLowerCase() === "rest") return;
    if ((p.workouts?.[workoutKey(i, label)] ?? []).some(e => !!e.name && exerciseIdentity(e) === key)) dayIds.add(dayIdAt(p, i));
  });

  const yesterday = addDaysYMD(todayYMD, -1);
  const through = view.endYMD && view.endYMD < yesterday ? view.endYMD : yesterday;
  // Placed against what the cards place them against: up to today, or the day
  // the run stopped, and the next one after.
  const placedThrough = view.endYMD && view.endYMD < todayYMD ? view.endYMD : todayYMD;
  for (const dayId of dayIds) {
    const occurrences = placingOccurrences(p, dayId, placedThrough);
    const { dates } = occurrences;
    const sessions = view.sessions.filter(w => w.dayId === dayId);
    const placed = placeSessions(p, dayId, occurrences, sessions);
    // What each time the day was trained had, for the times it was skipped.
    const held = new Map<number, boolean>();
    for (const w of sessions) {
      const at = placed[w.id];
      if (at !== undefined) held.set(at, held.get(at) === true || plannedThen(w, key, doneIds.has(w.id)));
    }
    const heldNow = planHas(planForDay(p, dayId), key);
    dates.forEach((o, i) => {
      if (o < view.startYMD || o > through) return;
      // Done in any session of the day there (a day trained twice in a week
      // has two), or trained there by sessions none of which planned it.
      const there = sessions.filter(w => placed[w.id] === i);
      if (there.some(w => doneIds.has(w.id))) return;
      if (there.length > 0 && !there.some(w => plannedIn(w, key))) return;
      if (doneOn.has(o)) return;
      // Skipped altogether: a miss only while the day had it.
      if (there.length === 0 && !plannedWhenSkipped(held, i, heldNow)) return;
      missed.push(o);
    });
  }
  return missed.sort();
}

/** One place in a lift's row: a session of it, or a time it came round and
 *  wasn't done (the day it was missed on). */
export type LiftSlot =
  | { point: ExerciseDataPoint; missed?: undefined }
  | { point?: undefined; missed: string };

/**
 * A lift's row in the comparison: every time it came round in the run, its
 * sessions and the days it was missed (missedDates) in date order, a miss
 * before a session of the same day. Slot k is "the (k+1)th session", done or
 * missed, so each program's 5th stands over the same number whatever either
 * missed on the way.
 */
export function liftSlots(points: readonly ExerciseDataPoint[], missed: readonly string[]): LiftSlot[] {
  const out: LiftSlot[] = [];
  let m = 0;
  for (const point of points) {
    while (m < missed.length && missed[m] <= point.date) out.push({ missed: missed[m++] });
    out.push({ point });
  }
  while (m < missed.length) out.push({ missed: missed[m++] });
  return out;
}

/** The heaviest a session lifted at bodyweight: its best set's reps. */
const bestReps = (q: ExerciseDataPoint) => q.sets.reduce((m, s) => (s.reps > m ? s.reps : m), 0);

/**
 * Green against blue at the same point: the latest place in the row both did
 * (each one's Nth session, missed ones counted, so the number is the one on
 * the chart). By top set when both lifted a weight, by the best set's reps
 * when both were at bodyweight; null otherwise. `diff` is green's less blue's:
 * positive is ahead. On an assisted exercise less help is ahead
 * (utils/assisted.ts), so `diff` is blue's help less green's.
 */
export function aheadAtSamePoint(
  green: readonly LiftSlot[],
  blue: readonly LiftSlot[],
): { session: number; diff: number; by: "weight" | "reps" } | null {
  for (let k = Math.min(green.length, blue.length) - 1; k >= 0; k--) {
    const g = green[k].point;
    const b = blue[k].point;
    if (!g || !b) continue;
    // A weight includes no help at all on an assisted exercise (hasTopWeight).
    if (hasTopWeight(g) && hasTopWeight(b)) {
      const diff = g.isAssisted ? b.topWeight - g.topWeight : g.topWeight - b.topWeight;
      return { session: k + 1, diff, by: "weight" };
    }
    if (!hasTopWeight(g) && !hasTopWeight(b) && !g.isHold && !b.isHold) return { session: k + 1, diff: bestReps(g) - bestReps(b), by: "reps" };
    return null;
  }
  return null;
}

/** A lift's change across a run, first session to `upTo` (all of them by
 *  default), by top set: null with fewer than two weighted sessions. An
 *  assisted lift's gain is its help coming down (utils/assisted.ts), so its
 *  change is the other way round, as its chart reads. */
export function liftChange(points: readonly ExerciseDataPoint[], upTo: number = points.length): number | null {
  const drawn = points.slice(0, upTo).filter(q => drawsOn(q, "strength"));
  if (drawn.length < 2) return null;
  const last = drawn[drawn.length - 1];
  const pct = percentChange(chartValue(drawn[0], "strength"), chartValue(last, "strength"));
  return pct !== null && last.isAssisted ? -pct : pct;
}

/** What a lift's little chart on the comparison's exercise list reads from a
 *  session: its top set when the chart is drawn by weight (`weighted`: either
 *  program lifted one), else its best set's reps, a hold's seconds; null with
 *  nothing to read. Its line (utils/compareChartLayout.ts progressLine) and
 *  the change beside it (lineChange) both read this. */
export function lineValue(p: ExerciseDataPoint, weighted: boolean): number | null {
  if (weighted) return hasTopWeight(p) ? p.topWeight : null;
  const reps = bestReps(p);
  return reps > 0 ? reps : null;
}

/**
 * A lift's change as its little chart on the comparison's exercise list draws
 * it, first session to last (lineValue): its top set (liftChange) when the
 * chart is drawn by weight, else its best set's reps, a hold's seconds, which
 * is what that chart's line is (user decision, 2026-11-29: a bodyweight lift
 * said "5 sessions", which the rows' number column has no room for). Where
 * the line ends (progressLine). Null with fewer than two sessions to read.
 */
export function lineChange(points: readonly ExerciseDataPoint[], weighted: boolean): number | null {
  if (weighted) return liftChange(points);
  const reps = points.map(p => lineValue(p, false)).filter((r): r is number => r !== null);
  return reps.length < 2 ? null : percentChange(reps[0], reps[reps.length - 1]);
}

/**
 * At a glance's "Strength, shared lifts": the average change in top set over
 * the lifts both runs did with a weight. "same", each lift over as many
 * sessions as the side with fewer did; "whole", each side over all of its
 * own. Null on a side with none to measure.
 */
export function sharedStrength(lifts: readonly CompareLift[], span: CompareSpan): { green: number | null; blue: number | null } {
  const g: number[] = [];
  const b: number[] = [];
  for (const l of lifts) {
    if (!l.green.length || !l.blue.length) continue;
    const n = span === "same" ? Math.min(l.green.length, l.blue.length) : undefined;
    const cg = liftChange(l.green, n);
    const cb = liftChange(l.blue, n);
    if (cg === null || cb === null) continue;
    g.push(cg);
    b.push(cb);
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  return { green: avg(g), blue: avg(b) };
}
