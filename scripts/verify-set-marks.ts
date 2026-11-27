// A logged set's marks (utils/setMarks.ts): drop sets, sets to failure and
// RPE, kept on import, written on export and read back, never a rep PR or a
// working set's last time, and told to Insights. Phase 2: logged on the
// Workout tab, with a drop set straight after its set (no rest, in its round),
// reading last time's drop sets, filling drop sets, said on the lock screen,
// and kept by Finish. Phase 3: a program prescribes them (an effort target, a
// drop set), the session lines its rows up with them by kind, saved workouts
// and Log Workout keep them, and Insights is told them.
//
// Run:  npx tsx scripts/verify-set-marks.ts
// Exits non-zero if any assertion fails.

import type { CompletedSet, CompletedWorkout, ProgramSet, SavedProgram } from "../constants/programs";
import {
  countMarks, dropSetFits, effortMark, effortPickOf, effortTargetOf, effortTargetText, effortValueText, isDropSet, marksFor,
  marksInWords, marksLine, normalRpe, prescribesDrop, prescribesEffort, programSetsForRows, setLabels, withDropSet,
  withBadgeTapped, withEffort, withEffortTarget, withoutDrop, withSetType, withStraightSetAdded,
} from "../utils/setMarks";
import { restAfterSet, setsInSessionOrder, workingRounds } from "../utils/supersets";
import { fillDownRows, rowTypesOf } from "../utils/setRows";
import { completedExercises } from "../utils/unfinishedSession";
import { buildLiveActivityQueue } from "../utils/liveActivity";
import { withSetsCleared } from "../utils/customWorkout";
import { setLoggingOf } from "../utils/setLoggingStore";
import { savedExercises } from "../utils/savedWorkouts";
import { logExercisesFor, loggedExercises } from "../utils/logWorkout";
import { planImport, readWorkoutCsv, type ParsedImport } from "../utils/workoutImport";
import { workoutsToCsv } from "../utils/workoutExport";
import { repBestsBefore, repPrSetsOfWorkout } from "../utils/repPrs";
import { buildPrevSetsLookup, prevHintsForRows } from "../utils/workout";
import { buildTrainingSummary } from "../utils/aiContext";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

const work = (weight: string, reps: string, more: Partial<CompletedSet> = {}): CompletedSet => ({ type: "working", weight, reps, done: true, ...more });
const warm = (weight: string, reps: string): CompletedSet => ({ type: "warmup", weight, reps, done: true });

// ── The marks ──
eq([normalRpe(8), normalRpe(8.4), normalRpe(8.3), normalRpe(0), normalRpe(11), normalRpe(null), normalRpe(NaN)],
  [8, 8.5, 8.5, undefined, undefined, undefined, undefined], "an RPE: 1 to 10 in halves, anything else none");
eq(marksFor({ drop: true, failure: true, rpe: 9 }, "working"), { drop: true, failure: true, rpe: 9 }, "marks on a working set");
eq(marksFor({ drop: true, rpe: 0 }, "warmup"), {}, "a warm-up is never a drop set, and RPE 0 is none");
eq(setLabels([warm("40", "8"), work("100", "8"), work("100", "8"), work("70", "10", { drop: true }), work("100", "6")]),
  ["W", "1", "2", "D", "3"], "labels: a drop set takes no number");
eq(isDropSet({ type: "warmup", drop: true }), false, "a warm-up marked drop isn't one");
eq([effortMark(work("1", "1", { rpe: 8 })), effortMark(work("1", "1", { rpe: 9.5, failure: true })), effortMark(work("1", "1"))],
  [{ text: "@8", failure: false }, { text: "F", failure: true }, null], "the effort mark: @RPE, or F (failure wins)");
eq([marksInWords(work("1", "1", { drop: true, rpe: 7.5 })), marksInWords(work("1", "1", { failure: true, rpe: 10 })), marksInWords(work("1", "1"))],
  ["drop set, RPE 7.5", "to failure", ""], "marks in words");
eq(withSetType(work("70", "10", { drop: true, rpe: 8 }), "warmup"), { type: "warmup", weight: "70", reps: "10", done: true, rpe: 8 },
  "switched to a warm-up: no longer a drop set, its effort kept");
eq(marksLine({ drop: 214, failure: 96, rpe: 1402 }), "With 214 drop sets, 96 sets to failure and an RPE on 1,402 sets.", "the review's line");
eq([marksLine({ drop: 1, failure: 0, rpe: 0 }), marksLine({ drop: 0, failure: 0, rpe: 0 })], ["With 1 drop set.", null], "the review's line: one, or none");

// ── Import ──
function read(text: string, label: string): ParsedImport | null {
  const r = readWorkoutCsv(text, new Date(2026, 10, 26, 12));
  if (!r.ok) { failures.push(`✗ ${label}: didn't read (${r.error})`); return null; }
  return r.data;
}
const setsOf = (parsed: ParsedImport | null, unit: "kg" | "lb") =>
  parsed ? planImport(parsed, { weightUnit: unit, choices: {}, history: [], now: 1 }) : null;

const HEVY = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Push","20 Nov 2026, 18:00","20 Nov 2026, 19:00","","Bench Press (Barbell)",,"",0,"warmup",60,8,,,
"Push","20 Nov 2026, 18:00","20 Nov 2026, 19:00","","Bench Press (Barbell)",,"",1,"normal",100,8,,,8
"Push","20 Nov 2026, 18:00","20 Nov 2026, 19:00","","Bench Press (Barbell)",,"",2,"failure",100,7,,,
"Push","20 Nov 2026, 18:00","20 Nov 2026, 19:00","","Bench Press (Barbell)",,"",3,"dropset",70,10,,,9.5
`;
const hevy = setsOf(read(HEVY, "hevy"), "kg");
eq(hevy?.workouts[0].exercises[0].sets, [
  { type: "warmup", weight: "60", reps: "8", done: true },
  { type: "working", weight: "100", reps: "8", done: true, rpe: 8 },
  { type: "working", weight: "100", reps: "7", done: true, failure: true },
  { type: "working", weight: "70", reps: "10", done: true, drop: true, rpe: 9.5 },
], "hevy: a warm-up, an RPE, a failure set and a drop set, all kept");
eq(hevy?.marks, { drop: 1, failure: 1, rpe: 2 }, "hevy: the plan counts them for the review");

const STRONG = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2026-11-21 09:00:00,Legs,1h 0m,Squat (Barbell),W,60.0,5,0,0,,,
2026-11-21 09:00:00,Legs,1h 0m,Squat (Barbell),1,140.0,5,0,0,,,8.5
2026-11-21 09:00:00,Legs,1h 0m,Squat (Barbell),F,140.0,4,0,0,,,
2026-11-21 09:00:00,Legs,1h 0m,Squat (Barbell),D,100.0,8,0,0,,,0
`;
const strong = setsOf(read(STRONG, "strong"), "kg");
eq(strong?.workouts[0].exercises[0].sets.map(s => [s.type, s.weight, !!s.drop, !!s.failure, s.rpe ?? null]), [
  ["warmup", "60", false, false, null],
  ["working", "140", false, false, 8.5],
  ["working", "140", false, true, null],
  ["working", "100", true, false, null],
], "strong: W, an RPE, F and D kept; an RPE of 0 is none");

// ── Export, and back ──
const OURS: CompletedWorkout[] = [{
  id: "w1", date: "2026-11-24", completedAt: new Date(2026, 10, 24, 19).toISOString(), workoutName: "Push", durationSeconds: 3600, programId: "",
  exercises: [{
    name: "Barbell Bench Press", notes: "",
    sets: [warm("60", "8"), work("100", "8", { rpe: 8 }), work("100", "7", { failure: true }), work("70", "10", { drop: true, rpe: 9.5 })],
  }],
}];
for (const isKg of [true, false]) {
  const unit = isKg ? "kg" : "lb";
  const csv = workoutsToCsv(OURS, [], isKg);
  const header = csv.replace(/^﻿/, "").split(/\r?\n/)[0];
  eq(["rpe", "failure"].every(c => header.split(",").map(h => h.replace(/"/g, "")).includes(c)), true, `export (${unit}): rpe and failure columns`);
  const back = setsOf(read(csv, `ours (${unit})`), unit);
  eq(back?.workouts[0].exercises[0].sets.map(s => [s.type, !!s.drop, !!s.failure, s.rpe ?? null]), [
    ["warmup", false, false, null], ["working", false, false, 8], ["working", false, true, null], ["working", true, false, 9.5],
  ], `export (${unit}) and back: every mark comes back`);
}
const OLD_FILE = `date,workout,program,start_time,end_time,exercise,superset,set,set_type,weight_kg,reps,seconds,done,exercise_notes,workout_notes
2026-11-01,Push,,2026-11-01 18:00,2026-11-01 19:00,Barbell Bench Press,,1,working,100,8,,yes,,
`;
eq(setsOf(read(OLD_FILE, "ours, before the marks"), "kg")?.workouts[0].exercises[0].sets, [work("100", "8")], "a file from before the marks: none");

// ── Rep PRs: a drop set is outside them ──
const at = (id: string, day: number, sets: CompletedSet[]): CompletedWorkout => ({
  id, date: `2026-11-${String(day).padStart(2, "0")}`, completedAt: new Date(2026, 10, day, 19).toISOString(),
  workoutName: "Push", durationSeconds: 3600, programId: "", exercises: [{ name: "Barbell Bench Press", notes: "", sets }],
});
const before = at("a", 10, [work("100", "8"), work("60", "10")]);
const dropRecord = at("b", 12, [work("100", "8"), work("60", "15", { drop: true })]);
eq(repPrSetsOfWorkout(dropRecord, [before, dropRecord]), [[false, false]], "a drop set with more reps than ever at its weight earns no medal");
const straight = at("c", 14, [work("60", "12")]);
eq(repPrSetsOfWorkout(straight, [before, dropRecord, straight]), [[true]], "and sets no bar: 60 × 12 straight after a 60 × 15 drop set is one");
eq(repBestsBefore([dropRecord]).get("barbell bench press")?.get(60), undefined, "a drop set's reps aren't among the bests");

// ── Last time: a working set never reads a drop set ──
const prev = buildPrevSetsLookup([at("d", 20, [warm("60", "8"), work("100", "8"), work("100", "8"), work("70", "10", { drop: true })])]);
eq(prev({ name: "Barbell Bench Press" }), { warmup: ["60×8"], working: ["100×8", "100×8"], drop: ["70×10"] },
  "last time's working sets leave the drop set out, and it's last time's drop set");
eq(prevHintsForRows(prev({ name: "Barbell Bench Press" }), ["warmup", "working", "working", "working", "drop"]),
  ["60×8", "100×8", "100×8", "—", "70×10"], "a drop row reads last time's drop set, a 3rd working set none");

// ── Insights ──
const summary = buildTrainingSummary({ history: [OURS[0]], programs: [], customs: [], isKg: true, now: new Date(2026, 10, 26, 12) });
eq(summary.includes("100 kg x 8 (RPE 8)") && summary.includes("100 kg x 7 (to failure)") && summary.includes("70 kg x 10 (drop set, RPE 9.5)"), true,
  "Insights is told each set's marks");

// ── Counting ──
eq(countMarks(OURS), { drop: 1, failure: 1, rpe: 2 }, "counted across sessions");

// ── Phase 2: effort ──
eq([effortValueText(8, "rpe"), effortValueText(8, "rir"), effortValueText(9.5, "rir")], ["8", "2", "0.5"], "RPE as RIR: 10 less it");
eq([effortMark(work("1", "1", { rpe: 8 }), "rir"), effortMark(work("1", "1", { failure: true }), "rir")],
  [{ text: "RIR 2", failure: false }, { text: "F", failure: true }], "the mark as RIR; failure the same either way");
eq(marksInWords(work("1", "1", { rpe: 7.5 }), "rir"), "RIR 2.5", "in words as RIR");
const rated = withEffort(work("100", "8", { failure: true, drop: true }), { rpe: 8.5 });
eq(rated, { type: "working", weight: "100", reps: "8", done: true, drop: true, rpe: 8.5 }, "rated: an RPE takes failure's place, the drop set stays");
eq(withEffort(rated, { failure: true }), { type: "working", weight: "100", reps: "8", done: true, drop: true, failure: true }, "failure takes the RPE's");
eq(withEffort(rated, null), { type: "working", weight: "100", reps: "8", done: true, drop: true }, "cleared: neither");
eq([effortPickOf(rated), effortPickOf(work("1", "1", { failure: true, rpe: 9 })), effortPickOf(work("1", "1"))],
  [{ rpe: 8.5 }, { failure: true }, null], "the chips' pick a set has");
eq(withoutDrop({ weight: "70", drop: true as const, rpe: 8 }), { weight: "70", rpe: 8 }, "moved to the warm-ups: no longer a drop set");

// ── Phase 2: where a drop set fits ──
eq(dropSetFits({ hold: false, assisted: false, weights: ["", "—", "100"] }), true, "a weight typed: a drop set fits");
eq(dropSetFits({ hold: false, assisted: false, weights: ["", undefined, "0"] }), false, "bodyweight with no weight: none");
eq(dropSetFits({ hold: true, assisted: false, weights: ["20"] }), false, "a timed hold: none, weight or not");
eq(dropSetFits({ hold: false, assisted: true, weights: ["0"] }), true, "assisted: no help (0) is a weight, its drop set adds help");
eq(dropSetFits({ hold: false, assisted: true, weights: [""] }), false, "assisted with nothing typed: none");

// ── Phase 2: rounds, rest and order ──
eq(workingRounds([false, false, true, false, true, true]), [0, 1, 1, 2, 2, 2], "a drop set is in its set's round");
eq(workingRounds([true, false]), [0, 1], "a drop set with no set before it is a round of its own");
eq(setsInSessionOrder(["s", "s"], [{ warmup: 0, working: 3, drop: [false, true, false] }, { warmup: 0, working: 2 }]),
  [[0, "working", 0], [0, "working", 1], [1, "working", 0], [0, "working", 2], [1, "working", 1]],
  "a superset: A1, its drop set, B1, then A2, B2");
eq(setsInSessionOrder([undefined], [{ warmup: 1, working: 3, drop: [false, true, false] }]),
  [[0, "warmup", 0], [0, "working", 0], [0, "working", 1], [0, "working", 2]], "alone: in order, as ever");
const tick = (done: boolean, drop = false) => ({ done, ...(drop ? { drop: true } : {}) });
const alone = [{ id: "a", restSeconds: 90 }];
eq(restAfterSet(alone, { a: { warmup: [], working: [tick(false), tick(false, true), tick(false)] } }, "a", "working", 0), 0,
  "no rest before a drop set: straight on to it");
eq(restAfterSet(alone, { a: { warmup: [], working: [tick(true), tick(false, true), tick(false)] } }, "a", "working", 1), 90,
  "the rest after the drop set");
eq(restAfterSet(alone, { a: { warmup: [], working: [tick(false), tick(true, true), tick(false)] } }, "a", "working", 0), 90,
  "its drop set already done: the set rests as ever");
eq(restAfterSet(alone, { a: { warmup: [tick(false)], working: [tick(false)] } }, "a", "warmup", 0), 90, "a warm-up rests as ever");
const pair = [{ id: "a", restSeconds: 90, supersetId: "s" }, { id: "b", restSeconds: 90, supersetId: "s" }];
eq(restAfterSet(pair, { a: { warmup: [], working: [tick(true), tick(false, true)] }, b: { warmup: [], working: [tick(false)] } }, "a", "working", 1), 0,
  "a superset: the drop set's round partner still to do, no rest");
eq(restAfterSet(pair, { a: { warmup: [], working: [tick(true), tick(true, true)] }, b: { warmup: [], working: [tick(false)] } }, "b", "working", 0), 90,
  "the round's last set, after A's set and its drop set: the rest");

// ── Phase 2: rows by kind ──
eq(rowTypesOf({ warmup: [{}], working: [{}, { drop: true }, {}] }), ["warmup", "working", "drop", "working"], "row kinds: a drop set apart");
const rows = [{ w: "100", drop: false }, { w: "100", drop: true }, { w: "", drop: false }, { w: "", drop: true }];
eq(fillDownRows(rows, 0, r => (r.drop ? "drop" : "working"), r => r.w), [true, false, true, false], "a straight set's number never fills a drop set");
eq(fillDownRows(rows, 1, r => (r.drop ? "drop" : "working"), r => r.w), [false, true, false, true], "a drop set's fills drop sets");

// ── Phase 2: Finish keeps them ──
const done = completedExercises(
  [{ id: "e1", name: "Barbell Bench Press", sets: [] }],
  { e1: { warmup: [{ weight: "60", reps: "8", done: true, drop: true }], working: [
    { weight: "100", reps: "8", done: true, rpe: 8 },
    { weight: "70", reps: "10", done: true, drop: true, failure: true },
  ], notes: "" } },
  true, new Set(),
);
eq(done[0].sets, [
  { type: "warmup", weight: "60", reps: "8", done: true },
  { type: "working", weight: "100", reps: "8", done: true, rpe: 8 },
  { type: "working", weight: "70", reps: "10", done: true, drop: true, failure: true },
], "Finish keeps each set's marks (a warm-up never a drop set)");

// ── Phase 2: the lock screen and the timer say it ──
const queue = buildLiveActivityQueue(
  [{ id: "e1", name: "Barbell Bench Press", restSeconds: 120 }],
  { e1: { warmup: [], working: [
    { weight: "100", reps: "8", done: false },
    { weight: "70", reps: "10", done: false, drop: true },
    { weight: "100", reps: "8", done: false },
  ] } },
  () => [],
).queue;
eq(queue.map(q => [q.setLabel, q.restSeconds]), [["Set 1 of 2", 0], ["Drop set", 120], ["Set 2 of 2", 120]],
  "the queue: a drop set says so, straight sets counted without it, no rest before it");

// ── Phase 2: a custom workout's bin ──
const binned = withSetsCleared({ e1: { warmup: [], working: [{ weight: "70", reps: "10", done: true, doneAt: 5, drop: true, rpe: 9, failure: true }], notes: "x" } });
eq([binned.e1.working[0].drop, binned.e1.working[0].rpe, binned.e1.working[0].failure, binned.e1.working[0].weight], [true, undefined, undefined, ""],
  "the bin: a drop set stays one (the workout's shape), its rating goes with its numbers");

// ── Phase 2: Settings ──
eq(setLoggingOf(null), { effort: false, scale: "rpe", drops: false }, "nothing stored: both off, RPE");
eq(setLoggingOf({ effort: true, scale: "rir", drops: "yes" }), { effort: true, scale: "rir", drops: false }, "a stored value, anything wrong left off");

// ── Phase 3: a program prescribes them ──
const plan: ProgramSet[] = [
  { type: "warmup", reps: "10" },
  { type: "working", reps: "8" },
  { type: "working", reps: "8" },
];
eq(effortTargetOf(plan), null, "no target yet");
const targeted = withEffortTarget(plan, 8);
eq(targeted.map(x => x.rpe ?? null), [null, 8, 8], "Target Effort: on each straight working set, never the warm-up");
eq([effortTargetOf(targeted), prescribesEffort(targeted), prescribesEffort(plan)], [8, true, false], "read back as one target");
eq(effortTargetOf([{ type: "working", rpe: 7 }, { type: "working", rpe: 8 }]), "varies", "targets that differ: varies");
eq(withEffortTarget(targeted, null).some(x => x.rpe !== undefined), false, "No Target takes them all off");
const dropped = withDropSet(targeted, true);
eq(dropped.at(-1), { type: "working", drop: true, reps: "8" }, "Drop Set: one after the sets, with their reps and no target");
eq([prescribesDrop(dropped), effortTargetOf(dropped)], [true, 8], "the drop set never counts against the target");
eq(withDropSet(withDropSet(dropped, true), true).filter(x => x.drop).length, 1, "on twice is still one");
eq(withDropSet(dropped, false), targeted, "off: gone, the rest as they were");
eq([effortTargetText(8, "rpe"), effortTargetText(8, "rir"), effortTargetText(undefined, "rpe")], ["RPE 8", "RIR 2", ""], "a target in words");

// The builder's Add Set and its set badge, with a drop set and a target.
const added = withStraightSetAdded(dropped);
eq(added.map(x => [x.type, x.drop ?? false, x.rpe ?? null, x.reps ?? null]),
  [["warmup", false, null, "10"], ["working", false, 8, "8"], ["working", false, 8, "8"], ["working", false, 8, "8"], ["working", true, null, "8"]],
  "Add Set: a copy of the last straight set, target and all, before the drop set, which stays last");
eq(withStraightSetAdded(plan).at(-1), { type: "working", reps: "8" }, "Add Set with no drop set: at the end, as ever");
eq(withStraightSetAdded([{ type: "warmup", reps: "10" }]).at(-1), { type: "working" }, "never a warm-up's numbers");
const tappedToWarmup = withBadgeTapped(targeted, 2);
eq([tappedToWarmup[2].type, tappedToWarmup[2].rpe ?? null], ["warmup", null], "a straight set made a warm-up takes no target with it");
eq(effortTargetOf(tappedToWarmup), 8, "and the exercise keeps its one target");
const tappedToWorking = withBadgeTapped(targeted, 0);
eq([tappedToWorking[0].type, tappedToWorking[0].rpe ?? null, effortTargetOf(tappedToWorking)], ["working", 8, 8],
  "a warm-up made a straight set takes the exercise's target: never EFFORT VARIES");
const tappedDrop = withBadgeTapped(dropped, 3);
eq([tappedDrop[3].drop ?? false, tappedDrop[3].rpe ?? null, effortTargetOf(tappedDrop)], [false, 8, 8], "a drop set made straight takes it too");
eq(withBadgeTapped(plan, 0)[0], { type: "working", reps: "10" }, "with no target, nothing is added");
const varied: ProgramSet[] = [{ type: "warmup", rpe: 6 }, { type: "working", rpe: 7 }, { type: "working", rpe: 8 }];
eq([withBadgeTapped(varied, 0)[0].rpe ?? null, withBadgeTapped(varied, 1)[1].rpe ?? null], [null, null],
  "targets that vary: a set switched either way is given none and keeps none");

const lined = programSetsForRows(dropped, [
  { type: "warmup" }, { type: "working" }, { type: "working", drop: true }, { type: "working" }, { type: "working" },
]);
eq(lined.map(x => (x ? (x.drop ? "drop" : x.type) : null)), ["warmup", "working", "drop", "working", null],
  "rows lined up by kind: a drop set added in the session takes the program's drop set, never the next straight set's");

eq(savedExercises([{ id: "e1", name: "Barbell Bench Press" }], () => ({ warmup: 1, working: 3, drop: [false, false, true] }), new Set())[0].sets,
  [{ type: "warmup" }, { type: "working" }, { type: "working" }, { type: "working", drop: true }],
  "a saved workout keeps its drop set where it stands, and no numbers");

const logged = logExercisesFor([{ id: "e1", name: "Barbell Bench Press", sets: dropped }], () => "log_1");
eq(logged[0].sets.map(x => [x.type, x.drop ?? false]), [["warmup", false], ["working", false], ["working", false], ["working", true]],
  "Log Workout opens a program's drop set as one");
const back = loggedExercises([{ ...logged[0], sets: logged[0].sets.map((x, i) => ({ ...x, weight: "60", reps: "8", done: true, ...(i === 1 ? { rpe: 8 } : {}) })) }], true);
eq(back[0].sets.map(x => [x.drop ?? false, x.rpe ?? null]), [[false, null], [false, 8], [false, null], [true, null]], "and saves it as one, with any rating");

const running = {
  id: "p1", name: "Strength", totalWeeks: 8, currentWeek: 1, status: "active", startDate: "16 Nov 2026",
  trainingDays: 1, cycleDays: 1, cyclePattern: ["Push"], dayIds: ["d0"],
  workouts: { "0:Push": [{ id: "e1", name: "Barbell Bench Press", sets: dropped }] },
} as unknown as SavedProgram;
const told = buildTrainingSummary({ history: [], programs: [running], customs: [], isKg: true, now: new Date(2026, 10, 26, 12) });
eq(told.includes("Barbell Bench Press 2 x 8 RPE 8, + 1 drop set (+1 warm-up)"), true, "Insights is told a program's targets and drop sets");

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ set marks hold");
