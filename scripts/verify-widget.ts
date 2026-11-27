// The home and lock screen widgets' snapshot (utils/widgetSnapshot.ts): what
// they show now and on each day ahead without the app opening, read as Home
// and the Workout tab read the day. The widget draws it as it is
// (targets/workout-widget/HomeWidget.swift), so this is what it shows.
//
// Run:  npx tsx scripts/verify-widget.ts
// Exits non-zero if any assertion fails.

import type { CompletedWorkout, Exercise, SavedProgram } from "../constants/programs";
import type { StreakRecord } from "../utils/streak";
import type { WorkoutDraft } from "../utils/unfinishedSession";
import {
  NUDGE_KEEP, NUDGE_START, WIDGET_DAYS, buildWidgetSnapshot, setsText, widgetEntryAt, widgetMoments,
  type WidgetEntry, type WidgetInputs,
} from "../utils/widgetSnapshot";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

// ─── fixture ─────────────────────────────────────────────────────────────────
// Begun Monday 16 Nov 2026, a week's cycle: Mon Push, Tue Pull, Wed rest, Thu
// Legs, Fri Upper, then the weekend off. Push and Pull done this week; it's
// Thursday 26 Nov, 10am, Legs to do.
const CYCLE = ["Push", "Pull", "Rest", "Legs", "Upper", "Rest", "Rest"];
const lift = (id: string, name: string, sets: Exercise["sets"]): Exercise => ({ id, name, sets });
const legs = [
  lift("l1", "Back Squat", [{ type: "warmup", reps: "8" }, ...Array.from({ length: 4 }, () => ({ type: "working" as const, reps: "5", rpe: 8 }))]),
  lift("l2", "Leg Press", Array.from({ length: 3 }, () => ({ type: "working" as const, repMode: "range" as const, repsMin: "10", repsMax: "12" }))),
];
const program: SavedProgram = {
  id: "P", name: "Strength", totalWeeks: 8, currentWeek: 1, status: "active",
  startDate: "16 Nov 2026", trainingDays: 4, cycleDays: 7, cyclePattern: CYCLE,
  dayIds: CYCLE.map((_, i) => `d${i}`),
  workouts: {
    "0:Push": [lift("p1", "Bench Press", [{ type: "working", reps: "8" }])],
    "1:Pull": [lift("u1", "Barbell Row", [{ type: "working", reps: "8" }])],
    "3:Legs": legs,
    "4:Upper": [lift("x1", "Overhead Press", [{ type: "working", reps: "6" }])],
  },
};
const session = (date: string, workoutName: string, dayId: string): CompletedWorkout => ({
  id: `w-${date}`, date, completedAt: `${date}T09:00:00.000Z`, workoutName, durationSeconds: 3480,
  programId: "P", dayId,
  exercises: [{ name: "Bench Press", notes: "", sets: [{ type: "working", weight: "60", reps: "8", done: true }, { type: "working", weight: "60", reps: "8", done: true }] }],
});
const history = [session("2026-11-23", "Push", "d0"), session("2026-11-24", "Pull", "d1")];
const streak: StreakRecord = { count: 8, startDate: "2026-11-19", highestStreak: 8, lastOpenedDate: "2026-11-26", openedDates: [], dayBasis: "local" };
const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m);
const NOW = at(26, 10);

const inputs = (over: Partial<WidgetInputs> = {}): WidgetInputs => ({
  programs: [program], history, override: null, streak, flamePick: null,
  draft: null, clock: { startMs: null, pausedMs: null },
  isDark: false, nudge: true, scale: "rpe", now: NOW, ...over,
});
/** The entry showing at `t`, as the widget picks it. */
const showing = (entries: WidgetEntry[], t: Date) => [...entries].reverse().find(e => e.at <= t.getTime())!;

// ─── the moments ─────────────────────────────────────────────────────────────
{
  const m = widgetMoments(NOW);
  eq(m.length, 1 + 2 * WIDGET_DAYS, "moments: now, then each midnight and 3am for the days ahead");
  eq([m[1].getDate(), m[1].getHours(), m[2].getHours()], [27, 0, 3], "moments: tomorrow's midnight, then its 3am");
  eq(widgetMoments(at(27, 1)).slice(0, 2).map(d => [d.getDate(), d.getHours()]), [[27, 1], [27, 3]], "moments: before 3am, tonight's 3am comes first");
}

// ─── today ───────────────────────────────────────────────────────────────────
{
  const now = widgetEntryAt(inputs(), NOW);
  eq([now.kind, now.label, now.title, now.detail], ["workout", "TODAY", "Legs", "Week 2 of 8 · 2 exercises"], "today: the program's day, its week and its lifts");
  eq([now.programLine, now.short, now.inline], ["Strength · Week 2 of 8", "Week 2 · 2 exercises", "Legs today"], "today: the large widget's and the lock screen's lines");
  eq(now.exercises, [{ name: "Back Squat", sets: "4 × 5 · RPE 8" }, { name: "Leg Press", sets: "3 × 10–12" }], "today: each lift with its sets and target");
  eq(now.week, {
    labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    dots: ["done", "done", "rest", "today", "planned", "rest", "rest"],
    done: 2, planned: 4,
  }, "today: the week as Home has it, Monday first");
  eq([now.streak, now.nudge], [{ count: 8, flame: 0, atRisk: false, lost: false }, ""], "today: the streak as it stands, opened today");
}

// ─── the days ahead, without the app ─────────────────────────────────────────
{
  const { entries, isDark } = buildWidgetSnapshot(inputs());
  eq(isDark, false, "snapshot: the app's own theme");
  eq(entries.every((e, i) => i === 0 || e.at > entries[i - 1].at), true, "snapshot: in time order");
  eq(entries.every((e, i) => i === 0 || JSON.stringify({ ...e, at: 0 }) !== JSON.stringify({ ...entries[i - 1], at: 0 })), true,
    "snapshot: the same entry twice in a row kept once");
  eq(showing(entries, at(27, 1)).title, "Legs", "Friday 1am: still Thursday, Legs not done (getEffectiveToday)");
  const fri = showing(entries, at(27, 3, 30));
  eq([fri.title, fri.week.dots], ["Upper", ["done", "done", "rest", "missed", "today", "rest", "rest"]],
    "Friday 3am: on to Upper, Thursday's Legs missed");
  const sat = showing(entries, at(28, 10));
  eq([sat.kind, sat.title, sat.detail], ["rest", "Rest day", "Next: Push, Monday"], "Saturday: a rest day, and what's next");
  const mon = showing(entries, at(30, 10));
  eq([mon.title, mon.week.dots[0], mon.week.done], ["Push", "today", 0], "next Monday: a new week");
  eq([mon.streak.atRisk, mon.nudge, mon.nudgeShort], [true, NUDGE_KEEP, "Open today to keep your streak"], "next Monday: Friday missed unopened, today's the last day to keep the streak");
  eq([showing(entries, at(28, 10)).streak.atRisk, showing(entries, at(28, 10)).nudge], [false, ""], "Saturday: a rest day can't end it");
  const tue = showing(entries, new Date(2026, 11, 1, 10));
  eq([tue.streak.count, tue.streak.lost, tue.nudge, tue.nudgeShort], [0, true, NUDGE_START, "Open to start a new streak"], "the Tuesday after: two workout days unopened, the streak's gone");
  const quiet = buildWidgetSnapshot(inputs({ nudge: false })).entries;
  eq([showing(quiet, at(30, 10)).nudge, showing(quiet, at(30, 10)).streak.atRisk], ["", true], "Widget Streak Reminder off: no line, the streak as it is");
}

// ─── done, under way ─────────────────────────────────────────────────────────
{
  const done = widgetEntryAt(inputs({ history: [...history, session("2026-11-26", "Legs", "d3")] }), NOW);
  eq([done.kind, done.label, done.title, done.detail], ["done", "DONE TODAY", "Legs", "58 min · 2 sets · Next: Upper, tomorrow"], "done: its time, sets and what's next");
  eq(done.week.dots[3], "todayDone", "done: today's dot ticked");

  const draft: WorkoutDraft = {
    date: "2026-11-26",
    workoutInfo: { name: "Legs", exercises: legs, programId: "P", dayId: "d3" },
    log: {
      l1: { warmup: [{ weight: "60", reps: "8", done: true }], working: [{ weight: "100", reps: "5", done: true }, { weight: "", reps: "", done: false }], notes: "" },
      l2: { warmup: [], working: [{ weight: "", reps: "", done: false }], notes: "" },
    },
  };
  const going = widgetEntryAt(inputs({ draft, clock: { startMs: NOW.getTime() - 600000, pausedMs: null } }), NOW);
  eq([going.kind, going.label, going.detail, going.session],
    ["inProgress", "IN PROGRESS", "2 of 4 sets", { startMs: NOW.getTime() - 600000, pausedSec: 0, done: 2, total: 4 }],
    "under way: its clock and its sets");
  eq(going.exercises, [{ name: "Back Squat", sets: "2 of 3" }, { name: "Leg Press", sets: "0 of 1" }], "under way: each lift's sets done");
  eq(widgetEntryAt(inputs({ draft, clock: { startMs: null, pausedMs: 125000 } }), NOW).session?.pausedSec, 125, "under way, paused: its time stopped");
  eq(widgetEntryAt(inputs({ draft: { ...draft, planned: true }, clock: { startMs: null, pausedMs: null } }), NOW).kind, "workout",
    "a custom workout shaped and left: not under way");
  const later = buildWidgetSnapshot(inputs({ draft, clock: { startMs: NOW.getTime(), pausedMs: null } })).entries;
  eq(showing(later, at(27, 3, 30)).kind, "workout", "under way yesterday: the next day reads its own workout");
}

// ─── other days ──────────────────────────────────────────────────────────────
{
  const other: SavedProgram = {
    ...program, id: "B", name: "Arms Block", status: "completed", cyclePattern: ["Arms"], cycleDays: 1, dayIds: ["b0"],
    workouts: { "0:Arms": [lift("a1", "Curl", [{ type: "working", reps: "12" }, { type: "working", reps: "12" }, { type: "working", reps: "12", drop: true }])] },
  };
  const picked = widgetEntryAt(inputs({ programs: [program, other], override: { date: "2026-11-26", workoutName: "Arms", programId: "B", dayId: "b0" } }), NOW);
  eq([picked.title, picked.detail, picked.programLine, picked.exercises[0].sets], ["Arms", "Arms Block · 1 exercise", "Arms Block", "2 × 12 + drop set"],
    "a day picked from another program: that program's");

  eq(widgetEntryAt(inputs({ programs: [] }), NOW).kind, "noProgram", "no program running");
  const held = widgetEntryAt(inputs({ programs: [{ ...program, pausedAt: "2026-11-25" }] }), NOW);
  eq([held.kind, held.title, held.detail], ["paused", "Program paused", "Strength is on hold"], "a program on hold");
  const soon = widgetEntryAt(inputs({ programs: [{ ...program, startDate: "30 Nov 2026" }], history: [] }), NOW);
  eq([soon.kind, soon.detail], ["rest", "Strength · Starts Mon 30 Nov"], "a program set to start later");
  const soonDone = widgetEntryAt(inputs({ programs: [{ ...program, startDate: "30 Nov 2026" }], history: [{ ...session("2026-11-26", "Custom Workout", ""), programId: "" }] }), NOW);
  eq([soonDone.kind, soonDone.programLine], ["done", "Strength · Starts Mon 30 Nov"], "set to start later, a workout done: its start, never Week 0");
}

// ─── the flame, the lifts in words ───────────────────────────────────────────
{
  const flame = (count: number, flamePick: string | null = null) =>
    widgetEntryAt(inputs({ streak: { ...streak, count }, flamePick }), NOW).streak.flame;
  eq([flame(3), flame(12), flame(25), flame(33), flame(41)], [0, 1, 2, 3, 4], "the flame: each tier's");
  eq([flame(45, "Blue"), flame(33, "Blue")], [2, 3], "the flame: one picked once every one is unlocked, as Home's badge");
  eq(widgetEntryAt(inputs({ streak: null }), NOW).streak, { count: 0, flame: 0, atRisk: false, lost: false }, "no streak yet");

  const hold: Exercise = { id: "h", name: "Plank", isIsometric: true, sets: [{ type: "working", reps: "30" }, { type: "working", reps: "30" }] };
  eq(setsText(hold, "rpe"), "2 × 30s", "a timed hold in seconds");
  eq(setsText(legs[0], "rir"), "4 × 5 · RIR 2", "a target in RIR when Effort As is RIR");
  eq(setsText({ id: "v", name: "Row", sets: [{ type: "working", reps: "8" }, { type: "working", reps: "10" }] }, "rpe"), "2 sets", "reps that differ: just the sets");
  const many = Array.from({ length: 8 }, (_, i) => lift(`m${i}`, `Lift ${i}`, [{ type: "working", reps: "10" }]));
  const long = widgetEntryAt(inputs({ programs: [{ ...program, workouts: { ...program.workouts, "3:Legs": many } }] }), NOW);
  eq([long.exercises.length, long.moreExercises], [6, 2], "the large widget: six lifts, then +2 more");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  throw new Error("widget invariants violated");
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ the widgets show what Home and the Workout tab do, now and on the days ahead");
