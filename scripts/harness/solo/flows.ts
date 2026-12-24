// The solo side of the app: one person, Sam, on one phone. Programs made
// active, paused, resumed, re-aligned and finished; workouts logged, swapped,
// custom and deleted; days marked off, moved and put back from Home, the
// Workout tab and the Journal; and the clock moving on, the small hours
// included. Each step does what its screen does, through the app's own
// functions (the screens' few storage writes are repeated here, with where they
// come from), and after every step what Sam would see is checked against the
// rules the app is built on (CLAUDE.md).
//
// Sam starts on Thursday 1 October 2026, 10am, four days into "Strength"
// (Upper / Lower / Rest; Upper and Lower done, Wednesday's Upper missed), with
// "Push Pull" (Push / Pull / Push: no rest day, and one name twice) not
// started. Sydney time, so a run crosses the daylight-saving change on Sunday.

import { advanceDays, answerPrompts, setClock, takePrompts, tick, type Chooser } from "./env";
import { on, type Phone } from "../app";
import { getJSON, removeKey, setJSON } from "../../../utils/storage";
import {
  PROGRAMS_KEY, SAVED_WORKOUTS_KEY, WORKOUT_DATES_KEY, WORKOUT_DAY_OVERRIDE_KEY, WORKOUT_DRAFT_KEY, WORKOUT_HISTORY_KEY,
  getCurrentWeek, normaliseSets, programFinishDate, type CompletedExercise, type CompletedSet, type CompletedWorkout, type ProgramSet, type SavedProgram, type SavedWorkout,
} from "../../../constants/programs";
import {
  SAVED_WORKOUTS_MAX, freeName, isSavedAsIs, lastDoneOn, newestFirst, sameExercises, sameWorkoutName, savedExercises, withFreshIds,
} from "../../../utils/savedWorkouts";
import {
  changedDays, dayStillHolds, daysHolding, openDayFor, programSources, reusablePrograms, savedSource, withSourceOnDay, type BuilderCycle, type DaySource,
} from "../../../utils/reuseDays";
import { confirmDeleteSaved, saveAfterRoom, saveCustomWorkout, type SaveOutcome } from "../../../utils/savedWorkoutPrompts";
import { loadSavedWorkouts, updateSavedWorkout } from "../../../utils/savedWorkoutStore";
import { SYNC_DELETED_KEY, noteDeleted, readAutoPause } from "../../../utils/syncLocal";
import { keepDeletedProgramName } from "../../../utils/programDelete";
import type { AutoHold } from "../../../utils/programFinish";
import type { Tombstone } from "../../../utils/syncMerge";
import { addDaysYMD, daysBetweenYMD, formatStoredDate, parseStoredDate, toYMD } from "../../../utils/dates";
import { cycleKeptThrough } from "../../../utils/programCycles";
import { buildPrevNoteLookup, buildPrevSetsLookup, getEffectiveToday, getWorkoutForDate, normalizeDriftDates, prevDayScopeFor, resolveWorkoutForDate, sessionShownOn, type DayOverride, type PrevDayScope, type PrevExerciseKey } from "../../../utils/workout";
import { applyRestDay, clearRestDay, type RestDayOutcome } from "../../../utils/restDay";
import { AUTO_PAUSE_AFTER_DAYS, idleDays, pauseProgram, resumeWithPrompt, settleActiveProgram } from "../../../utils/programPause";
import { missedCard, missedPickQuestion, planCatchUp, type CatchUpPlan, type MissedDismissal, type MissedPickQuestion, type MissedRun } from "../../../utils/missedWorkouts";
import { askMissedPick, catchUpMissed, dismissMissed, loadMissedDismissal, makeMissedRestDays } from "../../../utils/missedWorkoutsStore";
import {
  activateProgram, carryOnProgram, completeProgram, deactivateProgram, minTotalWeeks, programsAfterDeletedSession,
  programsAfterPastLog, runFinishedOn, setWorkoutDay, withTotalWeeks,
} from "../../../utils/programLifecycle";
import { completeIfFinished, dropRunPick, reopenIfUnfinished } from "../../../utils/programFinish";
import { dayPickOver, keepsHeldSession } from "../../../utils/heldSession";
import { confirmWorkoutGoes } from "../../../utils/sessionPrompts";
import { customPick, withSetsCleared } from "../../../utils/customWorkout";
import { fileStaleDraft, linkSessionToSaved } from "../../../utils/unfinishedSessionStore";
import { buildProgramHistory } from "../../../utils/programHistory";
import { archiveProgram, restoreProgram } from "../../../utils/programArchive";
import { buildWeekSchedule, weekStartFor } from "../../../utils/weekSchedule";
import { buildSessionTracks, occurrencesOfDay } from "../../../utils/sessionTrack";
import { isDateSkipped, marksAfterEdit, repairMovesFrom } from "../../../utils/skippedDates";
import { canonicalizeWorkouts, customDayKeyer, dayExercises, dayIdAt, displayWorkoutName, normalizeDayIds, programDays, reorderCycleSlots } from "../../../utils/programDays";
import { clashingDays, planImport, programDayNameOn, programOffers, readWorkoutCsv, type DayChoice, type ExerciseChoice, type ImportPlan } from "../../../utils/workoutImport";
import { planForDay } from "../../../utils/exerciseChanges";
import { matchExerciseName } from "../../../utils/exerciseMatch";
import { broughtBack, loadImports, saveImport, undoImport, type ImportRecord } from "../../../utils/importStore";
import { joinSuperset, moveKeepingSupersets, restAfterSet, supersetRuns } from "../../../utils/supersets";
import {
  dropSetCount, effortTargetOf, isDropSet, isFailureSet, programSetsForRows, ratingAsked, setLabels, tabKindTap, tapKindAt, toFailureAt, withBadgeTapped,
  withEffort, withEffortTarget, withoutDropSets, withRatingAsked, withStraightSetAdded, withTabSetTapped, type KindTap,
} from "../../../utils/setMarks";
import { rowOf } from "../../../utils/setRows";
import { isAssisted } from "../../../utils/assisted";
import { collectExerciseHistory, computeWorkoutTonnage, customWorkoutDays, isCustomSession } from "../../../utils/progressStats";
import { logWithLockScreenTicks } from "../../../utils/liveActivity";
import { repPrSetsOfWorkout } from "../../../utils/repPrs";
import { nextSetOf } from "../../../utils/nextSet";
import { completedExercises, hasEnteredSets, somethingToLose, type DraftExercise, type DraftExerciseLog, type DraftSet, type WorkoutDraft } from "../../../utils/unfinishedSession";
import { programNoteOf, rowsForSwap, swapInSession } from "../../../utils/exerciseSwap";
import { sameExercise } from "../../../utils/exerciseNames";
import {
  logExercisesFor, logExercisesOfDay, logSetKeys, logTargetsOf, loggedExercises, sameLogDay, withLogSetAdded, withLogSetRated, withLogSetTapped, withoutLogSet,
  type LogDay, type LogExercise,
} from "../../../utils/logWorkout";
import { editChanged, forHistory, inUnit, makeRowId, openExercises, savedEdit, withSetAdded, withSetTapped, withoutSetId } from "../../../utils/loggedEdit";
import { earliestStart, startOptions, startsLater, storedStart, withStartDate } from "../../../utils/programStart";
import { calendarWeeks, homeMonthCells, pastPlanFrom, type CalendarDayState, type HomeCellState } from "../../../utils/journalCalendar";
import { autoPauseWasStale, runStartYMD } from "../../../utils/programHolds";
import { programAsRun, takesSessionOn } from "../../../utils/programRuns";
import { isStreakRiskDay } from "../../../utils/streak";
import { widgetEntryAt } from "../../../utils/widgetSnapshot";

const SAM: Phone = { uid: "sam", name: "Sam", store: new Map(), offline: false };
const A = "prog_strength";
const B = "prog_pushpull";
const NAMES: Record<string, string> = { [A]: "Strength", [B]: "Push Pull" };

const exercise = (id: string, name: string) => ({ id, name, sets: [{ type: "working" as const }] });

function startingPrograms(): SavedProgram[] {
  return [
    {
      id: A, name: NAMES[A], totalWeeks: 3, currentWeek: 1, status: "active",
      startDate: formatStoredDate(new Date(2026, 8, 27)),
      trainingDays: 2, cycleDays: 3, cyclePattern: ["Upper", "Lower", "Rest"], dayIds: ["a0", "a1", "a2"],
      workouts: {
        // Prescribed, as a program's day is: what From Other Programs copies.
        "0:Upper": [
          {
            id: "a_bench", name: "Bench Press", restSeconds: 150, programNotes: "Pause at the bottom",
            sets: [{ type: "warmup", weightKg: "40", weightUnit: "kg", reps: "10" }, { type: "working", weightKg: "80", weightUnit: "kg", reps: "8" }],
          },
          exercise("a_ohp", "Shoulder Press"),
        ],
        "1:Lower": [exercise("a_squat", "Squat")],
      },
    },
    {
      id: B, name: NAMES[B], totalWeeks: 2, currentWeek: 0, status: "created",
      startDate: formatStoredDate(new Date(2026, 9, 1)),
      trainingDays: 3, cycleDays: 3, cyclePattern: ["Push", "Pull", "Push"], dayIds: ["b0", "b1", "b2"],
      workouts: {
        "0:Push": [exercise("b_press", "Overhead Press")],
        "1:Pull": [{ id: "b_row", name: "Row", sets: [{ type: "working", repMode: "range", repsMin: "8", repsMax: "12", weightKg: "27.2155", weightUnit: "lb" }] }],
        "2:Push": [exercise("b_dip", "Dips")],
      },
    },
  ];
}

const session = (id: string, date: string, workoutName: string, dayId: string): CompletedWorkout => ({
  id, date, completedAt: `${date}T08:00:00.000Z`, workoutName, programId: A, dayId, durationSeconds: 1800, exercises: [],
});

/** Each run's ids, so two sessions logged in one minute never share one. */
let nextId = 0;

/** Back to Thursday 1 October, 10am, as above. */
export async function start(): Promise<void> {
  setClock(2026, 10, 1, 10, 0);
  nextId = 0;
  SAM.store = new Map([
    ["@avenas/unit", "kg"],
    [PROGRAMS_KEY, JSON.stringify(startingPrograms())],
    [WORKOUT_HISTORY_KEY, JSON.stringify([
      session("w_lower", "2026-09-28", "Lower", "a1"),
      session("w_upper", "2026-09-27", "Upper", "a0"),
    ])],
    [WORKOUT_DATES_KEY, JSON.stringify(["2026-09-27", "2026-09-28"])],
  ]);
  takePrompts();
  answerPrompts(() => null);
}

// ─── What Sam sees ───────────────────────────────────────────────────────────

export type Snap = {
  /** The calendar day, and the training day the app is on (before 3am it can
   *  still be yesterday: getEffectiveToday). */
  calendarDay: string;
  today: string;
  time: string;
  programs: SavedProgram[];
  history: CompletedWorkout[];
  override: DayOverride | null;
  dates: string[];
  /** What each import from another app added, newest first (Import & Export's Undo). */
  imports: ImportRecord[];
  /** The session the Workout tab holds (its draft): here only ever a custom
   *  workout begun and not started, which nothing schedules but today's pick. */
  draft: WorkoutDraft | null;
  /** The saved workouts (utils/savedWorkoutStore.ts), and the ids of those
   *  deleted, by their tombstones (utils/syncLocal.ts noteDeleted). */
  saved: SavedWorkout[];
  savedDeleted: string[];
  /** The workouts missed whose card was closed (utils/missedWorkouts.ts). */
  missedDismissal: MissedDismissal | null;
};

export async function snap(): Promise<Snap> {
  return on(SAM, async () => {
    const programs = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
    const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
    const now = new Date();
    return {
      calendarDay: toYMD(now),
      today: getEffectiveToday(programs.find(p => p.status === "active") ?? null, history),
      time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
      programs,
      history,
      override: await getJSON<DayOverride | null>(WORKOUT_DAY_OVERRIDE_KEY, null),
      dates: await getJSON<string[]>(WORKOUT_DATES_KEY, []),
      imports: await loadImports(),
      draft: await getJSON<WorkoutDraft | null>(WORKOUT_DRAFT_KEY, null),
      saved: await getJSON<SavedWorkout[]>(SAVED_WORKOUTS_KEY, []),
      savedDeleted: (await getJSON<Tombstone[]>(SYNC_DELETED_KEY, [])).filter(t => t.k === "saved").map(t => t.id),
      missedDismissal: await loadMissedDismissal(),
    };
  });
}

const activeOf = (s: Snap) => s.programs.find(p => p.status === "active") ?? null;
const programOf = (s: Snap, id: string) => s.programs.find(p => p.id === id) ?? null;
type Day = { name: string; dayId?: string; programId?: string } | null;
const dayOf = (r: { name: string; dayId?: string; programId?: string } | null): Day =>
  r ? { name: r.name, dayId: r.dayId, programId: r.programId } : null;
const sameDay = (a: Day, b: Day) => JSON.stringify(a) === JSON.stringify(b);
const say = (d: Day) => (d ? `${d.name}${d.dayId ? ` (${d.dayId})` : ""}` : "nothing");
const finishOf = (p: SavedProgram | null) => {
  const d = p ? programFinishDate(p) : null;
  return d ? toYMD(d) : null;
};

/** The custom workout the Workout tab holds, while it keeps it (loadData,
 *  utils/heldSession.ts): begun and not started, it stays while today's pick
 *  is a custom workout, and whatever takes the pick takes it. */
function heldCustom(s: Snap): WorkoutDraft | null {
  const d = s.draft;
  if (!d?.isFreeWorkout) return null;
  const kept = keepsHeldSession({
    day: d.date, live: false, lastActivityAt: d.savedAt ?? null, started: !d.planned, shaped: true, custom: true,
    workout: d.workoutInfo,
  }, s.today, resolveWorkoutForDate(activeOf(s), s.override, s.today, s.programs));
  return kept ? d : null;
}

/** The Workout tab for the training day (loadData): a session logged on it,
 *  the custom workout it holds, or what the day resolves to: with no active
 *  program a custom workout's pick, else "No Active Program". */
function workoutTab(s: Snap): { completed: CompletedWorkout | null; shows: Day } {
  const active = activeOf(s);
  const custom = heldCustom(s);
  const resolved = resolveWorkoutForDate(active, s.override, s.today, s.programs);
  return {
    completed: sessionShownOn(s.history, s.today),
    shows: custom ? { name: custom.workoutInfo.name, dayId: undefined, programId: custom.workoutInfo.programId }
      : active || resolved?.custom ? dayOf(resolved) : null,
  };
}

/** The Workout tab is on a custom workout (held, or its pick): its own + and
 *  Finish, not the steps for a program's day. */
const onCustom = (s: Snap) => !workoutTab(s).completed && (!!heldCustom(s) || (s.override?.date === s.today && !!s.override.custom));

/** The custom workout's + is there: one held, and today not logged (once it
 *  is, the tab shows that session and no + of its own: an import can log one
 *  with a custom workout still held). */
const customPlus = (s: Snap) => !workoutTab(s).completed && !!heldCustom(s);

/** Home's "Today's Workout" card: what today resolves to, program or not. */
const homeCard = (s: Snap): Day => dayOf(resolveWorkoutForDate(activeOf(s), s.override, s.today, s.programs));

/** Home's week strip, built exactly as Home builds it. */
function homeStrip(s: Snap) {
  const active = activeOf(s);
  return buildWeekSchedule({
    program: active,
    history: s.history,
    weekStartYMD: weekStartFor(s.today),
    effectiveToday: s.today,
    resolvedTodayName: homeCard(s)?.name ?? null,
    override: s.override,
    allPrograms: s.programs,
  });
}

/** Home's calendar (components/ActivityCalendar.tsx) and the Journal's for a
 *  day, as each draws it: the calendar day as today, every program's runs for
 *  the days gone by, the active program for the rest. Each month worked out
 *  once. */
function calendars(s: Snap): (ymd: string) => { home: HomeCellState; journal: CalendarDayState | null } {
  const active = activeOf(s);
  const plan = pastPlanFrom(s.programs, s.history);
  const dates = new Set(s.dates);
  const months = new Map<string, { home: HomeCellState[]; pad: number; journal: Map<string, CalendarDayState> }>();
  return ymd => {
    const [y, m, d] = ymd.split("-").map(Number);
    const key = ymd.slice(0, 7);
    let month = months.get(key);
    if (!month) {
      const journal = new Map<string, CalendarDayState>();
      for (const w of calendarWeeks(y, m - 1, s.calendarDay, dates, active, plan)) for (const day of w.days) if (day) journal.set(day.date, day.state);
      month = { home: homeMonthCells(y, m - 1, s.calendarDay, dates, active, plan), pad: (new Date(y, m - 1, 1).getDay() + 6) % 7, journal };
      months.set(key, month);
    }
    return { home: month.home[month.pad + d - 1], journal: month.journal.get(ymd) ?? null };
  };
}

/**
 * A program made active, or its start moved, to start on `start`
 * (utils/programStart.ts; user request, 2026-11-16): day 1 on the day picked,
 * never today once a workout was logged today, its run fresh, week 0 and
 * nothing scheduled before it, the days between rest on Home's calendar and
 * the Journal's with no streak to lose on them, and the history as it was.
 */
function startsAsPicked(before: Snap, after: Snap, pid: string, start: string): string[] {
  const p = programOf(after, pid)!;
  const issues: string[] = [];
  const today = after.calendarDay;
  if (p.status !== "active") return [`${p.name} isn't active`];
  if (runStartYMD(p) !== start) issues.push(`${p.name} starts ${runStartYMD(p)}, not ${start} as picked`);
  if (start === today && before.history.some(w => w.date === today)) issues.push(`${p.name} starts today, a day already trained`);
  if (p.cycleOffset || p.pausedAt || p.skippedDates || p.pushedDates || p.pulledDates) issues.push(`${p.name}'s fresh run kept marks from before: ${JSON.stringify({ cycleOffset: p.cycleOffset, pausedAt: p.pausedAt, skipped: p.skippedDates, pushed: p.pushedDates, pulled: p.pulledDates })}`);
  const first = dayOf(getWorkoutForDate(p, start));
  const expected = p.cyclePattern[0] === "Rest" ? null : { name: p.cyclePattern[0], dayId: dayIdAt(p, 0), programId: p.id };
  if (!sameDay(first, expected)) issues.push(`its day 1 (${say(expected)}) isn't on ${start}, the day picked: it has ${say(first)}`);
  if (start > today && getCurrentWeek(p) !== 0) issues.push(`before its start it reads week ${getCurrentWeek(p)}`);
  const cal = calendars(after);
  for (let d = today; d < start; d = addDaysYMD(d, 1)) {
    const planned = getWorkoutForDate(p, d);
    if (planned) issues.push(`${d}, before ${p.name} starts on ${start}, schedules ${planned.name}`);
    if (isStreakRiskDay(p, d)) issues.push(`the streak can be lost on ${d}, before ${p.name} starts`);
    if (d > today && d.slice(0, 7) === today.slice(0, 7)) {
      const { home, journal } = cal(d);
      if (home !== "rest") issues.push(`Home's calendar shows ${d}, before ${p.name} starts, as ${home}, not rest`);
      if (journal !== "rest") issues.push(`the Journal's calendar shows ${d}, before ${p.name} starts, as ${journal}, not rest`);
    }
  }
  if (JSON.stringify(before.history) !== JSON.stringify(after.history)) issues.push("making it active changed the history");
  return issues;
}

/** What the strip shows for `date` (weekSchedule.ts's rule for one row, which
 *  also covers dates outside this week): today and later honour a pick. */
function planOn(s: Snap, date: string): Day {
  const active = activeOf(s);
  if (!active) return null;
  return dayOf(resolveWorkoutForDate(active, date >= s.today ? s.override : null, date, s.programs));
}

/** The program's own plan, day by day (no picks), for comparing two states. */
function planWindow(p: SavedProgram, from: string, days: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDaysYMD(from, i);
    out.push(`${date} ${say(dayOf(getWorkoutForDate(p, date)))}`);
  }
  return out;
}

function firstDifference(a: string[], b: string[]): string | null {
  const i = a.findIndex((x, k) => x !== b[k]);
  return i < 0 ? null : `was ${a[i]}, now ${b[i]}`;
}

/** The builder's Update of the program being run (new-program.tsx doUpdate):
 *  saved through marksAfterEdit, a change of its days keeping the cycle it
 *  leaves for the days gone by (utils/programCycles.ts). */
async function saveDayEdit(s: Snap, active: SavedProgram, edited: SavedProgram): Promise<void> {
  const today = getEffectiveToday(active, s.history);
  await writePrograms((await readPrograms()).map(p => (p.id === active.id ? marksAfterEdit(p, edited, today) : p)));
}

/**
 * A change of a program's days rewrites none of the days gone by (user
 * request, 2026-12-03): every day of its run up to the change reads the day it
 * had (Home, the Journal, its page), and every session logged keeps its
 * number. Before the cycle it left was kept, a day added read as missed in
 * every week before it, and a day taken out renumbered its sessions.
 */
function daysGoneByKept(before: Snap, after: Snap, programId: string): string[] {
  const was = before.programs.find(p => p.id === programId);
  const now = after.programs.find(p => p.id === programId);
  if (!was || !now) return [];
  const issues: string[] = [];
  const through = cycleKeptThrough(before.today);
  const began = runStartYMD(was);
  if (began && began <= through) {
    const days = (daysBetweenYMD(began, through) ?? 0) + 1;
    const diff = firstDifference(planWindow(was, began, days), planWindow(now, began, days));
    if (diff) issues.push(`changing the days re-labelled a day gone by: ${diff}`);
  }
  const numbered = (s: Snap) => buildSessionTracks(s.history, s.programs, s.today).numberById;
  const wasNumbers = numbered(before);
  const nowNumbers = numbered(after);
  const moved = before.history.find(w => w.date <= through && wasNumbers[w.id] !== nowNumbers[w.id]);
  if (moved) issues.push(`changing the days renumbered the session of ${moved.date}: ${wasNumbers[moved.id]}, now ${nowNumbers[moved.id]}`);
  return issues;
}

// ─── The screens' own writes ─────────────────────────────────────────────────

/** The Workout tab's Finish (buildCompletedWorkout + persistCompletedWorkout). */
async function finishWorkout(
  s: Snap,
  day: { name: string; programId?: string; dayId?: string; savedId?: string },
  exercises: CompletedExercise[] = [],
): Promise<CompletedWorkout> {
  const completed: CompletedWorkout = {
    id: `workout_${Date.now()}_${nextId++}`,
    date: s.today,
    completedAt: new Date().toISOString(),
    workoutName: day.name,
    programId: day.programId ?? "",
    dayId: day.dayId,
    // A custom workout begun from a saved one or saved as it (CompletedWorkout.savedId).
    ...(day.savedId ? { savedId: day.savedId } : {}),
    durationSeconds: 1800,
    exercises,
  };
  const dates = await getJSON<string[]>(WORKOUT_DATES_KEY, []);
  if (!dates.includes(completed.date)) await setJSON(WORKOUT_DATES_KEY, [...dates, completed.date]);
  const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
  await setJSON(WORKOUT_HISTORY_KEY, [completed, ...history]);
  return completed;
}

/** A custom workout begun (confirmCustomWorkout) and `exercises` added before
 *  it's started: today's pick (customPick), and the draft the autosave writes,
 *  shaped and not started (`planned`), three empty sets an exercise. */
async function beginCustom(s: Snap, name: string, exercises: ReturnType<typeof exercise>[]): Promise<void> {
  await setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(s.today, name));
  const empty = (): DraftSet => ({ weight: "", reps: "", done: false });
  const draft: WorkoutDraft = {
    date: s.today,
    workoutInfo: { name, exercises },
    log: Object.fromEntries(exercises.map(e => [e.id, { warmup: [], working: [empty(), empty(), empty()], notes: "" }])),
    unitIsKg: true,
    isometricExIds: [],
    notes: "",
    isFreeWorkout: true,
    freeWorkoutAddToProgram: false,
    planned: true,
    savedAt: Date.now(),
  };
  await setJSON(WORKOUT_DRAFT_KEY, draft);
}

type SaveRequestShape = Parameters<typeof saveCustomWorkout>[0];

/** Save Workout's request for the session held (customSaveRequest): its
 *  exercises with the set rows they have and its holds, and the saved workout
 *  it was begun from. */
function saveRequestOf(d: WorkoutDraft): SaveRequestShape {
  return {
    name: d.workoutInfo.name,
    exercises: savedExercises(
      d.workoutInfo.exercises,
      id => ({ warmup: d.log[id]?.warmup.length ?? 0, working: d.log[id]?.working.length ?? 0 }),
      new Set(d.isometricExIds ?? []),
    ),
    savedId: d.workoutInfo.savedId,
  };
}

/** Save Workout's questions answered: a name kept already, `clash` (Replace
 *  or Keep Both); begun from a saved one and changed, `fromSaved` (Update or
 *  Save as New); Make Room's Delete. */
const savePrompts = (clash: string, fromSaved: string): Chooser => (_t, buttons) =>
  buttons.find(b => b === clash || b.startsWith(fromSaved) || b === "Delete") ?? null;

/** Save Workout as the + sheet and the summary do it: its questions, then,
 *  five saved, Make Room (the oldest deleted, asked) and its Save. */
async function saveWithRoom(req: SaveRequestShape): Promise<SaveOutcome> {
  const outcome = await saveCustomWorkout(req);
  if (outcome.kind !== "room") return outcome;
  const oldest = [...await loadSavedWorkouts()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  if (!oldest || !(await confirmDeleteSaved(oldest))) return { kind: "cancelled" };
  const made = await saveAfterRoom(outcome.name, outcome.exercises);
  return made ? { kind: "saved", saved: made, updated: false, first: false } : { kind: "cancelled" };
}

/** A save did what was pressed: the session's workout saved (never its
 *  numbers), updated in place when that was the answer, else a new one under
 *  its name or the first number free; Make Room deleting one, with its
 *  tombstone; as saved already, nothing changed. */
function savedAsAsked(before: Snap, after: Snap, req: SaveRequestShape, outcome: SaveOutcome, clash: string, fromSaved: string): string[] {
  if (outcome.kind === "cancelled" || outcome.kind === "room" || outcome.kind === "failed") return [`Save Workout came back ${outcome.kind}`];
  const now = after.saved.find(w => w.id === outcome.saved.id);
  if (!now) return [`saved, ${outcome.saved.name} isn't among the saved workouts`];
  const issues: string[] = [];
  if (!sameExercises(now.exercises, req.exercises)) issues.push(`${now.name} wasn't saved with the session's exercises`);
  const from = req.savedId ? before.saved.find(w => w.id === req.savedId) : undefined;
  if (outcome.kind === "unchanged") {
    if (from?.id !== now.id) issues.push("Already Saved, for a workout not begun from it");
    if (JSON.stringify(before.saved) !== JSON.stringify(after.saved)) issues.push("Already Saved, yet the saved workouts changed");
    return issues;
  }
  const base = displayWorkoutName(req.name).trim() || "Custom Workout";
  const clashed = before.saved.find(w => sameWorkoutName(w.name, base));
  const updating = from ? fromSaved === "Update" : clash === "Replace" && !!clashed;
  if (updating) {
    const was = from ?? clashed!;
    if (now.id !== was.id) issues.push(`${was.name} wasn't updated in place`);
    if (after.saved.length !== before.saved.length) issues.push("updating a saved workout changed how many are saved");
    return issues;
  }
  if (before.saved.some(w => w.id === now.id)) issues.push(`saved as new, ${now.name} took an old one's place`);
  if (!sameWorkoutName(now.name, base) && !now.name.startsWith(`${base} `)) issues.push(`saved as ${now.name}, not ${base} or a number after it`);
  if (before.saved.length >= SAVED_WORKOUTS_MAX) {
    const gone = before.saved.filter(w => !after.saved.some(x => x.id === w.id));
    if (gone.length !== 1) issues.push(`Make Room took ${gone.length} saved workouts, not the one deleted`);
    else if (!after.savedDeleted.includes(gone[0].id)) issues.push(`Make Room deleted ${gone[0].name} with no tombstone`);
  } else if (after.saved.length !== before.saved.length + 1) {
    issues.push(`saving one more made ${after.saved.length} from ${before.saved.length}`);
  }
  return issues;
}

/** The Workout tab's Finish as a whole (finalizeComplete): the session, then
 *  whether it was the program's last, which ends it (utils/programFinish.ts). */
async function logToday(s: Snap, day: { name: string; programId?: string; dayId?: string }): Promise<CompletedWorkout> {
  const w = await finishWorkout(s, day);
  await completeIfFinished();
  return w;
}

/** workout-detail.tsx's Delete, and the Workout tab's Delete & Redo
 *  (handleDiscardCompleted): the session goes, and its date with it when
 *  nothing else was logged that day; and the program it ended, picked back
 *  up while its last day hasn't gone by. */
async function deleteWorkout(target: CompletedWorkout): Promise<void> {
  const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
  const updated = history.filter(w => w.id !== target.id);
  await setJSON(WORKOUT_HISTORY_KEY, updated);
  if (!updated.some(w => w.date === target.date)) {
    const dates = await getJSON<string[]>(WORKOUT_DATES_KEY, []);
    await setJSON(WORKOUT_DATES_KEY, dates.filter(d => d !== target.date));
  }
  await reopenIfUnfinished(target);
}

/** The Journal's newest workout (its list's first card) or its oldest. */
const byDate = (a: CompletedWorkout, b: CompletedWorkout) => a.date.localeCompare(b.date) || a.completedAt.localeCompare(b.completedAt);
const newestOf = (s: Snap) => [...s.history].sort(byDate).at(-1) ?? null;
const oldestOf = (s: Snap) => [...s.history].sort(byDate)[0] ?? null;
/** The Journal's newest workout with two exercises and their sets in it: one
 *  there's something to edit on. */
const editableOf = (s: Snap) => [...s.history].sort(byDate).filter(w => w.exercises.length >= 2 && w.exercises.every(e => e.sets.length > 0)).at(-1) ?? null;
/** The first of a logged exercise's straight sets a tap on its number can make
 *  a warm-up (utils/setMarks.ts tapKindAt), -1 for none. */
const tappableAt = (e: CompletedExercise) =>
  e.sets.findIndex((x, i) => x.type === "working" && !x.drop && tapKindAt(e.sets, i, { drops: true, hold: !!e.isIsometric }) === "warmup");

/** log-workout.tsx's save of a session on a past date, from the Journal:
 *  `exercises` as its Save writes them (utils/logWorkout.ts loggedExercises),
 *  `savedId` the saved workout one put in the day's place with its Workout
 *  Options was begun from. */
async function logFromJournal(
  date: string,
  day: { name: string; programId: string; dayId?: string; savedId?: string },
  exercises: CompletedExercise[] = [],
): Promise<CompletedWorkout> {
  const completed: CompletedWorkout = {
    id: `workout_${Date.now()}_${nextId++}`,
    date,
    completedAt: `${date}T08:00:00.000Z`,
    workoutName: day.name,
    programId: day.programId,
    dayId: day.dayId,
    durationSeconds: 1800,
    exercises,
    ...(day.savedId ? { savedId: day.savedId } : {}),
  };
  // Its day a workout day, then the history (saveSessionToHistory).
  const dates = await getJSON<string[]>(WORKOUT_DATES_KEY, []);
  if (!dates.includes(date)) await setJSON(WORKOUT_DATES_KEY, [...dates, date]);
  const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
  await setJSON(WORKOUT_HISTORY_KEY, [completed, ...history]);
  const programs = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
  const after = programsAfterPastLog(programs, { owningProgramId: day.programId, programId: day.programId, date, workoutName: day.name });
  if (after.changed) await setJSON(PROGRAMS_KEY, after.programs);
  // Its last session, logged after the fact, ends it.
  if (day.programId) await completeIfFinished();
  return completed;
}

const writePrograms = (programs: SavedProgram[]) => setJSON(PROGRAMS_KEY, programs);
const readPrograms = () => getJSON<SavedProgram[]>(PROGRAMS_KEY, []);

/** Press `choice` on whatever prompt `fn` puts up (cancel if it isn't offered). */
async function answering<T>(choice: Chooser, fn: () => Promise<T>): Promise<T> {
  answerPrompts(choice);
  try {
    return await fn();
  } finally {
    answerPrompts(() => null);
  }
}
const pressStartingWith = (prefix: string): Chooser => (_t, buttons) => buttons.find(b => b.startsWith(prefix)) ?? null;

/** What the app does as it opens (app/_layout.tsx): a session its day has left
 *  behind goes to the Journal, or goes with nothing saved when nothing was done
 *  in it (a custom workout begun and left); then a run that's finished
 *  completes, and a week with nothing logged holds it. */
const appOpens = async () => {
  await fileStaleDraft();
  await settleActiveProgram();
};

/** Once the app has opened, or a session has been saved, a run that's finished
 *  (its last session done, or its last day gone by) isn't still running:
 *  scheduled on, every session after it read as its last. */
function endedWhenFinished(s: Snap): string[] {
  const active = activeOf(s);
  if (!active) return [];
  const on = runFinishedOn(active, s.history, s.today);
  return on ? [`${active.name} finished on ${on} (its last day ${finishOf(active)}), and it's still the active program`] : [];
}

// ─── Steps ───────────────────────────────────────────────────────────────────

export type Step = {
  label: string;
  enabled: (s: Snap) => boolean;
  /** Runs on Sam's phone. What it returns is handed to `check`. */
  run: (s: Snap) => Promise<unknown>;
  /** What must be true of the state it left, given the one it found. */
  check?: (before: Snap, after: Snap, result: unknown) => string[];
  /** Which stored things it may change beyond the active program and today's
   *  pick: the workout history, programs other than the active one, and the
   *  saved workouts. `edits`: the one logged session the step is Sam's own
   *  edit of, the only one anything may rewrite. `names`: a program deleted,
   *  whose name its sessions take (utils/programDelete.ts), and nothing else of
   *  them. */
  changes?: { history?: boolean; otherPrograms?: boolean; saved?: boolean; edits?: (before: Snap) => CompletedWorkout | null; names?: boolean };
};

/** The paused screen is what the Workout tab shows (no Change Workout Day there). */
const pausedScreen = (s: Snap) => !!activeOf(s)?.pausedAt && !workoutTab(s).shows && !workoutTab(s).completed;

// The clock.

/** Home's strip showed this for tomorrow; tomorrow, the Workout tab shows it. */
function predictionHolds(before: Snap, after: Snap): string[] {
  const next = addDaysYMD(before.today, 1);
  if (after.today !== next) return [];
  const was = activeOf(before);
  const now = activeOf(after);
  if (!was || !now || was.id !== now.id) return [];
  if (!was.pausedAt && now.pausedAt) return []; // a week idle: the app paused it as it opened
  const predicted = planOn(before, next);
  const shown = workoutTab(after).shows;
  return sameDay(predicted, shown) ? [] : [`Home showed ${say(predicted)} for ${next}; on the day the Workout tab showed ${say(shown)}`];
}

const clockSteps: Step[] = [
  {
    label: "the next day comes (app opened at 10am)",
    enabled: () => true,
    run: async () => { advanceDays(1, 10); await appOpens(); },
    check: (b, a) => [...predictionHolds(b, a), ...endedWhenFinished(a)],
  },
  {
    label: "past midnight: 1am, still up",
    enabled: () => true,
    run: async () => { advanceDays(1, 1); await appOpens(); },
    check: (b, a) => [...predictionHolds(b, a), ...endedWhenFinished(a)],
  },
  {
    label: "a week goes by without opening the app",
    enabled: () => true,
    run: async () => { advanceDays(7, 10); await appOpens(); },
    check: (_b, a) => endedWhenFinished(a),
  },
];

// The Workout tab.

function sessionLandsOnToday(after: Snap, w: CompletedWorkout): string[] {
  const issues: string[] = [];
  const active = activeOf(after);
  // Its own date's row, which needn't be "today" any more: logged in the small
  // hours, the app rolls on to the calendar day (getEffectiveToday).
  const row = active ? homeStrip(after).days.find(d => d.dateYMD === w.date) : undefined;
  if (row && (!row.completed || row.workoutName !== w.workoutName)) {
    issues.push(`after logging ${w.workoutName} on ${w.date}, Home's row for it says ${row.workoutName} (${row.completed ? "done" : "not done"})`);
  }
  // A program day done on its own date is that date's occurrence: the dot for
  // today. Only inside the program: past its finish, the dots stop (a program
  // left running past its end keeps scheduling, and those sessions sit on its
  // last occurrence, by design: utils/sessionTrack.ts).
  const finish = finishOf(active);
  if (active && w.programId === active.id && w.dayId && getWorkoutForDate(active, w.date)?.dayId === w.dayId
      && finish !== null && w.date <= finish) {
    const position = buildSessionTracks(after.history, after.programs, after.today).numberById[w.id];
    const occurrences = occurrencesOfDay(active, w.dayId, after.today);
    if (position === undefined || occurrences[position - 1] !== w.date) {
      issues.push(`${w.workoutName}, logged on its own day ${w.date}, sits on ${position ? `occurrence ${position} (${occurrences[position - 1]})` : "no occurrence"}; its occurrences are ${occurrences.slice(-4).join(", ")}`);
    }
  }
  return issues;
}

/** What every card shows: each session's number, its dot, and the dots
 *  around it (utils/sessionTrack.ts). */
const cards = (s: Snap) => buildSessionTracks(s.history, s.programs, s.today);

/** A delete takes its session and nothing else: no program moves, today's
 *  pick stays, and every other session the schedule placed keeps its dot
 *  (user request, 2026-10-16: delete, do it again, delete again). But for a
 *  pick left with no program running and nothing done today, which goes with
 *  the run that ended (reopenIfUnfinished). */
function afterDeleting(before: Snap, after: Snap, target: CompletedWorkout): string[] {
  const issues: string[] = [];
  if (after.history.some(w => w.id === target.id)) issues.push(`${target.workoutName} on ${target.date} is still there after deleting it`);
  // Only the program it ended, picked back up (programsAfterDeletedSession).
  if (JSON.stringify(programsAfterDeletedSession(before.programs, target, after.history)) !== JSON.stringify(after.programs)) {
    issues.push("deleting a workout changed a program");
  }
  // A custom workout's pick was never the run's, so it stays (dropRunPick).
  const pickGoes = !activeOf(after) && before.override?.date === after.today && !before.override.custom
    && !after.history.some(w => w.date === after.today);
  if (JSON.stringify(pickGoes ? null : before.override) !== JSON.stringify(after.override)) {
    issues.push(pickGoes ? "a pick for a run that's ended stayed after its day's workout was deleted" : "deleting a workout changed today's pick");
  }
  const was = cards(before);
  const now = cards(after);
  for (const w of after.history) {
    // Placed on its schedule (a count's dot moves with the count, by design).
    if (was.missedById[w.id] === undefined) continue;
    if (now.numberById[w.id] !== was.numberById[w.id]) {
      issues.push(`deleting ${target.workoutName} on ${target.date} moved ${w.workoutName} on ${w.date} from dot ${was.numberById[w.id]} to ${now.numberById[w.id]}`);
    }
  }
  return issues;
}

/** A running program's stored week isn't read (getCurrentWeek counts from its
 *  dates), and a last session logged and deleted again leaves it at its last
 *  week: ended, then picked back up. */
const asRun = (programs: SavedProgram[]) => programs.map(p => (p.status === "active" && !p.pausedAt ? { ...p, currentWeek: 0 } : p));

/** Logged and deleted again: everything as it was, every card included. */
function backAsItWas(before: Snap, after: Snap): string[] {
  const issues: string[] = [];
  for (const [what, a, b] of [
    ["the workout history", before.history, after.history],
    ["the workout dates", [...before.dates].sort(), [...after.dates].sort()],
    ["the programs", asRun(before.programs), asRun(after.programs)],
    ["today's pick", before.override, after.override],
    ["the workout cards", cards(before), cards(after)],
    ["Home's week", activeOf(before) ? homeStrip(before) : null, activeOf(after) ? homeStrip(after) : null],
  ] as const) {
    if (JSON.stringify(a) !== JSON.stringify(b)) issues.push(`${what} isn't back as it was after logging and deleting`);
  }
  if (before.today !== after.today) issues.push(`the app moved from ${before.today} to ${after.today}`);
  return issues;
}

/** The exercises today's workout opens with, as the Workout tab draws them. */
const todaysExercises = (s: Snap) => resolveWorkoutForDate(activeOf(s), s.override, s.today, s.programs)?.exercises ?? [];

const workoutSteps: Step[] = [
  {
    label: "Workout tab: log today's workout",
    enabled: s => { const w = workoutTab(s); return !w.completed && !!w.shows && !onCustom(s); },
    changes: { history: true },
    run: async s => logToday(s, workoutTab(s).shows!),
    check: (_b, after, w) => [...sessionLandsOnToday(after, w as CompletedWorkout), ...endedWhenFinished(after)],
  },
  {
    // A superset made on the Workout tab (utils/supersets.ts; user request,
    // 2026-11-15): today's first two, Superset With from the first one's
    // sheet, done the way the session walks them, set by set; saved as one,
    // and the program left as it was (it's the session's alone, like a swap).
    label: "Workout tab: superset today's first two exercises, and log it",
    enabled: s => { const w = workoutTab(s); return !w.completed && !!w.shows && !onCustom(s) && todaysExercises(s).length >= 2; },
    changes: { history: true },
    run: async s => {
      const exercises = joinSuperset(todaysExercises(s), 0, 1);
      const log = Object.fromEntries(exercises.map(e => [e.id, {
        warmup: [] as DraftSet[],
        working: [0, 1].map((): DraftSet => ({ weight: "60", reps: "8", done: false })),
        notes: "",
      }]));
      // Each tick on the set the session's up to (the glow, the lock screen).
      const walked: string[] = [];
      for (let at = 1; at < 20; at++) {
        const next = nextSetOf(exercises.map(e => e.id), log, exercises.map(e => e.supersetId));
        if (!next) break;
        log[next.exId].working[next.setIdx] = { ...log[next.exId].working[next.setIdx], done: true, doneAt: at };
        walked.push(`${next.exIndex}:${next.setIdx}`);
      }
      const w = await finishWorkout(s, workoutTab(s).shows!, completedExercises(exercises, log, true, new Set()));
      await completeIfFinished();
      return { w, walked, programId: activeOf(s)?.id };
    },
    check: (_b, after, result) => {
      const { w, walked, programId } = result as { w: CompletedWorkout; walked: string[]; programId?: string };
      const issues = [...sessionLandsOnToday(after, w), ...endedWhenFinished(after)];
      if (walked.join(" ") !== "0:0 1:0 0:1 1:1") issues.push(`the superset's sets came up ${walked.join(" ")}, not a round at a time`);
      const saved = after.history.find(x => x.id === w.id);
      if (JSON.stringify(supersetRuns(saved?.exercises ?? [])) !== "[[0,1]]") {
        issues.push(`the session saved its superset as ${JSON.stringify(saved?.exercises.map(e => e.supersetId ?? null))}`);
      }
      const program = after.programs.find(p => p.id === programId);
      if (program && Object.values(program.workouts).some(list => list.some(e => e.supersetId))) {
        issues.push("a superset made on the Workout tab got into the program");
      }
      return issues;
    },
  },
  {
    // A note stays with the exercise it was written on (utils/exerciseSwap.ts,
    // utils/workout.ts; user report, 2026-12-21: the note on an exercise
    // swapped in came up the week after on the one it had stood in for). A note
    // on each of today's; which one is swapped for another first, with a note
    // typed on it already, and which is left as it was found ("Finish Anyway"),
    // go round with the sessions logged so far, at times neither. Next time,
    // what wasn't done reads what it read before today, its numbers and its
    // note, and what was done reads today's.
    label: "Workout tab: notes on today's exercises, one swapped or left undone, and log it",
    enabled: s => { const w = workoutTab(s); return !w.completed && !!w.shows && !onCustom(s) && todaysExercises(s).length >= 1; },
    changes: { history: true },
    run: async s => {
      const day = workoutTab(s).shows!;
      const planned = todaysExercises(s).map((e): DraftExercise => ({ ...e, programExerciseId: e.id }));
      const n = planned.length;
      const swapped = s.history.length % (n + 1);
      const undone = n > 1 && Math.floor(s.history.length / 2) % 2 === 0 ? (swapped + 1) % n : -1;
      const empty = (): DraftSet => ({ weight: "", reps: "", done: false });
      const log: Record<string, DraftExerciseLog> = Object.fromEntries(planned.map((e, i) => [e.id, {
        warmup: [empty()], working: [empty(), empty()], notes: i === swapped ? `typed on ${e.name}` : "",
      }]));
      const exercises = planned.map((e, i) => (i === swapped ? swapInSession(e, { name: "Pec Deck" }) : e));
      if (swapped < n) log[planned[swapped].id] = rowsForSwap(log[planned[swapped].id], empty);
      const cleared = swapped === n || log[planned[swapped].id].notes === "";
      exercises.forEach((e, i) => {
        if (i === undone) return;
        const done = (reps: string): DraftSet => ({ weight: String(40 + i), reps, done: true });
        log[e.id] = { warmup: [empty()], working: [done("8"), done("7")], notes: `${e.name} on ${s.today}` };
      });
      const w = await finishWorkout(s, day, completedExercises(exercises, log, true, new Set()));
      await completeIfFinished();
      return { w, scope: prevDayScopeFor(day, programOf(s, day.programId ?? "")), planned, exercises, undone, cleared };
    },
    check: (before, after, result) => {
      const { w, scope, planned, exercises, undone, cleared } = result as {
        w: CompletedWorkout; scope: PrevDayScope; planned: DraftExercise[]; exercises: DraftExercise[]; undone: number; cleared: boolean;
      };
      const issues = [...sessionLandsOnToday(after, w), ...endedWhenFinished(after)];
      if (!cleared) issues.push("a swap left the old exercise's note on the new one");
      const lastTime = (s: Snap, card: PrevExerciseKey) =>
        JSON.stringify([buildPrevSetsLookup(s.history, undefined, scope)(card), buildPrevNoteLookup(s.history, undefined, scope)(card)]);
      exercises.forEach((e, i) => {
        if (e.swappedFrom && programNoteOf(e)) issues.push(`${e.name}, swapped in, shows the program's note on ${e.swappedFrom}`);
        // Done, itself or the one swapped in for it: today's numbers and note.
        const now = lastTime(after, e);
        const todays = JSON.stringify([{ warmup: ["—"], working: [`${40 + i}×8`, `${40 + i}×7`] }, { text: `${e.name} on ${w.date}` }]);
        if (i !== undone && now !== todays) issues.push(`done today, ${e.name} reads ${now} next time, not ${todays}`);
        // Not done: swapped out for the day, or never got to (unless the day
        // has the same lift again, and that one was).
        if ((i === undone || e.swappedFrom) && !exercises.some((x, k) => k !== undone && sameExercise(x, planned[i]))) {
          const [was, is] = [lastTime(before, planned[i]), lastTime(after, planned[i])];
          if (was !== is) issues.push(`not done today, ${planned[i].name} reads ${is} next time; it read ${was}`);
        }
      });
      const workoutsOf = (s: Snap) => JSON.stringify(programOf(s, w.programId ?? "")?.workouts);
      if (workoutsOf(before) !== workoutsOf(after)) issues.push("a swap for the day got into the program");
      return issues;
    },
  },
  {
    // A set's marks logged on the Workout tab (utils/setMarks.ts; user
    // decisions, 2026-11-26): + Drop on today's first exercise after its two
    // sets, the effort chips rating the first set RPE 8 as it's ticked and
    // the second to failure; done the way the session walks them, each tick
    // starting the rest the card would. The drop set comes straight after its
    // set with no rest, every mark is saved, it never wears a rep PR's medal,
    // and next time it reads last time's drop set.
    label: "Workout tab: a drop set and two sets rated, and log it",
    enabled: s => { const w = workoutTab(s); return !w.completed && !!w.shows && !onCustom(s) && todaysExercises(s).length >= 1; },
    changes: { history: true },
    run: async s => {
      const exercises = todaysExercises(s).map(e => ({ ...e, restSeconds: e.restSeconds ?? 90 }));
      const first = exercises[0];
      const log: Record<string, { warmup: DraftSet[]; working: DraftSet[]; notes: string }> = Object.fromEntries(exercises.map((e, i) => [e.id, {
        warmup: [] as DraftSet[],
        working: i === 0
          ? [
              { weight: "100", reps: "8", done: false },
              { weight: "100", reps: "7", done: false },
              // + Drop: a working set with the mark, after the sets done last.
              { weight: "70", reps: "10", done: false, drop: true as const },
            ]
          : [{ weight: "60", reps: "8", done: false }],
        notes: "",
      }]));
      const walked: string[] = [];
      const rests: number[] = [];
      for (let at = 1; at < 30; at++) {
        const next = nextSetOf(exercises.map(e => e.id), log, exercises.map(e => e.supersetId));
        if (!next) break;
        // The rest the card starts as it's ticked, read with the log as it stood.
        if (next.exId === first.id) rests.push(restAfterSet(exercises, log, next.exId, next.setType, next.setIdx));
        let set: DraftSet = { ...log[next.exId][next.setType][next.setIdx], done: true, doneAt: at };
        // The chips, in the row of the set just ticked.
        if (next.exId === first.id && next.setIdx === 0) set = withEffort(set, { rpe: 8 });
        if (next.exId === first.id && next.setIdx === 1) set = withEffort(set, { failure: true });
        log[next.exId][next.setType][next.setIdx] = set;
        walked.push(`${next.exIndex}:${next.setIdx}`);
      }
      const w = await finishWorkout(s, workoutTab(s).shows!, completedExercises(exercises, log, true, new Set()));
      await completeIfFinished();
      return { w, walked, rests, firstName: first.name };
    },
    check: (_b, after, result) => {
      const { w, walked, rests, firstName } = result as { w: CompletedWorkout; walked: string[]; rests: number[]; firstName: string };
      const issues = [...sessionLandsOnToday(after, w), ...endedWhenFinished(after)];
      if (walked.slice(0, 3).join(" ") !== "0:0 0:1 0:2") issues.push(`the first exercise's sets came up ${walked.slice(0, 3).join(" ")}, the drop set not straight after its set`);
      if (rests[1] !== 0 || !(rests[2] > 0)) issues.push(`the rests after its sets were ${rests.join(", ")}: one before the drop set, or none after it`);
      const saved = after.history.find(x => x.id === w.id);
      const sets = saved?.exercises[0]?.sets ?? [];
      const marks = sets.map(x => [x.drop ?? false, x.failure ?? false, x.rpe ?? null]);
      if (JSON.stringify(marks) !== JSON.stringify([[false, false, 8], [false, true, null], [true, false, null]])) {
        issues.push(`the session saved its marks as ${JSON.stringify(marks)}`);
      }
      if (saved && repPrSetsOfWorkout(saved, after.history)[0]?.[2]) issues.push("the drop set wore a rep PR's medal");
      const prev = buildPrevSetsLookup(after.history)({ name: firstName });
      if (JSON.stringify(prev?.drop) !== JSON.stringify(["70×10"]) || prev?.working.length !== 2) {
        issues.push(`next time ${firstName} reads last time as ${JSON.stringify(prev)}: its drop set among its working sets, or missing`);
      }
      return issues;
    },
  },
  {
    // A set's number tapped in the exercise sheet (user request, 2026-12-23:
    // "I want to add that back"): today's first exercise logged as four
    // working sets, then set 1, really a warm-up, tapped to one where it is,
    // and set 4, really a drop set, tapped twice: up among the warm-ups (the
    // Workout tab's come first), then back down after set 3 as a drop set
    // (utils/setMarks.ts tabKindTap). The session saves W 1 2 D with every
    // number as typed, no effort on either set tapped (each went through a
    // warm-up) and nothing of where a set was; the drop set has no rest
    // before it and never wears a rep PR's medal; the warm-up moves no volume
    // and is never the chart's top set; and next time each reads last time's
    // set of its kind.
    label: "Workout tab: set 1 tapped to a warm-up and set 4 to a drop set in the sheet, and log it",
    enabled: s => {
      const w = workoutTab(s);
      const first = todaysExercises(s)[0];
      return !w.completed && !!w.shows && !onCustom(s) && !!first && !first.isIsometric && !isAssisted(first);
    },
    changes: { history: true },
    run: async s => {
      const exercises = todaysExercises(s).map(e => ({ ...e, restSeconds: e.restSeconds ?? 90 }));
      const first = exercises[0];
      type TabRow = DraftSet & { id: string; toRate?: true; fromWorking?: number };
      let rows: { warmup: TabRow[]; working: TabRow[] } = {
        warmup: [],
        working: [
          { id: "a", weight: "60", reps: "10", done: true, doneAt: 1 },
          { id: "b", weight: "100", reps: "8", done: true, doneAt: 2, rpe: 8 },
          { id: "c", weight: "100", reps: "7", done: true, doneAt: 3 },
          { id: "d", weight: "70", reps: "10", done: true, doneAt: 4, rpe: 9, toRate: true },
        ],
      };
      const opts = { drops: true, hold: false };
      const taps: (KindTap | null)[] = [];
      for (const key of ["a", "d", "d"]) {
        const at = rowOf(rows, key);
        if (!at) { taps.push(null); continue; }
        taps.push(tabKindTap(rows, at.type, at.idx, opts));
        rows = withTabSetTapped(rows, at.type, at.idx, opts) ?? rows;
      }
      const log: Record<string, DraftExerciseLog> = Object.fromEntries(exercises.map((e, i) => [e.id, i === 0
        ? { ...rows, notes: "" }
        : { warmup: [], working: [{ weight: "60", reps: "8", done: true }], notes: "" }]));
      // The rest set 2's tick would start, the drop set still to do: none.
      const beforeDrop = { ...log, [first.id]: { ...log[first.id], working: log[first.id].working.map(x => (x.drop ? { ...x, done: false } : x)) } };
      const restBeforeDrop = restAfterSet(exercises, beforeDrop, first.id, "working", 1);
      const w = await finishWorkout(s, workoutTab(s).shows!, completedExercises(exercises, log, true, new Set()));
      await completeIfFinished();
      return { w, taps, restBeforeDrop, name: first.name, customId: first.customId };
    },
    check: (_b, after, result) => {
      const { w, taps, restBeforeDrop, name, customId } = result as {
        w: CompletedWorkout; taps: (KindTap | null)[]; restBeforeDrop: number; name: string; customId?: string;
      };
      const issues = [...sessionLandsOnToday(after, w), ...endedWhenFinished(after)];
      const wantTaps = [{ to: "warmup", stays: true }, { to: "warmup", stays: false }, { to: "drop", stays: false }];
      if (JSON.stringify(taps) !== JSON.stringify(wantTaps)) issues.push(`the sheet's taps did ${JSON.stringify(taps)}, not ${JSON.stringify(wantTaps)}`);
      if (restBeforeDrop !== 0) issues.push(`a rest of ${restBeforeDrop}s came before the drop set tapped in`);
      const saved = after.history.find(x => x.id === w.id);
      if (!saved) return [...issues, "the session with its sets tapped wasn't saved"];
      const sets = saved.exercises[0]?.sets ?? [];
      const got = sets.map(x => [x.type, x.weight, x.reps, x.done, x.rpe ?? null, x.drop ?? false, x.failure ?? false]);
      const want = [
        ["warmup", "60", "10", true, null, false, false], ["working", "100", "8", true, 8, false, false],
        ["working", "100", "7", true, null, false, false], ["working", "70", "10", true, null, true, false],
      ];
      if (JSON.stringify(got) !== JSON.stringify(want)) issues.push(`its first exercise saved as ${JSON.stringify(got)}, tapped to ${JSON.stringify(want)}`);
      if (setLabels(sets).join(" ") !== "W 1 2 D") issues.push(`its sets read ${setLabels(sets).join(" ")} in the Journal`);
      if (saved.exercises.some(e => e.sets.some(x => "fromWorking" in x || "toRate" in x || "id" in x))) issues.push("a set saved the page's own marks (fromWorking, toRate or its id)");
      const medals = repPrSetsOfWorkout(saved, after.history)[0] ?? [];
      if (medals[0] || medals[3]) issues.push("the set tapped to a warm-up, or the one tapped to a drop set, wore a rep PR's medal");
      // Progress: the warm-up is no part of the volume nor the chart's top set.
      const volume = computeWorkoutTonnage({ ...saved, exercises: [saved.exercises[0]] });
      if (volume !== 100 * 8 + 100 * 7 + 70 * 10) issues.push(`its volume read ${volume} kg, the warm-up tapped in counted or a set missing`);
      const point = collectExerciseHistory(after.history, { name, ...(customId ? { customId } : {}) }).find(p => p.workoutId === saved.id);
      if (point?.topWeight !== 100) issues.push(`its chart's top set read ${point?.topWeight ?? "nothing"}`);
      const prev = buildPrevSetsLookup(after.history)({ name, ...(customId ? { customId } : {}) });
      const read = JSON.stringify([prev?.warmup, prev?.working, prev?.drop]);
      if (read !== JSON.stringify([["60×10"], ["100×8", "100×7"], ["70×10"]])) issues.push(`next time ${name} reads last time as ${read}`);
      return issues;
    },
  },
  {
    // Sets still to rate (utils/setMarks.ts ratingAsked; user request,
    // 2026-11-27): today's first exercise's two working sets ticked on the
    // lock screen, where there are no chips, come back to the app still to
    // rate, filled from what was typed; the first is rated RPE 8 there and the
    // second skipped. Both stay open whatever else is ticked meanwhile, and
    // the session saves the one rating and no mark of the chips.
    label: "Workout tab: sets ticked on the lock screen rated in the app, and log it",
    enabled: s => { const w = workoutTab(s); return !w.completed && !!w.shows && !onCustom(s) && todaysExercises(s).length >= 2; },
    changes: { history: true },
    run: async s => {
      const exercises = todaysExercises(s);
      const [first, second] = exercises;
      let log: Record<string, { warmup: DraftSet[]; working: DraftSet[]; notes: string }> = Object.fromEntries(exercises.map(e => [e.id, {
        warmup: [] as DraftSet[],
        working: e.id === first.id
          ? [{ weight: "100", reps: "8", done: false }, { weight: "100", reps: "7", done: false }]
          : [{ weight: "60", reps: "8", done: false }],
        notes: "",
      }]));
      log = logWithLockScreenTicks(log, [
        { exId: first.id, setType: "working", setIdx: 0, ts: 1 },
        { exId: first.id, setType: "working", setIdx: 1, ts: 2 },
      ], () => [], () => true);
      const asked = log[first.id].working.map(x => ratingAsked(x, "working"));
      // Back in the app: the second exercise's set ticked in it, with both
      // still open (a tick shuts no other set's chips).
      log[second.id].working[0] = withRatingAsked({ ...log[second.id].working[0], done: true, doneAt: 3 }, true);
      const stillOpen = log[first.id].working.map(x => ratingAsked(x, "working"));
      // RPE 8 on the first, Skip on the second, and the third rated as well.
      log[first.id].working[0] = withRatingAsked(withEffort(log[first.id].working[0], { rpe: 8 }), false);
      log[first.id].working[1] = withRatingAsked(log[first.id].working[1], false);
      log[second.id].working[0] = withRatingAsked(withEffort(log[second.id].working[0], { rpe: 9 }), false);
      const open = Object.values(log).flatMap(l => l.working).filter(x => ratingAsked(x, "working")).length;
      for (const e of exercises.slice(2)) log[e.id].working[0] = { ...log[e.id].working[0], done: true, doneAt: 4 };
      const w = await finishWorkout(s, workoutTab(s).shows!, completedExercises(exercises, log, true, new Set()));
      await completeIfFinished();
      return { w, asked, stillOpen, open };
    },
    check: (_b, after, result) => {
      const { w, asked, stillOpen, open } = result as { w: CompletedWorkout; asked: boolean[]; stillOpen: boolean[]; open: number };
      const issues = [...sessionLandsOnToday(after, w), ...endedWhenFinished(after)];
      if (asked.join() !== "true,true") issues.push(`sets ticked on the lock screen came back to rate as ${asked.join()}`);
      if (stillOpen.join() !== "true,true") issues.push(`a tick in the app shut the lock screen's sets' chips: ${stillOpen.join()}`);
      if (open !== 0) issues.push(`${open} set(s) still to rate after each was rated or skipped`);
      const saved = after.history.find(x => x.id === w.id);
      const sets = saved?.exercises.flatMap(e => e.sets) ?? [];
      if (sets.some(x => "toRate" in x)) issues.push("the session saved a set's open chips");
      const firstRpes = (saved?.exercises[0]?.sets ?? []).map(x => x.rpe ?? null);
      if (JSON.stringify(firstRpes) !== "[8,null]") issues.push(`the first exercise saved its ratings as ${JSON.stringify(firstRpes)}`);
      return issues;
    },
  },
  {
    label: "Workout tab: log a custom workout",
    // Begun from No Active Program, the paused screen or a day's +: on a
    // custom workout already, its + has no Custom Workout.
    enabled: s => !workoutTab(s).completed && !onCustom(s),
    changes: { history: true },
    run: async s => {
      // confirmCustomWorkout writes the name as today's pick; Finish drops it,
      // and the session saved here.
      await setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(s.today, "Custom Workout"));
      const w = await finishWorkout(s, { name: "Custom Workout" });
      await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      await removeKey(WORKOUT_DRAFT_KEY);
      await completeIfFinished();
      return w;
    },
    check: (_b, after, w) => [...sessionLandsOnToday(after, w as CompletedWorkout), ...endedWhenFinished(after)],
  },
  {
    label: "Workout tab: log a custom workout, added to the program",
    enabled: s => !!activeOf(s) && !workoutTab(s).completed && !onCustom(s),
    changes: { history: true },
    run: async s => {
      const active = activeOf(s)!;
      await setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(s.today, "Custom Workout"));
      const w = await finishWorkout(s, { name: "Custom Workout", programId: active.id });
      const programs = await readPrograms();
      await writePrograms(programs.map(p => (p.id === active.id && !(p.extraWorkouts ?? []).includes("Custom Workout")
        ? { ...p, extraWorkouts: [...(p.extraWorkouts ?? []), "Custom Workout"] } : p)));
      await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      await removeKey(WORKOUT_DRAFT_KEY);
      // finalizeComplete: after the custom workout is made the program's own.
      await completeIfFinished();
      return w;
    },
    check: (_b, after, w) => [...sessionLandsOnToday(after, w as CompletedWorkout), ...endedWhenFinished(after)],
  },
  // A custom workout begun and not started (user request, 2026-11-21;
  // utils/customWorkout.ts): kept on the tab while today's pick is it, gone
  // with nothing saved once its day is over or the pick is taken (a program
  // made active, Set Workout Date, a rest day), and its + renames, resets and
  // deletes it.
  {
    label: "Workout tab: begin a custom workout and leave it",
    enabled: s => !workoutTab(s).completed && !onCustom(s),
    run: async s => beginCustom(s, "Arms", [exercise("c_curl", "Curl"), exercise("c_dip", "Dip")]),
    check: (_b, after) => {
      const shown = workoutTab(after).shows;
      if (shown?.name !== "Arms" || shown.programId) return [`begun, the custom workout isn't on the Workout tab: it shows ${say(shown)}`];
      // Held, with what was added to it: its pick alone would bring it back
      // empty.
      return heldCustom(after)?.workoutInfo.exercises.length === 2 ? [] : ["begun, the custom workout isn't kept with its exercises"];
    },
  },
  {
    label: "Workout tab: rename the custom workout begun",
    enabled: s => customPlus(s),
    run: async s => {
      // renameCustomWorkout: the name alone, and its pick written again.
      const d = s.draft!;
      await setJSON(WORKOUT_DRAFT_KEY, { ...d, workoutInfo: { ...d.workoutInfo, name: `${d.workoutInfo.name} 2` } });
      await setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(d.date, `${d.workoutInfo.name} 2`));
      return d;
    },
    check: (_b, after, was) => {
      const d = was as WorkoutDraft;
      const held = heldCustom(after);
      if (!held) return [`renamed, ${d.workoutInfo.name} left the Workout tab`];
      const issues: string[] = [];
      if (held.workoutInfo.name !== `${d.workoutInfo.name} 2`) issues.push(`renamed ${d.workoutInfo.name} 2, it's ${held.workoutInfo.name}`);
      if (JSON.stringify([held.workoutInfo.exercises, held.log]) !== JSON.stringify([d.workoutInfo.exercises, d.log])) issues.push("the rename changed its exercises or sets");
      // A change: saved before, Save Workout is offered again, to update it.
      if (held.workoutInfo.savedId && held.workoutInfo.exercises.length > 0 && isSavedAsIs(saveRequestOf(held), after.saved)) {
        issues.push("renamed, Save Workout isn't offered for the change");
      }
      return issues;
    },
  },
  {
    label: "Workout tab: reset the custom workout begun",
    enabled: s => customPlus(s) && s.draft!.workoutInfo.exercises.length > 0,
    run: async s => {
      // resetCustomWorkout: every exercise, set and note out, its name kept,
      // saved as begun, and its pick written again.
      const d = s.draft!;
      await setJSON(WORKOUT_DRAFT_KEY, { ...d, workoutInfo: { ...d.workoutInfo, exercises: [] }, log: {}, notes: "", isometricExIds: [], planned: true });
      await setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(d.date, d.workoutInfo.name));
      return d.workoutInfo.name;
    },
    check: (_b, after, name) => {
      const held = heldCustom(after);
      return held && held.workoutInfo.name === name && held.workoutInfo.exercises.length === 0 ? [] : [`reset, ${name as string} isn't on the Workout tab, empty, under its name`];
    },
  },
  {
    // Its bin, once under way: what was logged goes, the clock with it, and
    // it's not started again, its name, exercises and sets kept.
    label: "Workout tab: begin a custom workout, log a set, then bin it",
    enabled: s => !workoutTab(s).completed && !onCustom(s),
    run: async s => {
      await beginCustom(s, "Arms", [exercise("c_curl", "Curl")]);
      const begun = (await getJSON<WorkoutDraft | null>(WORKOUT_DRAFT_KEY, null))!;
      const [first, ...rest] = begun.log.c_curl.working;
      const started: WorkoutDraft = {
        ...begun,
        log: { c_curl: { ...begun.log.c_curl, working: [{ ...first, weight: "20", reps: "10", done: true, doneAt: Date.now() }, ...rest] } },
        planned: undefined,
      };
      // discardWorkout (the draft and clock go), then clearCustomSets saves
      // it again, emptied, and writes its pick.
      await setJSON(WORKOUT_DRAFT_KEY, { ...started, log: withSetsCleared(started.log), notes: "", planned: true });
      await setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(s.today, "Arms"));
      return started;
    },
    check: (_b, after, started) => {
      const was = started as WorkoutDraft;
      const held = heldCustom(after);
      if (!held) return ["binned, the custom workout left the Workout tab"];
      const issues: string[] = [];
      if (JSON.stringify(held.workoutInfo) !== JSON.stringify(was.workoutInfo)) issues.push("the bin changed its name or exercises");
      const rows = (d: WorkoutDraft) => JSON.stringify(Object.values(d.log).map(l => [l.warmup.length, l.working.length]));
      if (rows(held) !== rows(was)) issues.push("the bin took sets");
      if (hasEnteredSets(held.log)) issues.push("the bin left what was logged");
      if (!held.planned) issues.push("binned, it's still under way");
      return issues;
    },
  },
  {
    label: "Workout tab: delete the custom workout begun",
    enabled: s => customPlus(s),
    run: async s => {
      // deleteCustomWorkout: its pick first, then the session (dropSession).
      const pick = await getJSON<DayOverride | null>(WORKOUT_DAY_OVERRIDE_KEY, null);
      if (pick?.date === s.draft!.date) await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      await removeKey(WORKOUT_DRAFT_KEY);
    },
    check: (_b, after) => {
      const active = activeOf(after);
      const want = active ? dayOf(resolveWorkoutForDate(active, null, after.today, after.programs)) : null;
      const shown = workoutTab(after).shows;
      return sameDay(shown, want) ? [] : [`deleted, the custom workout should leave the Workout tab on ${say(want)}; it shows ${say(shown)}`];
    },
  },
  {
    label: "Workout tab: log the custom workout begun",
    enabled: s => customPlus(s),
    changes: { history: true },
    run: async s => {
      // finalizeComplete: the session, its pick and draft gone, then whether
      // it ended the program.
      const d = s.draft!;
      const w = await finishWorkout(s, { name: d.workoutInfo.name, programId: d.workoutInfo.programId, savedId: d.workoutInfo.savedId },
        completedExercises(d.workoutInfo.exercises, d.log, true, new Set()));
      await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      await removeKey(WORKOUT_DRAFT_KEY);
      await completeIfFinished();
      return w;
    },
    check: (_b, after, w) => [...sessionLandsOnToday(after, w as CompletedWorkout), ...endedWhenFinished(after)],
  },
  // Saved workouts (user request, 2026-11-21; utils/savedWorkouts.ts): a
  // custom workout saved from its + (each answer to its questions) or from
  // the summary as it's finished, one begun from a saved workout, and one
  // deleted. Five saved, a sixth makes room first. Save Workout is offered
  // only while the workout isn't its saved one as saved (isSavedAsIs): saved
  // once, or begun from one, only a change brings it back.
  ...([["Keep Both", "Save as New"], ["Replace", "Update"]] as const).map(([clash, fromSaved]): Step => ({
    label: `Workout tab: save the custom workout begun (${clash}, ${fromSaved})`,
    enabled: s => customPlus(s) && s.draft!.workoutInfo.exercises.length > 0 && !isSavedAsIs(saveRequestOf(s.draft!), s.saved),
    changes: { saved: true },
    run: async s => {
      const d = s.draft!;
      const req = saveRequestOf(d);
      const outcome = await answering(savePrompts(clash, fromSaved), () => saveWithRoom(req));
      // noteCustomSaved: the session is that saved workout's now, under its
      // name ("Arms 2" kept beside Arms), the pick written again (the autosave
      // writes it).
      if (outcome.kind === "saved" || outcome.kind === "unchanged") {
        await setJSON(WORKOUT_DRAFT_KEY, { ...d, workoutInfo: { ...d.workoutInfo, savedId: outcome.saved.id, name: outcome.saved.name } });
        if (outcome.saved.name !== d.workoutInfo.name) await setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(d.date, outcome.saved.name));
      }
      return { req, outcome, draft: d };
    },
    check: (before, after, result) => {
      const { req, outcome, draft } = result as { req: SaveRequestShape; outcome: SaveOutcome; draft: WorkoutDraft };
      const issues = savedAsAsked(before, after, req, outcome, clash, fromSaved);
      const held = heldCustom(after);
      if (!held) return [...issues, `saved, ${draft.workoutInfo.name} left the Workout tab`];
      const kept = (d: WorkoutDraft) => JSON.stringify([d.workoutInfo.exercises, d.log]);
      if (kept(held) !== kept(draft)) issues.push("saving it changed the custom workout's exercises or sets");
      if (outcome.kind === "saved" && held.workoutInfo.name !== outcome.saved.name) {
        issues.push(`saved as ${outcome.saved.name}, the session is still ${held.workoutInfo.name}, so it logs as another's`);
      }
      if (!held.planned) issues.push("saved, it's under way");
      if ((outcome.kind === "saved" || outcome.kind === "unchanged") && held.workoutInfo.savedId !== outcome.saved.id) {
        issues.push("saved, the session doesn't know which saved workout it is, for its next Save");
      }
      // Saved, it isn't offered again till something changes.
      if (outcome.kind === "saved" && !isSavedAsIs(saveRequestOf(held), after.saved)) issues.push("saved, Save Workout is still offered with nothing changed");
      return issues;
    },
  })),
  {
    label: "Workout tab: log the custom workout begun, and save it from the summary",
    enabled: s => customPlus(s) && s.draft!.workoutInfo.exercises.length > 0,
    changes: { history: true, saved: true },
    run: async s => {
      // finalizeComplete makes Save Workout's request before the session's
      // torn down; the summary offers it unless the workout is its saved one
      // as saved (saved before it was finished, or begun from one and not
      // changed: user report, 2026-11-21, it offered Save again), and asks
      // the same questions.
      const d = s.draft!;
      const req = saveRequestOf(d);
      const offered = !isSavedAsIs(req, s.saved);
      const w = await finishWorkout(s, { name: d.workoutInfo.name, programId: d.workoutInfo.programId, savedId: d.workoutInfo.savedId },
        completedExercises(d.workoutInfo.exercises, d.log, true, new Set()));
      await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      await removeKey(WORKOUT_DRAFT_KEY);
      await completeIfFinished();
      const outcome = offered ? await answering(savePrompts("Keep Both", "Update"), () => saveWithRoom(req)) : null;
      // Saved: the session just logged is that saved workout's (the Workout
      // tab's linkSummarySession, after Finish's own write of it).
      if (outcome && (outcome.kind === "saved" || outcome.kind === "unchanged")) await linkSessionToSaved(w.id, outcome.saved.id);
      return { w, req, outcome };
    },
    check: (before, after, result) => {
      const { w, req, outcome } = result as { w: CompletedWorkout; req: SaveRequestShape; outcome: SaveOutcome | null };
      const issues = [...sessionLandsOnToday(after, w), ...endedWhenFinished(after)];
      const logged = after.history.find(x => x.id === w.id);
      const savedAs = outcome && (outcome.kind === "saved" || outcome.kind === "unchanged") ? outcome.saved.id : w.savedId;
      if (logged && logged.savedId !== savedAs) issues.push(`logged and saved as ${savedAs ?? "nothing"}, the session is tied to ${logged.savedId ?? "nothing"}`);
      if (!outcome) {
        if (JSON.stringify(before.saved) !== JSON.stringify(after.saved)) issues.push("not offered Save Workout, the saved workouts changed");
        return issues;
      }
      return [...issues, ...savedAsAsked(before, after, req, outcome, "Keep Both", "Update")];
    },
  },
  {
    label: "Workout tab: begin a saved workout",
    enabled: s => !workoutTab(s).completed && !onCustom(s) && s.saved.length > 0,
    run: async s => {
      // startCustomWorkout with the newest saved: a copy of its exercises
      // (withFreshIds), each set row as saved and empty, its holds marked,
      // and which saved workout it is; begun, not started.
      const from = newestFirst(s.saved)[0];
      const exercises = withFreshIds(from.exercises, `session_${Date.now()}`);
      await setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(s.today, from.name));
      const empty = (): DraftSet => ({ weight: "", reps: "", done: false });
      const draft: WorkoutDraft = {
        date: s.today,
        workoutInfo: { name: from.name, exercises, savedId: from.id },
        log: Object.fromEntries(exercises.map(e => [e.id, {
          warmup: e.sets.filter(x => x.type === "warmup").map(empty),
          working: e.sets.filter(x => x.type === "working").map(empty),
          notes: "",
        }])),
        unitIsKg: true,
        isometricExIds: exercises.filter(e => e.isIsometric).map(e => e.id),
        notes: "",
        isFreeWorkout: true,
        freeWorkoutAddToProgram: false,
        planned: true,
        savedAt: Date.now(),
      };
      await setJSON(WORKOUT_DRAFT_KEY, draft);
      return from;
    },
    check: (_b, after, result) => {
      const from = result as SavedWorkout;
      const held = heldCustom(after);
      if (!held) return [`begun, ${from.name} isn't on the Workout tab`];
      const issues: string[] = [];
      if (held.workoutInfo.name !== from.name) issues.push(`begun from ${from.name}, the Workout tab shows ${held.workoutInfo.name}`);
      // What a Save of it keeps is the saved workout itself, so as begun it's
      // saved as it is, and Save Workout isn't offered.
      if (!sameExercises(saveRequestOf(held).exercises, from.exercises)) issues.push(`begun from ${from.name}, its exercises, sets or holds aren't the saved ones`);
      if (!isSavedAsIs(saveRequestOf(held), after.saved)) issues.push(`begun from ${from.name} and not changed, Save Workout is offered`);
      if (held.workoutInfo.exercises.some(e => from.exercises.some(x => x.id === e.id))) issues.push("the session shares ids with the saved workout");
      if (hasEnteredSets(held.log)) issues.push("begun from a saved workout, it has numbers in it");
      if (!held.planned) issues.push("begun from a saved workout, it's under way");
      return issues;
    },
  },
  {
    // Its own step's Rename (components/CustomWorkoutSheet.tsx), to a name no
    // other saved workout has. Its sessions stay its own (CompletedWorkout.
    // savedId; user request, 2026-11-22: it split from them): Last done still
    // its newest, and one day of Custom workouts (alwaysTrue).
    label: "Custom Workout: rename a saved workout",
    enabled: s => s.saved.length > 0,
    changes: { saved: true },
    run: async s => {
      const target = newestFirst(s.saved)[0];
      const name = freeName(s.saved, `${target.name} Day`, target.id);
      await updateSavedWorkout(target.id, { name });
      return { target, name };
    },
    check: (_b, after, result) => {
      const { target, name } = result as { target: SavedWorkout; name: string };
      const now = after.saved.find(w => w.id === target.id);
      if (!now || now.name !== name) return [`renamed ${name}, it's ${now?.name ?? "gone"}`];
      const linked = after.history.filter(w => w.savedId === target.id).map(w => w.date).sort();
      const last = lastDoneOn(now, after.history);
      return linked.length > 0 && (!last || last < linked[linked.length - 1])
        ? [`renamed ${name}, its Last done is ${last ?? "never"}, not its newest session's ${linked[linked.length - 1]}`]
        : [];
    },
  },
  {
    label: "Custom Workout: delete a saved workout",
    enabled: s => s.saved.length > 0,
    changes: { saved: true },
    run: async s => {
      // Its step's Delete Saved Workout (asked as a step there, as Make Room
      // and the builder's card ask with a prompt: confirmDeleteSaved).
      const target = newestFirst(s.saved)[0];
      await answering(() => "Delete", () => confirmDeleteSaved(target));
      return target;
    },
    check: (before, after, result) => {
      const gone = result as SavedWorkout;
      const issues: string[] = [];
      if (after.saved.some(w => w.id === gone.id)) issues.push(`deleted, ${gone.name} is still saved`);
      if (after.saved.length !== before.saved.length - 1) issues.push("deleting one saved workout took others with it");
      if (!after.savedDeleted.includes(gone.id)) issues.push(`${gone.name} was deleted with no tombstone, so the other phone would bring it back`);
      return issues;
    },
  },
  {
    label: "Workout tab: Delete & Redo today's workout",
    enabled: s => !!workoutTab(s).completed,
    // The program a deleted last session ended is picked back up: afterDeleting
    // holds every program to exactly that.
    changes: { history: true, otherPrograms: true },
    run: async s => {
      const target = workoutTab(s).completed!;
      await deleteWorkout(target);
      return target;
    },
    check: (b, a, target) => afterDeleting(b, a, target as CompletedWorkout),
  },
  {
    label: "Workout tab: log today's workout, then Delete & Redo",
    // Not a custom workout: Finish takes its pick, and Delete & Redo starts
    // the day afresh, so it isn't back as it was, by design.
    enabled: s => { const w = workoutTab(s); return !w.completed && !!w.shows && !onCustom(s); },
    changes: { history: true },
    run: async s => deleteWorkout(await logToday(s, workoutTab(s).shows!)),
    check: backAsItWas,
  },
  // Change Workout Day: every training day of either program (the sheet lists
  // the active program's days and the other, unarchived, programs').
  ...[A, B].flatMap(pid => [0, 1, 2].map((index): Step => ({
    label: `Workout tab: change today to ${NAMES[pid]}'s day ${index + 1}`,
    enabled: s => {
      const p = programOf(s, pid);
      const active = activeOf(s);
      return !!p && !!active && (p.id === active.id || !p.archivedAt) && !workoutTab(s).completed && !pausedScreen(s)
        && programDays(p).some(d => d.index === index);
    },
    run: async s => {
      const p = programOf(s, pid)!;
      const active = activeOf(s)!;
      const day = programDays(p).find(d => d.index === index)!;
      // With workouts missed, handleSelectDay asks first (missedPickQuestion):
      // here kept missed, Just Today or Keep It Missed, closing the card on
      // them. The other answers are steps of their own (missedSteps).
      const question = missedPickQuestion(active, s.history, s.today, { programId: p.id, dayId: day.dayId }, s.missedDismissal);
      if (question) {
        const answer = await answering(pressStartingWith(question.buttons[1].label), () => askMissedPick(question));
        if (answer !== "justToday" && answer !== "keepMissed") return null;
        await dismissMissed({ programId: active.id, from: question.run.from });
      }
      await putPick(s, active, p, day);
      return { name: day.label, dayId: day.dayId, programId: p.id };
    },
    check: (_b, after, picked) => {
      if (!picked) return [];
      const shown = workoutTab(after).shows;
      return sameDay(shown, picked as Day) ? [] : [`picked ${say(picked as Day)} for today; the Workout tab shows ${say(shown)}`];
    },
  }))),
  {
    label: "Workout tab: change today to Rest, Make Rest Day",
    enabled: s => !!activeOf(s) && !!workoutTab(s).shows && !workoutTab(s).completed,
    run: s => markOff(s, s.today, "Make Rest Day", true),
    check: (b, a, r) => afterMarkingOff(b, a, r as MarkOff),
  },
  {
    label: "Workout tab: change today to Rest, Move to Tomorrow",
    enabled: s => !!activeOf(s) && !!workoutTab(s).shows && !workoutTab(s).completed,
    run: s => markOff(s, s.today, "Move to", true),
    check: (b, a, r) => afterMarkingOff(b, a, r as MarkOff),
  },
  // A workout under way, another put on today in its place (user request,
  // 2026-12-08: Workout Options is there on a workout that's running, in the
  // menu the + at the bottom right opens, so Change Workout Day and Custom
  // Workout are reached with sets logged). The tab asks first, as the change
  // is made (utils/sessionPrompts.ts): Cancel leaves the workout as it was;
  // Continue lets it go with everything logged in it, its saved session too,
  // so nothing of it comes back on the tab or goes to the Journal once its day
  // is over. The workout under way is made and gone inside each step: between
  // steps the tab here only ever holds a custom workout begun.
  // And one not started with a note typed on one of its exercises (user
  // request, 2026-12-21: nothing tapped on the Workout page may touch a note):
  // asked about the same way (utils/unfinishedSession.ts somethingToLose),
  // where it went without a word, and its own day picked again changes
  // nothing, where it emptied every note.
  ...([["a workout under way", underWay], ["a note typed before starting", notedBeforeStart]] as const).flatMap(([how, make]): Step[] => [
    {
      label: `Workout tab: ${how}, change today to another day`,
      enabled: s => !!otherDayToPick(s),
      run: async s => {
        const { shown, day } = otherDayToPick(s)!;
        const active = activeOf(s)!;
        const session = await make(s, shown);
        // As handleSelectDay reads it: something in it to lose (started, or a
        // note typed), and shaped, as its autosave locks it.
        const held = { name: shown.name, programId: shown.programId, dayId: shown.dayId, logged: somethingToLose(!session.planned, session.log), shaped: true };
        const picked = { name: day.label, dayId: day.dayId, programId: active.id };
        // handleSelectDay: the day it's on changes nothing, another asks.
        const rule = [dayPickOver(held, held), dayPickOver(held, picked), dayPickOver(held, null)].join(", ");
        const asked = await askBeforeItGoes("Change Workout Day?", session);
        // Then putDayOnToday: with workouts missed its own question, here kept
        // missed as the step above keeps them, and applyPick, whose
        // leaveSession takes the saved session before the pick is written.
        // (Gone on a Cancel here too, binned: none is held between steps.)
        const question = missedPickQuestion(active, s.history, s.today, { programId: active.id, dayId: day.dayId }, s.missedDismissal);
        const answer = asked.go && question
          ? await answering(pressStartingWith(question.buttons[1].label), () => askMissedPick(question))
          : null;
        const goes = asked.go && (!question || answer === "justToday" || answer === "keepMissed");
        await removeKey(WORKOUT_DRAFT_KEY);
        if (!goes) return { ...asked, rule, picked: null };
        if (question) await dismissMissed({ programId: active.id, from: question.run.from });
        await putPick(s, active, active, day);
        return { ...asked, rule, picked };
      },
      check: (before, after, r) => {
        const { rule, picked, ...asked } = r as Asked & { rule: string; picked: Day };
        const issues = askedRight(asked, "Change Workout Day?");
        if (rule !== "same, ask, ask") issues.push(`over ${how}, picking its own day, another and Rest Day should be "same, ask, ask"; it's "${rule}"`);
        if (after.draft) issues.push(`let go, ${after.draft.workoutInfo.name} is still saved on the tab: it would come back, or go to the Journal`);
        const shown = workoutTab(after).shows;
        const want = picked ?? workoutTab(before).shows;
        if (!sameDay(shown, want)) issues.push(`${picked ? `picked ${say(picked)} for today` : "nothing picked"}; the Workout tab shows ${say(shown)}`);
        return issues;
      },
    },
    {
      label: `Workout tab: ${how}, begin a custom workout`,
      enabled: s => { const w = workoutTab(s); return !!activeOf(s) && !w.completed && !!w.shows && !onCustom(s); },
      run: async s => {
        const session = await make(s, workoutTab(s).shows!);
        // startCustomWorkout asks only when there's something to lose.
        const asks = somethingToLose(!session.planned, session.log);
        const asked = await askBeforeItGoes("Start Custom Workout?", session);
        // beginCustomWorkout: leaveSession takes the saved session, then the
        // custom workout as it's begun. (Gone on a Cancel here too, binned.)
        await removeKey(WORKOUT_DRAFT_KEY);
        if (asked.go) await beginCustom(s, "Arms", [exercise("c_curl", "Curl")]);
        return { ...asked, was: session, asks };
      },
      check: (_b, after, r) => {
        const { was, asks, ...asked } = r as Asked & { was: WorkoutDraft; asks: boolean };
        const issues = askedRight(asked, "Start Custom Workout?");
        if (!asks) issues.push(`begun over ${how}, the custom workout doesn't ask first: ${was.workoutInfo.name} goes without a word`);
        const held = heldCustom(after);
        if (!held || held.workoutInfo.name !== "Arms") {
          return [...issues, `begun over ${how}, the custom workout isn't on the Workout tab: it shows ${say(workoutTab(after).shows)}`];
        }
        if (!held.planned) issues.push(`begun over ${how}, the custom workout reads as under way itself`);
        if (hasEnteredSets(held.log) || (held.notes ?? "") !== "" || held.workoutInfo.exercises.some(e => was.workoutInfo.exercises.some(o => o.id === e.id))) {
          issues.push("the custom workout begun kept something of the workout it replaced");
        }
        return issues;
      },
    },
  ]),
  ...missedSteps(),
];

/** A program's day on the Workout tab, not logged, and another training day
 *  of the active program to change today to (Change Workout Day's list). */
function otherDayToPick(s: Snap): { shown: NonNullable<Day>; day: { label: string; dayId: string } } | null {
  const active = activeOf(s);
  const shown = workoutTab(s).shows;
  if (!active || !shown?.dayId || workoutTab(s).completed || onCustom(s) || pausedScreen(s)) return null;
  const day = programDays(active).find(d => d.dayId !== shown.dayId);
  return day ? { shown, day: { label: day.label, dayId: day.dayId } } : null;
}

/** A program's day under way on the Workout tab, as its autosave saves it:
 *  today's exercises, the first one's set ticked, a session note. Started, so
 *  not `planned`. */
async function underWay(s: Snap, shown: NonNullable<Day>): Promise<WorkoutDraft> {
  const exercises = todaysExercises(s);
  const draft: WorkoutDraft = {
    date: s.today,
    workoutInfo: { name: shown.name, exercises, programId: shown.programId, dayId: shown.dayId },
    log: Object.fromEntries(exercises.map((e, i) => [e.id, {
      warmup: [],
      working: [i === 0 ? { weight: "60", reps: "8", done: true, doneAt: Date.now() } : { weight: "", reps: "", done: false }],
      notes: "",
    }])),
    unitIsKg: true,
    isometricExIds: [],
    notes: "Felt strong",
    isFreeWorkout: false,
    freeWorkoutAddToProgram: false,
    savedAt: Date.now(),
  };
  await setJSON(WORKOUT_DRAFT_KEY, draft);
  return draft;
}

/** A program's day not started, as its autosave saves it once a note is typed
 *  on an exercise: today's exercises, nothing typed or ticked in a set, the
 *  first one's note. Shaped (`planned`), so not under way. */
async function notedBeforeStart(s: Snap, shown: NonNullable<Day>): Promise<WorkoutDraft> {
  const exercises = todaysExercises(s);
  const draft: WorkoutDraft = {
    date: s.today,
    workoutInfo: { name: shown.name, exercises, programId: shown.programId, dayId: shown.dayId },
    log: Object.fromEntries(exercises.map((e, i) => [e.id, {
      warmup: [],
      working: [{ weight: "", reps: "", done: false }],
      notes: i === 0 ? "seat 6, pin 9" : "",
    }])),
    unitIsKg: true,
    isometricExIds: [],
    notes: "",
    isFreeWorkout: false,
    freeWorkoutAddToProgram: false,
    planned: true,
    savedAt: Date.now(),
  };
  await setJSON(WORKOUT_DRAFT_KEY, draft);
  return draft;
}

/** The tab's question before a workout under way goes (confirmWorkoutGoes):
 *  Cancel, which must leave its saved session as it was, then Continue. */
type Asked = { stayed: boolean; go: boolean };
async function askBeforeItGoes(title: string, session: WorkoutDraft): Promise<Asked> {
  const name = session.workoutInfo.name;
  const cancelled = !(await answering(() => "Cancel", () => confirmWorkoutGoes(title, name)));
  const stayed = cancelled && JSON.stringify(await getJSON<WorkoutDraft | null>(WORKOUT_DRAFT_KEY, null)) === JSON.stringify(session);
  const go = await answering(() => "Continue", () => confirmWorkoutGoes(title, name));
  return { stayed, go };
}
function askedRight({ stayed, go }: Asked, title: string): string[] {
  return [
    ...(stayed ? [] : [`${title} Cancel didn't leave the workout under way as it was`]),
    ...(go ? [] : [`${title} Continue didn't go on with it`]),
  ];
}

/** handleSelectDay (applyPick): `day` of `p` picked for today, by slot; and a
 *  day marked off put back (the move a pick replaces stands). */
async function putPick(s: Snap, active: SavedProgram, p: SavedProgram, day: { label: string; dayId: string }): Promise<void> {
  await setJSON(WORKOUT_DAY_OVERRIDE_KEY, { date: s.today, workoutName: day.label, programId: p.id, dayId: day.dayId });
  if (isDateSkipped(active, s.today)) await clearRestDay(active.id, s.today, false);
}

// Workouts missed since the last session (utils/missedWorkouts.ts; user
// request, 2026-12-05): the Workout tab's card, and Change Workout Day's
// question as a day is picked.

/** The card as the Workout tab draws it: on its rest day or its workout not
 *  yet started, never over a custom workout, and gone once today's logged. */
function missedCardOf(s: Snap): { run: MissedRun; plan: CatchUpPlan } | null {
  if (workoutTab(s).completed || heldCustom(s) || onCustom(s)) return null;
  return missedCard(activeOf(s), s.history, s.today, s.missedDismissal);
}

/** What picking the first workout missed asks, or another workout of the
 *  active program (the first that's neither today's own nor the one missed),
 *  with the day picked. Change Workout Day is on the Workout tab's rest day
 *  and workout screens, not the paused one. */
function missedPick(s: Snap, first: boolean): { question: MissedPickQuestion; day: { label: string; dayId: string } } | null {
  const active = activeOf(s);
  if (!active || workoutTab(s).completed || pausedScreen(s)) return null;
  const card = missedCard(active, s.history, s.today, null);
  if (!card) return null;
  const own = getWorkoutForDate(active, s.today)?.dayId;
  const day = programDays(active).find(d => (first ? d.dayId === card.run.days[0].dayId : d.dayId !== card.run.days[0].dayId && d.dayId !== own));
  if (!day) return null;
  const question = missedPickQuestion(active, s.history, s.today, { programId: active.id, dayId: day.dayId }, s.missedDismissal);
  return question ? { question, day: { label: day.label, dayId: day.dayId } } : null;
}

type MissedAnswered = { run: MissedRun; plan: CatchUpPlan; picked?: { label: string; dayId: string } } | null;

/** Missed days that no longer read as missed: the Journal's and Home's
 *  calendars, and the program's page. */
function noLongerMissed(after: Snap, run: MissedRun, what: string): string[] {
  const issues: string[] = [];
  const now = activeOf(after);
  const cal = calendars(after);
  const page = now ? buildProgramHistory(now, after.history, after.today).weeks.flatMap(w => w.days) : [];
  for (const d of run.days) {
    const { home, journal } = cal(d.date);
    if (home === "missed" || journal === "missed") issues.push(`after ${what}, ${d.date}'s ${d.name} still reads missed (Home ${home}, the Journal ${journal})`);
    if (page.find(x => x.ymd === d.date)?.state === "missed") issues.push(`after ${what}, ${d.date}'s ${d.name} still reads missed on the program's page`);
  }
  return issues;
}

/** Every session keeps the place its card's dots gave it. */
function dotsKept(before: Snap, after: Snap, what: string): string[] {
  const was = cards(before);
  const now = cards(after);
  return after.history.flatMap(w => (was.missedById[w.id] !== undefined && now.numberById[w.id] !== was.numberById[w.id]
    ? [`${what} moved ${w.workoutName} on ${w.date} from dot ${was.numberById[w.id]} to ${now.numberById[w.id]}`] : []));
}

/** Catch Up: today is the first workout missed, the days missed read as moved
 *  or held, never missed, nothing before them changes, and the program ends on
 *  time (one moved, a rest day taking it) or as many days later as it said. */
function afterCatchUp(before: Snap, after: Snap, answered: MissedAnswered): string[] {
  if (!answered) return [];
  const { run, plan } = answered;
  const issues: string[] = [];
  const was = activeOf(before)!;
  const now = activeOf(after);
  if (!now) return ["Catch Up left no active program"];
  const shown = workoutTab(after).shows;
  if (!sameDay(shown, { name: run.days[0].name, dayId: run.days[0].dayId, programId: now.id })) {
    issues.push(`after Catch Up, today shows ${say(shown)}; the first workout missed was ${run.days[0].name} (${run.days[0].dayId}) on ${run.from}`);
  }
  if (after.override?.date === after.today) issues.push(`Catch Up left today's pick (${after.override.workoutName}) in place`);
  issues.push(...noLongerMissed(after, run, "Catch Up"));
  const expected = plan.kind === "moved" ? finishOf(was) : addDaysYMD(finishOf(was)!, plan.days);
  if (finishOf(now) !== expected) issues.push(`Catch Up said the program ends ${plan.kind === "moved" ? "on time" : `${plan.days} days later`} (${expected}); it ends ${finishOf(now)}`);
  const diff = firstDifference(planWindow(was, addDaysYMD(run.from, -14), 14), planWindow(now, addDaysYMD(run.from, -14), 14));
  if (diff) issues.push(`Catch Up changed a day before the first one missed: ${diff}`);
  issues.push(...dotsKept(before, after, "Catch Up"));
  if (missedCardOf(after)) issues.push("after Catch Up, the card for workouts missed is still there");
  return issues;
}

/** Make Rest Days: each day missed is a rest day, today and the rest as they
 *  were, and the program ends on time. */
function afterMissedRestDays(before: Snap, after: Snap, answered: MissedAnswered, today: Day): string[] {
  if (!answered) return [];
  const issues: string[] = [];
  const was = activeOf(before)!;
  const now = activeOf(after)!;
  issues.push(...noLongerMissed(after, answered.run, "Make Rest Days"));
  if (finishOf(now) !== finishOf(was)) issues.push(`Make Rest Days moved the finish from ${finishOf(was)} to ${finishOf(now)}`);
  const from = addDaysYMD(after.today, 1);
  const diff = firstDifference(planWindow(was, from, 14), planWindow(now, from, 14));
  if (diff) issues.push(`Make Rest Days changed a day to come: ${diff}`);
  if (!sameDay(workoutTab(after).shows, today)) issues.push(`after Make Rest Days, today shows ${say(workoutTab(after).shows)}, not ${say(today)}`);
  issues.push(...dotsKept(before, after, "Make Rest Days"));
  if (missedCardOf(after)) issues.push("after Make Rest Days, the card for workouts missed is still there");
  return issues;
}

function missedSteps(): Step[] {
  return [
    {
      label: "Workout tab: workouts missed, Catch Up",
      enabled: s => !!missedCardOf(s),
      run: async s => {
        const card = missedCardOf(s)!;
        await catchUpMissed(activeOf(s)!.id);
        return card;
      },
      check: (b, a, r) => afterCatchUp(b, a, r as MissedAnswered),
    },
    {
      label: "Workout tab: workouts missed, Make Rest Days",
      enabled: s => !!missedCardOf(s),
      run: async s => {
        const card = missedCardOf(s)!;
        await makeMissedRestDays(activeOf(s)!.id);
        return card;
      },
      check: (b, a, r) => afterMissedRestDays(b, a, r as MissedAnswered, workoutTab(b).shows),
    },
    {
      // The X asks first (keepMissedQuestion); this is its Keep Them Missed.
      // Cancel writes nothing.
      label: "Workout tab: workouts missed, close the card, Keep Them Missed",
      enabled: s => !!missedCardOf(s),
      run: async s => {
        const card = missedCardOf(s)!;
        await dismissMissed({ programId: activeOf(s)!.id, from: card.run.from });
        return card;
      },
      check: (before, after) => {
        const issues: string[] = [];
        if (missedCardOf(after)) issues.push("closed, the card for workouts missed is still there");
        if (JSON.stringify(before.programs) !== JSON.stringify(after.programs)) issues.push("closing the card for workouts missed changed a program");
        return issues;
      },
    },
    {
      // Asked even once the card was closed: doing it now is news.
      label: "Workout tab: change today to the workout missed, Catch Up",
      enabled: s => missedPick(s, true)?.question.buttons[0].answer === "catchUp",
      run: async s => {
        const { question } = missedPick(s, true)!;
        const active = activeOf(s)!;
        const answer = await answering(pressStartingWith("Catch Up"), () => askMissedPick(question));
        if (answer !== "catchUp") return null;
        await catchUpMissed(active.id);
        return { run: question.run, plan: planCatchUp(active, question.run, s.today) };
      },
      check: (b, a, r) => afterCatchUp(b, a, r as MissedAnswered),
    },
    {
      label: "Workout tab: change today to the workout missed, Just Today",
      enabled: s => missedPick(s, true)?.question.buttons[1].answer === "justToday",
      run: async s => {
        const { question, day } = missedPick(s, true)!;
        const active = activeOf(s)!;
        const answer = await answering(pressStartingWith("Just Today"), () => askMissedPick(question));
        if (answer !== "justToday") return null;
        await dismissMissed({ programId: active.id, from: question.run.from });
        await putPick(s, active, active, day);
        return { run: question.run, plan: planCatchUp(active, question.run, s.today), picked: day };
      },
      check: (before, after, r) => {
        const answered = r as MissedAnswered;
        if (!answered?.picked) return [];
        const issues: string[] = [];
        const shown = workoutTab(after).shows;
        if (!sameDay(shown, { name: answered.picked.label, dayId: answered.picked.dayId, programId: activeOf(after)!.id })) issues.push(`Just Today: today shows ${say(shown)}, not ${answered.picked.label}`);
        if (JSON.stringify(before.programs) !== JSON.stringify(after.programs)) issues.push("Just Today changed a program");
        if (missedCardOf(after)) issues.push("after Just Today, the card for workouts missed is still there");
        return issues;
      },
    },
    ...[0, 1].map((button): Step => ({
      label: `Workout tab: change today to another workout, ${button === 0 ? "making the ones missed rest days" : "keeping the ones missed"}`,
      enabled: s => !!missedPick(s, false),
      run: async s => {
        const { question, day } = missedPick(s, false)!;
        const active = activeOf(s)!;
        const answer = await answering(pressStartingWith(question.buttons[button].label), () => askMissedPick(question));
        if (answer !== question.buttons[button].answer) return null;
        if (answer === "restDays") await makeMissedRestDays(active.id);
        else await dismissMissed({ programId: active.id, from: question.run.from });
        await putPick(s, active, active, day);
        return { run: question.run, plan: planCatchUp(active, question.run, s.today), picked: day };
      },
      check: (before, after, r) => {
        const answered = r as MissedAnswered;
        if (!answered?.picked) return [];
        const picked = { name: answered.picked.label, dayId: answered.picked.dayId, programId: activeOf(after)!.id };
        const issues = button === 0 ? afterMissedRestDays(before, after, answered, picked) : [];
        if (button === 1) {
          if (!sameDay(workoutTab(after).shows, picked)) issues.push(`Keep Them Missed: today shows ${say(workoutTab(after).shows)}, not ${picked.name}`);
          if (JSON.stringify(before.programs) !== JSON.stringify(after.programs)) issues.push("Keep Them Missed changed a program");
          if (missedCardOf(after)) issues.push("after Keep Them Missed, the card for workouts missed is still there");
        }
        return issues;
      },
    })),
  ];
}

type MarkOff = { date: string; outcome: RestDayOutcome | "rest pick" };

/** Not training on `date`, from the Workout tab's Rest pick or a strip row. */
async function markOff(s: Snap, date: string, button: string, fromWorkoutTab: boolean): Promise<MarkOff> {
  const active = activeOf(s)!;
  // The Workout tab's Rest on a day already off only needs the Rest pick.
  if (fromWorkoutTab && isDateSkipped(active, date)) {
    await setJSON(WORKOUT_DAY_OVERRIDE_KEY, { date, workoutName: "Rest" });
    return { date, outcome: "rest pick" };
  }
  const outcome = await answering(pressStartingWith(button), () => applyRestDay(active.id, date, "ask"));
  return { date, outcome };
}

/** Make Rest Day empties the day and moves nothing; Move to Tomorrow empties it,
 *  puts its workout on the next day, and moves the finish only when it had no
 *  rest day to absorb it (CLAUDE.md, utils/skippedDates.ts). */
function afterMarkingOff(before: Snap, after: Snap, { date, outcome }: MarkOff): string[] {
  if (outcome === null || outcome === "rest pick") return [];
  const issues: string[] = [];
  const was = activeOf(before)!;
  const now = activeOf(after);
  const shownOnDate = planOn(after, date);
  if (shownOnDate) issues.push(`${date} still shows ${say(shownOnDate)} after ${outcome === "skip" ? "Make Rest Day" : "Move to Tomorrow"}`);
  const finishWas = finishOf(was);
  const finishNow = finishOf(now);
  if (outcome === "skip" || outcome === "moved") {
    if (finishNow !== finishWas) issues.push(`${outcome === "skip" ? "Make Rest Day" : "a move a rest day absorbed"} moved the finish from ${finishWas} to ${finishNow}`);
  }
  // (A day already past the finish, on a program left running, moves nothing.)
  // A day later, or later still past days after the old finish whose own
  // workouts had moved on: the last workout lands past them.
  if (outcome === "extended" && finishWas && date <= finishWas) {
    let expected = addDaysYMD(finishWas, 1);
    while (now && (now.pushedDates ?? []).includes(expected)) expected = addDaysYMD(expected, 1);
    if (finishNow !== expected) issues.push(`a move with no rest day to absorb it should finish later, on ${expected}; finishes ${finishNow}`);
  }
  if (outcome === "moved" || outcome === "extended") {
    // The next day, or the first after it that isn't marked off: a day whose
    // own workout was already moved on stays empty, and the move lands past it.
    let next = addDaysYMD(date, 1);
    while (now && isDateSkipped(now, next) && next <= addDaysYMD(date, 7)) next = addDaysYMD(next, 1);
    // What moves is the day's slot, a Change Workout Day pick with it; a
    // custom workout's pick doesn't go (pickAfterMove), so the slot moves as
    // the program has it.
    const pick = before.override?.date === date ? before.override : null;
    const moved = pick && !pick.dayId ? dayOf(getWorkoutForDate(was, date)) : planOn(before, date);
    const there = planOn(after, next);
    // A pick dated that day (one an earlier move carried there) shows instead,
    // by design: a pick overrides the plan for its day.
    const pickedThere = after.override?.date === next;
    if (!pickedThere && !sameDay(moved, there)) issues.push(`moved ${say(moved)} on from ${date}, but ${next} shows ${say(there)}`);
  }
  return issues;
}

// Home's week strip: the row for yesterday, today or tomorrow, when it's in
// this week's strip and tapping it does something.

const ROWS: [string, number][] = [["yesterday", -1], ["today", 0], ["tomorrow", 1]];
const rowFor = (s: Snap, offset: number) => {
  if (!activeOf(s)) return null;
  const date = addDaysYMD(s.today, offset);
  return homeStrip(s).days.find(d => d.dateYMD === date && d.editable) ?? null;
};

/** Undoing a mark puts every day back as planned, and the finish with it. */
function roundTrip(before: Snap, after: Snap): string[] {
  const was = activeOf(before);
  const now = activeOf(after);
  if (!was || !now) return [];
  const from = addDaysYMD(before.today, -7);
  const diff = firstDifference(planWindow(was, from, 35), planWindow(now, from, 35));
  const issues: string[] = [];
  if (diff) issues.push(`the plan isn't back as it was: ${diff}`);
  if (finishOf(was) !== finishOf(now)) issues.push(`the finish isn't back: was ${finishOf(was)}, now ${finishOf(now)}`);
  return issues;
}

const stripSteps: Step[] = ROWS.flatMap(([name, offset]): Step[] => [
  {
    label: `Home: tap ${name}'s row, Make Rest Day`,
    enabled: s => { const r = rowFor(s, offset); return !!r && !r.isSkipped; },
    run: s => markOff(s, addDaysYMD(s.today, offset), "Make Rest Day", false),
    check: (b, a, r) => afterMarkingOff(b, a, r as MarkOff),
  },
  ...(offset >= 0 ? [{
    label: `Home: tap ${name}'s row, Move to the next day`,
    enabled: (s: Snap) => { const r = rowFor(s, offset); return !!r && !r.isSkipped; },
    run: (s: Snap) => markOff(s, addDaysYMD(s.today, offset), "Move to", false),
    check: (b: Snap, a: Snap, r: unknown) => afterMarkingOff(b, a, r as MarkOff),
  }] : []),
  {
    label: `Home: tap ${name}'s crossed-out row to put it back`,
    enabled: s => !!rowFor(s, offset)?.isSkipped,
    run: async s => clearRestDay(activeOf(s)!.id, addDaysYMD(s.today, offset)),
    check: (_b, after, _r) => {
      const date = addDaysYMD(_b.today, offset);
      return activeOf(after) && isDateSkipped(activeOf(after)!, date) ? [`${date} is still marked off after putting it back`] : [];
    },
  },
  {
    label: `Home: tap ${name}'s row, Make Rest Day, then put it back`,
    enabled: s => { const r = rowFor(s, offset); return !!r && !r.isSkipped; },
    run: async s => {
      const date = addDaysYMD(s.today, offset);
      const r = await markOff(s, date, "Make Rest Day", false);
      if (r.outcome) await clearRestDay(activeOf(s)!.id, date);
      return r;
    },
    check: roundTrip,
  },
  ...(offset >= 0 ? [{
    label: `Home: tap ${name}'s row, Move to the next day, then put it back`,
    enabled: (s: Snap) => { const r = rowFor(s, offset); return !!r && !r.isSkipped; },
    run: async (s: Snap) => {
      const date = addDaysYMD(s.today, offset);
      const r = await markOff(s, date, "Move to", false);
      if (r.outcome) await clearRestDay(activeOf(s)!.id, date);
      return r;
    },
    check: (b: Snap, a: Snap) => {
      const issues = roundTrip(b, a);
      // A pick carried with the move comes back with its day. A custom
      // workout's on the day moved went with the move, and with it the
      // custom workout, begun and not started: a slot put back is the
      // program's (pickAfterUndoMove).
      const customMoved = b.override?.custom && b.override.date === addDaysYMD(b.today, offset);
      if (!customMoved && JSON.stringify(b.override) !== JSON.stringify(a.override)) issues.push(`today's pick isn't back: was ${JSON.stringify(b.override)}, now ${JSON.stringify(a.override)}`);
      return issues;
    },
  }] : []),
]);

// My Programs.

const todayStored = () => formatStoredDate(new Date());

/** A new length on the program being run moves its end and nothing it has
 *  done: the week it's in, today's workout and every session's dot stay, and
 *  it's never shorter than the week it's in. */
function lengthChanged(before: Snap, after: Snap): string[] {
  const was = activeOf(before)!;
  const now = activeOf(after);
  if (!now || now.id !== was.id) return [`changing ${was.name}'s length took it out of the active slot`];
  const issues: string[] = [];
  if (now.totalWeeks < minTotalWeeks(was)) issues.push(`${now.name} went to ${now.totalWeeks} weeks, shorter than week ${minTotalWeeks(was)} it's in`);
  // The week the run has reached, which changing its length never moves. Read
  // past the cap: past its plan's last day (a move with no rest day to take
  // it, a Set Workout Date there, or 1am the day after) it shows its last
  // week, and made longer, the week it has really reached.
  const reached = (p: SavedProgram) => getCurrentWeek({ ...p, totalWeeks: Number.MAX_SAFE_INTEGER });
  if (reached(now) !== reached(was)) issues.push(`changing its length moved the week from ${reached(was)} to ${reached(now)}`);
  const [shownBefore, shownAfter] = [workoutTab(before).shows, workoutTab(after).shows];
  if (!workoutTab(after).completed && !sameDay(shownBefore, shownAfter)) issues.push(`changing its length changed today from ${say(shownBefore)} to ${say(shownAfter)}`);
  const [was_, now_] = [cards(before), cards(after)];
  for (const w of after.history) {
    if (now_.numberById[w.id] !== was_.numberById[w.id]) {
      issues.push(`changing its length moved ${w.workoutName} on ${w.date} from dot ${was_.numberById[w.id]} to ${now_.numberById[w.id]}`);
    }
  }
  return issues;
}

/** A finished program carried on: the active program again, two weeks longer,
 *  every session where it was, and the days since it ended not read as
 *  missed on its page (they're held). */
function carriedOn(before: Snap, after: Snap, id: string): string[] {
  const was = programOf(before, id)!;
  const now = programOf(after, id)!;
  const issues: string[] = [];
  if (now.status !== "active" || activeOf(after)?.id !== id) issues.push(`${now.name} wasn't carried on: it's ${now.status}`);
  if (now.totalWeeks !== was.totalWeeks + 2) issues.push(`${now.name} is ${now.totalWeeks} weeks, not the ${was.totalWeeks + 2} asked for`);
  if (runFinishedOn(now, after.history, after.today)) issues.push(`carried on two weeks longer, ${now.name} has already finished`);
  const [was_, now_] = [cards(before), cards(after)];
  for (const w of after.history.filter(x => x.programId === id)) {
    if (now_.numberById[w.id] !== was_.numberById[w.id]) {
      issues.push(`carrying it on moved ${w.workoutName} on ${w.date} from dot ${was_.numberById[w.id]} to ${now_.numberById[w.id]}`);
    }
  }
  // It ended on the day it was completed, or with a session of its own after.
  const done = parseStoredDate(was.completedDate);
  const ended = after.history
    .filter(w => w.programId === id)
    .reduce((m, w) => (w.date > m ? w.date : m), done ? toYMD(done) : after.today);
  const missed = buildProgramHistory(now, after.history, after.today).weeks
    .flatMap(w => w.days)
    .filter(d => d.ymd > ended && d.ymd < after.today && d.state === "missed");
  if (missed.length > 0) issues.push(`carried on, ${missed.map(d => d.ymd).join(", ")} read as missed: the days after it ended`);
  // Finished while held, it carries on where the hold began, in the week it
  // was in on that day: the days held aren't its own. Read at the length it's
  // carried on at: at the old one a week can only read up to its last, so one
  // that ran its whole length before the hold (its start moved back by a
  // session logged before it) read its last week, where it carries on in the
  // next (found by the solo flows, 2026-11-21).
  const doneOn = done ? toYMD(done) : null;
  const heldThrough = doneOn && ended === doneOn ? was.holds?.find(h => h.from < h.to && h.from <= doneOn && doneOn < h.to) : undefined;
  if (heldThrough) {
    const ran: SavedProgram = {
      ...was, totalWeeks: now.totalWeeks, status: "active", completedDate: undefined,
      holds: was.holds?.filter(h => h.to <= heldThrough.from),
    };
    const heldIn = getCurrentWeek(ran, new Date(`${heldThrough.from}T12:00:00`));
    if (getCurrentWeek(now) !== heldIn) issues.push(`finished while held from ${heldThrough.from}, in week ${heldIn}, it carried on in week ${getCurrentWeek(now)}`);
  }
  return issues;
}

/** My Programs' Make Active Program with `start` picked (makeActive): the one
 *  running replaced today, today's pick gone with it. */
async function makeActiveFrom(pid: string, start: string): Promise<string> {
  const { programs } = activateProgram(await readPrograms(), pid, todayStored(), await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []), storedStart(start));
  await writePrograms(programs);
  await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
  return start;
}

/** The active program, as My Programs offers it: none once its run has run
 *  out (its last day gone by, or its last session done), since opening the
 *  page ends it (completeIfFinished) before any of its actions are there. */
const offered = (s: Snap): SavedProgram | null => {
  const active = activeOf(s);
  return active && !runFinishedOn(active, s.history, s.today) ? active : null;
};

/** How many straight working sets a program's exercise has. */
const straightSets = (e: Parameters<typeof normaliseSets>[0]) => normaliseSets(e).filter(x => x.type === "working" && !x.drop).length;

/** The start step's coming Monday: tomorrow on a Sunday. */
const comingMonday = (s: Snap) =>
  startOptions(s.calendarDay, s.history).find(o => o.key === "monday")?.ymd ?? addDaysYMD(s.calendarDay, 1);

const programSteps: Step[] = [
  // Make Active Program, starting on the first day its start step offers
  // (utils/programStart.ts): today, or tomorrow once a workout's logged today.
  ...[A, B].map((pid): Step => ({
    label: `My Programs: make ${NAMES[pid]} active`,
    enabled: s => { const p = programOf(s, pid); return !!p && p.status !== "active" && !p.archivedAt; },
    changes: { otherPrograms: true },
    run: async s => makeActiveFrom(pid, earliestStart(s.calendarDay, s.history)),
    check: (before, after, start) => {
      const issues = startsAsPicked(before, after, pid, start as string);
      const p = programOf(after, pid)!;
      const first = dayOf(getWorkoutForDate(p, after.calendarDay));
      const expected = p.cyclePattern[0] === "Rest" ? null : { name: p.cyclePattern[0], dayId: dayIdAt(p, 0), programId: p.id };
      if (start === after.calendarDay && after.today === after.calendarDay && !workoutTab(after).completed && !sameDay(first, expected)) {
        issues.push(`a fresh run starts on day 1 (${say(expected)}); today shows ${say(first)}`);
      }
      return issues;
    },
  })),
  // Its start put off to the coming Monday (user request, 2026-11-16: "the
  // coming monday or week after monday etc."), the days until then rest.
  ...[A, B].map((pid): Step => ({
    label: `My Programs: make ${NAMES[pid]} active from the coming Monday`,
    enabled: s => { const p = programOf(s, pid); return !!p && p.status !== "active" && !p.archivedAt; },
    changes: { otherPrograms: true },
    run: async s => makeActiveFrom(pid, comingMonday(s)),
    check: (before, after, start) => startsAsPicked(before, after, pid, start as string),
  })),
  {
    // Change Start Date, before it's begun: the Monday after.
    label: "My Programs: change the active program's start to the Monday after",
    enabled: s => !!startsLater(activeOf(s), s.calendarDay),
    run: async s => {
      const active = activeOf(s)!;
      const to = startOptions(s.calendarDay, s.history).find(o => o.key === "mondayAfter")!.ymd;
      await writePrograms((await readPrograms()).map(p => (p.id === active.id ? normalizeDriftDates(withStartDate(p, to)) : p)));
      return { id: active.id, to };
    },
    check: (before, after, result) => {
      const { id, to } = result as { id: string; to: string };
      return startsAsPicked(before, after, id, to);
    },
  },
  {
    label: "My Programs: make the active program inactive",
    enabled: s => !!offered(s),
    run: async s => {
      await writePrograms(deactivateProgram(await readPrograms(), activeOf(s)!.id, await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, [])));
      await dropRunPick();
    },
  },
  {
    label: "My Programs: mark the active program complete",
    // Not offered before the day it's set to start (utils/programStart.ts).
    enabled: s => !!offered(s) && !startsLater(activeOf(s), s.calendarDay),
    run: async s => {
      await writePrograms(completeProgram(await readPrograms(), activeOf(s)!.id, todayStored()).programs);
      await dropRunPick();
    },
  },
  {
    label: "My Programs: pause the active program",
    enabled: s => !!offered(s) && !activeOf(s)!.pausedAt && !startsLater(activeOf(s), s.calendarDay),
    run: async s => {
      // handlePauseProgram: held from the day the Workout tab is on.
      const active = activeOf(s)!;
      await writePrograms(pauseProgram(await readPrograms(), active.id, getEffectiveToday(active, s.history), s.history));
      await dropRunPick();
    },
    check: (before, after) => {
      const was = activeOf(before)!;
      const now = activeOf(after)!;
      const issues: string[] = [];
      if (getCurrentWeek(now) !== getCurrentWeek(was)) issues.push(`pausing moved the week from ${getCurrentWeek(was)} to ${getCurrentWeek(now)}`);
      // Days before the hold keep what they showed: history and the strip must
      // not rewrite themselves (utils/workout.ts resolveDayIndex).
      const from = addDaysYMD(now.pausedAt!, -14);
      const diff = firstDifference(planWindow(was, from, 14), planWindow(now, from, 14));
      if (diff) issues.push(`pausing rewrote a day before the hold: ${diff}`);
      // A custom workout begun stays through it: it was never the program's.
      if (workoutTab(after).shows && !workoutTab(after).completed && !onCustom(after)) issues.push(`paused, the Workout tab still shows ${say(workoutTab(after).shows)} today`);
      return issues;
    },
  },
  ...["Today", "Carry on"].map((choice): Step => ({
    label: `My Programs: resume, ${choice === "Today" ? "picking up today" : "carrying on where I left off"}`,
    enabled: s => !!activeOf(s)?.pausedAt,
    run: s => answering(pressStartingWith(choice), () => resumeWithPrompt(activeOf(s)!.id)),
    check: (before, after, result) => {
      if (result === null) return [];
      const was = activeOf(before)!;
      const now = activeOf(after)!;
      const issues: string[] = [];
      if (now.pausedAt) issues.push("still on hold after resuming");
      // The app opening again straight after must leave it running: a resume
      // the same day as the week-idle auto-pause left nothing to count from,
      // and it held itself again every time the app opened (user report,
      // 2026-10-13).
      if (idleDays(now, after.history.map(w => w.date)) >= AUTO_PAUSE_AFTER_DAYS) {
        issues.push(`resumed, it would hold itself again the next time the app opened (${idleDays(now, after.history.map(w => w.date))} idle days)`);
      }
      // The weeks didn't count during the hold, so it picks up in the week the
      // hold began in, on the program's timeline as it is now (a session logged
      // from the Journal meanwhile can have moved its start back).
      // A hold from tomorrow (after today's workout, holdStartsOn) resumed
      // today never began: it carries on from today.
      const heldFrom = was.pausedAt! > before.today ? before.today : was.pausedAt!;
      const [y, m, d] = heldFrom.split("-").map(Number);
      const heldIn = getCurrentWeek({ ...was, pausedAt: undefined }, new Date(y, m - 1, d));
      if (getCurrentWeek(now) !== heldIn) issues.push(`resuming put it in week ${getCurrentWeek(now)}; the hold began in week ${heldIn}`);
      return issues;
    },
  })),
  // Set Workout Date: "today is day N" on the active program.
  ...[0, 1, 2].map((index): Step => ({
    label: `My Programs: Set Workout Date, today is day ${index + 1}`,
    enabled: s => {
      const active = offered(s);
      return !!active && !active.pausedAt && !startsLater(active, s.calendarDay) && !!active.cyclePattern[index] && active.cyclePattern[index] !== "Rest";
    },
    run: async s => {
      const active = activeOf(s)!;
      const today = getEffectiveToday(active, s.history);
      const realigned = setWorkoutDay(active, index, today);
      if (!realigned) return null;
      await writePrograms((await readPrograms()).map(p => (p.id === active.id ? realigned : p)));
      await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      return realigned;
    },
    check: (before, after, realigned) => {
      if (!realigned) return [];
      const was = activeOf(before)!;
      const active = activeOf(after)!;
      const issues: string[] = [];
      const want = { name: active.cyclePattern[index], dayId: dayIdAt(active, index), programId: active.id };
      const shown = workoutTab(after).shows;
      if (!workoutTab(after).completed && !sameDay(shown, want)) issues.push(`set today to ${say(want)}; the Workout tab shows ${say(shown)}`);
      // A reset from today: no move from today on survives; the ones before
      // stay, and every day before today reads as it did (user priority,
      // 2026-11-16: nothing done should change the history).
      const today = getEffectiveToday(was, before.history);
      const later = [...(active.pushedDates ?? []), ...(active.pulledDates ?? [])].filter(d => d >= today);
      if (later.length) issues.push(`moves from today on survived the reset: ${JSON.stringify(later)}`);
      // Back on plan: it finishes on the plan's last day, or today when the
      // moves before had carried the run past that (programFinishDate).
      const start = parseStoredDate(active.startDate);
      const planned = start ? addDaysYMD(toYMD(start), active.totalWeeks * 7 - 1) : null;
      const onPlan = planned && planned < today ? today : planned;
      if (finishOf(active) !== onPlan) issues.push(`setting today's day finishes it on ${finishOf(active)}, not back on plan on ${onPlan}`);
      const from = addDaysYMD(today, -21);
      const diff = firstDifference(planWindow(was, from, 21), planWindow(active, from, 21));
      if (diff) issues.push(`setting today's day re-labelled a day before it: ${diff}`);
      return issues;
    },
  })),
  {
    // The builder's Update on the program being run (new-program.tsx doUpdate):
    // the mid-run edit that re-dates the cycle under any moves, here its last
    // day turned into a workout, or back into a rest day.
    label: "Program builder: edit the active program, its last day a workout (or a rest day again)",
    // From My Programs, which ends a run that has run out as it opens.
    enabled: s => !!offered(s),
    run: async s => {
      const active = activeOf(s)!;
      const last = active.cyclePattern.length - 1;
      const toRest = active.cyclePattern[last] !== "Rest";
      const cyclePattern = active.cyclePattern.map((n, i) => (i === last ? (toRest ? "Rest" : "Arms") : n));
      const workouts = Object.fromEntries(Object.entries(active.workouts).filter(([key]) => !key.startsWith(`${last}:`)));
      if (!toRest) workouts[`${last}:Arms`] = [exercise("x_curl", "Curl")];
      await saveDayEdit(s, active, { ...active, cyclePattern, workouts, trainingDays: cyclePattern.filter(n => n !== "Rest").length });
      return active.id;
    },
    check: (before, after, id) => daysGoneByKept(before, after, id as string),
  },
  // More changes of the days of the program being run (user request,
  // 2026-12-03): none of them rewrites a day gone by (daysGoneByKept).
  {
    label: "Program builder: the active program's first training day made a rest day",
    enabled: s => {
      const active = offered(s);
      return !!active && active.cyclePattern.filter(n => n !== "Rest").length >= 2;
    },
    run: async s => {
      const active = activeOf(s)!;
      const at = active.cyclePattern.findIndex(n => n !== "Rest");
      const cyclePattern = active.cyclePattern.map((n, i) => (i === at ? "Rest" : n));
      const workouts = Object.fromEntries(Object.entries(active.workouts).filter(([key]) => !key.startsWith(`${at}:`)));
      await saveDayEdit(s, active, { ...active, cyclePattern, workouts, trainingDays: cyclePattern.filter(n => n !== "Rest").length });
      return active.id;
    },
    check: (before, after, id) => daysGoneByKept(before, after, id as string),
  },
  {
    label: "Program builder: the active program's first two days swapped",
    enabled: s => {
      const active = offered(s);
      return !!active && active.cyclePattern.length >= 2 && active.cyclePattern[0] !== active.cyclePattern[1];
    },
    run: async s => {
      const active = activeOf(s)!;
      // The builder's drag of a day (reorderCycleSlots).
      const moved = reorderCycleSlots(0, 1, {
        cyclePattern: active.cyclePattern,
        isTrainingDay: active.cyclePattern.map(n => n !== "Rest"),
        dayIds: normalizeDayIds(active.dayIds, active.cyclePattern.length),
        workouts: active.workouts,
      });
      await saveDayEdit(s, active, { ...active, cyclePattern: moved.cyclePattern, dayIds: moved.dayIds, workouts: moved.workouts });
      return active.id;
    },
    check: (before, after, id) => daysGoneByKept(before, after, id as string),
  },
  {
    label: "Program builder: the active program's cycle a day longer",
    enabled: s => !!offered(s),
    run: async s => {
      const active = activeOf(s)!;
      const dayIds = normalizeDayIds(active.dayIds, active.cyclePattern.length);
      await saveDayEdit(s, active, {
        ...active, cycleDays: active.cycleDays + 1, cyclePattern: [...active.cyclePattern, "Rest"],
        dayIds: [...dayIds, `day_${Date.now()}_${nextId++}`],
      });
      return active.id;
    },
    check: (before, after, id) => daysGoneByKept(before, after, id as string),
  },
  {
    // Target Effort in an exercise's ··· sheet and two drop sets made on
    // its card (utils/setMarks.ts; user decisions, 2026-11-26, phase 3): RPE
    // 8 on the active program's first exercise, then twice the card's Add
    // Set and the new set's number tapped 1 → W → F → D, as the builder
    // makes a drop set since its ··· menu's Add Drop Set went (user request,
    // 2026-12-23), saved as doUpdate saves an edit. The program keeps its
    // days and dates, the day's exercise reads them all back, and a session
    // logged from it in the Journal keeps both drop sets as drop sets
    // (utils/logWorkout.ts).
    label: "Program builder: an effort target and two drop sets on the active program's first exercise",
    enabled: s => !!offered(s) && Object.values(activeOf(s)?.workouts ?? {}).some(list => list.some(e => !e.isIsometric && straightSets(e) >= 1)),
    run: async s => {
      const active = activeOf(s)!;
      const [key, list] = Object.entries(active.workouts).find(([, l]) => l.some(e => !e.isIsometric && straightSets(e) >= 1))!;
      const at = list.findIndex(e => !e.isIsometric && straightSets(e) >= 1);
      const target = list[at];
      // Two drop sets on an exercise with none, however many a run before
      // left: Add Set puts the new set before the drop sets it ends with, and
      // three taps on its number make it one.
      const dropMade = (sets: ProgramSet[]) => {
        let idx = sets.length;
        while (idx > 0 && isDropSet(sets[idx - 1])) idx--;
        return [0, 1, 2].reduce(out => withBadgeTapped(out, idx, { drops: true, hold: false }), withStraightSetAdded(sets));
      };
      const sets = dropMade(dropMade(withEffortTarget(withoutDropSets(normaliseSets(target)), 8)));
      const edited: SavedProgram = { ...active, workouts: { ...active.workouts, [key]: list.map((e, i) => (i === at ? { ...e, sets } : e)) } };
      const today = getEffectiveToday(active, s.history);
      await writePrograms((await readPrograms()).map(x => (x.id === active.id ? marksAfterEdit(x, edited, today) : x)));
      return { programId: active.id, key, exerciseId: target.id };
    },
    check: (before, after, result) => {
      const { programId, key, exerciseId } = result as { programId: string; key: string; exerciseId: string };
      const issues: string[] = [];
      const was = before.programs.find(x => x.id === programId);
      const now = after.programs.find(x => x.id === programId);
      if (!now) return ["the program edited is gone"];
      const sets = normaliseSets(now.workouts[key]?.find(e => e.id === exerciseId) ?? { id: "", name: "", sets: [] });
      // A set to failure takes no target (utils/setMarks.ts): an exercise
      // whose straight sets are all to failure has none.
      const targetable = sets.some(x => x.type === "working" && !x.drop && !isFailureSet(x));
      if (effortTargetOf(sets) !== (targetable ? 8 : null) || dropSetCount(sets) !== 2) issues.push(`its exercise saved as ${JSON.stringify(sets)}`);
      if (was && (was.startDate !== now.startDate || JSON.stringify(was.cyclePattern) !== JSON.stringify(now.cyclePattern))) {
        issues.push("setting an effort target and drop sets moved the program's days");
      }
      const logged = loggedExercises(logExercisesFor(now.workouts[key] ?? []), true);
      const loggedSets = logged.find(e => (now.workouts[key] ?? []).find(x => x.id === exerciseId)?.name === e.name)?.sets ?? [];
      const loggedDrops = loggedSets.filter(x => x.drop).length;
      if (loggedDrops !== 2) issues.push(`a session logged from it in the Journal kept ${loggedDrops} of its 2 drop sets`);
      return issues;
    },
  },
  {
    // A set to failure (utils/setMarks.ts; user picks, 2026-12-09, the
    // Failure Sets canvas, B and T1, F before D): taps on the number of an
    // exercise's last straight set, 1 → W → F, on a hold too, saved as
    // doUpdate saves an edit. The program keeps its days and dates
    // and the exercise its one target; the set saves to failure with no RPE;
    // and the Workout tab's row for it is the one row whose tick asks for its
    // effort with Log Effort off (toFailureAt), a drop set added before it in
    // the session never moving it.
    label: "Program builder: a set to failure by taps on its number, the Workout tab asking for it",
    enabled: s => !!offered(s) && Object.values(activeOf(s)?.workouts ?? {}).some(list => list.some(e => straightSets(e) >= 1)),
    run: async s => {
      const active = activeOf(s)!;
      const [key, list] = Object.entries(active.workouts).find(([, l]) => l.some(e => straightSets(e) >= 1))!;
      const at = list.findIndex(e => straightSets(e) >= 1);
      const target = list[at];
      // None to failure to start with, whatever a run before left.
      let sets = normaliseSets(target).map(x => { const { failure: _failure, ...rest } = x; return rest; });
      const targetBefore = effortTargetOf(sets);
      const idx = sets.map(x => x.type === "working" && !x.drop).lastIndexOf(true);
      const opts = { drops: true, hold: !!target.isIsometric };
      let taps = 0;
      const others = JSON.stringify(sets.filter((_, i) => i !== idx));
      while (!isFailureSet(sets[idx]) && taps < 5) { sets = withBadgeTapped(sets, idx, opts); taps++; }
      const edited: SavedProgram = { ...active, workouts: { ...active.workouts, [key]: list.map((e, i) => (i === at ? { ...e, sets } : e)) } };
      const today = getEffectiveToday(active, s.history);
      await writePrograms((await readPrograms()).map(x => (x.id === active.id ? marksAfterEdit(x, edited, today) : x)));
      return { programId: active.id, key, exerciseId: target.id, taps, expectedTaps: 2, targetBefore, idx, others };
    },
    check: (before, after, result) => {
      const { programId, key, exerciseId, taps, expectedTaps, targetBefore, idx, others } = result as {
        programId: string; key: string; exerciseId: string; taps: number; expectedTaps: number; targetBefore: number | null | "varies";
        idx: number; others: string;
      };
      const issues: string[] = [];
      const was = before.programs.find(x => x.id === programId);
      const now = after.programs.find(x => x.id === programId);
      if (!now) return ["the program edited is gone"];
      if (taps !== expectedTaps) issues.push(`a set took ${taps} taps on its number to be to failure, not ${expectedTaps}`);
      const sets = normaliseSets(now.workouts[key]?.find(e => e.id === exerciseId) ?? { id: "", name: "", sets: [] });
      const failing = sets.filter(isFailureSet);
      if (failing.length !== 1) issues.push(`its exercise saved with ${failing.length} sets to failure: ${JSON.stringify(sets)}`);
      if (failing.some(x => x.rpe !== undefined)) issues.push("a set to failure saved with an RPE beside it");
      if (JSON.stringify(sets.filter((_, i) => i !== idx)) !== others) issues.push("making one set to failure changed the exercise's other sets");
      // Its target is the other straight sets' (none when there's none).
      const targetable = sets.some(x => x.type === "working" && !x.drop && !isFailureSet(x));
      if (typeof targetBefore === "number" && effortTargetOf(sets) !== (targetable ? targetBefore : null)) {
        issues.push(`the exercise's target went from ${targetBefore} to ${effortTargetOf(sets)}`);
      }
      if (was && (was.startDate !== now.startDate || JSON.stringify(was.cyclePattern) !== JSON.stringify(now.cyclePattern))) {
        issues.push("making a set to failure moved the program's days");
      }
      // The session's working rows as the program starts them, then with a
      // drop set added in the session before the set to failure.
      const working = sets.filter(x => x.type === "working").map(x => ({ drop: x.drop }));
      const place = sets.filter(x => x.type === "working").findIndex(isFailureSet);
      const asks = working.map((_, i) => toFailureAt(sets, working, i));
      if (asks.filter(Boolean).length !== 1 || !asks[place]) issues.push(`the Workout tab's rows ask for effort at ${asks.join()}`);
      const withDrop = [...working.slice(0, place), { drop: true }, ...working.slice(place)];
      if (!toFailureAt(sets, withDrop, place + 1) || toFailureAt(sets, withDrop, place)) {
        issues.push("a drop set added in the session before the set to failure moved it");
      }
      return issues;
    },
  },
  // The builder's TOTAL WEEKS on the program being run (user request,
  // 2026-11-05: extend or shorten it mid-run or at its end): saved as doUpdate
  // saves it, never shorter than the week it's in (withTotalWeeks).
  ...[1, -1].map((delta): Step => ({
    label: `Program builder: the active program a week ${delta > 0 ? "longer" : "shorter"}`,
    enabled: s => !!offered(s),
    run: async s => {
      const active = activeOf(s)!;
      const today = getEffectiveToday(active, s.history);
      await writePrograms((await readPrograms()).map(p => (p.id === active.id
        ? marksAfterEdit(p, withTotalWeeks(p, p.totalWeeks + delta), today)
        : p)));
    },
    check: lengthChanged,
  })),
  {
    // More weeks on a finished program carries it on (user decision,
    // 2026-11-05): the builder's Carry On (confirmCarryOn), two weeks longer.
    label: "Program builder: a finished program two weeks longer, carried on",
    enabled: s => s.programs.some(p => p.status === "completed" && !p.archivedAt),
    changes: { otherPrograms: true },
    run: async s => {
      const target = s.programs.find(p => p.status === "completed" && !p.archivedAt)!;
      const { programs: carried } = carryOnProgram(
        await readPrograms(), target.id, p => marksAfterEdit(p, { ...p, totalWeeks: p.totalWeeks + 2 }, toYMD(new Date())),
        await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []), toYMD(new Date()),
      );
      await writePrograms(carried);
      await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      return target.id;
    },
    check: (before, after, id) => carriedOn(before, after, id as string),
  },
  ...[A, B].flatMap((pid): Step[] => [
    {
      label: `My Programs: archive ${NAMES[pid]}`,
      enabled: s => { const p = programOf(s, pid); return !!p && p.status !== "active" && !p.archivedAt; },
      changes: { otherPrograms: true },
      run: async () => writePrograms(archiveProgram(await readPrograms(), pid)),
    },
    {
      label: `My Programs: restore ${NAMES[pid]}`,
      enabled: s => !!programOf(s, pid)?.archivedAt,
      changes: { otherPrograms: true },
      run: async () => writePrograms(restoreProgram(await readPrograms(), pid)),
    },
    {
      // Remove → Delete (app/programs.tsx handleRemoveProgram), offered on a
      // program that isn't the active one, or from the archive: its name onto
      // its sessions, its tombstone, then the program gone. Today can be a
      // day of it, picked on Change Workout Day: that pick goes with it, the
      // day the active program's own (2026-12-23: it read as the day's name
      // with nothing in it).
      label: `My Programs: delete ${NAMES[pid]}`,
      enabled: s => { const p = programOf(s, pid); return !!p && p.status !== "active"; },
      changes: { otherPrograms: true, history: true, names: true },
      run: async s => {
        const p = programOf(s, pid)!;
        await keepDeletedProgramName(p);
        await noteDeleted("programs", [p]);
        await writePrograms((await readPrograms()).filter(x => x.id !== pid));
        return pid;
      },
      check: (before, after) => {
        const issues: string[] = [];
        const shown = workoutTab(after).shows;
        if (shown?.programId === pid) issues.push(`deleted, ${NAMES[pid]} is still on the Workout tab: ${say(shown)}`);
        // A day picked from it reads as no pick: the active program's own day.
        if (before.override?.date === before.today && before.override.programId === pid && !heldCustom(after) && !workoutTab(after).completed) {
          const own = dayOf(resolveWorkoutForDate(activeOf(after), null, after.today, after.programs));
          if (!sameDay(shown, own)) issues.push(`its day was picked for today; deleted, the Workout tab shows ${say(shown)}, not today's own ${say(own)}`);
        }
        for (const w of after.history) {
          if (w.programId === pid && w.programName !== NAMES[pid]) issues.push(`deleted, its session ${w.id} lost its name (${w.programName ?? "none"})`);
        }
        return issues;
      },
    },
  ]),
  {
    // From Saved Workouts (user request, 2026-11-21; utils/reuseDays.ts):
    // Setup as it opens (seven days, three of them training), every saved
    // workout ticked in turn (toggleSource), Next (canonicalizeWorkouts), and
    // Create Program saving it, not active. A new program: the others as they
    // were.
    label: "Program builder: a new program from the saved workouts",
    enabled: s => s.saved.length > 0,
    run: async s => {
      let cycle: BuilderCycle = {
        cyclePattern: Array(7).fill(""), isTrainingDay: [true, true, true, false, false, false, false],
        dayIds: normalizeDayIds(undefined, 7), workouts: {},
      };
      const ticked = newestFirst(s.saved);
      for (const w of ticked) {
        const at = openDayFor(cycle);
        if (at === null) break;
        cycle = withSourceOnDay(cycle, at, savedSource(w), `pex_${Date.now()}_${nextId++}`);
      }
      // And the first one's + (user request, 2026-11-21: the same workout
      // twice a week): another copy on the next open day.
      const again = openDayFor(cycle);
      if (again !== null) cycle = withSourceOnDay(cycle, again, savedSource(ticked[0]), `pex_${Date.now()}_${nextId++}`);
      const program: SavedProgram = {
        id: `prog_saved_${nextId++}`, name: "From Saved", totalWeeks: 4, currentWeek: 0, status: "created",
        startDate: formatStoredDate(new Date()), trainingDays: cycle.isTrainingDay.filter(Boolean).length,
        cycleDays: cycle.cyclePattern.length,
        cyclePattern: cycle.cyclePattern.map((n, i) => (cycle.isTrainingDay[i] ? n.trim() || "Workout" : "Rest")),
        dayIds: normalizeDayIds(cycle.dayIds, cycle.cyclePattern.length),
        workouts: canonicalizeWorkouts(cycle.workouts, cycle.cyclePattern, cycle.isTrainingDay),
      };
      await writePrograms([...(await readPrograms()), program]);
      return { id: program.id, ticked };
    },
    check: (_b, after, result) => {
      const { id, ticked } = result as { id: string; ticked: SavedWorkout[] };
      const p = programOf(after, id);
      if (!p) return ["the program built from saved workouts wasn't saved"];
      const issues: string[] = [];
      const isTraining = p.cyclePattern.map(n => n !== "Rest");
      const cycle: BuilderCycle = { cyclePattern: p.cyclePattern, isTrainingDay: isTraining, dayIds: p.dayIds ?? [], workouts: p.workouts };
      for (const w of ticked) {
        if (!p.cyclePattern.some((_, i) => isTraining[i] && dayStillHolds(cycle, i, savedSource(w)))) issues.push(`${w.name} isn't on a day of the program as it was saved`);
      }
      // The first one twice, each day a copy of its own (the ids and
      // supersets below).
      const onDays = daysHolding(cycle, savedSource(ticked[0])).length;
      if (onDays !== 2) issues.push(`${ticked[0].name}, put on another day with its +, is on ${onDays} days, not 2`);
      // A week stays a week: the first days training, one each and the second
      // copy (and the three Setup opens with), the rest after them resting.
      const training = Math.max(3, ticked.length + 1);
      const want = Array.from({ length: 7 }, (_, i) => i < training);
      if (JSON.stringify(isTraining) !== JSON.stringify(want)) {
        issues.push(`${ticked.length} saved workouts made the cycle ${p.cyclePattern.join(" / ")}, not ${training} on and ${7 - training} off`);
      }
      // Copies: the program's own ids, and no superset shared by two days.
      const all = Object.values(p.workouts).flat();
      if (new Set(all.map(e => e.id)).size !== all.length) issues.push("two of the program's exercises share an id");
      if (all.some(e => e.id.startsWith("sw_"))) issues.push("the program took a saved workout's own ids");
      const owner = new Map<string, string>();
      for (const [day, list] of Object.entries(p.workouts)) {
        for (const e of list) {
          if (!e.supersetId) continue;
          if (owner.has(e.supersetId) && owner.get(e.supersetId) !== day) issues.push(`two days share the superset ${e.supersetId}`);
          owner.set(e.supersetId, day);
        }
      }
      return issues;
    },
  },
  {
    // From Other Programs (user request, 2026-11-22; utils/reuseDays.ts):
    // Setup as it opens, every day of one of your programs with something on
    // it ticked in turn (toggleSource), the first again with its +, Next and
    // Create Program, not active. Each copy is that day as it is there,
    // numbers and all, its ids and supersets its own; the program it came
    // from, active or not, as it was.
    label: "Program builder: a new program from another program's days",
    enabled: s => reusablePrograms(s.programs).length > 0,
    run: async s => {
      const offered = reusablePrograms(s.programs);
      const from = offered[nextId % offered.length];
      let cycle: BuilderCycle = {
        cyclePattern: Array(7).fill(""), isTrainingDay: [true, true, true, false, false, false, false],
        dayIds: normalizeDayIds(undefined, 7), workouts: {},
      };
      const ticked: DaySource[] = [];
      for (const d of programSources(from)) {
        const at = openDayFor(cycle);
        if (at === null) break;
        cycle = withSourceOnDay(cycle, at, d, `pex_${Date.now()}_${nextId++}`);
        ticked.push(d);
      }
      const again = openDayFor(cycle);
      if (again !== null) cycle = withSourceOnDay(cycle, again, ticked[0], `pex_${Date.now()}_${nextId++}`);
      const program: SavedProgram = {
        id: `prog_reuse_${nextId++}`, name: `From ${from.name}`, totalWeeks: 4, currentWeek: 0, status: "created",
        startDate: formatStoredDate(new Date()), trainingDays: cycle.isTrainingDay.filter(Boolean).length,
        cycleDays: cycle.cyclePattern.length,
        cyclePattern: cycle.cyclePattern.map((n, i) => (cycle.isTrainingDay[i] ? n.trim() || "Workout" : "Rest")),
        dayIds: normalizeDayIds(cycle.dayIds, cycle.cyclePattern.length),
        workouts: canonicalizeWorkouts(cycle.workouts, cycle.cyclePattern, cycle.isTrainingDay),
      };
      await writePrograms([...(await readPrograms()), program]);
      return { id: program.id, fromId: from.id, ticked, twice: again !== null };
    },
    check: (before, after, result) => {
      const { id, fromId, ticked, twice } = result as { id: string; fromId: string; ticked: DaySource[]; twice: boolean };
      const p = programOf(after, id);
      if (!p) return ["the program built from another program's days wasn't saved"];
      const issues: string[] = [];
      const source = programOf(before, fromId);
      if (JSON.stringify(programOf(after, fromId)) !== JSON.stringify(source)) issues.push(`copying its days changed ${source?.name}`);
      const isTraining = p.cyclePattern.map(n => n !== "Rest");
      const cycle: BuilderCycle = { cyclePattern: p.cyclePattern, isTrainingDay: isTraining, dayIds: p.dayIds ?? [], workouts: p.workouts };
      // What's kept of an exercise, read off the stored program itself, not
      // off programSources (whose own slip would pass on both sides).
      const asStored = (list: SavedProgram["workouts"][string]) =>
        JSON.stringify(list.map(e => [e.name, e.customId ?? null, normaliseSets(e), e.isIsometric === true, e.restSeconds ?? null, e.programNotes ?? ""]));
      for (const d of ticked) {
        const days = daysHolding(cycle, d);
        if (days.length === 0) {
          issues.push(`${d.name} isn't on a day of the new program as it is in ${source?.name}`);
          continue;
        }
        // As it is there: nothing an untick would have to ask about.
        if (changedDays(cycle, d).length > 0) issues.push(`${d.name} came without its numbers or notes as they are in ${source?.name}`);
        if (source && d.from.kind === "program") {
          const theirDay = dayExercises(source.workouts, d.from.index, source.cyclePattern[d.from.index] ?? "");
          for (const i of days) {
            if (asStored(dayExercises(p.workouts, i, p.cyclePattern[i])) !== asStored(theirDay)) {
              issues.push(`day ${i + 1} isn't ${d.name} as ${source.name} has it: its sets, reps, weights, holds, rest or notes differ`);
            }
          }
        }
      }
      if (twice) {
        const onDays = daysHolding(cycle, ticked[0]).length;
        if (onDays < 2) issues.push(`${ticked[0].name}, put on another day with its +, is on ${onDays} day`);
      }
      // Copies: the new program's own ids and supersets, none of the source's.
      const all = Object.values(p.workouts).flat();
      const theirs = Object.values(source?.workouts ?? {}).flat();
      if (new Set(all.map(e => e.id)).size !== all.length) issues.push("two of the new program's exercises share an id");
      const theirIds = new Set(theirs.map(e => e.id));
      if (all.some(e => theirIds.has(e.id))) issues.push(`the new program took ${source?.name}'s exercise ids`);
      const theirSupersets = new Set(theirs.flatMap(e => (e.supersetId ? [e.supersetId] : [])));
      if (all.some(e => e.supersetId && theirSupersets.has(e.supersetId))) issues.push(`the new program shares a superset with ${source?.name}`);
      return issues;
    },
  },
];

// The Journal.

const journalSteps: Step[] = [
  {
    label: "Journal: log yesterday's planned workout",
    enabled: s => {
      const active = activeOf(s);
      const y = addDaysYMD(s.today, -1);
      return !!active && !!getWorkoutForDate(active, y) && !s.history.some(w => w.date === y);
    },
    changes: { history: true },
    run: async s => {
      const active = activeOf(s)!;
      const y = addDaysYMD(s.today, -1);
      const planned = getWorkoutForDate(active, y)!;
      await logFromJournal(y, { name: planned.name, programId: active.id, dayId: planned.dayId });
    },
    check: (_b, a) => endedWhenFinished(a),
  },
  {
    // Log Workout's Superset With (utils/logWorkout.ts; user request,
    // 2026-11-15): yesterday's planned day opened as the page opens it, its
    // first two exercises paired on the first one's card, the sets typed in,
    // and saved. The session keeps the superset; the program's days don't get
    // it (it's the log's alone, like a swap).
    label: "Journal: log yesterday's planned workout, its first two exercises supersetted",
    enabled: s => {
      const active = activeOf(s);
      const y = addDaysYMD(s.today, -1);
      const planned = active ? getWorkoutForDate(active, y) : null;
      return !!planned && planned.exercises.length >= 2 && !s.history.some(w => w.date === y);
    },
    changes: { history: true },
    run: async s => {
      const active = activeOf(s)!;
      const y = addDaysYMD(s.today, -1);
      const planned = getWorkoutForDate(active, y)!;
      const days = JSON.stringify(active.workouts);
      const opened = joinSuperset(logExercisesFor(planned.exercises), 0, 1);
      const typed = opened.map(e => ({ ...e, sets: e.sets.map(x => ({ ...x, weight: "60", reps: "8", done: true })) }));
      const w = await logFromJournal(y, { name: planned.name, programId: active.id, dayId: planned.dayId }, loggedExercises(typed, true));
      return { w, programId: active.id, days };
    },
    check: (_b, after, result) => {
      const { w, programId, days } = result as { w: CompletedWorkout; programId: string; days: string };
      const issues = endedWhenFinished(after);
      const saved = after.history.find(x => x.id === w.id);
      if (JSON.stringify(supersetRuns(saved?.exercises ?? [])) !== "[[0,1]]") {
        issues.push(`the Journal's log saved its superset as ${JSON.stringify(saved?.exercises.map(e => e.supersetId ?? null))}`);
      }
      const program = after.programs.find(p => p.id === programId);
      if (program && JSON.stringify(program.workouts) !== days) issues.push("a superset made in Log Workout changed the program's days");
      return issues;
    },
  },
  {
    // Log Workout's exercise sheet (user requests, 2026-12-23: the Workout
    // tab's pop-up on its ···, with a logged workout's Rate): yesterday's
    // planned day opened as the page opens it, its numbers typed in, then on
    // its first exercise's sheet + Warm-up, + Drop Set, a straight set taken
    // out of the middle when it has three, the last straight set rated 8 and
    // the drop set Failure, and saved. The session has each change on that
    // exercise alone, by the set it was made on; no set's page id is saved;
    // the program's days are untouched.
    label: "Journal: log yesterday's planned workout, its first exercise changed and rated in its sheet",
    enabled: s => {
      const active = activeOf(s);
      const y = addDaysYMD(s.today, -1);
      const planned = active ? getWorkoutForDate(active, y) : null;
      return !!active && !!planned && planned.exercises.length > 0 && !planned.exercises[0].isIsometric
        && takesSessionOn(active, y) && !s.history.some(w => w.date === y);
    },
    changes: { history: true },
    run: async s => {
      const active = activeOf(s)!;
      const y = addDaysYMD(s.today, -1);
      const planned = getWorkoutForDate(active, y)!;
      const days = JSON.stringify(active.workouts);
      // Each set its own numbers, so the check can tell which went where.
      let n = 0;
      const typed = logExercisesFor(planned.exercises).map(e => ({
        ...e, sets: e.sets.map(x => ({ ...x, weight: String(40 + 5 * n++), reps: "8", done: true })),
      }));
      const first = typed[0];
      let sets = withLogSetAdded(first.sets, "warmup");
      sets = withLogSetAdded(sets, "drop");
      const straight = sets.filter(x => x.type === "working" && !x.drop);
      const takenOut = straight.length >= 3 ? straight[1] : null;
      if (takenOut) sets = withoutLogSet(sets, logSetKeys(sets)[sets.indexOf(takenOut)]);
      const lastStraight = sets.filter(x => x.type === "working" && !x.drop).at(-1)!;
      sets = withLogSetRated(sets, logSetKeys(sets)[sets.indexOf(lastStraight)], { rpe: 8 });
      sets = withLogSetRated(sets, logSetKeys(sets).at(-1)!, { failure: true });
      const cards = [{ ...first, sets }, ...typed.slice(1)];
      const w = await logFromJournal(y, { name: planned.name, programId: active.id, dayId: planned.dayId }, loggedExercises(cards, true));
      return {
        w, programId: active.id, days,
        want: sets.map(x => [x.type, x.weight, x.drop ?? false, x.rpe ?? null, x.failure ?? false]),
        others: loggedExercises(typed.slice(1), true),
        takenOut: takenOut?.weight ?? null,
      };
    },
    check: (_b, after, result) => {
      const { w, programId, days, want, others, takenOut } = result as {
        w: CompletedWorkout; programId: string; days: string; want: unknown[]; others: CompletedExercise[]; takenOut: string | null;
      };
      const issues = endedWhenFinished(after);
      const saved = after.history.find(x => x.id === w.id);
      if (!saved) return [...issues, "the log changed in its sheet wasn't saved"];
      const got = saved.exercises[0]?.sets.map(x => [x.type, x.weight, x.drop ?? false, x.rpe ?? null, x.failure ?? false]);
      if (JSON.stringify(got) !== JSON.stringify(want)) issues.push(`its first exercise saved as ${JSON.stringify(got)}, changed in its sheet to ${JSON.stringify(want)}`);
      const kinds = (saved.exercises[0]?.sets ?? []).map(x => x.type);
      if (kinds.lastIndexOf("warmup") > kinds.indexOf("working") && kinds.includes("working")) issues.push("the warm-up added in its sheet was saved after a working set");
      if (takenOut && saved.exercises[0]?.sets.some(x => x.weight === takenOut)) issues.push(`the set taken out (${takenOut}) was saved`);
      if (saved.exercises.some(e => e.sets.some(x => "id" in x))) issues.push("a set's page id was saved");
      if (JSON.stringify(saved.exercises.slice(1)) !== JSON.stringify(others)) issues.push("the sheet on the first exercise changed another one");
      const program = after.programs.find(p => p.id === programId);
      if (program && JSON.stringify(program.workouts) !== days) issues.push("a change in Log Workout's sheet changed the program's days");
      return issues;
    },
  },
  {
    // A set's number tapped in Log Workout's sheet (user request,
    // 2026-12-23): yesterday's planned day opened, two working sets added to
    // its first exercise in its sheet and every set typed in, then its first
    // straight set a tap can make a warm-up (utils/setMarks.ts tapKindAt: not
    // one a drop set after it drops from) tapped to one where it stands, and
    // its last tapped twice to a drop set (utils/logWorkout.ts
    // withLogSetTapped). Saved as tapped, in place, every number kept and no
    // page id or target with it; while it was open each set read the
    // program's target of its kind and number, as the Workout tab reads them
    // (programSetsForRows); the other exercises as typed, the program's days
    // untouched.
    label: "Journal: log yesterday's planned workout, set numbers tapped in its sheet",
    enabled: s => {
      const active = activeOf(s);
      const y = addDaysYMD(s.today, -1);
      const first = active ? getWorkoutForDate(active, y)?.exercises[0] : undefined;
      return !!active && !!first && !first.isIsometric && takesSessionOn(active, y) && !s.history.some(w => w.date === y);
    },
    changes: { history: true },
    run: async s => {
      const active = activeOf(s)!;
      const y = addDaysYMD(s.today, -1);
      const planned = getWorkoutForDate(active, y)!;
      const days = JSON.stringify(active.workouts);
      let n = 0;
      const opened = logExercisesFor(planned.exercises);
      // + Working twice in the first exercise's sheet.
      const added = opened.map((e, i) => (i === 0 ? { ...e, sets: withLogSetAdded(withLogSetAdded(e.sets, "working"), "working") } : e));
      const typed = added.map(e => ({
        ...e, sets: e.sets.map(x => ({ ...x, weight: String(40 + 5 * n++), reps: "8", done: true })),
      }));
      const card = typed[0];
      const opts = { drops: true, hold: false };
      const toWarmUp = (list: typeof card.sets) => list.filter((x, i) => x.type === "working" && !x.drop && tapKindAt(list, i, opts) === "warmup");
      const one = toWarmUp(card.sets)[0]?.id ?? "";
      let sets = withLogSetTapped(card.sets, one, opts);
      const last = toWarmUp(sets).at(-1)?.id ?? "";
      sets = withLogSetTapped(withLogSetTapped(sets, last, opts), last, opts);
      const targetsRead = JSON.stringify(logTargetsOf(sets)) === JSON.stringify(programSetsForRows(normaliseSets(planned.exercises[0]), sets));
      const w = await logFromJournal(y, { name: planned.name, programId: active.id, dayId: planned.dayId }, loggedExercises([{ ...card, sets }, ...typed.slice(1)], true));
      const at = (id: string) => card.sets.findIndex(x => x.id === id);
      return {
        w, days, programId: active.id, targetsRead, oneAt: at(one), lastAt: at(last),
        want: sets.map(x => [x.type, x.weight, x.reps, x.drop ?? false, x.rpe ?? null]),
        others: loggedExercises(typed.slice(1), true),
      };
    },
    check: (_b, after, result) => {
      const { w, days, programId, targetsRead, oneAt, lastAt, want, others } = result as {
        w: CompletedWorkout; days: string; programId: string; targetsRead: boolean; oneAt: number; lastAt: number; want: unknown[]; others: CompletedExercise[];
      };
      const issues = endedWhenFinished(after);
      const saved = after.history.find(x => x.id === w.id);
      if (!saved) return [...issues, "the log with its numbers tapped wasn't saved"];
      const sets = saved.exercises[0]?.sets ?? [];
      const got = sets.map(x => [x.type, x.weight, x.reps, x.drop ?? false, x.rpe ?? null]);
      if (JSON.stringify(got) !== JSON.stringify(want)) issues.push(`its first exercise saved as ${JSON.stringify(got)}, tapped to ${JSON.stringify(want)}`);
      if (oneAt < 0 || lastAt < 0) issues.push("the log had no set a tap could make a warm-up, with two added");
      if (oneAt >= 0 && sets[oneAt]?.type !== "warmup") issues.push("the set tapped to a warm-up wasn't saved as one where it stood");
      if (lastAt >= 0 && !sets[lastAt]?.drop) issues.push("the set tapped to a drop set wasn't saved as one where it stood");
      if (!targetsRead) issues.push("a set tapped in Log Workout read another kind's or number's target");
      if (saved.exercises.some(e => e.sets.some(x => "id" in x || "programSet" in x))) issues.push("a set's page id or target was saved");
      if (JSON.stringify(saved.exercises.slice(1)) !== JSON.stringify(others)) issues.push("a tap on the first exercise changed another one");
      const medals = repPrSetsOfWorkout(saved, after.history)[0] ?? [];
      if (medals[oneAt] || medals[lastAt]) issues.push("a set tapped to a warm-up or a drop set wore a rep PR's medal");
      const program = after.programs.find(p => p.id === programId);
      if (program && JSON.stringify(program.workouts) !== days) issues.push("a tap in Log Workout's sheet changed the program's days");
      return issues;
    },
  },
  {
    label: "Journal: log day 1 on a date ten days ago",
    enabled: s => {
      const active = activeOf(s);
      return !!active && programDays(active).length > 0 && !s.history.some(w => w.date === addDaysYMD(s.today, -10));
    },
    changes: { history: true },
    run: async s => {
      const active = activeOf(s)!;
      const day = programDays(active)[0];
      await logFromJournal(addDaysYMD(s.today, -10), { name: day.label, programId: active.id, dayId: day.dayId });
    },
    check: (b, a) => {
      const issues = endedWhenFinished(a);
      // Set to start later, it keeps the start it was given
      // (programsAfterPastLog): moved back, it had run its length by today.
      const was = activeOf(b)!;
      const now = programOf(a, was.id);
      const starts = startsLater(was, b.calendarDay);
      if (starts && now && runStartYMD(now) !== starts) issues.push(`${was.name}, set to start ${starts}, now starts ${runStartYMD(now)}`);
      return issues;
    },
  },
  {
    // Log Workout's Workout Options (user request, 2026-12-20): yesterday's
    // planned day opened, then Change Workout Day to another of the program's
    // days, which is opened as the page opens a day (logExercisesOfDay) and
    // logged. The session is that day's, by its id, with its exercises.
    label: "Journal: open yesterday's planned workout, change it to another day with Workout Options, and log that",
    enabled: s => {
      const active = activeOf(s);
      const y = addDaysYMD(s.today, -1);
      const planned = active ? getWorkoutForDate(active, y) : null;
      return !!active && !!planned && takesSessionOn(active, y) && !s.history.some(w => w.date === y)
        && programDays(active).some(d => d.dayId !== planned.dayId && (planForDay(active, d.dayId)?.length ?? 0) > 0);
    },
    changes: { history: true },
    run: async s => {
      const active = activeOf(s)!;
      const y = addDaysYMD(s.today, -1);
      const planned = getWorkoutForDate(active, y)!;
      const opened: LogDay = { workoutName: planned.name, programId: active.id, dayId: planned.dayId ?? "", addToProgramId: "" };
      const other = programDays(active).find(d => d.dayId !== planned.dayId && (planForDay(active, d.dayId)?.length ?? 0) > 0)!;
      const picked: LogDay = { workoutName: other.label, programId: other.programId, dayId: other.dayId, addToProgramId: "" };
      const cards = logExercisesOfDay({ day: picked }, s.programs);
      const typed = cards.map(e => ({ ...e, sets: e.sets.map(x => ({ ...x, weight: "50", reps: "10", done: true })) }));
      const w = await logFromJournal(y, { name: picked.workoutName, programId: active.id, dayId: picked.dayId }, loggedExercises(typed, true));
      return { w, plan: planForDay(active, other.dayId) ?? [], dayId: other.dayId, same: sameLogDay(opened, picked) };
    },
    check: (_b, after, result) => {
      const { w, plan, dayId, same } = result as { w: CompletedWorkout; plan: { id: string; name: string }[]; dayId: string; same: boolean };
      const issues = endedWhenFinished(after);
      if (same) issues.push("another day picked read as the day it was on");
      const saved = after.history.find(x => x.id === w.id);
      if (!saved) return [...issues, "the day changed to wasn't logged"];
      if (saved.dayId !== dayId) issues.push(`logged as day ${saved.dayId ?? "none"}, picked ${dayId}`);
      const got = saved.exercises.map(e => [e.name, e.programExerciseId ?? null]);
      const want = plan.map(p => [p.name, p.id]);
      if (JSON.stringify(got) !== JSON.stringify(want)) issues.push(`the day changed to opened with ${JSON.stringify(got)}, its program has ${JSON.stringify(want)}`);
      return issues;
    },
  },
  {
    // Workout Options' Custom Workout on Log Workout, a saved one: its
    // exercises copied as the Workout tab begins it, none of them a
    // program's, and the session tied to it (CompletedWorkout.savedId), so
    // its Last done and its Previous numbers read it.
    label: "Journal: log a saved workout on a date two days ago, put in the day's place with Workout Options",
    enabled: s => s.saved.length > 0 && !s.history.some(w => w.date === addDaysYMD(s.today, -2)),
    changes: { history: true },
    run: async s => {
      const d = addDaysYMD(s.today, -2);
      const from = newestFirst(s.saved)[0];
      const day: LogDay = { workoutName: from.name, programId: "", dayId: "", addToProgramId: "", savedId: from.id };
      const cards: LogExercise[] = logExercisesOfDay({ day, saved: from.exercises }, s.programs);
      const typed = cards.map(e => ({ ...e, sets: e.sets.map(x => ({ ...x, weight: "60", reps: "8", done: true })) }));
      const w = await logFromJournal(d, { name: from.name, programId: "", savedId: from.id }, loggedExercises(typed, true));
      return { w, from, cards };
    },
    check: (before, after, result) => {
      const { w, from, cards } = result as { w: CompletedWorkout; from: SavedWorkout; cards: LogExercise[] };
      const issues = endedWhenFinished(after);
      const saved = after.history.find(x => x.id === w.id);
      if (!saved) return [...issues, `${from.name} wasn't logged`];
      if (saved.savedId !== from.id) issues.push(`logged from ${from.name}, the session is tied to ${saved.savedId ?? "nothing"}`);
      if (JSON.stringify(saved.exercises.map(e => e.name)) !== JSON.stringify(from.exercises.map(e => e.name))) {
        issues.push(`logged from ${from.name}, its exercises are ${saved.exercises.map(e => e.name).join(", ")}`);
      }
      if (saved.exercises.some(e => e.programExerciseId)) issues.push("a saved workout logged from the Journal says its exercises are a program's");
      if (cards.some((c, i) => c.sets.length !== normaliseSets(from.exercises[i]).length)) issues.push(`${from.name} opened with other set rows than it was saved with`);
      if (JSON.stringify(supersetRuns(saved.exercises)) !== JSON.stringify(supersetRuns(from.exercises))) issues.push(`${from.name}'s supersets weren't logged as saved`);
      if (JSON.stringify(before.saved) !== JSON.stringify(after.saved)) issues.push("logging a saved workout changed the saved workouts");
      const now = after.saved.find(x => x.id === from.id);
      const last = now ? lastDoneOn(now, after.history) : null;
      if (!last || last < saved.date) issues.push(`logged ${from.name} on ${saved.date}, its Last done is ${last ?? "never"}`);
      // Opened again on a later day, its Previous numbers are this session's.
      const prev = buildPrevSetsLookup(after.history, addDaysYMD(saved.date, 1), prevDayScopeFor({ name: from.name, savedId: from.id }, null));
      const first = saved.exercises[0];
      if (first && first.sets.some(x => x.type === "working") && !prev({ name: first.name, customId: first.customId })?.working.some(h => h.startsWith("60×"))) {
        issues.push(`opened again after ${saved.date}, ${from.name}'s ${first.name} doesn't read its numbers from it`);
      }
      return issues;
    },
  },
  {
    label: "Journal: log yesterday's planned workout, then delete it",
    enabled: s => {
      const active = activeOf(s);
      const y = addDaysYMD(s.today, -1);
      return !!active && !!getWorkoutForDate(active, y) && !s.history.some(w => w.date === y);
    },
    changes: { history: true },
    run: async s => {
      const active = activeOf(s)!;
      const y = addDaysYMD(s.today, -1);
      const planned = getWorkoutForDate(active, y)!;
      await deleteWorkout(await logFromJournal(y, { name: planned.name, programId: active.id, dayId: planned.dayId }));
    },
    check: backAsItWas,
  },
  {
    // A logged workout edited on its page (app/workout-detail.tsx, through its
    // own utils/loggedEdit.ts; user request, 2026-12-20: ··· on each card opens
    // the Workout tab's sheet). Its first exercise's: two working sets added,
    // the first of them taken out from the middle and the other typed in, its
    // first working set rated (a warm-up has no Rate); then the exercise
    // dropped last, and the tick, which writes that one session as it's stored
    // (changeSavedSession).
    label: "Journal: edit the newest workout's sets, rate one and move its exercise",
    enabled: s => !!editableOf(s),
    changes: { history: true, edits: editableOf },
    run: async s => {
      const w = editableOf(s)!;
      const opened = openExercises(w.exercises);
      const start = inUnit(opened, true);
      const asked = editChanged(start, opened, true);
      const [taken, typed] = [makeRowId(), makeRowId()];
      const first = start[0];
      const ratedId = first.sets.find(x => x.type === "working")?.id;
      let sets = withSetAdded(withSetAdded(first.sets, "working", taken), "working", typed);
      sets = withoutSetId(sets, taken).map(x => (x.id === typed ? { ...x, weight: "62.5", reps: "6" } : x.id === ratedId ? withEffort(x, { rpe: 9 }) : x));
      const edited = moveKeepingSupersets([{ ...first, sets }, ...start.slice(1)], 0, start.length - 1);
      const exercises = forHistory(savedEdit(edited, opened, true));
      const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
      await setJSON(WORKOUT_HISTORY_KEY, history.map(x => (x.id === w.id ? { ...x, exercises } : x)));
      return { w, asked };
    },
    check: (before, after, result) => {
      const { w, asked } = result as { w: CompletedWorkout; asked: boolean };
      const issues: string[] = [];
      if (asked) issues.push(`${w.workoutName} opened to be edited and left alone would ask about unsaved changes`);
      const saved = after.history.find(x => x.id === w.id);
      if (!saved) return [...issues, `${w.workoutName} on ${w.date} went from the Journal as it was edited`];
      const others = (s: Snap) => JSON.stringify(s.history.filter(x => x.id !== w.id));
      if (others(before) !== others(after)) issues.push("editing a workout changed another one");
      if (JSON.stringify({ ...saved, exercises: [] }) !== JSON.stringify({ ...w, exercises: [] })) issues.push("editing a workout's sets changed something else about it");
      // Its first exercise last (its superset kept whole), the others as they
      // were, and every set with a number in it done.
      const [first, ...rest] = w.exercises;
      const ratedAt = first.sets.findIndex(x => x.type === "working");
      const sets: CompletedExercise["sets"] = [
        ...first.sets.map((x, i) => (i === ratedAt ? withEffort(x, { rpe: 9 }) : x)),
        { type: "working", weight: "62.5", reps: "6", done: true },
      ];
      const asSaved = moveKeepingSupersets([{ ...first, sets }, ...rest], 0, rest.length)
        .map(e => ({ ...e, sets: e.sets.map(x => ({ ...x, done: x.done || x.weight.trim() !== "" || x.reps.trim() !== "" })) }));
      const inOrder = (list: readonly CompletedExercise[]) => JSON.stringify(list.map(e => [e.name, e.programExerciseId ?? null, e.notes ?? null, e.sets.map(x => [x.type, x.weight, x.reps, x.done, x.rpe ?? null, !!x.drop, !!x.failure])]));
      if (inOrder(saved.exercises) !== inOrder(asSaved)) issues.push(`edited, ${w.workoutName} saved ${inOrder(saved.exercises)}, not ${inOrder(asSaved)}`);
      if (supersetRuns(saved.exercises).length !== supersetRuns(w.exercises).length) issues.push(`edited, ${w.workoutName} saved ${supersetRuns(saved.exercises).length} supersets, it had ${supersetRuns(w.exercises).length}`);
      if (saved.exercises.some(e => "key" in e || e.sets.some(x => "id" in x))) issues.push("the page's own ids were saved in the history");
      // Opened again, in either unit, there's nothing to save.
      const again = openExercises(saved.exercises);
      for (const isKg of [true, false]) {
        if (editChanged(inUnit(again, isKg), again, isKg)) issues.push(`edited and opened again in ${isKg ? "kg" : "lb"}, it has unsaved changes`);
      }
      return issues;
    },
  },
  {
    // A set's number tapped on a logged workout being edited, on its card or
    // in its sheet (utils/loggedEdit.ts withSetTapped; user request,
    // 2026-12-23): its first exercise's first straight set a tap can make a
    // warm-up (another left, and no drop set left with none before it to drop
    // from: utils/setMarks.ts tapKindAt), made one where it stands, and the
    // tick. Saved as that, its numbers kept and its effort gone, everything
    // else as it was; opened again, nothing to save.
    label: "Journal: edit the newest workout, a set's number tapped to a warm-up",
    enabled: s => {
      const w = editableOf(s);
      return !!w && tappableAt(w.exercises[0]) >= 0;
    },
    changes: { history: true, edits: editableOf },
    run: async s => {
      const w = editableOf(s)!;
      const opened = openExercises(w.exercises);
      const start = inUnit(opened, true);
      const first = start[0];
      const at = tappableAt(w.exercises[0]);
      const sets = withSetTapped(first.sets, first.sets[at].id, { drops: true, hold: !!first.isIsometric });
      const edited = [{ ...first, sets }, ...start.slice(1)];
      const asked = editChanged(edited, opened, true);
      const exercises = forHistory(savedEdit(edited, opened, true));
      const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
      await setJSON(WORKOUT_HISTORY_KEY, history.map(x => (x.id === w.id ? { ...x, exercises } : x)));
      return { w, at, asked };
    },
    check: (before, after, result) => {
      const { w, at, asked } = result as { w: CompletedWorkout; at: number; asked: boolean };
      const issues: string[] = [];
      if (!asked) issues.push("a set's number tapped left the edit with nothing to save");
      const saved = after.history.find(x => x.id === w.id);
      if (!saved) return [...issues, `${w.workoutName} on ${w.date} went from the Journal as a set's number was tapped`];
      const others = (s: Snap) => JSON.stringify(s.history.filter(x => x.id !== w.id));
      if (others(before) !== others(after)) issues.push("tapping a set's number changed another workout");
      const { rpe: _rpe, failure: _failure, drop: _drop, ...was } = w.exercises[0].sets[at];
      const done = (x: CompletedSet) => ({ ...x, done: x.done || x.weight.trim() !== "" || x.reps.trim() !== "" });
      const want = w.exercises[0].sets.map((x, i) => done(i === at ? { ...was, type: "warmup" as const } : x));
      if (JSON.stringify(saved.exercises[0].sets) !== JSON.stringify(want)) {
        issues.push(`its first exercise saved as ${JSON.stringify(saved.exercises[0].sets)}, not ${JSON.stringify(want)}`);
      }
      const rest = (list: readonly CompletedExercise[]) => JSON.stringify(list.slice(1).map(e => ({ ...e, sets: e.sets.map(done) })));
      if (rest(saved.exercises) !== rest(w.exercises)) issues.push("a tap on the first exercise changed another one");
      if (saved.exercises.some(e => "key" in e || e.sets.some(x => "id" in x))) issues.push("the page's own ids were saved in the history");
      const again = openExercises(saved.exercises);
      if (editChanged(inUnit(again, true), again, true)) issues.push("tapped, saved and opened again, it has unsaved changes");
      return issues;
    },
  },
  // workout-detail's Delete, from the Journal's list.
  ...([["newest", newestOf], ["oldest", oldestOf]] as const).map(([which, pick]): Step => ({
    label: `Journal: delete the ${which} workout`,
    enabled: s => !!pick(s),
    // As Delete & Redo: afterDeleting holds the programs to the one picked back up.
    changes: { history: true, otherPrograms: true },
    run: async s => {
      const target = pick(s)!;
      await deleteWorkout(target);
      return target;
    },
    check: (b, a, target) => afterDeleting(b, a, target as CompletedWorkout),
  })),
];

// Settings > Import & Export: another app's history in, and taken back out.

const HEVY_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Hevy's export of a morning session on each of `dates` ("YYYY-MM-DD"). */
function hevyExport(dates: string[]): string {
  const rows = [`"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"`];
  for (const date of dates) {
    const [y, m, d] = date.split("-").map(Number);
    const day = `${d} ${HEVY_MONTHS[m - 1]} ${y}`;
    for (const [i, kg] of [60, 80, 80].entries()) {
      rows.push(`"Push","${day}, 07:00","${day}, 07:50","","Bench Press (Barbell)",,"",${i},"${i === 0 ? "warmup" : "normal"}",${kg},8,,0,`);
    }
  }
  return rows.join("\n");
}

/** Import & Export's Choose CSV File, the review's matches as they come, and
 *  Import (app/import-export.tsx, app/import-review.tsx): what the import added.
 *  `every` is what each day already logged gets (All Days), Skip unless said;
 *  `intoProgram`, Your Program's All Workouts: Add All to Program (each of the
 *  file's workouts the active program could take on its suggested day). */
async function importFromHevy(s: Snap, dates: string[], every: DayChoice = "skip", intoProgram = false): Promise<ImportPlan> {
  const read = readWorkoutCsv(hevyExport(dates));
  if (!read.ok) throw new Error(`harness: the Hevy file didn't read: ${read.error}`);
  const active = activeOf(s);
  const toProgram = intoProgram && active
    ? { program: active, days: Object.fromEntries(programOffers(read.data, s.history, active).flatMap(o => (o.suggested ? [[o.key, o.suggested]] : []))) }
    : undefined;
  const choices: Record<string, ExerciseChoice> = {};
  for (const w of read.data.workouts) {
    for (const e of w.exercises) {
      const m = matchExerciseName(e.name);
      choices[e.name] = m.kind === "none" ? null : { name: m.name };
    }
  }
  const days = Object.fromEntries(clashingDays(read.data, s.history).map(c => [c.date, every]));
  const plan = planImport(read.data, { weightUnit: "kg", choices, history: s.history, days, ...(toProgram ? { intoProgram: toProgram } : {}) });
  await saveImport(plan, "hevy");
  return plan;
}

/** What Add All to Program would put where: each of the file's workouts the
 *  active program could take, by its day, on its suggested day. */
function programPicks(s: Snap): { date: string; dayId: string }[] {
  const read = readWorkoutCsv(hevyExport(importDays(s)));
  const active = activeOf(s);
  if (!read.ok || !active) return [];
  return programOffers(read.data, s.history, active).flatMap(o => (o.suggested ? [{ date: o.date, dayId: o.suggested }] : []));
}

/** An import into the active program put each workout it could take on its
 *  suggested day, a session of that day as Log Workout saves one (the
 *  program's page counting it), brought the rest in free, and left every
 *  session there was as it was. */
function afterImportingIntoProgram(before: Snap, after: Snap, plan: ImportPlan): string[] {
  const issues: string[] = [];
  const active = activeOf(before)!;
  const picks = programPicks(before);
  const added = after.history.filter(w => !before.history.some(b => b.id === w.id));
  for (const p of picks) {
    const w = added.find(x => x.date === p.date);
    // The day's name as the program had it on the date (a change of its days
    // since keeps the cycle before), else as it is now.
    const label = programDayNameOn(active, p.dayId, p.date) ?? null;
    if (!w) { issues.push(`nothing came in on ${p.date}, which Add All put in ${active.name}`); continue; }
    if (w.programId !== active.id || w.dayId !== p.dayId) issues.push(`the workout on ${p.date} went in ${w.programId || "no program"} (${w.dayId ?? "no day"}), not ${active.id} (${p.dayId})`);
    if (label && w.workoutName !== label) issues.push(`the workout on ${p.date} is called ${w.workoutName}, not its day's ${label}`);
    if (JSON.stringify(w.plan ?? null) !== JSON.stringify(planForDay(active, p.dayId) ?? null)) issues.push(`the workout on ${p.date} doesn't carry its day's plan`);
  }
  const picked = new Set(picks.map(p => p.date));
  for (const w of added) {
    if (!picked.has(w.date) && (w.programId !== "" || w.dayId !== undefined)) issues.push(`the workout on ${w.date}, not added to the program, went in one`);
  }
  if (plan.intoProgram !== picks.length) issues.push(`the plan put ${plan.intoProgram} in the program, Add All picked ${picks.length}`);
  for (const w of before.history) {
    if (!after.history.some(x => JSON.stringify(x) === JSON.stringify(w))) issues.push(`the import changed or took out ${w.workoutName} on ${w.date}`);
  }
  if (after.history.length !== before.history.length + plan.workouts.length) issues.push(`the history went from ${before.history.length} to ${after.history.length} sessions importing ${plan.workouts.length}`);
  const now = activeOf(after) ?? after.programs.find(p => p.id === active.id);
  if (now) {
    const counted = new Set(buildProgramHistory(now, after.history, after.today).weeks.flatMap(wk => wk.sessions.map(x => x.id)));
    for (const w of added.filter(x => x.programId === active.id)) {
      if (!counted.has(w.id)) issues.push(`${active.name}'s page doesn't count the workout imported into it on ${w.date}`);
    }
  }
  if (plan.workouts.length > 0 && after.imports[0]?.workouts.length !== plan.workouts.length) issues.push("the import isn't on record to undo");
  return issues;
}

/** An import with every day already logged chosen Replace took yours out of
 *  those days, put the file's in their places (a program's day still that
 *  program's), left every other day as it was, and keeps yours to put back. */
function afterReplacing(before: Snap, after: Snap, plan: ImportPlan): string[] {
  const issues: string[] = [];
  const gone = new Set(plan.replaced.map(w => w.id));
  for (const w of before.history) {
    const there = after.history.some(x => x.id === w.id);
    if (gone.has(w.id) && there) issues.push(`Replace left ${w.workoutName} on ${w.date} in`);
    if (!gone.has(w.id) && !there) issues.push(`the import took out ${w.workoutName} on ${w.date}, a day not chosen Replace`);
  }
  for (const w of plan.replaced) {
    if (!w.programId) continue;
    const into = after.history.find(x => x.date === w.date && x.programId === w.programId && x.dayId === w.dayId && !before.history.some(b => b.id === x.id));
    if (!into) issues.push(`replacing ${w.workoutName} on ${w.date} left its program day empty`);
    else if (into.workoutName !== w.workoutName) issues.push(`the session in ${w.workoutName}'s place on ${w.date} is called ${into.workoutName}`);
  }
  if (after.history.length !== before.history.length - plan.replaced.length + plan.workouts.length) {
    issues.push(`the history went from ${before.history.length} to ${after.history.length} sessions replacing ${plan.replaced.length} with ${plan.workouts.length}`);
  }
  const ids = (list: CompletedWorkout[]) => JSON.stringify(list.map(w => w.id).sort());
  if (plan.workouts.length > 0 && ids(after.imports[0]?.replaced ?? []) !== ids(plan.replaced)) {
    issues.push("the sessions it replaced aren't kept to put back");
  }
  return issues;
}

/** Days off Hevy for an import: today, yesterday and ten days ago. */
const importDays = (s: Snap) => [s.today, addDaysYMD(s.today, -1), addDaysYMD(s.today, -10)];

/** An import added a session on each day it had that Avenas hadn't logged,
 *  left every logged day as it was, and is on record to undo. It changed no
 *  program, but for taking off the hold the app put on by itself (`hold`, as
 *  it was before) when its workouts show training in the week before it
 *  (utils/programFinish.ts staleAutoHold; user report, 2026-11-30). */
function afterImporting(before: Snap, after: Snap, added: CompletedWorkout[], hold: AutoHold | null): string[] {
  const issues: string[] = [];
  const free = importDays(before).filter(d => !before.history.some(w => w.date === d));
  const addedDays = added.map(w => w.date).sort();
  if (JSON.stringify(addedDays) !== JSON.stringify([...free].sort())) issues.push(`the import added sessions on ${addedDays.join(", ") || "no day"}, not on the days with nothing logged: ${free.join(", ") || "none"}`);
  for (const w of before.history) {
    if (!after.history.some(x => JSON.stringify(x) === JSON.stringify(w))) issues.push(`the import changed or took out ${w.workoutName} on ${w.date}`);
  }
  for (const w of added) {
    if (w.programId !== "" || w.dayId !== undefined) issues.push(`an imported session (${w.date}) was put on a program`);
    if (w.exercises[0]?.name !== "Barbell Bench Press") issues.push(`an imported session's exercise came in as ${w.exercises[0]?.name}`);
  }
  if (after.history.length !== before.history.length + added.length) issues.push(`the history went from ${before.history.length} to ${after.history.length} sessions importing ${added.length}`);
  const held = before.programs.find(p => p.id === hold?.programId);
  const lifts = !!held && added.length > 0 && autoPauseWasStale(held, hold, after.dates);
  // Taken off as if never put on: the moves still owed a rest day, which the
  // search for one couldn't find in the hold, paired from the day it began
  // (utils/programFinish.ts withoutHold).
  const lifted = (p: SavedProgram) => repairMovesFrom({ ...p, pausedAt: undefined }, p.pausedAt!);
  const expected = lifts ? before.programs.map(p => (p.id === held!.id ? lifted(p) : p)) : before.programs;
  if (JSON.stringify(expected) !== JSON.stringify(after.programs)) {
    issues.push(lifts ? `the import left ${held!.name} on the hold it put itself on, which the import showed was a mistake` : "an import changed a program");
  }
  if (lifts && JSON.stringify(after.imports[0]?.liftedHold?.program) !== JSON.stringify(held)) issues.push("the hold the import took off isn't on record for its undo");
  if (added.length > 0 && after.imports[0]?.workouts.length !== added.length) issues.push("the import isn't on record to undo");
  if (added.length === 0 && after.imports.length !== before.imports.length) issues.push("an import that added nothing was put on record");
  return issues;
}

const importSteps: Step[] = [
  {
    label: "Import & Export: import a Hevy file (today, yesterday, ten days ago)",
    enabled: () => true,
    changes: { history: true },
    run: async s => {
      const hold = await readAutoPause();
      return { added: (await importFromHevy(s, importDays(s))).workouts, hold };
    },
    check: (b, a, r) => {
      const { added, hold } = r as { added: CompletedWorkout[]; hold: AutoHold | null };
      return afterImporting(b, a, added, hold);
    },
  },
  {
    // A day already logged chosen Replace (user decision, 2026-11-25).
    label: "Import & Export: import a Hevy file over the days logged (All Days: Replace)",
    enabled: s => importDays(s).some(d => s.history.some(w => w.date === d)),
    changes: { history: true, otherPrograms: true },
    run: s => importFromHevy(s, importDays(s), "replace"),
    check: (b, a, plan) => afterReplacing(b, a, plan as ImportPlan),
  },
  {
    // Into the active program (user request and decisions, 2026-11-30): Your
    // Program's All Workouts, Add All to Program. Undone by the undo below.
    label: "Import & Export: import a Hevy file into the active program (All Workouts: Add All to Program)",
    enabled: s => programPicks(s).length > 0,
    changes: { history: true },
    run: s => importFromHevy(s, importDays(s), "skip", true),
    check: (b, a, plan) => afterImportingIntoProgram(b, a, plan as ImportPlan),
  },
  {
    label: "Import & Export: undo the last import",
    enabled: s => s.imports.length > 0,
    changes: { history: true, otherPrograms: true },
    run: async s => {
      await undoImport(s.imports[0].at);
      return s.imports[0];
    },
    check: (before, after, record) => {
      const r = record as ImportRecord;
      const issues: string[] = [];
      const key = (w: { date: string; completedAt: string; workoutName: string }) => `${w.date}|${w.completedAt}|${w.workoutName}`;
      const imported = new Set(r.workouts.map(key));
      const kept = before.history.filter(w => !imported.has(key(w)));
      // What it replaced back, each a new copy of itself (utils/importStore.ts).
      const back = (r.replaced ?? []).map(w => broughtBack(w, r.at));
      if (JSON.stringify(after.history) !== JSON.stringify([...back, ...kept])) issues.push("undoing the import didn't take out exactly what it added and put back what it replaced");
      if (after.imports.some(x => x.at === r.at)) issues.push("the undone import is still on record");
      return issues;
    },
  },
  {
    label: "Import & Export: import a Hevy file, then undo it",
    enabled: () => true,
    changes: { history: true },
    run: async s => {
      const before = await loadImports();
      await importFromHevy(s, importDays(s));
      const after = await loadImports();
      if (after.length > before.length) await undoImport(after[0].at);
    },
    check: backAsItWas,
  },
];

export const STEPS: Step[] = [...clockSteps, ...workoutSteps, ...stripSteps, ...programSteps, ...journalSteps, ...importSteps];

/** Sequences always played out, step by step: the everyday ones worth pinning
 *  whatever the explorer happens to reach. */
export const STORIES: string[][] = [
  // Notes kept with their exercises (user report, 2026-12-21): Upper and Lower
  // a few times round, a note on each, one swapped or left undone each time.
  ["Workout tab: notes on today's exercises, one swapped or left undone, and log it",
    ...Array.from({ length: 3 }, () => [
      "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
      "Workout tab: notes on today's exercises, one swapped or left undone, and log it",
      "the next day comes (app opened at 10am)",
      "Workout tab: notes on today's exercises, one swapped or left undone, and log it",
    ]).flat()],
  // Saved workouts (user request, 2026-11-21): one saved from its + before
  // it's done, then finished, the summary offering no Save (user report: it
  // offered it again); begun again from the saved one the next day (saved as
  // it is: no Save), renamed (a change: Save is back, to update it), saved
  // over, then a program built from it.
  ["Workout tab: begin a custom workout and leave it", "Workout tab: save the custom workout begun (Keep Both, Save as New)",
    "Workout tab: log the custom workout begun, and save it from the summary", "the next day comes (app opened at 10am)",
    "Workout tab: begin a saved workout", "Workout tab: rename the custom workout begun",
    "Workout tab: save the custom workout begun (Replace, Update)", "Program builder: a new program from the saved workouts"],
  // Renamed between two sessions of it (user request, 2026-11-22: it split
  // in two on Progress, and read "Not done yet"): saved from its + and logged,
  // then saved from its summary and logged; each time renamed, begun again
  // under its new name, and logged. One day of Custom workouts each time, and
  // its Last done its newest.
  ["Workout tab: begin a custom workout and leave it", "Workout tab: save the custom workout begun (Keep Both, Save as New)",
    "Workout tab: log the custom workout begun", "the next day comes (app opened at 10am)", "Custom Workout: rename a saved workout",
    "Workout tab: begin a saved workout", "Workout tab: log the custom workout begun"],
  ["Workout tab: begin a custom workout and leave it", "Workout tab: log the custom workout begun, and save it from the summary",
    "Custom Workout: rename a saved workout", "the next day comes (app opened at 10am)", "Workout tab: begin a saved workout",
    "Workout tab: log the custom workout begun", "Custom Workout: rename a saved workout"],
  // Six of one name: Keep Both each time ("Arms 2"...), the sixth making
  // room; then one finished and saved from the summary, which makes room
  // again, and a program of the five.
  [...Array.from({ length: 6 }, () => ["Workout tab: begin a custom workout and leave it",
    "Workout tab: save the custom workout begun (Keep Both, Save as New)", "Workout tab: delete the custom workout begun"]).flat(),
    "Workout tab: begin a custom workout and leave it", "Workout tab: log the custom workout begun, and save it from the summary",
    "Program builder: a new program from the saved workouts", "Custom Workout: delete a saved workout"],
  // When a program starts (utils/programStart.ts; user request, 2026-11-16).
  // Trained today, then made active: it starts tomorrow, today's workout left
  // as the one it was.
  ["Workout tab: log today's workout", "My Programs: make Push Pull active", "the next day comes (app opened at 10am)",
    "Workout tab: log today's workout"],
  // Set to start the coming Monday: rest till then, day 1 on the day.
  ["My Programs: make Push Pull active from the coming Monday", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Workout tab: log today's workout"],
  // Put off a week more, and a week away from the app before it: it doesn't
  // hold itself for a week with nothing logged before it began.
  ["My Programs: make Push Pull active from the coming Monday", "My Programs: change the active program's start to the Monday after",
    "a week goes by without opening the app", "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)", "Workout tab: log today's workout"],
  // On hold, a session logged from before the run moves its start back: it's
  // then in the week it had reached by the hold, and can't be made shorter than
  // that (found by the walks, 2026-11-15: it read the week before, and a week
  // shorter put a session it had outside it).
  ["My Programs: pause the active program", "Journal: log day 1 on a date ten days ago",
    "Program builder: the active program a week shorter", "Program builder: the active program a week shorter"],
  // Not up to it two days running: moved, and moved again.
  ["Workout tab: change today to Rest, Move to Tomorrow", "the next day comes (app opened at 10am)",
    "Workout tab: change today to Rest, Move to Tomorrow", "the next day comes (app opened at 10am)",
    "Workout tab: log today's workout"],
  // Three days running.
  ["Workout tab: change today to Rest, Move to Tomorrow", "the next day comes (app opened at 10am)",
    "Workout tab: change today to Rest, Move to Tomorrow", "the next day comes (app opened at 10am)",
    "Workout tab: change today to Rest, Move to Tomorrow", "the next day comes (app opened at 10am)",
    "Workout tab: log today's workout"],
  // Today moved, then tomorrow's moved too and that put back.
  ["Workout tab: change today to Rest, Move to Tomorrow", "Home: tap tomorrow's row, Move to the next day, then put it back"],
  // Tomorrow moved first, then today (Saturday's Upper and Sunday's Lower):
  // both days are off, and both workouts shift two days, Upper to Monday.
  // (Thursday's logged first: a week with nothing logged pauses the program.)
  ["Workout tab: log today's workout", "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Home: tap tomorrow's row, Move to the next day", "Workout tab: change today to Rest, Move to Tomorrow",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Workout tab: log today's workout"],
  // A rest day taken, then "today is Upper" after all.
  ["Workout tab: change today to Rest, Make Rest Day", "My Programs: Set Workout Date, today is day 1"],
  // A day picked, then the program set aside.
  ["Workout tab: change today to Strength's day 1", "My Programs: make the active program inactive"],
  ["Workout tab: change today to Strength's day 1", "My Programs: mark the active program complete"],
  // A move, then an earlier session logged from the Journal.
  ["Workout tab: change today to Rest, Move to Tomorrow", "the next day comes (app opened at 10am)",
    "Journal: log day 1 on a date ten days ago"],
  // A logged workout edited on its page (user request, 2026-12-20), twice over,
  // its superset whole each time, then deleted and done again.
  ["Journal: log yesterday's planned workout, its first two exercises supersetted",
    "Journal: edit the newest workout's sets, rate one and move its exercise",
    "Journal: edit the newest workout's sets, rate one and move its exercise",
    "Workout tab: log today's workout", "Journal: delete the oldest workout", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "Workout tab: log today's workout",
    "Journal: edit the newest workout's sets, rate one and move its exercise"],
  // Delete it, do it again, delete it again (user request, 2026-10-16): today's
  // from the Workout tab, and yesterday's from the Journal, then the next day.
  ["Workout tab: log today's workout", "Workout tab: Delete & Redo today's workout",
    "Workout tab: log today's workout", "Workout tab: Delete & Redo today's workout",
    "Workout tab: log today's workout", "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Workout tab: log today's workout"],
  ["Journal: log yesterday's planned workout", "Journal: delete the newest workout",
    "Journal: log yesterday's planned workout", "Journal: delete the newest workout",
    "Journal: log yesterday's planned workout", "Workout tab: log today's workout"],
  // At 1am, last night's session deleted and done again: the app goes back to
  // last night's workout, and on to the new day once it's logged.
  ["past midnight: 1am, still up", "Workout tab: log today's workout", "Journal: delete the newest workout",
    "Workout tab: log today's workout", "Journal: delete the newest workout", "Workout tab: log today's workout"],
  // On hold, and made inactive, with its last session deleted and done again.
  ["Workout tab: log today's workout", "My Programs: pause the active program", "Journal: delete the newest workout",
    "My Programs: resume, carrying on where I left off", "Workout tab: log today's workout"],
  ["Workout tab: log today's workout", "My Programs: make the active program inactive", "Journal: delete the newest workout",
    "Journal: delete the oldest workout", "My Programs: make Strength active", "Workout tab: log today's workout",
    "Workout tab: Delete & Redo today's workout", "Workout tab: log today's workout"],
  // Moving over from Hevy (user request, 2026-10-23): today and yesterday
  // came in from the file, the next workout (Saturday's Upper, past Friday's
  // rest) is logged in Avenas, and the import is undone, which leaves that one
  // alone.
  ["Import & Export: import a Hevy file (today, yesterday, ten days ago)", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "Workout tab: log today's workout", "Import & Export: undo the last import",
    "Workout tab: Delete & Redo today's workout"],
  // A session logged today first: the import leaves today alone, and the
  // same file again adds nothing.
  ["Workout tab: log today's workout", "Import & Export: import a Hevy file (today, yesterday, ten days ago)",
    "Import & Export: import a Hevy file (today, yesterday, ten days ago)", "Import & Export: undo the last import"],
  // Replace over a program day logged (user decision, 2026-11-25): today's
  // program session out and the file's in its place, still the program's
  // day; the same file again offers nothing; the undo puts today's back.
  ["Workout tab: log today's workout", "Import & Export: import a Hevy file over the days logged (All Days: Replace)",
    "Import & Export: import a Hevy file (today, yesterday, ten days ago)", "Import & Export: undo the last import",
    "Workout tab: Delete & Redo today's workout"],
  // A program's length and its end (user request, 2026-11-05). Strength made
  // a week long (it's in week 1) ends on Saturday 3 October, its Upper the
  // last workout: it ends once that's done, Delete & Redo picks it back up,
  // done again it ends again, and two more weeks carry it on from there.
  ["Program builder: the active program a week shorter", "Program builder: the active program a week shorter",
    "Workout tab: log today's workout", "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Workout tab: log today's workout", "Workout tab: Delete & Redo today's workout", "Workout tab: log today's workout",
    "the next day comes (app opened at 10am)", "Program builder: a finished program two weeks longer, carried on",
    "Workout tab: log today's workout"],
  // Its last workout missed: it ends on its last day, once that's gone by,
  // and carried on a few days later, those days don't read as missed.
  ["Program builder: the active program a week shorter", "Program builder: the active program a week shorter",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Program builder: a finished program two weeks longer, carried on", "Workout tab: log today's workout"],
  // A week more on its last day: it runs on, and the last workout isn't last.
  ["Program builder: the active program a week shorter", "Program builder: the active program a week shorter",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Program builder: the active program a week longer", "Workout tab: log today's workout", "the next day comes (app opened at 10am)"],
  // The last workout done after midnight still ends it, on its own day.
  ["Program builder: the active program a week shorter", "Program builder: the active program a week shorter",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)", "past midnight: 1am, still up",
    "Workout tab: log today's workout", "the next day comes (app opened at 10am)"],
  // The last workout moved on a day: the program ends a day later, there.
  ["Program builder: the active program a week shorter", "Program builder: the active program a week shorter",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Workout tab: change today to Rest, Move to Tomorrow", "the next day comes (app opened at 10am)", "Workout tab: log today's workout"],

  // Nothing done changes what's logged or how the days gone by read (user
  // priority, 2026-11-16). Each of these found by the walks and fixed.
  // Set Workout Date on the day the last workout was moved to, past the
  // plan's last day: it runs to that day (it ended the day before, the day
  // just set gone from the Workout tab).
  ["Program builder: the active program a week shorter", "Program builder: the active program a week shorter",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Workout tab: change today to Rest, Move to Tomorrow", "the next day comes (app opened at 10am)",
    "My Programs: Set Workout Date, today is day 2", "Workout tab: log today's workout"],
  // Set Workout Date after a move, and at 1am: the days before read as they
  // did (it re-labelled them, a rest day a missed workout).
  ["Workout tab: change today to Rest, Move to Tomorrow", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "My Programs: Set Workout Date, today is day 1", "Workout tab: log today's workout"],
  ["past midnight: 1am, still up", "My Programs: Set Workout Date, today is day 2", "Workout tab: log today's workout"],
  // Held after training today: the hold starts tomorrow, today's workout
  // stays today's (it was held from today, the session on a held day).
  ["Workout tab: log today's workout", "My Programs: pause the active program", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "My Programs: resume, picking up today", "Workout tab: log today's workout"],
  ["Workout tab: log today's workout", "My Programs: pause the active program", "My Programs: resume, carrying on where I left off",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)", "Workout tab: log today's workout"],
  // Finished while held, then carried on the same day: the held days stay
  // held (they read as workouts missed), and today isn't held.
  ["My Programs: pause the active program", "the next day comes (app opened at 10am)",
    "My Programs: mark the active program complete", "Program builder: a finished program two weeks longer, carried on",
    "Workout tab: log today's workout"],
  // Held nine days, then finished, then carried on: back in the week it was
  // held in (it came back a week on, the days held counted as its own).
  ["My Programs: pause the active program", "a week goes by without opening the app", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "My Programs: mark the active program complete",
    "Program builder: a finished program two weeks longer, carried on", "Workout tab: log today's workout"],
  // A workout done ahead of its day on the last day: its number stays when
  // the program is carried on (it fell back a number past the run's end).
  ["Program builder: the active program a week shorter", "Program builder: the active program a week shorter",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Workout tab: change today to Strength's day 2", "Workout tab: log today's workout",
    "Program builder: a finished program two weeks longer, carried on"],
  // Set to start the coming Monday, a session logged ten days ago keeps that
  // start (it moved it back, and the program had run its length by Monday).
  ["My Programs: make Push Pull active from the coming Monday", "Journal: log day 1 on a date ten days ago",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)", "Workout tab: log today's workout"],
  // Started again, then a session of its earlier run logged: that run's, the
  // run under way keeps its start (moved back over it, the two shared days).
  ["Workout tab: log today's workout", "My Programs: make the active program inactive", "My Programs: make Strength active",
    "the next day comes (app opened at 10am)", "Workout tab: log today's workout", "Journal: log day 1 on a date ten days ago"],
  // Finished and started again the same day: today is the new run's alone.
  ["My Programs: mark the active program complete", "My Programs: make Strength active", "Workout tab: log today's workout"],
  // Set to start the coming Monday, let go, then started today: the run
  // before ends before today (it ran on to Sunday, into the new one).
  ["My Programs: make the active program inactive", "My Programs: make Strength active from the coming Monday",
    "My Programs: make the active program inactive", "My Programs: make Strength active", "Workout tab: log today's workout"],

  // A custom workout begun and not started (user request, 2026-11-21). Left,
  // nothing's saved once its day is over, and the next day is the program's.
  ["Workout tab: begin a custom workout and leave it", "the next day comes (app opened at 10am)",
    "the next day comes (app opened at 10am)", "Workout tab: log today's workout"],
  // With no program, a program made active takes its place: day 1, today.
  ["My Programs: make the active program inactive", "Workout tab: begin a custom workout and leave it",
    "My Programs: make Push Pull active", "Workout tab: log today's workout"],
  // Renamed, and logged under its new name.
  ["My Programs: make the active program inactive", "Workout tab: begin a custom workout and leave it",
    "Workout tab: rename the custom workout begun", "Workout tab: log the custom workout begun"],
  // Reset, then deleted: as if it was never begun.
  ["Workout tab: begin a custom workout and leave it", "Workout tab: reset the custom workout begun",
    "Workout tab: delete the custom workout begun", "the next day comes (app opened at 10am)"],
  // Binned once under way: its exercises stay, and the day ends with nothing saved.
  ["Workout tab: begin a custom workout, log a set, then bin it", "the next day comes (app opened at 10am)"],
  // Kept through the program paused; gone with Set Workout Date, or a rest day.
  ["Workout tab: begin a custom workout and leave it", "My Programs: pause the active program",
    "Workout tab: log the custom workout begun"],
  ["Workout tab: begin a custom workout and leave it", "My Programs: Set Workout Date, today is day 1",
    "Workout tab: log today's workout"],
  ["Workout tab: begin a custom workout and leave it", "Workout tab: change today to Rest, Make Rest Day"],
  // At 1am, last night's session imported, so it's the new day, and "today is
  // Upper" set on it: the import undone, the app stays on that day
  // (getEffectiveToday). It slid back onto last night, under the re-alignment,
  // and a move made there couldn't be put back (found by the solo flows,
  // 2026-11-26).
  ["past midnight: 1am, still up", "Import & Export: import a Hevy file (today, yesterday, ten days ago)",
    "My Programs: Set Workout Date, today is day 1", "Import & Export: undo the last import",
    "Home: tap today's row, Move to the next day, then put it back"],
  // A finished program's day done as a one-off while another program runs,
  // then the finished one carried on: the days since it ended are held, not
  // its own, and the one-off keeps its number (carryOnProgram, placeSessions:
  // it read as the 5th, two missed, found by the solo flows, 2026-11-26).
  ["My Programs: mark the active program complete", "a week goes by without opening the app", "My Programs: make Push Pull active",
    "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)", "Workout tab: change today to Strength's day 1",
    "Workout tab: log today's workout", "Program builder: a finished program two weeks longer, carried on"],

  // Workouts missed (utils/missedWorkouts.ts; user request, 2026-12-05). From
  // the start, Wednesday's Upper is missed (Monday's Lower the last session).
  // Caught up from the card: Upper today, tomorrow's rest Lower, on time.
  ["Workout tab: workouts missed, Catch Up", "Workout tab: log today's workout"],
  // Thursday's Lower missed too: held from Wednesday, Upper on Friday, two
  // days later at the end.
  ["the next day comes (app opened at 10am)", "Workout tab: workouts missed, Catch Up", "Workout tab: log today's workout"],
  // Made a rest day: today's Lower as planned.
  ["Workout tab: workouts missed, Make Rest Days", "Workout tab: log today's workout"],
  // The card closed, then the workout missed picked after all: asked again.
  ["Workout tab: workouts missed, close the card, Keep Them Missed", "Workout tab: change today to the workout missed, Catch Up",
    "Workout tab: log today's workout"],
  // Picked on Change Workout Day: caught up, or just today.
  ["Workout tab: change today to the workout missed, Catch Up", "Workout tab: log today's workout"],
  ["Workout tab: change today to the workout missed, Just Today", "Workout tab: log today's workout"],
  // On Friday's rest day, Lower picked instead of the two missed: made rest
  // days, or kept missed.
  ["the next day comes (app opened at 10am)", "Workout tab: change today to another workout, making the ones missed rest days",
    "Workout tab: log today's workout"],
  ["the next day comes (app opened at 10am)", "Workout tab: change today to another workout, keeping the ones missed",
    "Workout tab: log today's workout"],
  // Across the end of a week: Sunday's Lower missed, caught up on Monday's
  // rest day with Home's week begun again.
  ["Workout tab: log today's workout", "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Workout tab: log today's workout", "the next day comes (app opened at 10am)", "the next day comes (app opened at 10am)",
    "Workout tab: workouts missed, Catch Up", "Workout tab: log today's workout"],
  // A week away, the app holding it as it opens. Resumed that day (a hold of
  // no days, nothing asked), the card asks about the week before it: caught
  // up from Wednesday's Upper, or made rest days (today's rest, so the next
  // day's workout logged).
  ["a week goes by without opening the app", "My Programs: resume, carrying on where I left off",
    "Workout tab: workouts missed, Catch Up", "Workout tab: log today's workout"],
  ["a week goes by without opening the app", "My Programs: resume, picking up today",
    "Workout tab: workouts missed, Make Rest Days", "the next day comes (app opened at 10am)", "Workout tab: log today's workout"],
];

// ─── Always true ─────────────────────────────────────────────────────────────

export function alwaysTrue(s: Snap): string[] {
  const issues: string[] = [];
  const actives = s.programs.filter(p => p.status === "active");
  if (actives.length > 1) issues.push(`${actives.length} programs are active`);
  for (const p of s.programs) {
    if (p.status === "active" && p.archivedAt) issues.push(`${p.name} is active and archived`);
    // Every path that saves a program runs normalizeDriftDates (CLAUDE.md):
    // a pull must sit on a rest day, and never on a push.
    const normal = normalizeDriftDates(p);
    if (JSON.stringify(normal.pulledDates) !== JSON.stringify(p.pulledDates)) {
      issues.push(`${p.name} was saved with a pull off a rest day: ${JSON.stringify(p.pulledDates)}, should be ${JSON.stringify(normal.pulledDates)}`);
    }
    for (const d of p.pushedDates ?? []) {
      if (!(p.skippedDates ?? []).includes(d)) issues.push(`${p.name}: ${d} is pushed but not marked off`);
    }
    for (const [name, list] of [["skipped", p.skippedDates], ["pushed", p.pushedDates], ["pulled", p.pulledDates]] as const) {
      if (list && new Set(list).size !== list.length) issues.push(`${p.name}: a ${name} date is listed twice: ${JSON.stringify(list)}`);
    }
    if (p.dayIds && p.dayIds.length !== p.cyclePattern.length) issues.push(`${p.name} has ${p.dayIds.length} day ids for ${p.cyclePattern.length} days`);
    // A program's runs follow one another, never sharing a day: a session on
    // one was counted in both, its number in each (utils/programRuns.ts).
    const runStarts = [...(p.runs ?? []).map(r => runStartYMD(programAsRun(p, r))), p.status === "created" ? null : runStartYMD(p)];
    (p.runs ?? []).forEach((r, i) => {
      const next = runStarts[i + 1];
      if (next && r.endDate >= next) issues.push(`${p.name}'s run ${i + 1} ends ${r.endDate}, on or after its next run began on ${next}`);
    });
    // A shelved or finished run never reads past its length ("Week 6 of 4",
    // "Completed 8 of 6 weeks"): it can't be made shorter than it got to.
    if ((p.status === "paused" || p.status === "completed") && p.currentWeek > p.totalWeeks) {
      issues.push(`${p.name} reads week ${p.currentWeek} of ${p.totalWeeks}`);
    }
  }

  // The dates the calendars, reminders and the week-idle hold read are the
  // dates something is logged on: a delete takes its date only when it was the
  // day's last session, and a redo puts it back once.
  const logged = [...new Set(s.history.map(w => w.date))].sort();
  const dates = [...s.dates].sort();
  if (JSON.stringify(dates) !== JSON.stringify(logged)) {
    issues.push(`the saved workout dates ${JSON.stringify(dates)} aren't the dates logged ${JSON.stringify(logged)}`);
  }

  // Home and the Workout tab agree about today.
  const tab = workoutTab(s);
  if (!tab.completed) {
    const card = homeCard(s);
    if (!sameDay(card, tab.shows)) issues.push(`today (${s.today}) Home's card shows ${say(card)}, the Workout tab ${tab.shows || activeOf(s) ? say(tab.shows) : "No Active Program"}`);
  }
  // And the home screen widget with them (utils/widgetSnapshot.ts): it shows
  // the session done today, else the Workout tab's workout, else no workout.
  const widget = widgetEntryAt({
    programs: s.programs, history: s.history, override: s.override, streak: null, flamePick: null,
    draft: s.draft, clock: { startMs: null, pausedMs: null }, isDark: false, nudge: true, scale: "rpe", now: new Date(),
  }, new Date());
  const widgetWants = tab.completed ? "done" : tab.shows ? displayWorkoutName(tab.shows.name) : "no workout";
  const widgetShows = widget.kind === "done" ? "done" : widget.kind === "workout" ? widget.title : "no workout";
  if (widgetShows !== widgetWants) issues.push(`today (${s.today}) the widget shows ${widgetShows} (${widget.kind}), the Workout tab ${widgetWants}`);
  if (activeOf(s)) {
    const row = homeStrip(s).days.find(d => d.isToday);
    const wantName = tab.completed ? tab.completed.workoutName : tab.shows?.name ?? "Rest";
    if (row && (row.workoutName !== wantName || row.completed !== !!tab.completed)) {
      issues.push(`today's row on Home's strip says ${row.workoutName}${row.completed ? " (done)" : ""}; the Workout tab ${tab.completed ? `has ${tab.completed.workoutName} done` : `shows ${wantName}`}`);
    }
  }

  // Set to start later (utils/programStart.ts; user request, 2026-11-16): in
  // no week, and every day still to come before its start a rest day on both
  // calendars (this month's, as Home shows them). And once those days have
  // gone by, still rest, never missed: a day gone by before the active run
  // began, nothing logged on it and no other run's workout planned there.
  const active = activeOf(s);
  if (active && !active.pausedAt) {
    const cal = calendars(s);
    const plan = pastPlanFrom(s.programs, s.history);
    const starts = startsLater(active, s.calendarDay);
    if (starts && getCurrentWeek(active) !== 0) issues.push(`${active.name} starts ${starts} and reads week ${getCurrentWeek(active)}`);
    const runStart = runStartYMD(active);
    const monthStart = `${s.calendarDay.slice(0, 7)}-01`;
    for (let d = addDaysYMD(s.calendarDay, -14); d < addDaysYMD(s.calendarDay, 14); d = addDaysYMD(d, 1)) {
      if (d < monthStart || d.slice(0, 7) !== s.calendarDay.slice(0, 7) || d === s.calendarDay) continue;
      if (!runStart || d >= runStart || s.dates.includes(d)) continue;
      if (d < s.calendarDay && plan(d) === "workout") continue;
      const { home, journal } = cal(d);
      if (home !== "rest" || journal !== "rest") {
        issues.push(`${d}, before ${active.name} began on ${runStart} and with nothing logged, shows as ${home} on Home's calendar and ${journal} on the Journal's, not rest`);
      }
    }
  }
  // Saved workouts (utils/savedWorkouts.ts): on one phone, never more than
  // five, one of each name, each its own id, a workout without numbers, and
  // one deleted never back.
  if (s.saved.length > SAVED_WORKOUTS_MAX) issues.push(`${s.saved.length} workouts are saved, more than ${SAVED_WORKOUTS_MAX}`);
  s.saved.forEach((w, i) => {
    if (s.saved.slice(0, i).some(o => sameWorkoutName(o.name, w.name))) issues.push(`two saved workouts are called ${w.name}`);
    if (s.saved.slice(0, i).some(o => o.id === w.id)) issues.push(`two saved workouts share the id ${w.id}`);
    if (w.exercises.some(e => e.sets.some(set => Object.keys(set).some(k => k !== "type")))) issues.push(`${w.name} was saved with numbers in its sets`);
    if (s.savedDeleted.includes(w.id)) issues.push(`${w.name} is saved again after it was deleted`);
  });
  // A saved workout's sessions in no program are one day of Custom workouts on
  // Progress, however it's been renamed (utils/programDays.ts customDayKeyer;
  // user request, 2026-11-22: a rename split them in two).
  const customSessions = s.history.filter(w => isCustomSession(w, s.programs));
  const customDays = customWorkoutDays(customSessions, s.programs, customDayKeyer(s.history));
  for (const id of new Set(customSessions.map(w => w.savedId).filter((x): x is string => !!x))) {
    const on = customDays.filter(d => customSessions.some(w => w.savedId === id && d.custom?.sessionIds.has(w.id)));
    if (on.length !== 1) issues.push(`a saved workout's sessions are on ${on.length} days of Custom workouts (${on.map(d => d.label).join(", ")})`);
  }
  return issues;
}

/** What a step mustn't have touched. */
export function untouched(step: Step, before: Snap, after: Snap): string[] {
  const issues: string[] = [];
  if (!step.changes?.history && JSON.stringify(before.history) !== JSON.stringify(after.history)) {
    issues.push("it changed the workout history");
  }
  // What's logged is a snapshot (CLAUDE.md): a step adds a session or takes
  // one away, and never rewrites one it leaves, but for the one Sam edits.
  // A program deleted gives its sessions its name, and only that.
  const asLogged = (w: CompletedWorkout) => JSON.stringify(step.changes?.names ? { ...w, programName: undefined } : w);
  const was = new Map(before.history.map(w => [w.id, asLogged(w)]));
  const edited = step.changes?.edits?.(before)?.id;
  for (const w of after.history) {
    const prior = was.get(w.id);
    if (w.id !== edited && prior !== undefined && prior !== asLogged(w)) issues.push(`it rewrote ${w.workoutName} on ${w.date} (${w.id})`);
  }
  if (!step.changes?.otherPrograms) {
    const activeId = activeOf(before)?.id;
    for (const p of before.programs) {
      if (p.id === activeId) continue;
      const now = programOf(after, p.id);
      // Making a program inactive or complete only touches the active one.
      if (JSON.stringify(now) !== JSON.stringify(p)) issues.push(`it changed ${p.name}, which wasn't the active program`);
    }
  }
  if (!step.changes?.saved && JSON.stringify(before.saved) !== JSON.stringify(after.saved)) {
    issues.push("it changed the saved workouts");
  }
  return issues;
}

/** The active program's timeline and today's pick, for a report. */
export function describe(s: Snap): string {
  const p = activeOf(s);
  const marks = p
    ? [
        `${p.name} from ${p.startDate}`,
        p.cycleOffset ? `offset ${p.cycleOffset}` : "",
        p.pausedAt ? `held from ${p.pausedAt}` : "",
        p.skippedDates ? `off ${p.skippedDates.join(",")}` : "",
        p.pushedDates ? `pushed ${p.pushedDates.join(",")}` : "",
        p.pulledDates ? `pulled ${p.pulledDates.join(",")}` : "",
        `finish ${finishOf(p)}`,
      ].filter(Boolean).join(", ")
    : "no active program";
  const pick = s.override ? `; pick ${s.override.workoutName}${s.override.custom ? " (custom)" : ""} on ${s.override.date}` : "";
  const held = s.draft ? `; the tab holds ${s.draft.workoutInfo.name} from ${s.draft.date}${s.draft.planned ? ", not started" : ""}` : "";
  return `${marks}${pick}${held}`;
}

/** Run one step on Sam's phone: the state before, what it returned, the state after. */
export async function play(step: Step): Promise<{ before: Snap; after: Snap; result: unknown }> {
  const before = await snap();
  const result = await on(SAM, () => step.run(before));
  takePrompts();
  tick();
  const after = await snap();
  return { before, after, result };
}
