import { cycleDrift, realignedFrom } from "../utils/cycleDrift";
import type { WeightUnit } from "../utils/units";
import type { CarriedExercise } from "./exercises";

export const PROGRAMS_KEY = "@avenas/programs";
export const WORKOUT_DATES_KEY = "@avenas/workout_dates";
export const WORKOUT_HISTORY_KEY = "@avenas/workout_history";
export const WORKOUT_DAY_OVERRIDE_KEY = "@avenas/today_workout_override";
export const WORKOUT_DRAFT_KEY = "@avenas/workout_draft";
// Custom workouts kept to do again or to build a program from (SavedWorkout,
// utils/savedWorkouts.ts). Synced: saved_workouts (0066).
export const SAVED_WORKOUTS_KEY = "@avenas/saved_workouts";
// The workout clock (contexts/WorkoutTimerContext.tsx): its effective start
// while running, the time it had run while paused.
export const WORKOUT_TIMER_START_KEY = "@avenas/workout_timer_start";
export const WORKOUT_TIMER_PAUSED_KEY = "@avenas/workout_timer_paused_ms";
// A workout filed unfinished because its day was over, waiting to be
// announced once (utils/unfinishedSession.ts UnfinishedNotice).
export const UNFINISHED_NOTICE_KEY = "@avenas/unfinished_notice";
// The workouts missed whose card on the Workout tab was closed, kept as
// missed (utils/missedWorkouts.ts MissedDismissal): the active program's id
// and the first day missed. Local-only, never synced.
export const MISSED_DISMISSED_KEY = "@avenas/missed_dismissed";
// The everyday celebration played last as a workout's story opened
// (utils/celebration.ts), never played twice in a row. Local-only, never
// synced.
export const LAST_CELEBRATION_KEY = "@avenas/last_celebration";
export const WORKOUT_VIEW_MODE_KEY = "@avenas/workout_view_mode"; // "focus" | "list"
export const LOG_DRAFT_KEY_PREFIX = "@avenas/log_draft:";
// What each import from another app added, newest first, so it can be undone
// (utils/importStore.ts). Local-only, never synced.
export const IMPORT_LOG_KEY = "@avenas/import_log";
// The program builder's create/edit-in-progress state (app/new-program.tsx).
export const NEW_PROGRAM_DRAFT_KEY = "@avenas/new_program_draft";
export const logDraftKey = (date: string, workoutName: string) =>
  `${LOG_DRAFT_KEY_PREFIX}${date}:${workoutName}`;
// One-shot flag: has the user seen the "tap a day to switch Training/Rest"
// coach mark in the program builder. Local-only UI preference (never synced).
export const CYCLE_COACHMARK_KEY = "@avenas/cycle_pattern_coachmark_seen";
// One-shot flag: has the user seen the Step 2 (Workouts) coach mark: the
// green Add Exercise button and its multi-select picker.
// Local-only UI preference (never synced).
export const WORKOUTS_COACHMARK_KEY = "@avenas/workouts_coachmark_seen";
// "1" once the builder's warm-up tip (tap a set's number to switch it between
// a working set and a warm-up) is done with: its Got it, or a set switched.
// Its own key, so people who saw the old coach mark still get it once.
// Local-only UI preference (never synced).
export const WARMUP_TIP_KEY = "@avenas/warmup_tip_seen";
// true once the reorder sheet's first-time guide (drag a row by its left side
// to move it) is done with. Local-only UI preference (never synced).
export const REORDER_GUIDE_KEY = "@avenas/reorder_guide_seen";
// How many working sets a newly added exercise starts with (the exercise
// picker's "sets" stepper). Local-only UI preference (never synced).
export const DEFAULT_SET_COUNT_KEY = "@avenas/builder_default_sets";
// "1" when typing a set value on the Workout screen should fill down into the
// not-yet-done sets below it (the program builder and log-workout always fill
// down). Settings toggle, off by default. Local-only UI preference (never synced).
export const WORKOUT_AUTOFILL_KEY = "@avenas/workout_autofill";
// Logging a set's marks on the Workout tab (utils/setLoggingStore.ts): the
// effort chips and which way they read (RPE or RIR), and + Drop. Settings
// switches, both off by default. Local-only, never synced.
export const SET_LOGGING_KEY = "@avenas/set_logging";
// "0" disables the iOS lock-screen / Dynamic Island Live Activity during a
// workout. Settings toggle, ON by default (any value other than "0" counts as
// enabled). Local-only, never synced. No-op in Expo Go / Android / iOS < 17.
export const LIVE_ACTIVITY_KEY = "@avenas/live_activity";
// "0" turns off the home and lock screen widgets' line asking for an open on
// the last day to keep the streak (utils/widgetSnapshot.ts nudge). Settings'
// Widget Streak Reminder, ON by default. Local-only, never synced.
export const WIDGET_NUDGE_KEY = "@avenas/widget_streak_nudge";
// The app-open streak (utils/streak.ts StreakRecord), written by
// contexts/StreakContext.tsx as the app opens, read by the widgets' snapshot.
export const STREAK_DATA_KEY = "avenas_streak_data";

export type CompletedSet = {
  type: "warmup" | "working";
  weight: string;
  reps: string;
  done: boolean;
  /** A drop set (utils/setMarks.ts; user decision, 2026-11-26): a lighter set
   *  straight after a working set. Only ever on a working set, so it counts
   *  as one for the trophy, volume and charts; never a rep PR's, and a
   *  working set's "last time" never reads it. Rides in the exercises jsonb,
   *  so it syncs with no column. */
  drop?: true;
  /** Taken to failure: no more reps would come. */
  failure?: true;
  /** How hard it was, as RPE: 1 to 10 in halves (10, nothing left). RIR is
   *  10 less it. */
  rpe?: number;
};

export type CompletedExercise = {
  name: string;
  /** The custom exercise this was (CustomExercise.id), so its history never
   *  joins a later exercise given the same name. Absent for a catalogue
   *  exercise, a custom one made before ids, and every session from before
   *  them: those are known by name. Rides in the exercises jsonb. */
  customId?: string;
  sets: CompletedSet[];
  notes: string;
  /**
   * The exercise this one was swapped in for during the session: what the
   * program had in its place. Absent when nothing was swapped.
   *
   * It's what "Instead of Bench Press" and next week's "Last session: Dumbbell
   * Press instead" are said from (utils/exerciseChanges.ts), and never whose
   * last time this was: neither its numbers nor its note answer for the
   * exercise it replaced (user request, 2026-12-21; utils/workout.ts
   * buildPrevNoteLookup).
   */
  swappedFrom?: string;
  /** `customId` of the exercise in `swappedFrom`, when that was a custom one
   *  with an id: which one of that name it replaced. */
  swappedFromId?: string;
  /**
   * The program exercise this was logged against: that exercise's `id` in the
   * day's WorkoutMap. Kept through a swap (the place is the same, the exercise
   * in it changed). Absent for one added during the session, and on sessions
   * saved before this existed.
   *
   * It's what tells two same-named exercises in one day apart, so each gets its
   * own "Previous:" note (utils/workout.ts buildPrevNoteLookup).
   */
  programExerciseId?: string;
  /**
   * A timed hold (a plank): its sets' `reps` are SECONDS held. Saved from the
   * Hold switch on the Workout tab, the Journal's log and workout detail, and
   * stamped on older sessions from their program's own Hold setting
   * (utils/holdMigration.ts). Holds count as sets, but not as reps or volume
   * (computeWorkoutReps / computeWorkoutTonnage): a 60-second plank used to add
   * 60 reps to the Progress page's Reps bars. Rides in the exercises jsonb, so
   * it syncs with no column. Absent = a set of reps.
   */
  isIsometric?: true;
  /** The superset it was done in (Exercise.supersetId, utils/supersets.ts):
   *  the exercises beside it with the same id were done in rounds with it.
   *  Saved only on a real superset (two or more side by side), from the
   *  session or a Hevy import's superset_id. Rides in the exercises jsonb,
   *  so it syncs with no column. Absent = done on its own. */
  supersetId?: string;
};

export type CompletedWorkout = {
  id: string;
  date: string;          // YYYY-MM-DD
  completedAt: string;   // ISO timestamp
  workoutName: string;
  durationSeconds: number;
  exercises: CompletedExercise[];
  sessionNotes?: string;
  /**
   * The program this session belongs to, set at save time.
   *   - a program id → logged under that program's day
   *   - "" (empty)   → a free workout, no program (NOT attributed to any)
   *   - undefined    → a LEGACY record (written before this field existed);
   *                    the Progress page attributes these by day name within
   *                    the program's date window so a newer program that reuses
   *                    day names can't claim them.
   * Distinguishing "" from undefined is deliberate — see workoutBelongsToProgram.
   */
  programId?: string;
  /**
   * Which of the program's cycle days this session was logged against — the
   * `dayIds` entry of that slot, NOT its name. This is what lets two days that
   * share a name ("Upper" twice in a cycle) keep separate progress, and what
   * keeps a session attached to its day after the day is renamed.
   *   - a string    → that slot, exactly
   *   - undefined   → a free workout, or a LEGACY record written before this
   *                   field existed. utils/dayIdMigration.ts backfills what it
   *                   can; whatever is left falls back to day-name matching
   *                   (see workoutMatchesDay in utils/progressStats.ts).
   */
  dayId?: string;
  /**
   * What the program planned for that day when the session was saved: its
   * exercises, in order, each by its `id` in the day's WorkoutMap (the place a
   * CompletedExercise's `programExerciseId` points at) and its name. A snapshot
   * like `exercises`: editing the program later never changes it, and neither
   * does editing the session in the Journal (it's what was PLANNED). It's what
   * a session's "Planned 2nd" and "Skipped" are read against, and what tells
   * the Workout tab whether the day has changed in the builder since
   * (utils/exerciseChanges.ts). Absent on a free workout, a custom one and every
   * session saved before it existed. Synced as `workouts.plan` (migration 0046).
   */
  plan?: PlannedExercise[];
  /**
   * The name of the program this session was logged under, put on it when
   * that program is deleted (utils/programDelete.ts), so a session whose
   * program is gone still says whose it was: Progress's Custom workouts and
   * Exercise History show it (user request, 2026-10-23). Absent while its
   * program is still here, on free workouts, and on sessions of a program
   * deleted before it existed. Synced as `workouts.program_name` (migration
   * 0052), which matters: a restore can't point a session at a program it
   * doesn't have, so it comes back with `programId` "" and this is all that's
   * left of where it was logged.
   */
  programName?: string;
  /**
   * The saved workout a custom workout was begun from or saved as
   * (SavedWorkout.id; user request, 2026-11-22: renaming a saved workout split
   * its sessions on Progress and set its "Last done" back to nothing). What
   * ties its sessions to it whatever they're called: its "Last done"
   * (utils/savedWorkouts.ts lastDoneOn), its day of Custom workouts on
   * Progress, the cards' counts and Exercise History's (utils/programDays.ts
   * customDayKeyer), and last time's numbers (utils/workout.ts
   * sessionIsOnDay). Set as it's finished, or by a save from its summary.
   * Synced as workouts.saved_id (migration 0067). Absent on any other session.
   */
  savedId?: string;
};

/** One exercise of a session's plan (CompletedWorkout.plan). `customId` as on
 *  the program exercise it was. */
export type PlannedExercise = { id: string; name: string; customId?: string };

export type ProgramSet = {
  type: "warmup" | "working";
  weightKg?: string;
  /** The unit the weight was TYPED in. Storage stays canonical kg; this says
   *  how to show it: a prescribed weight reads in the unit it was written in,
   *  for everyone, so what a trainer wrote is what the client sees ("225 lbs",
   *  never "102.06 kg"). Stamped by the builder on entry, and on save / send
   *  for weights from before it existed (see stampWeightUnits). Absent = an
   *  older weight nobody has saved since: it follows the viewer's unit, as
   *  before. Rides in the workouts jsonb, so it syncs with no column. */
  weightUnit?: WeightUnit;
  repMode?: "target" | "range"; // defaults to "target"
  reps?: string;                // repMode === "target", e.g. "8"
  repsMin?: string;             // repMode === "range", e.g. "8"
  repsMax?: string;             // repMode === "range", e.g. "12"
  /** A drop set, prescribed (utils/setMarks.ts; user decisions, 2026-11-26):
   *  only on a working set, after the sets it drops from. The session starts
   *  with it as a drop set. Rides in the workouts jsonb, so it syncs, sends
   *  and reviews with no column. */
  drop?: true;
  /** The effort it's to be done at, as RPE (1 to 10 in halves; RIR is 10 less
   *  it): the builder's Target Effort, on a straight working set. Shown as the
   *  set's target on the Workout tab, and a program with one turns the effort
   *  chips on for its sessions. */
  rpe?: number;
  /** To be taken to failure (utils/setMarks.ts isFailureSet; user request,
   *  2026-12-09: "a way for trainers to make a set a failure set so clients
   *  know to take it to failure rather than leaving a comment"): only on a
   *  straight working set, which keeps its number. Set by the builder's tap
   *  on a set's number (1 → W → F → D). The Workout tab shows a red F off the
   *  number, and a tick asks for the set's effort, Failure ringed as its
   *  target. Failure is its target, so it carries no RPE. Rides in the
   *  workouts jsonb, so it syncs, sends and reviews with no column. */
  failure?: true;
};

export type Exercise = {
  id: string;
  name: string;
  /** A custom exercise's own id (CustomExercise.id): which one of that name it
   *  is, so a deleted exercise and a new one with its name stay apart. Absent
   *  for a catalogue exercise and for a custom one made before ids, which are
   *  known by name (utils/exerciseNames.ts exerciseIdentity). Rides in the
   *  workouts jsonb, so it syncs with no column. */
  customId?: string;
  sets: ProgramSet[];
  isIsometric?: boolean;
  restSeconds?: number;
  /** The program's own note on it (typed in the builder, by a trainer, or the
   *  AI's), under its name every time the day comes round. It's this exercise's:
   *  the builder's swap takes it with it, and a session's card shows it through
   *  `programNoteOf`, never on one swapped in (utils/exerciseSwap.ts). */
  programNotes?: string;
  /** Someone's custom exercise, carried with the program so it reads the same
   *  on every phone it reaches: the author's muscles, steps, photo and video.
   *  Absent for catalogue exercises and for your own custom ones in your own
   *  programs (your list already has them). Stamped on send and on builder save
   *  (utils/customExerciseDetails.ts stampCustomDetails); rides in the workouts
   *  jsonb, so it syncs with no column. */
  customDetails?: CarriedExercise;
  /** Its superset (utils/supersets.ts): two or more exercises next to each
   *  other in the day with the same id are done in rounds, a set of each in
   *  turn, resting after each round (user request, 2026-11-15). Every member
   *  carries the superset's rest. An id on an exercise with no partner beside
   *  it means nothing, and cleanSupersets drops it. Rides in the workouts
   *  jsonb, so it syncs with no column, and goes with a program sent. */
  supersetId?: string;
  // Legacy fields — kept optional for migration only
  warmupSets?: number;
  workingSets?: number;
  reps?: string;
};

export function normaliseSets(ex: Exercise): ProgramSet[] {
  if (ex.sets?.length) return ex.sets;
  return [
    ...Array.from({ length: ex.warmupSets ?? 0 }, () => ({ type: "warmup" as const })),
    ...Array.from({ length: ex.workingSets ?? 1 }, () => ({
      type: "working" as const,
      reps: ex.reps || undefined,
    })),
  ];
}

export type WorkoutMap = Record<string, Exercise[]>;

/**
 * A custom workout kept to do again, or to build a program from (user request,
 * 2026-11-21; utils/savedWorkouts.ts). Its exercises are a program day's: the
 * set rows by kind, holds, supersets and rest, never the numbers (last time's
 * show beside each set). Up to SAVED_WORKOUTS_MAX are kept; a merge with the
 * account's other phone can bring more, never fewer. Synced as
 * `saved_workouts` (0066).
 */
export type SavedWorkout = {
  id: string;
  name: string;
  exercises: Exercise[];
  /** ISO: when it was first saved, and when it last changed (an Update, a
   *  Rename). */
  createdAt: string;
  updatedAt: string;
};

// Date helpers live in utils/dates.ts. Re-exported here to preserve the
// existing import paths used by older callers; new code should import from
// utils/dates.ts directly.
import { fromYMD, parseStoredDate, toYMD } from "../utils/dates";
export { parseStoredDate };

/**
 * Which week of the program `today` falls in, 1-based and clamped to
 * `totalWeeks`; 0 before an active program's first day.
 *
 * `today` is a parameter so this can be tested and so callers that already know
 * the effective date don't disagree with it; it defaults to now.
 *
 * Counted against the program's own timeline, not the calendar: every day the
 * user pushed held the cycle still, so it has to hold the WEEK still too, or the
 * two drift apart and the program quietly loses a day of programming off the
 * end for each push. Spending a rest day (a pull) pays that back. This is the
 * same `cycleDrift` the scheduler uses, so "week 6" and "the workout the cycle
 * says is due" can never disagree.
 */
export function getCurrentWeek(program: SavedProgram, today: Date = new Date()): number {
  if (program.status === "completed") return program.totalWeeks;
  if (program.status === "paused" || program.status === "created") return program.currentWeek;
  // A held program keeps status "active", so the freeze above doesn't catch it.
  // Weeks must not advance while paused — that's what makes the finish date
  // move back by however long the hold lasted.
  if (program.pausedAt) return Math.min(Math.max(program.currentWeek || 1, 1), program.totalWeeks);
  const start = parseStoredDate(program.startDate);
  // Corrupt / unparseable startDate: fall back to the stored currentWeek rather
  // than silently treating the program as having started in January year-0.
  if (!start) return Math.min(Math.max(program.currentWeek || 1, 1), program.totalWeeks);
  start.setHours(0, 0, 0, 0);
  const day = new Date(today);
  day.setHours(0, 0, 0, 0);
  // Round, not floor: a span crossing a daylight-saving transition is 23 or 25
  // hours on that day, and flooring the millisecond quotient drops a whole day.
  const daysSince = Math.round((day.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  // Set to start later (utils/programStart.ts): in no week yet. It read week 1,
  // so a one-week program replaced before its first day was finished, its
  // achievement and all.
  if (daysSince < 0) return 0;
  const week = Math.floor((daysSince - cycleDrift(program, toYMD(day))) / 7) + 1;
  return Math.min(Math.max(week, 1), program.totalWeeks);
}

/**
 * The date the program is now due to finish, or null when `startDate` is
 * unparseable.
 *
 * Derived, never stored, so it always reflects the timeline as it stands:
 * pushing a day moves it out, spending a rest day brings it back, and a hold
 * moves it by however long the hold lasts (because resuming shifts `startDate`
 * — see utils/programPause.ts).
 *
 * Set Workout Date puts it back on plan: from the day set, only the moves made
 * since count (utils/cycleDrift.ts realignedFrom). Set on a day only the moves
 * before had brought into the run (the plan's own last day gone by), the plan
 * runs to that day: the user just set a workout on it. Counted from the plan's
 * last day, the moves before it counted below that day and not from it, so no
 * end date held, and the run ended the day before, the workout just set gone
 * from the Workout tab (found by the solo flows, 2026-11-17).
 */
export function programFinishDate(program: SavedProgram): Date | null {
  const start = parseStoredDate(program.startDate);
  if (!start) return null;
  start.setHours(0, 0, 0, 0);
  // The plan's last day, counted from: start + its length, or the last Set
  // Workout Date when that's later.
  const base = new Date(start);
  base.setDate(base.getDate() + program.totalWeeks * 7 - 1);
  const realigned = fromYMD(realignedFrom(program));
  if (realigned && realigned.getTime() > base.getTime()) base.setTime(realigned.getTime());

  // A FIXED POINT, not a formula. The end date is pushed out by the marks that
  // fall before it — but pushing it out can bring further marks inside the
  // window, which push it out again. Iterate until it stops moving. Bounded by
  // the number of marks, so it always terminates; do not "simplify" this into a
  // single expression.
  let end = new Date(base);
  const bound = (program.pushedDates?.length ?? 0) + (program.pulledDates?.length ?? 0) + 1;
  for (let i = 0; i < bound; i++) {
    // A push ON the end date counts too: that day goes blank and its workout,
    // the program's last, moves to the day after. cycleDrift counts a push only
    // strictly before a date, which is right for what a day SHOWS, and on its
    // own left the moved last workout outside the program.
    const endYMD = toYMD(end);
    const drift = cycleDrift(program, endYMD) + (program.pushedDates?.includes(endYMD) ? 1 : 0);
    const next = new Date(base);
    next.setDate(next.getDate() + drift);
    if (next.getTime() === end.getTime()) break;
    end = next;
  }
  return end;
}

/** One hold a program came back from: held from `from` up to (not including)
 *  `to`, both "YYYY-MM-DD". `shift` is how many days resuming moved startDate
 *  forward, and `offsetShift` how far it moved cycleOffset (the days held for
 *  "Today", 0 for "Carry on").
 *
 *  Set Workout Date is kept as one of no days (`from` = `to`, the day set),
 *  `realign`: `offsetShift` how far it moved cycleOffset, so every day before
 *  it reads as it did (utils/programHolds.ts programAsOf), and from it on only
 *  the moves since count (utils/cycleDrift.ts realignedFrom; user priority,
 *  2026-11-16). `realign` rides in the holds column's JSON. */
export type ProgramHold = {
  from: string;
  to: string;
  shift: number;
  offsetShift: number;
  realign?: true;
};

/**
 * One earlier run of a program the user has since started again. Making a
 * program active starts it over under the same program (utils/programLifecycle.ts
 * activateProgram), which re-dates its own fields, so the run before is kept
 * here as it ended: enough of its timeline to read its days exactly as they
 * were lived (utils/programRuns.ts programAsRun), which is what lets the
 * Progress page compare this run with the last. Its sessions are this
 * program's sessions dated from its first day to `endDate`.
 */
export type ProgramRun = {
  /** As the run left them. */
  startDate: string;
  /** The cycles it ran with before its last one (ProgramCycle). */
  cycles?: ProgramCycle[];
  cycleOffset?: number;
  holds?: ProgramHold[];
  skippedDates?: string[];
  pushedDates?: string[];
  pulledDates?: string[];
  totalWeeks: number;
  cycleDays: number;
  cyclePattern: string[];
  dayIds?: string[];
  /** The week it reached. */
  currentWeek: number;
  /** "completed": it was finished. "paused": it was shelved part way. */
  status: "completed" | "paused";
  /** "YYYY-MM-DD" its last day: the day it was finished, or for a shelved run
   *  the day before the program was started again. */
  endDate: string;
};

/**
 * A cycle a run of a program ran with before its days were changed (user
 * request, 2026-12-03). The cycle maths has one cycle for every date, so a
 * change of days (one added, one made a rest day, two swapped, the cycle made
 * longer) re-labelled every day gone by: a day added in week 4 read as missed
 * in weeks 1 to 3, a day taken out renumbered its sessions. Each date up to
 * `until` reads its day through the cycle kept here instead
 * (utils/programHolds.ts programAsOf). Kept by the change itself
 * (utils/programCycles.ts withCycleKept, from utils/skippedDates.ts
 * marksAfterEdit, which every change of a program's days goes through).
 */
export type ProgramCycle = {
  /** "YYYY-MM-DD", the last day it was in use: the day before the change
   *  (today always reads the cycle the program has). */
  until: string;
  cycleDays: number;
  cyclePattern: string[];
  dayIds?: string[];
  /** cycleOffset as it was, and how many of the run's holds there were then:
   *  a hold resumed since (or a Set Workout Date, also a hold) moved the offset
   *  on for the cycle after it, never this one. */
  cycleOffset?: number;
  holdsThen: number;
};

export type SavedProgram = {
  id: string;
  name: string;
  totalWeeks: number;
  currentWeek: number;
  /** NOTE: "paused" here means "shelved mid-run, not the active program" — it's
   *  what Make Inactive produces. A temporary hold on the ACTIVE program is
   *  `pausedAt` below, which is a different thing entirely. */
  status: "active" | "completed" | "paused" | "created";
  startDate: string;
  completedDate?: string;
  cycleOffset?: number;
  /** "YYYY-MM-DD" the active program was put on hold; absent means running.
   *  While set, nothing is scheduled from this date onward (utils/workout.ts
   *  resolveDayIndex) and the week counter freezes (getCurrentWeek). Resuming
   *  shifts startDate forward by the paused days, which both preserves the
   *  remaining weeks and lands the cycle back on the paused day — see
   *  utils/programPause.ts. */
  pausedAt?: string;
  /**
   * The holds this run of the program has come back from, oldest first
   * (resumeProgram adds one; activation, a fresh run, clears them). Resuming
   * moves startDate forward by the days held, which re-dates every day before
   * the hold: the program page (utils/programHistory.ts) dropped every session
   * before startDate, and drew the hold's own days as missed. These undo that
   * for a past date (utils/programPause.ts runStartYMD / programAsOf / heldOn).
   * Synced (migration 0043).
   */
  holds?: ProgramHold[];
  /**
   * "YYYY-MM-DD" the program was archived from My Programs; absent means it's
   * in the list. Archiving hides it from My Programs, the send / review
   * pickers and Change Workout Day's other programs, and nothing else: its
   * sessions stay in the Journal and program history, and `status` is left as
   * it was so a restore puts it back exactly where it stood. The active program
   * is never archived (utils/programArchive.ts). Synced (migration 0037).
   */
  archivedAt?: string;
  /**
   * On a copy accepted from someone's send, or joined on a group's Board:
   * whose program it is, as "<sender uid>|<sender's program id>" (the share
   * row's sender and sender_program_id). An update or a re-send of that program
   * lands on this copy by it while it's still to be done (utils/trainerStore.ts
   * copyToUpdate), restored from a backup or not: the phone's own record of
   * which send made which copy is cleared by a restore, and without this the
   * next accept added a second copy (user report, 2026-10-13). One finished,
   * then joined or accepted again, is two with the same origin: which is which
   * is utils/programCopies.ts, never the first that matches. Each load of the
   * shares also links the accepted sends back to it from this
   * (relinkAcceptedShares). On a copy a trainer's review made because the
   * original was gone, it's the review's: the user's own uid and the original's
   * id, so the next accept of that review lands here too. Absent on the user's
   * own programs, on a duplicate, and on copies accepted before it that the
   * launch backfill couldn't link (linkAcceptedCopies). Never sent on: a
   * snapshot leaving the phone drops it. Synced (migration 0044).
   */
  shareOrigin?: string;
  /**
   * The runs before this one, oldest first: added each time a finished or
   * shelved program is made active again (ProgramRun). The program's own fields
   * are always its latest run. The user's own history, so never sent on: a
   * snapshot leaving the phone drops it, a copy accepted from someone starts
   * without, and so does a duplicate. Synced (migration 0047).
   */
  runs?: ProgramRun[];
  /**
   * The cycles this run ran with before its current one, oldest first, each
   * read for the dates up to its `until` (ProgramCycle). A new run starts
   * without (its run keeps them, ProgramRun.cycles), and like runs they're the
   * user's own history: never sent on, a copy accepted or a duplicate starts
   * without. Synced (migration 0077), with the program's days (utils/
   * syncMerge.ts PROGRAM_PARTS "plan").
   */
  cycles?: ProgramCycle[];
  trainingDays: number;
  cycleDays: number;
  cyclePattern: string[];
  /**
   * Stable per-slot ids, parallel to `cyclePattern` (same length, one entry per
   * slot including Rest days). A day's REAL identity: it survives a rename and
   * tells two same-named days apart, which `cyclePattern[i]` alone cannot.
   *
   * Optional — programs written before this field have none, and `dayIdAt`
   * (utils/programDays.ts) synthesizes the same deterministic positional id the
   * one-shot backfill assigns, so the two agree. Reordering the cycle permutes
   * this array alongside cyclePattern; renaming a day never touches it.
   */
  dayIds?: string[];
  /**
   * Dates ("YYYY-MM-DD") the user has explicitly marked as rest, overriding
   * whatever the cycle schedules there. A skipped date resolves to "no workout"
   * everywhere, because `resolveDayIndex` (utils/workout.ts) checks this at the
   * one chokepoint every scheduling path funnels through — Home's week strip and
   * today card, the Workout tab, the notification scheduler, the Progress
   * planned-count and the streak all follow from that single check.
   *
   * Notably a skipped day is NOT a missed workout day for the streak: you chose
   * to rest, so it can't cost you anything (see utils/streak.ts).
   *
   * Stored on the program rather than in its own key so it rides the cloud
   * snapshot and so no resolver needs a new parameter. Skipping a date does not
   * move the cycle — see `pushedDates` for that.
   */
  skippedDates?: string[];
  /**
   * The subset of `skippedDates` that also DELAYS the cycle: every date after a
   * pushed date resolves one cycle-day earlier, so the workout that would have
   * fallen on the pushed date lands the next day and everything after it
   * follows. Always kept as a subset — a pushed date is always skipped.
   *
   * Anchored to a date, deliberately. The obvious implementation is to nudge
   * `cycleOffset`, but that is a phase shift over the WHOLE timeline with no
   * anchor: pushing Tuesday also re-labels Monday, which silently swallows a
   * workout you already did. Counting pushes that fall strictly before the date
   * being resolved (see cycleIndexForDate) leaves everything earlier alone.
   *
   * Undoing a push is removing the date, which restores the original alignment.
   * A push makes the program a day LONGER; `pulledDates` is how that is paid
   * back.
   */
  pushedDates?: string[];
  /**
   * Rest days that absorbed a moved workout — the mirror of `pushedDates`.
   * Everything from a pulled date onward resolves one cycle-day later than the
   * calendar suggests, cancelling the push before it.
   *
   * Never managed directly by the user. "Move to Tomorrow" writes a push on the
   * missed date AND a pull on the next rest day as one action
   * (`planDoItTomorrow`, utils/skippedDates.ts), so the shift ends there and the
   * following week is back on the planned days. Undoing the push removes its
   * pull (`unskipDate`); "Set Workout Date" clears them all (`clearShifts`).
   * Net drift (pushes minus pulls) is `cycleDrift` in utils/cycleDrift.ts.
   *
   * NOT a subset of `skippedDates` — a pulled date still schedules something,
   * namely whatever the next day was going to hold.
   *
   * Only ever recorded against a date the cycle rests on, and only from today
   * onward. `cycleDrift` re-checks that at resolve time, because a push added
   * afterwards can slide a workout onto a date that was a rest when this was
   * written; such a pull goes inert rather than deleting the session.
   */
  pulledDates?: string[];
  workouts: WorkoutMap;
  extraWorkouts?: string[];
};

/**
 * One selectable workout day, resolved to a stable identity. Built by
 * `programDays` / `scopedProgramDays` (utils/programDays.ts, utils/progressStats.ts);
 * every day-scoped query and every day list should carry one of these rather
 * than a bare name string.
 */
export type ProgramDayRef = {
  /** Unique across programs — safe as a React key and as a selection identity. */
  key: string;
  /** The program's `dayIds` entry for this slot (or its positional fallback).
   *  `extra:<name>` for a free workout recorded in `extraWorkouts`. */
  dayId: string;
  /** Index into `cyclePattern`, -1 for an `extraWorkouts` entry or a historical
   *  day (one that has logged sessions but no longer exists in the cycle). */
  index: number;
  /** Display name — `cyclePattern[index]`. Changes freely; never an identity.
   *  For a historical day, the name its most recent session was logged under. */
  label: string;
  programId: string;
  programName: string;
  /** Normalized names of the exercises this day currently programs. Empty for
   *  an `extraWorkouts` entry and for a historical day — neither has a slot to
   *  read a prescription from, so nothing on them counts as "swapped out". */
  programExercises: string[];
  /** True when this day no longer exists in the program's cycle but still has
   *  logged sessions — deleted, or forked away by a rename + exercise change
   *  (see `forkChangedDayIds`). Its sessions are shown as-logged and nothing on
   *  it is compared against a current prescription. */
  isHistorical: boolean;
  /** True for the FIRST day in scope carrying this label. Sessions with no
   *  `dayId` (legacy / pre-backfill) attach here and nowhere else, so they can
   *  never be counted twice across same-named days. */
  absorbsUnidentified: boolean;
  /** True for the first day of its OWN program carrying this label. A session
   *  that names its program but no slot (a custom workout added to it, or one
   *  the dayId backfill couldn't place) attaches here: under "All programs" the
   *  first "Arms" in scope can be another program's. Absent on a ref built by
   *  hand, which then reads `absorbsUnidentified`. */
  firstInProgram?: boolean;
  /** True when another day in scope shares this label, so the UI knows to
   *  qualify the row (e.g. with the cycle-day number) instead of showing two
   *  rows that read identically. */
  duplicateLabel: boolean;
  /** The dates its program ran (utils/progressStats.ts legacyWindowOf): a
   *  session from before program ids counts on it by name only inside them,
   *  as it only belongs to the program inside them. Set by
   *  scopedProgramDays; absent, the name alone decides. */
  legacyWindow?: { from: string | null; to: string | null };
  /**
   * A day of Custom workouts: sessions in no program (free workouts, ones
   * imported from another app, and ones whose program was deleted), under one
   * name (utils/progressStats.ts customWorkoutDays). Its sessions are listed
   * here rather than matched by name, so a day of a program that happens to
   * share the name never takes them, nor they its. `programId` is "" and
   * `dayId` is `custom:<key>`. Absent on every program's day.
   */
  custom?: {
    /** Which custom day it is, the same for every scope that shows it
     *  (utils/programDays.ts customDayKey). */
    key: string;
    sessionIds: ReadonlySet<string>;
    /** The deleted program they were logged under, when it's known
     *  (CompletedWorkout.programName). */
    programName?: string;
    /** They were a program's, one deleted before its name was kept. */
    deletedProgram: boolean;
  };
};
