// Lightweight, framework-free verification of the pure data-layer functions in
// utils/workout.ts (which only depend on utils/dates.ts). These power "today's
// workout" resolution and the "previous values" shown while logging, so they
// must stay correct as we head into the Supabase backend.
//
// Run:  npx tsx scripts/verify-data-layer.ts
// Exits non-zero (throws) if any assertion fails.

import {
  resolveDayIndex,
  getWorkoutForDate,
  getTodaysWorkout,
  resolveTodayWorkout,
  resolveWorkoutForDate,
  getEffectiveToday,
  buildPrevByName,
  buildPrevNotesByName,
  prevDayScopeFor,
  swapOrigin,
  buildPrevNoteLookup,
  buildPrevSetsLookup,
  buildPrevSessionNote,
  prevHintsForRows,
  finishedSessionPrev,
  finishedSessionPrevSets,
  prevFromName,
  sessionShownOn,
  type PrevSource,
} from "../utils/workout";
import { exerciseKey } from "../utils/exerciseNames";
import { addDaysYMD, parseStoredDate, formatStoredDate, todayYMD, sessionTimeRange, sessionTimes, sessionWhen, fmtAgo, fmtDayDate } from "../utils/dates";
import { LONG_SESSION_MINS, sessionTimesWarning, stampSession, timeValFromDate } from "../utils/sessionTime";
import { fillDownRows } from "../utils/setRows";
import {
  formatWeightForDisplay, parseWeightToKg, migrateWeightLbToKg, trimNumber, typedNumber, loggedKg, localeUsesPounds,
  reinterpretWeightUnit, keepSavedKg, clearlyMore, SAME_KG,
  KG_PER_LB, prescribedWeight, prescribedPlaceholder, stampWeightUnits, formatPrevHint,
} from "../utils/units";
import { migrateHistoryWeights, migrateProgramWeights } from "../utils/weightMigration";
import { dayPickOver, keepsHeldSession, sameWorkout, workoutGoesMessage, type SessionWorkout } from "../utils/heldSession";
import { stampHolds } from "../utils/holdMigration";
import { assignProgramDayIds, backfillHistoryDayIds, resolveHistoricDayId } from "../utils/dayIdMigration";
import {
  canonicalizeWorkouts, dayIdAt, dayLabel, forkChangedDayIds,
  normalizeDayIds, parseDayKey, trainingDayKeys, readsAsRest, trainingDayName,
} from "../utils/programDays";
import {
  programToRow, programFromRow,
  workoutToRow, workoutFromRow,
  journalToRow, journalFromRow,
  customToRow, customFromRow,
  toReplaceUserDataPayload,
} from "../lib/mappers";
import type { CompletedWorkout, SavedProgram, WorkoutMap } from "../constants/programs";
import type { ProgramRow, WorkoutRow, JournalRow, CustomExerciseRow } from "../lib/database.types";
import type { JournalEntry } from "../constants/journal";
import type { CustomExercise } from "../constants/exercises";

let passed = 0;
const failures: string[] = [];

function check(cond: boolean, msg: string): void {
  if (cond) passed++;
  else failures.push(msg);
}
function eq(actual: unknown, expected: unknown, msg: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(a === e, `${msg}\n      expected ${e}\n      got      ${a}`);
}

function makeProgram(partial: Partial<SavedProgram> = {}): SavedProgram {
  return {
    id: "p1",
    name: "Test",
    totalWeeks: 8,
    currentWeek: 1,
    status: "active",
    startDate: "01 Jan 2026",
    trainingDays: 3,
    cycleDays: 7,
    cyclePattern: ["Push", "Pull", "Legs", "Rest", "Push", "Pull", "Rest"],
    workouts: {
      "0:Push": [{ id: "e1", name: "Bench Press", sets: [{ type: "working", reps: "5" }] }],
      "1:Pull": [{ id: "e2", name: "Row", sets: [{ type: "working", reps: "8" }] }],
      "2:Legs": [],
    },
    ...partial,
  };
}

function makeWorkout(id: string, completedAt: string, exName: string, weight: string, reps: string): CompletedWorkout {
  return {
    id,
    date: completedAt.slice(0, 10),
    completedAt,
    workoutName: "Push",
    durationSeconds: 0,
    exercises: [{ name: exName, notes: "", sets: [{ type: "working", weight, reps, done: true }] }],
  };
}

// ── parseStoredDate: strict, null on junk ──────────────────────────────────────
eq(parseStoredDate("garbage"), null, "parseStoredDate junk -> null");
eq(parseStoredDate("32 Jan 2026"), null, "parseStoredDate day>31 -> null");
eq(parseStoredDate("01 Xyz 2026"), null, "parseStoredDate bad month -> null");
eq(parseStoredDate(""), null, "parseStoredDate empty -> null");
eq(parseStoredDate(undefined), null, "parseStoredDate undefined -> null");
check(parseStoredDate("01 Jan 2026") instanceof Date, "parseStoredDate valid -> Date");

// ── stampHolds: older sessions learn which exercises were timed holds ────────
{
  const program = makeProgram({
    id: "ph", cyclePattern: ["Core", "Rest"], cycleDays: 2, dayIds: ["d0", "d1"],
    workouts: { "0:Core": [
      { id: "plank", name: "Plank", isIsometric: true, sets: [{ type: "working", reps: "60" }] },
      { id: "crunch", name: "Crunch", sets: [{ type: "working", reps: "15" }] },
    ] },
  });
  const ex = (name: string, extra: Record<string, string> = {}) => ({ name, notes: "", sets: [{ type: "working" as const, weight: "", reps: "60", done: true }], ...extra });
  const old: CompletedWorkout[] = [
    // By place, done as itself.
    { id: "a", date: "2026-01-01", completedAt: "2026-01-01T08:00:00.000Z", workoutName: "Core", programId: "ph", dayId: "d0", durationSeconds: 0,
      exercises: [ex("Plank", { programExerciseId: "plank" }), ex("Crunch", { programExerciseId: "crunch" })] },
    // Saved before places: by name on its day.
    { id: "b", date: "2026-01-03", completedAt: "2026-01-03T08:00:00.000Z", workoutName: "Core", programId: "ph", dayId: "d0", durationSeconds: 0,
      exercises: [ex("Plank")] },
    // The plank's place, swapped for another exercise: that one isn't a hold.
    { id: "c", date: "2026-01-05", completedAt: "2026-01-05T08:00:00.000Z", workoutName: "Core", programId: "ph", dayId: "d0", durationSeconds: 0,
      exercises: [ex("Hanging Leg Raise", { programExerciseId: "plank", swappedFrom: "Plank" })] },
    // A free workout: nothing says what its exercises were.
    { id: "d", date: "2026-01-06", completedAt: "2026-01-06T08:00:00.000Z", workoutName: "Abs", programId: "", durationSeconds: 0,
      exercises: [ex("Plank")] },
  ];
  const stamped = stampHolds(old, [program]);
  eq(stamped[0].exercises.map(e => !!e.isIsometric), [true, false], "holds: the program's plank, by its place, is a hold; the crunch isn't");
  eq(stamped[1].exercises.map(e => !!e.isIsometric), [true], "holds: a session saved before places finds it by name on its day");
  eq(stamped[2].exercises.map(e => !!e.isIsometric), [false], "holds: a swap into the plank's place isn't a plank");
  check(stamped[3] === old[3], "holds: a free workout is left alone");
  check(stampHolds(stamped, [program])[0] === stamped[0], "holds: running it again changes nothing");
}

// ── sessionTimeRange: a session's start and finish, always both ──────────────
{
  const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase();
  const end = new Date(2026, 9, 5, 19, 15).getTime();
  eq(sessionTimeRange(new Date(end).toISOString(), 73 * 60), `${clock(end - 73 * 60_000)} – ${clock(end)}`,
    "times: the start is the finish less the duration");
  eq(sessionTimeRange(new Date(end).toISOString(), 0), `${clock(end)} – ${clock(end)}`,
    "times: a session with no duration still shows both, the same minute");
  eq(sessionTimeRange(new Date(end).toISOString(), NaN), `${clock(end)} – ${clock(end)}`,
    "times: an unreadable duration counts as none");
  eq(sessionTimeRange("garbage", 3600), null, "times: an unreadable finish shows none");

  // The top of its page (sessionTimes) and the one line of it (sessionWhen)
  // say how long it took as well.
  const at = (h: number, m: number, ms = 0) => new Date(2026, 9, 5, h, m, 0, ms).toISOString();
  const ran = `${clock(end - 73 * 60_000)} – ${clock(end)}`;
  eq(sessionTimes(at(19, 15), 73 * 60), { times: ran, length: "1h 13m" }, "times: its page has how long it took beside them");
  eq(sessionWhen(at(19, 15), 73 * 60), `${ran}  ·  1h 13m`, "times: ...and the Journal's card, in one line");
  eq(sessionTimes(at(19, 15), 0), { times: clock(end), length: null }, "times: one that took no time has its finish alone on its page");
  eq(sessionWhen(at(19, 15), 0), clock(end), "times: ...and on the Journal's card");
  eq(sessionTimes("garbage", 3600), null, "times: an unreadable finish shows none on its page");

  // One logged with no time is saved at midday on its day, having taken none:
  // it read "12:00 pm", a time nobody gave (found 2026-12-20).
  eq(sessionTimes(at(12, 0), 0), null, "times: one logged with no time has none on its page");
  eq(sessionWhen(at(12, 0), 0), null, "times: ...nor on the Journal's card");
  eq(sessionTimeRange(at(12, 0), 0), null, "times: ...nor on the Workout tab and Home");
  eq(sessionTimes(at(12, 0, 1), 0), null, "times: ...nor once it's put back after its delete, finishing 1ms on");
  eq(sessionTimes(at(12, 0), 3600), { times: `${clock(Date.parse(at(11, 0)))} – ${clock(Date.parse(at(12, 0)))}`, length: "1h" },
    "times: an hour that ended at midday is a time given");
  eq(sessionTimes(at(12, 1), 0)?.times, clock(Date.parse(at(12, 1))), "times: ...and so is a finish a minute after it");
}

// ── fmtAgo: how long ago, hours for the first day ─────────────────────────────
// User report, 2026-11-06: a program sent at 8pm still read "Sent today" the
// next morning, since anything under 24 hours was "today".
{
  const now = new Date(2026, 10, 6, 10, 0).getTime();
  const at = (y: number, mo: number, d: number, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi).toISOString();
  eq(fmtAgo(at(2026, 11, 5, 20, 0), now), "14 hours ago", "ago: sent at 8pm, the next morning it's 14 hours, not today");
  eq(fmtAgo(new Date(now - 20_000).toISOString(), now), "just now", "ago: under a minute is just now");
  eq(fmtAgo(new Date(now + 90_000).toISOString(), now), "just now", "ago: a moment ahead (another phone's clock) is just now");
  eq(fmtAgo(new Date(now - 60_000).toISOString(), now), "1 minute ago", "ago: one minute, singular");
  eq(fmtAgo(new Date(now - 45 * 60_000).toISOString(), now), "45 minutes ago", "ago: minutes in the first hour");
  eq(fmtAgo(new Date(now - 60 * 60_000).toISOString(), now), "1 hour ago", "ago: one hour, singular");
  eq(fmtAgo(new Date(now - (23 * 60 + 59) * 60_000).toISOString(), now), "23 hours ago", "ago: hours until a full day has gone");
  eq(fmtAgo(new Date(now - 24 * 3_600_000).toISOString(), now), "1 day ago", "ago: 24 hours is a day");
  eq(fmtAgo(new Date(now - 47 * 3_600_000).toISOString(), now), "1 day ago", "ago: ...and still a day until 48");
  eq(fmtAgo(at(2026, 10, 31), now), "6 days ago", "ago: days in the first week");
  eq(fmtAgo(at(2026, 10, 30), now), "1 week ago", "ago: seven days is a week");
  eq(fmtAgo(at(2026, 10, 23), now), "2 weeks ago", "ago: two weeks");
  eq(fmtAgo(at(2026, 10, 8), now), "4 weeks ago", "ago: 29 days is still weeks");
  eq(fmtAgo(at(2026, 10, 7), now), "1 month ago", "ago: 30 days is a month");
  eq(fmtAgo(at(2026, 9, 6), now), "2 months ago", "ago: months by the calendar");
  eq(fmtAgo(at(2026, 8, 7), now), "2 months ago", "ago: ...a day short of three months is two");
  eq(fmtAgo(at(2025, 11, 6), now), "1 year ago", "ago: twelve months is a year");
  eq(fmtAgo(at(2023, 11, 7), now), "2 years ago", "ago: years");
  eq(fmtAgo("garbage", now), "", "ago: an unreadable time says nothing");
  const lastOfMonth = new Date(2026, 9, 31, 12).getTime();
  eq(fmtAgo(at(2026, 9, 30, 12), lastOfMonth), "1 month ago", "ago: the 30th to the 31st a month on is one month");
}

// ── fmtDayDate: the day you're logging to, in full ────────────────────────────
// User request, 2026-11-06: the Journal's Log a Workout sheet shows the day
// tapped, so you can see it's the one you meant; Log Workout says it the same.
{
  const now = new Date(2026, 10, 6, 10, 0);
  eq(fmtDayDate("2026-10-20", now), "Tuesday 20 October", "day date: weekday, day and month this year");
  eq(fmtDayDate("2026-11-06", now), "Friday 6 November", "day date: today is its date too, never \"Today\"");
  eq(fmtDayDate("2025-12-31", now), "Wednesday 31 December 2025", "day date: another year's day carries its year");
  eq(fmtDayDate("2026-03-29", now), "Sunday 29 March", "day date: a daylight-saving day is still its own weekday");
  eq(fmtDayDate("20 Nov 2026", now), null, "day date: anything but YYYY-MM-DD is none");
  eq(fmtDayDate("", now), null, "day date: no date is none");
}

// ── stampSession: the real finish, from the wheels and the training day ──────
// It was the end time on the training day's date, so a session finished at
// 12:30am and counted as the day before was saved a whole day early.
{
  const at = (d: number, h: number, m: number) => new Date(2026, 9, d, h, m);
  const tv = (h: number, m: number) => timeValFromDate(at(5, h, m));
  const finish = (s: { completedAt: string }) => new Date(s.completedAt).getTime();
  const D = "2026-10-05";
  const later = at(9, 12, 0);

  // Complete Workout: 11pm to 12:30am, counted as the 5th.
  const late = stampSession(D, tv(23, 0), tv(0, 30), at(5, 23, 0), at(6, 0, 31));
  eq([finish(late), late.durationSeconds], [at(6, 0, 30).getTime(), 90 * 60], "stamp: finished after midnight, the day after its training day");
  // Started after midnight too, still the 5th's.
  eq(finish(stampSession(D, tv(0, 10), tv(1, 0), at(6, 0, 10), at(6, 1, 1))), at(6, 1, 0).getTime(),
    "stamp: started after midnight for the day before, both on the day after");
  // The tab had rolled over to the 5th already (the 4th was trained): its own
  // small hours.
  eq(finish(stampSession(D, tv(0, 10), tv(1, 0), at(5, 0, 10), at(5, 1, 1))), at(5, 1, 0).getTime(),
    "stamp: a session in the small hours of its own day stays there");
  eq(finish(stampSession(D, tv(18, 0), tv(19, 15), at(5, 18, 0), at(5, 19, 16))), at(5, 19, 15).getTime(),
    "stamp: an evening session is on its day");

  // The Journal, no stamp to go by: a late session for the day picked.
  eq(finish(stampSession(D, tv(0, 20), tv(1, 30), null, later)), at(6, 1, 30).getTime(),
    "stamp, journal: small hours are the night after the day picked");
  eq(finish(stampSession(D, tv(23, 20), tv(0, 40), null, later)), at(6, 0, 40).getTime(),
    "stamp, journal: an end before the start ran past midnight");
  eq(finish(stampSession(D, tv(0, 20), tv(1, 30), null, at(5, 15, 0))), at(5, 1, 30).getTime(),
    "stamp, journal: ...unless that night hasn't come yet");
  eq(finish(stampSession(D, tv(7, 0), tv(8, 0), null, later)), at(5, 8, 0).getTime(), "stamp, journal: a morning session is on its day");

  // Editing the time of one saved a day early: an evening start is the
  // training day's, whatever the stamp said.
  const early = new Date(at(5, 0, 30).getTime() - 90 * 60_000);
  eq(finish(stampSession(D, tv(23, 0), tv(0, 30), early, later)), at(6, 0, 30).getTime(),
    "stamp, edit: a session saved a day early comes right when its time is saved");
}

// ── resolveDayIndex: cycle math ────────────────────────────────────────────────
const p = makeProgram();
eq(resolveDayIndex(p, "2026-01-01"), 0, "dayIndex start day -> 0");
eq(resolveDayIndex(p, "2026-01-04"), 3, "dayIndex +3 -> 3 (Rest)");
eq(resolveDayIndex(p, "2026-01-08"), 0, "dayIndex wrap-around 7%7 -> 0");
eq(resolveDayIndex(p, "2025-12-31"), null, "dayIndex pre-start -> null");
eq(resolveDayIndex(makeProgram({ cycleOffset: 2 }), "2026-01-01"), 2, "dayIndex +cycleOffset 2 -> 2");
eq(resolveDayIndex(makeProgram({ cycleOffset: -1 }), "2026-01-01"), 6, "dayIndex negative-safe (-1 -> 6)");
eq(resolveDayIndex(makeProgram({ startDate: "garbage" }), "2026-01-01"), null, "dayIndex unparseable start -> null");

// ── getWorkoutForDate ──────────────────────────────────────────────────────────
eq(getWorkoutForDate(p, "2026-01-01"), { dayIndex: 0, name: "Push", exercises: p.workouts["0:Push"], programId: "p1", dayId: "d0" }, "workoutForDate -> Push");
eq(getWorkoutForDate(p, "2026-01-04"), null, "workoutForDate Rest -> null");
eq(getWorkoutForDate(p, "2026-01-03"), { dayIndex: 2, name: "Legs", exercises: [], programId: "p1", dayId: "d2" }, "workoutForDate Legs (empty exercises)");
eq(getWorkoutForDate(makeProgram({ startDate: "nope" }), "2026-01-01"), null, "workoutForDate unparseable -> null");

// ── getTodaysWorkout / resolveTodayWorkout (today-relative) ─────────────────────
const pToday = makeProgram({ startDate: formatStoredDate(new Date()) }); // started today -> dayIndex 0 -> Push
eq(getTodaysWorkout(pToday)?.name, "Push", "getTodaysWorkout (start today) -> Push");
eq(resolveTodayWorkout(pToday, null)?.name, "Push", "resolveToday no override -> Push");
eq(
  resolveTodayWorkout(pToday, { date: todayYMD(), workoutName: "Pull" }),
  { dayIndex: 1, name: "Pull", exercises: pToday.workouts["1:Pull"], programId: "p1", dayId: "d1" },
  "resolveToday override -> Pull",
);
eq(resolveTodayWorkout(pToday, { date: "2020-01-01", workoutName: "Pull" })?.name, "Push", "resolveToday stale override ignored");
eq(
  resolveTodayWorkout(null, { date: todayYMD(), workoutName: "Free Day" }),
  { dayIndex: -1, name: "Free Day", exercises: [] },
  "resolveToday free workout, no program",
);
eq(resolveTodayWorkout(null, null), null, "resolveToday null program + null override -> null");

// ── resolveWorkoutForDate (explicit-date, override-aware) ───────────────────────
eq(
  resolveWorkoutForDate(p, null, "2026-01-01"),
  { dayIndex: 0, name: "Push", exercises: p.workouts["0:Push"], programId: "p1", dayId: "d0" },
  "resolveForDate no override -> scheduled",
);
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Pull" }, "2026-01-01"),
  { dayIndex: 1, name: "Pull", exercises: p.workouts["1:Pull"], programId: "p1", dayId: "d1" },
  "resolveForDate override matching date -> override day",
);
eq(
  resolveWorkoutForDate(p, { date: "2026-01-02", workoutName: "Pull" }, "2026-01-01")?.name,
  "Push",
  "resolveForDate override for another date ignored",
);
eq(resolveWorkoutForDate(p, null, "2026-01-04"), null, "resolveForDate Rest day -> null");
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Rest" }, "2026-01-01"),
  null,
  "resolveForDate Rest override on a training day -> null",
);
eq(
  resolveWorkoutForDate(null, { date: "2026-01-01", workoutName: "Free" }, "2026-01-01"),
  { dayIndex: -1, name: "Free", exercises: [] },
  "resolveForDate free workout, no program",
);
eq(resolveWorkoutForDate(null, null, "2026-01-01"), null, "resolveForDate null program + null override -> null");
// A custom workout's pick (utils/customWorkout.ts customPick): the custom
// workout itself, even named like one of the program's days, with or without
// a program.
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Pull", custom: true }, "2026-01-01"),
  { dayIndex: -1, name: "Pull", exercises: [], custom: true },
  "resolveForDate custom workout named like a program day -> the custom workout, none of the day's exercises",
);
eq(
  resolveWorkoutForDate(null, { date: "2026-01-01", workoutName: "Arms", custom: true }, "2026-01-01"),
  { dayIndex: -1, name: "Arms", exercises: [], custom: true },
  "resolveForDate custom workout, no program",
);
eq(
  resolveWorkoutForDate(p, { date: "2025-12-31", workoutName: "Arms", custom: true }, "2026-01-01")?.name,
  "Push",
  "resolveForDate yesterday's custom workout's pick ignored",
);

// ── resolveWorkoutForDate: cross-program override (override.programId) ─────────
// Change-day can pick a day from a NON-active program. The override records the
// source program's id; re-resolution must restore THAT program's exercises, not
// resolve the name against the active program (which would drop them).
const pOther = makeProgram({
  id: "p2",
  name: "Other",
  cyclePattern: ["Upper", "Rest"],
  cycleDays: 2,
  workouts: { "0:Upper": [{ id: "e9", name: "Overhead Press", sets: [{ type: "working", reps: "5" }] }] },
});
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Upper", programId: "p2" }, "2026-01-01", [p, pOther]),
  { dayIndex: 0, name: "Upper", exercises: pOther.workouts["0:Upper"], programId: "p2", dayId: "d0" },
  "resolveForDate cross-program override -> source program's exercises",
);
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Pull", programId: "p1" }, "2026-01-01", [p, pOther]),
  { dayIndex: 1, name: "Pull", exercises: p.workouts["1:Pull"], programId: "p1", dayId: "d1" },
  "resolveForDate override with the active program's own id -> active day",
);
// A pick whose day is gone is no pick: the day is the active program's own
// (2026-12-23). Its program deleted, the day taken out of it, or made a rest
// day, it read as the name with no exercises (an empty workout on the Workout
// tab), or as a workout called "Rest".
const ownDay = getWorkoutForDate(p, "2026-01-01");
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Upper", programId: "gone" }, "2026-01-01", [p, pOther]),
  ownDay,
  "resolveForDate override whose source program was deleted -> the active program's own day",
);
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Upper", programId: "p2", dayId: "d9" }, "2026-01-01", [p, pOther]),
  ownDay,
  "resolveForDate override whose day was taken out of its program -> the active program's own day",
);
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Pull", programId: "p1", dayId: "d3" }, "2026-01-01", [p, pOther]),
  ownDay,
  "resolveForDate override whose day was made a rest day -> the active program's own day, never a workout called Rest",
);
eq(
  resolveWorkoutForDate(null, { date: "2026-01-01", workoutName: "Upper", programId: "gone" }, "2026-01-01", [pOther]),
  null,
  "resolveForDate override whose program was deleted, nothing active -> nothing",
);
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Upper", programId: "p2" }, "2026-01-01"),
  { dayIndex: -1, name: "Upper", exercises: [] },
  "resolveForDate cross-program override without allPrograms -> name only (degrades safely)",
);
eq(
  resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Rest", programId: "p2" }, "2026-01-01", [p, pOther]),
  null,
  "resolveForDate cross-program Rest override -> null",
);

// ── sessionShownOn: the session a day shows ─────────────────────────────────────
// The newest finished, wherever it is in the history: a session put back by an
// import's Undo, or merged in from the other phone, isn't at the front. The
// Workout tab took the first in the list while Home's strip took the newest,
// and the two named different sessions (solo flows, 2026-12-23).
{
  const done = (id: string, date: string, completedAt: string) =>
    ({ id, date, completedAt, workoutName: id, programId: "", durationSeconds: 0, exercises: [] }) as CompletedWorkout;
  const older = done("Custom Workout", "2026-10-19", "2026-10-19T01:00:00.000Z");
  const newer = done("Push", "2026-10-19", "2026-10-19T03:00:00.000Z");
  const yesterday = done("Pull", "2026-10-18", "2026-10-18T09:00:00.000Z");
  eq(sessionShownOn([older, newer, yesterday], "2026-10-19")?.id, "Push", "sessionShownOn: the newest finished, not the first in the list");
  eq(sessionShownOn([newer, older], "2026-10-19")?.id, "Push", "sessionShownOn: the newest at the front");
  eq(sessionShownOn([yesterday], "2026-10-19"), null, "sessionShownOn: nothing logged that day");
  const tie = done("Tie", "2026-10-19", newer.completedAt);
  eq(sessionShownOn([newer, tie], "2026-10-19")?.id, "Push", "sessionShownOn: a tie keeps the first");
}

// ── getEffectiveToday: late-night grace window ──────────────────────────────────
// makeProgram cyclePattern (from 01 Jan 2026): Push Pull Legs Rest Push Pull Rest
const at = (y: number, mo: number, d: number, h: number) => new Date(y, mo - 1, d, h, 0, 0);
eq(getEffectiveToday(p, [], at(2026, 1, 6, 10)), "2026-01-06", "effectiveToday past cutoff -> calendar day");
eq(getEffectiveToday(p, [], at(2026, 1, 6, 1)), "2026-01-05", "effectiveToday pre-cutoff, yesterday unfinished -> yesterday");
eq(getEffectiveToday(p, [], at(2026, 1, 6, 3)), "2026-01-06", "effectiveToday exactly at cutoff -> calendar day");
eq(
  getEffectiveToday(p, [makeWorkout("y", "2026-01-05T23:00:00.000Z", "Bench", "100", "5")], at(2026, 1, 6, 1)),
  "2026-01-06",
  "effectiveToday pre-cutoff but yesterday already logged -> rolls over",
);
eq(getEffectiveToday(p, [], at(2026, 1, 5, 1)), "2026-01-05", "effectiveToday pre-cutoff, yesterday was Rest -> calendar day");
eq(getEffectiveToday(null, [], at(2026, 1, 6, 1)), "2026-01-06", "effectiveToday no program -> calendar day");
// Set Workout Date used on the calendar day: the user said that's the day
// they're on, whatever's logged since. Yesterday's session taken away after it
// (an import undone) slid the app back onto yesterday, under the re-alignment
// (found by the solo flows, 2026-11-26). Used on yesterday, the grace holds.
const realignedOn = (from: string): SavedProgram => ({ ...p, holds: [{ from, to: from, shift: 0, offsetShift: 0, realign: true }] });
eq(getEffectiveToday(realignedOn("2026-01-06"), [], at(2026, 1, 6, 1)), "2026-01-06", "effectiveToday pre-cutoff, Set Workout Date used today -> calendar day");
eq(getEffectiveToday(realignedOn("2026-01-05"), [], at(2026, 1, 6, 1)), "2026-01-05", "effectiveToday pre-cutoff, Set Workout Date used yesterday -> still yesterday");
// Its days changed as of the calendar day (marksAfterEdit kept the old cycle
// through yesterday): today reads the cycle the program has, so a delete of
// yesterday's session after it never slides the app back onto the old one. A
// move made there landed on the new cycle's rest day and the workout was gone
// (found by the solo flows, 2026-12-23). Changed as of yesterday, the grace holds.
const changedFrom = (first: string): SavedProgram => ({
  ...p, cycles: [{ until: addDaysYMD(first, -1), cycleDays: p.cycleDays, cyclePattern: [...p.cyclePattern], dayIds: p.dayIds, holdsThen: 0 }],
});
eq(getEffectiveToday(changedFrom("2026-01-06"), [], at(2026, 1, 6, 1)), "2026-01-06", "effectiveToday pre-cutoff, days changed as of today -> calendar day");
eq(getEffectiveToday(changedFrom("2026-01-05"), [], at(2026, 1, 6, 1)), "2026-01-05", "effectiveToday pre-cutoff, days changed as of yesterday -> still yesterday");

// ── buildPrevByName: newest wins, name-normalized, beforeDate filter ────────────
const hist = [
  makeWorkout("w1", "2026-02-01T10:00:00.000Z", "bench press", "90", "5"),  // older, lowercase
  makeWorkout("w2", "2026-02-02T10:00:00.000Z", "Bench Press", "100", "5"), // newer, capitalized
];
eq(buildPrevByName(hist)["bench press"]?.working, ["100×5"], "prev: newest wins + name normalized");
eq(buildPrevByName(hist, "2026-02-02")["bench press"]?.working, ["90×5"], "prev beforeDate: excludes same-day, keeps earlier");
eq(buildPrevByName(hist, "2026-02-01"), {}, "prev beforeDate: excludes all at/after -> empty");

// Timezone edge: a session logged on the morning of the 10th in a +UTC zone has
// completedAt rolled back to the 9th in UTC. Filtering must use the local `date`
// (10th), so logging for the 10th excludes it — not the UTC timestamp prefix.
const tzHist: CompletedWorkout[] = [{
  id: "tz", date: "2026-05-10", completedAt: "2026-05-09T23:00:00.000Z",
  workoutName: "Push", durationSeconds: 0,
  exercises: [{ name: "Bench", notes: "", sets: [{ type: "working", weight: "100", reps: "5", done: true }] }],
}];
eq(buildPrevByName(tzHist, "2026-05-10"), {}, "prev beforeDate: same-local-day session (completedAt rolled to prev UTC day) is excluded");
eq(buildPrevByName(tzHist, "2026-05-11")["bench"]?.working, ["100×5"], "prev beforeDate: that session is included for the next day");

// ── buildPrevNotesByName: the LAST session's note, and only that one ───────────
// Week 1's note shows in week 2. Write a new one and week 3 shows that. Write
// none and week 3 shows nothing, with week 1's note still in the journal.
{
  const noted = (id: string, completedAt: string, note: string): CompletedWorkout => ({
    ...makeWorkout(id, completedAt, "Bench Press", "100", "5"),
    exercises: [{ name: "Bench Press", notes: note, sets: [{ type: "working", weight: "100", reps: "5", done: true }] }],
  });
  const week1 = noted("n1", "2026-03-02T10:00:00.000Z", "Felt heavy, 3s down");
  const week2 = noted("n2", "2026-03-09T10:00:00.000Z", "Better, elbows tucked");
  const week2Blank = noted("n2b", "2026-03-09T10:00:00.000Z", "   ");

  eq(buildPrevNotesByName([week1])["bench press"], "Felt heavy, 3s down", "notes: last week's note carries to this week");
  eq(buildPrevNotesByName([week2, week1])["bench press"], "Better, elbows tucked", "notes: the newer note replaces the older one");
  eq(buildPrevNotesByName([week2Blank, week1]), {}, "notes: a session with no note BLOCKS the older one (journal keeps it)");
  eq(buildPrevNotesByName([]), {}, "notes: nothing logged yet -> no hint");
  eq(buildPrevNotesByName([week2, week1], "2026-03-09")["bench press"], "Felt heavy, 3s down",
    "notes: logging a past date only sees sessions before it");

  // Scoped to the day, exactly like the set hints: two days that both include
  // Bench Press keep their own notes.
  const pushDay = { ...week1, id: "p", workoutName: "Push", dayId: "d0", programId: "P" };
  const armsDay = { ...noted("a", "2026-03-10T10:00:00.000Z", "Arms day note"), workoutName: "Arms", dayId: "d3", programId: "P" };
  const scope = { name: "Push", dayId: "d0", programId: "P", absorbsUnidentified: true };
  eq(buildPrevNotesByName([armsDay, pushDay], undefined, scope)["bench press"], "Felt heavy, 3s down",
    "notes: the day's own note, never another day's newer one");
}

// ── A note is the exercise's it was written on, never its place's ──────────────
// User report, 2026-12-21: "today for my 5th exercise it had the note on it for
// an exercise I swapped out last week. I dont think it should do that". Week 1:
// Bench Press, noted. Week 2: swapped for Dumbbell Press (not in the program),
// which gets its own note. Week 3 shows Bench Press again, and its hint is the
// one written on Bench Press.
{
  const set = [{ type: "working" as const, weight: "30", reps: "10", done: true }];
  const session = (id: string, completedAt: string, exercises: CompletedWorkout["exercises"]): CompletedWorkout =>
    ({ ...makeWorkout(id, completedAt, "Bench Press", "100", "5"), exercises });
  const week1 = session("s1", "2026-03-02T10:00:00.000Z",
    [{ name: "Bench Press", notes: "Felt heavy", sets: [{ type: "working", weight: "100", reps: "5", done: true }] }]);
  const week2 = session("s2", "2026-03-09T10:00:00.000Z",
    [{ name: "Dumbbell Press", notes: "Bench was taken, 30s felt easy", sets: set, swappedFrom: "Bench Press" }]);
  const hints = buildPrevNotesByName([week2, week1]);
  eq(hints["bench press"], "Felt heavy", "swap: the original's hint is its own last note, never the swap-in's (as reported)");
  eq(hints["dumbbell press"], "Bench was taken, 30s felt easy", "swap: the swap-in's note is its own, for the next time it's swapped in");
  eq(buildPrevNotesByName([week2])["bench press"], undefined, "swap: an original never noted itself has no hint, whatever the swap-in's note");

  const week2Blank = session("s2b", "2026-03-09T10:00:00.000Z",
    [{ name: "Dumbbell Press", notes: "", sets: set, swappedFrom: "Bench Press" }]);
  eq(buildPrevNotesByName([week2Blank, week1])["bench press"], "Felt heavy",
    "swap: a swap-in with no note doesn't hide the original's: it wasn't done that week");

  // Previous WEIGHTS stay by name: Dumbbell Press numbers under Bench Press would be wrong.
  eq(buildPrevByName([week2, week1])["bench press"]?.working, ["100×5"],
    "swap: previous weights still come from the last time the exercise itself was done");

  // Done in the same session as what was swapped in for it: each its own.
  const both = session("s3", "2026-03-16T10:00:00.000Z", [
    { name: "Dumbbell Press", notes: "Swap-in note", sets: set, swappedFrom: "Bench Press" },
    { name: "Bench Press", notes: "The real bench", sets: set },
  ]);
  eq(buildPrevNotesByName([both]), { "dumbbell press": "Swap-in note", "bench press": "The real bench" }, "swap: both in one session, each with its own note");

  // Reordering the session (Move exercise) changes the order they're saved in,
  // never whose note is whose: each note travels on its own exercise, and next
  // week's hints are looked up by name. Program order here: Bench Press, Cable
  // Fly, Squat. The session moved Squat to the top and swapped Cable Fly for
  // Dumbbell Fly.
  const benchEx = { name: "Bench Press", notes: "Pause at the bottom", sets: set };
  const flyEx = { name: "Dumbbell Fly", notes: "Cable machine was busy", sets: set, swappedFrom: "Cable Fly" };
  const squatEx = { name: "Squat", notes: "", sets: set };
  const expected = {
    "bench press": "Pause at the bottom",
    "dumbbell fly": "Cable machine was busy",
  };
  // Compared as sorted entries: which note is under which exercise is the
  // point, not the order the map was filled in.
  const sorted = (m: Record<string, string>) => Object.entries(m).sort(([a], [b]) => a.localeCompare(b));
  eq(sorted(buildPrevNotesByName([session("o1", "2026-03-09T10:00:00.000Z", [benchEx, flyEx, squatEx])])), sorted(expected),
    "reorder: in program order, each note is its own exercise's (the swap-in's never reaches Cable Fly)");
  eq(sorted(buildPrevNotesByName([session("o2", "2026-03-09T10:00:00.000Z", [squatEx, benchEx, flyEx])])), sorted(expected),
    "reorder: moved around, every note still lands under the same exercise next week");

  // ── buildPrevNoteLookup: a program exercise is found by its PLACE ──────────
  // A day that lists Bench Press twice (a heavy set, pex_1, and a back-off,
  // pex_2), then Squat. By name both benches would share one note.
  const heavy = { name: "Bench Press", notes: "Heavy: pause reps", sets: set, programExerciseId: "pex_1" };
  const backOff = { name: "Bench Press", notes: "Back-off: slow tempo", sets: set, programExerciseId: "pex_2" };
  const squat = { name: "Squat", notes: "", sets: set, programExerciseId: "pex_3" };
  const extra = { name: "Curl", notes: "Added at the end", sets: set }; // added mid-session: no place
  const lastWeek = session("p1", "2026-03-09T10:00:00.000Z", [heavy, backOff, squat, extra]);
  const heavyCard = { name: "Bench Press", programExerciseId: "pex_1" };
  const backOffCard = { name: "Bench Press", programExerciseId: "pex_2" };

  const noteOf = buildPrevNoteLookup([lastWeek]);
  eq([noteOf(heavyCard)?.text, noteOf(backOffCard)?.text], ["Heavy: pause reps", "Back-off: slow tempo"],
    "place: two of the same exercise in a day each get their own note");
  const moved = buildPrevNoteLookup([session("p1m", "2026-03-09T10:00:00.000Z", [extra, squat, backOff, heavy])]);
  eq([moved(heavyCard)?.text, moved(backOffCard)?.text], ["Heavy: pause reps", "Back-off: slow tempo"],
    "place: reordering the session doesn't swap their notes");
  eq(noteOf({ name: "Curl" })?.text, "Added at the end", "place: an exercise added mid-session is found by name");

  // Swap ONE of the two benches: its place keeps its own note from the week
  // before, and never wears the swap-in's.
  const swappedHeavy = { name: "Dumbbell Press", notes: "Bench taken", sets: set, programExerciseId: "pex_1", swappedFrom: "Bench Press" };
  const withSwap = buildPrevNoteLookup([session("p2", "2026-03-16T10:00:00.000Z", [swappedHeavy, backOff, squat]), lastWeek]);
  eq([withSwap(heavyCard)?.text, withSwap(backOffCard)?.text], ["Heavy: pause reps", "Back-off: slow tempo"],
    "place: a swap on one of two same-named exercises leaves both their own notes");
  eq(withSwap({ name: "Dumbbell Press", programExerciseId: "pex_1", swappedFrom: "Bench Press" })?.text, "Bench taken",
    "place: a swap-in card finds its own last note by name");

  // The usual rules, by place.
  const blank = buildPrevNoteLookup([session("p3", "2026-03-16T10:00:00.000Z", [{ ...heavy, notes: "" }, backOff]), lastWeek]);
  eq(blank(heavyCard), undefined, "place: an empty note last time blocks the older one");
  const dropped = buildPrevNoteLookup([session("p4", "2026-03-16T10:00:00.000Z", [backOff]), lastWeek]);
  eq(dropped(heavyCard)?.text, "Heavy: pause reps", "place: a session that left the exercise out doesn't block");
  // Nor one that never got to it: "Finish Anyway" saves the card as it stood,
  // every set empty (found with the notes, 2026-12-21).
  const untouched = [{ type: "working" as const, weight: "", reps: "", done: false }, { type: "working" as const, weight: "", reps: "", done: false }];
  const notReached = session("p5", "2026-03-16T10:00:00.000Z", [{ ...heavy, notes: "", sets: untouched }, backOff]);
  eq(buildPrevNoteLookup([notReached, lastWeek])(heavyCard)?.text, "Heavy: pause reps", "undone: an exercise left untouched last week doesn't hide its note");
  eq(buildPrevNotesByName([notReached])["bench press"], "Back-off: slow tempo", "undone: by name, the one that was done answers");
  const whyNot = session("p6", "2026-03-16T10:00:00.000Z", [{ ...heavy, notes: "Shoulder sore, left it", sets: untouched }, backOff]);
  eq(buildPrevNoteLookup([whyNot, lastWeek])(heavyCard)?.text, "Shoulder sore, left it", "undone: one left untouched with a note saying why is its last note");
  // Anything entered is a last time: a tick alone, or numbers never ticked.
  const ticked = session("p7", "2026-03-16T10:00:00.000Z", [{ ...heavy, notes: "", sets: [{ ...untouched[0], done: true }] }, backOff]);
  const typed = session("p8", "2026-03-16T10:00:00.000Z", [{ ...heavy, notes: "", sets: [{ ...untouched[0], reps: "5" }] }, backOff]);
  eq([buildPrevNoteLookup([ticked, lastWeek])(heavyCard), buildPrevNoteLookup([typed, lastWeek])(heavyCard)], [undefined, undefined],
    "undone: a set ticked, or a number typed, is doing it: its empty note blocks as any does");
  eq(noteOf({ name: "Incline Press", programExerciseId: "pex_1" }), undefined,
    "place: after the program gives that place another exercise, the old one's notes don't pass on");

  // History saved before places were recorded is read by name, as before.
  const legacy = session("p0", "2026-03-02T10:00:00.000Z", [{ name: "Bench Press", notes: "Legacy note", sets: set }]);
  eq(buildPrevNoteLookup([legacy])(backOffCard)?.text, "Legacy note", "place: older history without places is read by name");
  eq(buildPrevNoteLookup([lastWeek, legacy])(backOffCard)?.text, "Back-off: slow tempo", "place: a newer session with places wins");

  // ── buildPrevSetsLookup: previous WEIGHTS by place too ────────────────────
  const w = (weight: string, reps: string) => [{ type: "working" as const, weight, reps, done: true }];
  const heavyW = { name: "Bench Press", notes: "", sets: w("100", "5"), programExerciseId: "pex_1" };
  const backOffW = { name: "Bench Press", notes: "", sets: w("80", "8"), programExerciseId: "pex_2" };
  const wk1 = session("s-w1", "2026-03-09T10:00:00.000Z", [heavyW, backOffW]);
  const setsOf = buildPrevSetsLookup([wk1]);
  eq([setsOf(heavyCard)?.working, setsOf(backOffCard)?.working], [["100×5"], ["80×8"]],
    "sets by place: the heavy and back-off benches each show their own numbers");
  eq(buildPrevSetsLookup([session("s-w1m", "2026-03-09T10:00:00.000Z", [backOffW, heavyW])])(heavyCard)?.working, ["100×5"],
    "sets by place: reordering doesn't swap them");

  // Last week the heavy place was swapped for Dumbbell Press: its numbers
  // belong to that lift, so the heavy bench shows the time before.
  const dbW = { name: "Dumbbell Press", notes: "", sets: w("30", "10"), programExerciseId: "pex_1", swappedFrom: "Bench Press" };
  const wk2 = session("s-w2", "2026-03-16T10:00:00.000Z", [dbW, backOffW]);
  const afterSwap = buildPrevSetsLookup([wk2, wk1]);
  eq(afterSwap(heavyCard)?.working, ["100×5"], "sets by place: a swap-in's weights never show under the exercise it replaced");
  eq(afterSwap({ name: "Dumbbell Press", programExerciseId: "pex_1", swappedFrom: "Bench Press" })?.working, ["30×10"],
    "sets by place: the swap-in card shows its own last numbers");

  // Left untouched last week ("Finish Anyway"), it reads the week before, not a
  // row of dashes. One set of it done is its last time, the rest still "—".
  const empty = { type: "working" as const, weight: "", reps: "", done: false };
  const skipped = session("s-w3", "2026-03-23T10:00:00.000Z", [{ ...heavyW, sets: [empty, empty] }, backOffW]);
  eq(buildPrevSetsLookup([skipped, wk1])(heavyCard)?.working, ["100×5"], "undone: numbers pass over a week it was left untouched");
  eq(buildPrevByName([session("s-w4", "2026-03-23T10:00:00.000Z", [{ ...heavyW, sets: [empty] }]), wk1])["bench press"]?.working, ["100×5"],
    "undone: ...by name too");
  eq(buildPrevSetsLookup([session("s-w5", "2026-03-23T10:00:00.000Z", [{ ...heavyW, sets: [...w("102.5", "4"), empty] }]), wk1])(heavyCard)?.working, ["102.5×4", "—"],
    "undone: with one set of it done, that week is its last time");
  // An old record whose exercise has no sets at all is passed over, never a crash.
  const noSets = { ...heavyW, sets: undefined } as unknown as CompletedWorkout["exercises"][number];
  eq([buildPrevSetsLookup([session("s-w6", "2026-03-23T10:00:00.000Z", [noSets]), wk1])(heavyCard)?.working,
    buildPrevNoteLookup([session("s-w6", "2026-03-23T10:00:00.000Z", [noSets]), lastWeek])(heavyCard)?.text], [["100×5"], "Heavy: pause reps"],
    "undone: one saved with no sets is passed over");

  // A place with no numbers of its own shows the lift's last numbers on this day.
  eq(buildPrevSetsLookup([wk1])({ name: "Bench Press", programExerciseId: "pex_new" })?.working, ["100×5"],
    "sets by place: a place never done yet falls back to the same lift, by name");
  eq(buildPrevSetsLookup([session("s-w0", "2026-03-02T10:00:00.000Z", [{ name: "Bench Press", notes: "", sets: w("95", "5") }])])(backOffCard)?.working,
    ["95×5"], "sets by place: older history without places is read by name");

  // Last time's sets come back by kind, each kind in the order lifted, even
  // where a warm-up sat between working sets (a Journal log can do that).
  const mixed = { name: "Bench Press", notes: "", programExerciseId: "pex_1", sets: [
    { type: "warmup" as const, weight: "40", reps: "10", done: true },
    { type: "working" as const, weight: "100", reps: "5", done: true },
    { type: "warmup" as const, weight: "60", reps: "5", done: true },
    { type: "working" as const, weight: "105", reps: "3", done: true },
  ] };
  eq(buildPrevSetsLookup([session("s-mix", "2026-03-09T10:00:00.000Z", [mixed])])(heavyCard),
    { warmup: ["40×10", "60×5"], working: ["100×5", "105×3"] },
    "sets by place: warm-ups and working sets come back apart, each in the order lifted");

  // What a swap records.
  eq(swapOrigin({ name: "Bench Press" }, { name: "Dumbbell Press" }), { swappedFrom: "Bench Press", swappedFromId: undefined },
    "swapOrigin: records what it replaced");
  eq(swapOrigin({ name: "Dumbbell Press", swappedFrom: "Bench Press" }, { name: "Machine Press" }).swappedFrom, "Bench Press",
    "swapOrigin: a second swap still records the original");
  eq(swapOrigin({ name: "Dumbbell Press", swappedFrom: "Bench Press" }, { name: "bench press" }), { swappedFrom: undefined, swappedFromId: undefined },
    "swapOrigin: swapping back to the original records nothing");
  // A custom exercise is recorded by its id too, and a new exercise of a
  // deleted one's name isn't "swapping back" to it (verify-custom-identity has more).
  eq(swapOrigin({ name: "Landmine Twist", customId: "cxA" }, { name: "Cable Twist", customId: "cxB" }),
    { swappedFrom: "Landmine Twist", swappedFromId: "cxA" }, "swapOrigin: a custom exercise's id is recorded with its name");
  eq(swapOrigin({ name: "Cable Twist", customId: "cxB", swappedFrom: "Landmine Twist", swappedFromId: "cxA" }, { name: "Landmine Twist", customId: "cxC" }),
    { swappedFrom: "Landmine Twist", swappedFromId: "cxA" }, "swapOrigin: a new exercise given the original's name is not the original");
}

// ── A finished session's "Previous" (finishedSessionPrevSets) ────────────────
// User report, 2026-11-06: once today's workout was finished, the Workout
// tab's cards read "—" under Previous. They keep the figures they were done
// against, and next week this session is the day's Previous.
{
  type Kind = "warmup" | "working";
  const sets = (...rows: [string, string, Kind?][]) =>
    rows.map(([weight, reps, type = "working"]) => ({ type, weight, reps, done: true }));
  const push = (id: string, date: string, bench: ReturnType<typeof sets>): CompletedWorkout => ({
    id, date, completedAt: `${date}T18:00:00.000Z`, durationSeconds: 3600,
    workoutName: "Push", programId: "prog", dayId: "d-push",
    exercises: [{ name: "Bench Press", notes: "", sets: bench, programExerciseId: "pex_bench" }],
  });
  const lastWeek = push("fin-1", "2026-03-09", sets(["40", "10", "warmup"], ["100", "5"], ["100", "5"]));
  const today = push("fin-2", "2026-03-16", sets(["40", "10", "warmup"], ["102.5", "5"], ["102.5", "4"]));
  const history = [today, lastWeek];
  eq(finishedSessionPrevSets(today, history), [["40×10", "100×5", "100×5"]],
    "finished: today's cards still read last week's figures, row by row");
  // Next week the day comes round: its Previous is what was logged today.
  const nextWeek = buildPrevSetsLookup(history, undefined, prevDayScopeFor({ name: "Push", programId: "prog", dayId: "d-push" }));
  eq(prevHintsForRows(nextWeek({ name: "Bench Press", programExerciseId: "pex_bench" }), ["warmup", "working", "working"]),
    ["40×10", "102.5×5", "102.5×4"], "finished: next week's Previous is this session's figures");
  // A session of the day finished after it doesn't become its Previous.
  const later = { ...push("fin-3", "2026-03-16", sets(["110", "3"])), completedAt: "2026-03-16T20:00:00.000Z" };
  eq(finishedSessionPrevSets(today, [later, today, lastWeek]), [["40×10", "100×5", "100×5"]],
    "finished: one finished after it isn't its Previous");
  eq(finishedSessionPrevSets(lastWeek, history), [["—", "—", "—"]], "finished: the day's first session reads — on every row");
  // The day it was logged against first: another day's newer bench never
  // stands in for the day's own,
  const pull = { ...push("fin-p", "2026-03-15", sets(["90", "5"])), dayId: "d-pull", workoutName: "Pull" };
  eq(finishedSessionPrev(today, [today, pull, lastWeek]), [{ hints: ["40×10", "100×5", "100×5"] }],
    "finished: another day's newer figures aren't this day's Previous");
  // but with none of the day's own, they are, saying whose (user request, 2026-11-25).
  eq(finishedSessionPrev(today, [today, pull]).map(p => [p.hints, p.from?.id]), [[["—", "90×5", "—"], "fin-p"]],
    "finished: a day with none of its own reads the lift's last time anywhere else, and says whose");
}

// ── Previous is LAST time the lift was done on the day ───────────────────────
// User report, 2026-11-12: Smith Machine Incline Press read the numbers from
// two weeks before (one warm-up of 30, then 40×8 and 50×8), though the Journal
// had last week's (warm-ups of 20 and 30, then 50×8 and 55×6). Last week's had
// been done without its place in the program: added back during the session
// (or afterwards in the Journal), so it carried no programExerciseId while the
// rest of the session did. The walk only took a session where the PLACE held
// the lift, so it went past last week to the place's older numbers.
{
  type Kind = "warmup" | "working";
  const sets = (...rows: [string, string, Kind?][]) =>
    rows.map(([weight, reps, type = "working"]) => ({ type, weight, reps, done: true }));
  const SMITH = "Smith Machine Incline Press";
  const program = makeProgram({
    id: "prog-w", cyclePattern: ["Wednesday", "Rest"], dayIds: ["d-wed", "d-rest"],
    workouts: { "0:Wednesday": [
      { id: "pex_smith", name: SMITH, sets: [] },
      { id: "pex_fly", name: "Cable Fly", sets: [] },
      { id: "pex_heavy", name: "Bench Press", sets: [] },
      { id: "pex_back", name: "Bench Press", sets: [] },
    ] },
  });
  const scope = prevDayScopeFor({ name: "Wednesday", programId: "prog-w", dayId: "d-wed" }, program);
  eq(Object.keys(scope.places ?? {}), ["pex_smith", "pex_fly", "pex_heavy", "pex_back"],
    "previous: the day's scope knows every place on the day");
  const wed = (id: string, date: string, exercises: CompletedWorkout["exercises"]): CompletedWorkout => ({
    id, date, completedAt: `${date}T18:00:00.000Z`, durationSeconds: 3600,
    workoutName: "Wednesday", programId: "prog-w", dayId: "d-wed", exercises,
  });
  const fly = { name: "Cable Fly", notes: "", sets: sets(["20", "12"]), programExerciseId: "pex_fly" };
  const twoWeeksAgo = wed("w-1", "2026-10-28", [
    { name: SMITH, notes: "old note", sets: sets(["30", "8", "warmup"], ["40", "8"], ["50", "8"]), programExerciseId: "pex_smith" },
    fly,
  ]);
  const lastWeekSmith = { name: SMITH, notes: "two plates a side", sets: sets(["20", "8", "warmup"], ["30", "8", "warmup"], ["50", "8"], ["55", "6"]) };
  const card = { name: SMITH, programExerciseId: "pex_smith" };
  const rows: Kind[] = ["warmup", "warmup", "working", "working"];
  const lastWeek = (smith: CompletedWorkout["exercises"][number]) => wed("w-2", "2026-11-04", [fly, smith]);

  // Added back during the session, or afterwards in the Journal: no place.
  const history = [lastWeek(lastWeekSmith), twoWeeksAgo];
  eq(prevHintsForRows(buildPrevSetsLookup(history, undefined, scope)(card), rows), ["20×8", "30×8", "50×8", "55×6"],
    "previous: last week's lift done without its place is still last time (as reported)");
  eq(buildPrevNoteLookup(history, undefined, scope)(card)?.text, "two plates a side",
    "previous: and so is its note");
  eq(prevHintsForRows(buildPrevSetsLookup(history)(card), rows), ["20×8", "30×8", "50×8", "55×6"],
    "previous: and without the program to say which places are which");
  // Saved under an id the program has since given up.
  eq(prevHintsForRows(buildPrevSetsLookup([lastWeek({ ...lastWeekSmith, programExerciseId: "pex_gone" }), twoWeeksAgo], undefined, scope)(card), rows),
    ["20×8", "30×8", "50×8", "55×6"], "previous: one saved under a place the program no longer has is still last time");
  // Swapped in for another exercise: still this lift, at its numbers.
  eq(prevHintsForRows(buildPrevSetsLookup([lastWeek({ ...lastWeekSmith, programExerciseId: "pex_fly", swappedFrom: "Cable Fly" }), twoWeeksAgo], undefined, scope)(card), rows),
    ["20×8", "30×8", "50×8", "55×6"], "previous: the lift swapped in for another card last week is still its last time");
  // Finishing it: the locked cards read the same.
  const today = wed("w-3", "2026-11-11", [{ ...lastWeekSmith, programExerciseId: "pex_smith" }]);
  eq(finishedSessionPrevSets(today, [today, ...history], program), [["20×8", "30×8", "50×8", "55×6"]],
    "previous: a finished session's cards read the same last time");

  // What it mustn't change: a week the lift wasn't done at all is passed over,
  eq(prevHintsForRows(buildPrevSetsLookup([wed("w-2", "2026-11-04", [fly]), twoWeeksAgo], undefined, scope)(card), rows),
    ["30×8", "—", "40×8", "50×8"], "previous: a week without the lift is passed over");
  // a week it was swapped out is too (its swap-in's numbers are another lift's),
  const swappedOut = { name: "Dumbbell Press", notes: "", sets: sets(["30", "10"]), programExerciseId: "pex_smith", swappedFrom: SMITH };
  eq(prevHintsForRows(buildPrevSetsLookup([wed("w-2", "2026-11-04", [swappedOut, fly]), twoWeeksAgo], undefined, scope)(card), rows),
    ["30×8", "—", "40×8", "50×8"], "previous: a week it was swapped out is passed over");
  // and two of one lift on the day keep their own: last week only the
  // back-off was done, so the heavy card reads its own week before.
  const heavy = { name: "Bench Press", notes: "", sets: sets(["100", "5"]), programExerciseId: "pex_heavy" };
  const backOff = (weight: string) => ({ name: "Bench Press", notes: "", sets: sets([weight, "8"]), programExerciseId: "pex_back" });
  const benches = [wed("w-2", "2026-11-04", [backOff("82.5")]), wed("w-1", "2026-10-28", [heavy, backOff("80")])];
  const benchOf = buildPrevSetsLookup(benches, undefined, scope);
  eq([benchOf({ name: "Bench Press", programExerciseId: "pex_heavy" })?.working, benchOf({ name: "Bench Press", programExerciseId: "pex_back" })?.working],
    [["100×5"], ["82.5×8"]], "previous: the heavy card never reads the back-off's numbers, nor the back-off the heavy's");
}

// ── With none on its day, Previous is the lift's last time anywhere else ─────
// User request, 2026-11-25: a new program's first week read "—" on every card,
// and so did a lift swapped in that the day had never had. The day's own come
// first, as before; with none, the lift's last time anywhere else, numbers and
// note, and the card says where (PrevSource, prevFromName).
{
  type Kind = "warmup" | "working";
  const sets = (...rows: [string, string, Kind?][]) =>
    rows.map(([weight, reps, type = "working"]) => ({ type, weight, reps, done: true }));
  const newProg = makeProgram({
    id: "new", name: "Upper Lower", cyclePattern: ["Upper", "Lower", "Upper", "Rest"], cycleDays: 4, dayIds: ["u1", "l1", "u2", "r"],
    workouts: {
      "0:Upper": [{ id: "nb", name: "Bench Press", sets: [] }, { id: "nr", name: "Row", sets: [] }],
      "1:Lower": [{ id: "ns", name: "Squat", sets: [] }],
      "2:Upper": [{ id: "nb2", name: "Bench Press", sets: [] }],
    },
  });
  const oldProg = makeProgram({ id: "old", name: "Push Pull Legs" });
  const at = (id: string, date: string, over: Partial<CompletedWorkout>, exercises: CompletedWorkout["exercises"]): CompletedWorkout => ({
    id, date, completedAt: `${date}T18:00:00.000Z`, durationSeconds: 3600, workoutName: "", exercises, ...over,
  });
  const oldPushDay = { workoutName: "Push", programId: "old", dayId: "d0" };
  const upperDay = { workoutName: "Upper", programId: "new", dayId: "u1" };
  const olderPush = at("o0", "2026-10-27", oldPushDay, [{ name: "Bench Press", notes: "old note", sets: sets(["95", "5"]), programExerciseId: "e1" }]);
  const oldPush = at("o1", "2026-11-03", oldPushDay, [
    { name: "Bench Press", notes: "elbows in", sets: sets(["60", "8", "warmup"], ["100", "5"], ["100", "5"]), programExerciseId: "e1" },
  ]);
  const freeArms = at("f1", "2026-11-05", { workoutName: "Arms", programId: "" }, [{ name: "Curl", notes: "", sets: sets(["15", "10"]) }]);
  const history = [freeArms, oldPush, olderPush];
  const upper1 = prevDayScopeFor({ name: "Upper", programId: "new", dayId: "u1" }, newProg);
  const setsOf = buildPrevSetsLookup(history, undefined, upper1);
  const noteOf = buildPrevNoteLookup(history, undefined, upper1);
  const bench = { name: "Bench Press", programExerciseId: "nb" };
  const rows: Kind[] = ["warmup", "working", "working"];
  const named = (from: PrevSource | undefined, programs: SavedProgram[] = [newProg, oldProg]) =>
    from && prevFromName(from, programs, { programId: "new", name: "Upper" });

  // Week 1 of a new program: the old program's last bench, its note with it.
  eq(prevHintsForRows(setsOf(bench), rows), ["60×8", "100×5", "100×5"], "elsewhere: week 1 of a new program reads the lift's last time in the old one");
  eq(setsOf(bench)?.from?.id, "o1", "elsewhere: ...saying which session");
  eq(noteOf(bench), { text: "elbows in", from: setsOf(bench)?.from }, "elsewhere: its note comes from the same session");
  eq(named(setsOf(bench)?.from), "Push Pull Legs", "elsewhere: named by the program it was lifted in");
  // A lift the day has never had: swapped in, or added.
  eq(setsOf({ name: "Curl", programExerciseId: "nr", swappedFrom: "Row" })?.working, ["15×10"], "elsewhere: a swap-in the day never had reads its last time anywhere");
  eq(setsOf({ name: "Curl" })?.from?.id, "f1", "elsewhere: so does one added mid-session");
  eq(named(setsOf({ name: "Curl" })?.from), "Arms", "elsewhere: a workout in no program by its own name");
  eq([setsOf({ name: "Row", programExerciseId: "nr" }), noteOf({ name: "Row", programExerciseId: "nr" })], [undefined, undefined],
    "elsewhere: a lift never done anywhere reads —");
  eq(setsOf({ name: "Bench Press", customId: "cx1" }), undefined, "elsewhere: a custom exercise never borrows another exercise of its name");
  eq(buildPrevSetsLookup(history)(bench)?.from, undefined, "elsewhere: an unscoped lookup, which read everywhere, names nothing");

  // Once the day has its own, they win, however much newer another day's.
  const week1 = at("n1", "2026-11-10", upperDay, [{ name: "Bench Press", notes: "", sets: sets(["102.5", "5"]), programExerciseId: "nb" }]);
  const newerElsewhere = at("o2", "2026-11-12", oldPushDay, [{ name: "Bench Press", notes: "newer", sets: sets(["110", "3"]), programExerciseId: "e1" }]);
  const withOwn = [newerElsewhere, week1, ...history];
  eq(buildPrevSetsLookup(withOwn, undefined, upper1)(bench), { warmup: [], working: ["102.5×5"] },
    "elsewhere: the day's own win over another day's newer numbers, named nowhere");
  eq(buildPrevNoteLookup(withOwn, undefined, upper1)(bench), undefined, "elsewhere: and the day's empty note still blocks: none borrowed");
  // The program's second Upper, which hasn't had bench yet: the newest bench
  // anywhere else, here the first Upper's, "another Upper".
  const upper2 = prevDayScopeFor({ name: "Upper", programId: "new", dayId: "u2" }, newProg);
  const second = buildPrevSetsLookup([week1, ...history], undefined, upper2)({ name: "Bench Press", programExerciseId: "nb2" });
  eq([second?.working, second?.from?.id], [["102.5×5"], "n1"], "elsewhere: the second Upper reads the first one's, the newest");
  eq(named(second?.from), "another Upper", "elsewhere: ...named as another Upper's");
  // Swapped out the one week the day has had: the lift itself was never done
  // there, so its note and its numbers both come from its last time elsewhere.
  const swappedWeek = at("n2", "2026-11-10", upperDay, [
    { name: "Dumbbell Press", notes: "bench taken", sets: sets(["30", "10"]), programExerciseId: "nb", swappedFrom: "Bench Press" },
  ]);
  eq(buildPrevNoteLookup([swappedWeek, ...history], undefined, upper1)(bench), { text: "elbows in", from: setsOf(bench)?.from },
    "elsewhere: a swap-in's note in its place is never the lift's: its own is, from its last time elsewhere");
  eq(buildPrevSetsLookup([swappedWeek, ...history], undefined, upper1)(bench)?.from?.id, "o1",
    "elsewhere: its numbers are from the same session");
  // Left untouched, there or elsewhere, isn't a last time either.
  const leftIt = (over: Partial<CompletedWorkout>, id: string, date: string, notes = "") => at(id, date, over, [
    { name: "Bench Press", notes, sets: [{ type: "working", weight: "", reps: "", done: false }], programExerciseId: over === upperDay ? "nb" : "e1" },
  ]);
  const leftAll = [leftIt(upperDay, "n4", "2026-11-10"), leftIt(oldPushDay, "o3", "2026-11-09"), ...history];
  eq([buildPrevSetsLookup(leftAll, undefined, upper1)(bench)?.from?.id, buildPrevNoteLookup(leftAll, undefined, upper1)(bench)?.from?.id], ["o1", "o1"],
    "elsewhere: a card left untouched on the day, and one elsewhere, are both passed over");
  const notedOnly = [leftIt(oldPushDay, "o4", "2026-11-09", "elbow sore"), ...history];
  eq([buildPrevNoteLookup(notedOnly, undefined, upper1)(bench)?.text, buildPrevSetsLookup(notedOnly, undefined, upper1)(bench)?.from?.id], ["elbow sore", "o1"],
    "elsewhere: noted but not done, its note is the last one and its numbers the time before's");
  // Two of a lift on one day keep their own: the heavy bench, never done
  // itself on its day, borrows from another day, never the back-off's note.
  const twoBench = makeProgram({
    id: "tb", name: "Bench Twice", cyclePattern: ["Chest", "Rest"], cycleDays: 2, dayIds: ["c1", "c2"],
    workouts: { "0:Chest": [{ id: "hv", name: "Bench Press", sets: [] }, { id: "bo", name: "Bench Press", sets: [] }] },
  });
  const backOffOnly = at("c-1", "2026-11-11", { workoutName: "Chest", programId: "tb", dayId: "c1" }, [
    { name: "Bench Press", notes: "back-off note", sets: sets(["80", "10"]), programExerciseId: "bo" },
  ]);
  const chest = prevDayScopeFor({ name: "Chest", programId: "tb", dayId: "c1" }, twoBench);
  eq(buildPrevNoteLookup([backOffOnly, ...history], undefined, chest)({ name: "Bench Press", programExerciseId: "hv" })?.text, "elbows in",
    "elsewhere: the heavy bench borrows from another day, never the back-off's note beside it");

  // Logging a past session: only what came before its date, elsewhere too.
  eq(buildPrevSetsLookup(history, "2026-11-03", upper1)(bench)?.working, ["95×5"], "elsewhere: a log reads only what came before its date");
  eq(buildPrevSetsLookup(history, "2026-10-27", upper1)(bench), undefined, "elsewhere: ...and nothing before the first");
  // A deleted program's session, by the name kept on it.
  eq(named(buildPrevSetsLookup([{ ...oldPush, programName: "Old PPL" }], undefined, upper1)(bench)?.from, [newProg]), "Old PPL",
    "elsewhere: a deleted program's by the name kept on it");
  // Finished, the cards keep the borrowed figures and where they came from.
  const today = at("n3", "2026-11-10", upperDay, [
    { name: "Bench Press", notes: "", sets: sets(["60", "8", "warmup"], ["102.5", "5"], ["102.5", "5"]), programExerciseId: "nb" },
  ]);
  eq(finishedSessionPrev(today, [today, ...history], newProg), [{ hints: ["60×8", "100×5", "100×5"], from: setsOf(bench)?.from }],
    "elsewhere: a finished session's cards keep the borrowed figures, and whose");
}

// ── Notes follow the DAY, not the date ─────────────────────────────────────────
// Push (d0) is done on Thu 1 Jan with an exercise note and a session note. The
// week after, it's done on a different date, and both notes must still be
// there. makeProgram's cycle also has a second Push (d4), which keeps its own.
{
  const prog = makeProgram();
  const set = [{ type: "working" as const, weight: "100", reps: "5", done: true }];
  const pushWk1: CompletedWorkout = {
    id: "md1", date: "2026-01-01", completedAt: "2026-01-01T18:00:00.000Z", workoutName: "Push",
    programId: "p1", dayId: "d0", durationSeconds: 0, sessionNotes: "Gym was packed",
    exercises: [{ name: "Bench Press", notes: "Pause reps felt good", sets: set, programExerciseId: "e1" }],
  };
  const pullWk1: CompletedWorkout = {
    ...pushWk1, id: "md2", date: "2026-01-02", completedAt: "2026-01-02T18:00:00.000Z", workoutName: "Pull",
    dayId: "d1", sessionNotes: "Pull day note", exercises: [{ name: "Row", notes: "", sets: set, programExerciseId: "e2" }],
  };
  const history = [pullWk1, pushWk1];
  const benchCard = { name: "Bench Press", programExerciseId: "e1" };
  const hintsFor = (day: { name: string; programId?: string; dayId?: string }, beforeDate?: string, p: SavedProgram = prog) => {
    const scope = prevDayScopeFor(day, p);
    return [buildPrevNoteLookup(history, beforeDate, scope)(benchCard)?.text, buildPrevSessionNote(history, beforeDate, scope)];
  };
  const both = ["Pause reps felt good", "Gym was packed"];

  // Change Day: Fri 9 Jan is Pull, switched to Push.
  const changed = resolveWorkoutForDate(prog, { date: "2026-01-09", workoutName: "Push", programId: "p1", dayId: "d0" }, "2026-01-09", [prog])!;
  eq(changed.dayId, "d0", "moved day: Change Day resolves the chosen slot");
  eq(hintsFor(changed), both, "moved day: Change Day onto another date shows last week's exercise AND session notes");

  // Move to Tomorrow: Thu 8 Jan is pushed, so Push lands on Fri 9 Jan.
  const pushedProg = makeProgram({ pushedDates: ["2026-01-08"] });
  const movedTomorrow = getWorkoutForDate(pushedProg, "2026-01-09")!;
  eq(movedTomorrow.dayId, "d0", "moved day: Move to Tomorrow puts Push on the next day");
  eq(hintsFor(movedTomorrow, undefined, pushedProg), both, "moved day: Move to Tomorrow keeps both notes");

  // A journal log of Push on Sat 10 Jan only sees sessions before that date.
  eq(hintsFor({ name: "Push", programId: "p1", dayId: "d0" }, "2026-01-10"), both, "moved day: a journal log on another date shows both notes");
  eq(hintsFor({ name: "Push", programId: "p1", dayId: "d0" }, "2026-01-01"), [undefined, undefined],
    "moved day: a journal log on or before the noted session doesn't see it");

  // The cycle's other Push is a different day: its session note is its own,
  // none yet, and with no exercise note of its own it reads d0's, saying it's
  // another Push's (user request, 2026-11-25).
  eq(hintsFor({ name: "Push", programId: "p1", dayId: "d4" }), ["Pause reps felt good", undefined],
    "moved day: the second Push (d4) reads d0's exercise note, never its session note");
  const d4Note = buildPrevNoteLookup(history, undefined, prevDayScopeFor({ name: "Push", programId: "p1", dayId: "d4" }, prog))(benchCard);
  eq(d4Note?.from && prevFromName(d4Note.from, [prog], { programId: "p1", name: "Push" }), "another Push",
    "moved day: ...named as another Push's, two days called Push reading alike");

  // Session notes follow the exercise-note rules: newest session of the day
  // wins, and one with no session note blocks the older one.
  const scope = prevDayScopeFor({ name: "Push", programId: "p1", dayId: "d0" }, prog);
  const pushWk2 = { ...pushWk1, id: "md3", date: "2026-01-09", completedAt: "2026-01-09T18:00:00.000Z", sessionNotes: "Felt strong" };
  eq(buildPrevSessionNote([pushWk2, ...history], undefined, scope), "Felt strong", "session note: the newer note replaces the older one");
  eq(buildPrevSessionNote([{ ...pushWk2, sessionNotes: "  " }, ...history], undefined, scope), undefined,
    "session note: a session with no note BLOCKS the older one");
  eq(buildPrevSessionNote([{ ...pushWk2, sessionNotes: undefined }, ...history], undefined, scope), undefined,
    "session note: ...including one that never opened the notes card");
  eq(buildPrevSessionNote([], undefined, scope), undefined, "session note: nothing logged yet -> no hint");
}

const fmtHist: CompletedWorkout[] = [{
  id: "w", date: "2026-03-01", completedAt: "2026-03-01T10:00:00.000Z", workoutName: "X", durationSeconds: 0,
  exercises: [{
    name: "Var", notes: "", sets: [
      { type: "working", weight: "100", reps: "5", done: true },
      { type: "working", weight: "100", reps: "", done: true },
      { type: "working", weight: "", reps: "8", done: true },
      { type: "working", weight: "", reps: "", done: false },
    ],
  }],
}];
// Both sides always, either blank: a lone "8" couldn't say whether it was the
// weight or the reps, so ticking an empty set put a pull-up's 8 reps in the
// weight box (found by scripts/verify-training-months.ts).
eq(buildPrevByName(fmtHist)["var"]?.working, ["100×5", "100×", "×8", "—"], "prev: set formatting variants");
eq(["100×5", "100×", "×8", "—"].map(t => formatPrevHint(t, false)), ["220.5×5", "220.5×", "×8", "—"],
  "prev: an lbs screen converts a weight with no reps too (it showed the stored kilos)");

// ── prevHintsForRows: last time's sets lined up with the card's rows ──────────
// A warm-up row reads last time's warm-ups and a working row its working sets,
// each by its number among its own kind. By position alone, one warm-up fewer
// moved every working set's numbers up a row and lost the last, usually the
// top set (user request, 2026-10-28). Last week here: two warm-ups, two
// working sets.
{
  const W = "warmup" as const;
  const K = "working" as const;
  const lastWeek = { warmup: ["40×10", "60×5"], working: ["100×5", "105×3"] };
  eq(prevHintsForRows(lastWeek, [W, W, K, K]), ["40×10", "60×5", "100×5", "105×3"],
    "rows: the same sets as last week read as they were");
  // "−" takes the last set: two warm-ups and one working set, which shows the
  // better of last week's two.
  eq(prevHintsForRows(lastWeek, [W, W, K]), ["40×10", "60×5", "105×3"],
    "rows: one working set fewer keeps last week's better working set");
  // Then one warm-up turned into a working set: one warm-up, two working.
  eq(prevHintsForRows(lastWeek, [W, K, K]), ["60×5", "100×5", "105×3"],
    "rows: one warm-up fewer shows the heavier warm-up, and both working sets keep their numbers");
  eq(prevHintsForRows(lastWeek, [K]), ["105×3"], "rows: down to one set, it shows last week's top set");

  // Which set gives way: the lightest, then at the same weight the fewest reps,
  // as the top set is picked. The rest keep their order.
  eq(prevHintsForRows({ warmup: [], working: ["105×3", "90×8", "100×5"] }, [K, K]), ["105×3", "100×5"],
    "rows: the lightest set gives way, the others keep their order");
  eq(prevHintsForRows({ warmup: [], working: ["100×8", "100×6", "100×8"] }, [K, K]), ["100×8", "100×8"],
    "rows: at the same weight, the fewest reps give way");
  eq(prevHintsForRows({ warmup: [], working: ["—", "100×5"] }, [K]), ["100×5"], "rows: an empty set gives way first");
  eq(prevHintsForRows({ warmup: [], working: ["×12", "10×8"] }, [K]), ["10×8"],
    "rows: a weighted set beats a bodyweight one, as the top set does");
  eq(prevHintsForRows({ warmup: [], working: ["×10", "×12"] }, [K]), ["×12"], "rows: bodyweight sets go by reps");

  // More rows of a kind than last week had sets: the extra rows had no set.
  eq(prevHintsForRows(lastWeek, [W, W, W, K, K]), ["40×10", "60×5", "—", "100×5", "105×3"],
    "rows: a third warm-up has nothing from last week, and the working sets stay put");
  eq(prevHintsForRows(lastWeek, [W, W, K, K, K]), ["40×10", "60×5", "100×5", "105×3", "—"],
    "rows: an added working set has nothing from last week");
  eq(prevHintsForRows({ warmup: [], working: ["100×5", "100×5", "100×5"] }, [W, K, K]), ["—", "100×5", "100×5"],
    "rows: a warm-up where last week had none reads nothing, never a working set's numbers");

  // The Journal's log keeps a set turned into a warm-up where it was, so a
  // warm-up row can sit between working ones: each still reads its own kind.
  eq(prevHintsForRows(lastWeek, [W, K, W, K]), ["40×10", "100×5", "60×5", "105×3"],
    "rows: warm-ups between working sets each read their own kind");
  eq(prevHintsForRows(undefined, [W, K]), ["—", "—"], "rows: nothing last time, nothing on any row");
}

// ── Reorder / multi-session "previous figures" invariants ──────────────────────
// Two program weeks with the SAME exercises in DIFFERENT orders, plus exercises
// done in only one of the weeks. Previous figures must come from the most-recent
// session BY DATE and resolve BY NAME — so reordering (or adding) exercises never
// erases values or shows another exercise's figures.
const mkSet = (w: string, r: string) => ({ type: "working" as const, weight: w, reps: r, done: true });
const week3ago: CompletedWorkout = {
  id: "wk-3ago", date: "2026-01-13", completedAt: "2026-01-13T10:00:00.000Z",
  workoutName: "Push", durationSeconds: 0,
  exercises: [
    { name: "Squat", notes: "", sets: [mkSet("100", "5")] }, // index 0
    { name: "Bench", notes: "", sets: [mkSet("80", "5")] },  // index 1
    { name: "Curl",  notes: "", sets: [mkSet("20", "12")] }, // only ever done 3 weeks ago
  ],
};
const weekLast: CompletedWorkout = {
  id: "wk-last", date: "2026-01-27", completedAt: "2026-01-27T10:00:00.000Z",
  workoutName: "Push", durationSeconds: 0,
  exercises: [
    { name: "Bench", notes: "", sets: [mkSet("90", "5")] },  // reordered to index 0
    { name: "Row",   notes: "", sets: [mkSet("65", "8")] },  // added last week
    { name: "Squat", notes: "", sets: [mkSet("110", "5")] }, // reordered to index 2
  ],
};
const prevMulti = buildPrevByName([week3ago, weekLast]);
eq(prevMulti["bench"]?.working, ["90×5"],  "prev multi: reordered exercise (idx 1->0) takes LAST week, not 3 weeks ago");
eq(prevMulti["squat"]?.working, ["110×5"], "prev multi: reordered exercise (idx 0->2) takes LAST week by name");
eq(prevMulti["row"]?.working,   ["65×8"],  "prev multi: exercise added last week shows its own figures");
eq(prevMulti["curl"]?.working,  ["20×12"], "prev multi: exercise only done 3 weeks ago still shows its last recorded figures");
// Recency is decided by completedAt, not array order — reversing the input is identical.
eq(buildPrevByName([weekLast, week3ago])["bench"]?.working, ["90×5"], "prev multi: array order irrelevant — newest completedAt wins");

// ── buildPrevByName day scoping ─────────────────────────────────────────────────
// The same exercise programmed on two days (Lateral Raise heavier on Push than
// on Arms). With a day scope, this map holds ONLY sessions of THAT day, never
// the most recent appearance overall: an exercise the day has no history for
// isn't in it. (A card then reads its last time on another day, saying where:
// buildPrevSetsLookup, the "elsewhere" checks above.)
const mkDaySession = (
  id: string, date: string, workoutName: string, exs: [string, string, string][],
  ids?: { dayId?: string; programId?: string },
): CompletedWorkout => ({
  id, date, completedAt: `${date}T10:00:00.000Z`, workoutName, durationSeconds: 0,
  dayId: ids?.dayId, programId: ids?.programId,
  exercises: exs.map(([name, w, r]) => ({ name, notes: "", sets: [mkSet(w, r)] })),
});
const dayHist = [
  mkDaySession("push1", "2026-06-01", "Push", [["Lateral Raise", "12", "10"], ["Bench", "100", "5"]]),
  mkDaySession("arms1", "2026-06-04", "Arms", [["Lateral Raise", "8", "15"], ["Curl", "20", "12"]]),
];
eq(buildPrevByName(dayHist, undefined, { name: "Push" })["lateral raise"]?.working, ["12×10"], "prev day-scoped: Push day shows Push numbers even though Arms session is newer");
eq(buildPrevByName(dayHist, undefined, { name: "Arms" })["lateral raise"]?.working, ["8×15"], "prev day-scoped: Arms day shows Arms numbers");
eq(buildPrevByName(dayHist)["lateral raise"]?.working, ["8×15"], "prev unscoped: newest appearance on any day wins (unchanged)");
eq(buildPrevByName(dayHist, undefined, { name: "Push" })["curl"], undefined, "prev day-scoped: exercise never done on this day isn't in the day's own map");
eq(buildPrevByName(dayHist, undefined, { name: " push " })["lateral raise"]?.working, ["12×10"], "prev day-scoped: day match is trimmed + case-insensitive");
eq(buildPrevByName(dayHist, "2026-06-04", { name: "Arms" })["lateral raise"], undefined, "prev day-scoped + beforeDate: no earlier Arms session -> blank, not the earlier Push one");
const dayHist2 = [...dayHist, mkDaySession("push2", "2026-06-08", "Push", [["Lateral Raise", "14", "8"]])];
eq(buildPrevByName(dayHist2, undefined, { name: "Push" })["lateral raise"]?.working, ["14×8"], "prev day-scoped: newest session OF the day wins");

// Two days of one program that SHARE a name — the case a name alone can't tell
// apart. "Upper" at cycle slots d0 and d3, the same press on both.
const twoUpper = [
  mkDaySession("u0a", "2026-07-08", "Upper", [["Incline Press", "30", "10"]], { dayId: "d0", programId: "P" }),
  mkDaySession("u3", "2026-07-11", "Upper", [["Incline Press", "40", "8"]], { dayId: "d3", programId: "P" }),
  mkDaySession("u0b", "2026-07-12", "Upper", [["Incline Press", "32", "10"]], { dayId: "d0", programId: "P" }),
];
const upperA = { name: "Upper", dayId: "d0", programId: "P", absorbsUnidentified: true };
const upperB = { name: "Upper", dayId: "d3", programId: "P", absorbsUnidentified: false };
eq(buildPrevByName(twoUpper, undefined, upperB)["incline press"]?.working, ["40×8"], "prev two same-named days: 2nd Upper keeps its own numbers");
eq(buildPrevByName(twoUpper, undefined, upperA)["incline press"]?.working, ["32×10"], "prev two same-named days: 1st Upper keeps its own numbers");

// A session the dayId backfill couldn't attribute (or a free workout) carries no
// dayId, so it can only be matched by name. It attaches to the FIRST day with
// that name and to no other — otherwise the 2nd Upper shows weights that were
// actually lifted on the 1st.
const unidentified = [
  mkDaySession("u3", "2026-07-11", "Upper", [["Incline Press", "40", "8"]], { dayId: "d3", programId: "P" }),
  mkDaySession("uX", "2026-07-12", "Upper", [["Incline Press", "32", "10"]], { programId: "P" }),
];
eq(buildPrevByName(unidentified, undefined, upperB)["incline press"]?.working, ["40×8"], "prev unidentified session: does NOT leak onto the 2nd same-named day");
eq(buildPrevByName(unidentified, undefined, upperA)["incline press"]?.working, ["32×10"], "prev unidentified session: absorbed by the 1st same-named day");

// Positional fallback ids (d0, d1, …) are only unique within a program, so a
// slot id must never match across programs.
const crossProgram = [
  mkDaySession("old", "2026-07-12", "Upper", [["Incline Press", "20", "10"]], { dayId: "d3", programId: "OLD" }),
  mkDaySession("cur", "2026-07-08", "Upper", [["Incline Press", "40", "8"]], { dayId: "d3", programId: "P" }),
];
eq(buildPrevByName(crossProgram, undefined, upperB)["incline press"]?.working, ["40×8"], "prev cross-program: another program's slot d3 does not match this program's d3");

// prevDayScopeFor marks the day against its own program: first "Upper" absorbs,
// the second does not.
{
  const twoUpperProgram: SavedProgram = {
    id: "P", name: "UL", totalWeeks: 6, currentWeek: 1, status: "active",
    startDate: "01 Jul 2026", trainingDays: 4, cycleDays: 6,
    cyclePattern: ["Upper", "Lower", "Rest", "Upper", "Lower", "Rest"],
    workouts: {},
  };
  eq(
    prevDayScopeFor({ name: "Upper", programId: "P", dayId: "d0" }, twoUpperProgram),
    { name: "Upper", dayId: "d0", programId: "P", absorbsUnidentified: true, places: {} },
    "prevDayScopeFor: first same-named day absorbs unidentified sessions (and its places, none here)",
  );
  eq(
    prevDayScopeFor({ name: "Upper", programId: "P", dayId: "d3" }, twoUpperProgram).absorbsUnidentified,
    false,
    "prevDayScopeFor: second same-named day does not absorb",
  );
  eq(
    prevDayScopeFor({ name: "Freestyle" }, null).absorbsUnidentified,
    true,
    "prevDayScopeFor: free workout (no program, no dayId) absorbs",
  );
}

eq(exerciseKey("  Bench Press  "), "bench press", "exerciseKey trims + lowercases");

// ── mappers: app <-> Supabase row round-trips ──────────────────────────────────
{
  const p: SavedProgram = {
    id: "uuid-p", name: "PPL", totalWeeks: 8, currentWeek: 2, status: "active",
    startDate: "01 Jan 2026", completedDate: "05 Mar 2026", cycleOffset: 2,
    trainingDays: 3, cycleDays: 7,
    cyclePattern: ["Push", "Pull", "Rest"],
    workouts: { "0:Push": [{ id: "e1", name: "Bench Press", sets: [{ type: "working", reps: "5" }] }] },
    extraWorkouts: ["Extra A"],
  };
  const pRow: ProgramRow = { ...programToRow(p, "user-1"), id: "uuid-p", created_at: "t", updated_at: "t" };
  eq(pRow.start_date, "2026-01-01", "program start_date -> YMD");
  eq(programFromRow(pRow), p, "program row round-trip");

  const w: CompletedWorkout = {
    id: "uuid-w", date: "2026-02-02", completedAt: "2026-02-02T10:00:00.000Z",
    workoutName: "Push", durationSeconds: 3600,
    exercises: [{ name: "Bench Press", notes: "", sets: [{ type: "working", weight: "100", reps: "5", done: true }] }],
    sessionNotes: "felt good", programId: "uuid-p",
  };
  const wRow: WorkoutRow = { ...workoutToRow(w, "user-1", "uuid-p"), id: "uuid-w", created_at: "t", updated_at: "t" };
  eq(workoutFromRow(wRow), w, "workout row round-trip (with program)");

  const free: CompletedWorkout = { ...w, id: "uuid-f", programId: "" };
  const freeRow: WorkoutRow = { ...workoutToRow(free, "user-1", null), id: "uuid-f", created_at: "t", updated_at: "t" };
  eq(freeRow.program_id, null, "free workout -> program_id null");
  eq(freeRow.program_unknown, false, "free workout -> program_unknown false");
  eq(workoutFromRow(freeRow).programId, "", "free workout program_id null -> ''");

  // A legacy record (no programId) also has program_id null, and must come back
  // as legacy (still attributed by name), not as a free workout (0033).
  const legacy: CompletedWorkout = { ...w, id: "uuid-l", programId: undefined };
  const legacyRow: WorkoutRow = { ...workoutToRow(legacy, "user-1", null), id: "uuid-l", created_at: "t", updated_at: "t" };
  eq([legacyRow.program_id, legacyRow.program_unknown], [null, true], "legacy workout -> program_id null, program_unknown true");
  eq(workoutFromRow(legacyRow).programId, undefined, "legacy workout comes back legacy, not free");
  const preFlagRow: Partial<WorkoutRow> = { ...legacyRow };
  delete preFlagRow.program_unknown;
  eq(workoutFromRow(preFlagRow as WorkoutRow).programId, "", "a row from before program_unknown existed reads as free, as it always did");

  const j: JournalEntry = { id: "uuid-j", title: "T", body: "B", createdAt: "2026-01-01T00:00:00.000Z" };
  const jRow: JournalRow = { ...journalToRow(j, "user-1"), id: "uuid-j", updated_at: "t" };
  eq(journalFromRow(jRow), j, "journal row round-trip");

  const c: CustomExercise = { name: "My Curl", muscles: ["Arms"], imageUri: "file://x", videoUri: undefined, description: "desc" };
  const cRow: CustomExerciseRow = { ...customToRow(c, "user-1"), id: "uuid-c", created_at: "t", updated_at: "t" };
  eq(customFromRow(cRow), c, "custom exercise row round-trip");
}

// ── toReplaceUserDataPayload: program_index linkage for the atomic push RPC ─────
{
  const progs: SavedProgram[] = [
    { id: "local-A", name: "A", totalWeeks: 8, currentWeek: 1, status: "active",
      startDate: "01 Jan 2026", trainingDays: 3, cycleDays: 7,
      cyclePattern: ["Push", "Rest"], workouts: {} },
    { id: "local-B", name: "B", totalWeeks: 8, currentWeek: 1, status: "completed",
      startDate: "01 Feb 2026", trainingDays: 3, cycleDays: 7,
      cyclePattern: ["Pull", "Rest"], workouts: {} },
  ];
  const mkW = (id: string, programId: string | undefined): CompletedWorkout => ({
    id, date: "2026-02-02", completedAt: "2026-02-02T10:00:00.000Z",
    workoutName: "Push", durationSeconds: 0,
    exercises: [{ name: "Bench", notes: "", sets: [{ type: "working", weight: "100", reps: "5", done: true }] }],
    ...(programId !== undefined ? { programId } : {}),
  });
  const history: CompletedWorkout[] = [
    mkW("w-A", "local-A"),   // -> index 0
    mkW("w-B", "local-B"),   // -> index 1
    mkW("w-free", ""),       // free workout -> null
    mkW("w-legacy", undefined), // legacy (no programId) -> null
    mkW("w-ghost", "gone"),  // references a program not in the list -> null
  ];
  const payload = toReplaceUserDataPayload(progs, history, [], [], "user-1");
  eq(payload.p_programs.length, 2, "replacePayload: program count");
  eq(payload.p_programs[0].start_date, "2026-01-01", "replacePayload: start_date converted to YMD");
  eq(payload.p_workouts.map(w => w.program_index), [0, 1, null, null, null], "replacePayload: program_index resolves by array position; free/legacy/missing -> null");
  eq(payload.p_workouts.map(w => w.program_unknown), [false, false, false, true, false],
    "replacePayload: only the legacy record is marked program_unknown (a missing program is still a known one)");
  // The uuid-only program_id must NOT leak into the payload (server uses program_index).
  check(!("program_id" in (payload.p_workouts[0] as object)), "replacePayload: program_id stripped from workout payload");
}

// ── units: kg-canonical display / input conversion ─────────────────────────────
eq(trimNumber(100, 1), "100", "trimNumber: whole");
eq(trimNumber(100.5, 1), "100.5", "trimNumber: 1dp");
eq(trimNumber(99.999999, 1), "100", "trimNumber: rounds up");
eq(trimNumber(0, 1), "0", "trimNumber: zero");

// kg mode is a passthrough lens (no value change for kg loggers).
eq(formatWeightForDisplay("100", true), "100", "display kg: as-is");
eq(parseWeightToKg("100", true), "100", "input kg: as-is");

// lb mode: stored kg shows as lb, typed lb stores as kg.
eq(formatWeightForDisplay("100", false), "220.5", "display lb: 100kg -> 220.5lb");
eq(parseWeightToKg("225", false), trimNumber(225 * KG_PER_LB, 3), "input lb: 225lb -> kg");

// The property that prevents drift: typing a clean lb value and showing it back
// must round-trip to the same number.
for (const lb of ["45", "100", "135", "225", "315", "100.5"]) {
  const storedKg = parseWeightToKg(lb, false);
  eq(formatWeightForDisplay(storedKg, false), trimNumber(parseFloat(lb), 1), `lb round-trip: ${lb} -> kg -> ${lb}`);
}

// Bodyweight / empty pass through untouched in every direction.
for (const bw of ["BW", "", "—"]) {
  eq(formatWeightForDisplay(bw, false), bw, `display passthrough: "${bw}"`);
  eq(parseWeightToKg(bw, false), bw, `input passthrough: "${bw}"`);
  eq(migrateWeightLbToKg(bw), bw, `migrate passthrough: "${bw}"`);
}

// Migration: a lb-mode user's stored "225" (really lb) becomes canonical kg,
// and then displays back as 225 lb — their numbers look identical post-migration.
{
  const migrated = migrateWeightLbToKg("225");
  eq(migrated, trimNumber(225 * KG_PER_LB, 3), "migrate: 225 (lb) -> kg");
  eq(formatWeightForDisplay(migrated, false), "225", "migrate then display in lb: unchanged to the user");
}

// ── prescribed weights read in the unit they were entered in ────────────────────
{
  const lbTyped = parseWeightToKg("225", false); // an lb trainer's 225
  // The author's number and unit, whatever the viewer's own unit is.
  eq(prescribedWeight(lbTyped, "lb", true), { text: "225", unit: "lb" }, "prescribed: an lb weight reads 225 lbs to a kg viewer");
  eq(prescribedWeight(lbTyped, "lb", false), { text: "225", unit: "lb" }, "prescribed: ...and to an lb viewer");
  eq(prescribedWeight("100", "kg", false), { text: "100", unit: "kg" }, "prescribed: a kg weight reads 100 kg to an lb viewer");
  eq(prescribedWeight("102.5", "kg", true), { text: "102.5", unit: "kg" }, "prescribed: kg decimals kept as typed");
  // Untagged (older) weights follow the viewer, as they always did.
  eq(prescribedWeight("100", undefined, false), { text: "220.5", unit: "lb" }, "prescribed: an untagged weight follows the viewer");
  eq(prescribedWeight("100", undefined, true), { text: "100", unit: "kg" }, "prescribed: ...in either unit");
  // A logging field's placeholder carries its unit only when it isn't the logger's.
  eq(prescribedPlaceholder("100", "kg", true), "100", "placeholder: same unit, just the number");
  eq(prescribedPlaceholder("100", "kg", false), "100 kg", "placeholder: the other unit says so");
  eq(prescribedPlaceholder(lbTyped, "lb", true), "225 lb", "placeholder: an lb prescription in a kg field");
  eq(prescribedPlaceholder("BW", "kg", false), "BW", "placeholder: a non-load passes through");

  // Stamping touches only untagged loads, never mutates, and hands back the
  // same object when there's nothing to do.
  const w: WorkoutMap = { "0:Push": [
    { id: "a", name: "Bench", sets: [
      { type: "working", weightKg: "100" },
      { type: "working", weightKg: lbTyped, weightUnit: "lb" },
      { type: "working" },
      { type: "working", weightKg: "BW" },
    ] },
    { id: "b", name: "Dips", sets: [{ type: "working", reps: "10" }] },
  ] };
  const stamped = stampWeightUnits(w, "kg");
  eq(stamped["0:Push"][0].sets.map(s => s.weightUnit), ["kg", "lb", undefined, undefined], "stamp: untagged loads only, tagged kept");
  check(stamped["0:Push"][1] === w["0:Push"][1], "stamp: an exercise with nothing to stamp is kept by identity");
  check(stampWeightUnits(stamped, "lb") === stamped, "stamp: nothing untagged left, same object back");
  check(w["0:Push"][0].sets[0].weightUnit === undefined, "stamp: never mutates its input");
}

// ── weight migration transformers (lb → kg) ────────────────────────────────────
{
  const hist: CompletedWorkout[] = [{
    id: "m", date: "2026-05-01", completedAt: "2026-05-01T10:00:00.000Z",
    workoutName: "Push", durationSeconds: 0,
    exercises: [{ name: "Bench", notes: "", sets: [
      { type: "working", weight: "225", reps: "5", done: true },  // lb -> kg
      { type: "working", weight: "BW", reps: "10", done: true },  // passthrough
    ] }],
  }];
  const out = migrateHistoryWeights(hist);
  eq(out[0].exercises[0].sets[0].weight, trimNumber(225 * KG_PER_LB, 3), "migrate history: 225lb -> kg");
  eq(out[0].exercises[0].sets[1].weight, "BW", "migrate history: BW untouched");
  eq(out[0].exercises[0].sets[0].reps, "5", "migrate history: reps untouched");

  const progs: SavedProgram[] = [{
    id: "p", name: "P", totalWeeks: 8, currentWeek: 1, status: "active",
    startDate: "01 Jan 2026", trainingDays: 3, cycleDays: 7,
    cyclePattern: ["Push", "Rest"],
    workouts: { "0:Push": [{ id: "e1", name: "Bench", sets: [
      { type: "working", weightKg: "135", reps: "5" },
      { type: "working" },  // no weightKg -> untouched
    ] }] },
  }];
  const pOut = migrateProgramWeights(progs);
  eq(pOut[0].workouts["0:Push"][0].sets[0].weightKg, trimNumber(135 * KG_PER_LB, 3), "migrate program: 135lb -> kg");
  eq(pOut[0].workouts["0:Push"][0].sets[1].weightKg, undefined, "migrate program: missing weightKg untouched");
}

// ── day ids: normalization ─────────────────────────────────────────────────────
{
  eq(normalizeDayIds(undefined, 4), ["d0", "d1", "d2", "d3"], "dayIds: legacy program gets deterministic positional ids");
  eq(normalizeDayIds(["a", "b"], 4).slice(0, 2), ["a", "b"], "dayIds: existing entries preserved when growing");
  eq(normalizeDayIds(["a", "b", "c", "d"], 2), ["a", "b"], "dayIds: trimmed when the cycle shrinks");
  const grown = normalizeDayIds(["a", "b"], 3);
  check(grown[2] !== "a" && grown[2] !== "b" && grown.length === 3, "dayIds: new slot gets a distinct id");
  // A reorder that lands a real id in the position whose positional id is taken
  // must not hand out a duplicate.
  const reordered = normalizeDayIds(["d1", undefined as unknown as string, "d0"], 3);
  check(new Set(reordered).size === 3, "dayIds: gap fill never duplicates an existing id");
  eq(dayIdAt({ dayIds: undefined }, 3), "d3", "dayIdAt: falls back to the positional id");
  eq(dayIdAt({ dayIds: ["x", "y"] }, 1), "y", "dayIdAt: uses the stored id");
}

// ── day keys: rename must not drop a day's exercises ───────────────────────────
// The builder's map is keyed `${index}:${label}`, so renaming a day changes its
// key. Every reload/save path re-keys through canonicalizeWorkouts, which
// carries exercises across by cycle INDEX — looking the new key up directly is
// what used to empty a renamed day.
{
  const bench = [{ id: "e1", name: "Bench", sets: [{ type: "working" as const }] }];
  const squat = [{ id: "e2", name: "Squat", sets: [{ type: "working" as const }] }];
  const before = { "0:Upper": bench, "1:Lower": squat };
  const isTraining = [true, true];

  // Both days renamed at once — the exact case that lost them.
  const renamed = canonicalizeWorkouts(before, ["Upper A", "Lower B"], isTraining);
  eq(Object.keys(renamed).sort(), ["0:Upper A", "1:Lower B"], "canonicalize: keys follow the new names");
  eq(renamed["0:Upper A"], bench, "canonicalize: renamed day keeps its exercises");
  eq(renamed["1:Lower B"], squat, "canonicalize: the other renamed day keeps its own");

  // Two days renamed to the SAME name stay separate — the index disambiguates.
  const twins = canonicalizeWorkouts(before, ["Upper", "Upper"], isTraining);
  eq(twins["0:Upper"], bench, "canonicalize: first same-named day keeps its exercises");
  eq(twins["1:Upper"], squat, "canonicalize: second same-named day is not merged into the first");

  // Turning a day into Rest drops it; an unnamed training day is keyed "Workout".
  eq(Object.keys(canonicalizeWorkouts(before, ["Upper", "Lower"], [true, false])), ["0:Upper"], "canonicalize: a day switched to Rest leaves the map");
  eq(Object.keys(canonicalizeWorkouts(before, ["", "Lower"], isTraining)), ["0:Workout", "1:Lower"], "canonicalize: unnamed training day keyed 'Workout'");
  eq(canonicalizeWorkouts({}, ["Upper"], [true]), { "0:Upper": [] }, "canonicalize: a brand-new day starts empty");
  // A malformed key can't poison the carry-over.
  eq(canonicalizeWorkouts({ "junk": bench }, ["Upper"], [true]), { "0:Upper": [] }, "canonicalize: malformed keys are skipped, not re-keyed");

  eq(trainingDayKeys(["Push", "", "Pull"], [true, false, true]), ["0:Push", "2:Pull"], "trainingDayKeys: rest days skipped, index preserved");
  eq(dayLabel("3:Push"), "Push", "dayLabel: strips the index");
  eq(dayLabel("3:A:B"), "A:B", "dayLabel: a label containing ':' round-trips");
  eq(parseDayKey("3:A:B"), { idx: 3, label: "A:B" }, "parseDayKey: splits on the first colon only");
  eq(parseDayKey("x:Push"), null, "parseDayKey: non-numeric index -> null");
  eq(parseDayKey(":Push"), null, "parseDayKey: missing index -> null");
}

// ── day ids: forking a day whose identity changed mid-program ──────────────────
// Editing a running program must not silently pool two different workouts into
// one trend, nor split a day that only moved or only got a new label. A day
// forks (new id, old sessions become a historical day) ONLY when its name AND
// its exercise list both changed.
{
  const bench = [{ id: "e1", name: "Bench", sets: [{ type: "working" as const }] }];
  const incline = [{ id: "e2", name: "Incline Press", sets: [{ type: "working" as const }] }];
  const squat = [{ id: "e3", name: "Squat", sets: [{ type: "working" as const }] }];
  type DaySnapshot = { cyclePattern: string[]; dayIds: string[]; workouts: WorkoutMap };
  const before: DaySnapshot = {
    cyclePattern: ["Upper", "Lower", "Rest"],
    dayIds: ["d0", "d1", "d2"],
    workouts: { "0:Upper": bench, "1:Lower": squat },
  };
  const fork = (after: DaySnapshot) => forkChangedDayIds(before, after);

  // Nothing changed at all.
  eq(fork(before), ["d0", "d1", "d2"], "fork: an untouched program keeps every id");

  // Renamed only — same workout, new label. One continuous trend.
  eq(
    fork({ ...before, cyclePattern: ["Upper A", "Lower", "Rest"], workouts: { "0:Upper A": bench, "1:Lower": squat } }),
    ["d0", "d1", "d2"],
    "fork: rename alone does NOT fork",
  );

  // Exercises swapped only — normal in-program tuning, stays one day.
  eq(
    fork({ ...before, workouts: { "0:Upper": incline, "1:Lower": squat } }),
    ["d0", "d1", "d2"],
    "fork: swapping exercises alone does NOT fork",
  );

  // Sets/reps/weight edited under the same names — programming, not a new day.
  eq(
    fork({
      ...before,
      cyclePattern: ["Upper A", "Lower", "Rest"],
      workouts: {
        "0:Upper A": [{ id: "e1", name: "Bench", sets: [{ type: "working" as const, reps: "5" }, { type: "working" as const }] }],
        "1:Lower": squat,
      },
    }),
    ["d0", "d1", "d2"],
    "fork: rename + set/rep edits (same exercises) does NOT fork",
  );

  // Moved to another slot, carrying its id and exercises — the Progress page
  // does not care which cycle day a session fell on.
  eq(
    fork({
      cyclePattern: ["Lower", "Upper", "Rest"],
      dayIds: ["d1", "d0", "d2"],
      workouts: { "0:Lower": squat, "1:Upper": bench },
    }),
    ["d1", "d0", "d2"],
    "fork: moving a day to another slot does NOT fork",
  );

  // Renamed AND re-stocked → forks. Only that day; the untouched one is stable.
  {
    const out = fork({
      ...before,
      cyclePattern: ["Upper A", "Lower", "Rest"],
      workouts: { "0:Upper A": incline, "1:Lower": squat },
    });
    check(out[0] !== "d0", "fork: rename + exercise change mints a new id");
    eq(out.slice(1), ["d1", "d2"], "fork: only the changed day forks");
  }

  // Adding an exercise counts as an exercise change (the chosen threshold).
  {
    const out = fork({
      ...before,
      cyclePattern: ["Upper A", "Lower", "Rest"],
      workouts: { "0:Upper A": [...bench, ...incline], "1:Lower": squat },
    });
    check(out[0] !== "d0", "fork: rename + an added exercise forks");
  }

  // A slot that didn't exist before has nothing to fork from.
  eq(
    forkChangedDayIds(before, {
      cyclePattern: ["Upper", "Lower", "Arms"],
      dayIds: ["d0", "d1", "brand-new"],
      workouts: { "0:Upper": bench, "1:Lower": squat, "2:Arms": incline },
    }),
    ["d0", "d1", "brand-new"],
    "fork: a newly added day keeps the id it was given",
  );
}

// ── day ids: history backfill ──────────────────────────────────────────────────
// The rename case the whole feature exists for: a cycle ran "Upper" on days 0
// and 4, sessions were logged under that name, then the days were renamed to
// "Upper A" / "Upper B". No day still carries the logged name, so each session
// is attributed by the cycle math for the date it was performed on.
{
  const renamed = makeProgram({
    id: "pR",
    startDate: "01 Jan 2026",
    cyclePattern: ["Upper A", "Lower", "Rest", "Rest", "Upper B", "Rest", "Rest"],
    dayIds: ["d0", "d1", "d2", "d3", "d4", "d5", "d6"],
    workouts: {},
  });
  const hist: CompletedWorkout[] = [
    // 01 Jan 2026 is cycle day 0 -> "Upper A"
    { id: "h1", date: "2026-01-01", completedAt: "2026-01-01T10:00:00.000Z", workoutName: "Upper", durationSeconds: 0, exercises: [], programId: "pR" },
    // 05 Jan 2026 is cycle day 4 -> "Upper B"
    { id: "h2", date: "2026-01-05", completedAt: "2026-01-05T10:00:00.000Z", workoutName: "Upper", durationSeconds: 0, exercises: [], programId: "pR" },
    // Name still matches exactly one slot -> that slot wins over the date.
    { id: "h3", date: "2026-01-05", completedAt: "2026-01-05T11:00:00.000Z", workoutName: "Lower", durationSeconds: 0, exercises: [], programId: "pR" },
    // Free workout: no slot to point at.
    { id: "h4", date: "2026-01-06", completedAt: "2026-01-06T10:00:00.000Z", workoutName: "Upper", durationSeconds: 0, exercises: [], programId: "" },
    // Already attributed: left exactly as-is.
    { id: "h5", date: "2026-01-01", completedAt: "2026-01-01T12:00:00.000Z", workoutName: "Upper", durationSeconds: 0, exercises: [], programId: "pR", dayId: "d4" },
  ];
  const out = backfillHistoryDayIds(hist, [renamed]);
  eq(out.map(w => w.dayId), ["d0", "d4", "d1", undefined, "d4"], "backfill: renamed days attributed by date, names by name, free workouts skipped");
  eq(out[3], hist[3], "backfill: an unattributable record is returned untouched");

  // A hold placed on the program afterwards must not un-attribute its history.
  const held = { ...renamed, pausedAt: "2026-01-02" };
  eq(resolveHistoricDayId(hist[1], held), "d4", "backfill: a later hold doesn't erase which day a session was performed on");

  // Two slots that still share the name: the date breaks the tie.
  const twins = makeProgram({
    id: "pT",
    cyclePattern: ["Upper", "Lower", "Rest", "Rest", "Upper", "Rest", "Rest"],
    dayIds: ["d0", "d1", "d2", "d3", "d4", "d5", "d6"],
    workouts: {},
  });
  eq(resolveHistoricDayId({ ...hist[1], programId: "pT" }, twins), "d4", "backfill: same-named slots disambiguated by the session's date");
  // Off-schedule session (that date is a Rest slot) falls back to the first match.
  eq(resolveHistoricDayId({ ...hist[1], date: "2026-01-03", programId: "pT" }, twins), "d0", "backfill: off-schedule same-named session lands on the first slot");

  // Programs without ids get the deterministic set, and one that has them is untouched.
  const [filled] = assignProgramDayIds([makeProgram({ dayIds: undefined })]);
  eq(filled.dayIds, ["d0", "d1", "d2", "d3", "d4", "d5", "d6"], "assignProgramDayIds: fills a legacy program");
  check(assignProgramDayIds([renamed])[0] === renamed, "assignProgramDayIds: a complete program is returned by identity");
}

// ── the Workout tab's held session belongs to its day ─────────────────────────
// A session's order, swaps and adds were for the day it was built for. Kept
// whenever it judged itself in progress, one left held in the app carried its
// swapped order into the same program day a week later (user report,
// 2026-10-05). Its notes and numbers follow each exercise by place either way
// (the "place:" checks above). And one shaped before it started (reordered,
// swapped, sets added) is kept too, while its day still schedules it: those
// edits went the moment the user left the tab (user report, 2026-10-07).
{
  const MON = "2026-10-05";
  const NEXT_MON = "2026-10-12";
  const push = { name: "Push", programId: "P", dayId: "d0" };
  const legs = { name: "Legs", programId: "P", dayId: "d2" };
  const held = (over: Partial<Parameters<typeof keepsHeldSession>[0]>) =>
    ({ day: MON, live: false, lastActivityAt: null, started: false, shaped: false, workout: push, ...over });
  // 12:30am on Monday, for the sessions carried past midnight below.
  const NOW = new Date(2026, 9, 5, 0, 30).getTime();
  const MIN = 60_000;
  eq(keepsHeldSession(held({ day: null, workout: null }), MON, push), false, "held: nothing held, the day is built from the program");
  eq(keepsHeldSession(held({}), MON, push), false, "held: an untouched session is rebuilt (a program edit shows)");
  eq(keepsHeldSession(held({ started: true }), MON, push), true, "held: a ticked session is kept on its own day");
  eq(keepsHeldSession(held({ live: true }), MON, push), true, "held: a running session is kept on its own day");
  eq(keepsHeldSession(held({ started: true }), NEXT_MON, push), false,
    "held: a week on, last week's reordered session starts again in the program's order");
  eq(keepsHeldSession(held({ day: "2026-10-04", started: true }), MON, push), false,
    "held: yesterday's unfinished session, its clock stopped, doesn't become today's");
  eq(keepsHeldSession(held({ day: "2026-10-04", live: true, started: true, lastActivityAt: NOW - 10 * MIN }), MON, push, NOW), true,
    "held: a session still being logged past midnight carries on");
  eq(keepsHeldSession(held({ day: "2026-10-04", live: true, started: true, lastActivityAt: NOW - 61 * MIN }), MON, push, NOW), false,
    "held: one whose clock still runs but nothing's been logged for an hour was forgotten: it goes (to the Journal)");
  eq(keepsHeldSession(held({ day: "2026-10-04", live: true, started: true }), MON, push, NOW), false,
    "held: ...and one with no record of when it was last touched (saved before that was kept)");

  // Shaped before starting.
  eq(keepsHeldSession(held({ shaped: true }), MON, push), true, "held: reordered before starting, it's kept on its day");
  eq(keepsHeldSession(held({ shaped: true }), MON, { ...push, name: "Push A" }), true,
    "held: ...through a rename of its day in the builder (the day keeps its id, and the edit waits)");
  eq(keepsHeldSession(held({ shaped: true }), MON, legs), false,
    "held: ...but not once the day schedules another workout (Change Workout Day, Set Workout Date)");
  eq(keepsHeldSession(held({ shaped: true }), MON, null), false, "held: ...or none (Make Rest Day, Move to Tomorrow)");
  eq(keepsHeldSession(held({ shaped: true }), MON, { ...push, programId: "Q" }), false,
    "held: ...or the same day id in another program (every program's ids run d0, d1…)");
  eq(keepsHeldSession(held({ shaped: true }), NEXT_MON, push), false, "held: a week on, it starts in the program's order");
  eq(keepsHeldSession(held({ started: true }), MON, legs), true,
    "held: a started session stays whatever the day now schedules: it's never swapped out underneath");
  eq(sameWorkout({ name: "Upper" }, { name: " upper " }), true, "held: a workout with no day id is matched by name");

  // A custom workout (user request, 2026-11-21): begun, it isn't started, and
  // stays while the day's pick is still a custom workout, whatever it's called
  // by then (a rename) and whatever's in it.
  const arms = { name: "Arms" };
  const armsPicked = { name: "Arms", custom: true };
  const custom = (over: Partial<Parameters<typeof keepsHeldSession>[0]>) => held({ custom: true, shaped: true, workout: arms, ...over });
  eq(keepsHeldSession(custom({}), MON, armsPicked), true, "held: a custom workout just begun, nothing in it, is kept on its day");
  eq(keepsHeldSession(custom({ shaped: false }), MON, armsPicked), true, "held: ...shaped or not");
  eq(keepsHeldSession(custom({}), MON, { name: "Biceps", custom: true }), true, "held: ...through a rename (its pick written again)");
  eq(keepsHeldSession(custom({ workout: { name: "Arms", programId: "P" } }), MON, armsPicked), true,
    "held: ...and when it's to be added to the program (the pick names no program)");
  eq(keepsHeldSession(custom({}), MON, push), false,
    "held: an unstarted custom workout goes once the day's pick does (Set Workout Date, a program made active)");
  eq(keepsHeldSession(custom({}), MON, { ...push, name: "Arms" }), false, "held: ...even for a program day of its name");
  eq(keepsHeldSession(custom({}), MON, null), false, "held: ...or the day is made a rest day");
  eq(keepsHeldSession(custom({ shaped: false, started: true }), MON, push), true,
    "held: a custom workout under way stays whatever the day now schedules: only a replace (asked first) takes it");
  eq(keepsHeldSession(custom({}), NEXT_MON, armsPicked), false, "held: an unstarted custom workout never outlives its day");
  eq(keepsHeldSession(custom({ day: "2026-10-04", started: true, live: true, lastActivityAt: NOW - 10 * MIN }), MON, null, NOW), true,
    "held: one still being logged past midnight carries on, as any session does");

  // A day picked on Change Workout Day over a workout under way (user request,
  // 2026-12-08: Workout Options stays on a workout that's running): another
  // day takes its place, so it's asked about first; the day it's on already
  // changes nothing; and with none under way the pick goes ahead as it did.
  // One not started counts as under way once a note is typed on an exercise,
  // and nothing shaped is put on afresh by its own day picked again (user
  // request, 2026-12-21: nothing tapped may touch a note; found tapping the
  // real page, where both went without a word).
  const going = (w: SessionWorkout) => ({ ...w, logged: true, shaped: true });
  const noted = (w: SessionWorkout) => ({ ...w, logged: true, shaped: true });
  const shapedOnly = (w: SessionWorkout) => ({ ...w, logged: false, shaped: true });
  const untouched = (w: SessionWorkout) => ({ ...w, logged: false, shaped: false });
  eq(dayPickOver(null, legs), "pick", "pick: nothing on the tab, the day picked goes on today");
  eq(dayPickOver(null, null), "pick", "pick: ...and so does Rest Day (which asks its own question)");
  eq(dayPickOver(untouched(push), legs), "pick", "pick: nothing done to the workout, the day picked goes on today");
  eq(dayPickOver(untouched(push), null), "pick", "pick: ...and Rest Day");
  eq(dayPickOver(untouched(push), push), "pick", "pick: ...and its own day picked again is put on afresh (nothing to lose, the missed workouts asked about)");
  eq(dayPickOver(going(push), legs), "ask", "pick: over a workout under way, another day asks first");
  eq(dayPickOver(going(push), null), "ask", "pick: ...and Rest Day");
  eq(dayPickOver(going(push), { ...push, programId: "Q" }), "ask", "pick: ...and the same day id in another program");
  eq(dayPickOver(going(push), push), "same", "pick: the day under way picked again changes nothing (afresh, it would empty it)");
  eq(dayPickOver(going(push), { ...push, name: "Push A" }), "same", "pick: ...by its id, whatever it's called now");
  eq(dayPickOver(going({ name: "Upper", programId: "P" }), { name: " upper ", programId: "P" }), "same", "pick: ...or by name, with no id to go by");
  eq(dayPickOver(going({ name: "Push", programId: "P", custom: true }), push), "ask",
    "pick: a custom workout under way is never a program's day, even one of its name (added to that program)");
  eq(dayPickOver(noted(push), legs), "ask", "pick: not started, a note typed on an exercise: another day asks first (it went without a word)");
  eq(dayPickOver(noted(push), null), "ask", "pick: ...and Rest Day");
  eq(dayPickOver(noted(push), push), "same", "pick: ...and its own day picked again changes nothing (it emptied every note)");
  eq(dayPickOver(shapedOnly(push), legs), "pick", "pick: only shaped, no note: another day goes on without a word (user decision, 2026-12-08)");
  eq(dayPickOver(shapedOnly(push), null), "pick", "pick: ...and Rest Day");
  eq(dayPickOver(shapedOnly(push), push), "same", "pick: ...but its own day picked again keeps the swap or move made in it");
  eq(dayPickOver(shapedOnly({ name: "Push", programId: "P", custom: true }), push), "pick",
    "pick: a custom workout begun, nothing typed in it, goes for a day picked without a word");
  eq(dayPickOver({ name: "Arms", custom: true, logged: true, shaped: true }, { name: "Arms" }), "ask",
    "pick: ...and with a note typed in it, asks, even for a day of its name");
  eq(workoutGoesMessage("Push").includes("\"Push\"") && !workoutGoesMessage("Push").includes("—"), true,
    "pick: the question names the workout that goes, with no em dash");
}

// ── a new account's unit, from the phone's region (the profile step) ───────────
// (user pick, 2026-11-27, the Onboarding Redesign canvas)
{
  check(localeUsesPounds("en-US"), "unit: a phone in the US weighs in pounds");
  check(localeUsesPounds("es-US"), "unit: Spanish in the US is still the US");
  check(localeUsesPounds("my-MM") && localeUsesPounds("en-LR"), "unit: Myanmar and Liberia weigh in pounds");
  check(!localeUsesPounds("en-GB") && !localeUsesPounds("en-AU") && !localeUsesPounds("de-DE"), "unit: the UK, Australia and Germany weigh in kilos");
  check(!localeUsesPounds("en"), "unit: no region is kilos");
  check(!localeUsesPounds("es-419"), "unit: Latin America (419) is kilos");
  check(localeUsesPounds("zh-Hant-US"), "unit: a script subtag before the region still finds it");
  check(localeUsesPounds("en_US"), "unit: an underscore between them reads the same");
  check(!localeUsesPounds("us"), "unit: a language called us is no region");
}

// ── numbers typed with a comma, and weights that convert back as they were ─────
// (found in review, 2026-11-25; user request: "ensure that the numbers are just
// correct and can be converted back")
{
  eq(typedNumber("62,5"), "62.5", "typed: a comma decimal mark is a point (most of Europe's number pad)");
  eq(typedNumber("٦٢٫٥"), "62.5", "typed: an Arabic region's digits and decimal mark");
  eq(typedNumber("100"), "100", "typed: a plain number as it is");
  eq(typedNumber("8.5"), "8.5", "typed: a half rep kept");
  eq(parseWeightToKg("62,5", true), "62.5", "a comma weight from before the boxes turned them into points saves as 62.5, not 62");

  eq(loggedKg(""), null, "logged: nothing typed is no weight");
  eq(loggedKg("BW"), null, "logged: BW is no number");
  eq(loggedKg("0"), 0, "logged: 0 is a weight (an assisted lift's no help at all)");
  eq(loggedKg("62.5"), 62.5, "logged: a weight");
  eq(loggedKg("-5"), null, "logged: below 0 is no weight");

  // A session's weights switched to pounds and back come back as they were:
  // 100 kg read 100.02 kg after a kg -> lbs -> kg switch.
  for (const kg of ["100", "102.5", "60.25", "102.3", "20", "0", "42.5", "1.25", "137.5"]) {
    const lb = reinterpretWeightUnit(kg, true, false);
    eq(reinterpretWeightUnit(lb, false, true), kg, `switch and back: ${kg} kg -> ${lb} lbs -> ${kg} kg`);
  }
  for (const lb of ["225", "220.5", "135", "45", "100.5", "0"]) {
    const kg = reinterpretWeightUnit(lb, false, true);
    eq(reinterpretWeightUnit(kg, true, false), lb, `switch and back: ${lb} lbs -> ${kg} kg -> ${lb} lbs`);
  }
  eq(reinterpretWeightUnit("220.5", false, true), "100", "220.5 lbs switched to kilos reads 100, not 100.02");
  eq(reinterpretWeightUnit("47.25", false, true), formatWeightForDisplay(parseWeightToKg("47.25", false), true), "a weight more exact than pounds show converts as it is");
  eq(reinterpretWeightUnit("BW", false, true), "BW", "BW passes through a switch");

  // An edit saved back keeps every weight left as it was shown exactly as it
  // was saved: 102.5 kg read as 226 lbs came back 102.512.
  const inLbs = keepSavedKg(["102.5", "102.058", ""], false);
  eq(inLbs(formatWeightForDisplay("102.5", false)), "102.5", "edit in lbs: 102.5 kg shown as 226 saves as 102.5");
  eq(inLbs("225"), "102.058", "edit in lbs: a pound weight saves as it was saved");
  eq(inLbs("230"), parseWeightToKg("230", false), "edit in lbs: a changed weight is worked out from what's typed");
  eq(inLbs(""), "", "edit: an empty weight stays empty");
  const inKg = keepSavedKg(["102.058", "80"], true);
  eq(inKg("102.06"), "102.058", "edit in kilos: a pound weight shown as 102.06 saves as 102.058");
  eq(inKg("80"), "80", "edit in kilos: as it was");
  eq(inKg("82.5"), "82.5", "edit in kilos: a changed weight as typed");

  eq(clearlyMore(100.017, 100), false, "same weight: 220.5 lbs (100.017 kg) isn't more than 100 kg");
  eq(clearlyMore(100 + SAME_KG, 100), true, "same weight: SAME_KG more is");
  eq(clearlyMore(100.02 * 5, 100 * 5, 5), false, "same weight: a set's kilos within SAME_KG a rep");
  eq(clearlyMore(102.5 * 5, 100 * 5, 5), true, "a heavier set's kilos are more");
}

// ── fill-down: the sets below of the same kind, empty or still following ───────
// (user decision, 2026-11-25: a warm-up's weight made the working sets its own)
{
  type Row = { kind: "warmup" | "working"; v: string; done?: boolean };
  const fill = (rows: Row[], at: number) =>
    fillDownRows(rows, at, r => r.kind, r => r.v, r => r.done === true);
  const empty: Row[] = [{ kind: "warmup", v: "" }, { kind: "working", v: "" }, { kind: "working", v: "" }, { kind: "working", v: "" }];
  eq(fill(empty, 1), [false, true, true, true], "fill-down: a working set fills the empty working sets below");
  const typed: Row[] = [{ kind: "warmup", v: "" }, { kind: "working", v: "100" }, { kind: "working", v: "100" }, { kind: "working", v: "100" }];
  eq(fill(typed, 0), [true, false, false, false], "fill-down: a warm-up typed after the working sets fills no working set (the bug)");
  const warmups: Row[] = [{ kind: "warmup", v: "" }, { kind: "warmup", v: "" }, { kind: "working", v: "" }];
  eq(fill(warmups, 0), [true, true, false], "fill-down: a warm-up fills the warm-ups below");
  const own: Row[] = [{ kind: "working", v: "100" }, { kind: "working", v: "100" }, { kind: "working", v: "90" }, { kind: "working", v: "" }];
  eq(fill(own, 0), [true, true, false, true], "fill-down: the sets following it and the empty one; a set's own number stays");
  eq(fill([{ kind: "working", v: "" }, { kind: "working", v: "", done: true }], 0), [true, false], "fill-down: a kept set (ticked) is left alone");
  eq(fill(own, 2), [false, false, true, true], "fill-down: never a set above");
  // Typed a digit at a time, the whole number carries down.
  let rows: Row[] = [{ kind: "working", v: "" }, { kind: "working", v: "" }, { kind: "working", v: "" }];
  for (const v of ["1", "10", "100"]) {
    const f = fill(rows, 0);
    rows = rows.map((r, i) => (f[i] ? { ...r, v } : r));
  }
  eq(rows.map(r => r.v), ["100", "100", "100"], "fill-down: 100 typed a digit at a time fills 100");
}

// ── no workout may be called Rest (utils/programDays.ts readsAsRest) ───────────
{
  eq([readsAsRest("Rest"), readsAsRest(" rest "), readsAsRest("REST")], [true, true, true], "rest name: Rest in any case");
  eq([readsAsRest("Rest Day"), readsAsRest("Active Rest"), readsAsRest("Restore")], [false, false, false], "rest name: a name with Rest in it is a name");
  eq([trainingDayName("Rest"), trainingDayName("rest"), trainingDayName(" Push "), trainingDayName("")], ["Workout", "Workout", "Push", "Workout"],
    "training day name: Rest (or nothing) saves as Workout");
  // A custom workout's pick is the custom workout, whatever it's called: one
  // called Rest made today a rest day.
  const pick = resolveWorkoutForDate(p, { date: "2026-01-01", workoutName: "Rest", custom: true }, "2026-01-01");
  eq([pick?.name, pick?.custom], ["Rest", true], "custom workout called Rest: still the custom workout, not a rest day");
}

// ── session times that look like a slip (utils/sessionTime.ts) ────────────────
{
  const tv = (hour: number, minute: number, period: "AM" | "PM") => ({ hour, minute, period });
  const pastMidnight = sessionTimesWarning(tv(6, 0, "PM"), tv(5, 55, "PM"));
  eq(pastMidnight !== null && pastMidnight.includes("past midnight"), true, "times: an end just before the start (a 23h 55m workout) is said");
  eq(sessionTimesWarning(tv(11, 0, "PM"), tv(12, 30, "AM")), null, "times: a late session past midnight is fine");
  eq(sessionTimesWarning(tv(6, 0, "PM"), tv(7, 15, "PM")), null, "times: an ordinary session says nothing");
  eq(sessionTimesWarning(tv(7, 0, "AM"), tv(6, 0, "PM")) !== null, true, "times: 11 hours is said");
  eq(LONG_SESSION_MINS, 300, "times: five hours is long");
  eq(sessionTimesWarning(tv(1, 0, "PM"), tv(5, 59, "PM")), null, "times: just under five hours says nothing");
}

// ── report ─────────────────────────────────────────────────────────────────────
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.error("  ✗ " + f);
  throw new Error(`${failures.length} data-layer assertion(s) failed`);
}
console.log("✓ data-layer invariants hold");
