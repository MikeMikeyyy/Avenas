// utils/progressStats.ts
//
// Pure derivation helpers for the Progress page. No React, no AsyncStorage.
// Every function is idempotent and takes its inputs explicitly so the screen
// can re-run them inside useMemo on every focus refresh.
//
// Conventions:
//   - Weight & reps are stored as strings in CompletedSet. We parseFloat; NaN
//     and weight<=0 are skipped from tonnage / PR math. ("BW" / "" / "0".)
//   - Only working sets with done===true contribute to tonnage and PRs.
//   - Exercise names match through `exerciseKey` (case-insensitive, trimmed, and
//     a renamed exercise's former name counts as its current one); day and
//     workout names through the plain `key`.
//   - Date math always uses Date objects + toYMD; never string arithmetic.

import { CompletedWorkout, ProgramDayRef, SavedProgram } from "../constants/programs";
import type { CustomExercise, SelectableMuscle } from "../constants/exercises";
import { MONTH_NAMES, toYMD, parseStoredDate } from "./dates";
import { customDayKeyer, historicalDays, markDayRefLabels, programDaysWithExtras } from "./programDays";
import { runStartYMD } from "./programHolds";
import { startsLater } from "./programStart";
import { musclesForExercise, RADAR_GROUPS } from "./muscleGroups";
import { currentExerciseName, exerciseIdentity, type ExerciseRef } from "./exerciseNames";
import { isAssisted, liftBeats } from "./assisted";
import { loggedKg } from "./units";
import type {
  ExerciseDataPoint,
  ExerciseSetPoint,
  LoggedExerciseRow,
  MuscleGroupStat,
  PRs,
  ProgramScope,
  RangeKey,
  RangeOption,
  VolumeBucket,
} from "../constants/progress";
import { RANGE_OPTIONS } from "../constants/progress";

// ─── small helpers ───────────────────────────────────────────────────────────

function key(name: string): string {
  return name.trim().toLowerCase();
}

function parsePositive(s: string): number {
  const n = parseFloat(s);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n;
}

const SHORT_WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function ymdToDate(ymd: string): Date {
  // ymd is "YYYY-MM-DD" local — split + construct avoids UTC shift.
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

/**
 * Whole calendar days from local-midnight `a` to local-midnight `b`, DST-safe.
 * Comparing getTime() directly and dividing by 86_400_000 is wrong across a
 * daylight-saving boundary (a local day there is 23h/25h, not 24h), which can
 * misbucket a workout by a day. Projecting the y/m/d components onto UTC removes
 * the DST offset so the difference is always an exact multiple of a day.
 */
function calendarDaysBetween(a: Date, b: Date): number {
  const au = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const bu = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((bu - au) / 86400000);
}

// ─── public: per-workout metric aggregators ──────────────────────────────────

/** Kilos moved in completed working sets. A timed hold moves no volume (its
 *  "reps" are seconds held: CompletedExercise.isIsometric), so it's left out. */
export function computeWorkoutTonnage(w: CompletedWorkout): number {
  let total = 0;
  for (const ex of w.exercises) {
    // A hold moves no volume, and an assisted exercise's weight is help, not
    // weight lifted (utils/assisted.ts).
    if (ex.isIsometric || isAssisted(ex)) continue;
    for (const s of ex.sets) {
      if (s.type !== "working" || !s.done) continue;
      const wt = parsePositive(s.weight);
      const r = parsePositive(s.reps);
      if (wt === 0 || r === 0) continue;
      total += wt * r;
    }
  }
  return total;
}

/** Total reps across working+done sets. Sets with no parseable reps are
 *  skipped, and so is a timed hold, whose "reps" are seconds. */
export function computeWorkoutReps(w: CompletedWorkout): number {
  let total = 0;
  for (const ex of w.exercises) {
    if (ex.isIsometric) continue;
    for (const s of ex.sets) {
      if (s.type !== "working" || !s.done) continue;
      total += parsePositive(s.reps);
    }
  }
  return total;
}

/** Per-workout total duration in minutes. Used as the bucket aggregate so the
 *  chart's Y-axis can show clean minute counts; the header re-expands minutes
 *  back to seconds for `fmtDuration` to format as "1h 23m" / "47m". */
export function computeWorkoutDurationMinutes(w: CompletedWorkout): number {
  if (!Number.isFinite(w.durationSeconds) || w.durationSeconds <= 0) return 0;
  return w.durationSeconds / 60;
}

// ─── public: muscle-group breakdown (Strength radar) ─────────────────────────

/** Empty per-group accumulator with every radar group present at zero. */
function emptyMuscleStats(): Record<SelectableMuscle, MuscleGroupStat> {
  const out = {} as Record<SelectableMuscle, MuscleGroupStat>;
  for (const g of RADAR_GROUPS) out[g] = { volume: 0, sessions: 0, sets: 0 };
  return out;
}

/**
 * Aggregate volume / session-frequency / set-count per muscle group across the
 * given workouts. Exercise→group resolution goes through musclesForExercise,
 * so both bundled (single primaryMuscle) and custom (multi-muscle) exercises
 * are handled.
 *
 * Even-split rule for multi-muscle custom exercises (N listed groups):
 *   - volume & sets: each exercise's contribution is divided by N across its
 *     groups, so page-wide volume totals stay correct (no double counting).
 *   - frequency: per session we take, per group, the *largest* single-exercise
 *     credit (1 for a bundled/1-muscle exercise, 1/N for an N-muscle custom)
 *     and sum that across sessions. A bundled exercise therefore yields whole
 *     session counts; an isolated 2-muscle custom contributes 0.5 to each.
 *
 * Uncategorized exercises (no catalogue/custom match) are skipped.
 */
export function computeMuscleGroupStats(
  workouts: CompletedWorkout[],
  customExercises: CustomExercise[],
): Record<SelectableMuscle, MuscleGroupStat> {
  const stats = emptyMuscleStats();

  for (const w of workouts) {
    // Per-session best frequency credit per group (see rule above).
    const sessionCredit = {} as Record<SelectableMuscle, number>;

    for (const ex of w.exercises) {
      const groups = musclesForExercise(ex, customExercises);
      if (groups.length === 0) continue;
      const share = 1 / groups.length;

      let exVolume = 0;
      let exSets = 0;
      // A hold's "reps" are seconds, and an assisted exercise's weight is
      // help (utils/assisted.ts): neither is volume.
      const weighs = !ex.isIsometric && !isAssisted(ex);
      for (const s of ex.sets) {
        if (s.type !== "working" || !s.done) continue;
        const wt = parsePositive(s.weight);
        const r = parsePositive(s.reps);
        exSets += 1; // a completed working set, regardless of weight (e.g. BW)
        if (wt > 0 && r > 0 && weighs) exVolume += wt * r;
      }
      if (exSets === 0) continue; // no completed working sets → didn't train anything

      for (const g of groups) {
        stats[g].volume += exVolume * share;
        stats[g].sets += exSets * share;
        const prev = sessionCredit[g] ?? 0;
        if (share > prev) sessionCredit[g] = share;
      }
    }

    for (const g of RADAR_GROUPS) {
      const credit = sessionCredit[g];
      if (credit) stats[g].sessions += credit;
    }
  }

  return stats;
}

// ─── public: range window resolution ─────────────────────────────────────────

export function getRangeOption(range: RangeKey): RangeOption {
  return RANGE_OPTIONS.find(r => r.key === range) ?? RANGE_OPTIONS[0];
}

/**
 * The week the page's charts open on when the range hasn't been picked (user
 * request, 2026-11-06): this week once it has a session in it, and last week
 * until then, so a Monday doesn't open on an empty chart. But only when last
 * week has one to show: with neither week trained it stays on this week (user
 * follow-up, the same day), as an empty last week is no better than an empty
 * this week and reads as if the page had gone back on its own for nothing.
 * `sessions` are the ones the charts read (the program picked at the top); a
 * session counts by its date, the day it was trained (before 3am is the day
 * before), within the week's window (this week's up to today).
 */
export function autoWeekRange(sessions: readonly { date: string }[], today: Date): "thisWeek" | "lastWeek" {
  const inWeek = (range: "thisWeek" | "lastWeek") => {
    const { startYMD, endYMD } = rangeWindow(range, today);
    return sessions.some(w => w.date >= startYMD && w.date <= endYMD);
  };
  if (inWeek("thisWeek")) return "thisWeek";
  return inWeek("lastWeek") ? "lastWeek" : "thisWeek";
}

/**
 * The range View Progress on My Programs opens a program not running on (user
 * decision, 2026-11-07: "reach back to it"), as the page's pick: null for
 * automatic. `sessions` are the program's, `picked` the page's pick as it
 * stands. The range it would show stays when it holds the program's last
 * session, or there's none to hold; otherwise the shortest that holds it, at
 * most Last Year, so a program finished months ago doesn't open on empty
 * charts. A range automatic would show anyway is left automatic, as a pick of
 * it is (pickRange).
 */
export function rangeHoldingLast(
  sessions: readonly { date: string }[],
  picked: RangeKey | null,
  today: Date,
): RangeKey | null {
  if (sessions.length === 0) return picked;
  let first = sessions[0].date;
  let last = first;
  for (const w of sessions) {
    if (w.date < first) first = w.date;
    if (w.date > last) last = w.date;
  }
  const holds = (range: RangeKey) => {
    const { startYMD, endYMD } = rangeWindow(range, today, first);
    return last >= startYMD && last <= endYMD;
  };
  const auto = autoWeekRange(sessions, today);
  if (holds(picked ?? auto)) return picked;
  const reach = RANGE_OPTIONS.find(o => holds(o.key))?.key ?? "year";
  return reach === auto ? null : reach;
}

/**
 * The range the page's charts open on when it hasn't been picked:
 * autoWeekRange, or, `reachBack` (Current program standing for a program not
 * under way: the one finished last, while a new one has nothing logged), the
 * shortest range that holds its last session, as View Progress opens a
 * program not running (rangeHoldingLast). So Last Week when it ended last
 * week, the four weeks or more when it ended longer ago (user pick,
 * 2026-11-19, option A: "If we haven't started a new program we should see
 * the old one on its last week").
 */
export function autoRangeFor(sessions: readonly { date: string }[], today: Date, reachBack: boolean): RangeKey {
  return (reachBack ? rangeHoldingLast(sessions, null, today) : null) ?? autoWeekRange(sessions, today);
}

/** Monday (00:00 local) of the ISO-style week containing `d`. Sunday is treated
 *  as the *end* of the previous week, so Sun May 17 → Mon May 11. */
function mondayOf(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  const dow = out.getDay(); // 0 = Sun, 1 = Mon, …, 6 = Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  out.setDate(out.getDate() + diff);
  return out;
}

/** Floor and cap on the "Last Year" chart's bar count. Three so the chart is
 *  still a chart on a new account; twelve because past that it stops being a
 *  year. */
export const YEAR_MIN_BARS = 3;
export const YEAR_MAX_BARS = 12;

/** How many monthly bars the "Last Year" range should draw, given the first day
 *  there's any data for. Exported for the chart's slot grid, which has to
 *  reserve the same number. */
export function yearBarCount(today: Date, earliestYMD?: string | null): number {
  if (!earliestYMD) return YEAR_MIN_BARS;
  const first = ymdToDate(earliestYMD);
  const spanned =
    (today.getFullYear() - first.getFullYear()) * 12 +
    (today.getMonth() - first.getMonth()) + 1;
  return Math.min(YEAR_MAX_BARS, Math.max(YEAR_MIN_BARS, spanned));
}

/**
 * Resolve the inclusive YMD window for a range.
 *   - thisWeek:    Monday → Sunday of the current ISO week (end capped at today)
 *   - lastWeek:    Monday → Sunday of the previous ISO week
 *   - thisMonth:   Monday of (currentWeek-3) → today                (4 rolling weekly bars)
 *   - last3Months: 1st of (currentMonth-2) → today                  (3 monthly bars)
 *
 * TWO ends, because the chart and the statistics want different things from
 * a week that isn't over yet:
 *
 *   - `endYMD` stops at today. Everything that AGGREGATES uses this, because
 *     `previousComparableWindow` derives its length from it: a Mon–Wed week has
 *     to be compared against last Mon–Wed, not against a full seven days, or
 *     every trend arrow points down until Sunday.
 *   - `chartEndYMD` runs to Sunday. A bar chart of the week should have seven
 *     labelled days in it; the days still to come read as zero exactly like a
 *     rest day does, which is what they are so far.
 *
 * They differ only for `thisWeek`, and only before Sunday.
 *
 * `earliestYMD` is the first day the caller has any data for, and only the
 * `year` range reads it — see that case. Null or omitted means "nothing", which
 * gives the smallest chart rather than the largest: twelve empty bars is the
 * failure this is here to avoid, so it must not also be the fallback.
 */
export function rangeWindow(
  range: RangeKey,
  today: Date,
  earliestYMD?: string | null,
): { startYMD: string; endYMD: string; chartEndYMD: string } {
  const base = new Date(today);
  base.setHours(0, 0, 0, 0);
  switch (range) {
    case "thisWeek": {
      const mon = mondayOf(base);
      const sun = addDays(mon, 6);
      const end = sun.getTime() > base.getTime() ? base : sun;
      return { startYMD: toYMD(mon), endYMD: toYMD(end), chartEndYMD: toYMD(sun) };
    }
    case "lastWeek": {
      const thisMonday = mondayOf(base);
      const lastMon = addDays(thisMonday, -7);
      const lastSun = addDays(lastMon, 6);
      return { startYMD: toYMD(lastMon), endYMD: toYMD(lastSun), chartEndYMD: toYMD(lastSun) };
    }
    case "thisMonth": {
      // Monday of the current week, then walk back 3 weeks for the start.
      const currentMonday = mondayOf(base);
      const start = addDays(currentMonday, -21);
      return { startYMD: toYMD(start), endYMD: toYMD(base), chartEndYMD: toYMD(base) };
    }
    case "last3Months": {
      // First day of the month two months before the current month.
      const threeMonthsStart = new Date(base.getFullYear(), base.getMonth() - 2, 1);
      return { startYMD: toYMD(threeMonthsStart), endYMD: toYMD(base), chartEndYMD: toYMD(base) };
    }
    case "year": {
      // Twelve months is the CAP, not the shape. A fixed twelve meant a new
      // account opened this view to nine empty bars and one short one, which
      // reads as a year of missed training rather than as three weeks of
      // history — the empty space says more than the data does.
      //
      // So the window grows with the history: three months until there's more
      // than that, then one bar per month spanned, up to twelve. Spanned from
      // the earliest session, not "months that contain data" — a gap between
      // January and September is part of the story, and counting only months
      // with sessions would drop January off the chart entirely.
      const start = new Date(
        base.getFullYear(),
        base.getMonth() - (yearBarCount(base, earliestYMD) - 1),
        1,
      );
      return { startYMD: toYMD(start), endYMD: toYMD(base), chartEndYMD: toYMD(base) };
    }
  }
}

/**
 * The comparison window immediately preceding [startYMD, endYMD]: same length,
 * shifted back by the smallest whole number of weeks that clears the window.
 * Keeping the shift a multiple of 7 preserves weekday alignment, so a partial
 * "this week" (Mon→Wed) compares against last Mon→Wed rather than a weekend,
 * and month-scale windows keep the user's training-day rhythm. Feeds the
 * Strength radar's per-group trend arrows.
 */
export function previousComparableWindow(
  startYMD: string,
  endYMD: string,
): { startYMD: string; endYMD: string } {
  const start = ymdToDate(startYMD);
  const end = ymdToDate(endYMD);
  const lenDays = calendarDaysBetween(start, end) + 1;
  const shift = Math.ceil(lenDays / 7) * 7;
  return { startYMD: toYMD(addDays(start, -shift)), endYMD: toYMD(addDays(end, -shift)) };
}

/**
 * Inclusive day count of a [startYMD, endYMD] window (both ends counted).
 * The previous comparable window has the same length by construction, so one
 * call describes both — the Strength radar uses it to scale its per-week
 * full-scale benchmarks to the active range.
 */
export function windowLengthDays(startYMD: string, endYMD: string): number {
  return calendarDaysBetween(ymdToDate(startYMD), ymdToDate(endYMD)) + 1;
}

/**
 * Filter workouts to those whose `date` falls within [startYMD, endYMD]
 * inclusive. "YYYY-MM-DD" strings sort lexicographically in date order, so a
 * plain string compare is correct and avoids Date construction.
 */
export function filterByDateWindow(
  workouts: CompletedWorkout[],
  startYMD: string,
  endYMD: string,
): CompletedWorkout[] {
  return workouts.filter(w => w.date >= startYMD && w.date <= endYMD);
}

// ─── public: metric bucketing ────────────────────────────────────────────────
//
// The three bucketing templates (day / rollingWeeks / month) are shared across
// every metric. Pass any per-workout aggregator and the bucket's `total` ends
// up holding the aggregate of that metric across the workouts in the bucket.

type WorkoutAggregator = (w: CompletedWorkout) => number;

/**
 * One bucket per local day in [startYMD, endYMD] (inclusive).
 * Bars are labelled with short weekday name ("Mon").
 */
export function bucketMetricByDay(
  workouts: CompletedWorkout[],
  startYMD: string,
  endYMD: string,
  aggregate: WorkoutAggregator,
): VolumeBucket[] {
  const start = ymdToDate(startYMD);
  const end = ymdToDate(endYMD);
  const buckets: VolumeBucket[] = [];
  for (let d = new Date(start); d.getTime() <= end.getTime(); d = addDays(d, 1)) {
    const ymd = toYMD(d);
    buckets.push({
      label: SHORT_WEEKDAY[d.getDay()],
      startYMD: ymd,
      endYMD: ymd,
      total: 0,
      workoutIds: [],
    });
  }
  // Index workouts by date for O(n + m).
  const byDate = new Map<string, CompletedWorkout[]>();
  for (const w of workouts) {
    const list = byDate.get(w.date);
    if (list) list.push(w);
    else byDate.set(w.date, [w]);
  }
  for (const b of buckets) {
    const list = byDate.get(b.startYMD) ?? [];
    for (const w of list) {
      b.total += aggregate(w);
      b.workoutIds.push(w.id);
    }
  }
  return buckets;
}

/**
 * Always returns exactly 4 weekly buckets (Mon–Sun) ending with the week
 * that contains `endYMD` (today). The current week's total only counts the
 * days that have actually happened (Mon → today), but the bucket's label
 * always shows the full Mon-Sun range so the timeline reads consistently.
 *
 * `startYMD` is expected to be 21 days before the Monday of the current week.
 */
export function bucketMetricByRollingWeeks(
  workouts: CompletedWorkout[],
  startYMD: string,
  endYMD: string,
  aggregate: WorkoutAggregator,
): VolumeBucket[] {
  const start = ymdToDate(startYMD);
  const today = ymdToDate(endYMD);

  const buckets: VolumeBucket[] = [];
  for (let i = 0; i < 4; i++) {
    const monday = addDays(start, i * 7);
    const sunday = addDays(monday, 6);
    // Aggregate cap = sunday or today, whichever is earlier (current week is partial).
    const aggEnd = sunday.getTime() <= today.getTime() ? sunday : today;
    buckets.push({
      // Label is just the Monday — e.g. "Apr 27" — so we don't get long
       // cross-month strings like "Apr 27-May 3".
      label: `${MONTH_NAMES[monday.getMonth()]} ${monday.getDate()}`,
      startYMD: toYMD(monday),
      endYMD: toYMD(aggEnd),
      total: 0,
      workoutIds: [],
    });
  }

  // Bucket workouts by week index. Use a DST-safe calendar-day delta — dividing
  // raw getTime() ms by 86_400_000 misbuckets workouts that straddle a daylight-
  // saving change (the local day there isn't 24h long).
  const startMs = start.getTime();
  for (const w of workouts) {
    const wDate = ymdToDate(w.date);
    if (wDate.getTime() < startMs || wDate.getTime() > today.getTime()) continue;
    const dayDelta = calendarDaysBetween(start, wDate);
    const idx = Math.floor(dayDelta / 7);
    const b = buckets[idx];
    if (!b) continue;
    b.total += aggregate(w);
    b.workoutIds.push(w.id);
  }
  return buckets;
}

/**
 * One bucket per calendar month spanned by [startYMD, endYMD] inclusive.
 * Labels are the short month name (e.g. "Mar"). The last bucket's endYMD is
 * clamped to endYMD (today), so partial months sum only logged days.
 *
 * Used by the "3M" range, which always spans 3 months, and by "Last Year",
 * whose span grows from 3 months to 12 with the account's history — so the bar
 * count here follows the window and is not a constant.
 */
export function bucketMetricByMonth(
  workouts: CompletedWorkout[],
  startYMD: string,
  endYMD: string,
  aggregate: WorkoutAggregator,
): VolumeBucket[] {
  const start = ymdToDate(startYMD);
  const end = ymdToDate(endYMD);
  const buckets: VolumeBucket[] = [];

  // Iterate month-by-month from start's month to end's month.
  let y = start.getFullYear();
  let m = start.getMonth();
  while (y < end.getFullYear() || (y === end.getFullYear() && m <= end.getMonth())) {
    const monthFirst = new Date(y, m, 1);
    const monthLast = new Date(y, m + 1, 0);
    const bStart = monthFirst.getTime() < start.getTime() ? start : monthFirst;
    const bEnd = monthLast.getTime() > end.getTime() ? end : monthLast;
    buckets.push({
      label: MONTH_NAMES[m],
      startYMD: toYMD(bStart),
      endYMD: toYMD(bEnd),
      total: 0,
      workoutIds: [],
    });
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }

  // Bucket workouts by month index (offset from start month).
  const startYear = start.getFullYear();
  const startMonth = start.getMonth();
  for (const w of workouts) {
    const wDate = ymdToDate(w.date);
    if (wDate.getTime() < start.getTime() || wDate.getTime() > end.getTime()) continue;
    const idx = (wDate.getFullYear() - startYear) * 12 + (wDate.getMonth() - startMonth);
    const b = buckets[idx];
    if (!b) continue;
    b.total += aggregate(w);
    b.workoutIds.push(w.id);
  }
  return buckets;
}

// ─── public: per-exercise history ────────────────────────────────────────────

/**
 * One ExerciseDataPoint per workout that did `exerciseName` (case-insensitive
 * trim): a working set ticked with its reps in. Sorted ascending by
 * completedAt, the exercise chart's slots left to right.
 *
 * A set at bodyweight counts: its reps go into `totalReps` and `sets` and it
 * adds nothing to the weight figures, so a session done only at bodyweight has
 * a point with no weight (topWeight 0), which the chart draws on its Sets tab
 * alone (utils/exerciseChartLayout.ts drawsOn). It used to need a weight to
 * count at all, so pull-ups, dips and leg raises done at bodyweight said "No
 * sessions yet" however often they were done.
 *
 * `day` (optional) restricts the walk to sessions logged on that workout day —
 * the Progress drill-down tracks progress per (day, exercise) pair, so an
 * exercise programmed on two days (lateral raises on both Push and Arms) never
 * mixes the two contexts' numbers, and two days that merely share a NAME stay
 * separate too (see workoutMatchesDay). Omit it for the day-agnostic view
 * (e.g. the post-workout summary's PR check).
 *
 * The exercise is matched by identity (utils/exerciseNames.ts): a bare name is
 * a catalogue exercise or a custom one made before ids, and a custom exercise
 * with an id never takes in the sessions of another of its name.
 *
 * `warmUps` (the Progress page and Exercise History): a session with only
 * warm-ups of it done is a point too, of those warm-ups (marked `warmUps`),
 * so a week eased into shows beside the working sets of the next (user
 * request, 2026-12-11). A session with a working set never counts its warm-ups.
 * PRs, Compare and the summary leave it off: a warm-up is nothing there.
 */
export function collectExerciseHistory(
  workouts: CompletedWorkout[],
  exercise: string | ExerciseRef,
  day?: ProgramDayRef,
  { warmUps = false }: { warmUps?: boolean } = {},
): ExerciseDataPoint[] {
  const ref = typeof exercise === "string" ? { name: exercise } : exercise;
  const want = exerciseIdentity(ref);
  const assisted = isAssisted(ref);
  const points: ExerciseDataPoint[] = [];
  for (const w of workouts) {
    if (day && !workoutMatchesDay(w, day)) continue;
    let topWeight = 0;
    let topReps = 0;
    let bestSetVolume = 0;
    let bestSetWeight = 0;
    let bestSetReps = 0;
    let e1rm = 0;
    let e1rmWeight = 0;
    let e1rmReps = 0;
    let sessionVolume = 0;
    let weightedSets = 0;
    let weightedReps = 0;
    let totalReps = 0;
    const sets: ExerciseSetPoint[] = [];
    let did = false;
    let isHold = false;
    // An assisted exercise's least help has been found: a 0 typed (no help at
    // all) is the least there is, where a topWeight of 0 is otherwise none.
    let helped = false;
    const mine = w.exercises.filter(ex => exerciseIdentity(ex) === want);
    const worked = mine.some(ex => ex.sets.some(s => s.type === "working" && s.done && parsePositive(s.reps) > 0));
    const kind = warmUps && !worked ? "warmup" : "working";
    for (const ex of mine) {
      if (ex.isIsometric) isHold = true;
      for (const s of ex.sets) {
        if (s.type !== kind || !s.done) continue;
        const r = parsePositive(s.reps);
        if (r === 0) continue;
        did = true;
        totalReps += r;
        if (assisted) {
          // Assistance: the least is the best set, no help at all (a 0
          // typed) the least there is, and nothing typed nothing to go by. It's
          // help, not weight lifted, so no volume and no estimated 1RM
          // (utils/assisted.ts).
          const help = loggedKg(s.weight);
          sets.push({ weight: help ?? 0, reps: r, ...(help === 0 ? { noHelp: true as const } : {}) });
          if (help === null) continue;
          if (!helped || help < topWeight || (help === topWeight && r > topReps)) { topWeight = help; topReps = r; }
          helped = true;
          continue;
        }
        const wt = parsePositive(s.weight);
        // Every set, in the order done, for the Sets tab's blocks.
        sets.push({ weight: wt, reps: r });
        if (wt === 0) continue; // bodyweight: reps, and nothing to weigh
        if (ex.isIsometric) {
          // A hold's load is its weight, and its "reps" are seconds: a
          // heaviest, but no volume.
          if (wt > topWeight || (wt === topWeight && r > topReps)) { topWeight = wt; topReps = r; }
          continue;
        }
        const vol = wt * r;
        sessionVolume += vol;
        weightedSets += 1;
        weightedReps += r;
        if (wt > topWeight) {
          topWeight = wt;
          topReps = r;
        } else if (wt === topWeight && r > topReps) {
          // Same weight — prefer higher reps for the "top" set.
          topReps = r;
        }
        if (vol > bestSetVolume) {
          bestSetVolume = vol;
          bestSetWeight = wt;
          bestSetReps = r;
        }
        // The session's strength on one scale: the best set by estimated
        // one-rep max, which is the "Estimated 1RM" record's own formula.
        const e = epley(wt, r);
        if (e > e1rm) {
          e1rm = e;
          e1rmWeight = wt;
          e1rmReps = r;
        }
      }
    }
    if (!did) continue;
    points.push({
      workoutId: w.id,
      date: w.date,
      completedAt: w.completedAt,
      topWeight,
      topReps,
      bestSetVolume,
      bestSetWeight,
      bestSetReps,
      e1rm,
      e1rmWeight,
      e1rmReps,
      sessionVolume,
      weightedSets,
      weightedReps,
      totalReps,
      sets,
      ...(isHold ? { isHold: true as const } : {}),
      ...(assisted ? { isAssisted: true as const } : {}),
      ...(assisted && helped && topWeight === 0 ? { noHelp: true as const } : {}),
      ...(kind === "warmup" ? { warmUps: true as const } : {}),
    });
  }
  // Two finishing at the same moment (a log given another session's minute):
  // the one saved later is the later, as "last time" and Exercise History
  // read them (utils/workout.ts hintSessions). The chart drew it first, so its
  // dots and its change since ran the other way (the training months harness,
  // 2026-11-15).
  points.sort((a, b) => a.completedAt.localeCompare(b.completedAt) || bySaved(a.workoutId, b.workoutId));
  return points;
}

/** When a session was saved, as its id says (`workout_<ms>`, an import's
 *  `workout_<ms>_<n>`): [ms, n], or null for an id that doesn't say. */
function savedOrder(id: string): [number, number] | null {
  const m = /^workout_(\d+)(?:_(\d+))?/.exec(id);
  return m ? [Number(m[1]), Number(m[2] ?? 0)] : null;
}

/** Of two sessions, the one saved first first; 0 when an id doesn't say,
 *  which leaves them as they came. */
function bySaved(a: string, b: string): number {
  const x = savedOrder(a);
  const y = savedOrder(b);
  return x && y ? x[0] - y[0] || x[1] - y[1] : 0;
}

// ─── public: PRs ─────────────────────────────────────────────────────────────

/** The most reps a set may have for an estimated 1RM to be worked out from it
 *  (user decision, 2026-11-25). Past about a dozen the formula stops saying
 *  much: 60 kg × 25 came out at 110 kg, level with a real 100 kg × 3, so a
 *  burnout set could take the Estimated 1RM record. */
export const E1RM_MAX_REPS = 12;

/** The estimated one-rep max a set says: Epley, weight × (1 + reps / 30), for
 *  2 to E1RM_MAX_REPS reps; a single is its own, the weight lifted (Epley
 *  reads 100 kg × 1 as 103.3). 0 for no weight, under a rep, or more than
 *  E1RM_MAX_REPS (user decision, 2026-11-25). */
export function epley(weight: number, reps: number): number {
  if (weight <= 0 || reps < 1 || reps > E1RM_MAX_REPS) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

/**
 * PRs derived from the full per-exercise history. Single pass.
 * For ties, keeps the *earliest* occurrence by completedAt — which matches the
 * sorted-ascending order of `collectExerciseHistory`, so a simple ">" check
 * (not ">=") yields the founding session.
 *
 * Note: heaviest/bestSet are per-session aggregates (topWeight / bestSetVolume),
 * not per-set; this is intentional because collectExerciseHistory already
 * picked the best single set inside each session.
 *
 * 1RM PR walks the entire set list (not just the session's top set) so that a
 * lighter-but-higher-rep set can take the 1RM crown.
 *
 * Every record but Most reps is of a weight, so a session done at bodyweight
 * (a point with topWeight 0) never holds one: a pull-up's 0 isn't a
 * "Heaviest", and the post-workout summary (computeSessionRecords) mustn't
 * call it a first record. Most reps counts bodyweight sets (a pull-up's record
 * is its reps), and it's the session's set itself (`setIndex`), the block the
 * chart's Sets tab draws gold.
 *
 * A session of warm-ups alone (a point marked `warmUps`) holds a record only
 * where that's all there is: a light warm-up's 20 reps never take Most reps
 * from a working set, and an exercise only ever warmed up with still has some.
 */
export function computePRs(points: ExerciseDataPoint[], workouts: CompletedWorkout[], exercise: string | ExerciseRef, day?: ProgramDayRef): PRs {
  const ref = typeof exercise === "string" ? { name: exercise } : exercise;
  const worked = points.filter(p => !p.warmUps);
  const history = worked.length > 0 ? worked : points;
  // What the raw walk for the 1RM reads, to match.
  const kind = worked.length > 0 ? "working" : points.length > 0 ? "warmup" : "working";
  // An assisted exercise's record is its LEAST assistance (utils/assisted.ts):
  // `heaviest` holds it, the pages calling it Least Assistance. It has no
  // volume and no 1RM, so those come out null.
  const assisted = isAssisted(ref);
  // The exact best (liftBeats), never a best within SAME_KG of another: a new
  // record has to clear it by that (utils/assisted.ts clearlyBeats), but the
  // record itself is what was lifted. No help at all (`noHelp`) is a weight.
  const heaviest = history.reduce<{ p: ExerciseDataPoint; reps: number } | null>((acc, p) => {
    if (p.topWeight <= 0 && !p.noHelp) return acc;
    if (!acc || liftBeats(p.topWeight, acc.p.topWeight, assisted)) return { p, reps: p.topReps };
    return acc;
  }, null);
  const bestSet = history.reduce<ExerciseDataPoint | null>((acc, p) => {
    if (p.bestSetVolume <= 0) return acc;
    if (!acc || p.bestSetVolume > acc.bestSetVolume) return p;
    return acc;
  }, null);
  const bestSession = history.reduce<ExerciseDataPoint | null>((acc, p) => {
    if (p.sessionVolume <= 0) return acc;
    if (!acc || p.sessionVolume > acc.sessionVolume) return p;
    return acc;
  }, null);
  // The most reps in one set; of those, the heaviest (the most done at the
  // biggest weight, never the first light set that reached the count), or
  // for an assisted exercise the least help (none at all the least, nothing
  // typed the worst); then the earliest. A hold's "reps" are seconds: its
  // longest hold.
  const helpOf = (s: ExerciseSetPoint): number | null => (s.noHelp ? 0 : s.weight > 0 ? s.weight : null);
  const outweighs = (a: ExerciseSetPoint, b: ExerciseSetPoint): boolean => {
    if (!assisted) return a.weight > b.weight;
    const x = helpOf(a);
    const y = helpOf(b);
    return x !== null && (y === null || x < y);
  };
  let most: { p: ExerciseDataPoint; i: number } | null = null;
  for (const p of history) {
    for (let i = 0; i < p.sets.length; i++) {
      const s = p.sets[i];
      const best = most ? most.p.sets[most.i] : null;
      if (!best || s.reps > best.reps || (s.reps === best.reps && outweighs(s, best))) most = { p, i };
    }
  }

  // 1RM walks raw sets. Same optional day scoping as collectExerciseHistory —
  // `history` arrives already day-filtered, so the raw walk must match or a
  // set from the other day's session could take the 1RM crown.
  const want = exerciseIdentity(ref);
  let oneRm: { value: number; workoutId: string; date: string; weight: number; reps: number; completedAt: string } | null = null;
  for (const w of assisted ? [] : workouts) {
    if (day && !workoutMatchesDay(w, day)) continue;
    for (const ex of w.exercises) {
      // A hold's "reps" are seconds: no rep max to estimate.
      if (exerciseIdentity(ex) !== want || ex.isIsometric) continue;
      for (const s of ex.sets) {
        if (s.type !== kind || !s.done) continue;
        const wt = parsePositive(s.weight);
        const r = parsePositive(s.reps);
        if (wt === 0 || r === 0) continue;
        // A set past E1RM_MAX_REPS says nothing of a one-rep max (0).
        const e = epley(wt, r);
        if (e > 0 && (!oneRm || e > oneRm.value)) {
          oneRm = { value: e, workoutId: w.id, date: w.date, weight: wt, reps: r, completedAt: w.completedAt };
        }
      }
    }
  }

  return {
    heaviest: heaviest
      ? { value: heaviest.p.topWeight, workoutId: heaviest.p.workoutId, date: heaviest.p.date, weight: heaviest.p.topWeight, reps: heaviest.p.topReps }
      : null,
    // Best Set reads as the set it was ("90 kg × 8"), and Most Volume as
    // the sets and reps that added up to it ("4 sets · 38 reps"): a bare
    // tonnage figure said nothing about either (user request, 2026-10-08).
    bestSetVolume: bestSet
      ? { value: bestSet.bestSetVolume, workoutId: bestSet.workoutId, date: bestSet.date, weight: bestSet.bestSetWeight, reps: bestSet.bestSetReps }
      : null,
    bestSessionVolume: bestSession
      ? { value: bestSession.sessionVolume, workoutId: bestSession.workoutId, date: bestSession.date, sets: bestSession.weightedSets, reps: bestSession.weightedReps }
      : null,
    oneRepMax: oneRm
      ? { value: oneRm.value, workoutId: oneRm.workoutId, date: oneRm.date, weight: oneRm.weight, reps: oneRm.reps }
      : null,
    mostReps: most
      ? {
          value: most.p.sets[most.i].reps, workoutId: most.p.workoutId, date: most.p.date,
          weight: most.p.sets[most.i].weight, reps: most.p.sets[most.i].reps, setIndex: most.i,
          ...(most.p.isHold ? { hold: true as const } : {}),
        }
      : null,
  };
}

// ─── public: program scope filter ────────────────────────────────────────────

/** What the page calls the sessions in no program: the scope at the top, and
 *  the program its days are under. */
export const CUSTOM_WORKOUTS_NAME = "Custom workouts";

export function programIncludes(p: SavedProgram, workoutName: string): boolean {
  const k = key(workoutName);
  if (p.cyclePattern.some(n => n && key(n) === k && key(n) !== "rest")) return true;
  if (p.extraWorkouts?.some(n => key(n) === k)) return true;
  return false;
}

/**
 * Does a completed workout belong to program `p`?
 *
 *   - New-style record (`programId` is a string, incl. "") → match by id. This
 *     is exact: a free workout ("") belongs to no program, and two programs that
 *     reuse the same day names never share sessions.
 *   - Legacy record (`programId` undefined — written before the field existed)
 *     → fall back to matching the day name, but ONLY inside `p`'s active date
 *     window [the day its run began, completedDate]. Without the date bound, a
 *     program created later would wrongly inherit an earlier program's
 *     same-named days. (From the run's first day, not startDate: a resume moves
 *     startDate on by the days held.)
 */
export function workoutBelongsToProgram(w: CompletedWorkout, p: SavedProgram): boolean {
  if (w.programId !== undefined) return w.programId === p.id;
  if (!programIncludes(p, w.workoutName)) return false;
  return inLegacyWindow(w.date, legacyWindowOf(p));
}

/** The dates a session from before program ids is `p`'s inside: from the day
 *  its run began to the day it was completed, either end open when unknown. */
export function legacyWindowOf(p: SavedProgram): { from: string | null; to: string | null } {
  const end = p.completedDate ? parseStoredDate(p.completedDate) : null;
  return { from: runStartYMD(p), to: end ? toYMD(end) : null };
}

function inLegacyWindow(date: string, window: { from: string | null; to: string | null }): boolean {
  return !(window.from && date < window.from) && !(window.to && date > window.to);
}

/**
 * A session in no program: a free workout, one imported from another app, or
 * one whose program has been deleted. By the rule the workout cards number by
 * (utils/sessionTrack.ts: no program it belongs to), so Custom workouts and
 * the cards always agree on which sessions they are.
 */
export function isCustomSession(w: CompletedWorkout, programs: readonly SavedProgram[]): boolean {
  return !programs.some(p => workoutBelongsToProgram(w, p));
}

/** The programs with a session logged on them, any run (by
 *  workoutBelongsToProgram, the rule the Progress page scopes by): the ones My
 *  Programs offers View Progress on, besides the one running. */
export function programIdsWithSessions(
  programs: readonly SavedProgram[],
  history: readonly CompletedWorkout[],
): Set<string> {
  const out = new Set<string>();
  for (const p of programs) if (history.some(w => workoutBelongsToProgram(w, p))) out.add(p.id);
  return out;
}

/** A stored date ("05 Oct 2026") as "YYYY-MM-DD", or null when unreadable. */
function storedYMD(stored: string | undefined): string | null {
  const d = parseStoredDate(stored);
  return d ? toYMD(d) : null;
}

/**
 * Whether `program` is under way: the active program, begun, with a workout
 * logged in the run it's on (on or after that run's first day, runStartYMD),
 * not only in an earlier run of it.
 */
export function isUnderWay(
  program: SavedProgram,
  history: readonly CompletedWorkout[],
  today: string = toYMD(new Date()),
): boolean {
  if (program.status !== "active" || startsLater(program, today)) return false;
  const start = runStartYMD(program);
  return history.some(w => (start === null || w.date >= start) && workoutBelongsToProgram(w, program));
}

/**
 * The program the Progress page's "Current program" stands for: the active
 * one once it's under way (isUnderWay: a workout logged in its run), else the
 * one finished last (user request, 2026-11-15: finishing a program left the
 * page saying there was no active program, its progress gone, until a new one
 * was activated; and 2026-11-19: "I don't want the current program selected
 * until we have a new program in with a logged session", a new program made
 * active with nothing logged in it showed a blank page). So a program made
 * active, today or to start later (utils/programStart.ts), takes over with
 * its first workout, not its first day.
 *
 * Finished last: the latest finish of any run that ended Completed, the
 * program's own (completedDate) or an earlier run's (SavedProgram.runs), so a
 * finished program made active again to run once more is still it, its last
 * run showing, until the new run has a workout. A finished program with no
 * readable finish date isn't one. One started since it and made inactive with
 * a workout logged since is newer training, so there's none then (the active
 * one, if any); one never trained changes nothing. With none finished, the
 * active one, under way or not, as there's nothing else to show.
 */
export function currentScopeProgram(
  programs: readonly SavedProgram[],
  history: readonly CompletedWorkout[],
  today: string = toYMD(new Date()),
): SavedProgram | null {
  const active = programs.find(p => p.status === "active") ?? null;
  if (active && isUnderWay(active, history, today)) return active;
  let finished: SavedProgram | null = null;
  let finishedYMD = "";
  for (const p of programs) {
    const ends = [
      ...(p.status === "completed" ? [storedYMD(p.completedDate)] : []),
      ...(p.runs ?? []).filter(r => r.status === "completed").map(r => r.endDate),
    ];
    for (const ymd of ends) {
      if (ymd && ymd > finishedYMD) {
        finished = p;
        finishedYMD = ymd;
      }
    }
  }
  if (!finished) return active;
  const startedSince = programs.some(p =>
    p.status === "paused"
    && (storedYMD(p.startDate) ?? "") > finishedYMD
    && history.some(w => w.date > finishedYMD && workoutBelongsToProgram(w, p)));
  return startedSince ? active : finished;
}

/**
 * Filter the history list by the user's selected program scope.
 *   - current: workouts belonging to currentScopeProgram (the active program,
 *     else the one finished last); [] if none.
 *   - all: identity.
 *   - program: workouts belonging to the named program; [] if it's gone.
 *   - custom: workouts in no program (isCustomSession).
 */
export function filterByProgramScope(
  history: CompletedWorkout[],
  scope: ProgramScope,
  programs: SavedProgram[],
): CompletedWorkout[] {
  if (scope.kind === "all") return history;
  if (scope.kind === "custom") return history.filter(w => isCustomSession(w, programs));
  let target: SavedProgram | null = null;
  if (scope.kind === "current") {
    target = currentScopeProgram(programs, history);
  } else {
    target = programs.find(p => p.id === scope.programId) ?? null;
  }
  if (!target) return [];
  const t = target;
  return history.filter(w => workoutBelongsToProgram(w, t));
}

// ─── public: programs in scope (for the day drill-down) ──────────────────────

/** The programs a scope covers. `history` is every session (not only the
 *  scope's): what Current program is depends on whether the active program
 *  has one logged (currentScopeProgram). */
export function programsInScope(scope: ProgramScope, programs: SavedProgram[], history: readonly CompletedWorkout[]): SavedProgram[] {
  if (scope.kind === "all") return programs;
  if (scope.kind === "custom") return [];
  if (scope.kind === "current") {
    const p = currentScopeProgram(programs, history);
    return p ? [p] : [];
  }
  const p = programs.find(p => p.id === scope.programId);
  return p ? [p] : [];
}

/**
 * Every workout day across the programs in scope, as identified refs — cycle
 * order per program, then that program's extraWorkouts.
 *
 * Deliberately NOT deduped by name. A cycle that schedules "Upper" twice is two
 * separate days that happen to read the same, with their own exercises and
 * their own numbers; collapsing them into one row is what merged the two into a
 * single "Upper" everywhere downstream. The refs come back marked so the UI can
 * qualify same-named rows (`duplicateLabel`) and so pre-dayId sessions land on
 * exactly one of them (`absorbsUnidentified`).
 */
export function scopedProgramDays(
  scope: ProgramScope,
  programs: SavedProgram[],
  scopedWorkouts: CompletedWorkout[],
  /** Every session, for which program Current program is (programsInScope). */
  history: readonly CompletedWorkout[],
): ProgramDayRef[] {
  const inScope = programsInScope(scope, programs, history);
  const refs: ProgramDayRef[] = [];
  // Each with its program's dates, which a session from before program ids is
  // only its inside (workoutMatchesDay), as it's only the program's inside.
  for (const p of inScope) {
    const legacyWindow = legacyWindowOf(p);
    refs.push(...programDaysWithExtras(p).map(d => ({ ...d, legacyWindow })));
  }
  // Days the program no longer has but that were trained under it — appended
  // after the live cycle so the page reads "here's your program, and here's
  // what came before it". Without this, editing a day out of a program (or
  // renaming + rebuilding one) would delete its history from the page.
  refs.push(...historicalDays(scopedWorkouts, inScope, refs));
  // Re-mark across the FULL scope: a label unique inside one program can be
  // duplicated once a second program joins, and only one day in the whole scope
  // may absorb the sessions that carry no dayId.
  const marked = markDayRefLabels(refs);
  // The sessions in no program, under Custom workouts and under All programs
  // (user decision, 2026-10-23: "All programs" is everything). After the
  // marking: they're matched by their own list, so they absorb nothing.
  return scope.kind === "custom" || scope.kind === "all"
    ? [...marked, ...customWorkoutDays(scopedWorkouts, programs, customDayKeyer(history))]
    : marked;
}

/**
 * The days of Custom workouts: the sessions in no program (isCustomSession)
 * gathered by `keyOf` (customDayKeyer over the whole history), so each name,
 * each saved workout however it's been renamed, and each deleted program's day
 * is one day; each named as its newest session is, the most recently done
 * first. Each lists its own sessions (ProgramDayRef.custom), which is how
 * they're matched (workoutMatchesDay), never by name, so a program's day that
 * shares the name never takes them. Nothing is "swapped out" on one: there's
 * no prescription to compare against.
 */
export function customWorkoutDays(
  workouts: readonly CompletedWorkout[],
  programs: readonly SavedProgram[],
  keyOf: (w: CompletedWorkout) => string,
): ProgramDayRef[] {
  const groups = new Map<string, CompletedWorkout[]>();
  for (const w of workouts) {
    if (!isCustomSession(w, programs)) continue;
    const k = keyOf(w);
    const list = groups.get(k);
    if (list) list.push(w);
    else groups.set(k, [w]);
  }
  const days = [...groups].map(([k, sessions]) => {
    const newest = sessions.reduce((a, b) => (b.completedAt > a.completedAt ? b : a));
    const programName = sessions.find(s => s.programName)?.programName;
    return {
      newest: newest.completedAt,
      ref: {
        key: `custom::${k}`,
        dayId: `custom:${k}`,
        index: -1,
        label: newest.workoutName,
        programId: "",
        programName: CUSTOM_WORKOUTS_NAME,
        programExercises: [],
        isHistorical: false,
        absorbsUnidentified: false,
        firstInProgram: false,
        duplicateLabel: false,
        custom: {
          key: k,
          sessionIds: new Set(sessions.map(s => s.id)),
          ...(programName ? { programName } : {}),
          deletedProgram: sessions.some(s => !!s.programName || !!s.programId),
        },
      } satisfies ProgramDayRef,
    };
  });
  days.sort((a, b) => b.newest.localeCompare(a.newest));
  const refs = days.map(d => d.ref);
  // Two of them can read alike (a free "Push" and a deleted program's): each
  // then says where it came from (DayExerciseList's qualifier).
  const counts = new Map<string, number>();
  for (const d of refs) counts.set(key(d.label), (counts.get(key(d.label)) ?? 0) + 1);
  return refs.map(d => ({ ...d, duplicateLabel: (counts.get(key(d.label)) ?? 0) > 1 }));
}

/**
 * Does completed session `w` belong to workout day `day`?
 *
 *   - The session recorded a `dayId` → exact slot match. Two days that share a
 *     name never trade sessions, and a renamed day keeps its own.
 *   - No `dayId`, but its program (a custom workout added to the program, or a
 *     record the dayId backfill couldn't place) → the day's NAME, within that
 *     program only, on its first day of that name (`firstInProgram`). Read
 *     against the whole scope instead (`absorbsUnidentified`), "All programs"
 *     gave a second program's "Arms" to the first program's row and left its
 *     own empty.
 *   - A free workout ("") belongs to no program, so no program's day counts it
 *     (attribution is by program, never by name: CLAUDE.md). It used to be
 *     counted on the first same-named day in scope, so under "All programs"
 *     every free "Arms" landed on whichever program had an "Arms" extra.
 *   - A legacy record (no programId at all) → the name, onto the first day in
 *     scope with it (`absorbsUnidentified`), so it's counted once rather than
 *     on every same-named row.
 *
 * The programId guard keeps the positional fallback ids (`d0`, `d1`, …, which
 * are only unique within a program) from matching across programs under the
 * "All programs" scope.
 *
 * The Workout tab's "Previous" hints (utils/workout.ts sessionIsOnDay) agree on
 * the slot and program cases. They part on a free workout, whose numbers still
 * feed a workout of the same name: "what did I lift last time" isn't a
 * question of which program owns the session.
 */
export function workoutMatchesDay(w: CompletedWorkout, day: ProgramDayRef): boolean {
  // A day of Custom workouts is the sessions it lists (customWorkoutDays).
  if (day.custom) return day.custom.sessionIds.has(w.id);
  if (w.dayId) {
    if (w.dayId !== day.dayId) return false;
    return !w.programId || !day.programId || w.programId === day.programId;
  }
  if (key(w.workoutName) !== key(day.label)) return false;
  if (w.programId) return w.programId === day.programId && (day.firstInProgram ?? day.absorbsUnidentified);
  if (w.programId === "") return false;
  // From before program ids: on its program's first day of the name, its
  // program being one it was logged while running (workoutBelongsToProgram).
  // Under "All programs" one from before every program's dates used to land on
  // the first day of its name, and on Custom workouts as well.
  if (day.legacyWindow) return inLegacyWindow(w.date, day.legacyWindow) && (day.firstInProgram ?? day.absorbsUnidentified);
  return day.absorbsUnidentified;
}

// ─── public: exercises logged for a workout day ──────────────────────────────

/**
 * Across the in-scope completed workouts logged on `day` (matched by identity,
 * see workoutMatchesDay), collect a deduped list of exercises (case-insensitive
 * trim). Each row reports the most recent weight × reps and the total session
 * count.
 *
 * Two days that share a name therefore produce two independent lists, so the
 * same exercise programmed on both — a chest press at different sets and reps
 * on each — is reported separately per day rather than merged.
 *
 * Sorted by lastDate desc (most recently logged first).
 */
export function collectLoggedExercisesForDay(
  workouts: CompletedWorkout[],
  day: ProgramDayRef,
): LoggedExerciseRow[] {
  return loggedExerciseRows(workouts.filter(w => workoutMatchesDay(w, day)), day.programExercises);
}

/**
 * Every exercise logged in `workouts`, from any program, day or custom
 * workout, one row each by identity, most recently logged first: the Exercise
 * Progress list under "All programs" (user request, 2026-10-26). None reads
 * "swapped out": across programs there's no one prescription to compare with.
 */
export function collectLoggedExercises(workouts: CompletedWorkout[]): LoggedExerciseRow[] {
  return loggedExerciseRows(workouts, []);
}

/** The exercises logged in `workouts`, one row each, against the identities a
 *  day programs (none: nothing to compare with, so nothing is swapped out). */
function loggedExerciseRows(workouts: CompletedWorkout[], programExercises: readonly string[]): LoggedExerciseRow[] {
  // identity → { name (preserve case), latestSet, lastDate, lastCompletedAt, sessionCount }
  const acc = new Map<
    string,
    {
      name: string;
      customId?: string;
      lastWeight: string;
      lastReps: string;
      lastDate: string;
      lastCompletedAt: string;
      sessionCount: number;
    }
  >();
  for (const w of workouts) {
    // For each exercise in this workout, find the latest "working+done" set
    // to use as the "lastWeight × lastReps" preview.
    for (const ex of w.exercises) {
      // By identity: a deleted custom exercise and a new one later given its
      // name are two rows (utils/exerciseNames.ts).
      const ek = ex.name ? exerciseIdentity(ex) : "";
      if (!ek) continue;
      const lastWorking = [...ex.sets].reverse().find(s => s.type === "working" && s.done);
      const prev = acc.get(ek);
      const isNewer = !prev || w.completedAt > prev.lastCompletedAt;
      if (!prev) {
        acc.set(ek, {
          // The name it goes by now, so sessions logged before a rename share
          // one row under the new name.
          name: ex.customId ? ex.name : currentExerciseName(ex.name),
          ...(ex.customId ? { customId: ex.customId } : {}),
          lastWeight: lastWorking?.weight ?? "",
          lastReps: lastWorking?.reps ?? "",
          lastDate: w.date,
          lastCompletedAt: w.completedAt,
          sessionCount: 1,
        });
      } else {
        prev.sessionCount += 1;
        if (isNewer) {
          prev.lastWeight = lastWorking?.weight ?? prev.lastWeight;
          prev.lastReps = lastWorking?.reps ?? prev.lastReps;
          prev.lastDate = w.date;
          prev.lastCompletedAt = w.completedAt;
        }
      }
    }
  }
  // An exercise the day no longer programs was swapped out mid-run. Its history
  // stays (it happened) but is flagged, so the reader knows the trend stops
  // because the programming changed. Days with no prescription to compare
  // against (free workouts, historical days) report everything as in-program.
  const programmed = new Set(programExercises);
  const comparable = programmed.size > 0;
  return Array.from(acc.values())
    .sort((a, b) => b.lastCompletedAt.localeCompare(a.lastCompletedAt))
    .map(r => ({
      name: r.name,
      ...(r.customId ? { customId: r.customId } : {}),
      lastWeight: r.lastWeight,
      lastReps: r.lastReps,
      lastDate: r.lastDate,
      sessionCount: r.sessionCount,
      inProgram: !comparable || programmed.has(exerciseIdentity(r)),
    }));
}

/**
 * Session count for `day` across in-scope workouts (used in the day row).
 */
export function sessionCountForDay(
  workouts: CompletedWorkout[],
  day: ProgramDayRef,
): number {
  let n = 0;
  for (const w of workouts) {
    if (workoutMatchesDay(w, day)) n += 1;
  }
  return n;
}
