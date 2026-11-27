// scripts/verify-reuse-days.ts
//
// Reusing a day in the program builder (user request, 2026-11-22;
// utils/reuseDays.ts): From Saved Workouts and From Other Programs.
//
//   1. Where a copy goes: the next open training day, else a rest day (the one
//      after the last training day first), else a new day at the end, never
//      past 14; the map in cycle order.
//   2. A saved workout as a source: its exercises copied, ids its own.
//   3. Another program's days as sources: its training days with exercises,
//      never a rest day or an empty one; legacy sets in today's shape; never
//      the program being edited or an archived one.
//   4. A program's day copied as it is there: numbers in their units, notes,
//      holds, rest, supersets; its own ids and supersets; the program it came
//      from untouched.
//   5. Ticked is read off the days: numbers put in don't untick it, a change
//      to its exercises or name does; on several days; where a day came from
//      (saved workouts first).
//   6. Unticked: off every day holding it, open again; the changed copy kept;
//      what an untick would lose asks first (changedDays).
//
// Run:  npx tsx scripts/verify-reuse-days.ts

import type { Exercise, SavedProgram, SavedWorkout } from "../constants/programs";
import {
  MAX_CYCLE_DAYS, changedDays, dayFrom, dayStillHolds, daysHolding, daysInWords, daysOfSources, openDayFor, programSources, reusablePrograms,
  savedSource, withDayOpened, withSourceOnDay, withSourceTakenOff, type BuilderCycle,
} from "../utils/reuseDays";
import { canonicalizeWorkouts, trainingDayKeys } from "../utils/programDays";

declare const process: { exitCode?: number };

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

const saved = (id: string, name: string, exercises: Exercise[]): SavedWorkout =>
  ({ id, name, exercises, createdAt: "2026-11-20T08:00:00.000Z", updatedAt: "2026-11-20T08:00:00.000Z" });

const keptExercises: Exercise[] = [
  { id: "sw_1", name: "Bench Press", sets: [{ type: "warmup" }, { type: "working" }, { type: "working" }, { type: "working" }], restSeconds: 120 },
  { id: "sw_2", name: "Cable Fly", sets: [{ type: "working" }, { type: "working" }], restSeconds: 60, supersetId: "ss_x" },
  { id: "sw_3", name: "Band Pull-Apart", customId: "cx_band", sets: [{ type: "working" }, { type: "working" }], restSeconds: 60, supersetId: "ss_x" },
  { id: "sw_4", name: "Plank", sets: [{ type: "working" }], isIsometric: true },
  { id: "sw_5", name: "Dips", sets: [{ type: "working" }, { type: "working" }, { type: "working" }] },
];
const pushA = savedSource(saved("a", "Push A", keptExercises));
const legs = savedSource(saved("l", "Legs", [{ id: "sw_1", name: "Squat", sets: [{ type: "working" }] }]));

const program = (id: string, name: string, cyclePattern: string[], workouts: SavedProgram["workouts"], over: Partial<SavedProgram> = {}): SavedProgram => ({
  id, name, totalWeeks: 8, currentWeek: 1, status: "created", startDate: "2026-11-02",
  trainingDays: cyclePattern.filter(n => n !== "Rest").length, cycleDays: cyclePattern.length, cyclePattern,
  dayIds: cyclePattern.map((_, i) => `${id}_d${i}`), workouts, ...over,
});

// ─── 1. Where a copy goes ────────────────────────────────────────────────────

const cycle: BuilderCycle = {
  cyclePattern: ["Upper", "", "", "", "", "", ""],
  isTrainingDay: [true, true, false, true, false, false, false],
  dayIds: ["d0", "d1", "d2", "d3", "d4", "d5", "d6"],
  workouts: { "0:Upper": [{ id: "pex_1", name: "Row", sets: [{ type: "working" }] }] },
};
eq(openDayFor(cycle), 1, "goes: the first training day with no name and nothing on it");
const one = withSourceOnDay(cycle, 1, pushA, "pex_9");
eq([one.index, one.cyclePattern[1], one.isTrainingDay[1]], [1, "Push A", true], "goes: on day 2, under its name");
eq(one.workouts["0:Upper"]?.length, 1, "goes: the other days as they were");
eq(openDayFor(one), 3, "goes: the next on the next open training day (day 3 rests)");
const named = { ...one, cyclePattern: one.cyclePattern.map((n, i) => (i === 3 ? "Arms" : n)) };
eq(openDayFor(named), 4, "goes: none open: the rest day after the last training day, the cycle its length");
const onRest = withSourceOnDay(named, 4, legs, "pex_10");
eq([onRest.cyclePattern.length, onRest.cyclePattern[4], onRest.isTrainingDay[4], onRest.isTrainingDay[2]], [7, "Legs", true, false],
  "goes: ...made a training day of its name, the rest day before it still resting");
const defaultCycle: BuilderCycle = {
  cyclePattern: ["Push", "Pull", "Legs", "", "", "", ""], isTrainingDay: [true, true, true, false, false, false, false],
  dayIds: ["d0", "d1", "d2", "d3", "d4", "d5", "d6"], workouts: {},
};
eq(openDayFor(defaultCycle), 3, "goes: a fourth in the default cycle is four on, three off");
const restsFirst: BuilderCycle = { ...defaultCycle, isTrainingDay: [false, true, true, true, true, true, true], cyclePattern: ["", "A", "B", "C", "D", "E", "F"] };
eq(openDayFor(restsFirst), 0, "goes: ...a rest day before them when there's none after");
const allTraining: BuilderCycle = { ...defaultCycle, cyclePattern: ["A", "B", "C", "D", "E", "F", "G"], isTrainingDay: Array(7).fill(true) };
eq(openDayFor(allTraining), "new", "goes: no day open and none resting: a new day at the end");
const grown = withSourceOnDay(allTraining, "new", legs, "pex_10");
eq([grown.index, grown.cyclePattern.length, grown.cyclePattern[7], grown.isTrainingDay[7], grown.dayIds.length], [7, 8, "Legs", true, 8],
  "goes: added as day 8, a training day with its own id");
eq(new Set(grown.dayIds).size, 8, "goes: every day's id its own");
const full: BuilderCycle = { cyclePattern: Array(MAX_CYCLE_DAYS).fill("X"), isTrainingDay: Array(MAX_CYCLE_DAYS).fill(true), dayIds: [], workouts: {} };
eq(openDayFor(full), null, "goes: never past 14 days");
const namedRest: BuilderCycle = { ...allTraining, isTrainingDay: [true, true, true, true, true, true, false] };
eq(openDayFor(namedRest), "new", "goes: a rest day with a name kept isn't open");
const withExercises = { ...cycle, workouts: { ...cycle.workouts, "1:Workout": [{ id: "pex_5", name: "Curl", sets: [{ type: "working" as const }] }] } };
eq(openDayFor(withExercises), 3, "goes: a day with exercises but no name isn't open");

// The map stays in cycle order: Workouts lists its days in the map's order,
// and a copy put on day 2 after day 3 had exercises was listed after day 3.
const later: BuilderCycle = {
  cyclePattern: ["Upper", "", "Lower"], isTrainingDay: [true, true, true], dayIds: ["d0", "d1", "d2"],
  workouts: { "0:Upper": [{ id: "pex_1", name: "Row", sets: [{ type: "working" }] }], "2:Lower": [{ id: "pex_2", name: "Squat", sets: [{ type: "working" }] }] },
};
eq(Object.keys(withSourceOnDay(later, 1, legs, "pex_3").workouts), ["0:Upper", "1:Legs", "2:Lower"], "goes: Workouts lists the days in cycle order");

// It survives Next (canonicalizeWorkouts carries a day's exercises by its place).
const next = canonicalizeWorkouts(one.workouts, one.cyclePattern, one.isTrainingDay);
eq(Object.keys(next), trainingDayKeys(one.cyclePattern, one.isTrainingDay), "goes: Next keys every training day");
eq(next["1:Push A"]?.length, keptExercises.length, "goes: ...the copied day with its exercises");

// ─── 2. A saved workout ──────────────────────────────────────────────────────

eq([pushA.key, pushA.name, pushA.from.kind], ["saved:a", "Push A", "saved"], "saved: a source of its name");
eq(savedSource(saved("g", "Custom WorkoutLegs", [])).name, "Legs", "saved: its name as it shows");
eq(one.workouts["1:Push A"]?.map(e => e.name), keptExercises.map(e => e.name), "saved: its exercises with it");
eq(one.workouts["1:Push A"]?.[0].id, "pex_9_1", "saved: copied, with ids of the builder's");
eq(one.workouts["1:Push A"]?.[0].sets, keptExercises[0].sets, "saved: its set rows, no numbers");

// ─── 3. Another program's days ───────────────────────────────────────────────

const ppl = program("ppl", "Push Pull Legs", ["Push", "Pull", "Rest", "Legs ", "Workout"], {
  "0:Push": [
    { id: "p1", name: "Bench Press", sets: [{ type: "warmup", weightKg: "40", weightUnit: "kg", reps: "10" }, { type: "working", weightKg: "80", weightUnit: "kg", reps: "8" }], restSeconds: 150, programNotes: "Pause at the bottom" },
    { id: "p2", name: "Cable Fly", sets: [{ type: "working", repMode: "range", repsMin: "10", repsMax: "15", weightKg: "20.4117", weightUnit: "lb" }], supersetId: "ss_p", restSeconds: 60 },
    { id: "p3", name: "Lateral Raise", sets: [{ type: "working", reps: "12" }], supersetId: "ss_p", restSeconds: 60 },
  ],
  "1:Pull": [
    { id: "l1", name: "Lat Pulldown", sets: [{ type: "working", weightKg: "50", weightUnit: "kg", reps: "10" }] },
    { id: "l2", name: "Dead Hang", isIsometric: true, sets: [{ type: "working", reps: "30" }] },
  ],
  // Saved before sets were rows of their own.
  "3:Legs": [{ id: "g1", name: "Squat", warmupSets: 1, workingSets: 2, reps: "5" } as unknown as Exercise],
  "4:Workout": [],
});
const pplDays = programSources(ppl);
eq(pplDays.map(d => d.name), ["Push", "Pull", "Legs"], "programs: its training days with exercises, in order: never a rest day or an empty one");
eq(pplDays.map(d => d.key), ["day:ppl:ppl_d0", "day:ppl:ppl_d1", "day:ppl:ppl_d3"], "programs: each by its program and day id");
eq(pplDays.map(d => (d.from.kind === "program" ? [d.from.programName, d.from.index] : null)), [["Push Pull Legs", 0], ["Push Pull Legs", 1], ["Push Pull Legs", 3]],
  "programs: which program, and its day's place");
eq(pplDays[2].exercises[0].sets, [{ type: "warmup" }, { type: "working", reps: "5" }, { type: "working", reps: "5" }],
  "programs: a day stored with set counts (an old app's) comes as set rows, its name untrimmed or not");
eq(["warmupSets", "workingSets", "reps"].some(f => f in pplDays[2].exercises[0]), false, "programs: ...and without the counts");

const restOnly = program("rest", "Rest Week", ["Rest", "Rest"], {});
const strength = program("str", "Strength", ["Heavy", "Rest", "Light"], {
  "0:Heavy": [{ id: "s1", name: "Deadlift", sets: [{ type: "working", weightKg: "140", weightUnit: "kg", reps: "3" }] }],
  "2:Light": [{ id: "s2", name: "Deadlift", sets: [{ type: "working", weightKg: "100", weightUnit: "kg", reps: "5" }] }],
});
const archived = program("old", "Old Split", ["Upper"], { "0:Upper": [{ id: "o1", name: "Row", sets: [{ type: "working" }] }] }, { archivedAt: "2026-10-01" });
eq(reusablePrograms([ppl, restOnly, strength, archived]).map(p => p.id), ["ppl", "str"], "programs: every one with a day to copy, never an archived one");
eq(reusablePrograms([ppl, strength], "ppl").map(p => p.id), ["str"], "programs: never the one being edited");
eq(reusablePrograms([ppl, { ...strength, status: "active" }, archived]).map(p => p.id), ["str", "ppl"], "programs: in My Programs' order, the active one first");

// ─── 4. A program's day, copied as it is ─────────────────────────────────────

const push = pplDays[0];
const fresh: BuilderCycle = {
  cyclePattern: ["", "", "", "", "", "", ""], isTrainingDay: [true, true, true, false, false, false, false],
  dayIds: ["n0", "n1", "n2", "n3", "n4", "n5", "n6"], workouts: {},
};
const copied = withSourceOnDay(fresh, openDayFor(fresh)!, push, "pex_20");
const day0 = copied.workouts["0:Push"] ?? [];
eq(copied.cyclePattern[0], "Push", "copied: under its name");
eq(day0[0].sets, ppl.workouts["0:Push"][0].sets, "copied: its sets with their reps and weights, each in the unit it was typed in");
eq(day0[1].sets[0], ppl.workouts["0:Push"][1].sets[0], "copied: a rep range, and a weight typed in lb stays lb");
eq([day0[0].programNotes, day0[0].restSeconds], ["Pause at the bottom", 150], "copied: its notes and rest");
eq(day0.map(e => e.id), ["pex_20_1", "pex_20_2", "pex_20_3"], "copied: its own ids");
eq([day0[1].supersetId, day0[2].supersetId], ["pex_20_ss1", "pex_20_ss1"], "copied: its superset its own, still one");
const pull = pplDays[1];
const both = withSourceOnDay(copied, openDayFor(copied)!, pull, "pex_21");
eq(both.workouts["1:Pull"]?.[1].isIsometric, true, "copied: a hold stays a hold");
day0[0].sets[1].weightKg = "85";
eq([ppl.workouts["0:Push"][0].sets[1].weightKg, push.exercises[0].sets[1].weightKg], ["80", "80"],
  "copied: a weight changed on the copy leaves the program it came from, and the next copy, as they were");
day0[0].sets[1].weightKg = "80";

// ─── 5. Ticked is read off the days ──────────────────────────────────────────

eq(dayStillHolds(copied, 0, push), true, "ticked: the day holds it as it was put there");
const typed = (c: BuilderCycle, key: string, f: (ex: Exercise[]) => Exercise[]): BuilderCycle => ({ ...c, workouts: { ...c.workouts, [key]: f(c.workouts[key] ?? []) } });
const reweighed = typed(copied, "0:Push", ex => ex.map((e, i) => (i === 0 ? { ...e, sets: e.sets.map(s => ({ ...s, weightKg: "90" })) } : e)));
eq(dayStillHolds(reweighed, 0, push), true, "ticked: numbers changed on it don't make it another workout");
const savedTyped = typed(one, "1:Push A", ex => ex.map((e, i) => (i === 0 ? { ...e, sets: e.sets.map(s => ({ ...s, reps: "8" })) } : e)));
eq(dayStillHolds(savedTyped, 1, pushA), true, "ticked: ...nor reps typed on a saved workout's day");
eq(dayStillHolds(typed(copied, "0:Push", ex => ex.slice(1)), 0, push), false, "ticked: an exercise taken off makes it the program's own");
eq(dayStillHolds(typed(copied, "0:Push", ex => ex.map((e, i) => (i === 0 ? { ...e, name: "Incline Press" } : e))), 0, push), false, "ticked: ...one swapped");
eq(dayStillHolds(typed(copied, "0:Push", ex => ex.map((e, i) => (i === 0 ? { ...e, sets: [...e.sets, { type: "working" as const }] } : e))), 0, push), false,
  "ticked: ...a set added");
eq(dayStillHolds({ ...copied, cyclePattern: copied.cyclePattern.map((n, i) => (i === 0 ? "Push Day" : n)) }, 0, push), false, "ticked: ...or a rename");

// On several days (user request, 2026-11-21: Push twice a week, then one of
// them changed a little), each a copy of its own.
const twice = withSourceOnDay(one, openDayFor(one)!, pushA, "pex_11");
eq(daysHolding(twice, pushA), [1, 3], "several days: + puts another copy on the next open day, and both hold it");
eq(daysInWords(daysHolding(twice, pushA)), "Days 2, 4", "several days: the days it's on, said short");
eq(daysInWords([0]), "Day 1", "several days: ...one of them");
const firstIds = twice.workouts["1:Push A"].map(e => e.id);
const secondIds = twice.workouts["3:Push A"].map(e => e.id);
eq(firstIds.some(id => secondIds.includes(id)), false, "several days: each copy has its own ids, so changing one leaves the other");
eq(twice.workouts["1:Push A"][1].supersetId !== twice.workouts["3:Push A"][1].supersetId, true, "several days: ...and its own supersets");
const tweaked = typed(twice, "3:Push A", ex => ex.slice(0, -1));
eq(daysHolding(tweaked, pushA), [1], "several days: one changed a little is the program's own");

// Every tick and mark at once.
const mixed = withSourceOnDay(both, openDayFor(both)!, pushA, "pex_22");
const sources = [pushA, legs, ...pplDays, ...programSources(strength)];
const on = daysOfSources(mixed, sources);
eq(Object.fromEntries(on), { "saved:a": [2], "day:ppl:ppl_d0": [0], "day:ppl:ppl_d1": [1] }, "ticks: each source by the days holding it, none for one on none");
for (const s of sources) {
  eq(on.get(s.key) ?? [], daysHolding(mixed, s), `ticks: the same days as daysHolding, ${s.key}`);
}
const from = dayFrom(sources, on);
eq([...from.entries()].map(([d, s]) => [d, s.key]), [[2, "saved:a"], [0, "day:ppl:ppl_d0"], [1, "day:ppl:ppl_d1"]], "marks: where each day came from");
// A saved workout and a program's day of one name and exercises: the bookmark.
const twin = savedSource(saved("t", "Pull", pull.exercises.map(e => ({ ...e, sets: e.sets.map(s => ({ type: s.type })) }))));
const twinFrom = dayFrom([twin, ...pplDays], daysOfSources(both, [twin, ...pplDays]));
eq(twinFrom.get(1)?.key, "saved:t", "marks: a day holding a saved workout and a program's day says the saved workout");
eq(dayFrom(sources, daysOfSources(typed(mixed, "0:Push", ex => ex.slice(1)), sources)).has(0), false, "marks: none on a day that's the program's own");

// ─── 6. Unticked ─────────────────────────────────────────────────────────────

const opened = withDayOpened(one, 1);
eq([opened.cyclePattern[1], opened.isTrainingDay[1], Object.keys(opened.workouts).some(k => k.startsWith("1:"))], ["", true, false],
  "untick: the day is open again: no name, no exercises, still a training day");
eq(openDayFor(opened), 1, "untick: ...and the next tick goes there");
const unticked = withSourceTakenOff(tweaked, pushA);
eq([unticked.cyclePattern[1], unticked.cyclePattern[3], unticked.workouts["3:Push A"]?.length], ["", "Push A", keptExercises.length - 1],
  "untick: off the days holding it, the one changed kept");
eq(daysHolding(withSourceTakenOff(twice, pushA), pushA), [], "untick: with none changed, off every day");
eq(Object.keys(withSourceTakenOff(both, push).workouts), ["1:Pull"], "untick: a program's day, off its day, the other copied day kept");

// What an untick would lose asks first.
eq(changedDays(copied, push), [], "asks: nothing put in since, nothing to ask");
eq(changedDays(reweighed, push), [0], "asks: a weight changed since");
eq(changedDays(savedTyped, pushA), [1], "asks: reps typed on a saved workout's day");
const cleared = typed(savedTyped, "1:Push A", ex => ex.map(e => ({ ...e, sets: e.sets.map(s => ({ ...s, reps: "" })) })));
eq(changedDays(cleared, pushA), [], "asks: ...not once they're cleared again");
eq(changedDays(typed(copied, "0:Push", ex => ex.map((e, i) => (i === 0 ? { ...e, programNotes: "Slow down" } : e))), push), [0], "asks: a note changed");
const reunit = typed(copied, "0:Push", ex => ex.map((e, i) => (i === 0 ? { ...e, sets: e.sets.map(s => ({ ...s, weightUnit: "lb" as const })) } : e)));
eq(changedDays(reunit, push), [0], "asks: a weight now in another unit");
const aimed = typed(copied, "0:Push", ex => ex.map((e, i) => (i === 0 ? { ...e, sets: e.sets.map(s => (s.type === "working" ? { ...s, rpe: 8 } : s)) } : e)));
eq(dayStillHolds(aimed, 0, push), true, "a Target Effort keeps the day the copy it was...");
eq(changedDays(aimed, push), [0], "asks: ...but a Target Effort put on since would go, so an untick asks");
eq(changedDays(withSourceOnDay(twice, openDayFor(twice)!, pushA, "pex_12"), pushA), [], "asks: several copies, none changed");
eq(changedDays(typed(twice, "3:Push A", ex => ex.map((e, i) => (i === 0 ? { ...e, restSeconds: 90 } : e))), pushA), [],
  "asks: a rest changed makes it the program's own, so an untick leaves it and asks nothing");

if (failures.length) {
  console.log(failures.join("\n"));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exitCode = 1;
} else {
  console.log(`verify-reuse-days: all ${passed} checks passed`);
}
