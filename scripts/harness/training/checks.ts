// What the lifter would SEE, held to what they DID.
//
// Each screen is computed the way the screen computes it: through the app's
// own functions, put together as the screen puts them together (with where
// from). What it should say is worked out separately, from the lifter's ledger
// (./lifter.ts): what was typed, in which unit, and when each session really
// finished. Never from the app's own helpers, or a check would only agree with
// itself.
//
//   progress/      the Progress page: volume / reps / time bars for every
//                  program scope and range, the Exercise Progress day list (and
//                  under All programs every exercise, in its muscle group, and
//                  the search over them), the exercise chart, its records, and
//                  the Exercise History page the chart opens
//   chart-slots/   the exercise chart's places: every session once, each on
//                  the number its workout card reads, a miss on none of theirs;
//                  under All programs every session of it from any program,
//                  each under its own date, saying which workout it was
//   chart-layout/  the exercise chart on every phone width: every session in
//                  reach, the newest on screen when it opens, and on every
//                  screenful a scroll stops on, an axis that reads cleanly with
//                  every dot, block, bar and missed mark inside the plot
//   program-page/  the program page the Journal opens: weeks and totals
//   home/          this week's ring and totals, Recent Activity
//   hints/         the Workout tab's "Previous" sets and notes, and its "Last
//                  session:" lines (what the last session moved, swapped, skipped)
//   save/          a saved session: weights read back as typed, PR cards
//   journal/       a saved session's "Planned 2nd" / "Instead of" / "Added"
//                  lines, its Skipped rows and its card's summary
//   journal-calendar/
//                  the Journal's month calendar (a trainer's view of a client's
//                  too): which days read trained, the bands joining days trained
//                  and days missed, and the month's workouts
//   training-card/ the Journal's Your Training card (a trainer's view of a
//                  client's too): its workouts, first day, time, programs
//                  finished and weekly bars, its PRs against the marks the
//                  sessions wear, and then and now's sets against sets done
//   compare/       the Progress page comparing the program on the go with a
//                  finished one: which runs it offers, which it starts from
//                  with nothing on the go, each run's sessions, its weekly
//                  volume, At a glance, and the exercises both did with each
//                  one's sessions lined up and the gap at the same point

import {
  bucketMetricByDay, bucketMetricByMonth, bucketMetricByRollingWeeks, collectExerciseHistory, collectLoggedExercises,
  collectLoggedExercisesForDay, computePRs, computeWorkoutDurationMinutes, computeWorkoutReps,
  computeWorkoutTonnage, filterByProgramScope, getRangeOption, rangeWindow, scopedProgramDays,
  sessionCountForDay, workoutBelongsToProgram, yearBarCount, currentScopeProgram,
} from "../../../utils/progressStats";
import { groupByMuscle, searchLoggedExercises } from "../../../utils/allExercises";
import { MUSCLE_GROUPS } from "../../../constants/exercises";
import { programFinishDate, type CompletedWorkout, type PlannedExercise, type ProgramDayRef, type SavedProgram } from "../../../constants/programs";
import { lastTimeCues, planForDay, sessionChanges } from "../../../utils/exerciseChanges";
import type { ExerciseDataPoint, ExerciseMetricKey, MetricKey, ProgramScope, RangeKey } from "../../../constants/progress";
import { EXERCISE_METRIC_OPTIONS } from "../../../constants/progress";
import { EXERCISES } from "../../../constants/exerciseData";
import { exerciseHistoryRows, picksFromHistoryParams, SAME_KG, type HistoryPick } from "../../../utils/exerciseHistory";
import {
  CHART_HEIGHT, LABEL_H, LABEL_INK_DOWN, LABEL_INK_UP, LINE_STROKE, PLOT_TOP,
  axisLoadStep, chartChange, chartValue, dateAxisLabels, dotY, drawsOn, exerciseChartGeometry, setStacks, slotX, strengthDots,
  strengthLabel, strengthLabelInkWidth, visibleSlots, volumeBars, type ExerciseChartGeometry,
} from "../../../utils/exerciseChartLayout";
import { compareWindowAxis, missedBars, strengthLine } from "../../../utils/compareChartLayout";
import { exerciseDateSlots, exerciseDaySlots, type ChartSlot } from "../../../utils/exerciseDaySlots";
import { buildSessionTracks, type SessionTracks } from "../../../utils/sessionTrack";
import { buildProgramHistory } from "../../../utils/programHistory";
import { buildWeekSchedule, weekStartFor, weekTotals } from "../../../utils/weekSchedule";
import { calendarWeeks, monthWorkouts, pastPlanFrom, type CalendarDay } from "../../../utils/journalCalendar";
import { trainingTotals, type TopSet } from "../../../utils/trainingTotals";
import { addDaysYMD, toYMD } from "../../../utils/dates";
import {
  buildPrevNoteLookup, buildPrevSetsLookup, finishedSessionPrev, getEffectiveToday, lastSessionOfDay, prevDayScopeFor, prevHintsForRows, resolveWorkoutForDate, type DayOverride,
} from "../../../utils/workout";
import { normalizeDayName, programDays } from "../../../utils/programDays";
import { formatPrevHint, formatWeightForDisplay, trimNumber } from "../../../utils/units";
import { detectWorkoutAchievements, prSetsOfWorkout, repPrRowsOfWorkout } from "../../../utils/achievements";
import { repPrSetsOfWorkout } from "../../../utils/repPrs";
import { supersetIdsOf, supersetPlaces } from "../../../utils/supersets";
import { exerciseIdentity } from "../../../utils/exerciseNames";
import { EMPTY_ACHIEVEMENTS } from "../../../constants/achievements";
import {
  aheadAtSamePoint, compareCandidates, compareLifts, glanceStats, greenRunFor, liftSlots, missedDates, runDays, weeklyTotals,
} from "../../../utils/programCompare";
import type { ProgramRunView } from "../../../utils/programRuns";
import type { AfterSave, BeforeLog, LedgerExercise, LedgerSession, LedgerSet, Lifter, ProgramRun } from "./lifter";
import { LIFTS } from "./programs";

export type Problem = { code: string; what: string };

const KG_PER_LB = 0.45359237;
const LB_PER_KG = 1 / KG_PER_LB;
const DAY_MS = 86_400_000;

// ─── The ledger's own arithmetic ─────────────────────────────────────────────

const num = (s: string): number | null => {
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};

/** A typed weight in kg, or null for none. */
function kgOf(typed: string, unit: "kg" | "lb"): number | null {
  const n = num(typed);
  if (n === null) return null;
  return unit === "kg" ? n : n * KG_PER_LB;
}

/** Working sets that were done, with their kg and reps (null when blank). */
function workingDone(s: LedgerSession, e: LedgerExercise) {
  return e.sets
    .filter(x => x.type === "working" && x.done)
    .map(x => ({ kg: kgOf(x.weight, s.unit), reps: num(x.reps) }));
}

/** A lift's sets that a session counts on the Progress page's charts and
 *  Exercise History: its working sets done, or, in a session with no working
 *  set of it done with reps, its warm-ups done (collectExerciseHistory's
 *  `warmUps`, exerciseHistory.ts topSetOf; user request, 2026-12-11). The
 *  bars, PRs and Compare never count a warm-up. */
function chartedDone(s: LedgerSession, name: string) {
  const mine = s.exercises.filter(e => liftKey(e.name) === liftKey(name));
  const worked = mine.some(e => workingDone(s, e).some(x => x.reps && x.reps > 0));
  return mine.flatMap(e => e.sets
    .filter(x => x.type === (worked ? "working" : "warmup") && x.done)
    .map(x => ({ kg: kgOf(x.weight, s.unit), reps: num(x.reps) })));
}

/** Whether a session counts on the charts by its warm-ups alone (chartedDone). */
function warmUpsAlone(s: LedgerSession, name: string): boolean {
  return !s.exercises.some(e => liftKey(e.name) === liftKey(name) && workingDone(s, e).some(x => x.reps && x.reps > 0));
}

/** Kilos moved. A timed hold moves none: its "reps" are seconds. */
function tonnage(s: LedgerSession): number {
  let t = 0;
  for (const e of s.exercises) {
    if (e.kind === "hold") continue;
    for (const x of workingDone(s, e)) if (x.kg && x.kg > 0 && x.reps && x.reps > 0) t += x.kg * x.reps;
  }
  return t;
}

/** Reps done in working sets. A timed hold's "reps" are seconds, which aren't
 *  reps, so they're left out unless `holds` says otherwise. */
function repsDone(s: LedgerSession, holds = false): number {
  let t = 0;
  for (const e of s.exercises) {
    if (e.kind === "hold" && !holds) continue;
    for (const x of workingDone(s, e)) if (x.reps && x.reps > 0) t += x.reps;
  }
  return t;
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

/** A set's estimated one-rep max, the harness's own copy of the rule (user
 *  decision, 2026-11-25): a single is the weight lifted, 2 to 12 reps Epley,
 *  weight × (1 + reps / 30), and past 12 reps none (a burnout set read as a
 *  heavier "1RM" than a real triple). */
const oneRepMax = (kg: number, reps: number): number =>
  (kg <= 0 || reps < 1 || reps > 12 ? 0 : reps === 1 ? kg : kg * (1 + reps / 30));

/** Stored kg keep three decimals, so a sum can drift by that per set. */
const tolFor = (sessions: LedgerSession[]) => 0.01 + 0.001 * sessions.reduce((n, s) => n + repsDone(s, true), 0);

const norm = (s: string) => s.trim().toLowerCase();

/** Which exercise a typed name is now. A renamed exercise keeps its former
 *  names in the catalogue (`formerNames`), and a session logged under one of
 *  them is that exercise's, shown under its current name. Read from the
 *  catalogue's data, not the app's lookup. Day names never go through this. */
const CURRENT = new Map<string, string>();
for (const e of EXERCISES) for (const f of e.formerNames ?? []) CURRENT.set(norm(f), norm(e.name));
const liftKey = (s: string) => CURRENT.get(norm(s)) ?? norm(s);
const kindOf = (name: string) => Object.entries(LIFTS).find(([n]) => liftKey(n) === liftKey(name))?.[1].kind ?? "weighted";

/** The sessions logged on a program day, by the ledger: its program, and its
 *  slot (or for a custom workout added to it, its name). */
function ledgerOnDay(sessions: LedgerSession[], day: ProgramDayRef): LedgerSession[] {
  // A day of Custom workouts: the free workouts of its name (the lifter never
  // deletes a program, so there are no others).
  if (day.custom) return sessions.filter(s => s.programId === "" && norm(s.workoutName) === norm(day.label));
  if (day.dayId.startsWith("extra:")) {
    return sessions.filter(s => s.programId === day.programId && !s.dayId && norm(s.workoutName) === norm(day.label));
  }
  return sessions.filter(s => s.programId === day.programId && s.dayId === day.dayId);
}

/** The run of `programId` going now (or its last). */
function currentRun(runs: ProgramRun[], programId: string): ProgramRun | null {
  for (let i = runs.length - 1; i >= 0; i--) if (runs[i].programId === programId) return runs[i];
  return null;
}

const ids = (xs: { id: string }[]) => xs.map(x => x.id).sort().join(",");
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

// ─── The state a check reads ─────────────────────────────────────────────────

export type Snapshot = {
  history: CompletedWorkout[];
  programs: SavedProgram[];
  override: DayOverride | null;
  now: Date;
  calendarToday: string;
  /** The day the Workout tab is on (getEffectiveToday). */
  today: string;
  isKg: boolean;
};

export async function snapshot(l: Lifter): Promise<Snapshot> {
  const programs = await l.readPrograms();
  const history = await l.readHistory();
  const active = programs.find(p => p.status === "active") ?? null;
  const now = new Date();
  return {
    history, programs, override: await l.readOverride(), now,
    calendarToday: toYMD(now),
    today: getEffectiveToday(active, history),
    isKg: l.unit === "kg",
  };
}

// ─── Progress page ───────────────────────────────────────────────────────────

const RANGES: RangeKey[] = ["thisWeek", "lastWeek", "thisMonth", "last3Months", "year"];
const METRICS: MetricKey[] = ["volume", "reps", "duration"];

/** The window the range should cover, worked out on its own: [first, last]
 *  inclusive, today included, and how many bars. */
function expectedWindow(range: RangeKey, today: string, earliest: string | null): { start: string; end: string; bars: number } {
  const [y, m, d] = today.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  const monday = addDaysYMD(today, dow === 0 ? -6 : 1 - dow);
  const firstOfMonth = (back: number) => toYMD(new Date(y, m - 1 - back, 1));
  switch (range) {
    case "thisWeek": return { start: monday, end: today, bars: 7 };
    case "lastWeek": return { start: addDaysYMD(monday, -7), end: addDaysYMD(monday, -1), bars: 7 };
    case "thisMonth": return { start: addDaysYMD(monday, -21), end: today, bars: 4 };
    case "last3Months": return { start: firstOfMonth(2), end: today, bars: 3 };
    case "year": {
      let spanned = 3;
      if (earliest) {
        const [ey, em] = earliest.split("-").map(Number);
        spanned = Math.min(12, Math.max(3, (y - ey) * 12 + (m - em) + 1));
      }
      return { start: firstOfMonth(spanned - 1), end: today, bars: spanned };
    }
  }
}

/** ProgressView's bars for one scope, range and metric (its `buckets` and
 *  `volumeSlotsCount` memos). */
function progressBars(snap: Snapshot, scope: ProgramScope, range: RangeKey, metric: MetricKey) {
  const scoped = filterByProgramScope(snap.history, scope, snap.programs);
  let earliest: string | null = null;
  for (const w of scoped) if (earliest === null || w.date < earliest) earliest = w.date;
  const win = rangeWindow(range, snap.now, earliest);
  const aggregate = metric === "volume" ? computeWorkoutTonnage : metric === "reps" ? computeWorkoutReps : computeWorkoutDurationMinutes;
  const kind = getRangeOption(range).bucket;
  const buckets = kind === "day" ? bucketMetricByDay(scoped, win.startYMD, win.chartEndYMD, aggregate)
    : kind === "rollingWeeks" ? bucketMetricByRollingWeeks(scoped, win.startYMD, win.chartEndYMD, aggregate)
    : bucketMetricByMonth(scoped, win.startYMD, win.chartEndYMD, aggregate);
  const slots = range === "thisWeek" || range === "lastWeek" ? 7 : range === "thisMonth" ? 4 : range === "last3Months" ? 3 : yearBarCount(snap.now, earliest);
  return { scoped, earliest, buckets, slots };
}

function scopesFor(snap: Snapshot): { scope: ProgramScope; label: string; programId: string | null }[] {
  // What Progress's Current program stands for (currentScopeProgram, held to
  // the ledger by expectedCurrent): the active one once a workout's logged in
  // its run; until then, or with none active, the one finished last.
  const current = currentScopeProgram(snap.programs, snap.history, snap.calendarToday);
  return [
    { scope: { kind: "all" }, label: "All programs", programId: null },
    ...(current ? [{ scope: { kind: "current" } as ProgramScope, label: `Current (${current.name})`, programId: current.id }] : []),
    ...snap.programs.map(p => ({ scope: { kind: "program", programId: p.id } as ProgramScope, label: p.name, programId: p.id })),
    // The free workouts: in no program (user request, 2026-10-23).
    { scope: { kind: "custom" }, label: "Custom workouts", programId: "" },
  ];
}

/**
 * Which program Progress's Current program should be, from what the lifter
 * did (user request, 2026-11-19): the program on the go once a session is
 * logged in its run, and until then the one whose run finished last (its own
 * program, run again or not). "unchecked" where the ledger alone can't say:
 * nothing finished yet, two finished the same day, or a run shelved since the
 * last finish with a session in it.
 */
function expectedCurrent(l: Lifter, snap: Snapshot): { id: string | null; why: string } | "unchecked" {
  const onTheGo = l.runs.find(r => !r.endYMD);
  if (onTheGo && onTheGo.startYMD <= snap.calendarToday
    && l.sessions.some(s => s.programId === onTheGo.programId && s.date >= onTheGo.startYMD)) {
    return { id: onTheGo.programId, why: `${programName(snap, onTheGo.programId)} is on the go with a session logged in it` };
  }
  const finished = l.runs.filter(r => r.finished === true && r.endYMD);
  if (finished.length === 0) return "unchecked";
  const lastEnd = finished.reduce((m, r) => (r.endYMD! > m ? r.endYMD! : m), "");
  const last = finished.filter(r => r.endYMD === lastEnd);
  if (last.length > 1) return "unchecked";
  const shelvedSince = l.runs.some(r => r.endYMD && r.finished === false && r.startYMD > lastEnd
    && l.sessions.some(s => s.programId === r.programId && s.date > lastEnd && s.date >= r.startYMD && s.date <= r.endYMD!));
  if (shelvedSince) return "unchecked";
  return {
    id: last[0].programId,
    why: `${programName(snap, last[0].programId)} finished last, on ${lastEnd}${onTheGo ? `, and nothing's logged yet in ${programName(snap, onTheGo.programId)}'s run` : ""}`,
  };
}

export function checkProgressBars(l: Lifter, snap: Snapshot): Problem[] {
  const out: Problem[] = [];
  const want = expectedCurrent(l, snap);
  if (want !== "unchecked") {
    const got = currentScopeProgram(snap.programs, snap.history, snap.calendarToday)?.id ?? null;
    if (got !== want.id) {
      out.push({ code: "progress/current", what: `Current program is ${got ? programName(snap, got) : "none"}; ${want.why}` });
    }
  }
  for (const { scope, label, programId } of scopesFor(snap)) {
    const mine = l.sessions.filter(s => programId === null || s.programId === programId);
    let earliest: string | null = null;
    for (const s of mine) if (earliest === null || s.date < earliest) earliest = s.date;
    for (const range of RANGES) {
      const win = expectedWindow(range, snap.calendarToday, earliest);
      const inWindow = mine.filter(s => s.date >= win.start && s.date <= win.end);
      for (const metric of METRICS) {
        const { buckets, slots } = progressBars(snap, scope, range, metric);
        const where = `${label}, ${range}, ${metric}`;
        if (buckets.length !== win.bars || slots !== buckets.length) {
          out.push({ code: "progress/bucket-count", what: `${where}: ${buckets.length} bars drawn on ${slots} slots; the range has ${win.bars}` });
        }
        // Every session in the window in exactly one bar, and nothing else.
        const counted = buckets.flatMap(b => b.workoutIds);
        if (counted.length !== new Set(counted).size) out.push({ code: "progress/bucket-sessions", what: `${where}: a session is counted in two bars` });
        if ([...counted].sort().join(",") !== ids(inWindow)) {
          const missing = inWindow.filter(s => !counted.includes(s.id)).map(s => `${s.workoutName} ${s.date}`);
          const extra = counted.filter(id => !inWindow.some(s => s.id === id));
          out.push({ code: "progress/bucket-sessions", what: `${where}: bars hold the wrong sessions (${win.start}..${win.end}); missing ${missing.join(", ") || "none"}, extra ${extra.length}` });
        }
        const total = buckets.reduce((n, b) => n + b.total, 0);
        if (metric === "volume") {
          const want = inWindow.reduce((n, s) => n + tonnage(s), 0);
          if (!near(total, want, tolFor(inWindow))) out.push({ code: "progress/bucket-total", what: `${where}: bars add to ${fmt(total)} kg; logged ${fmt(want)} kg` });
        } else if (metric === "reps") {
          const want = inWindow.reduce((n, s) => n + repsDone(s), 0);
          const withHolds = inWindow.reduce((n, s) => n + repsDone(s, true), 0);
          if (total !== want) {
            out.push(total === withHolds && withHolds !== want
              ? { code: "progress/hold-seconds-as-reps", what: `${where}: the Reps bars count a plank's seconds as reps (${total} shown, ${want} reps done, ${withHolds - want} were seconds held)` }
              : { code: "progress/bucket-total", what: `${where}: bars add to ${total} reps; ${want} done` });
          }
        } else {
          const want = inWindow.reduce((n, s) => n + s.durationSeconds / 60, 0);
          if (!near(total, want, 0.001)) out.push({ code: "progress/bucket-total", what: `${where}: bars add to ${fmt(total)} min; logged ${fmt(want)} min` });
        }
      }
    }
  }
  return out;
}

/** One chart as the page draws it: the selected (day, exercise)'s points, and
 *  the places it puts them in (utils/exerciseDaySlots.ts). No day under All
 *  programs: every session of the exercise. */
type DrawnChart = { day?: ProgramDayRef; name: string; points: ExerciseDataPoint[]; slots: ChartSlot[]; scopeLabel: string };

/** The Exercise Progress list and every chart it opens, for the scopes a
 *  lifter uses most. */
export function checkProgressDays(l: Lifter, snap: Snapshot): { problems: Problem[]; charts: DrawnChart[] } {
  const out: Problem[] = [];
  const charts: DrawnChart[] = [];
  const counts = new Map<string, Map<string, number>>(); // day key → scope → count
  // What the workout cards say each session was, which the chart's numbers
  // must match; and each exercise across every day, as the page reads it.
  const cards = buildSessionTracks(snap.history, snap.programs, snap.today);
  const everyDay = new Map<string, ExerciseDataPoint[]>();
  for (const { scope, label, programId } of scopesFor(snap)) {
    const scoped = filterByProgramScope(snap.history, scope, snap.programs);
    // All programs lists every exercise rather than days.
    if (scope.kind === "all") {
      const all = checkAllExercises(l, snap, scoped, label);
      out.push(...all.problems);
      charts.push(...all.charts);
      continue;
    }
    const days = scopedProgramDays(scope, snap.programs, scoped, snap.history);
    const mine = l.sessions.filter(s => programId === null || s.programId === programId);
    for (const day of days) {
      const where = `${label}: ${day.programName} ${day.label} (${day.dayId})`;
      const logged = ledgerOnDay(mine, day);
      const shown = sessionCountForDay(scoped, day);
      (counts.get(day.key) ?? counts.set(day.key, new Map()).get(day.key)!).set(label, shown);
      if (shown !== logged.length) {
        const leaked = shown > logged.length && day.dayId.startsWith("extra:")
          ? ` (free "${day.label}" workouts that aren't this program's count on it)` : "";
        out.push({ code: "progress/day-count", what: `${where}: the row says ${shown} sessions; ${logged.length} were logged on it${leaked}` });
      }

      // The day's exercises: every one logged on it, each with its sessions.
      const rows = collectLoggedExercisesForDay(scoped, day);
      const names = new Map<string, { name: string; sessions: number }>();
      for (const s of logged) {
        for (const n of new Set(s.exercises.map(e => liftKey(e.name)))) {
          const e = s.exercises.find(x => liftKey(x.name) === n)!;
          names.set(n, { name: e.name, sessions: (names.get(n)?.sessions ?? 0) + 1 });
        }
      }
      // (Only the names show: a row's sessionCount and last set aren't drawn.)
      // Read as shown, so a row for a renamed exercise must carry its new name.
      const shownNames = rows.map(r => norm(r.name)).sort().join(", ");
      if (shownNames !== [...names.keys()].sort().join(", ")) {
        out.push({ code: "progress/exercise-rows", what: `${where}: lists ${shownNames || "nothing"}; logged ${[...names.keys()].sort().join(", ") || "nothing"}` });
      }

      // Each exercise's chart, its records, and the history page it opens,
      // under each program and Custom workouts: Current program is the
      // active one's own scope, the same charts again.
      if (scope.kind === "current") continue;
      for (const r of rows) {
        const points = collectExerciseHistory(scoped, r.name, day, { warmUps: true });
        // As the page reads them: the program's every session of it.
        const everyKey = `${day.programId}|${r.name}`;
        let programPoints = everyDay.get(everyKey);
        if (!programPoints) {
          const program = snap.programs.find(p => p.id === day.programId);
          programPoints = program ? collectExerciseHistory(snap.history.filter(w => workoutBelongsToProgram(w, program)), r.name, undefined, { warmUps: true }) : [];
          everyDay.set(everyKey, programPoints);
        }
        const slots = exerciseDaySlots({
          exercise: r.name,
          points,
          programPoints,
          history: snap.history,
          tracks: cards,
          todayYMD: snap.today,
          planNow: planForDay(snap.programs.find(p => p.id === day.programId), day.dayId),
        });
        charts.push({ day, name: r.name, points, slots, scopeLabel: label });
        out.push(...checkChart(l, snap, scoped, day, r.name, points, logged, where));
        out.push(...checkChartSlots(points, slots, cards, `${where} › ${r.name}`));
      }
    }
  }
  // One program day reads the same under Current program as under its program.
  for (const byScope of counts.values()) {
    const values = new Set(byScope.values());
    if (values.size > 1) {
      out.push({ code: "progress/day-count-scope", what: `a day row counts differently by scope: ${[...byScope].map(([s, n]) => `${s} ${n}`).join(", ")}` });
    }
  }
  return { problems: out, charts };
}

/** The picker's muscle order, from the catalogue's data, Other last. */
const MUSCLE_CARDS: string[] = [...MUSCLE_GROUPS.filter(m => m !== "All"), "Other"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Exercise Progress under All programs (user request, 2026-10-26): every
 * exercise logged, from any program, day or custom workout, listed once, in
 * the card of the muscle the catalogue gives it (Other with none), the cards
 * in the picker's order; a search for an exercise's name finds it first; and
 * each exercise's chart holds every session that did it, as one day's chart is
 * held, with its places checked by checkDateSlots.
 */
function checkAllExercises(l: Lifter, snap: Snapshot, scoped: CompletedWorkout[], where: string): { problems: Problem[]; charts: DrawnChart[] } {
  const out: Problem[] = [];
  const charts: DrawnChart[] = [];
  const rows = collectLoggedExercises(scoped);
  // Read as shown, so a renamed exercise's row carries its new name.
  const shown = rows.map(r => norm(r.name));
  const logged = [...new Set(l.sessions.flatMap(s => s.exercises.map(e => liftKey(e.name))))].sort();
  if (shown.length !== new Set(shown).size || [...shown].sort().join(", ") !== logged.join(", ")) {
    out.push({ code: "progress/all-exercises", what: `${where}: lists ${[...shown].sort().join(", ") || "nothing"}; logged ${logged.join(", ") || "nothing"}` });
  }

  const muscleOf = (name: string) => EXERCISES.find(e => norm(e.name) === liftKey(name))?.primaryMuscle ?? "Other";
  const groups = groupByMuscle(rows, []);
  const misplaced = groups.flatMap(g => g.rows.filter(r => muscleOf(r.name) !== g.label).map(r => `${r.name} under ${g.label}`));
  const listed = groups.reduce((n, g) => n + g.rows.length, 0);
  const order = groups.map(g => MUSCLE_CARDS.indexOf(g.label));
  if (misplaced.length > 0 || listed !== rows.length || groups.some(g => g.rows.length === 0)
    || order.some((at, i) => at < 0 || (i > 0 && at <= order[i - 1]))) {
    out.push({ code: "progress/all-groups", what: `${where}: cards ${groups.map(g => `${g.label} (${g.rows.length})`).join(", ")} hold ${listed} of ${rows.length} exercises${misplaced.length ? `; ${misplaced.join(", ")}` : ""}` });
  }

  for (const r of rows) {
    const first = searchLoggedExercises(rows, r.name, [])?.[0];
    if (!first || norm(first.name) !== norm(r.name)) {
      out.push({ code: "progress/all-search", what: `${where}: a search for "${r.name}" finds ${first ? first.name : "nothing"} first` });
      break;
    }
  }

  for (const r of rows) {
    const points = collectExerciseHistory(scoped, r, undefined, { warmUps: true });
    const slots = exerciseDateSlots(points, snap.history, snap.programs);
    charts.push({ name: r.name, points, slots, scopeLabel: where });
    out.push(...checkChart(l, snap, scoped, undefined, r.name, points, l.sessions, where));
    out.push(...checkDateSlots(l, snap, points, slots, `${where} › ${r.name}`));
  }
  return { problems: out, charts };
}

/**
 * The chart's places under All programs (utils/exerciseDaySlots.ts
 * exerciseDateSlots): every session once, in the order done, none missed;
 * each under its own date ("3 Mar"), or at the first session of a new year
 * the year, with a line before it; and each saying the workout it was and the
 * program it was logged in, from the ledger.
 */
function checkDateSlots(l: Lifter, snap: Snapshot, points: ExerciseDataPoint[], slots: ChartSlot[], at: string): Problem[] {
  const out: Problem[] = [];
  if (slots.length !== points.length || slots.some((s, i) => s.point?.workoutId !== points[i].workoutId || s.missed !== undefined)) {
    out.push({ code: "chart-slots/sessions", what: `${at}: the chart's ${slots.length} places aren't its ${points.length} sessions, in order` });
    return out;
  }
  const sessions = slots.map(s => l.sessions.find(x => x.id === s.point?.workoutId));
  const { labels, yearBreaks } = dateAxisLabels(slots.map(s => s.point!.date));
  const newYears = sessions.flatMap((s, i) => (s && sessions[i - 1] && sessions[i - 1]!.date.slice(0, 4) !== s.date.slice(0, 4) ? [i] : []));
  for (const [i, s] of sessions.entries()) {
    if (!s) continue;
    const newYear = newYears.includes(i);
    const [y, m, d] = s.date.split("-").map(Number);
    const want = newYear ? String(y) : `${d} ${MONTHS[m - 1]}`;
    if (labels[i].text !== want || labels[i].year !== newYear) {
      out.push({ code: "chart-slots/date", what: `${at}: the session of ${s.date} reads "${labels[i].text}" under it, not "${want}"` });
      break;
    }
  }
  if (yearBreaks.join(",") !== newYears.join(",")) {
    out.push({ code: "chart-slots/year", what: `${at}: lines before places ${yearBreaks.join(", ") || "none"}; new years start at ${newYears.join(", ") || "none"}` });
  }
  for (const [i, s] of sessions.entries()) {
    if (!s) continue;
    const program = s.programId ? snap.programs.find(p => p.id === s.programId)?.name : "Custom workout";
    const want = `${s.workoutName} · ${program}`;
    if (slots[i].from !== want) {
      out.push({ code: "chart-slots/from", what: `${at}: the session of ${s.date} says "${slots[i].from ?? ""}"; it was ${want}` });
      break;
    }
  }
  return out;
}

function checkChart(
  l: Lifter, snap: Snapshot, scoped: CompletedWorkout[], day: ProgramDayRef | undefined, name: string,
  points: ExerciseDataPoint[], logged: LedgerSession[], where: string,
): Problem[] {
  const out: Problem[] = [];
  const at = `${where} › ${name}`;
  const kind = kindOf(name);
  // Sessions that did it: a set done with reps, a working one or, with none
  // of those, a warm-up (chartedDone). (A timed hold's chart isn't held to
  // this: its "reps" are seconds, see hold-seconds-as-reps.)
  const did = logged
    .filter(s => chartedDone(s, name).some(x => x.reps && x.reps > 0))
    .sort((a, b) => a.finishedAt - b.finishedAt);
  const plotted = points.map(p => p.workoutId);
  if (kind !== "hold") {
    const missing = did.filter(s => !plotted.includes(s.id));
    if (missing.length > 0) {
      const bodyweight = missing.every(s => chartedDone(s, name).every(x => !x.kg || x.kg <= 0));
      out.push(bodyweight
        ? { code: "progress/chart-bodyweight", what: `${at}: ${missing.length} of ${did.length} sessions done at bodyweight have no dot (the chart says "${points.length === 0 ? "No sessions yet" : `Sessions logged · ${points.length}`}")` }
        : { code: "progress/chart-sessions", what: `${at}: the chart leaves out ${missing.map(s => s.date).join(", ")}` });
    }
  }
  const extra = plotted.filter(id => !logged.some(s => s.id === id));
  if (extra.length > 0) out.push({ code: "progress/chart-sessions", what: `${at}: the chart plots ${extra.length} sessions not done on this day` });

  // In the order they were done, with what was lifted.
  const order = did.filter(s => plotted.includes(s.id)).map(s => s.id).join(",");
  const drawn = points.filter(p => did.some(s => s.id === p.workoutId)).map(p => p.workoutId).join(",");
  if (order !== drawn) out.push({ code: "progress/chart-order", what: `${at}: dots aren't in the order the sessions were done` });
  for (const p of points) {
    const s = l.sessions.find(x => x.id === p.workoutId);
    if (!s) continue;
    const sets = chartedDone(s, name)
      .filter(x => x.kg && x.kg > 0 && x.reps && x.reps > 0) as { kg: number; reps: number }[];
    const top = Math.max(0, ...sets.map(x => x.kg));
    const volume = sets.reduce((n, x) => n + x.kg * x.reps, 0);
    if (!near(p.topWeight, top, 0.002) || !near(p.sessionVolume, volume, 0.01 + 0.001 * sets.length * 20)) {
      out.push({ code: "progress/chart-values", what: `${at} ${s.date}: dot reads ${fmt(p.topWeight)} kg top / ${fmt(p.sessionVolume)} volume; lifted ${fmt(top)} / ${fmt(volume)}` });
    }
    // Est. 1RM: the best set by the rule (oneRepMax below: a single its own
    // weight, 2 to 12 reps weight × (1 + reps / 30), past 12 none). A timed hold has
    // none: its "reps" are seconds.
    const e1rm = kind === "hold" ? 0 : Math.max(0, ...sets.map(x => oneRepMax(x.kg, x.reps)));
    if (!near(p.e1rm, e1rm, 0.01)) {
      out.push({ code: "progress/chart-e1rm", what: `${at} ${s.date}: Est. 1RM reads ${fmt(p.e1rm)} kg; the best set lifted works out at ${fmt(e1rm)}` });
    }
  }

  // Each tab's sessions: Sets every session it was done in, Strength the
  // sessions with weight on the bar.
  const weighted = did.filter(s => chartedDone(s, name).some(x => x.kg && x.kg > 0 && x.reps && x.reps > 0));
  for (const metric of ["strength", "sets"] as const) {
    const want = (metric === "sets" ? did : weighted).map(s => s.id).join(",");
    const got = points.filter(p => drawsOn(p, metric)).map(p => p.workoutId).filter(id => did.some(s => s.id === id)).join(",");
    if (kind !== "hold" && want !== got) {
      out.push({ code: "progress/chart-metric", what: `${at}: ${metric === "sets" ? "Sets" : "Strength"} draws ${got.split(",").filter(Boolean).length} sessions; ${(metric === "sets" ? did : weighted).length} should show there` });
    }
  }

  // Sets: a block for every working set lifted, in the order lifted, with its
  // own weight and reps (a hold's seconds).
  const liftedSets = (s: LedgerSession) => chartedDone(s, name)
    .filter(x => x.reps && x.reps > 0).map(x => ({ kg: x.kg && x.kg > 0 ? x.kg : 0, reps: x.reps! }));
  for (const p of points) {
    const s = l.sessions.find(x => x.id === p.workoutId);
    if (!s) continue;
    const want = liftedSets(s);
    if (want.length !== p.sets.length || want.some((w, i) => p.sets[i].reps !== w.reps || !near(p.sets[i].weight, w.kg, 0.002))) {
      out.push({ code: "progress/chart-sets", what: `${at} ${s.date}: Sets draws ${p.sets.map(x => `${fmt(x.weight)}×${x.reps}`).join(" ")}; lifted ${want.map(x => `${fmt(x.kg)}×${x.reps}`).join(" ")}` });
    }
  }

  // The records under the chart: weights only, so none from a bodyweight set.
  const prs = computePRs(points, scoped, name, day);
  const withWeight = points.filter(p => p.topWeight > 0);
  if (withWeight.length === 0) {
    if (prs.heaviest || prs.bestSetVolume || prs.bestSessionVolume) {
      out.push({ code: "progress/pr-tiles", what: `${at}: done only at bodyweight, yet a record reads ${fmt(prs.heaviest?.value ?? prs.bestSetVolume?.value ?? prs.bestSessionVolume?.value ?? 0)}` });
    }
  } else {
    const heaviest = Math.max(...withWeight.map(p => p.topWeight));
    if (!prs.heaviest || !near(prs.heaviest.value, heaviest, 0.002)) {
      out.push({ code: "progress/pr-tiles", what: `${at}: Heaviest says ${prs.heaviest ? fmt(prs.heaviest.value) : "—"}; the chart's heaviest is ${fmt(heaviest)}` });
    }
    const best = Math.max(...withWeight.map(p => p.sessionVolume));
    if (!prs.bestSessionVolume || !near(prs.bestSessionVolume.value, best, 0.01)) {
      out.push({ code: "progress/pr-tiles", what: `${at}: Most Volume says ${prs.bestSessionVolume ? fmt(prs.bestSessionVolume.value) : "—"}; the chart's best is ${fmt(best)}` });
    }
  }

  // The sessions that hold records: those with a working set done, or, when
  // there are none, those of warm-ups alone (computePRs).
  const worked = did.filter(s => !warmUpsAlone(s, name));
  const holding = worked.length > 0 ? worked : did;
  // Most reps: the most reps done in a set, bodyweight included, at the
  // heaviest weight that did them; and the set it names is the block Sets
  // draws gold.
  const everySet = holding.flatMap(s => liftedSets(s));
  if (everySet.length > 0) {
    const maxReps = Math.max(...everySet.map(x => x.reps));
    const heaviestAt = Math.max(...everySet.filter(x => x.reps === maxReps).map(x => x.kg));
    const m = prs.mostReps;
    if (!m || m.value !== maxReps || !near(m.weight ?? 0, heaviestAt, 0.002)) {
      out.push({ code: "progress/pr-most-reps", what: `${at}: Most reps reads ${m ? `${m.value} at ${fmt(m.weight ?? 0)}` : "—"}; the most lifted was ${maxReps} at ${fmt(heaviestAt)}` });
    } else {
      const block = points.find(p => p.workoutId === m.workoutId)?.sets[m.setIndex ?? -1];
      if (!block || block.reps !== m.value || !near(block.weight, m.weight ?? 0, 0.002)) {
        out.push({ code: "progress/pr-most-reps", what: `${at}: Most reps names set ${(m.setIndex ?? -1) + 1} on ${m.date}, which wasn't ${m.value} reps` });
      }
    }
  }
  // Estimated 1RM, the record row marked as an estimate: the best set lifted,
  // by the rule (oneRepMax). A timed hold has none.
  if (kind !== "hold") {
    const best = Math.max(0, ...everySet.filter(x => x.kg > 0).map(x => oneRepMax(x.kg, x.reps)));
    if (best > 0 ? !prs.oneRepMax || !near(prs.oneRepMax.value, best, 0.01) : prs.oneRepMax !== null) {
      out.push({ code: "progress/pr-e1rm", what: `${at}: Estimated 1RM reads ${prs.oneRepMax ? fmt(prs.oneRepMax.value) : "—"}; the best set lifted works out at ${fmt(best)}` });
    }
  }

  // What the two tiles and the header say, from what was lifted (a timed
  // hold moves no volume and has no 1RM): Best Set is a set that was done,
  // the heaviest by weight × reps ("90 kg × 8"); Most Volume, the sets and
  // reps of the session that moved the most ("4 sets · 38 reps"); and the
  // header's % change, each line's last session against its first (a session
  // of warm-ups alone is a dot of the line, so it's in the change).
  if (kind !== "hold") {
    const rowsOf = (from: LedgerSession[]) => from.map(s => ({
      s,
      sets: chartedDone(s, name).filter(x => x.kg && x.kg > 0 && x.reps && x.reps > 0) as { kg: number; reps: number }[],
    })).filter(r => r.sets.length > 0);
    const rows = rowsOf(holding);
    const lineRows = rowsOf(did);
    if (rows.length > 0) {
      const maxSet = Math.max(...rows.flatMap(r => r.sets.map(x => x.kg * x.reps)));
      const set = prs.bestSetVolume;
      const setDone = !!set && set.weight != null && set.reps != null
        && rows.some(r => r.sets.some(x => near(x.kg, set.weight!, 0.002) && x.reps === set.reps && near(x.kg * x.reps, maxSet, 0.5)));
      if (!set || !near(set.value, maxSet, 0.5) || !setDone) {
        out.push({ code: "progress/pr-best-set", what: `${at}: Best Set reads ${set ? `${fmt(set.weight ?? 0)} × ${set.reps ?? 0} (${fmt(set.value)})` : "—"}; the best set lifted was ${fmt(maxSet)}` });
      }
      const sessions = rows.map(r => ({
        vol: r.sets.reduce((n, x) => n + x.kg * x.reps, 0), sets: r.sets.length, reps: r.sets.reduce((n, x) => n + x.reps, 0),
      }));
      const maxVol = Math.max(...sessions.map(v => v.vol));
      const most = prs.bestSessionVolume;
      if (!most || !sessions.some(v => near(v.vol, maxVol, 0.5) && v.sets === most.sets && v.reps === most.reps)) {
        out.push({ code: "progress/pr-most-volume", what: `${at}: Most Volume reads ${most ? `${most.sets} sets · ${most.reps} reps` : "—"}; the session that moved ${fmt(maxVol)} kg had ${sessions.filter(v => near(v.vol, maxVol, 0.5)).map(v => `${v.sets} sets · ${v.reps} reps`).join(" or ")}` });
      }
      for (const [metric, values] of [
        ["strength", lineRows.map(r => Math.max(...r.sets.map(x => x.kg)))],
        ["volume", lineRows.map(r => r.sets.reduce((n, x) => n + x.kg * x.reps, 0))],
      ] as const) {
        const shown = chartChange(points, metric);
        const want = values.length >= 2 ? ((values[values.length - 1] - values[0]) / values[0]) * 100 : null;
        const agrees = shown === null
          ? want === null
          : want !== null && near(shown.pct, want, 0.05) && shown.sinceYMD === lineRows[0].s.date;
        if (!agrees) {
          out.push({ code: "progress/chart-change", what: `${at}: ${metric} reads ${shown ? `${fmt(shown.pct)}% since ${shown.sinceYMD}` : "no change"}; lifted ${want === null ? "one session" : `${fmt(want)}% since ${lineRows[0].s.date}`}` });
        }
      }
    }
  }

  // "See Exercise History": opened on the chart's day, the same sessions, and
  // under All programs on every one. The params the chart sends
  // (ExerciseProgressionChart), read as the page reads them: a day of Custom
  // workouts by its key alone, no day at all under All programs.
  const chartPicks: HistoryPick[] = !day ? [] : picksFromHistoryParams(day.custom
    ? { customDay: day.custom.key, dayName: day.label }
    : { programId: day.programId, dayId: day.dayId, dayName: day.label });
  const page = exerciseHistoryRows(snap.history, snap.programs, { exerciseName: name, picks: chartPicks, days: 365, today: snap.now });
  const cutoff = addDaysYMD(snap.calendarToday, -365);
  const didIt = (s: LedgerSession) => s.date >= cutoff && s.exercises.some(e => liftKey(e.name) === liftKey(name) && e.sets.some(x => x.done));
  const shouldList = logged.filter(didIt);
  if (ids(page.map(r => ({ id: r.workoutId }))) !== ids(shouldList)) {
    const others = page.filter(r => !shouldList.some(s => s.id === r.workoutId));
    const fromOther = others.map(r => l.sessions.find(s => s.id === r.workoutId)).filter(Boolean) as LedgerSession[];
    const why = fromOther.length > 0
      ? ` (it also lists ${fromOther.length} from ${[...new Set(fromOther.map(s => `${programName(snap, s.programId)} ${s.workoutName}`))].join(", ")})`
      : "";
    out.push({ code: "progress/history-page", what: `${at}: Exercise History lists ${page.length} sessions, the chart's ${day ? "day" : "exercise"} has ${shouldList.length}${why}` });
  }
  // Its filter: the chart's whole program (every day of it), and the free
  // workouts, each the sessions of it logged there; and both picked at once,
  // the two together. (A day's chart: one under All programs is every
  // program's, which the page's own filter starts on.)
  if (day) {
    const programPick: HistoryPick[] = snap.programs.some(p => p.id === day.programId) ? [{ kind: "program", programId: day.programId }] : [];
    const freePick: HistoryPick[] = [{ kind: "free" }];
    for (const [picks, should, what] of [
      [programPick, l.sessions.filter(s => s.programId === day.programId && didIt(s)), programName(snap, day.programId)],
      [freePick, l.sessions.filter(s => s.programId === "" && didIt(s)), "free workouts"],
      [[...programPick, ...freePick], l.sessions.filter(s => (s.programId === day.programId || s.programId === "") && didIt(s)), `${programName(snap, day.programId)} and free workouts`],
    ] as const) {
      if (picks.length === 0) continue;
      const listed = exerciseHistoryRows(snap.history, snap.programs, { exerciseName: name, picks, days: 365, today: snap.now });
      if (ids(listed.map(r => ({ id: r.workoutId }))) !== ids([...should])) {
        out.push({ code: "progress/history-filter", what: `${at}: Exercise History filtered to ${what} lists ${listed.length} sessions; ${should.length} were logged there` });
      }
    }
  }

  // Each session's top set against the one the page lists before it (in any
  // range), from what was typed: a change of weight, else of reps; and the
  // note written on it.
  const everyListed = exerciseHistoryRows(snap.history, snap.programs, { exerciseName: name, picks: chartPicks, days: 100_000, today: snap.now });
  const typedTop = (id: string | undefined) => {
    const s = id ? l.sessions.find(x => x.id === id) : undefined;
    if (!s) return null;
    let best: { kg: number; reps: number } | null = null;
    // A session of warm-ups alone by its best one (chartedDone).
    for (const x of chartedDone(s, name)) {
      if (!x.reps || x.reps <= 0) continue;
      const kg = x.kg && x.kg > 0 ? x.kg : 0;
      if (!best || kg > best.kg || (kg === best.kg && x.reps > best.reps)) best = { kg, reps: x.reps };
    }
    return best;
  };
  for (const row of page) {
    const s = l.sessions.find(x => x.id === row.workoutId);
    if (!s) continue;
    const now = typedTop(row.workoutId);
    const before = typedTop(everyListed[everyListed.findIndex(r => r.workoutId === row.workoutId) + 1]?.workoutId);
    // A weight typed in pounds is stored in kilos to a few places, so the
    // kilos between two sessions are a hundredth either way of the typed ones.
    const weightKg = now && before ? now.kg - before.kg : 0;
    const want = !now || !before ? "none"
      : Math.abs(weightKg) >= SAME_KG ? `weight ${fmt(weightKg)}`
      : now.reps !== before.reps ? `reps ${now.reps - before.reps}`
      : "same";
    const c = row.change;
    const got = !c ? "none" : c.kind === "weight" ? `weight ${fmt(c.kg)}` : c.kind === "reps" ? `reps ${c.reps}` : "same";
    const agrees = c?.kind === "weight" ? want.startsWith("weight") && near(c.kg, weightKg, 0.02) : got === want;
    if (!agrees) {
      out.push({ code: "progress/history-change", what: `${at} ${s.date}: Exercise History reads its top set as ${got} on the session before; lifted ${want}` });
      break;
    }
    const note = [...new Set(s.exercises.filter(e => liftKey(e.name) === liftKey(name)).map(e => e.note.trim()).filter(Boolean))].join("\n");
    if (row.notes !== note) {
      out.push({ code: "progress/history-note", what: `${at} ${s.date}: Exercise History's note reads "${row.notes}"; written was "${note}"` });
      break;
    }
    // Its trophies and rep PR medals (utils/repPrs.ts): the ones the session's
    // Journal page draws, on the exercise's done sets in order. The page works
    // them out for every session in one pass; the Journal, one session at a
    // time.
    const saved = snap.history.find(w => w.id === row.workoutId);
    if (saved) {
      const want = exerciseIdentity({ name });
      const onPage = (marks: boolean[][]) => saved.exercises.flatMap((e, i) =>
        exerciseIdentity(e) === want ? e.sets.flatMap((x, j) => (x.done ? [marks[i][j]] : [])) : []);
      const trophies = onPage(prSetsOfWorkout(saved, snap.history));
      const medals = onPage(repPrSetsOfWorkout(saved, snap.history));
      if (row.prs.join() !== trophies.join() || row.repPrs.join() !== medals.join()) {
        const marks = (prs: boolean[], reps: boolean[]) => prs.map((t, i) => (t ? "trophy" : reps[i] ? "medal" : "-")).join(" ");
        out.push({ code: "progress/history-marks", what: `${at} ${s.date}: Exercise History marks its sets ${marks(row.prs, row.repPrs)}; its Journal page, ${marks(trophies, medals)}` });
        break;
      }
    }
  }
  return out;
}

function programName(snap: Snapshot, id: string): string {
  return id ? snap.programs.find(p => p.id === id)?.name ?? id : "a free workout's";
}

/**
 * The exercise chart's places (utils/exerciseDaySlots.ts): every session drawn
 * once; each the schedule placed on the number its workout card reads, so the
 * chart's 5 is the card's "5th session" (user decision, 2026-10-22); numbers
 * that never go back within a run; and a miss never on a session's number.
 */
function checkChartSlots(points: ExerciseDataPoint[], slots: ChartSlot[], cards: SessionTracks, at: string): Problem[] {
  const out: Problem[] = [];
  const drawn = slots.flatMap(s => (s.point ? [s.point.workoutId] : []));
  const wanted = new Set(points.map(p => p.workoutId));
  if (drawn.length !== points.length || new Set(drawn).size !== drawn.length || drawn.some(id => !wanted.has(id))) {
    out.push({ code: "chart-slots/sessions", what: `${at}: the chart draws ${drawn.length} sessions (${new Set(drawn).size} different) of its ${points.length}` });
  }
  for (const s of slots) {
    // Placed on its day's schedule (a session the schedule can't place counts).
    if (!s.point || cards.missedById[s.point.workoutId] === undefined) continue;
    const card = cards.numberById[s.point.workoutId];
    if (card !== s.number) {
      out.push({ code: "chart-slots/number", what: `${at}: the session of ${s.point.date} is ${s.number} on the chart; its card says ${card}` });
      break;
    }
  }
  for (let k = 1; k < slots.length; k++) {
    if (slots[k].run === slots[k - 1].run && slots[k].number < slots[k - 1].number) {
      out.push({ code: "chart-slots/order", what: `${at}: place ${k} reads ${slots[k].number}, after ${slots[k - 1].number}` });
      break;
    }
  }
  const sessionAt = new Set(slots.flatMap(s => (s.point ? [`${s.run}:${s.number}`] : [])));
  const onSession = slots.find(s => s.missed !== undefined && sessionAt.has(`${s.run}:${s.number}`));
  if (onSession) {
    out.push({ code: "chart-slots/miss-on-session", what: `${at}: ${onSession.missed} reads missed at ${onSession.number}, a session's number` });
  }
  return out;
}

// ─── The exercise chart's layout ─────────────────────────────────────────────

const WIDTHS = [375, 390, 393, 402, 428, 430, 440];

/**
 * The exercise chart as it's drawn (utils/exerciseChartLayout.ts), on every
 * phone width: every session in reach of the scroll and the newest on screen
 * when it opens; then every screenful the row can stop on, a slot at a time:
 * an axis that steps by the load jump on Strength, never repeats or dips below
 * zero, shows a real change across the plot without stretching a wobble, and
 * holds every dot, block and bar on screen (and the numbers over them) inside
 * the chart.
 */
export function checkChartLayout(drawn: DrawnChart[]): Problem[] {
  const out: Problem[] = [];
  for (const c of drawn) {
    const slots = c.slots;
    const n = slots.length;
    if (n === 0) continue;
    const name = `${c.day ? `${c.day.programName} ${c.day.label}` : c.scopeLabel} › ${c.name} (${c.points.length} sessions in ${n} places)`;
    for (const width of WIDTHS) {
      const g = exerciseChartGeometry(n, width);
      if (slotX(g, 0) < g.spacing / 2 - 0.01 || slotX(g, n - 1) > g.contentWidth - g.spacing / 2 + 0.01) {
        out.push({ code: "chart-layout/slot-outside", what: `${name} on ${width}pt: the row is ${fmt(g.contentWidth)} wide, its slots run ${fmt(slotX(g, 0))}..${fmt(slotX(g, n - 1))}` });
      }
      // It opens on the newest, wholly on screen.
      const newest = slotX(g, n - 1) - g.maxScrollX;
      const opened = visibleSlots(g, n, g.maxScrollX);
      if (newest - g.spacing / 2 < -0.01 || newest + g.spacing / 2 > g.viewportWidth + 0.01 || opened.last !== n - 1) {
        out.push({ code: "chart-layout/newest-hidden", what: `${name} on ${width}pt: it opens on sessions ${opened.first + 1}–${opened.last + 1}, the newest at ${fmt(newest)} of ${fmt(g.viewportWidth)}` });
      }
    }
    // Every screenful a scroll can stop on, a slot at a time (on a 390pt
    // phone: the axis depends on which sessions are on screen, not the width).
    const g = exerciseChartGeometry(n, 390);
    const seen = new Set<string>();
    for (let x = g.maxScrollX; ; x = Math.max(0, x - g.spacing)) {
      const { first, last } = visibleSlots(g, n, x);
      if (!seen.has(`${first}-${last}`)) {
        seen.add(`${first}-${last}`);
        for (const metric of EXERCISE_METRIC_OPTIONS.map(o => o.key)) {
          out.push(...checkScreenful(slots, metric, first, last, g, `${name}, places ${first + 1}–${last + 1} on ${metric}`));
        }
      }
      if (x === 0) break;
    }
  }
  return out;
}

function checkScreenful(
  slots: ChartSlot[], metric: ExerciseMetricKey, first: number, last: number, g: ExerciseChartGeometry, at: string,
): Problem[] {
  const out: Problem[] = [];
  const points = slots.map(s => s.point);
  const on = points.slice(first, last + 1).filter((p): p is ExerciseDataPoint => !!p && drawsOn(p, metric));
  if (on.length === 0) return out;
  // The plot's axis: on Sets and Volume it stands the empty bars of the
  // misses on screen too.
  const axis = compareWindowAxis(slots, [], metric, first, last)!;
  const values = on.map(p => chartValue(p, metric));
  if (new Set(axis.labels).size !== axis.labels.length) {
    out.push({ code: "chart-layout/axis-repeat", what: `${at}: the y-axis reads ${axis.labels.join(", ")}` });
  }
  if (axis.min < 0) out.push({ code: "chart-layout/axis-below-zero", what: `${at}: the y-axis starts at ${fmt(axis.min)}` });
  // A bar's height is its value: Sets and Volume stand on zero.
  if (metric !== "strength" && axis.min !== 0) {
    out.push({ code: "chart-layout/bars-off-zero", what: `${at}: the bars stand on ${fmt(axis.min)}, not zero` });
  }
  const inPlot = (y: number) => y >= PLOT_TOP - 0.01 && y <= PLOT_TOP + CHART_HEIGHT + 0.01;
  const shown = (slot: number) => slot >= first && slot <= last;
  if (metric === "strength") {
    // Strength reads in the jumps the weights were loaded in: sessions loaded
    // mainly 5 kg at a time read "40, 50, 60", never "44, 48, 52" (user
    // report, 2026-10-12).
    const jump = axisLoadStep(values);
    const off = jump === null ? [] : axis.labels.map((_, i) => axis.min + i * axis.stepValue)
      .filter(v => Math.abs(v - Math.round(v / jump) * jump) > 0.01);
    if (off.length) {
      out.push({ code: "chart-layout/axis-off-load", what: `${at}: weights loaded ${jump} at a time read against ${axis.labels.join(", ")}` });
    }
    // Zoomed to what's drawn: a change worth seeing fills the plot, and a
    // wobble stays a wobble. What's drawn is the dots and a miss's empty
    // circle, which sits on the line between them and can sit past them on a
    // line to a session off screen: the plot holds it, so it's measured too.
    const line = strengthLine(slots, g);
    const missedAt = slots.flatMap((s, k) => (s.missed !== undefined ? [k] : []));
    const marks = [...values, ...line.missedVs.filter((_, i) => shown(missedAt[i]))];
    const hi = Math.max(...marks);
    const lo = Math.min(...marks);
    const share = (dotY(lo, axis) - dotY(hi, axis)) / CHART_HEIGHT;
    if (hi - lo >= 0.2 * hi && share < 0.3) {
      out.push({ code: "chart-layout/axis-squash", what: `${at}: marks from ${fmt(lo)} to ${fmt(hi)} fill ${Math.round(share * 100)}% of the plot (axis ${axis.labels.join(" ")})` });
    }
    if (hi - lo <= 0.05 * hi && share > 0.25) {
      out.push({ code: "chart-layout/axis-stretch", what: `${at}: a ${fmt(hi - lo)} wobble on ${fmt(hi)} spans ${Math.round(share * 100)}% of the plot (axis ${axis.labels.join(" ")})` });
    }
    const dots = strengthDots(points, g, axis);
    for (const [i, d] of dots.entries()) {
      if (!shown(d.slot)) continue;
      if (!inPlot(d.y)) {
        out.push({ code: "chart-layout/dot-outside", what: `${at}: place ${d.slot + 1}'s ${fmt(chartValue(d.point, metric))} dot sits outside the ${axis.labels[0]}–${axis.labels[axis.labels.length - 1]} axis` });
        break;
      }
      if (d.labelY - LABEL_H / 2 < 0 || d.labelY + LABEL_H / 2 > PLOT_TOP + CHART_HEIGHT) {
        out.push({ code: "chart-layout/label-outside", what: `${at}: place ${d.slot + 1}'s reps don't fit over or under its dot` });
        break;
      }
      // Its reps clear of the line either side, by a point at least, walked a
      // quarter of a point at a time (user report, 2026-10-13: a steep climb
      // ran the line through them).
      const half = strengthLabelInkWidth(strengthLabel(d.point)) / 2;
      const ink = { l: d.labelX - half, r: d.labelX + half, t: d.labelY - LABEL_INK_UP, b: d.labelY + LABEL_INK_DOWN };
      let gap = Infinity;
      for (const n of [dots[i - 1], dots[i + 1]]) {
        if (!n) continue;
        const steps = Math.ceil(Math.hypot(n.x - d.x, n.y - d.y) * 4);
        for (let s = 0; s <= steps; s++) {
          const x = d.x + ((n.x - d.x) * s) / steps;
          const y = d.y + ((n.y - d.y) * s) / steps;
          gap = Math.min(gap, Math.hypot(Math.max(ink.l - x, 0, x - ink.r), Math.max(ink.t - y, 0, y - ink.b)) - LINE_STROKE / 2);
        }
      }
      if (gap < 1) {
        out.push({ code: "chart-layout/label-on-line", what: `${at}: session ${d.slot + 1}'s reps sit ${gap.toFixed(1)}pt from the line` });
        break;
      }
    }
    // A miss's empty circle on the line, inside the plot: one per miss once
    // there's a line, in their order.
    const outside = line.missedVs.findIndex((v, i) => shown(missedAt[i]) && !inPlot(dotY(v, axis)));
    if (outside >= 0) {
      out.push({ code: "chart-layout/ring-outside", what: `${at}: the miss at place ${missedAt[outside] + 1} sits at ${fmt(line.missedVs[outside])}, outside the ${axis.labels[0]}–${axis.labels[axis.labels.length - 1]} axis` });
    }
  } else if (metric === "sets") {
    for (const st of setStacks(points, g, axis).filter(s => shown(s.slot))) {
      if (!inPlot(st.top) || st.blocks.some(b => !(b.h > 0) || !inPlot(b.y) || !inPlot(b.y + b.h))) {
        out.push({ code: "chart-layout/block-outside", what: `${at}: session ${st.slot + 1}'s stack runs outside the ${axis.labels[0]}–${axis.labels[axis.labels.length - 1]} axis` });
        break;
      }
      // Its weight over it, inside the chart (under its top, it would sit on
      // the blocks).
      if (st.labelY > st.top || st.labelY - LABEL_H / 2 < 0) {
        out.push({ code: "chart-layout/label-outside", what: `${at}: the weight over session ${st.slot + 1} has no room over its stack` });
        break;
      }
    }
  } else {
    for (const b of volumeBars(points, g, axis).filter(b => shown(b.slot))) {
      if (!inPlot(b.y)) {
        out.push({ code: "chart-layout/bar-outside", what: `${at}: session ${b.slot + 1}'s bar runs outside the ${axis.labels[0]}–${axis.labels[axis.labels.length - 1]} axis` });
        break;
      }
      if (b.labelY > b.y || b.labelY - LABEL_H / 2 < 0) {
        out.push({ code: "chart-layout/label-outside", what: `${at}: the kilos over session ${b.slot + 1} have no room over its bar` });
        break;
      }
    }
  }
  // Sets and Volume: a miss's empty bar on screen, inside the plot.
  if (metric !== "strength") {
    const empty = missedBars(slots, metric, 0, g);
    const outside = empty.vs.findIndex((v, i) => shown(Math.round((empty.xs[i] - g.offset) / g.spacing - 0.5)) && !inPlot(dotY(v, axis)));
    if (outside >= 0) {
      out.push({ code: "chart-layout/empty-bar-outside", what: `${at}: a miss's empty bar stands to ${fmt(empty.vs[outside])}, outside the ${axis.labels[0]}–${axis.labels[axis.labels.length - 1]} axis` });
    }
  }
  return out;
}

// ─── The program page ────────────────────────────────────────────────────────

export function checkProgramPages(l: Lifter, snap: Snapshot): Problem[] {
  const out: Problem[] = [];
  for (const p of snap.programs) {
    const run = currentRun(l.runs, p.id);
    if (!run) continue;
    const page = buildProgramHistory(p, snap.history, snap.today);
    const mine = l.sessions.filter(s => s.programId === p.id && s.date >= run.startYMD);
    const where = `${p.name}'s page (run from ${run.startYMD}, ${p.status}${p.pausedAt ? ", on hold" : ""})`;
    if (page.totals.sessions !== mine.length) {
      const shown = new Set(page.weeks.flatMap(w => w.sessions.map(s => s.id)));
      const dropped = mine.filter(s => !shown.has(s.id));
      const startNow = p.startDate;
      out.push({
        code: dropped.length > 0 && dropped.every(s => s.date < run.startYMD || s.date < startNowYMD(p)) ? "program-page/sessions-before-start" : "program-page/sessions",
        what: `${where}: shows ${page.totals.sessions} sessions; ${mine.length} were logged in this run${dropped.length ? `, ${dropped.length} missing (${dropped.slice(0, 4).map(s => s.date).join(", ")}${dropped.length > 4 ? "…" : ""}); its start date now reads ${startNow}` : ""}`,
      });
    }
    // A past day reads as it did on the day (whatever holds, moves and logs
    // came after), and a hold the run came back from reads as held.
    // Past the program's end the page reads "off" (the run ends there by
    // itself: utils/programLifecycle.ts runFinishedOn), and a shelved
    // program's page ends at its last session.
    const finish = programFinishDate(p);
    const lastSession = mine.reduce((m, s) => (s.date > m ? s.date : m), "");
    const endsAt = p.status === "paused" ? lastSession : finish ? toYMD(finish) : "9999-12-31";
    const days = page.weeks.flatMap(w => w.days).filter(d => d.ymd < snap.today && d.ymd >= run.startYMD);
    for (const d of days) {
      const was = l.plans.get(d.ymd);
      if (!was || was.programId !== p.id || d.ymd > endsAt) continue;
      const ok = was.planned
        ? d.state === "trained" || d.state === "missed" || d.state === "replaced"
        : d.state === "rest" || d.state === "trained" || d.state === "held" || d.state === "off";
      if (!ok) {
        out.push({ code: "program-page/day-rewritten", what: `${where}: ${d.ymd} reads ${d.state}; that day had ${was.planned ? "a workout planned" : "nothing planned"}` });
        break;
      }
    }
    for (const h of l.holds.filter(x => x.programId === p.id && x.from >= run.startYMD)) {
      const wrong = days.find(d => d.ymd >= h.from && d.ymd < (h.to ?? snap.today) && d.state !== "held" && d.state !== "trained");
      if (wrong) out.push({ code: "program-page/hold", what: `${where}: ${wrong.ymd}, on hold from ${h.from}${h.to ? ` to ${h.to}` : ""}, reads ${wrong.state}` });
    }

    // Newest first, a week apart, numbered from the first.
    for (let i = 1; i < page.weeks.length; i++) {
      if (addDaysYMD(page.weeks[i].startYMD, 7) !== page.weeks[i - 1].startYMD) {
        out.push({ code: "program-page/weeks", what: `${where}: weeks ${page.weeks[i].startYMD} and ${page.weeks[i - 1].startYMD} aren't a week apart` });
        break;
      }
    }
    for (const w of page.weeks) {
      const inWeek = mine.filter(s => s.date >= w.startYMD && s.date <= addDaysYMD(w.startYMD, 6));
      if (ids(w.sessions) !== ids(inWeek)) {
        if (!out.some(x => x.code.startsWith("program-page/sessions"))) {
          out.push({ code: "program-page/week-sums", what: `${where}, week of ${w.startYMD}: ${w.sessions.length} sessions shown, ${inWeek.length} logged` });
        }
        continue;
      }
      const vol = inWeek.reduce((n, s) => n + tonnage(s), 0);
      const sets = inWeek.reduce((n, s) => n + s.exercises.reduce((m, e) => m + workingDone(s, e).length, 0), 0);
      const secs = inWeek.reduce((n, s) => n + s.durationSeconds, 0);
      const dates = new Set(inWeek.map(s => s.date)).size;
      if (!near(w.volumeKg, vol, tolFor(inWeek)) || w.sets !== sets || w.durationSeconds !== secs || w.done !== dates) {
        out.push({ code: "program-page/week-sums", what: `${where}, week of ${w.startYMD}: shows ${fmt(w.volumeKg)} kg, ${w.sets} sets, ${w.durationSeconds}s, ${w.done} days; logged ${fmt(vol)} kg, ${sets} sets, ${secs}s, ${dates} days` });
      }
    }
  }
  return out;
}

function startNowYMD(p: SavedProgram): string {
  const [d, mon, y] = p.startDate.split(" ");
  const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(mon);
  return m < 0 ? "" : toYMD(new Date(Number(y), m, Number(d)));
}

// ─── Home ────────────────────────────────────────────────────────────────────

export function checkHome(l: Lifter, snap: Snapshot): Problem[] {
  const out: Problem[] = [];
  const active = snap.programs.find(p => p.status === "active") ?? null;
  const resolved = resolveWorkoutForDate(active, snap.override, snap.today, snap.programs);
  const weekStart = weekStartFor(snap.today);
  const schedule = buildWeekSchedule({
    program: active, history: snap.history, weekStartYMD: weekStart, effectiveToday: snap.today,
    resolvedTodayName: resolved?.name ?? null, override: snap.override, allPrograms: snap.programs,
  });
  const totals = weekTotals(schedule.sessions);
  const week = l.sessions.filter(s => s.date >= weekStart && s.date <= addDaysYMD(weekStart, 6));
  // The ring counts DAYS trained, as its plan counts days.
  const daysTrained = new Set(week.map(s => s.date)).size;
  if (schedule.completedCount !== daysTrained) out.push({ code: "home/week-count", what: `this week's ring counts ${schedule.completedCount} days trained; ${daysTrained} had a session` });
  const vol = week.reduce((n, s) => n + tonnage(s), 0);
  const mins = Math.round(week.reduce((n, s) => n + s.durationSeconds, 0) / 60);
  if (!near(totals.totalVolumeKg, vol, tolFor(week)) || totals.totalMinutes !== mins) {
    out.push({ code: "home/week-totals", what: `this week reads ${fmt(totals.totalVolumeKg)} kg in ${totals.totalMinutes} min; logged ${fmt(vol)} kg in ${mins} min` });
  }
  if (active && schedule.plannedCount > 0 && schedule.completedCount > schedule.plannedCount) {
    const twice = [...new Set(week.map(s => s.date))].filter(d => week.filter(s => s.date === d).length > 1);
    out.push({ code: "home/ring-over", what: `this week's ring reads ${schedule.completedCount}/${schedule.plannedCount}${twice.length ? ` (two sessions on ${twice.join(", ")} count twice; a day counts once in the plan)` : ""}` });
  }
  // Home's week and the Progress page's "This Week" are one week, when both
  // are on the same day (Progress reads the calendar day, Home the day the
  // Workout tab is on: they differ before 3am).
  if (snap.today === snap.calendarToday) {
    const { buckets } = progressBars(snap, { kind: "all" }, "thisWeek", "volume");
    const progress = buckets.reduce((n, b) => n + b.total, 0);
    if (!near(progress, totals.totalVolumeKg, tolFor(week))) {
      out.push({ code: "home/week-vs-progress", what: `Home's week says ${fmt(totals.totalVolumeKg)} kg, Progress's This Week ${fmt(progress)} kg` });
    }
  }
  // Recent Activity: the last seven days' sessions, newest first (home.tsx
  // recentWorkouts, by completedAt).
  const cutoff = snap.now.getTime() - 7 * DAY_MS;
  const shown = snap.history.filter(w => new Date(w.completedAt).getTime() >= cutoff);
  const should = l.sessions.filter(s => s.finishedAt >= cutoff && s.finishedAt <= snap.now.getTime());
  const lost = should.filter(s => !shown.some(w => w.id === s.id));
  if (lost.length > 0) {
    out.push({ code: "home/recent", what: `Recent Activity leaves out ${lost.map(s => `${s.workoutName} finished ${new Date(s.finishedAt).toString().slice(0, 21)} (saved as ${snap.history.find(w => w.id === s.id)?.completedAt})`).join("; ")}` });
  }
  return out;
}

// ─── The Journal's calendar ──────────────────────────────────────────────────

/** A week's days that pass `test`, in runs: "column+length", Monday 0. */
function runsWhere(days: (CalendarDay | null)[], test: (day: CalendarDay) => boolean): string[] {
  const out: string[] = [];
  let from = -1;
  for (let col = 0; col <= days.length; col++) {
    const day = col < days.length ? days[col] : null;
    const hit = !!day && test(day);
    if (hit && from < 0) from = col;
    if (!hit && from >= 0) {
      out.push(`${from}+${col - from}`);
      from = -1;
    }
  }
  return out;
}

/** The Journal's month calendar, this month and the one before (the two Home's
 *  calendar opens it on), drawn from the history's dates as a trainer's view of
 *  a client draws it. A day reads trained exactly when a session was logged on
 *  it, each week's green bands are its runs of such days and its dashed bands
 *  its runs of missed days, and the line under the month counts the month's
 *  sessions. */
export function checkJournalCalendar(l: Lifter, snap: Snapshot): Problem[] {
  const out: Problem[] = [];
  const active = snap.programs.find(p => p.status === "active") ?? null;
  const dates = new Set(snap.history.map(w => w.date));
  const logged = new Set(l.sessions.map(s => s.date));
  const plan = pastPlanFrom(snap.programs, snap.history);
  // A shelved run's last session: the app keeps no record of the day it was
  // shelved, so the run covers no day after it (null: nothing logged in it,
  // so no run was kept).
  const lastIn = (r: ProgramRun): string | null => l.sessions
    .filter(s => s.programId === r.programId && s.date >= r.startYMD && s.date <= (r.endYMD ?? s.date))
    .reduce<string | null>((m, s) => (m === null || s.date > m ? s.date : m), null);
  const [y, m] = snap.calendarToday.split("-").map(Number);
  const months: [number, number][] = [[y, m - 1], m === 1 ? [y - 1, 11] : [y, m - 2]];
  for (const [year, month] of months) {
    const label = `${MONTHS[month]} ${year}`;
    const weeks = calendarWeeks(year, month, snap.calendarToday, dates, active, plan);
    for (const week of weeks) {
      const from = week.days.find(d => d !== null)?.date;
      const green = week.runs.filter(r => r.kind === "trained").map(r => `${r.start}+${r.length}`).join(" ");
      const did = runsWhere(week.days, d => logged.has(d.date)).join(" ");
      if (green !== did) {
        out.push({ code: "journal-calendar/bands", what: `${label}, the week of ${from}: green bands at ${green || "none"}; days logged at ${did || "none"}` });
      }
      const dashed = week.runs.filter(r => r.kind === "missed").map(r => `${r.start}+${r.length}`).join(" ");
      const missed = runsWhere(week.days, d => d.state === "missed").join(" ");
      if (dashed !== missed) {
        out.push({ code: "journal-calendar/dashed", what: `${label}, the week of ${from}: dashed bands at ${dashed || "none"}; missed days at ${missed || "none"}` });
      }
      for (const day of week.days) {
        if (!day) continue;
        const reads = day.state === "workout" || day.state === "todayWorkout";
        const was = logged.has(day.date);
        if (reads !== was) {
          out.push({ code: "journal-calendar/day", what: `${day.date} reads ${day.state}; ${was ? "a session was logged on it" : "nothing was logged on it"}` });
        }
        // A day gone by with nothing logged reads as the program going on it
        // planned it then, ended since or not (user request, 2026-11-06: a
        // finished program's skipped last workout reads missed). Not past a
        // shelved run's last session, which ends what the app keeps of it.
        if (was || day.date >= snap.calendarToday) continue;
        const then = l.plans.get(day.date);
        const run = then && l.runs.find(r => r.programId === then.programId && r.startYMD <= day.date && (!r.endYMD || day.date <= r.endYMD));
        if (!then || !run) continue;
        if (run.endYMD && !run.finished) {
          const last = lastIn(run);
          if (!last || day.date > last) continue;
        }
        const want = then.planned ? "missed" : "rest";
        if (day.state !== want) {
          out.push({ code: "journal-calendar/past-plan", what: `${day.date} reads ${day.state}; ${programName(snap, then.programId)} had ${then.planned ? "a workout" : "nothing"} planned that day${run.endYMD ? `, its run since ended (${run.finished ? "finished" : "shelved"})` : ""}` });
        }
      }
    }
    const workouts = monthWorkouts(year, month, snap.history);
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
    const sessions = l.sessions.filter(s => s.date.startsWith(prefix)).length;
    if (workouts !== sessions) {
      out.push({ code: "journal-calendar/workouts", what: `${label} says ${workouts} workouts; ${sessions} were logged` });
    }
  }
  return out;
}

// ─── The Journal's Your Training card ────────────────────────────────────────

/** The Monday of a day's week, worked out apart from the app's weekStartFor:
 *  on the UTC calendar, which no daylight-saving change moves. */
function mondayOf(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const at = Date.UTC(y, m - 1, d);
  const back = (new Date(at).getUTCDay() + 6) % 7;
  return new Date(at - back * 86400000).toISOString().slice(0, 10);
}

/** The same day three calendar months before, held to the month's end. */
function threeMonthsBefore(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const back = new Date(Date.UTC(y, m - 4, 1));
  const lastDay = new Date(Date.UTC(back.getUTCFullYear(), back.getUTCMonth() + 1, 0)).getUTCDate();
  return `${back.toISOString().slice(0, 8)}${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/** The Journal's Your Training card, drawn from the history as the user's own
 *  Journal and a trainer's view of a client's both draw it. Its workouts, first
 *  day, time, programs finished and every week's bar come out of what was
 *  logged; its PRs are the trophies and medals the sessions wear (the app's
 *  own marks, which save/ holds to the ledger); and then and now's two sets
 *  were really done, the "now" one later, in the last six weeks, and better. */
export function checkTrainingCard(l: Lifter, snap: Snapshot): Problem[] {
  const out: Problem[] = [];
  const card = trainingTotals({ history: snap.history, programs: snap.programs, today: snap.today });
  const sessions = l.sessions;

  if (card.workouts !== sessions.length) {
    out.push({ code: "training-card/workouts", what: `says ${card.workouts} workouts; ${sessions.length} were logged` });
  }
  const first = sessions.reduce<string | null>((m, s) => (m === null || s.date < m ? s.date : m), null);
  if (card.firstDate !== first) {
    out.push({ code: "training-card/since", what: `says since ${card.firstDate}; the first was logged on ${first}` });
  }
  const secs = sessions.reduce((n, s) => n + s.durationSeconds, 0);
  if (card.seconds !== secs) {
    out.push({ code: "training-card/time", what: `says ${card.seconds}s trained; ${secs}s were logged` });
  }
  const finished = l.runs.filter(r => r.finished === true).length;
  if (card.programsFinished !== finished) {
    out.push({ code: "training-card/programs", what: `says ${card.programsFinished} programs finished; ${finished} runs were` });
  }

  const thisWeek = mondayOf(snap.today);
  const lastWeek = card.weeks[card.weeks.length - 1]?.start;
  if (lastWeek !== thisWeek) {
    out.push({ code: "training-card/this-week", what: `the bars end on the week of ${lastWeek}; today (${snap.today}) is in the week of ${thisWeek}` });
  }
  const firstWeek = first ? mondayOf(first) : null;
  for (const w of card.weeks) {
    const want = firstWeek === null || w.start < firstWeek ? null : sessions.filter(s => mondayOf(s.date) === w.start).length;
    if (w.workouts !== want) {
      out.push({ code: "training-card/week", what: `the week of ${w.start} reads ${w.workouts ?? "nothing"}; ${want === null ? "it's before the first workout" : `${want} were logged`}` });
    }
  }

  const marks = snap.history.reduce((n, w) =>
    n + prSetsOfWorkout(w, snap.history).flat().filter(Boolean).length
      + repPrSetsOfWorkout(w, snap.history).flat().filter(Boolean).length, 0);
  if (card.prs !== marks) {
    out.push({ code: "training-card/prs", what: `says ${card.prs} PRs; the sessions wear ${marks} trophies and medals` });
  }

  const m = card.memory;
  if (m) {
    const then = sessions.find(s => s.id === m.workoutId);
    const id = exerciseIdentity({ name: m.exerciseName });
    const did = (s: LedgerSession, set: TopSet) => s.exercises.some(e =>
      e.kind === "weighted" && exerciseIdentity({ name: e.name }) === id
      && workingDone(s, e).some(x => x.kg !== null && x.reps !== null && Math.abs(x.kg - set.kg) < 0.01 && x.reps === set.reps));
    if (!then) {
      out.push({ code: "training-card/then", what: `then and now opens ${m.workoutId}, which was never logged` });
    } else {
      if (m.first ? then.date !== first : then.date > threeMonthsBefore(snap.today)) {
        out.push({ code: "training-card/then", what: `then and now is ${then.date}${m.first ? ", called the first workout; the first was " + first : `, under three months before ${snap.today}`}` });
      }
      if (!did(then, m.then)) {
        out.push({ code: "training-card/then", what: `then and now says ${m.exerciseName} ${m.then.kg} kg × ${m.then.reps} on ${then.date}; no such set was done` });
      }
      const recentFrom = addDaysYMD(snap.today, -42);
      const later = sessions.filter(s => s.date >= recentFrom && s.finishedAt > then.finishedAt && did(s, m.now));
      if (later.length === 0) {
        out.push({ code: "training-card/now", what: `then and now says ${m.exerciseName} ${m.now.kg} kg × ${m.now.reps} now; no such set was done since ${then.date} in the last six weeks` });
      }
      const up = m.now.kg > m.then.kg + 0.025 || (Math.abs(m.now.kg - m.then.kg) < 0.025 && m.now.reps > m.then.reps);
      if (!up) {
        out.push({ code: "training-card/now", what: `then and now goes from ${m.then.kg} × ${m.then.reps} to ${m.now.kg} × ${m.now.reps}: not a step up` });
      }
    }
  }
  return out;
}

// ─── The Workout tab's "Previous" ────────────────────────────────────────────

/** A ledger set as the "Previous" hint should read it, in the unit on screen. */
function hintToken(x: { weight: string; reps: string }, unitThen: "kg" | "lb", isKgNow: boolean): string {
  const kg = kgOf(x.weight, unitThen);
  const weight = kg === null ? x.weight : trimNumber(isKgNow ? kg : kg * LB_PER_KG, isKgNow ? 2 : 1);
  // Both sides, either left blank, so a tick knows which box a figure goes in.
  return weight || x.reps ? `${weight}×${x.reps}` : "—";
}

/** Last time's sets as a card's rows should read them: each row its own kind,
 *  by number. Where a kind has fewer rows than last time had sets of it, the
 *  strongest stay (the heaviest, then the most reps, the earlier of two
 *  equal), in the order lifted; a row past them reads "—". */
function hintRows(sets: readonly LedgerSet[], unitThen: "kg" | "lb", isKgNow: boolean, rows: readonly ("warmup" | "working")[]): string[] {
  const kept = (kind: "warmup" | "working") => sets
    .map((x, i) => ({ x, i, kg: kgOf(x.weight, unitThen) ?? 0, reps: Number(x.reps) || 0 }))
    .filter(({ x }) => x.type === kind)
    .sort((a, b) => b.kg - a.kg || b.reps - a.reps || a.i - b.i)
    .slice(0, rows.filter(r => r === kind).length)
    .sort((a, b) => a.i - b.i)
    .map(({ x }) => hintToken(x, unitThen, isKgNow));
  const byKind = { warmup: kept("warmup"), working: kept("working") };
  const next = { warmup: 0, working: 0 };
  return rows.map(kind => byKind[kind][next[kind]++] ?? "—");
}

/** Two hint tokens read the same: weights within a rounding step. (A weight
 *  typed in lbs is stored to three decimals of a kilo, then shown to two, so
 *  the last digit can land either way: 83.91 or 83.92 for 185 lbs.) */
function sameToken(a: string, b: string, isKg: boolean): boolean {
  if (a === b) return true;
  const [aw, ar] = a.split("×");
  const [bw, br] = b.split("×");
  if ((ar ?? null) !== (br ?? null)) return false;
  const an = parseFloat(aw);
  const bn = parseFloat(bw);
  return Number.isFinite(an) && Number.isFinite(bn) && near(an, bn, isKg ? 0.011 : 0.051);
}

/** Whether the lifter did it: something ticked or typed. A card nobody got to
 *  is saved as it stood ("Finish Anyway"), and is no last time. */
const ledgerDone = (e: LedgerExercise) => e.sets.some(x => x.done || x.weight !== "" || x.reps !== "");
/** Whether it has the last word on its note: done, or left with a note. */
const ledgerNoted = (e: LedgerExercise) => ledgerDone(e) || e.note.trim() !== "";

/** Where ledger session `s` did the lift `name` of the card in `place`, as
 *  itself: in that place, or anywhere but another place of the day's `plan`
 *  holding the same lift (a heavy and a back-off bench keep their own). A lift
 *  removed and added back, done at the end without its place, counts: it was
 *  done (user report, 2026-11-12). `counts`: ledgerDone for its numbers,
 *  ledgerNoted for its note. */
function ledgerDid(s: LedgerSession, name: string, place: string, plan: readonly PlannedExercise[] | undefined, counts: (e: LedgerExercise) => boolean): LedgerExercise | undefined {
  const lift = liftKey(name);
  const siblings = new Set((plan ?? []).filter(p => p.id !== place && liftKey(p.name) === lift).map(p => p.id));
  const done = s.exercises.filter(x => liftKey(x.name) === lift && counts(x));
  return done.find(x => x.place === place) ?? done.find(x => !x.place || !siblings.has(x.place));
}

/** The sets a card's "Previous" is read from, per the ledger: the last
 *  session of the day (`day`, newest first) that did the card's lift as
 *  itself (ledgerDid); else the exercise by name on this day, the first time
 *  it appears (a swap-in, one added, or a place new to the day). */
function ledgerLast(
  day: readonly LedgerSession[],
  card: { name: string; programExerciseId?: string; swappedFrom?: string },
  plan: readonly PlannedExercise[] | undefined,
): { sets: LedgerSet[]; unit: "kg" | "lb" } | undefined {
  if (card.programExerciseId && !card.swappedFrom) {
    for (const s of day) {
      const e = ledgerDid(s, card.name, card.programExerciseId, plan, ledgerDone);
      if (e) return { sets: e.sets, unit: s.unit };
    }
  }
  for (const s of day) {
    const e = s.exercises.find(x => liftKey(x.name) === liftKey(card.name) && ledgerDone(x));
    if (e) return { sets: e.sets, unit: s.unit };
  }
  return undefined;
}

/** Last time's note for a card, per the ledger: the one written on that lift
 *  the last time it was done (or left, and noted), on this day first and then
 *  anywhere else (`others`), "" when it was done with none. Never one written
 *  on another exercise, whatever was swapped in where (user request,
 *  2026-12-21: it used to follow the place). A program exercise never reads the
 *  day's other place for the same lift; a swap-in or an added one goes by name. */
function ledgerNote(
  day: readonly LedgerSession[],
  others: readonly LedgerSession[],
  card: { name: string; programExerciseId?: string; swappedFrom?: string },
  plan: readonly PlannedExercise[] | undefined,
): string {
  for (const s of day) {
    const e = card.programExerciseId && !card.swappedFrom
      ? ledgerDid(s, card.name, card.programExerciseId, plan, ledgerNoted)
      : s.exercises.find(x => liftKey(x.name) === liftKey(card.name) && ledgerNoted(x));
    if (e) return e.note.trim();
  }
  return ledgerElsewhere(others, card.name, ledgerNoted)?.exercise.note.trim() ?? "";
}

/**
 * The ledger's sessions on a program day, as last time's numbers count them
 * (utils/workout.ts sessionIsOnDay; the Progress page's is ledgerOnDay, which
 * counts a free workout on no program's day): its program's on that slot, and a free
 * workout of the day's name (a custom workout, or one imported from another
 * app that came in as one), since "what did I lift last time" isn't a
 * question of which program owned it; a name the cycle has twice, on its
 * first day only. Free ones of the day's name came in with Hevy imports into
 * a program that had ended by then.
 */
function ledgerPrevOnDay(program: SavedProgram | null, day: { programId?: string; dayId?: string; name: string }): (s: LedgerSession) => boolean {
  const first = program ? programDays(program).find(d => normalizeDayName(d.label) === normalizeDayName(day.name))?.dayId : day.dayId;
  return s => (s.programId === day.programId && s.dayId === day.dayId)
    || (s.programId === "" && !s.dayId && normalizeDayName(s.workoutName) === normalizeDayName(day.name) && first === day.dayId);
}

/** For a card its day has none of, the lift's last time anywhere else, per
 *  the ledger (user request, 2026-11-25): the newest of `others` (every other
 *  day's sessions, newest first) that did it, the first time it comes in it. */
function ledgerElsewhere(others: readonly LedgerSession[], name: string, counts: (e: LedgerExercise) => boolean): { session: LedgerSession; exercise: LedgerExercise } | undefined {
  for (const s of others) {
    const exercise = s.exercises.find(x => liftKey(x.name) === liftKey(name) && counts(x));
    if (exercise) return { session: s, exercise };
  }
  return undefined;
}

export function checkHints(b: BeforeLog): Problem[] {
  const out: Problem[] = [];
  const { lifter: l, workout, cards, isKg } = b;
  if (!workout.dayId) return out;
  const program = b.programs.find(p => p.id === workout.programId) ?? null;
  const scope = prevDayScopeFor(workout, program);
  const setsOf = buildPrevSetsLookup(b.history, undefined, scope);
  const noteOf = buildPrevNoteLookup(b.history, undefined, scope);
  // The ledger's sessions of this day, newest first, and every other day's,
  // which a lift the day has never had reads.
  const onDay = ledgerPrevOnDay(program, workout);
  const day = l.sessions.filter(onDay).sort((x, y) => y.finishedAt - x.finishedAt);
  const others = l.sessions.filter(s => !onDay(s)).sort((x, y) => y.finishedAt - x.finishedAt);
  for (const card of cards) {
    const where = `${workout.name} (${workout.dayId}) › ${card.name}${card.swappedFrom ? ` (in for ${card.swappedFrom})` : ""}`;
    // Sets: lined up with the card's rows as it's finished with, each row its
    // own kind. The day's own, else the lift's last time anywhere else.
    const own = ledgerLast(day, card, b.plan);
    const other = own ? undefined : ledgerElsewhere(others, card.name, ledgerDone);
    const last = own ?? (other ? { sets: other.exercise.sets, unit: other.session.unit } : undefined);
    const want = hintRows(last?.sets ?? [], last?.unit ?? "kg", isKg, card.rows);
    const prev = setsOf({ name: card.name, programExerciseId: card.programExerciseId, swappedFrom: card.swappedFrom });
    const shown = prevHintsForRows(prev, card.rows).map(t => formatPrevHint(t, isKg));
    const same = want.length === shown.length && want.every((t, i) => sameToken(t, shown[i], isKg));
    if (!same) {
      const weightOnly = want.some((t, i) => t.endsWith("×") && shown[i] !== t);
      const lifted = last ? last.sets.map(x => `${x.type === "warmup" ? "W " : ""}${hintToken(x, last!.unit, isKg)}`).join("  ") : "nothing";
      out.push({
        code: weightOnly ? "hints/prev-weight-only" : "hints/prev-sets",
        what: `${where}: Previous reads ${shown.join("  ")}; should read ${want.join("  ")} on rows ${card.rows.map(r => (r === "warmup" ? "W" : "#")).join("")}, last time was ${lifted} (${isKg ? "kg" : "lbs"} on screen)`,
      });
    }
    // Borrowed, it names the session it came from; the day's own names none.
    if ((prev?.from?.id ?? null) !== (other?.session.id ?? null)) {
      out.push({
        code: "hints/prev-from",
        what: `${where}: Previous says it's from ${prev?.from ? `${prev.from.workoutName} ${prev.from.date}` : "this day"}; it's ${other ? `${other.session.workoutName} ${other.session.date}'s` : "this day's own"}`,
      });
    }
    // Its note: this exercise's own, whatever card it is, a swap-in's and an
    // added one's too.
    const note = ledgerNote(day, others, card, b.plan);
    const shownNote = noteOf({ name: card.name, programExerciseId: card.programExerciseId, swappedFrom: card.swappedFrom })?.text ?? "";
    if (shownNote !== note) out.push({ code: "hints/prev-note", what: `${where}: the note hint reads "${shownNote}"; last time's note was "${note}"` });
    // Each names the exercise it was written on (the lifter's exerciseNote).
    if (shownNote && !shownNote.startsWith(`${card.name}: `)) out.push({ code: "hints/note-of-another", what: `${where}: wears a note written on another exercise, "${shownNote}"` });
  }

  // "Last session:" lines: what the last session of this day did, against
  // today's plan; nothing when the day has changed since that session's plan.
  if (b.plan) {
    const shown = lastTimeCues(lastSessionOfDay(b.history, undefined, scope), b.plan);
    const prev = day[0];
    const same = !!prev?.plan && prev.plan.length === b.plan.length
      && prev.plan.every((p, i) => p.id === b.plan![i].id && p.name === b.plan![i].name);
    const where = `${workout.name} (${workout.dayId}), the last-session lines`;
    if (!same) {
      if (Object.keys(shown).length) out.push({ code: "hints/changes-after-edit", what: `${where}: ${Object.keys(shown).length} shown, but the day isn't planned as it was last time` });
    } else {
      const want = ledgerChanges(prev.plan!, prev.exercises);
      const swaps = want.swapped.map(i => `${prev.exercises[i].place}:${prev.exercises[i].name}`).sort();
      const shownSwaps = Object.entries(shown).flatMap(([id, c]) => (c.kind === "swapped" ? [`${id}:${c.to}`] : [])).sort();
      if (swaps.join(",") !== shownSwaps.join(",")) out.push({ code: "hints/changes-swap", what: `${where}: swaps shown ${shownSwaps.join(", ") || "none"}; done ${swaps.join(", ") || "none"}` });
      const shownSkips = Object.entries(shown).flatMap(([id, c]) => (c.kind === "skipped" ? [id] : [])).sort();
      if (want.skipped.slice().sort().join(",") !== shownSkips.join(",")) out.push({ code: "hints/changes-skip", what: `${where}: skips shown ${shownSkips.join(", ") || "none"}; left out ${want.skipped.join(", ") || "none"}` });
      const moved = Object.entries(shown).flatMap(([id, c]) => (c.kind === "moved" ? [{ id, at: c.donePosition }] : []));
      for (const m of moved) {
        if (prev.exercises[m.at - 1]?.place !== m.id) out.push({ code: "hints/changes-move", what: `${where}: "done ${m.at}" on ${m.id}, which was done ${prev.exercises.findIndex(e => e.place === m.id) + 1}` });
      }
      const shownMoved = moved.map(m => m.id).sort();
      const outOfPlace = movedPlaces(want, prev.exercises);
      if (shownMoved.join(",") !== outOfPlace.join(",")) {
        out.push({ code: "hints/changes-move", what: `${where}: "done Nth" on ${shownMoved.join(", ") || "none"}; out of place ${outOfPlace.join(", ") || "none"} (${prev.exercises.map(e => e.place ?? "+").join(" ")})` });
      }
    }
  }
  return out;
}

// ─── What a session changed about its plan ───────────────────────────────────

/** Worked out from what the lifter did: the exercises swapped in, added, left
 *  out, and how many had to move to get the order done (all but the longest
 *  run kept in plan order). A planned card kept and never done (no set ticked
 *  or typed in, no note: Finish Anyway) was left out too (user request,
 *  2026-12-23). */
function ledgerChanges(plan: PlannedExercise[], exercises: LedgerExercise[]) {
  const at = new Map(plan.map((p, i) => [p.id, i]));
  const neverDone = (e: LedgerExercise) => !e.note.trim() && !e.sets.some(x => x.done || !!x.weight || !!x.reps);
  const planned = (e: LedgerExercise) => !!e.place && at.has(e.place);
  const placed = exercises.flatMap((e, i) => (planned(e) && !neverDone(e) ? [{ i, at: at.get(e.place!)! }] : []));
  const run = placed.map(() => 1);
  for (let x = 0; x < placed.length; x++) {
    for (let y = 0; y < x; y++) if (placed[y].at < placed[x].at) run[x] = Math.max(run[x], run[y] + 1);
  }
  return {
    placed,
    moves: placed.length - (placed.length ? Math.max(...run) : 0),
    swapped: exercises.flatMap((e, i) => (planned(e) && !neverDone(e) && e.swappedFrom ? [i] : [])),
    added: exercises.flatMap((e, i) => (!planned(e) ? [i] : [])),
    skipped: plan.filter(p => !exercises.some(e => e.place === p.id && !neverDone(e))).map(p => p.id),
  };
}

/** The places that should say they moved, sorted: every exercise done out of
 *  its planned place, counted among the plan's exercises that were done (one
 *  added or skipped shifts nothing), but a swap-in, which says it was a swap
 *  (user report, 2026-10-30: all a move shifted along, not only the one moved
 *  and the one whose place it took). */
function movedPlaces(want: ReturnType<typeof ledgerChanges>, exercises: LedgerExercise[]): string[] {
  const byPlan = [...want.placed].sort((a, b) => a.at - b.at);
  return want.placed
    .filter((p, k) => byPlan[k] !== p && !exercises[p.i].swappedFrom)
    .map(p => exercises[p.i].place!)
    .sort();
}

// ─── A save ──────────────────────────────────────────────────────────────────

// ─── Comparing two programs ──────────────────────────────────────────────────

/** A ledger session's heaviest working set of a lift with reps in it, in kg
 *  (0 at bodyweight), and whether it did the lift at all (a working set ticked
 *  with its reps in: what puts a session on the exercise's chart). */
function ledgerLift(s: LedgerSession, key: string): { did: boolean; topKg: number } {
  let did = false;
  let topKg = 0;
  for (const e of s.exercises) {
    if (liftKey(e.name) !== key) continue;
    for (const x of workingDone(s, e)) {
      if (!x.reps || x.reps <= 0) continue;
      did = true;
      if (x.kg && x.kg > topKg) topKg = x.kg;
    }
  }
  return { did, topKg };
}

/** The lifts a run's ledger sessions did, each with those sessions, in order. */
function ledgerLifts(sessions: LedgerSession[]): Map<string, LedgerSession[]> {
  const out = new Map<string, LedgerSession[]>();
  const ordered = [...sessions].sort((a, b) => a.finishedAt - b.finishedAt);
  for (const s of ordered) {
    for (const key of new Set(s.exercises.map(e => liftKey(e.name)))) {
      if (!ledgerLift(s, key).did) continue;
      (out.get(key) ?? out.set(key, []).get(key)!).push(s);
    }
  }
  return out;
}

/** Personal records a run's stored sessions set, by the PR card's rule worked
 *  out here (a strictly heavier top set on a lift logged with weight before),
 *  each against every session finished before it. */
function prsSet(run: CompletedWorkout[], history: CompletedWorkout[]): number {
  const top = (w: CompletedWorkout, key: string) => {
    let t = 0;
    for (const e of w.exercises) {
      if (liftKey(e.name) !== key) continue;
      for (const x of e.sets) {
        const kg = num(x.weight);
        const reps = num(x.reps);
        if (x.type === "working" && x.done && kg && kg > 0 && reps && reps > 0 && kg > t) t = kg;
      }
    }
    return t;
  };
  let n = 0;
  for (const w of run) {
    const before = history.filter(h => h.completedAt < w.completedAt);
    for (const key of new Set(w.exercises.map(e => liftKey(e.name)))) {
      const best = before.reduce((m, h) => Math.max(m, top(h, key)), 0);
      if (best > 0 && top(w, key) - best >= SAME_KG) n += 1;
    }
  }
  return n;
}

export function checkCompare(l: Lifter, snap: Snapshot): Problem[] {
  const out: Problem[] = [];
  const green = greenRunFor({ kind: "current" }, snap.programs, snap.history);
  if (!green) return out;
  const candidates = compareCandidates(snap.programs, snap.history, green.ref);

  // What can be compared: every run the lifter FINISHED with a session in it,
  // never green's own: the one going now, or, with nothing on the go (a
  // program ends by itself once its last session is done, and the lifter
  // starts the next one the morning after), the one that finished last
  // (shelved runs aren't offered).
  const inRun = (r: ProgramRun, end: string) => (s: LedgerSession) => s.programId === r.programId && s.date >= r.startYMD && s.date <= end;
  const finished = l.runs.filter(r => r.endYMD && r.finished && l.sessions.some(inRun(r, r.endYMD)));
  const want = finished
    .filter(r => !(r.programId === green.ref.programId && r.startYMD === green.startYMD))
    .map(r => `${programName(snap, r.programId)} from ${r.startYMD}`).sort();
  const got = candidates.map(c => `${programName(snap, c.ref.programId)} from ${c.startYMD}`).sort();
  if (want.join(", ") !== got.join(", ")) {
    out.push({ code: "compare/candidates", what: `offered ${got.join(", ") || "nothing"} to compare with; finished were ${want.join(", ") || "none"}` });
  }

  // With nothing on the go, green is the run that finished last, so two
  // finished programs can be compared (user request, 2026-10-14). The lifter
  // starts the next program the morning after one ends, so it's played here
  // by shelving the one going now (and as it is between the two).
  {
    const idle = snap.programs.map(p => (p.status === "active" ? { ...p, status: "paused" as const } : p));
    const g = greenRunFor({ kind: "current" }, idle, snap.history);
    const last = [...finished].sort((a, b) => (b.endYMD ?? "").localeCompare(a.endYMD ?? ""))[0];
    const gotKey = g ? `${programName(snap, g.ref.programId)} from ${g.startYMD}` : "nothing";
    const wantKey = last ? `${programName(snap, last.programId)} from ${last.startYMD}` : "nothing";
    if (gotKey !== wantKey) {
      out.push({ code: "compare/green", what: `with nothing on the go, green was ${gotKey}; the run that finished last was ${wantKey}` });
    }
  }

  // The latest finished run, and the program's own last finished run when
  // it's been run before: two pairs at most, which covers both kinds.
  const pairs = candidates.slice(0, 1);
  const own = candidates.find(c => c.ref.programId === green.ref.programId);
  if (own && !pairs.includes(own)) pairs.push(own);

  const ledgerOf = (view: ProgramRunView): LedgerSession[] => {
    const run = view.ref.run === "latest" && !view.finished
      ? currentRun(l.runs, view.ref.programId)
      : l.runs.find(r => r.programId === view.ref.programId && r.startYMD === view.startYMD) ?? null;
    if (!run) return [];
    return l.sessions.filter(inRun(run, run.endYMD ?? snap.today));
  };

  for (const blue of pairs) {
    const pair = `${programName(snap, green.ref.programId)} vs ${programName(snap, blue.ref.programId)} from ${blue.startYMD}`;
    for (const view of [green, blue]) {
      const side = view === green ? "green" : "blue";
      const where = `${pair}, ${side}`;
      const mine = ledgerOf(view);
      // Its sessions are the run's, by the ledger.
      if (ids(view.sessions) !== ids(mine)) {
        out.push({ code: "compare/sessions", what: `${where}: ${view.sessions.length} sessions read as the run's; the run logged ${mine.length}` });
        continue;
      }
      const days = runDays(view, snap.today);
      const tons = mine.reduce((n, s) => n + tonnage(s), 0);
      const weeks = weeklyTotals(view, days, "volume");
      const total = weeks.reduce((n, v) => n + v, 0);
      if (!near(total, tons, tolFor(mine))) {
        out.push({ code: "compare/weekly", what: `${where}: the weeks add to ${fmt(total)} kg; the run moved ${fmt(tons)} kg` });
      }
      if (mine.length && weeks.length < Math.ceil(days / 7)) {
        out.push({ code: "compare/weekly", what: `${where}: ${weeks.length} weeks drawn for a run ${days} days long` });
      }
      // At a glance, over the whole run.
      const g = glanceStats(view, days, snap.history, snap.today);
      const trained = new Set(mine.map(s => s.date)).size;
      if (g.workoutsDone !== trained) out.push({ code: "compare/glance", what: `${where}: ${g.workoutsDone} workouts done; trained on ${trained} days` });
      if (g.workoutsPlanned < g.workoutsDone) out.push({ code: "compare/glance", what: `${where}: ${g.workoutsDone} done of only ${g.workoutsPlanned} planned` });
      const perWeek = Math.max(1, days / 7);
      if (!near(g.volumePerWeekKg * perWeek, tons, tolFor(mine))) {
        out.push({ code: "compare/glance", what: `${where}: ${fmt(g.volumePerWeekKg)} kg a week over ${days} days; the run moved ${fmt(tons)} kg` });
      }
      const sets = mine.reduce((n, s) => n + s.exercises.reduce((k, e) => k + e.sets.filter(x => x.type === "working" && x.done).length, 0), 0);
      if (!near(g.setsPerWeek * perWeek, sets, 1e-6)) out.push({ code: "compare/glance", what: `${where}: ${fmt(g.setsPerWeek)} sets a week; the run did ${sets} working sets in ${days} days` });
      const prs = prsSet(view.sessions, snap.history);
      if (g.prs !== prs) out.push({ code: "compare/glance", what: `${where}: ${g.prs} PRs; its sessions set ${prs}` });
    }

    // The exercises both did, and each one's sessions in order.
    const lifts = compareLifts(green, blue);
    const lg = ledgerLifts(ledgerOf(green));
    const lb = ledgerLifts(ledgerOf(blue));
    const keys = (xs: { name: string }[]) => xs.map(x => liftKey(x.name)).sort().join(", ");
    const wantBoth = [...lg.keys()].filter(k => lb.has(k)).sort().join(", ");
    if (keys(lifts.both) !== wantBoth) out.push({ code: "compare/lifts", what: `${pair}: in both ${keys(lifts.both) || "none"}; both did ${wantBoth || "none"}` });
    const wantOnlyG = [...lg.keys()].filter(k => !lb.has(k)).sort().join(", ");
    const wantOnlyB = [...lb.keys()].filter(k => !lg.has(k)).sort().join(", ");
    if (keys(lifts.onlyGreen) !== wantOnlyG) out.push({ code: "compare/lifts", what: `${pair}: only in green ${keys(lifts.onlyGreen) || "none"}; ${wantOnlyG || "none"} were` });
    if (keys(lifts.onlyBlue) !== wantOnlyB) out.push({ code: "compare/lifts", what: `${pair}: only in blue ${keys(lifts.onlyBlue) || "none"}; ${wantOnlyB || "none"} were` });
    for (const lift of lifts.both) {
      const key = liftKey(lift.name);
      const gs = lg.get(key) ?? [];
      const bs = lb.get(key) ?? [];
      const where = `${pair}, ${lift.name}`;
      if (lift.green.length !== gs.length || lift.blue.length !== bs.length) {
        out.push({ code: "compare/lift-sessions", what: `${where}: ${lift.green.length} and ${lift.blue.length} sessions charted; done ${gs.length} and ${bs.length}` });
        continue;
      }
      if (kindOf(lift.name) !== "weighted") continue;
      const tops = (pts: ExerciseDataPoint[], led: LedgerSession[]) => pts.findIndex((p, i) => !near(p.topWeight, ledgerLift(led[i], key).topKg, 0.01));
      const gBad = tops(lift.green, gs);
      const bBad = tops(lift.blue, bs);
      if (gBad >= 0 || bBad >= 0) {
        out.push({ code: "compare/lift-tops", what: `${where}: session ${(gBad >= 0 ? gBad : bBad) + 1} of ${gBad >= 0 ? "green" : "blue"} charts a top set that wasn't lifted` });
        continue;
      }
      // Each one's row: its sessions and the days it missed the lift on, never
      // a day the lifter lifted it in that run.
      const gMissed = missedDates(green, lift.name, lift.green, snap.today);
      const bMissed = missedDates(blue, lift.name, lift.blue, snap.today);
      const wrong = gMissed.find(d => gs.some(s => s.date === d)) ?? bMissed.find(d => bs.some(s => s.date === d));
      if (wrong) out.push({ code: "compare/missed", what: `${where}: ${wrong} drawn as missed; the lift was lifted that day` });
      // At the same point: the latest place in both rows both did, numbered
      // as the chart numbers it, missed places counted.
      const gRow = liftSlots(lift.green, gMissed);
      const bRow = liftSlots(lift.blue, bMissed);
      const ahead = aheadAtSamePoint(gRow, bRow);
      let k = Math.min(gRow.length, bRow.length) - 1;
      while (k >= 0 && !(gRow[k].point && bRow[k].point)) k--;
      if (k >= 0) {
        const gTop = ledgerLift(gs[lift.green.indexOf(gRow[k].point!)], key).topKg;
        const bTop = ledgerLift(bs[lift.blue.indexOf(bRow[k].point!)], key).topKg;
        if (gTop > 0 && bTop > 0 && (!ahead || ahead.session !== k + 1 || !near(ahead.diff, gTop - bTop, 0.01))) {
          out.push({ code: "compare/ahead", what: `${where}: ${ahead ? `${ahead.session}th session ${fmt(ahead.diff)} kg` : "nothing"} at the same point; the ${k + 1}th places lifted ${fmt(gTop)} and ${fmt(bTop)} kg` });
        }
      }
    }
  }
  return out;
}

export function checkSave(a: AfterSave): Problem[] {
  const out: Problem[] = [];
  const { saved, ledger, prior, lifter } = a;
  const isKg = ledger.unit === "kg";
  // Its supersets (utils/supersets.ts): saved as they were done, two or more
  // side by side, and so what the Journal's workout page joins with its line
  // (supersetPlaces), the program untouched by one made in the session.
  const savedSupersets = supersetIdsOf(saved.exercises);
  const doneSupersets = ledger.exercises.map(e => e.superset);
  if (JSON.stringify(savedSupersets) !== JSON.stringify(doneSupersets)) {
    out.push({ code: "save/supersets", what: `${ledger.workoutName} ${ledger.date}: saved its supersets as ${JSON.stringify(savedSupersets)}; done as ${JSON.stringify(doneSupersets)}` });
  }
  const joined = supersetPlaces(saved.exercises).map(p => p !== null);
  if (JSON.stringify(joined) !== JSON.stringify(doneSupersets.map(Boolean))) {
    out.push({ code: "journal/supersets", what: `${ledger.workoutName} ${ledger.date}: the Journal's page joins ${JSON.stringify(joined)}; done in supersets ${JSON.stringify(doneSupersets.map(Boolean))}` });
  }
  // Saved finishing when it finished, to the minute the wheels hold: a session
  // finished after midnight and counted as the day before was saved a day
  // early, stamped at its end time on the training day.
  if (ledger.timed && Math.abs(Date.parse(saved.completedAt) - ledger.finishedAt) >= 60_000) {
    out.push({ code: "save/finish", what: `${ledger.workoutName} for ${ledger.date} finished ${new Date(ledger.finishedAt).toString().slice(0, 21)}, saved as finishing ${new Date(saved.completedAt).toString().slice(0, 21)}` });
  }
  // Every weight reads back as typed.
  ledger.exercises.forEach((e, i) => e.sets.forEach((x, j) => {
    const typed = num(x.weight);
    if (typed === null) return;
    const back = formatWeightForDisplay(saved.exercises[i].sets[j].weight, isKg);
    if (back !== trimNumber(typed, isKg ? 2 : 1)) out.push({ code: "save/stored-weight", what: `${e.name}: typed ${x.weight} ${ledger.unit}, reads back ${back}` });
  }));

  // The PR card: every lift whose top set beat its best from before, and no
  // other (strictly heavier, and only on a lift logged with weight before).
  const topOf = (sessions: { exercises: { name: string; sets: { type: string; weight: string; reps: string; done: boolean }[] }[] }[], n: string) => {
    let top = 0;
    for (const s of sessions) for (const e of s.exercises) {
      if (liftKey(e.name) !== n) continue;
      for (const x of e.sets) {
        const kg = num(x.weight);
        const reps = num(x.reps);
        if (x.type === "working" && x.done && kg && kg > 0 && reps && reps > 0 && kg > top) top = kg;
      }
    }
    return top;
  };
  const names = [...new Set(saved.exercises.map(e => liftKey(e.name)))];
  const want = names.filter(n => {
    const before = topOf(prior, n);
    // Heavier by SAME_KG or more (user decision, 2026-11-25): closer is the
    // same weight, as 220.5 lbs is 100 kg.
    return before > 0 && topOf([saved], n) - before >= SAME_KG;
  });
  // The session's cards once it's finished (the Workout tab's locked view)
  // keep the "Previous" they were done against: the day's last session before
  // this one, row by row (user report, 2026-11-06: they went blank), or for a
  // lift the day had never had, its last time anywhere else, still saying
  // where. Next time round, checkHints holds this session as the day's
  // Previous.
  if (ledger.dayId) {
    const before = lifter.sessions
      .filter(s => s.id !== ledger.id && s.finishedAt <= ledger.finishedAt)
      .sort((x, y) => y.finishedAt - x.finishedAt);
    const program = a.programs.find(p => p.id === saved.programId) ?? null;
    const onDay = ledgerPrevOnDay(program, { programId: ledger.programId, dayId: ledger.dayId, name: ledger.workoutName });
    const day = before.filter(onDay);
    const others = before.filter(s => !onDay(s));
    const shown = finishedSessionPrev(saved, [saved, ...prior], program);
    ledger.exercises.forEach((e, i) => {
      const rows = [...e.sets.filter(x => x.type === "warmup"), ...e.sets.filter(x => x.type !== "warmup")].map(x => x.type);
      const own = ledgerLast(day, { name: e.name, programExerciseId: e.place, swappedFrom: e.swappedFrom }, ledger.plan);
      const other = own ? undefined : ledgerElsewhere(others, e.name, ledgerDone);
      const last = own ?? (other ? { sets: other.exercise.sets, unit: other.session.unit } : undefined);
      const want = hintRows(last?.sets ?? [], last?.unit ?? "kg", isKg, rows);
      const got = (shown[i]?.hints ?? []).map(t => formatPrevHint(t, isKg));
      if (!(want.length === got.length && want.every((t, j) => sameToken(t, got[j], isKg)))) {
        out.push({ code: "hints/finished-prev", what: `${ledger.workoutName} ${ledger.date} › ${e.name}, finished: Previous reads ${got.join("  ") || "nothing"}; was ${want.join("  ")} while it ran` });
      }
      if ((shown[i]?.from?.id ?? null) !== (other?.session.id ?? null)) {
        out.push({ code: "hints/finished-from", what: `${ledger.workoutName} ${ledger.date} › ${e.name}, finished: Previous says it's from ${shown[i]?.from ? `${shown[i].from!.workoutName} ${shown[i].from!.date}` : "this day"}; it's ${other ? `${other.session.workoutName} ${other.session.date}'s` : "this day's own"}` });
      }
    });
  }

  const earned = detectWorkoutAchievements(saved, prior, EMPTY_ACHIEVEMENTS, new Date());
  const pr = earned.find(x => x.category === "pr");
  const got = pr && "prs" in pr ? pr.prs.map(r => liftKey(r.exerciseName)) : [];
  if (got.sort().join(", ") !== want.sort().join(", ")) {
    out.push({ code: "save/pr", what: `${ledger.workoutName} ${ledger.date}: the PR card lists ${got.join(", ") || "nothing"}; beaten were ${want.join(", ") || "none"}` });
  }

  // Its Achievements card's rep PR rows (the Workout tab's once it's
  // finished, its Journal page's; user request, 2026-12-23): one for each
  // exercise whose set wears a medal, each saying when the best it beat was
  // last done, a session before it with a set of those reps at that weight.
  const withSaved = [saved, ...prior];
  const medals = repPrSetsOfWorkout(saved, withSaved);
  const wearing = [...new Set(saved.exercises.flatMap((e, i) => (medals[i]?.some(Boolean) ? [liftKey(e.name)] : [])))];
  const rows = repPrRowsOfWorkout(saved, withSaved);
  if (rows.map(r => liftKey(r.exerciseName)).sort().join(", ") !== wearing.sort().join(", ")) {
    out.push({ code: "save/medal-rows", what: `${ledger.workoutName} ${ledger.date}: the Achievements card has rep PR rows for ${rows.map(r => r.exerciseName).join(", ") || "nothing"}; medals are on ${wearing.join(", ") || "none"}` });
  }
  const savedAt = Date.parse(saved.completedAt);
  for (const r of rows) {
    const kg = r.before?.weightKg ?? r.weightKg;
    const did = r.before && prior.some(w => w.date === r.before!.date && Date.parse(w.completedAt) < savedAt
      && w.exercises.some(e => liftKey(e.name) === liftKey(r.exerciseName) && (e.isIsometric === true) === (r.hold === true)
        && e.sets.some(x => x.type === "working" && x.done && !x.drop && parseFloat(x.reps) >= r.prevReps
          && Math.abs((parseFloat(x.weight) || 0) - kg) < 0.05)));
    if (!did) {
      out.push({ code: "save/medal-when", what: `${ledger.workoutName} ${ledger.date} › ${r.exerciseName}: "Up from ${r.prevReps}" says it was done ${r.before ? `on ${r.before.date}` : "never"}; no session before it did ${r.prevReps} at ${kg} kg` });
    }
  }

  // The Journal's cues for it (workout-detail's lines and skipped rows, the
  // card's summary), read from the saved session against what was done.
  if (ledger.plan) {
    const where = `${ledger.workoutName} ${ledger.date}, the Journal's lines`;
    const changes = sessionChanges(saved, { finished: true });
    const done = ledgerChanges(ledger.plan, ledger.exercises);
    if (!changes) {
      out.push({ code: "journal/changes", what: `${where}: none drawn for a session with a plan` });
    } else {
      const kinds = changes.cues.map(c => c?.kind ?? "-");
      const swapped = kinds.flatMap((k, i) => (k === "swapped" ? [i] : []));
      const added = kinds.flatMap((k, i) => (k === "added" ? [i] : []));
      if (swapped.join(",") !== done.swapped.join(",")) out.push({ code: "journal/changes", what: `${where}: "Instead of" on ${swapped.join(", ") || "none"}; swapped were ${done.swapped.join(", ") || "none"}` });
      if (added.join(",") !== done.added.join(",")) out.push({ code: "journal/changes", what: `${where}: "Added" on ${added.join(", ") || "none"}; added were ${done.added.join(", ") || "none"}` });
      const skipped = changes.skipped.map(s => s.id);
      if (skipped.join(",") !== done.skipped.join(",")) out.push({ code: "journal/changes", what: `${where}: Skipped rows for ${skipped.join(", ") || "none"}; left out ${done.skipped.join(", ") || "none"}` });
      // "Planned Nth" names its place in the plan, on every exercise done out
      // of its planned place and no other.
      const marked = new Set<string>();
      changes.cues.forEach((c, i) => {
        if (c?.kind !== "moved") return;
        const place = ledger.exercises[i].place;
        if (place) marked.add(place);
        const at = ledger.plan!.findIndex(p => p.id === place) + 1;
        if (c.plannedPosition !== at) out.push({ code: "journal/changes", what: `${where}: "Planned ${c.plannedPosition}" on ${ledger.exercises[i].name}, planned ${at}` });
      });
      const shownMarked = [...marked].sort();
      const outOfPlace = movedPlaces(done, ledger.exercises);
      if (shownMarked.join(",") !== outOfPlace.join(",")) {
        out.push({ code: "journal/changes", what: `${where}: "Planned" on ${shownMarked.join(", ") || "none"}; out of place ${outOfPlace.join(", ") || "none"} (${ledger.exercises.map(e => e.place ?? "+").join(" ")})` });
      }
      if ((changes.counts.moved > 0) !== (done.moves > 0)) out.push({ code: "journal/changes", what: `${where}: the card ${changes.counts.moved > 0 ? "says" : "doesn't say"} the order changed; ${done.moves} moved` });
    }
  }
  void lifter;
  return out;
}
