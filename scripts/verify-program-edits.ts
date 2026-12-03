// Editing a program that's already running must not disturb what has already
// been logged. This suite pins that down for the edits users actually make:
// reordering exercises on a day, swapping an exercise out, doing both, renaming,
// and dragging a day to another cycle slot.
//
// For each edit it checks the whole chain the four interlinked pages read:
//   - the day's stable id (kept, or forked per the documented rule)
//   - the exercises still filed under the day after the save re-keys the map
//   - history still matching the day  (workoutMatchesDay)
//   - previous values on the Workout screen (buildPrevByName)
//   - the per-exercise trend and the day's logged-exercise rows (Progress)
//   - the logged sessions themselves, byte for byte (Journal reads these)
//
// Run:  npx tsx scripts/verify-program-edits.ts
// Exits non-zero (throws) if any assertion fails.

import {
  canonicalizeWorkouts,
  forkChangedDayIds,
  normalizeDayIds,
  programDays,
  arrangeTrainingDays,
  reorderCycleSlots,
  workoutKey,
} from "../utils/programDays";
import { buildPrevByName, buildPrevSetsLookup, getWorkoutForDate, prevDayScopeFor } from "../utils/workout";
import {
  collectExerciseHistory,
  collectLoggedExercisesForDay,
  sessionCountForDay,
  workoutMatchesDay,
} from "../utils/progressStats";
import {
  getCurrentWeek,
  programFinishDate,
  type CompletedWorkout,
  type Exercise,
  type SavedProgram,
  type WorkoutMap,
} from "../constants/programs";
import { addDaysYMD, formatStoredDate, fromYMD, toYMD } from "../utils/dates";
import { marksAfterEdit, planDoItTomorrow, skipDate } from "../utils/skippedDates";
import { buildSessionTracks } from "../utils/sessionTrack";
import { buildProgramHistory } from "../utils/programHistory";
import { calendarWeeks, pastPlanFrom } from "../utils/journalCalendar";
import {
  carryOnProgram,
  completeFinishedRun,
  completeProgram,
  lastWorkoutDate,
  minTotalWeeks,
  programsAfterDeletedSession,
  runFinishedOn,
  sentTotalWeeks,
  withTotalWeeks,
} from "../utils/programLifecycle";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}
function ok(cond: boolean, label: string) { eq(cond, true, label); }

// ─── fixture: a running program with two same-named "Upper" days ──────────────

const ex = (id: string, name: string): Exercise => ({
  id, name, sets: [{ type: "working", reps: "8" }],
});

const UPPER_A = 0; // cycle slot 0, dayId d0
const UPPER_B = 3; // cycle slot 3, dayId d3

const baseCycle = ["Upper", "Lower", "Rest", "Upper", "Lower", "Rest"];
const baseTraining = [true, true, false, true, true, false];
const baseWorkouts: WorkoutMap = {
  "0:Upper": [ex("a1", "Bench Press"), ex("a2", "Barbell Row"), ex("a3", "Curl")],
  "1:Lower": [ex("b1", "Squat")],
  "3:Upper": [ex("c1", "Incline Press"), ex("c2", "Lat Pulldown"), ex("c3", "Curl")],
  "4:Lower": [ex("d1", "Deadlift")],
};

const program: SavedProgram = {
  id: "P", name: "Upper/Lower", totalWeeks: 8, currentWeek: 2, status: "active",
  startDate: "01 Jul 2026", trainingDays: 4, cycleDays: 6,
  cyclePattern: [...baseCycle],
  dayIds: normalizeDayIds(undefined, 6), // d0…d5
  workouts: JSON.parse(JSON.stringify(baseWorkouts)),
};

const set = (w: string, r: string) => ({ type: "working" as const, weight: w, reps: r, done: true });
const session = (
  id: string, date: string, dayId: string, exs: [string, string, string][],
): CompletedWorkout => ({
  id, date, completedAt: `${date}T10:00:00.000Z`,
  workoutName: "Upper", durationSeconds: 3600, programId: "P", dayId,
  exercises: exs.map(([name, w, r]) => ({ name, notes: "", sets: [set(w, r)] })),
});

const history: CompletedWorkout[] = [
  session("s4", "2026-07-18", "d3", [["Incline Press", "42", "8"], ["Lat Pulldown", "52", "10"], ["Curl", "24", "12"]]),
  session("s3", "2026-07-15", "d0", [["Bench Press", "102", "5"], ["Barbell Row", "62", "10"], ["Curl", "20", "12"]]),
  session("s2", "2026-07-11", "d3", [["Incline Press", "40", "8"], ["Lat Pulldown", "50", "10"], ["Curl", "22", "12"]]),
  session("s1", "2026-07-08", "d0", [["Bench Press", "100", "5"], ["Barbell Row", "60", "10"], ["Curl", "20", "12"]]),
];
// The Journal renders logged sessions verbatim. Snapshot it up front so every
// edit below can assert nothing rewrote a single field.
const historyBefore = JSON.stringify(history);

// ─── the builder's save, exactly as new-program.tsx:handleFinish does it ──────

type Edit = {
  cyclePattern?: string[];
  isTrainingDay?: boolean[];
  dayIds?: string[];
  workouts?: WorkoutMap;
};

/** Apply an edit to `program` through the real save pipeline and return the
 *  program that would be written to storage. */
function save(base: SavedProgram, edit: Edit): SavedProgram {
  const cyclePattern = edit.cyclePattern ?? base.cyclePattern;
  const isTrainingDay = edit.isTrainingDay ?? cyclePattern.map(n => n !== "Rest");
  const workouts = edit.workouts ?? base.workouts;
  const dayIds = edit.dayIds ?? base.dayIds!;

  const savedCyclePattern = cyclePattern.map((n, i) => isTrainingDay[i] ? (n.trim() || "Workout") : "Rest");
  const savedWorkouts = canonicalizeWorkouts(workouts, cyclePattern, isTrainingDay);
  const savedDayIds = forkChangedDayIds(
    { cyclePattern: base.cyclePattern, dayIds: base.dayIds!, workouts: base.workouts },
    {
      cyclePattern: savedCyclePattern,
      dayIds: normalizeDayIds(dayIds, savedCyclePattern.length),
      workouts: savedWorkouts,
    },
  );
  return { ...base, cyclePattern: savedCyclePattern, dayIds: savedDayIds, workouts: savedWorkouts };
}

const names = (p: SavedProgram, slot: number) =>
  (p.workouts[workoutKey(slot, p.cyclePattern[slot])] ?? []).map(e => e.name);
const refFor = (p: SavedProgram, dayId: string) =>
  programDays(p).find(d => d.dayId === dayId);

/**
 * Everything downstream of an edit that must survive it, for Upper B.
 * `slot` is where Upper B now sits; `expectAttached` is false only when the day
 * was deliberately forked away from its history.
 */
function checkUpperB(label: string, after: SavedProgram, slot: number, expectAttached = true) {
  const dayId = after.dayIds![slot];
  const ref = refFor(after, dayId);
  ok(!!ref, `${label}: Upper B is still a day of the program`);
  if (!ref) return;

  const scope = prevDayScopeFor(
    { name: ref.label, programId: after.id, dayId: ref.dayId },
    after,
  );
  const prev = buildPrevByName(history, undefined, scope);
  const matched = history.filter(w => workoutMatchesDay(w, ref));

  if (expectAttached) {
    eq(matched.map(w => w.id), ["s4", "s2"], `${label}: both Upper B sessions still match the day`);
    eq(sessionCountForDay(history, ref), 2, `${label}: session count intact`);
    eq(prev["incline press"]?.working, ["42×8"], `${label}: prev is Upper B's own last numbers`);
    eq(prev["curl"]?.working, ["24×12"], `${label}: prev for an exercise on BOTH days stays Upper B's`);
    eq(
      collectExerciseHistory(history, "Incline Press", ref).map(p => p.date),
      ["2026-07-11", "2026-07-18"],
      `${label}: per-exercise trend keeps both sessions`,
    );
  } else {
    eq(matched.map(w => w.id), [], `${label}: forked day starts with no sessions`);
    eq(prev["incline press"], undefined, `${label}: forked day has no previous values yet`);
  }

  // Upper A must be untouched by anything done to Upper B.
  const refA = refFor(after, "d0");
  ok(!!refA, `${label}: Upper A still present`);
  if (refA) {
    eq(
      history.filter(w => workoutMatchesDay(w, refA)).map(w => w.id),
      ["s3", "s1"],
      `${label}: Upper A keeps its own sessions`,
    );
    const prevA = buildPrevByName(history, undefined, prevDayScopeFor(
      { name: refA.label, programId: after.id, dayId: refA.dayId }, after,
    ));
    eq(prevA["bench press"]?.working, ["102×5"], `${label}: Upper A prev untouched`);
    eq(prevA["curl"]?.working, ["20×12"], `${label}: Upper A's Curl is its own, not Upper B's`);
  }

  eq(JSON.stringify(history), historyBefore, `${label}: logged sessions byte-identical (Journal)`);
}

// ─── A. reorder exercises on Upper B ─────────────────────────────────────────
{
  const edit: Edit = {
    workouts: {
      ...program.workouts,
      "3:Upper": [ex("c2", "Lat Pulldown"), ex("c3", "Curl"), ex("c1", "Incline Press")],
    },
  };
  const after = save(program, edit);
  eq(after.dayIds![UPPER_B], "d3", "A reorder exercises: dayId kept (not a different workout)");
  eq(names(after, UPPER_B), ["Lat Pulldown", "Curl", "Incline Press"], "A reorder exercises: new order saved");
  eq(names(after, UPPER_A), ["Bench Press", "Barbell Row", "Curl"], "A reorder exercises: Upper A untouched");
  checkUpperB("A reorder exercises", after, UPPER_B);
  const rows = collectLoggedExercisesForDay(history, refFor(after, "d3")!);
  eq(rows.map(r => r.name).sort(), ["Curl", "Incline Press", "Lat Pulldown"], "A reorder exercises: every logged exercise still listed");
  eq(rows.every(r => r.inProgram), true, "A reorder exercises: nothing reads as swapped out");
}

// ─── B. swap one exercise out on Upper B ─────────────────────────────────────
{
  const edit: Edit = {
    workouts: {
      ...program.workouts,
      "3:Upper": [ex("c1", "Incline Press"), ex("c4", "Cable Row"), ex("c3", "Curl")],
    },
  };
  const after = save(program, edit);
  eq(after.dayIds![UPPER_B], "d3", "B swap exercise: dayId kept (re-stocking alone never forks)");
  eq(names(after, UPPER_B), ["Incline Press", "Cable Row", "Curl"], "B swap exercise: new exercise saved");
  checkUpperB("B swap exercise", after, UPPER_B);

  const rows = collectLoggedExercisesForDay(history, refFor(after, "d3")!);
  const byName = Object.fromEntries(rows.map(r => [r.name, r]));
  eq(byName["Lat Pulldown"]?.inProgram, false, "B swap exercise: dropped exercise flagged Swapped out");
  eq(byName["Lat Pulldown"]?.lastWeight, "52", "B swap exercise: dropped exercise keeps its logged numbers");
  eq(byName["Lat Pulldown"]?.sessionCount, 2, "B swap exercise: dropped exercise keeps its session count");
  eq(byName["Incline Press"]?.inProgram, true, "B swap exercise: kept exercise still in program");
  eq(
    collectExerciseHistory(history, "Lat Pulldown", refFor(after, "d3")!).length,
    2,
    "B swap exercise: dropped exercise's trend is still readable",
  );
  // The exercise swapped IN has no history on this day, so the day's own map
  // has nothing for it. Its card would read its last time on another day,
  // saying where (verify-data-layer), but it's never been done anywhere.
  const scope = prevDayScopeFor({ name: "Upper", programId: "P", dayId: "d3" }, after);
  eq(buildPrevByName(history, undefined, scope)["cable row"], undefined, "B swap exercise: new exercise has no prev of the day's own yet");
  eq(buildPrevSetsLookup(history, undefined, scope)({ name: "Cable Row", programExerciseId: "c4" }), undefined,
    "B swap exercise: never done anywhere, its card reads —");
}

// ─── C. reorder AND swap on Upper B ──────────────────────────────────────────
{
  const edit: Edit = {
    workouts: {
      ...program.workouts,
      "3:Upper": [ex("c3", "Curl"), ex("c4", "Cable Row"), ex("c1", "Incline Press")],
    },
  };
  const after = save(program, edit);
  eq(after.dayIds![UPPER_B], "d3", "C reorder + swap: dayId kept (name unchanged)");
  eq(names(after, UPPER_B), ["Curl", "Cable Row", "Incline Press"], "C reorder + swap: both changes saved");
  checkUpperB("C reorder + swap", after, UPPER_B);
  const byName = Object.fromEntries(
    collectLoggedExercisesForDay(history, refFor(after, "d3")!).map(r => [r.name, r]),
  );
  eq(byName["Lat Pulldown"]?.inProgram, false, "C reorder + swap: dropped exercise still flagged");
  eq(byName["Incline Press"]?.inProgram, true, "C reorder + swap: moved exercise not mistaken for dropped");
}

// ─── D. rename Upper B only ──────────────────────────────────────────────────
{
  const after = save(program, { cyclePattern: ["Upper", "Lower", "Rest", "Upper B", "Lower", "Rest"] });
  eq(after.dayIds![UPPER_B], "d3", "D rename only: dayId kept");
  eq(names(after, UPPER_B), ["Incline Press", "Lat Pulldown", "Curl"], "D rename only: exercises carried onto the new key");
  eq(after.workouts["3:Upper"], undefined, "D rename only: old key is gone, not duplicated");
  checkUpperB("D rename only", after, UPPER_B);
  eq(refFor(after, "d3")!.label, "Upper B", "D rename only: the day now shows its new label");
}

// ─── E. rename AND swap -> the one documented fork ───────────────────────────
{
  const after = save(program, {
    cyclePattern: ["Upper", "Lower", "Rest", "Upper B", "Lower", "Rest"],
    workouts: {
      ...program.workouts,
      "3:Upper": [ex("c1", "Incline Press"), ex("c4", "Cable Row"), ex("c3", "Curl")],
    },
  });
  ok(after.dayIds![UPPER_B] !== "d3", "E rename + swap: a new dayId is minted");
  eq(names(after, UPPER_B), ["Incline Press", "Cable Row", "Curl"], "E rename + swap: exercises still carried by index");
  checkUpperB("E rename + swap", after, UPPER_B, false);
  // The old day survives as a historical row rather than losing its sessions.
  eq(
    history.filter(w => w.dayId === "d3").map(w => w.id),
    ["s4", "s2"],
    "E rename + swap: the old day's sessions keep pointing at d3",
  );
}

// ─── F. rename AND reorder (no exercise added or removed) -> no fork ─────────
{
  const after = save(program, {
    cyclePattern: ["Upper", "Lower", "Rest", "Upper B", "Lower", "Rest"],
    workouts: {
      ...program.workouts,
      "3:Upper": [ex("c3", "Curl"), ex("c1", "Incline Press"), ex("c2", "Lat Pulldown")],
    },
  });
  eq(after.dayIds![UPPER_B], "d3", "F rename + reorder: reordering is not an exercise change, so no fork");
  eq(names(after, UPPER_B), ["Curl", "Incline Press", "Lat Pulldown"], "F rename + reorder: order saved under the new label");
  checkUpperB("F rename + reorder", after, UPPER_B);
}

// ─── G. drag Upper B to another cycle slot ───────────────────────────────────
{
  // Upper B (slot 3) dragged to slot 1: cycle becomes Upper, Upper B, Lower, Rest, Lower, Rest.
  const moved = reorderCycleSlots(3, 1, {
    cyclePattern: program.cyclePattern,
    isTrainingDay: baseTraining,
    dayIds: program.dayIds!,
    workouts: program.workouts,
  });
  eq(moved.cyclePattern, ["Upper", "Upper", "Lower", "Rest", "Lower", "Rest"], "G move day: cycle reordered");
  eq(moved.dayIds, ["d0", "d3", "d1", "d2", "d4", "d5"], "G move day: ids travel with their day");
  eq(moved.isTrainingDay, [true, true, true, false, true, false], "G move day: Training/Rest flags travel too");
  eq(moved.workouts["1:Upper"]?.map(e => e.name), ["Incline Press", "Lat Pulldown", "Curl"], "G move day: exercises re-keyed onto the new slot");
  eq(moved.workouts["2:Lower"]?.map(e => e.name), ["Squat"], "G move day: the days it displaced kept theirs");

  const after = save(program, moved);
  eq(after.dayIds![1], "d3", "G move day: dayId survives the save");
  checkUpperB("G move day", after, 1);
  eq(refFor(after, "d3")!.index, 1, "G move day: the day reports its new cycle position");
}

// ─── H. move a day AND re-stock it in the same edit ──────────────────────────
{
  const moved = reorderCycleSlots(3, 1, {
    cyclePattern: program.cyclePattern,
    isTrainingDay: baseTraining,
    dayIds: program.dayIds!,
    workouts: program.workouts,
  });
  const after = save(program, {
    ...moved,
    workouts: {
      ...moved.workouts,
      "1:Upper": [ex("c4", "Cable Row"), ex("c1", "Incline Press"), ex("c3", "Curl")],
    },
  });
  eq(after.dayIds![1], "d3", "H move + swap: dayId kept (moving isn't a rename)");
  eq(names(after, 1), ["Cable Row", "Incline Press", "Curl"], "H move + swap: new exercises on the new slot");
  checkUpperB("H move + swap", after, 1);
  const byName = Object.fromEntries(
    collectLoggedExercisesForDay(history, refFor(after, "d3")!).map(r => [r.name, r]),
  );
  eq(byName["Lat Pulldown"]?.inProgram, false, "H move + swap: dropped exercise flagged on the moved day");
}

// ─── I. reorder is reversible and never invents ids ──────────────────────────
{
  const cycle = {
    cyclePattern: program.cyclePattern,
    isTrainingDay: baseTraining,
    dayIds: program.dayIds!,
    workouts: program.workouts,
  };
  const there = reorderCycleSlots(3, 1, cycle);
  const back = reorderCycleSlots(1, 3, there);
  eq(back.cyclePattern, cycle.cyclePattern, "I reorder round-trip: cycle restored");
  eq(back.dayIds, cycle.dayIds, "I reorder round-trip: ids restored");
  eq(back.workouts, cycle.workouts, "I reorder round-trip: workouts map restored");
  eq(reorderCycleSlots(2, 2, cycle).dayIds, cycle.dayIds, "I reorder no-op: unchanged");
  eq(reorderCycleSlots(0, 9, cycle).dayIds, cycle.dayIds, "I reorder out of range: unchanged");
  eq(new Set(there.dayIds).size, there.dayIds.length, "I reorder: ids stay unique");
  // The builder's Workouts page lists days in the map's key order.
  eq(Object.keys(there.workouts), ["0:Upper", "1:Upper", "2:Lower", "4:Lower"], "I reorder: the map is in slot order");
}

// ─── I2. reorder the training days, rest days staying (Go to Day's Reorder) ──
{
  // Upper/Lower A/B: Upper A (slot 0) and Upper B (slot 3) the other way round.
  const cycle = {
    cyclePattern: ["Upper A", "Lower A", "Rest", "Upper B", "Lower B", "Rest"],
    isTrainingDay: baseTraining,
    dayIds: program.dayIds!,
    workouts: {
      "0:Upper A": baseWorkouts["0:Upper"],
      "1:Lower A": baseWorkouts["1:Lower"],
      "3:Upper B": baseWorkouts["3:Upper"],
      "4:Lower B": baseWorkouts["4:Lower"],
    },
  };
  const swapped = arrangeTrainingDays([3, 1, 0, 4], cycle);
  eq(swapped.cyclePattern, ["Upper B", "Lower A", "Rest", "Upper A", "Lower B", "Rest"], "I2 swap: the two days trade places");
  eq(swapped.isTrainingDay, baseTraining, "I2 swap: the Training/Rest pattern is untouched");
  eq(swapped.dayIds, ["d3", "d1", "d2", "d0", "d4", "d5"], "I2 swap: ids travel with their day, the rest stay");
  eq(swapped.workouts["0:Upper B"]?.map(e => e.name), ["Incline Press", "Lat Pulldown", "Curl"], "I2 swap: Upper B's exercises came with it");
  eq(swapped.workouts["3:Upper A"]?.map(e => e.name), ["Bench Press", "Barbell Row", "Curl"], "I2 swap: Upper A's exercises came with it");
  eq(Object.keys(swapped.workouts), ["0:Upper B", "1:Lower A", "3:Upper A", "4:Lower B"], "I2 swap: the map is in slot order");
  eq(arrangeTrainingDays([3, 1, 0, 4], swapped), cycle, "I2 swap twice: back as it was");

  // Upper A dragged from first to third: the days between move up a place,
  // the rest day between them staying where it is.
  const moved = arrangeTrainingDays([1, 3, 0, 4], cycle);
  eq(moved.cyclePattern, ["Lower A", "Upper B", "Rest", "Upper A", "Lower B", "Rest"], "I2 move: Upper A third, the others up a place");
  eq(moved.dayIds, ["d1", "d3", "d2", "d0", "d4", "d5"], "I2 move: ids travel with their day, the rest day's stays");
  eq(moved.workouts["1:Upper B"]?.map(e => e.name), ["Incline Press", "Lat Pulldown", "Curl"], "I2 move: Upper B's exercises came with it");

  eq(arrangeTrainingDays([0, 1, 3, 4], cycle), cycle, "I2 same order: unchanged");
  eq(arrangeTrainingDays([0, 2, 3, 4], cycle), cycle, "I2 a rest slot in the order: unchanged");
  eq(arrangeTrainingDays([3, 1, 0], cycle), cycle, "I2 a day left out: unchanged");

  // The same edit on the fixture's two same-named Upper days, through the save.
  const fixture = {
    cyclePattern: program.cyclePattern,
    isTrainingDay: baseTraining,
    dayIds: program.dayIds!,
    workouts: program.workouts,
  };
  const after = save(program, arrangeTrainingDays([UPPER_B, 1, UPPER_A, 4], fixture));
  eq(after.dayIds![UPPER_A], "d3", "I2 swap: Upper B's id survives the save in Upper A's slot (no fork)");
  checkUpperB("I2 swap", after, UPPER_A);
  eq(JSON.stringify(history), historyBefore, "I2 swap: logged sessions untouched");
}

// ─── J. a mid-session swap/reorder is a session edit, never a program edit ───
{
  // The Workout screen mutates only its in-memory workoutInfo, and the finished
  // session records what was actually performed. The program is not rewritten,
  // and the Journal reads the session, so it shows the swap.
  const performed: CompletedWorkout = {
    id: "s5", date: "2026-07-22", completedAt: "2026-07-22T10:00:00.000Z",
    workoutName: "Upper", durationSeconds: 3600, programId: "P", dayId: "d3",
    exercises: [
      { name: "Curl", notes: "", sets: [set("26", "12")] },            // reordered to first
      { name: "Machine Row", notes: "", sets: [set("55", "10")] },     // swapped in for Lat Pulldown
      { name: "Incline Press", notes: "", sets: [set("44", "8")] },
    ],
  };
  const withSession = [performed, ...history];
  const ref = refFor(program, "d3")!;
  eq(
    collectLoggedExercisesForDay(withSession, ref).find(r => r.name === "Machine Row")?.inProgram,
    false,
    "J mid-session swap: the substitute is logged and flagged as not programmed",
  );
  eq(
    withSession[0].exercises.map(e => e.name),
    ["Curl", "Machine Row", "Incline Press"],
    "J mid-session reorder: the Journal entry lists exercises in the order performed",
  );
  eq(
    names(program, UPPER_B),
    ["Incline Press", "Lat Pulldown", "Curl"],
    "J mid-session swap: the program itself is untouched",
  );
  const scope = prevDayScopeFor({ name: "Upper", programId: "P", dayId: "d3" }, program);
  eq(buildPrevByName(withSession, undefined, scope)["incline press"]?.working, ["44×8"], "J mid-session: next time prev comes from the session just logged");
  eq(buildPrevByName(withSession, undefined, scope)["machine row"]?.working, ["55×10"], "J mid-session: the substitute now has prev on this day");
}

// ─── K. an edit never moves the program's own progress ───────────────────────
{
  // new-program.tsx:handleFinish (edit mode) spreads the stored program and
  // overwrites only name/weeks/cycle/dayIds/workouts. Everything that decides
  // WHERE in the cycle the user is, and how far through the program, is carried
  // through untouched — editing a running program must not restart it.
  const running: SavedProgram = {
    ...program,
    startDate: "01 Jul 2026", currentWeek: 3, status: "active",
    cycleOffset: 2, extraWorkouts: ["Sunday Conditioning"], pausedAt: "2026-07-20",
  };
  const after = save(running, {
    cyclePattern: ["Upper", "Lower", "Rest", "Upper B", "Lower", "Rest"],
    workouts: {
      ...running.workouts,
      "3:Upper": [ex("c3", "Curl"), ex("c1", "Incline Press"), ex("c2", "Lat Pulldown")],
    },
  });
  eq(after.startDate, "01 Jul 2026", "K edit: startDate untouched (the cycle doesn't restart)");
  eq(after.currentWeek, 3, "K edit: week counter untouched");
  eq(after.status, "active", "K edit: status untouched");
  eq(after.cycleOffset, 2, "K edit: cycleOffset untouched (day alignment holds)");
  eq(after.pausedAt, "2026-07-20", "K edit: an active hold survives the edit");
  eq(after.extraWorkouts, ["Sunday Conditioning"], "K edit: attached free workouts survive");
  eq(after.id, "P", "K edit: same program, not a new one");
}

// ─── L. the trainer's view of a client's day ─────────────────────────────────
{
  // app/trainer/client/[id].tsx renders the SAME <ProgressView> the user's own
  // Progress tab does, over ClientData.{workoutHistory, programs}. So "does the
  // trainer see what the client logged" reduces to: were they handed both halves?
  //
  // Client swapped Lat Pulldown out for Cable Row on Upper B, mid-program.
  const clientProgram = save(program, {
    workouts: {
      ...program.workouts,
      "3:Upper": [ex("c1", "Incline Press"), ex("c4", "Cable Row"), ex("c3", "Curl")],
    },
  });
  const day = refFor(clientProgram, "d3")!;

  // Both halves present: the trainer's rows are the client's rows, exactly.
  const trainerRows = collectLoggedExercisesForDay(history, day);
  const byName = Object.fromEntries(trainerRows.map(r => [r.name, r]));
  eq(byName["Incline Press"]?.lastWeight, "42", "L trainer view: current exercise shows the client's last weight");
  eq(byName["Incline Press"]?.lastReps, "8", "L trainer view: ...and reps");
  eq(byName["Lat Pulldown"]?.inProgram, false, "L trainer view: the swapped-out exercise is flagged");
  eq(byName["Lat Pulldown"]?.lastWeight, "52", "L trainer view: the swapped-out exercise keeps its logged numbers");
  eq(byName["Curl"]?.lastWeight, "24", "L trainer view: Upper B's Curl, not Upper A's");
  eq(sessionCountForDay(history, day), 2, "L trainer view: session count matches the client's");

  // The half that is easy to forget. Programs missing (or not yet synced) and
  // the per-day breakdown — the ONLY place "Swapped out" and per-day numbers
  // live — comes back empty, even though every session is still in scope.
  const noPrograms = programDays({ ...clientProgram, cyclePattern: [], dayIds: [], workouts: {} });
  eq(noPrograms, [], "L trainer view: no client programs -> no day rows at all");
  eq(
    history.filter(w => w.programId === "P").length,
    4,
    "L trainer view: ...even though the sessions themselves are still there",
  );
}

// ─── M. the program's length, and its run ending ─────────────────────────────
//
// Extended or shortened mid-run, at its end, or once finished (user request,
// 2026-11-05): the week it's in, its finish date, every session's number and
// its page hold, it never goes shorter than its run has reached, it ends by
// itself once its last session is done, and adding weeks to a finished one
// carries it on (utils/programLifecycle.ts). Read against the real clock: the
// program is laid out back from today.
{
  const TODAY = toYMD(new Date());
  const CYCLE = ["Push", "Pull", "Legs", "Rest", "Upper", "Lower", "Rest"];
  const run = (over: Partial<SavedProgram>, daysAgo: number): SavedProgram => {
    const workouts: WorkoutMap = {};
    CYCLE.forEach((n, i) => { if (n !== "Rest") workouts[workoutKey(i, n)] = [ex(`m${i}`, "Bench Press")]; });
    return {
      id: "L", name: "Length", totalWeeks: 8, currentWeek: 1, status: "active",
      startDate: formatStoredDate(fromYMD(addDaysYMD(TODAY, -daysAgo))!),
      trainingDays: 5, cycleDays: 7, cyclePattern: CYCLE, dayIds: CYCLE.map((_, i) => `l${i}`), workouts, ...over,
    };
  };
  const session = (p: SavedProgram, ymd: string, programId = p.id): CompletedWorkout => {
    const w = getWorkoutForDate(p, ymd);
    return { id: `s${ymd}`, date: ymd, completedAt: `${ymd}T09:00:00.000Z`, workoutName: w?.name ?? "Custom", durationSeconds: 3600, exercises: [], programId, dayId: w?.dayId };
  };
  /** A session on every workout day from `fromAgo` days ago to `toAgo`. */
  const trained = (p: SavedProgram, fromAgo: number, toAgo: number): CompletedWorkout[] => {
    const out: CompletedWorkout[] = [];
    for (let d = fromAgo; d >= toAgo; d--) {
      const ymd = addDaysYMD(TODAY, -d);
      if (getWorkoutForDate(p, ymd)) out.push(session(p, ymd));
    }
    return out;
  };
  const finishOf = (p: SavedProgram) => toYMD(programFinishDate(p)!);
  // The builder's save of a new length (new-program.tsx doUpdate).
  const lengthen = (p: SavedProgram, weeks: number) => marksAfterEdit(p, { ...withTotalWeeks(p, weeks) }, TODAY);
  const numbers = (p: SavedProgram, h: CompletedWorkout[]) => {
    const tracks = buildSessionTracks(h, [p], TODAY);
    return h.map(w => tracks.numberById[w.id]);
  };
  const shared = (p: SavedProgram, h: CompletedWorkout[]) => {
    const tracks = buildSessionTracks(h, [p], TODAY);
    return h.length - new Set(h.map(w => `${w.dayId}#${tracks.numberById[w.id]}`)).size;
  };

  // Mid-run, in week 5 of 8 with every workout trained. Begun on the Monday
  // four weeks before this one, so it's in week 5 whatever day today is, and
  // made 5 weeks it finishes this Sunday: its page's week is then the same.
  // Begun 30 days back, a 5-week finish fell before this week's Sunday on a
  // Monday or Tuesday, and the days after it read off (rightly), so the check
  // failed two days a week (found 2026-11-16, a Monday).
  const midAgo = 28 + (fromYMD(TODAY)!.getDay() + 6) % 7;
  const mid = run({}, midAgo);
  const midHistory = trained(mid, midAgo, 1);
  const midPage = buildProgramHistory(mid, midHistory, TODAY);
  for (const weeks of [10, 6, 5]) {
    const edited = lengthen(mid, weeks);
    eq(edited.totalWeeks, weeks, `M ${weeks} weeks mid-run: saved as asked`);
    eq(getCurrentWeek(edited), getCurrentWeek(mid), `M ${weeks} weeks mid-run: still in the week it was in`);
    eq(finishOf(edited), addDaysYMD(finishOf(mid), (weeks - 8) * 7), `M ${weeks} weeks mid-run: the finish moves a week a week`);
    eq(numbers(edited, midHistory), numbers(mid, midHistory), `M ${weeks} weeks mid-run: every session keeps its number`);
    eq(buildSessionTracks(midHistory, [edited], TODAY).totalById[midHistory[0].id], weeks, `M ${weeks} weeks mid-run: a day's dots are its weeks`);
    eq(buildProgramHistory(edited, midHistory, TODAY), midPage, `M ${weeks} weeks mid-run: its page reads the same`);
    eq(getWorkoutForDate(edited, TODAY)?.dayId, getWorkoutForDate(mid, TODAY)?.dayId, `M ${weeks} weeks mid-run: today's workout stays`);
  }

  // Never shorter than its run has reached (user decision, 2026-11-05).
  eq(minTotalWeeks(mid), 5, "M floor: a run in week 5 can't be shorter than 5 weeks");
  eq(withTotalWeeks(mid, 3).totalWeeks, 5, "M floor: asked for 3, it stays 5");
  eq(shared(lengthen(mid, 3), midHistory), 0, "M floor: so no session shares a number with another");
  eq(minTotalWeeks(run({ pausedAt: addDaysYMD(TODAY, -10), currentWeek: 4 }, 35)), 4, "M floor: on hold, the week it was held in");
  eq(minTotalWeeks(run({ status: "paused", currentWeek: 6 }, 40)), 6, "M floor: shelved, the week it stopped in");
  eq(minTotalWeeks(run({ status: "completed", currentWeek: 8, completedDate: "01 Oct 2026" }, 60)), 8, "M floor: finished, the weeks it ran");
  eq(minTotalWeeks(run({ status: "created", currentWeek: 0 }, 0)), 1, "M floor: never run, a week");
  eq(sentTotalWeeks(mid, 3), 5, "M sent: a trainer's shorter version stops at the week the run is in");
  eq(sentTotalWeeks(mid, 10), 10, "M sent: ...and a longer one is taken");
  eq(sentTotalWeeks(run({ status: "completed", currentWeek: 8, completedDate: "01 Oct 2026" }, 60), 10), 8, "M sent: a finished copy keeps the length it ran");

  // Past its end, still active (from before programs ended by themselves):
  // more weeks and the week counts on, every session on its own number.
  const over = run({}, 62);
  const overHistory = trained(over, 62, 1);
  const extended = lengthen(over, 10);
  eq(getCurrentWeek(extended), 9, "M past the end: more weeks and the week counts on");
  eq(shared(extended, overHistory), 0, "M past the end: every session on its own number");

  // Nothing is scheduled past the last day: Home's week, the reminders and the
  // calendars stop where the run does.
  const last = finishOf(mid);
  ok([1, 2, 3, 4, 5, 6, 7].every(d => getWorkoutForDate(mid, addDaysYMD(last, d)) === null), "M end: nothing scheduled after the last day");
  ok(getWorkoutForDate(mid, lastWorkoutDate(mid)!) !== null, "M end: the last workout day still is one");

  // The last workout: the last day the run schedules one on, moves and rests
  // included. A program 50 days in is in its last week.
  const closing = run({}, 50);
  const lastDay = lastWorkoutDate(closing)!;
  ok(lastDay <= finishOf(closing) && getWorkoutForDate(closing, lastDay) !== null, "M last: a workout on or before the finish");
  ok([1, 2, 3].every(d => addDaysYMD(lastDay, d) > finishOf(closing) || getWorkoutForDate(closing, addDaysYMD(lastDay, d)) === null), "M last: ...with none after it");
  const restedLast = skipDate(closing, lastDay);
  eq(lastWorkoutDate(restedLast), lastDay, "M last: the last workout made a rest day, it's still the last (resting isn't finishing)");
  const movedLast = planDoItTomorrow(closing, lastDay).program;
  eq(lastWorkoutDate(movedLast), addDaysYMD(lastDay, 1), "M last: the last workout moved on a day, it's last there");

  // Ending by itself (user decision, 2026-11-05).
  const before = trained(closing, 50, 1).filter(w => w.date < lastDay);
  eq(runFinishedOn(closing, before, addDaysYMD(lastDay, -1)), null, "M ends: not before its last session");
  eq(runFinishedOn(closing, [...before, session(closing, lastDay)], lastDay), lastDay, "M ends: on the day its last session is done");
  eq(runFinishedOn(closing, before, lastDay), null, "M ends: its last day, not done yet, it runs");
  const dayAfterEnd = addDaysYMD(finishOf(closing), 1);
  eq(runFinishedOn(closing, [...before, { ...session(closing, dayAfterEnd), date: dayAfterEnd }], dayAfterEnd), dayAfterEnd, "M ends: the last session done a day late, that day");
  eq(runFinishedOn(closing, before, finishOf(closing)), null, "M ends: missed, it runs through its last day");
  eq(runFinishedOn(closing, before, dayAfterEnd), finishOf(closing), "M ends: missed, it finishes on its last day once that's gone by");
  eq(runFinishedOn({ ...closing, pausedAt: lastDay }, before, addDaysYMD(finishOf(closing), 10)), null, "M ends: never while held");
  eq(runFinishedOn(closing, [...before, session(closing, lastDay, "")], lastDay), null, "M ends: a custom workout in no program isn't its last session");
  eq(runFinishedOn(restedLast, before, lastDay), null, "M ends: its last workout made a rest day, it runs on (that day can be put back)");
  eq(runFinishedOn(restedLast, before, dayAfterEnd), finishOf(closing), "M ends: ...and finishes once its last day has gone by");
  const done = completeFinishedRun([closing], [...before, session(closing, lastDay)], lastDay);
  const ended = done.programs[0];
  eq([ended.status, ended.currentWeek, ended.completedDate], ["completed", 8, formatStoredDate(fromYMD(lastDay)!)], "M ends: complete, all its weeks, that day");
  eq(done.finished?.week, 8, "M ends: ran its full length, so it earns the achievement");
  eq(getCurrentWeek(ended), 8, "M ends: reads Completed 8 of 8");
  eq(completeFinishedRun([closing], before, lastDay).programs[0], closing, "M ends: nothing to finish, nothing changes");

  // Its last workout skipped, it ends once its last day has gone by, and that
  // workout reads missed on the calendars from then on (user decision,
  // 2026-11-06): read against the run that was going that day, not the
  // program active now (none, or the next one).
  {
    const skipped = completeFinishedRun([closing], before, dayAfterEnd).programs;
    eq(skipped[0].status, "completed", "M missed last: complete once its last day has gone by");
    const trainedDates = new Set(before.map(w => w.date));
    const dayOn = (programs: SavedProgram[], ymd: string) => {
      const [y, m] = ymd.split("-").map(Number);
      return calendarWeeks(y, m - 1, dayAfterEnd, trainedDates, programs.find(p => p.status === "active") ?? null, pastPlanFrom(programs, before))
        .flatMap(w => w.days).find(d => d?.date === ymd)?.state;
    };
    eq(dayOn(skipped, lastDay), "missed", "M missed last: the calendar shows it missed, with no program active");
    const next: SavedProgram = { ...closing, id: "next", startDate: formatStoredDate(fromYMD(dayAfterEnd)!), runs: undefined };
    eq(dayOn([...skipped, next], lastDay), "missed", "M missed last: ...and once the next program is active");
    const restDay = [1, 2, 3, 4, 5, 6].map(d => addDaysYMD(lastDay, -d)).find(d => !trainedDates.has(d) && getWorkoutForDate(closing, d) === null);
    if (restDay) eq(dayOn([...skipped, next], restDay), "rest", "M missed last: a rest day of the finished program still reads rest");
  }

  // Delete & Redo on the session that ended it: picked back up.
  const finalSession = session(closing, lastDay);
  const lastDayNoon = new Date(`${lastDay}T12:00:00`);
  const reopened = programsAfterDeletedSession([ended], finalSession, before, lastDayNoon)[0];
  eq([reopened.status, reopened.completedDate], ["active", undefined], "M redo: deleting the session that ended it picks it back up");
  eq(programsAfterDeletedSession([ended], finalSession, [...before, { ...finalSession, id: "again" }], lastDayNoon)[0], ended, "M redo: another session on its last day, it stays ended");
  eq(programsAfterDeletedSession([ended, { ...mid, id: "other" }], finalSession, before, lastDayNoon)[0], ended, "M redo: another program active since, it stays ended");
  const early = { ...completeProgram([closing], closing.id, formatStoredDate(fromYMD(addDaysYMD(lastDay, -2))!)).programs[0] };
  eq(programsAfterDeletedSession([early], session(closing, addDaysYMD(lastDay, -2)), before, lastDayNoon)[0], early, "M redo: ended early with Mark Complete, it stays ended");
  eq(programsAfterDeletedSession([ended], finalSession, before, new Date(`${addDaysYMD(finishOf(closing), 1)}T12:00:00`))[0], ended, "M redo: its last day gone by, it stays ended");
  // An archived program is never the active one: archived since it ended, it
  // stays in the archive (found by the solo flows, 2026-11-21: it came back
  // active and archived).
  const archivedEnded = { ...ended, archivedAt: lastDay };
  eq(programsAfterDeletedSession([archivedEnded], finalSession, before, lastDayNoon)[0], archivedEnded, "M redo: archived since it ended, it stays in the archive");

  // Carried on: more weeks on a finished program (user decision, 2026-11-05).
  // Finished on its last session, carried on 9 days later at 10 weeks.
  const finishedHistory = [...before, finalSession];
  const later = addDaysYMD(lastDay, 9);
  const tenWeeks = (p: SavedProgram): SavedProgram => ({ ...p, totalWeeks: 10 });
  const carry = carryOnProgram([ended, { ...mid, id: "other" }], ended.id, tenWeeks, finishedHistory, later);
  const carried = carry.programs[0];
  eq(carried.status, "active", "M carry on: it's the active program again");
  eq(carry.programs[1].status, "paused", "M carry on: the one active till then is shelved where it was");
  eq(carried.holds?.at(-1), { from: addDaysYMD(lastDay, 1), to: later, shift: 8, offsetShift: 0 }, "M carry on: the days since it ended read as a hold");
  eq(getCurrentWeek(carried, new Date(`${later}T12:00:00`)), getCurrentWeek(closing, new Date(`${addDaysYMD(lastDay, 1)}T12:00:00`)), "M carry on: today is the day after the one it ended on");
  eq(getWorkoutForDate(carried, later)?.dayId, getWorkoutForDate(closing, addDaysYMD(lastDay, 1))?.dayId, "M carry on: ...and schedules what that day did");
  eq(finishOf(carried), addDaysYMD(finishOf(closing), 8 + 14), "M carry on: the finish is the two weeks on, past the days held");
  eq(numbers(carried, finishedHistory), numbers(closing, finishedHistory), "M carry on: every session keeps its number");
  const gap = buildProgramHistory(carried, finishedHistory, later).weeks.flatMap(w => w.days).filter(d => d.ymd > lastDay && d.ymd < later);
  ok(gap.length > 0 && gap.every(d => d.state === "held" || d.state === "rest"), "M carry on: nothing in the days it was done reads as missed");
  // Trained on past its end before programs ended by themselves, then ended
  // by the update: carried on from its last session, the days trained its own.
  const kept = { ...session(closing, addDaysYMD(lastDay, 3)), date: addDaysYMD(lastDay, 3), id: "kept" };
  const legacy = carryOnProgram([ended], ended.id, tenWeeks, [...finishedHistory, kept], later).programs[0];
  eq(legacy.holds?.at(-1)?.from, addDaysYMD(lastDay, 4), "M carry on: from the last session logged after it ended");
  // Not one done while another program ran: a one-off of its day (Change
  // Workout Day, the Journal). Those days were never its own: carried on, they're
  // held, through the one-off done today, it picks up tomorrow, and the one-off
  // keeps its number. Counted its own, the days came back as its run's, read
  // as missed, and the one-off moved on to the occurrence they brought (found
  // by the solo flows, 2026-11-26).
  {
    const offDay = addDaysYMD(lastDay, 9);
    const running: SavedProgram = { ...run({}, 0), id: "R", startDate: formatStoredDate(fromYMD(addDaysYMD(lastDay, 3))!) };
    const oneOff: CompletedWorkout = { ...session(closing, lastDay), id: "one-off", date: offDay, completedAt: `${offDay}T09:00:00.000Z` };
    const h = [...finishedHistory, oneOff];
    const numbersAmong = (programs: SavedProgram[]) => {
      const tracks = buildSessionTracks(h, programs, offDay);
      return h.map(w => tracks.numberById[w.id]);
    };
    const carriedPrograms = carryOnProgram([ended, running], ended.id, tenWeeks, h, offDay).programs;
    const back = carriedPrograms[0];
    eq(back.holds?.at(-1), { from: addDaysYMD(lastDay, 1), to: addDaysYMD(offDay, 1), shift: 9, offsetShift: 0 },
      "M carry on one-off: the days since it ended held, through the one-off done today");
    eq(getWorkoutForDate(back, addDaysYMD(offDay, 1))?.dayId, getWorkoutForDate(tenWeeks(closing), addDaysYMD(lastDay, 1))?.dayId,
      "M carry on one-off: ...and tomorrow is the day after the one it ended on");
    eq(numbersAmong(carriedPrograms), numbersAmong([ended, running]), "M carry on one-off: every session keeps its number, the one-off too");
    const between = buildProgramHistory(back, h, offDay).weeks.flatMap(w => w.days).filter(d => d.ymd > lastDay && d.ymd < offDay);
    ok(between.length > 0 && between.every(d => d.state === "held" || d.state === "rest"), "M carry on one-off: nothing in the days since it ended reads as missed");
  }
  // A shelved program's one-off later on doesn't stretch its run over the days
  // it wasn't run: it stopped when the next program began (programRunOn). Its
  // last session standing in for its end, the finished program's own days
  // trained on after it ended read as the shelved one's (found by a code
  // review, 2026-11-26).
  {
    const shelved: SavedProgram = { ...run({}, 70), id: "S", status: "paused" };
    const keptOn: CompletedWorkout = { ...session(closing, addDaysYMD(lastDay, 2)), id: "kept-2", date: addDaysYMD(lastDay, 2) };
    const theirs: CompletedWorkout = { ...session(shelved, addDaysYMD(lastDay, 5), "S"), id: "theirs", date: addDaysYMD(lastDay, 5) };
    const back = carryOnProgram([ended, shelved], ended.id, tenWeeks, [...finishedHistory, keptOn, theirs], later).programs[0];
    eq(back.holds?.at(-1)?.from, addDaysYMD(lastDay, 3), "M carry on: a shelved program's later one-off leaves it its own days");
  }

  // Its last session done late, past its plan's last day, which ended it: the
  // plan's last, late. Carried on, it keeps its number, the days past the plan
  // up to it held, and the run picks up after it: tomorrow when it was done
  // today, else today. Carried on from the day after it, those days came back
  // as the run's own and it moved on to the occurrence they brought (Push's
  // 3rd read as its 4th, the 3rd missed: found by the solo flows, 2026-11-21).
  // Read off the program as it finished: made longer first, its plan's last
  // day was the new length's.
  {
    const past = run({}, 70);
    const planEnd = finishOf(past);
    const pastLast = lastWorkoutDate(past)!;
    const lateDay = addDaysYMD(planEnd, 2);
    const late: CompletedWorkout = { ...session(past, pastLast), id: "late", date: lateDay, completedAt: `${lateDay}T09:00:00.000Z` };
    const lateHistory = [...trained(past, 70, 1).filter(w => w.date < pastLast), late];
    const lateDone = completeFinishedRun([past], lateHistory, lateDay).programs[0];
    eq([lateDone.status, lateDone.completedDate], ["completed", formatStoredDate(fromYMD(lateDay)!)], "M carry on late: it ended the day its last session was done, late");
    const numbersOn = (p: SavedProgram, today: string) => {
      const tracks = buildSessionTracks(lateHistory, [p], today);
      return lateHistory.map(w => tracks.numberById[w.id]);
    };
    const sameDay = carryOnProgram([lateDone], lateDone.id, tenWeeks, lateHistory, lateDay).programs[0];
    eq(numbersOn(sameDay, lateDay), numbersOn(lateDone, lateDay), "M carry on late: carried on that day, every session keeps its number");
    eq(sameDay.holds?.at(-1), { from: addDaysYMD(planEnd, 1), to: addDaysYMD(lateDay, 1), shift: 2, offsetShift: 0 },
      "M carry on late: ...the days past its plan held, through the day of that session");
    eq(getWorkoutForDate(sameDay, addDaysYMD(lateDay, 1))?.dayId, getWorkoutForDate(tenWeeks(past), addDaysYMD(planEnd, 1))?.dayId,
      "M carry on late: ...and tomorrow is what the day after its plan would have been");
    const daysOn = addDaysYMD(lateDay, 4);
    const laterOn = carryOnProgram([lateDone], lateDone.id, tenWeeks, lateHistory, daysOn).programs[0];
    eq(numbersOn(laterOn, daysOn), numbersOn(lateDone, daysOn), "M carry on late: carried on days later, every session keeps its number");
    eq(laterOn.holds?.at(-1), { from: addDaysYMD(planEnd, 1), to: daysOn, shift: 5, offsetShift: 0 }, "M carry on late: ...and it picks up today");
  }

  // Finished while held, then carried on: back where the hold began, in the
  // week it was held in, the days held and the days since one hold. Carried on
  // from the day after it finished, the days held counted as its own, so it
  // came back a week on and finished early (found by the solo flows,
  // 2026-11-17).
  {
    const heldFrom = addDaysYMD(TODAY, -12);
    const going = run({}, 20);
    const heldWeek = getCurrentWeek(going, fromYMD(heldFrom)!);
    const onHold = { ...going, pausedAt: heldFrom, currentWeek: heldWeek };
    const doneHeld = completeProgram([onHold], onHold.id, formatStoredDate(fromYMD(addDaysYMD(TODAY, -3))!)).programs[0];
    const back = carryOnProgram([doneHeld], doneHeld.id, tenWeeks, [], TODAY).programs[0];
    eq([back.status, getCurrentWeek(back, fromYMD(TODAY)!)], ["active", heldWeek], "M carry on held: back in the week it was held in");
    eq(getWorkoutForDate(back, TODAY)?.dayId, getWorkoutForDate(going, heldFrom)?.dayId, "M carry on held: ...on the day it was held on");
    eq(back.holds, [{ from: heldFrom, to: TODAY, shift: 12, offsetShift: 0 }], "M carry on held: the days held and since, one hold");
    eq(finishOf(back), addDaysYMD(finishOf(going), 12 + 14), "M carry on held: the finish is the two weeks on, past the days held");
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  throw new Error("program-edit invariants violated");
}
console.log(`\n${passed} passed, 0 failed`);
console.log("✓ program-edit invariants hold");
