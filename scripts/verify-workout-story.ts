// A finished workout's story (utils/workoutStory.ts), what the pages after
// Finish are read off (utils/summaryPages.ts) and what a group opens from
// Group Activity, and the celebration its moment plays (utils/celebration.ts):
// its PRs the ones Home's card is earned by (a first time is a first, never a
// PR), each lift once with its best set, the volume against the last time this
// day was done, a shared story read back checked and kept small, its words, the
// pages' heads, top set, week and rows, which celebration plays, and what Home
// says once the pages close on a share (utils/sharedWorkoutNotice.ts).
//
// Run:  npx tsx scripts/verify-workout-story.ts
// Exits non-zero if any assertion fails.

import type { CompletedExercise, CompletedSet, CompletedWorkout, SavedProgram } from "../constants/programs";
import { celebrationFor, EVERYDAY, isEveryday, type CelebrationKind } from "../utils/celebration";
import { RADAR_GROUPS } from "../utils/muscleGroups";
import { noteSharedWorkout, sharedWorkoutLine, takeSharedWorkout } from "../utils/sharedWorkoutNotice";
import {
  exerciseLine, exercisesLine, firstRow, prLine, prRow, recordRow, recordsLine, restedLine, summaryHead, topSetOf, volumeBeat, weekOf,
  type SummaryRow,
} from "../utils/summaryPages";
import {
  STORY_MAX, STORY_MAX_BYTES, bestSetOf, buildStory, changeOf, hasRecords, isMilestone, lastTimeOnDay, musclesTitle, prWords,
  recordWords, recordsTitle, setText, storyEyebrow, storyMoment, storyOf, storyPayload, storyTitle, utf8Bytes, volumeLine,
  volumeText, type StorySet, type WorkoutStory,
} from "../utils/workoutStory";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

// ─── Builders ────────────────────────────────────────────────────────────────
const set = (weight: string, reps: string, over: Partial<CompletedSet> = {}): CompletedSet =>
  ({ type: "working", weight, reps, done: true, ...over });
const warm = (weight: string, reps: string): CompletedSet => set(weight, reps, { type: "warmup" });
const ex = (name: string, sets: CompletedSet[], over: Partial<CompletedExercise> = {}): CompletedExercise =>
  ({ name, sets, notes: "", ...over });
const session = (id: string, date: string, exercises: CompletedExercise[], over: Partial<CompletedWorkout> = {}): CompletedWorkout => ({
  id, date, completedAt: `${date}T10:00:00.000Z`, workoutName: "Push Day", durationSeconds: 3120, exercises, programId: "", ...over,
});

// ─── Each lift's best set ────────────────────────────────────────────────────
eq(bestSetOf(ex("Barbell Bench Press", [warm("60", "10"), set("100", "5"), set("102.5", "3"), set("110", "1", { done: false })])),
  { kg: 102.5, reps: 3 }, "best set: the heaviest working set done (never a warm-up or one not done)");
eq(bestSetOf(ex("Barbell Bench Press", [set("100", "5"), set("100", "7"), set("100", "6")])), { kg: 100, reps: 7 },
  "at one weight, the most reps");
eq(bestSetOf(ex("Assisted Pull-Up", [set("30", "8"), set("20", "6"), set("25", "10")])), { kg: 20, reps: 6, assisted: true },
  "an assisted lift: the least help");
eq(bestSetOf(ex("Plank", [set("", "60"), set("", "90"), set("10", "45")], { isIsometric: true })), { kg: null, reps: 90, hold: true },
  "a hold: the longest");
eq(bestSetOf(ex("Pull-Up", [set("", "8"), set("", "12"), set("", "10")])), { kg: null, reps: 12 }, "bodyweight: the most reps");
eq(bestSetOf(ex("Pull-Up", [set("", "10"), set("10", "6")])), { kg: 10, reps: 6 }, "weight added beats none");
eq(bestSetOf(ex("Barbell Bench Press", [set("", ""), warm("60", "10")])), null, "no numbers: none");

// ─── The story ───────────────────────────────────────────────────────────────
const prior = [
  session("p1", "2026-12-01", [ex("Barbell Bench Press", [set("97.5", "5")]), ex("Pull-Up", [set("", "10")]), ex("Overhead Press", [set("60", "5")])]),
  session("p2", "2026-12-03", [ex("Barbell Back Squat", [set("140", "5")])], { workoutName: "Leg Day" }),
  session("p3", "2026-12-05", [ex("Barbell Bench Press", [set("95", "5"), set("95", "5")]), ex("Overhead Press", [set("60", "5")])]),
];
const today = session("t1", "2026-12-08", [
  ex("Barbell Bench Press", [warm("60", "10"), set("100", "5"), set("100", "5")]),
  ex("Pull-Up", [set("", "12")]),
  ex("Lateral Raise", [set("12", "12"), set("12", "12")]),
  ex("Overhead Press", [set("60", "5")]),
  ex("Barbell Bench Press", [set("90", "8")]),
  ex("Plank", [warm("", "30")], { isIsometric: true }),
]);
const s = buildStory(today, prior, { customs: [], program: null });
eq([s.name, s.number, s.durationSeconds], ["Push Day", 4, 3120], "its name, which of their workouts, its time");
eq(s.prs, [
  { kind: "weight", name: "Barbell Bench Press", kg: 100, prevKg: 97.5 },
  { kind: "reps", name: "Pull-Up", kg: 0, reps: 12, prevReps: 10 },
], "PRs: a heaviest against a real previous best, and a rep PR (as Home's card is earned)");
eq(s.firsts.map(f => [f.name, f.best]), [["Lateral Raise", { kg: 12, reps: 12 }]], "a lift never logged before: a first, with its best set, never a PR");
eq(s.records.map(r => [r.kind, r.name]), [["oneRepMax", "Barbell Bench Press"], ["bestSetVolume", "Barbell Bench Press"]],
  "the quieter bests, after the PRs");
eq(s.records[1].set, { kg: 90, reps: 8 }, "a Best Set keeps the set it was (weight × reps: 90 × 8 over 100 × 5)");
eq(s.exercises.map(e => [e.name, e.sets, e.mark ?? "", e.first ?? false]), [
  ["Barbell Bench Press", 3, "pr", false], ["Pull-Up", 1, "reps", false], ["Lateral Raise", 2, "", true], ["Overhead Press", 1, "", false],
], "each lift once (two places of one lift are one), in order, its mark; one with only warm-ups isn't there");
eq(s.exercises[0].best, { kg: 100, reps: 5 }, "a lift done in two places: its best over both");
eq(s.sets, 7, "sets: working sets done");
eq(s.volumeKg, 100 * 5 * 2 + 90 * 8 + 12 * 12 * 2 + 60 * 5, "volume: weight × reps of the working sets (bodyweight and holds none)");
eq(s.volumeChange, changeOf(s.volumeKg, 95 * 5 * 2 + 60 * 5), "against the last Push Day (never the Leg Day after it)");
eq(s.muscles[0], { group: "Chest", sets: 3 }, "the muscles: most sets first");
eq(s.muscles.every(m => Number.isInteger(m.sets) && m.sets > 0), true, "each a whole number of sets, none at 0");
eq(s.program, undefined, "no program finished: none");

const finished = { id: "prog1", name: "Strength Block", totalWeeks: 8, startDate: "2026-10-13" } as SavedProgram;
eq(buildStory(today, prior, { customs: [], program: null, finished }).program,
  { name: "Strength Block", weeks: 8, winId: "program:prog1:2026-10-13" }, "a finished program: its name, length and its card's id");
eq(buildStory(today, [], { customs: [], program: null }).prs, [], "a first workout: no PRs");
eq(buildStory(today, [], { customs: [], program: null }).volumeChange, null, "nothing to compare: no change");
eq(buildStory({ ...today, workoutName: "Custom WorkoutArms" }, [], { customs: [], program: null }).name, "Arms", "its name as shown");
eq(buildStory(today, [...prior, today], { customs: [], program: null }).number, 4, "never counted against itself");

// Last time, by day: a program day's own, never another of the same program.
const progDay = (id: string, date: string, dayId: string, weight: string) =>
  session(id, date, [ex("Barbell Bench Press", [set(weight, "5")])], { programId: "prog1", dayId, workoutName: dayId === "d1" ? "Upper" : "Lower" });
const days = [progDay("a", "2026-12-01", "d1", "80"), progDay("b", "2026-12-03", "d2", "50"), progDay("c", "2026-12-05", "d1", "85"),
  progDay("d", "2026-12-07", "d2", "55")];
eq(lastTimeOnDay(progDay("e", "2026-12-08", "d1", "90"), days, null)?.id, "c", "last time: the last session of the same day");
eq(lastTimeOnDay(progDay("e", "2026-12-04", "d1", "90"), days, null)?.id, "a", "never one after it");
eq([changeOf(110, 100), changeOf(95, 100), changeOf(100, null), changeOf(100, 0), changeOf(0, 100)], [10, -5, null, null, null],
  "change: whole percent, none with nothing to compare");

// ─── Shared and read back ────────────────────────────────────────────────────
eq(storyOf(storyPayload(s)), s, "shared and read back: the same story");
eq(storyOf(JSON.parse(JSON.stringify(storyPayload(s)))), s, "through JSON (the server's jsonb)");
for (const [bad, label] of [
  [null, "nothing"], [[], "a list"], [{ ...s, name: " " }, "no name"], [{ ...s, number: 0 }, "a workout number below one"],
  [{ ...s, durationSeconds: -5 }, "a negative time"], [{ ...s, volumeKg: "lots" }, "a volume that isn't a number"],
  [{ ...s, sets: Infinity }, "sets that aren't finite"],
] as const) eq(storyOf(bad), null, `not a story: ${label}`);
const messy = storyOf({
  ...s, notes: "my secret", photo: "https://evil.example/x.jpg",
  name: "x".repeat(300),
  prs: [...s.prs, { kind: "hack", name: "Bench", kg: 1 }, { kind: "weight", name: "Squat", kg: "heavy", prevKg: 1 }],
  exercises: [{ ...s.exercises[0], notes: "hidden" }, { name: "Zero", sets: 0, best: null }],
  muscles: [{ group: "Chest", sets: 3 }, { group: "Spleen", sets: 9 }],
  program: { name: "Block", weeks: 8 },
  volumeChange: "lots",
})!;
eq(Object.keys(messy).includes("notes") || Object.keys(messy).includes("photo"), false, "only what a story says: never notes or a photo");
eq(messy.name.length, 80, "a name cut to what one can be");
eq(messy.prs, s.prs, "a PR this app can't tell is dropped");
eq(messy.exercises, [s.exercises[0]], "an exercise with no sets is dropped, and its extras");
eq(messy.muscles, [{ group: "Chest", sets: 3 }], "a muscle this app doesn't draw is dropped");
eq([messy.program, messy.volumeChange], [undefined, null], "a program without its card's id, a change that isn't a number: none");
eq(storyOf({ ...s, exercises: Array.from({ length: 60 }, (_, i) => ({ name: `Lift ${i}`, sets: 1, best: null })) })!.exercises.length,
  STORY_MAX.exercises, "a list cut to what a story holds");

// The biggest a story can be still goes (the server takes 8 KB).
const long = (i: number) => `${"Exercise With A Very Long Name Indeed".padEnd(76, "x")}${i}`.slice(0, 80);
const huge: WorkoutStory = {
  ...s,
  name: long(0),
  prs: Array.from({ length: STORY_MAX.prs }, (_, i) => ({ kind: "reps" as const, name: long(i), kg: 102.5, reps: 12.5, prevReps: 11.5, hold: true as const, assisted: true as const })),
  records: Array.from({ length: STORY_MAX.records }, (_, i) => ({ kind: "bestSetVolume" as const, name: long(i), kg: 1234.5, prevKg: 1200.5, set: { kg: 102.5, reps: 12 } })),
  firsts: Array.from({ length: STORY_MAX.firsts }, (_, i) => ({ name: long(i), best: { kg: 102.5, reps: 12, assisted: true as const } })),
  exercises: Array.from({ length: STORY_MAX.exercises }, (_, i) => ({ name: long(i), sets: 12, best: { kg: 102.5, reps: 12, hold: true as const }, mark: "reps" as const, first: true as const })),
  program: { name: long(99), weeks: 52, winId: `program:${"p".repeat(36)}:2026-01-01` },
};
const trimmed = storyPayload(huge);
eq(utf8Bytes(JSON.stringify(trimmed)) <= STORY_MAX_BYTES, true, "the biggest story trimmed within its size");
eq([utf8Bytes("abc"), utf8Bytes("é"), utf8Bytes("字"), utf8Bytes("💪"), utf8Bytes("a字💪")], [3, 2, 3, 4, 8],
  "its size in UTF-8 bytes, as the server keeps it");
for (const unit of ["é", "字", "💪"]) {
  const named: WorkoutStory = { ...huge, name: unit.repeat(80), exercises: huge.exercises.map(e => ({ ...e, name: unit.repeat(80) })),
    prs: huge.prs.map(p => ({ ...p, name: unit.repeat(80) })) };
  const out = storyPayload(named);
  // Counted another way: each %XX of a URI encoding is one byte.
  const bytes = encodeURIComponent(JSON.stringify(out)).replace(/%[0-9A-F]{2}/g, "x").length;
  eq(bytes <= STORY_MAX_BYTES && out.prs.length > 0 && out.exercises.length > 0, true,
    `names in ${unit}: trimmed by bytes, never by characters`);
}
eq([trimmed.records.length, trimmed.firsts.length], [0, 0], "trimmed: the quieter bests and first times go first");
eq(trimmed.prs.length, STORY_MAX.prs, "trimmed: every PR kept while the exercises can go");
eq(trimmed.exercises.length > 0 && trimmed.exercises.length < STORY_MAX.exercises, true, "trimmed: the last exercises next");
eq(storyOf(trimmed), trimmed, "a trimmed story reads back whole");
eq(storyPayload(s), s, "a story within its size: as it is");

// ─── In words ────────────────────────────────────────────────────────────────
const plain = { ...s, number: 47 };
const milestone = { ...s, number: 100 };
const done = { ...s, program: { name: "Strength Block", weeks: 8, winId: "program:prog1:2026-10-13" } };
eq([storyEyebrow(plain, true), storyEyebrow(plain, false)], ["Push Day · your 47th workout", "Push Day · their 47th workout"],
  "eyebrow: which of whose workouts");
eq([storyEyebrow(milestone, true), storyEyebrow(done, true), storyEyebrow({ ...done, program: { ...done.program, weeks: 1 } }, true)],
  ["Push Day · a milestone", "Strength Block · all 8 weeks", "Strength Block · its whole week"], "eyebrow: a milestone, a finished program");
eq([storyTitle(plain), storyTitle(milestone), storyTitle(done)], [["Workout", "complete"], ["100", "workouts"], ["Program", "complete"]],
  "title: what kind of finish it was");
eq([isMilestone(plain), isMilestone(milestone)], [false, true], "a milestone is one of Home's");
eq([volumeLine({ name: "Push Day", volumeChange: null }, true), volumeLine({ name: "Push Day", volumeChange: 6 }, true),
  volumeLine({ name: "Push Day", volumeChange: -4 }, false), volumeLine({ name: "Push Day", volumeChange: 0 }, true)],
  ["lifted", "lifted, 6% more than your last Push Day", "lifted, 4% less than their last Push Day", "lifted, the same as your last Push Day"],
  "under the volume: against the last time");
eq([volumeText(6780, true), volumeText(6780, false)], ["6,780 kg", "14,947 lbs"], "volume in the viewer's unit");
eq([setText(null, true), setText({ kg: 100, reps: 5 }, true), setText({ kg: null, reps: 12 }, true), setText({ kg: null, reps: 1 }, true),
  setText({ kg: null, reps: 60, hold: true }, true), setText({ kg: 20, reps: 45, hold: true }, true), setText({ kg: 100, reps: null }, false)],
  ["Done", "100 kg × 5", "12 reps", "1 rep", "60 s", "20 kg, 45 s", "220.5 lbs"], "a set as a tile shows it");
eq(prWords({ kind: "weight", name: "Bench", kg: 100, prevKg: 97.5 }, true), { over: "Bench", value: "100 kg", gain: "up 2.5 kg" }, "a weight PR");
eq(prWords({ kind: "weight", name: "Assisted Pull-Up", kg: 10, prevKg: 15, assisted: true }, true),
  { over: "Assisted Pull-Up · assistance", value: "10 kg", gain: "down 5 kg" }, "an assisted PR: less help");
eq(prWords({ kind: "weight", name: "Assisted Pull-Up", kg: 0, prevKg: 5, assisted: true }, true).value, "None", "the help off altogether");
eq(prWords({ kind: "reps", name: "Pull-Up", kg: 0, reps: 12, prevReps: 10 }, true), { over: "Pull-Up", value: "12 reps", gain: "up from 10" },
  "a rep PR");
eq(prWords({ kind: "reps", name: "Dips", kg: 20, reps: 8, prevReps: 6 }, true).over, "Dips · 20 kg", "a rep PR at a weight: the weight");
eq(prWords({ kind: "reps", name: "Plank", kg: 0, reps: 90, prevReps: 60, hold: true }, true), { over: "Plank", value: "90 s", gain: "up from 60 s" },
  "a hold PR: seconds");
eq(recordWords({ kind: "bestSetVolume", name: "Bench", kg: 500, prevKg: 487.5, set: { kg: 100, reps: 5 } }, true),
  { over: "Best set · Bench", value: "100 kg × 5", gain: "up 12.5 kg" }, "a Best Set: its set");
eq(recordWords({ kind: "oneRepMax", name: "Bench", kg: 116.7, prevKg: 113.75 }, true).over, "Estimated 1RM · Bench", "an Estimated 1RM");
eq([recordsTitle({ ...s, prs: s.prs.slice(0, 1) }), recordsTitle(s), recordsTitle({ ...s, prs: [] }), recordsTitle({ ...s, prs: [], records: [] })],
  ["1 new PR", "2 new PRs", "New bests", "First times"], "the records page's title");
eq([hasRecords(s), hasRecords({ ...s, prs: [], records: [], firsts: [] })], [true, false], "the records page only with something on it");
eq([musclesTitle([]), musclesTitle([{ group: "Chest", sets: 4 }, { group: "Arms", sets: 2 }]),
  musclesTitle([{ group: "Chest", sets: 4 }, { group: "Arms", sets: 4 }]),
  musclesTitle([{ group: "Chest", sets: 4 }, { group: "Arms", sets: 4 }, { group: "Back", sets: 4 }])],
  ["", "Chest led the way", "Chest and Arms led the way", "An all-round session"], "the muscles page's title");

// ─── The pages after Finish (utils/summaryPages.ts) ──────────────────────────
// What heads the first page follows the same rule as the celebration.
const noPrs = { ...plain, prs: [] };
eq(summaryHead(noPrs, true), { hero: { kind: "tick" }, title: "Nice work!", subtitle: "Push Day · your 47th workout" },
  "an everyday finish: the tick, which of your workouts");
eq(summaryHead(s, true), { hero: { kind: "trophy" }, title: "2 new PRs!", subtitle: "Barbell Bench Press · 100 kg, up from 97.5 kg" },
  "a weight PR: the trophy, every PR counted, the weight PR's line under it");
eq(summaryHead({ ...s, prs: [s.prs[1]] }, true), { hero: { kind: "medal" }, title: "New rep PR!", subtitle: "Pull-Up · 12 reps, up from 10" },
  "a rep PR alone: the medal");
eq(summaryHead({ ...s, prs: [s.prs[0]] }, true).title, "New PR!", "one PR: New PR!");
eq(summaryHead(milestone, true), { hero: { kind: "number", digits: "100", suffix: "th" }, title: "100 workouts!", subtitle: "Push Day · a milestone" },
  "a milestone: its number, over its PRs");
eq(summaryHead({ ...s, number: 22 }, true).hero.kind, "trophy", "a workout number that's no milestone: no number");
eq(summaryHead(done, true), { hero: { kind: "program" }, title: "Program complete!", subtitle: "Strength Block · all 8 weeks" },
  "a finished program: its mark, over everything");
eq(summaryHead({ ...done, number: 100 }, true).hero.kind, "program", "a finished program over a milestone, as its celebration");

eq([prLine({ kind: "weight", name: "Bench", kg: 100, prevKg: 97.5 }, true),
  prLine({ kind: "weight", name: "Assisted Pull-Up", kg: 10, prevKg: 15, assisted: true }, true),
  prLine({ kind: "weight", name: "Assisted Pull-Up", kg: 0, prevKg: 5, assisted: true }, true),
  prLine({ kind: "reps", name: "Pull-Up", kg: 0, reps: 12, prevReps: 10 }, true),
  prLine({ kind: "reps", name: "Lateral Raise", kg: 12, reps: 15, prevReps: 12 }, true),
  prLine({ kind: "reps", name: "Assisted Dip", kg: 20, reps: 10, prevReps: 8, assisted: true }, true),
  prLine({ kind: "reps", name: "Plank", kg: 0, reps: 90, prevReps: 60, hold: true }, true),
  prLine({ kind: "reps", name: "Pull-Up", kg: 0, reps: 12.5, prevReps: 12 }, true)],
[
  "Bench · 100 kg, up from 97.5 kg", "Assisted Pull-Up · 10 kg help, down from 15 kg", "Assisted Pull-Up · no help, down from 5 kg",
  "Pull-Up · 12 reps, up from 10", "Lateral Raise · 15 reps at 12 kg, up from 12", "Assisted Dip · 10 reps at 20 kg help, up from 8",
  "Plank · 90 s, up from 60 s", "Pull-Up · 12.5 reps, up from 12",
], "a PR in a line: weight, less help, reps (at a weight, with help), a hold, half a rep");
eq(prLine({ kind: "weight", name: "Bench", kg: 100, prevKg: 90 }, false), "Bench · 220.5 lbs, up from 198.4 lbs", "a PR in the viewer's unit");

eq([volumeBeat({ name: "Push Day", volumeChange: 6 }), volumeBeat({ name: "Push Day", volumeChange: 0 }),
  volumeBeat({ name: "Push Day", volumeChange: -4 }), volumeBeat({ name: "Push Day", volumeChange: null })],
  ["6% more volume than your last Push Day", null, null, null], "the volume chip: only when it beat the last time");

eq(topSetOf(s), { name: "Barbell Bench Press", set: { kg: 100, reps: 5 }, pr: true }, "the top set: the heaviest, a PR's trophy with it");
const lift = (name: string, best: StorySet | null, mark?: "pr" | "reps") => ({ name, sets: 1, best, ...(mark ? { mark } : {}) });
eq(topSetOf({ exercises: [lift("Weighted Plank", { kg: 200, reps: 60, hold: true }), lift("Back Squat", { kg: 140, reps: 5 })] })?.name,
  "Back Squat", "never a hold");
eq(topSetOf({ exercises: [lift("Assisted Pull-Up", { kg: 50, reps: 8, assisted: true }), lift("Curl", { kg: 20, reps: 10 })] }),
  { name: "Curl", set: { kg: 20, reps: 10 }, pr: false }, "never an assisted lift's help");
eq(topSetOf({ exercises: [lift("Bench A", { kg: 100, reps: 5 }), lift("Bench B", { kg: 100, reps: 8 })] })?.name, "Bench B",
  "one weight: the most reps");
eq(topSetOf({ exercises: [lift("Bench A", { kg: 100, reps: 5 }), lift("Bench B", { kg: 100.01, reps: 3 })] })?.name, "Bench A",
  "a weight within SAME_KG is the same weight (more reps wins, never a rounding)");
eq(topSetOf({ exercises: [lift("Pull-Up", { kg: null, reps: 12 }), lift("Stretch", null)] }), null, "nothing weighed: none");
eq(topSetOf({ exercises: [lift("Bench", { kg: 100, reps: 5 }, "reps")] })?.pr, false, "a rep PR is no trophy");

// This week: Monday first, the session's day ringed, what's to come dashed.
const wk = weekOf(
  [{ date: "2026-12-06" }, { date: "2026-12-07" }, { date: "2026-12-07" }, { date: "2026-12-09" }, { date: "2026-12-10" }, { date: "2026-12-14" }],
  "2026-12-10",
);
eq(wk.days.map(d => d.ymd), ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"],
  "this week: Monday to Sunday round a Thursday");
eq(wk.days.map(d => d.letter).join(""), "MTWTFSS", "its letters");
eq(wk.days.map(d => [d.trained, d.today, d.toCome]), [
  [true, false, false], [false, false, false], [true, false, false], [true, true, false],
  [false, false, true], [false, false, true], [false, false, true],
], "trained, the session's day and the days to come (never last week's or next week's)");
eq(wk.workouts, 4, "this week's workouts: two on one day are two");
eq([weekOf([], "2026-12-13").days[6].today, weekOf([], "2026-12-13").days.some(d => d.toCome)], [true, false],
  "a Sunday: the week's last day, none to come");
eq(weekOf([], "2026-12-07").days[0].today, true, "a Monday: the week's first day");
eq([weekOf([], "2027-01-01").days[0].ymd, weekOf([], "2027-01-01").days[6].ymd], ["2026-12-28", "2027-01-03"], "a week across the year");

// The records page's rows.
const rowOf = (r: SummaryRow) => [r.mark, r.name, r.detail, r.value, r.gain];
eq([rowOf(prRow({ kind: "weight", name: "Bench", kg: 100, prevKg: 97.5 }, true)),
  rowOf(prRow({ kind: "weight", name: "Assisted Pull-Up", kg: 10, prevKg: 15, assisted: true }, true)),
  rowOf(prRow({ kind: "weight", name: "Assisted Pull-Up", kg: 0, prevKg: 5, assisted: true }, true)),
  rowOf(prRow({ kind: "reps", name: "Pull-Up", kg: 0, reps: 12, prevReps: 10 }, true)),
  rowOf(prRow({ kind: "reps", name: "Dips", kg: 20, reps: 8, prevReps: 6 }, true)),
  rowOf(prRow({ kind: "reps", name: "Assisted Dip", kg: 20, reps: 10, prevReps: 8, assisted: true }, true)),
  rowOf(prRow({ kind: "reps", name: "Plank", kg: 0, reps: 90, prevReps: 60, hold: true }, true))],
[
  ["trophy", "Bench", "Heaviest weight", "100 kg", "▲ 2.5 kg"],
  ["trophy", "Assisted Pull-Up", "Least help", "10 kg", "5 kg less"],
  ["trophy", "Assisted Pull-Up", "Least help", "None", "5 kg less"],
  ["medal", "Pull-Up", "Rep PR", "12 reps", "up from 10"],
  ["medal", "Dips", "Rep PR at 20 kg", "8 reps", "up from 6"],
  ["medal", "Assisted Dip", "Rep PR at 20 kg help", "10 reps", "up from 8"],
  ["medal", "Plank", "Longest hold", "90 s", "up from 60 s"],
], "a PR's row: the trophy for weight (less help on an assisted lift), the medal for reps and holds");
eq([rowOf(recordRow({ kind: "bestSetVolume", name: "Bench", kg: 500, prevKg: 487.5, set: { kg: 100, reps: 5 } }, true)),
  rowOf(recordRow({ kind: "oneRepMax", name: "Bench", kg: 116.7, prevKg: 113.7 }, true))],
[["best", "Bench", "Best set", "100 kg × 5", "▲ 12.5 kg"], ["best", "Bench", "Estimated 1RM", "117 kg", "▲ 3 kg"]],
"another best's row: its set or its 1RM (an estimate, so whole), what it beat by");
eq([rowOf(firstRow({ name: "Lateral Raise", best: { kg: 12, reps: 12 } }, true)), rowOf(firstRow({ name: "Stretch", best: null }, true))],
  [["first", "Lateral Raise", "First time logged", "12 kg × 12", "Your starting point"],
    ["first", "Stretch", "First time logged", "Done", "Your starting point"]], "a first's row");
eq([recordsLine(s), recordsLine({ prs: [], records: s.records }), recordsLine({ prs: [], records: [] })],
  ["Your best ever on these", "Your best yet on these", "Your starting points"], "the records page's line");

eq([exercisesLine({ sets: 18, volumeKg: 6780 }, "6,780 kg"), exercisesLine({ sets: 1, volumeKg: 0 }, "0 kg")],
  ["18 working sets · 6,780 kg", "1 working set"], "the exercises page's line: no volume when nothing was weighed");
eq([exerciseLine({ sets: 3, best: { kg: 100, reps: 6 } }, true), exerciseLine({ sets: 1, best: null }, true),
  exerciseLine({ sets: 2, best: { kg: null, reps: 60, hold: true } }, true)],
  ["3 sets · best 100 kg × 6", "1 set", "2 sets · best 60 s"], "an exercise's line");
eq([restedLine({ muscles: [{ group: "Chest", sets: 4 }, { group: "Shoulders", sets: 3 }, { group: "Arms", sets: 2 }] }),
  restedLine({ muscles: RADAR_GROUPS.filter(g => g !== "Core").map(group => ({ group, sets: 2 })) }),
  restedLine({ muscles: RADAR_GROUPS.map(group => ({ group, sets: 2 })) }), restedLine({ muscles: [] })],
  ["Rested today: Back, Legs and Core", "Rested today: Core", null, null],
  "what was rested: none when everything was trained, or nothing the radar draws");

// ─── Which celebration plays ─────────────────────────────────────────────────
const moment = (over: Partial<ReturnType<typeof storyMoment>> = {}) =>
  ({ programDone: false, milestone: false, weightPr: false, repPr: false, ...over });
eq(storyMoment(s), { programDone: false, milestone: false, weightPr: true, repPr: true }, "the moment, from the story");
eq(storyMoment(done).programDone && storyMoment(milestone).milestone, true, "a finished program, a milestone");
eq(celebrationFor(moment({ programDone: true, weightPr: true }), null, 0.5), { kind: "fireworks" }, "a finished program: fireworks, over a PR");
eq(celebrationFor(moment({ milestone: true, repPr: true }), null, 0.5), { kind: "fireworks" }, "a milestone: fireworks");
eq(celebrationFor(moment({ weightPr: true, repPr: true }), null, 0.5), { kind: "gold", mark: "trophy" }, "a weight PR: gold, the trophy");
eq(celebrationFor(moment({ repPr: true }), null, 0.5), { kind: "gold", mark: "medal" }, "a rep PR alone: gold, the medal");
const everyday = (last: CelebrationKind | null) =>
  [0, 0.2, 0.4, 0.6, 0.8, 0.999, 1].map(r => celebrationFor(moment(), last, r).kind);
eq(new Set(everyday(null)), new Set(EVERYDAY), "anything else: one of the four");
eq(EVERYDAY.includes("cannons"), false, "never the cannons after a workout (the app tour's alone)");
eq(new Set(everyday(null)).size, 4, "each of the four can play");
for (const last of EVERYDAY) eq(everyday(last).includes(last), false, `never ${last} twice in a row`);
eq(everyday("fireworks").length === 7 && everyday("fireworks").every(isEveryday), true, "after a big one, any of the four");
eq([isEveryday("gold"), isEveryday("fireworks"), isEveryday("ripple")], [false, false, true], "gold and fireworks are never everyday");

// ─── Shared from the pages after Finish (utils/sharedWorkoutNotice.ts) ───────
// Share closes the pages as Done does (user request, 2026-12-10), so Home,
// where they land, says where it went, with Undo.
eq(sharedWorkoutLine(["Push Crew"]), "Shared to Push Crew", "shared to one group: its name");
eq(sharedWorkoutLine(["Push Crew", "Legs Club", "5am"]), "Shared to 3 groups", "shared to several: how many");
eq(takeSharedWorkout(), null, "nothing shared: Home says nothing");
const notice = { owner: "u1", ids: ["s1", "s2"], message: "Shared to 2 groups" };
noteSharedWorkout(notice);
eq(takeSharedWorkout(), notice, "shared: Home takes where it went, its rows for Undo");
eq(takeSharedWorkout(), null, "...once: coming back to Home later doesn't say it again");

// Share to Group's sheet went as it opened and its button did nothing from
// then on (user report, 2026-12-16): drawn only as `visible` changed, it was
// taken away by a setDrawn(false) React still had waiting. So anything kept
// drawn while it goes away reads its prop on every render, and goes only once
// its way out has finished.
declare const __dirname: string;
// eslint-disable-next-line @typescript-eslint/no-require-imports -- an `import` would need @types/node
const fs = require("node:fs") as {
  readdirSync(dir: string, opts: { recursive: true }): string[];
  readFileSync(file: string, enc: "utf8"): string;
};
const COMPONENTS = `${__dirname}/../components`;
const kept: string[] = [];
for (const file of fs.readdirSync(COMPONENTS, { recursive: true }).filter(f => f.endsWith(".tsx"))) {
  const source = fs.readFileSync(`${COMPONENTS}/${file}`, "utf8");
  const state = /const \[(drawn|mounted), (set(?:Drawn|Mounted))\] = useState\((visible|open)\);/.exec(source);
  if (!state) continue;
  const [, name, set, prop] = state;
  kept.push(file.replace(/\\/g, "/"));
  eq(source.includes(`if (${prop} && !${name}) ${set}(true);`), true, `${file}: drawn whenever it's open, read on every render`);
  eq(source.includes(`start(() => ${set}(false))`), false, `${file}: goes only once its way out has finished`);
}
eq(kept.includes("story/ShareToGroupSheet.tsx"), true, "Share to Group's sheet is one of them");

// The buttons under those pages are glass (user request, 2026-12-16), which
// iOS draws wrongly under any opacity above it. So the pages fade a layer at a
// time, and every view the buttons' row sits in stays whole: the views still
// open where it's drawn, read off the source.
const openAround = (file: string, from: string, mark: string): string[] => {
  const source = fs.readFileSync(`${COMPONENTS}/${file}`, "utf8").replace(/=>/g, "  ").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  const start = source.indexOf(from);
  const end = source.indexOf(mark, start);
  if (start < 0 || end < 0) throw new Error(`${file}: no ${mark} after ${from}`);
  const open: string[] = [];
  for (const [tag] of source.slice(start, end).matchAll(/<\/?[A-Z][\w.]*[^<>]*>/g)) {
    if (tag.startsWith("</")) open.pop();
    else if (!tag.endsWith("/>")) open.push(tag);
  }
  return open;
};
const overButtons = [
  ...openAround("WorkoutSummarySheet.tsx", "<Modal", "<WorkoutSummaryPages"),
  ...openAround("summary/WorkoutSummaryPages.tsx", "<View style={styles.root}>", "{footer}"),
];
eq(overButtons.length, 4, "the buttons sit in the sheet, its rise, the pages and their foot");
eq(overButtons.filter(tag => /opacity/i.test(tag)), [], "nothing the glass buttons sit in fades");

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  throw new Error("workout story invariants violated");
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ a workout's story is told, shared and celebrated as it should be");
