// scripts/verify-saved-workouts.ts
//
// Custom workouts kept to do again, or to build a program from (user request,
// 2026-11-21; utils/savedWorkouts.ts):
//
//   1. What's kept of a session: its exercises, each set row by kind, holds,
//      supersets and rest; nothing typed or ticked.
//   2. Used, it's copied: fresh ids, each superset its own.
//   3. One of each name: Replace or Keep Both ("Arms 2"); five kept, and a
//      sixth needs room made first (more after a merge, more to go).
//   4. What the sheets say of it: when it was last done, its sets in words.
//   5. Saved as it is: Save Workout isn't offered again till it changes.
//   6. Renamed, it keeps its sessions (CompletedWorkout.savedId).
//
// The program builder's From Saved Workouts (and From Other Programs):
// scripts/verify-reuse-days.ts. The backup and the two-phone merge of them:
// scripts/verify-db.ts (16), verify-sync-merge.ts (15b), verify-two-phones.ts.
//
// Run:  npx tsx scripts/verify-saved-workouts.ts

import type { CompletedWorkout, Exercise, SavedWorkout } from "../constants/programs";
import {
  SAVED_WORKOUTS_MAX, freeName, isSavedAsIs, lastDoneOn, newestFirst, roomNeeded,
  sameExercises, sameWorkoutName, savedExercises, savedNamed, savedSummary, setsInWords, withFreshIds,
} from "../utils/savedWorkouts";
import { customDayKeyer } from "../utils/programDays";
import { customWorkoutDays } from "../utils/progressStats";
import { buildPrevSetsLookup, prevDayScopeFor, prevFromName } from "../utils/workout";

declare const process: { exitCode?: number };

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

const saved = (id: string, name: string, exercises: Exercise[] = [], createdAt = "2026-11-20T08:00:00.000Z"): SavedWorkout =>
  ({ id, name, exercises, createdAt, updatedAt: createdAt });

// ─── 1. What's kept of a session ─────────────────────────────────────────────

const session = [
  { id: "session_1", name: "Bench Press", restSeconds: 120 },
  { id: "session_2", name: "Cable Fly", supersetId: "ss_x", restSeconds: 60 },
  { id: "session_3", name: "Band Pull-Apart", customId: "cx_band", supersetId: "ss_x", restSeconds: 60 },
  { id: "session_4", name: "Plank" },
  { id: "session_5", name: "Dips", supersetId: "ss_alone" },
];
const rows: Record<string, { warmup: number; working: number }> = {
  session_1: { warmup: 1, working: 3 }, session_2: { warmup: 0, working: 2 }, session_3: { warmup: 0, working: 2 },
  session_4: { warmup: 0, working: 1 }, session_5: { warmup: 0, working: 3 },
};
const kept = savedExercises(session, id => rows[id], new Set(["session_4"]));
eq(kept.map(e => e.name), ["Bench Press", "Cable Fly", "Band Pull-Apart", "Plank", "Dips"], "kept: every exercise, in the session's order");
eq(kept[0].sets, [{ type: "warmup" }, { type: "working" }, { type: "working" }, { type: "working" }], "kept: each set row by its kind, and no numbers");
eq([kept[1].supersetId, kept[2].supersetId], ["ss_x", "ss_x"], "kept: a superset stays one");
eq(kept[4].supersetId, undefined, "kept: an id with no partner beside it goes (cleanSupersets)");
eq([kept[3].isIsometric, kept[0].isIsometric], [true, undefined], "kept: a hold stays a hold, and only it");
eq([kept[0].restSeconds, kept[3].restSeconds], [120, undefined], "kept: its rest, where it had one");
eq(kept[2].customId, "cx_band", "kept: which custom exercise it is");
eq(kept.map(e => e.id), ["sw_1", "sw_2", "sw_3", "sw_4", "sw_5"], "kept: its own ids, by place");

// ─── 2. Used, it's copied ────────────────────────────────────────────────────

const copy = withFreshIds(kept, "session_99");
eq(copy.map(e => e.id), ["session_99_1", "session_99_2", "session_99_3", "session_99_4", "session_99_5"], "copy: fresh ids");
eq([copy[1].supersetId, copy[2].supersetId], ["session_99_ss1", "session_99_ss1"], "copy: its superset its own, still one");
const again = withFreshIds(kept, "pex_2");
eq(again[1].supersetId !== copy[1].supersetId, true, "copy: two copies never share a superset");
eq(sameExercises(copy, kept), true, "copy: still the same workout");
eq(kept[0].id, "sw_1", "copy: the saved one untouched");

// ─── 3. Names and the limit ──────────────────────────────────────────────────

const list = [saved("a", "Push A"), saved("b", "Arms"), saved("c", "Arms 2")];
eq(sameWorkoutName(" push a ", "Push A"), true, "names: one name however it's typed");
eq(sameWorkoutName("Custom WorkoutLegs", "Legs"), true, "names: a glued name reads as it shows");
eq(savedNamed(list, "arms")?.id, "b", "names: the one kept under a name");
eq(savedNamed(list, "Arms", "b"), undefined, "names: ...other than itself (a rename to its own name)");
eq(freeName(list, "Legs"), "Legs", "Keep Both: a name not kept stays");
eq(freeName(list, "Arms"), "Arms 3", "Keep Both: the first number free");
eq(freeName([], "  "), "Custom Workout", "Keep Both: a blank name is a Custom Workout");
eq(SAVED_WORKOUTS_MAX, 5, "limit: five kept (user decision, 2026-11-21)");
eq([roomNeeded(0), roomNeeded(4), roomNeeded(5), roomNeeded(7)], [0, 0, 1, 3], "limit: none to make below five, one at five, more after a merge");

// ─── 4. What the sheets say ──────────────────────────────────────────────────

const history = [
  { id: "w1", date: "2026-11-17", workoutName: "Push A", programId: "" },
  { id: "w2", date: "2026-11-19", workoutName: "push a", programId: "P", dayId: "d0" },
  { id: "w3", date: "2026-11-20", workoutName: "Legs", programId: "" },
] as CompletedWorkout[];
eq(lastDoneOn(saved("a", "Push A"), history), "2026-11-19", "last done: the newest session of its name, a program day's of it too");
eq(lastDoneOn(saved("z", "Arms"), history), null, "last done: never");
eq([setsInWords({ sets: [{ type: "working" }] }), setsInWords({ sets: [{ type: "warmup" }, { type: "working" }, { type: "working" }] })],
  ["1 set", "1 warm-up, 2 sets"], "sets in words");
const sixOf = saved("a", "Push A", Array.from({ length: 6 }, (_, i) => ({ id: `e${i}`, name: `E${i}`, sets: [] })));
eq(savedSummary(sixOf, history, "2026-11-21"), "6 exercises · Last done Thu 19 Nov", "line: its exercises and when it was last done");
eq(savedSummary(sixOf, history, "2026-11-20"), "6 exercises · Last done yesterday", "line: yesterday");
eq(savedSummary(sixOf, history, "2026-11-19"), "6 exercises · Last done today", "line: today");
eq(savedSummary(sixOf, history, "2027-01-05"), "6 exercises · Last done Thu 19 Nov 2026", "line: the year, once it's another");
eq(savedSummary(saved("z", "Arms", [{ id: "e", name: "Curl", sets: [] }]), history, "2026-11-21"), "1 exercise · Not done yet", "line: never done");
eq(newestFirst([saved("old", "A", [], "2026-11-01T00:00:00.000Z"), saved("new", "B", [], "2026-11-09T00:00:00.000Z")]).map(s => s.id),
  ["new", "old"], "listed newest first");

// ─── 5. Saved as it is: Save Workout isn't offered ───────────────────────────
// Saved once, or begun from a saved one, a custom workout isn't offered Save
// again, on the + or the finish summary, till something changes (user report,
// 2026-11-21: saved before training, it offered Save again when finished).

const pushA = saved("a", "Push A", kept);
const asSaved = { name: "Push A", exercises: kept, savedId: "a" };
eq(isSavedAsIs(asSaved, [pushA]), true, "as saved: begun from it, or saved since, nothing changed");
eq(isSavedAsIs({ ...asSaved, name: " push a " }, [pushA]), true, "as saved: its name however it's typed");
eq(isSavedAsIs({ name: "", exercises: [], savedId: "c" }, [saved("c", "Custom Workout")]), true, "as saved: a blank name is a Custom Workout");
eq(isSavedAsIs({ ...asSaved, exercises: kept.slice(1) }, [pushA]), false, "changed: an exercise taken off");
eq(isSavedAsIs({ ...asSaved, exercises: kept.map((e, i) => (i === 0 ? { ...e, name: "Incline Press" } : e)) }, [pushA]), false, "changed: one swapped");
eq(isSavedAsIs({ ...asSaved, exercises: kept.map((e, i) => (i === 0 ? { ...e, sets: [...e.sets, { type: "working" as const }] } : e)) }, [pushA]), false,
  "changed: a set added");
eq(isSavedAsIs({ ...asSaved, name: "Push B" }, [pushA]), false, "changed: renamed");
// A drop set is kept where it stands (utils/setMarks.ts): one in a straight
// set's place is a change, and one kept as it was isn't.
{
  const withDrop = kept.map((e, i) => (i === 0 ? { ...e, sets: [...e.sets, { type: "working" as const, drop: true as const }] } : e));
  const dropSaved = { ...pushA, exercises: withDrop };
  eq(isSavedAsIs({ ...asSaved, exercises: withDrop }, [dropSaved]), true, "as saved: its drop set where it was");
  eq(isSavedAsIs({ ...asSaved, exercises: kept.map((e, i) => (i === 0 ? { ...e, sets: [...e.sets, { type: "working" as const }] } : e)) }, [dropSaved]), false,
    "changed: a straight set where its drop set was");
}
eq(isSavedAsIs({ ...asSaved, savedId: undefined }, [pushA]), false, "never saved: offered");
eq(isSavedAsIs(asSaved, []), false, "its saved one deleted since: offered");

// ─── 6. Renamed, it keeps its sessions ───────────────────────────────────────
// A session records the saved workout it was begun from or saved as
// (CompletedWorkout.savedId; user request, 2026-11-22): renamed, a saved
// workout split from its sessions on Progress and read "Not done yet".

{
  const done = (id: string, date: string, workoutName: string, savedId?: string, over: Partial<CompletedWorkout> = {}): CompletedWorkout => ({
    id, date, completedAt: `${date}T08:00:00.000Z`, workoutName, durationSeconds: 1800, programId: "",
    exercises: [{ name: "Bench Press", notes: "", sets: [{ type: "working", weight: "80", reps: "8", done: true }] }],
    ...(savedId ? { savedId } : {}), ...over,
  });
  const renamed = saved("a", "Push Day");
  const sessions = [
    done("s1", "2026-11-02", "Push A"),             // before it was saved
    done("s2", "2026-11-05", "Push A", "a"),        // saved as it, from its summary
    done("s3", "2026-11-09", "Push A", "a"),        // begun from it
    done("s4", "2026-11-12", "Push Day", "b"),      // another saved one, of its new name
    done("s5", "2026-11-14", "Legs"),
  ];
  eq(lastDoneOn(renamed, sessions), "2026-11-09", "renamed: Last done is its own sessions', by id, whatever they were called");
  eq(lastDoneOn(saved("a", "Push Day"), sessions.slice(0, 1)), null, "renamed: a free one of its old name, with nothing of it done under that name, isn't it");
  eq(lastDoneOn(saved("c", "Push A"), [sessions[0]]), "2026-11-02", "never begun from: a free session of its name counts, as it did");
  eq(lastDoneOn(saved("a", "Push Day"), [sessions[0], sessions[1]]), "2026-11-05", "renamed: a free one of a name it was done under counts (done before it was saved)");

  const keyOf = customDayKeyer(sessions);
  eq([keyOf(sessions[1]), keyOf(sessions[2])], ["saved:a", "saved:a"], "one day: its sessions by its id");
  eq(keyOf(sessions[0]), "saved:a", "one day: a free one of a name it was done under joins it");
  eq(keyOf(sessions[3]), "saved:b", "one day: another saved one's is its own");
  eq(keyOf(sessions[4]), "|name:legs", "one day: a free one of no saved workout's name keeps its own");
  const twoOfName = customDayKeyer([...sessions, done("s6", "2026-11-15", "Push A", "z")]);
  eq(twoOfName(sessions[0]), "|name:push a", "one day: a name two saved ones were done under says nothing");
  const deletedProgram = done("s7", "2026-11-03", "Push A", undefined, { programId: "gone", programName: "Old PPL" });
  eq(keyOf(deletedProgram).startsWith("name:old ppl|"), true, "one day: a deleted program's day never joins one");
  const days = customWorkoutDays([...sessions, done("s8", "2026-11-16", "Push Day", "a")], [], customDayKeyer([...sessions, done("s8", "2026-11-16", "Push Day", "a")]));
  const theirs = days.find(d => d.custom?.sessionIds.has("s2"));
  eq([theirs?.label, [...(theirs?.custom?.sessionIds ?? [])].sort()], ["Push Day", ["s1", "s2", "s3", "s8"]],
    "Progress: one day of Custom workouts for it, named as it was done last, every session of it on it");

  // Last time's numbers: begun again under its new name, its sessions by id.
  const lastTime = buildPrevSetsLookup(sessions, "2026-11-20", prevDayScopeFor({ name: "Push Day", programId: "", savedId: "a" }));
  eq(lastTime({ name: "Bench Press" })?.working, ["80×8"], "last time: its sessions under its old name");
  eq(lastTime({ name: "Bench Press" })?.from, undefined, "last time: its own, though another saved one's of its name is newer");
  // Another saved one's is never its own, though it has the name: only with
  // none of its own does it read it, as another workout's (user request,
  // 2026-11-25: a lift's last time anywhere, saying where).
  const notMine = buildPrevSetsLookup([sessions[3]], "2026-11-20", prevDayScopeFor({ name: "Push Day", programId: "", savedId: "a" }));
  const borrowed = notMine({ name: "Bench Press" });
  eq([borrowed?.working, borrowed?.from?.id], [["80×8"], "s4"], "last time: another saved one's only with none of its own, saying which");
  eq(borrowed?.from && prevFromName(borrowed.from, [], { programId: "", name: "Push Day" }), "another Push Day",
    "last time: ...named as another Push Day's");
}

if (failures.length) {
  console.log(failures.join("\n"));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exitCode = 1;
} else {
  console.log(`verify-saved-workouts: all ${passed} checks passed`);
}
