// A logged set's marks (utils/setMarks.ts): drop sets, sets to failure and
// RPE, kept on import, written on export and read back, never a rep PR or a
// working set's last time, and told to Insights. Phase 2: logged on the
// Workout tab, with a drop set straight after its set (no rest, in its round),
// reading last time's drop sets, filling drop sets, said on the lock screen,
// and kept by Finish. Phase 3: a program prescribes them (an effort target, a
// drop set), the session lines its rows up with them by kind, saved workouts
// and Log Workout keep them, and Insights is told them. Then (2026-11-27):
// any number of drop sets, the builder's Add Drop Set one a tap, a tap on a
// set's number 1 → W → D → 1 with Settings' Drop Sets on (now on by default).
// Then (2026-12-09): a program's set to failure, the builder's tap going
// 1 → W → F → D → 1, its F on the Workout tab asking for that set's effort,
// Failure the target. Then (2026-12-23): the exercise sheet's numbers tap
// 1 → W → D → 1 again, on every page, the last straight set kept, and on the
// Workout tab a set made a warm-up going up among them and back.
//
// Run:  npx tsx scripts/verify-set-marks.ts
// Exits non-zero if any assertion fails.

import type { CompletedSet, CompletedWorkout, ProgramSet, SavedProgram } from "../constants/programs";
import {
  badgeAfterTap, badgeInWords, countMarks, dropSetCount, dropSetFits, effortMark, effortPickOf, effortTargetOf, effortTargetText, effortValueText, isDropSet,
  isFailureSet, kindAfterTap, kindInWords, kindOf, kindTapsOf, marksFor, marksInWords, marksLine, normalRpe, prescribesDrop, prescribesEffort, prescribesFailure,
  setTargetText, tabKindTap, tabKindTapsOf, tapKindAt, toFailureAt, withKindTapped, withTabSetTapped,
  asWarmUp, programSetsForRows, ratingAsked, setLabels, withBadgeTapped, withEffort, withEffortTarget, withKind, withoutDrop,
  withoutDropSets, withRatingAsked, withSetType, withStraightSetAdded,
} from "../utils/setMarks";
import { setsText } from "../utils/widgetSnapshot";
import { blocksOf, restAfterSet, setsInSessionOrder, workingRounds } from "../utils/supersets";
import { nextSetOf, pendingSetsInOrder } from "../utils/nextSet";
import { fillDownRows, rowTypesOf } from "../utils/setRows";
import { completedExercises } from "../utils/unfinishedSession";
import { buildLiveActivityQueue, logWithLockScreenTicks } from "../utils/liveActivity";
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
eq(withSetType(work("70", "10", { drop: true, rpe: 8 }), "warmup"), { type: "warmup", weight: "70", reps: "10", done: true },
  "switched to a warm-up: no longer a drop set, and its effort goes (nowhere rates a warm-up, so it couldn't be changed)");
eq(withSetType(work("70", "10", { failure: true }), "warmup"), { type: "warmup", weight: "70", reps: "10", done: true },
  "switched to a warm-up: to failure goes too");
eq(withSetType(work("70", "10", { drop: true, rpe: 8 }), "working"), { type: "working", weight: "70", reps: "10", done: true, drop: true, rpe: 8 },
  "a working set stays as it was: a drop set keeps its effort");
eq(asWarmUp({ weight: "70", reps: "10", done: true, drop: true as const, rpe: 8, failure: true as const }), { weight: "70", reps: "10", done: true },
  "the Workout tab's switch to a warm-up: the mark and the effort go, the numbers stay");
// A drop set is rated as any working set: re-rated, cleared, and its mark kept.
{
  const d = work("60", "10", { drop: true, rpe: 8 });
  eq([withEffort(d, { rpe: 9.5 }), withEffort(d, { failure: true }), withEffort(d, null)],
    [{ ...work("60", "10", { drop: true }), rpe: 9.5 }, { ...work("60", "10", { drop: true }), failure: true }, work("60", "10", { drop: true })],
    "a drop set's effort changes, goes to failure and clears, still a drop set");
  eq(effortPickOf(d), { rpe: 8 }, "a drop set's effort shows picked where it's changed");
}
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
const prevTwo = buildPrevSetsLookup([at("e", 21, [work("100", "8"), work("80", "8", { drop: true }), work("60", "8", { drop: true })])]);
eq(prevHintsForRows(prevTwo({ name: "Barbell Bench Press" }), ["working", "drop", "drop", "drop"]),
  ["100×8", "80×8", "60×8", "—"], "two drop sets last time: each drop row reads its own by number, a third none");
eq(prevHintsForRows(prevTwo({ name: "Barbell Bench Press" }), ["working", "drop"]), ["100×8", "80×8"],
  "one drop row today: last time's heavier drop set");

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
eq(dropSetFits({ hold: false }), true, "any exercise takes a drop set, a weight typed or not (a new lift found none)");
eq(dropSetFits({ hold: true }), false, "a timed hold: none (its reps are seconds)");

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
const twoDrops = { a: { warmup: [], working: [tick(true), tick(true, true), tick(false, true), tick(false)] } };
eq([restAfterSet(alone, twoDrops, "a", "working", 1), restAfterSet(alone, twoDrops, "a", "working", 2)], [0, 90],
  "two drop sets in a row: straight on from the first to the second, the rest after the second");
eq(setsInSessionOrder(["s", "s"], [{ warmup: 0, working: 4, drop: [false, true, true, false] }, { warmup: 0, working: 2 }]),
  [[0, "working", 0], [0, "working", 1], [0, "working", 2], [1, "working", 0], [0, "working", 3], [1, "working", 1]],
  "a superset: A1 and both its drop sets, B1, then A2, B2");
eq(restAfterSet(alone, { a: { warmup: [tick(true)], working: [tick(false, true), tick(false)] } }, "a", "warmup", 0), 90,
  "a warm-up rests before a drop set with no set before it (its set made a warm-up): it drops from nothing, a round of its own");

// ── Drop sets with supersets, several of them, and warm-ups (2026-11-27) ──
// A session as the Workout tab runs it, ticked in its order: two supersets
// and a lift on its own between them, warm-ups on three, drop sets two in a
// row, after the first set, and at the end. Each tick's rest is the card's
// (restAfterSet), the lock screen's queue says the same set, label and rest,
// and the next set is the one after it.
type Sim = { weight: string; reps: string; done: boolean; doneAt?: number; drop?: true };
const S = (): Sim => ({ weight: "80", reps: "8", done: false });
const D = (): Sim => ({ weight: "60", reps: "8", done: false, drop: true });
const W = (): Sim => ({ weight: "40", reps: "10", done: false });
{
  const exercises = [
    { id: "a", name: "Bench", restSeconds: 90, supersetId: "s1" },
    { id: "b", name: "Row", restSeconds: 90, supersetId: "s1" },
    { id: "c", name: "Squat", restSeconds: 120 },
    { id: "d", name: "Curl", restSeconds: 60, supersetId: "s2" },
    { id: "e", name: "Pushdown", restSeconds: 60, supersetId: "s2" },
  ];
  const log: Record<string, { warmup: Sim[]; working: Sim[] }> = {
    a: { warmup: [W(), W()], working: [S(), S(), S(), D(), D()] },
    b: { warmup: [W()], working: [S(), D(), S(), S()] },
    c: { warmup: [W()], working: [S(), S(), D()] },
    d: { warmup: [], working: [S(), D(), D(), S()] },
    e: { warmup: [], working: [S(), S(), S(), D()] },
  };
  const ids = exercises.map(e => e.id);
  const sids = exercises.map(e => e.supersetId);
  const want: [string, "warmup" | "working", number, string, number][] = [
    ["a", "warmup", 0, "Warmup 1", 90], ["a", "warmup", 1, "Warmup 2", 90], ["b", "warmup", 0, "Warmup 1", 90],
    ["a", "working", 0, "Set 1 of 3", 0], ["b", "working", 0, "Set 1 of 3", 0], ["b", "working", 1, "Drop set", 90],
    ["a", "working", 1, "Set 2 of 3", 0], ["b", "working", 2, "Set 2 of 3", 90],
    ["a", "working", 2, "Set 3 of 3", 0], ["a", "working", 3, "Drop set", 0], ["a", "working", 4, "Drop set", 0], ["b", "working", 3, "Set 3 of 3", 90],
    ["c", "warmup", 0, "Warmup 1", 120], ["c", "working", 0, "Set 1 of 2", 120], ["c", "working", 1, "Set 2 of 2", 0], ["c", "working", 2, "Drop set", 120],
    ["d", "working", 0, "Set 1 of 2", 0], ["d", "working", 1, "Drop set", 0], ["d", "working", 2, "Drop set", 0], ["e", "working", 0, "Set 1 of 3", 60],
    ["d", "working", 3, "Set 2 of 2", 0], ["e", "working", 1, "Set 2 of 3", 60],
    ["e", "working", 2, "Set 3 of 3", 0], ["e", "working", 3, "Drop set", 60],
  ];
  const queue = buildLiveActivityQueue(exercises, log, () => []).queue;
  eq(queue.map(q => [q.exId, q.setType, q.setIdx, q.setLabel, q.restSeconds]), want,
    "two supersets, warm-ups and drop sets: the lock screen's queue, its labels and rests");
  const ticked: (string | number)[][] = [];
  want.forEach(([exId, type, idx], k) => {
    const next = nextSetOf(ids, log, sids);
    const set = log[exId][type][idx];
    log[exId][type][idx] = { ...set, done: true, doneAt: k + 1 };
    ticked.push([next?.exId ?? "", next?.setType ?? "", next?.setIdx ?? -1, restAfterSet(exercises, log, exId, type, idx)]);
  });
  eq(ticked, want.map(([exId, type, idx, , rest]) => [exId, type, idx, rest]),
    "ticked in order: each next set the one up, each rest the queue's (none inside a round or before a drop set)");
  eq(nextSetOf(ids, log, sids), null, "all done: no next set");
  const finished = completedExercises(exercises.map(e => ({ ...e, sets: [] })), { ...Object.fromEntries(Object.entries(log).map(([k, v]) => [k, { ...v, notes: "" }])) }, true, new Set());
  eq(finished.map(fe => [fe.supersetId ?? null, setLabels(fe.sets).join("")]),
    [["s1", "WW123DD"], ["s1", "W1D23"], [null, "W12D"], ["s2", "1DD2"], ["s2", "123D"]],
    "Finish keeps every set where it stood, and both supersets");
}

// Random sessions: up to six lifts, supersets of two or three (several in
// one session), up to two warm-ups each, drop sets anywhere after a set, two
// or three in a row, and now and then one with no set before it (its set
// made a warm-up). The rules every session keeps, ticked in order and out.
{
  let seed = 20261127;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const problems: string[] = [];
  const problem = (s: string) => { if (problems.length < 5) problems.push(s); };
  for (let t = 0; t < 1500; t++) {
    const n = 1 + Math.floor(rnd() * 6);
    const exercises: { id: string; name: string; restSeconds: number; supersetId?: string }[] = [];
    const log: Record<string, { warmup: Sim[]; working: Sim[] }> = {};
    for (let i = 0; i < n; i++) {
      exercises.push({ id: `e${i}`, name: `Lift ${i}`, restSeconds: [0, 60, 90, 120][Math.floor(rnd() * 4)] });
      const working: Sim[] = [];
      const len = 1 + Math.floor(rnd() * 6);
      for (let k = 0; k < len; k++) working.push((t % 5 === 0 || working.some(s => !s.drop)) && rnd() < 0.4 ? D() : S());
      if (!working.some(s => !s.drop)) working.push(S());
      log[`e${i}`] = { warmup: Array.from({ length: Math.floor(rnd() * 3) }, W), working };
    }
    for (let i = 0, ss = 0; i < n - 1;) {
      if (rnd() >= 0.55) { i += 1; continue; }
      const size = Math.min(n - i, 2 + Math.floor(rnd() * 2));
      for (let k = i; k < i + size; k++) { exercises[k].supersetId = `ss${ss}`; exercises[k].restSeconds = exercises[i].restSeconds; }
      ss += 1;
      i += size;
    }
    const ids = exercises.map(e => e.id);
    const sids = exercises.map(e => e.supersetId);
    const shape = () => exercises.map(e => `${e.supersetId ?? "-"}:${setLabels([...log[e.id].warmup.map(() => ({ type: "warmup" as const })), ...log[e.id].working.map(s => ({ type: "working" as const, drop: s.drop }))]).join("")}`).join(" ");
    const order = setsInSessionOrder(sids, exercises.map(e => ({ warmup: log[e.id].warmup.length, working: log[e.id].working.length, drop: log[e.id].working.map(s => s.drop === true) })));
    const total = exercises.reduce((m, e) => m + log[e.id].warmup.length + log[e.id].working.length, 0);
    const at = new Map(order.map((o, k) => [`${o[0]}:${o[1]}:${o[2]}`, k]));
    if (order.length !== total || at.size !== total) problem(`every set once: ${shape()}`);
    // Each lift's sets in their own order; a drop set straight after the set before it.
    exercises.forEach((e, i) => {
      for (const kind of ["warmup", "working"] as const) {
        if (!order.filter(o => o[0] === i && o[1] === kind).every((o, k) => o[2] === k)) problem(`${kind} sets in order: ${shape()}`);
      }
      log[e.id].working.forEach((s, k) => {
        if (s.drop && k > 0 && at.get(`${i}:working:${k}`) !== (at.get(`${i}:working:${k - 1}`) ?? -9) + 1) problem(`a drop set straight after its set: ${shape()}`);
      });
    });
    // Each block whole, a superset's warm-ups before its rounds, its rounds in turn.
    let from = 0;
    for (const block of blocksOf(exercises)) {
      const size = block.reduce((m, i) => m + log[ids[i]].warmup.length + log[ids[i]].working.length, 0);
      const slice = order.slice(from, from + size);
      from += size;
      if (!slice.every(o => block.includes(o[0]))) problem(`a block whole: ${shape()}`);
      const firstWorking = slice.findIndex(o => o[1] === "working");
      if (firstWorking >= 0 && slice.slice(firstWorking).some(o => o[1] === "warmup")) problem(`warm-ups before the rounds: ${shape()}`);
      const rounds = new Map(block.map(i => [i, workingRounds(log[ids[i]].working.map(s => s.drop))]));
      const seq = slice.filter(o => o[1] === "working").map(o => [rounds.get(o[0])![o[2]], block.indexOf(o[0])]);
      if (!seq.every((s, k) => k === 0 || s[0] > seq[k - 1][0] || (s[0] === seq[k - 1][0] && s[1] >= seq[k - 1][1]))) problem(`rounds in turn: ${shape()}`);
    }
    // Ticked in order: the next set is the one up; a rest only after a round's
    // last set (a lift on its own: each set) and never before a drop set; the
    // lock screen's queue the same sets, labels and rests.
    const queue = buildLiveActivityQueue(exercises, log, () => []).queue;
    order.forEach(([i, kind, k], step) => {
      const ex = exercises[i];
      const next = nextSetOf(ids, log, sids);
      if (!next || next.exIndex !== i || next.setType !== kind || next.setIdx !== k) problem(`next set at step ${step}: ${shape()}`);
      log[ex.id][kind][k] = { ...log[ex.id][kind][k], done: true, doneAt: step + 1 };
      const rest = restAfterSet(exercises, log, ex.id, kind, k);
      const after = log[ex.id].working[k + 1];
      const block = blocksOf(exercises).find(b => b.includes(i))!;
      const round = workingRounds(log[ex.id].working.map(s => s.drop))[k];
      const waiting = kind === "working" && block.length > 1 && block.some(j => j !== i
        && log[ids[j]].working.some((s, jj) => !s.done && workingRounds(log[ids[j]].working.map(x => x.drop))[jj] === round));
      const want = kind === "working" && after?.drop && !after.done ? 0 : waiting ? 0 : ex.restSeconds;
      if (rest !== want) problem(`rest after ${ex.id} ${kind} ${k}: ${rest}, not ${want}: ${shape()}`);
      const q = queue[step];
      const straight = log[ex.id].working.filter(s => !s.drop);
      const label = kind === "warmup" ? `Warmup ${k + 1}`
        : log[ex.id].working[k].drop ? "Drop set" : `Set ${log[ex.id].working.slice(0, k + 1).filter(s => !s.drop).length} of ${straight.length}`;
      if (!q || q.exId !== ex.id || q.setType !== kind || q.setIdx !== k || q.restSeconds !== rest || q.setLabel !== label) problem(`the queue at step ${step}: ${shape()}`);
    });
    // Ticked in any order: always a set still to do, never one twice.
    for (const e of exercises) for (const s of [...log[e.id].warmup, ...log[e.id].working]) { s.done = false; delete s.doneAt; }
    const seen = new Set<string>();
    for (let step = 0; step < total; step++) {
      const pending = pendingSetsInOrder(ids, log, sids);
      if (pending.length !== total - step) { problem(`pending at step ${step}: ${shape()}`); break; }
      const p = rnd() < 0.7 ? pending[0] : pending[Math.floor(rnd() * pending.length)];
      const key = `${p.exId}:${p.setType}:${p.setIdx}`;
      if (seen.has(key)) problem(`ticked twice: ${shape()}`);
      seen.add(key);
      log[p.exId][p.setType][p.setIdx] = { ...log[p.exId][p.setType][p.setIdx], done: true, doneAt: 1000 + step };
    }
  }
  eq(problems, [], "1,500 random sessions with supersets, warm-ups and drop sets keep every rule");
}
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
eq(setLoggingOf(null), { effort: false, scale: "rpe", drops: true }, "nothing stored: Log Effort off, RPE, Drop Sets on (on for everyone)");
eq(setLoggingOf({ effort: true, scale: "rir", drops: "yes" }), { effort: true, scale: "rir", drops: true }, "a stored value: effort on only when on, drop sets on unless off");
eq(setLoggingOf({ effort: true, scale: "rpe", drops: true, every: false }), { effort: true, scale: "rpe", drops: true }, "Rate Every Set, a setting till 2026-12-08, stored off: read past, nothing kept of it");
eq(setLoggingOf({ effort: true, scale: "rpe" }).drops, true, "a stored value with no Drop Sets in it: on");
eq(setLoggingOf({ effort: false, scale: "rpe", drops: false }).drops, false, "turned off: stays off");

// ── A set's chips stay open till it's rated or skipped ──
{
  const open = { weight: "80", reps: "8", done: true, toRate: true as const };
  eq(ratingAsked(open, "working"), true, "still to rate: a ticked working set has its chips open");
  eq(ratingAsked({ ...open, done: false }, "working"), false, "still to rate: an unticked set never shows them");
  eq(ratingAsked(open, "warmup"), false, "still to rate: a warm-up never shows them");
  eq("toRate" in withRatingAsked(open, false), false, "still to rate: put away, the mark goes");
  eq(withRatingAsked(open, true), open, "still to rate: asked again, the same set");
  // Another set ticked after it: its own chips open, the first's left as they were.
  const next = withRatingAsked({ weight: "80", reps: "7", done: true }, true);
  eq([ratingAsked(open, "working"), ratingAsked(next, "working")], [true, true], "still to rate: the next tick opens its own and shuts no other");
  // The lock screen: a working set ticked there comes back still to rate, a
  // warm-up and an exercise that rates nothing don't.
  const locked = {
    bench: { warmup: [{ weight: "", reps: "", done: false }], working: [{ weight: "", reps: "", done: false }, { weight: "", reps: "", done: false }] },
    curl:  { warmup: [], working: [{ weight: "", reps: "", done: false }] },
  };
  const ticked = logWithLockScreenTicks(locked, [
    { exId: "bench", setType: "warmup", setIdx: 0, ts: 1 },
    { exId: "bench", setType: "working", setIdx: 0, ts: 2 },
    { exId: "bench", setType: "working", setIdx: 1, ts: 3 },
    { exId: "curl", setType: "working", setIdx: 0, ts: 4 },
  ], () => ["40×10", "80×8", "80×8"], exId => exId === "bench");
  eq([ticked.bench.warmup[0], ...ticked.bench.working, ...ticked.curl.working].map((s, i) => ratingAsked(s, i === 0 ? "warmup" : "working")),
    [false, true, true, false], "lock screen: both working sets come back to rate, not the warm-up or a lift rating nothing");
  eq([ticked.bench.working[0].weight, ticked.bench.working[0].reps], ["80", "8"], "lock screen: filled from last time and still to rate");
  eq(ratingAsked(logWithLockScreenTicks(locked, [{ exId: "bench", setType: "working", setIdx: 0, ts: 2 }], () => []).bench.working[0], "working"), false,
    "lock screen, with nothing saying which lifts are rated: none come back to rate");
  // Finish keeps no mark of it.
  const saved = completedExercises([{ id: "bench", name: "Bench Press", sets: [] }], { bench: { warmup: [], working: [{ ...open, rpe: undefined }], notes: "" } }, true, new Set());
  eq("toRate" in saved[0].sets[0], false, "Finish: a set still to rate saves without the mark, unrated");
}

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
// A drop set in the builder: the card's Add Set, then the new set's number
// tapped 1 → W → F → D (its ··· menu adds none since 2026-12-23, user
// request: the taps put one anywhere).
const tappedThrice = (sets: ProgramSet[], idx: number) =>
  [0, 1, 2].reduce(out => withBadgeTapped(out, idx, { drops: true, hold: false }), sets);
const dropped = tappedThrice(withStraightSetAdded(targeted), targeted.length);
eq([dropped.map(kindOf), dropped.at(-1)?.reps ?? null, dropped.at(-1)?.rpe ?? null], [["warmup", "working", "working", "drop"], "8", null],
  "Add Set, then three taps on its number: a drop set after the sets, their reps and no target");
eq([prescribesDrop(dropped), effortTargetOf(dropped)], [true, 8], "the drop set never counts against the target");
const droppedTwice = tappedThrice(withStraightSetAdded(dropped), targeted.length);
eq([dropSetCount(droppedTwice), droppedTwice.map(kindOf)], [2, ["warmup", "working", "working", "drop", "drop"]],
  "again: Add Set goes before the drop set, and its taps make it a second one");
eq(withoutDropSets(droppedTwice), targeted, "made a timed hold: every drop set gone, the rest as they were");
eq([effortTargetText(8, "rpe"), effortTargetText(8, "rir"), effortTargetText(undefined, "rpe")], ["RPE 8", "RIR 2", ""], "a target in words");

// The builder's Add Set and its set badge, with drop sets and a target.
const added = withStraightSetAdded(dropped);
eq(added.map(x => [x.type, x.drop ?? false, x.rpe ?? null, x.reps ?? null]),
  [["warmup", false, null, "10"], ["working", false, 8, "8"], ["working", false, 8, "8"], ["working", false, 8, "8"], ["working", true, null, "8"]],
  "Add Set: a copy of the last straight set, target and all, before the drop set, which stays last");
eq(withStraightSetAdded(droppedTwice).map(kindOf), ["warmup", "working", "working", "working", "drop", "drop"],
  "Add Set: before both drop sets the exercise ends with");
eq(withStraightSetAdded(plan).at(-1), { type: "working", reps: "8" }, "Add Set with no drop set: at the end, as ever");
eq(withStraightSetAdded([{ type: "warmup", reps: "10" }]).at(-1), { type: "working" }, "never a warm-up's numbers");

const on = { drops: true, hold: false };
const off = { drops: false, hold: false };
const tappedToWarmup = withBadgeTapped(targeted, 2, on);
eq([tappedToWarmup[2].type, tappedToWarmup[2].rpe ?? null], ["warmup", null], "a straight set made a warm-up takes no target with it");
eq(effortTargetOf(tappedToWarmup), 8, "and the exercise keeps its one target");
// What a tap made a program's set, a set to failure apart (it's a straight set).
const badge = (x: ProgramSet) => (isFailureSet(x) ? "failure" : kindOf(x));
const topToFailure = withBadgeTapped(targeted, 0, on);
eq([badge(topToFailure[0]), topToFailure[0].rpe ?? null, effortTargetOf(topToFailure)], ["failure", null, 8],
  "the top set, a warm-up, goes on to a set to failure, no RPE on it, the exercise keeping its one target");
const tappedToWorking = withBadgeTapped(topToFailure, 0, on);
eq([badge(tappedToWorking[0]), tappedToWorking[0].rpe ?? null, effortTargetOf(tappedToWorking)], ["working", 8, 8],
  "then, with no set before it to drop from, back to a straight set, taking the exercise's target");
const tappedDrop = withBadgeTapped(dropped, 3, on);
eq([tappedDrop[3].drop ?? false, tappedDrop[3].failure ?? false, tappedDrop[3].rpe ?? null, effortTargetOf(tappedDrop)], [false, false, 8, 8],
  "a drop set made straight takes it too");
eq([withBadgeTapped(plan, 0, on)[0], withBadgeTapped(withBadgeTapped(plan, 0, on), 0, on)[0]],
  [{ type: "working", reps: "10", failure: true }, { type: "working", reps: "10" }], "with no target, nothing is added: to failure, then plain");
const varied: ProgramSet[] = [{ type: "warmup", rpe: 6 }, { type: "working", rpe: 7 }, { type: "working", rpe: 8 }];
eq([withBadgeTapped(varied, 0, on)[0].rpe ?? null, withBadgeTapped(varied, 1, on)[1].rpe ?? null], [null, null],
  "targets that vary: a set switched either way is given none and keeps none");

// A tap on a set's number in the builder: 1 → W → F → D → 1 (user requests,
// 2026-11-27, and 2026-12-09: the Failure Sets canvas, T1, with F before D,
// "i think people will use failure sets more than drop sets").
const tap1 = withBadgeTapped(targeted, 2, on);
const tap2 = withBadgeTapped(tap1, 2, on);
const tap3 = withBadgeTapped(tap2, 2, on);
const tap4 = withBadgeTapped(tap3, 2, on);
eq([tap1, tap2, tap3, tap4].map(x => badge(x[2])), ["warmup", "failure", "drop", "working"], "1 → W → F → D → 1");
eq([tap2[2].rpe ?? null, tap2[2].reps, tap2[2].drop ?? false, tap3[2].rpe ?? null, tap3[2].reps, tap3[2].failure ?? false, tap4[2].rpe ?? null, tap4[2].failure ?? false],
  [null, "8", false, null, "8", false, 8, false],
  "to failure, no RPE beside it; the drop set takes no target, keeps its reps and isn't to failure; made straight again, the target and no failure");
eq(setLabels(tap2), ["W", "1", "2"], "a set to failure keeps its number");
eq(setLabels(tap3), ["W", "1", "D"], "and the drop set reads D");
eq(effortTargetOf(tap2), 8, "set 2 to failure never makes the exercise's target read as varying");
eq(badge(withBadgeTapped(tap1, 2, off)[2]), "failure", "Drop Sets off: W still goes on to F");
eq(badge(withBadgeTapped(tap2, 2, off)[2]), "working", "Drop Sets off: F goes back to a straight set, no D between");
eq([badge(withBadgeTapped(tap1, 2, { drops: true, hold: true })[2]), badge(withBadgeTapped(tap2, 2, { drops: true, hold: true })[2])],
  ["failure", "working"], "a timed hold: held to failure, then back to a straight set, never a drop set");
eq(badge(withBadgeTapped(tap3, 2, off)[2]), "working", "Drop Sets off: a drop set already there still taps to a straight set");
eq([badgeAfterTap(tap2, 2, on), badgeAfterTap(tap3, 2, on), badgeAfterTap([], 0, on), badgeInWords("failure"), badgeInWords("drop")],
  ["drop", "working", "working", "a set to failure", "a drop set"], "what a builder tap is said to make it");
eq(kindAfterTap([{ type: "working" }, { type: "warmup" }, { type: "working" }], 1, on), "drop", "a warm-up between straight sets: a drop set from the one before");
eq(kindAfterTap([{ type: "working", drop: true }, { type: "warmup" }], 1, on), "working", "after only a drop set: nothing to drop from, a straight set");
eq(kindAfterTap([], 0, on), "working", "no such set: a straight set, harmlessly");
eq([kindInWords("warmup"), kindInWords("drop"), kindInWords("working")], ["a warm-up", "a drop set", "a working set"], "what a tap is said to make it");

// The same tap on a logged set (Log Workout, the Journal's workout page): its numbers and effort stay.
const loggedRows = [work("100", "8"), { ...warm("80", "8"), rpe: 9 }];
const tappedLogged = withKind(loggedRows[1], kindAfterTap(loggedRows, 1, on));
eq(tappedLogged, { type: "working", weight: "80", reps: "8", done: true, rpe: 9, drop: true }, "a logged warm-up made a drop set keeps what was logged");
eq(withKind(tappedLogged, "working"), { type: "working", weight: "80", reps: "8", done: true, rpe: 9 }, "made straight: the mark goes, the rest stays");
eq(withKind(tappedLogged, "warmup"), { type: "warmup", weight: "80", reps: "8", done: true }, "a warm-up is never a drop set and never rated");
eq(withKind(tappedLogged, "drop"), tappedLogged, "a drop set made a drop set again: its effort stays");
// Round the taps on a rated set: 1 @8 → W (the effort goes) → D → rated → 1, keeping it.
{
  const rows = [work("100", "8"), work("90", "8", { rpe: 8 })];
  const w = withKind(rows[1], kindAfterTap(rows, 1, on));
  const d = withKind(w, kindAfterTap([rows[0], w], 1, on));
  const rated = withEffort(d, { rpe: 9 });
  const back = withKind(rated, kindAfterTap([rows[0], rated], 1, on));
  eq([kindOf(w), w.rpe ?? null, kindOf(d), kindOf(rated), rated.rpe, kindOf(back), back.rpe], ["warmup", null, "drop", "drop", 9, "working", 9],
    "1 @8 taps to W with no effort, then D, rated there, then back to 1 keeping it");
}

const lined = programSetsForRows(dropped, [
  { type: "warmup" }, { type: "working" }, { type: "working", drop: true }, { type: "working" }, { type: "working" },
]);
eq(lined.map(x => (x ? (x.drop ? "drop" : x.type) : null)), ["warmup", "working", "drop", "working", null],
  "rows lined up by kind: a drop set added in the session takes the program's drop set, never the next straight set's");
const twoDifferent: ProgramSet[] = [...dropped, { type: "working", drop: true, reps: "12" }];
const linedTwo = programSetsForRows(twoDifferent, [
  { type: "warmup" }, { type: "working" }, { type: "working" }, { type: "working", drop: true }, { type: "working", drop: true }, { type: "working", drop: true },
]);
eq(linedTwo.map(x => (x ? `${kindOf(x)}${x.reps ?? ""}` : null)), ["warmup10", "working8", "working8", "drop8", "drop12", null],
  "two drop sets: each row the program's drop set of its number, a third added in the session none");
eq(setsText({ id: "e", name: "Curl", sets: droppedTwice }, "rpe"), "2 × 8 + 2 drop sets · RPE 8", "the widget says how many");
eq(setsText({ id: "e", name: "Curl", sets: tap2 }, "rpe"), "2 × 8 · RPE 8", "a set to failure is one of the widget's sets, its target the exercise's still");
eq(setsText({ id: "e", name: "Curl", sets: dropped }, "rpe"), "2 × 8 + drop set · RPE 8", "and one as ever");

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

// ── A set to failure (2026-12-09: the Failure Sets canvas, B and T1) ──
{
  const f = (more: Partial<ProgramSet> = {}): ProgramSet => ({ type: "working", reps: "8", failure: true, ...more });
  eq([isFailureSet(f()), isFailureSet({ type: "warmup", failure: true }), isFailureSet({ type: "working", drop: true, failure: true }), isFailureSet(undefined), isFailureSet({ type: "working" })],
    [true, false, false, false, false], "only a straight working set is a set to failure");
  // An older build's Target Effort puts its RPE on every straight set, the
  // set to failure too: failure wins, and it's no part of the target.
  const older: ProgramSet[] = [{ type: "warmup" }, { type: "working", reps: "8", rpe: 8 }, { type: "working", reps: "8", rpe: 8 }, f({ rpe: 9 })];
  eq([effortTargetOf(older), prescribesEffort(older), prescribesFailure(older)], [8, true, true], "the target is the other straight sets'");
  eq([effortTargetOf([f()]), prescribesEffort([f({ rpe: 9 })]), prescribesFailure(targeted)], [null, false, false],
    "sets to failure alone: no RPE target, and they don't turn the chips on for the whole exercise");
  eq(withEffortTarget(older, 7).map(x => x.rpe ?? null), [null, 7, 7, null], "Target Effort: never on a set to failure, an RPE left on one taken off");
  eq(withEffortTarget(older, 7)[3].failure, true, "and it stays to failure");
  eq(withStraightSetAdded(older).at(-1), { type: "working", reps: "8", rpe: 8 },
    "Add Set after a set to failure: a plain set with its reps and the exercise's target, never to failure itself");
  eq([setTargetText(f(), "rpe"), setTargetText(f({ rpe: 9 }), "rir"), setTargetText({ type: "working", rpe: 8 }, "rir"), setTargetText({ type: "working" }, "rpe")],
    ["to failure", "to failure", "RIR 2", ""], "its target in words");
  // The session's rows meet it by kind and number, so a drop set added in
  // the session before it never moves it, and a set added after it isn't it.
  const program: ProgramSet[] = [{ type: "warmup" }, { type: "working", reps: "8" }, f()];
  const rows = [{}, { drop: true }, {}, {}];
  eq(rows.map((_, i) => toFailureAt(program, rows, i)), [false, false, true, false],
    "the second straight row is set 2 to failure, the drop set added before it and the set added after it not");
  eq(toFailureAt(program, [{}], 1), false, "a row the session doesn't have yet: no");
  eq(programSetsForRows(program, [{ type: "warmup" }, { type: "working" }, { type: "working" }])[2], f(), "the row is given the set itself, its target with it");
  // The lock screen: a set to failure ticked there comes back to rate, its
  // exercise's other sets not (Log Effort off).
  const lockLog = { e1: { warmup: [], working: [{ weight: "", reps: "", done: false }, { weight: "", reps: "", done: false }] } };
  const lockTicked = logWithLockScreenTicks(lockLog, [
    { exId: "e1", setType: "working", setIdx: 0, ts: 1 },
    { exId: "e1", setType: "working", setIdx: 1, ts: 2 },
  ], () => [], (_exId, working, idx) => toFailureAt([{ type: "working" }, f()], working, idx));
  eq(lockTicked.e1.working.map(x => ratingAsked(x, "working")), [false, true], "a set to failure ticked on the lock screen comes back to rate, the set before it not");
  // Insights is told it.
  const failing = { ...running, workouts: { "0:Push": [{ id: "e1", name: "Barbell Bench Press", sets: older }] } } as unknown as SavedProgram;
  const toldFailure = buildTrainingSummary({ history: [], programs: [failing], customs: [], isKg: true, now: new Date(2026, 10, 26, 12) });
  eq(toldFailure.includes("Barbell Bench Press 2 x 8 RPE 8, 1 x 8 to failure (+1 warm-up)"), true, "Insights is told which sets go to failure");
  // The logged side keeps its own tap: no F on a logged set.
  eq(kindAfterTap([work("100", "8"), warm("80", "8")], 1, on), "drop", "a logged set's tap is still 1 → W → D → 1");
}

// ── The exercise sheet's numbers tap again (user request, 2026-12-23) ──
{
  const kinds = (sets: readonly Pick<CompletedSet, "type" | "drop">[]) => sets.map(s => kindOf(s));
  // Where each set stands (Log Workout, a logged workout).
  eq(kindTapsOf([work("100", "8"), work("100", "8"), work("100", "8")], on), [
    { to: "warmup", stays: true }, { to: "warmup", stays: true }, { to: "warmup", stays: true },
  ], "three straight sets: each taps to a warm-up, where it stands");
  eq(tapKindAt([work("100", "8")], 0, on), null, "an exercise's only straight set keeps its number, as its − can't take it out");
  eq(kindTapsOf([warm("60", "8"), work("100", "8")], on), [{ to: "working", stays: true }, null],
    "a warm-up before the only straight set: back to a straight set; that set keeps its number");
  eq(kindTapsOf([work("100", "8"), work("70", "10", { drop: true }), work("100", "8")], on).map(x => x?.to ?? null), [null, "working", "warmup"],
    "the first straight set with a drop set after it and no other before it keeps its number; the drop set goes straight, the last set a warm-up");
  eq(kindTapsOf([work("100", "8"), work("70", "10", { drop: true }), work("100", "8"), work("70", "10", { drop: true })], on).map(x => x?.to ?? null),
    [null, "working", "warmup", "working"], "the second straight set can go: its drop set still drops from the first");
  eq(kindTapsOf([work("70", "10", { drop: true }), work("100", "8"), work("100", "8")], on).map(x => x?.to ?? null), ["working", "warmup", "warmup"],
    "a drop set already with none before it (an import's) is no reason to keep a set");
  eq([tapKindAt([work("100", "8"), warm("60", "8"), work("100", "8")], 1, on), tapKindAt([work("100", "8"), warm("60", "8"), work("100", "8")], 1, off),
    tapKindAt([work("100", "8"), warm("60", "8"), work("100", "8")], 1, { drops: true, hold: true }), tapKindAt([], 0, on)],
    ["drop", "working", "working", null], "a warm-up after a straight set: a drop set, a straight set with Drop Sets off or on a hold; no set, nothing");
  // Round the taps where it stands: its numbers kept, its effort gone with the warm-up.
  const rated = [work("100", "8", { rpe: 8 }), work("95", "7", { rpe: 9 }), work("90", "6", { failure: true })];
  const w = withKindTapped(rated, 1, on);
  const d = withKindTapped(w, 1, on);
  const back = withKindTapped(d, 1, on);
  eq([kinds(w), kinds(d), kinds(back)], [["working", "warmup", "working"], ["working", "drop", "working"], ["working", "working", "working"]],
    "1 → W → D → 1 where it stands");
  eq(w[1], { type: "warmup", weight: "95", reps: "7", done: true }, "made a warm-up: its numbers and tick kept, its RPE gone");
  eq([d[1].weight, d[1].reps, d[1].done, d[1].rpe ?? null, back[1].drop ?? null], ["95", "7", true, null, null], "a drop set, then straight: still its numbers");
  eq([w[0], w[2], back[0], back[2]], [rated[0], rated[2], rated[0], rated[2]], "the sets round it never change");
  eq(withKindTapped([work("100", "8")], 0, on), [work("100", "8")], "the only straight set tapped: nothing changes");
  eq(setLabels(w), ["1", "W", "2"], "the sets after it renumbered");

  // The Workout tab: its warm-ups first, each set's kind the list it's in.
  type T = { id: string; weight: string; reps: string; done: boolean; drop?: true; rpe?: number; failure?: true; toRate?: true; fromWorking?: number };
  const s = (id: string, more: Partial<T> = {}): T => ({ id, weight: "100", reps: "8", done: false, ...more });
  const ids = (x: { warmup: readonly T[]; working: readonly T[] } | null) => x && [x.warmup.map(y => y.id + (y.drop ? "D" : "")), x.working.map(y => y.id + (y.drop ? "D" : ""))];
  const start = { warmup: [] as T[], working: [s("a"), s("b", { done: true, rpe: 8, toRate: true }), s("c")] };
  eq(tabKindTapsOf(start, on), [{ to: "warmup", stays: true }, { to: "warmup", stays: false }, { to: "warmup", stays: false }],
    "the first set taps to a warm-up where it is; a later one goes up among the warm-ups");
  const up = withTabSetTapped(start, "working", 1, on)!;
  eq(ids(up), [["b"], ["a", "c"]], "set 2 made a warm-up goes up to the warm-ups");
  eq(up.warmup[0], { id: "b", weight: "100", reps: "8", done: true, fromWorking: 1 }, "its numbers and tick kept, its RPE and open chips gone, its place among the working sets kept");
  eq(tabKindTap(up, "warmup", 0, on), { to: "drop", stays: false }, "its next tap: a drop set from set 1, back where it was");
  const down = withTabSetTapped(up, "warmup", 0, on)!;
  eq(ids(down), [[], ["a", "bD", "c"]], "back between sets 1 and 3, a drop set");
  eq("fromWorking" in down.working[1], false, "back among the working sets, it forgets where it was");
  eq(tabKindTap(down, "working", 1, on), { to: "working", stays: true }, "a drop set taps straight, where it is");
  const round = withTabSetTapped(down, "working", 1, on)!;
  eq(ids(round), [[], ["a", "b", "c"]], "round the three, the sets as they began");
  eq(round.working[1], { id: "b", weight: "100", reps: "8", done: true }, "with its numbers and tick, unrated");
  // Drops off, or a timed hold: back a straight set.
  eq([ids(withTabSetTapped(up, "warmup", 0, off)), ids(withTabSetTapped(up, "warmup", 0, { drops: true, hold: true }))],
    [[[], ["a", "b", "c"]], [[], ["a", "b", "c"]]], "Drop Sets off, or a hold: it goes back a straight set");
  // The first set, in place both ways.
  const first = withTabSetTapped(start, "working", 0, on)!;
  eq([ids(first), tabKindTap(first, "warmup", 0, on)], [[["a"], ["b", "c"]], { to: "working", stays: true }],
    "set 1 a warm-up where it was, and back to set 1 where it is: nothing before it to drop from");
  eq(ids(withTabSetTapped(first, "warmup", 0, on)), [[], ["a", "b", "c"]], "back as it began");
  // A warm-up that was always one: the first working set.
  const warmed = { warmup: [s("w1"), s("w2")], working: [s("a"), s("b")] };
  eq(tabKindTapsOf(warmed, on).slice(0, 2), [{ to: "working", stays: false }, { to: "working", stays: true }],
    "a warm-up always one becomes the first working set: below the others, or where it is as the last");
  eq(ids(withTabSetTapped(warmed, "warmup", 0, on)), [["w2"], ["w1", "a", "b"]], "the first warm-up goes down past the second");
  // The last straight set, and the drop set that drops from it.
  eq([tabKindTap({ warmup: [], working: [s("a")] }, "working", 0, on), withTabSetTapped({ warmup: [], working: [s("a")] }, "working", 0, on)], [null, null],
    "an exercise's only straight set keeps its number");
  const dropped = { warmup: [] as T[], working: [s("a"), s("d", { drop: true }), s("b")] };
  eq(tabKindTapsOf(dropped, on).map(x => x?.to ?? null), [null, "working", "warmup"], "the set a drop set drops from keeps its number while no other is before it");
  // Where it was is kept within the sets there are now.
  const far = { warmup: [s("x", { fromWorking: 5 })], working: [s("a")] };
  eq(ids(withTabSetTapped(far, "warmup", 0, on)), [[], ["a", "xD"]], "a place past the end is the end");
  eq(ids(withTabSetTapped({ warmup: [s("x", { fromWorking: Number.NaN })], working: [s("a")] }, "warmup", 0, on)), [[], ["x", "a"]], "a place that isn't one is the start");
  eq([withTabSetTapped(start, "working", 7, on), withTabSetTapped(start, "warmup", 0, on), tabKindTap(start, "warmup", 0, on)], [null, null, null], "no such set: nothing");
  // Finish keeps none of it, and the session saves the kinds as they were left.
  const saved = completedExercises([{ id: "e1", name: "Barbell Bench Press", sets: [] }], { e1: { ...up, notes: "" } }, true, new Set());
  eq(saved[0].sets.map(x => [x.type, x.weight, x.done, x.rpe ?? null, "fromWorking" in x]), [
    ["warmup", "100", true, null, false], ["working", "100", false, null, false], ["working", "100", false, null, false],
  ], "Finish saves the set made a warm-up as one, unrated, with nothing of where it was");
  eq(setLabels(saved[0].sets), ["W", "1", "2"], "and its sets numbered as the card had them");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ set marks hold");
