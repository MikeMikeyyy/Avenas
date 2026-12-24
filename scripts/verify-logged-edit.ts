// A logged workout edited on its page (utils/loggedEdit.ts; user request,
// 2026-12-20: ··· on each card, the Workout tab's sheet, where a set can be
// taken out of anywhere and rated): its cards and rows each given an id for as
// long as the page is open, what's changed made to the one it was made on, the
// page asking before it's left only when something has changed, and what its
// tick saves. A tap on a set's number, on the card or in the sheet, changes
// its kind where it stands, on Log Workout too, whose placeholders then read
// the program's set of the kind and number it is (2026-12-23).
//
// Run:  npx tsx scripts/verify-logged-edit.ts
// Exits non-zero if any assertion fails.

import type { CompletedExercise, CompletedSet, CompletedWorkout, Exercise } from "../constants/programs";
import { swapInLog } from "../utils/exerciseSwap";
import { logExercisesFor, logSetKeys, logTargetsOf, loggedExercises, withLogSetAdded, withLogSetIds, withLogSetRated, withLogSetTapped, withoutLogSet } from "../utils/logWorkout";
import { finishedSessionPrevNotes } from "../utils/workout";
import {
  addedExercise, editChanged, forHistory, inUnit, openExercises, savedEdit, withHoldSwitched, withSetAdded, withSetTapped, withoutSetId,
  type OpenExercise, type OpenSet,
} from "../utils/loggedEdit";
import { effortPickOf, isFailureSet, setLabels, withEffort, withKind } from "../utils/setMarks";
import { joinSuperset, leaveSuperset, moveKeepingSupersets } from "../utils/supersets";
import { formatWeightForDisplay, typedNumber } from "../utils/units";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

const set = (type: CompletedSet["type"], weight: string, reps: string, more: Partial<CompletedSet> = {}): CompletedSet =>
  ({ type, weight, reps, done: true, ...more });

/** Upper, as it was logged: a warm-up, rated sets and a drop set to failure,
 *  a swap, a custom exercise, a hold, and weights pounds don't come out even
 *  in. */
const LOGGED: CompletedExercise[] = [
  {
    name: "Bench Press", programExerciseId: "a_bench", notes: "Pause at the bottom",
    sets: [set("warmup", "40", "10"), set("working", "80", "8", { rpe: 8 }), set("working", "82.5", "6.5"), set("working", "60", "12", { drop: true, failure: true })],
  },
  { name: "Seated Cable Row", programExerciseId: "a_row", swappedFrom: "Barbell Row", notes: "", sets: [set("working", "61.23", "10"), set("working", "", "9")] },
  { name: "My Curl", customId: "custom_1", notes: "", sets: [set("working", "0", "12"), set("working", "", "", { done: false })] },
  { name: "Plank", isIsometric: true, notes: "", sets: [set("working", "", "60")] },
];

/** Ids in turn, so each line can say which is which. */
const counted = () => { let n = 0; return () => `r${++n}`; };
const open = () => openExercises(LOGGED, counted());
/** A list of sets as "W 40x10, 1 80x8@8, D 60x12F", its empties "-". */
const show = (sets: readonly CompletedSet[]) => {
  const labels = setLabels(sets);
  return sets.map((s, i) => `${labels[i]} ${s.weight || "-"}x${s.reps || "-"}${s.failure ? "F" : s.rpe ? `@${s.rpe}` : ""}${s.done ? "" : " (not done)"}`).join(", ");
};
/** Every key and id, for telling whether one is there twice, or got saved. */
const idsOf = (list: readonly OpenExercise[]) => list.flatMap(ex => [ex.key, ...ex.sets.map(s => s.id)]);
const change = (list: readonly OpenExercise[], at: number, make: (ex: OpenExercise) => OpenExercise) => list.map((ex, i) => (i === at ? make(ex) : ex));
const changeSet = (ex: OpenExercise, id: string, make: (s: OpenSet) => OpenSet): OpenExercise => ({ ...ex, sets: ex.sets.map(s => (s.id === id ? make(s) : s)) });
/** The edit saved, as the history has it. */
const saved = (edited: readonly OpenExercise[], opened: readonly OpenExercise[], isKg = true) => forHistory(savedEdit(edited, opened, isKg));

// ─── Opened, and put back as it was ─────────────────────────────────────────
{
  const opened = open();
  const ids = idsOf(opened);
  eq(new Set(ids).size, ids.length, "opened: every card and row its own id");
  eq(forHistory(opened), LOGGED, "opened and put back: nothing changed, no ids left in it");
  const real = idsOf(openExercises(LOGGED)).concat(idsOf(openExercises(LOGGED)));
  eq(new Set(real).size, real.length, "opened twice: no id is ever given again");

  for (const isKg of [true, false]) {
    const unit = isKg ? "kg" : "lb";
    const shown = inUnit(opened, isKg);
    eq(idsOf(shown), ids, `in ${unit}: the same ids`);
    eq(editChanged(shown, opened, isKg), false, `in ${unit}: an edit only opened has changed nothing`);
    eq(saved(shown, opened, isKg), LOGGED, `in ${unit}: saved untouched, every weight is exactly as it was`);
  }
  eq(inUnit(opened, false)[0].sets.map(s => s.weight), ["88.2", "176.4", "181.9", "132.3"], "in lb: read in pounds");
}

// ─── A set added where the Workout tab adds it ──────────────────────────────
{
  const sets = open()[0].sets;
  eq(show(withSetAdded(sets, "working", "new")), "W 40x10, 1 80x8@8, 2 82.5x6.5, D 60x12F, 3 -x- (not done)", "+ Working: at the end, after the drop set");
  eq(show(withSetAdded(sets, "drop", "new")), "W 40x10, 1 80x8@8, 2 82.5x6.5, D 60x12F, D -x- (not done)", "+ Drop Set: at the end, with its mark");
  eq(show(withSetAdded(sets, "warmup", "new")), "W 40x10, W -x- (not done), 1 80x8@8, 2 82.5x6.5, D 60x12F", "+ Warm-up: after the warm-ups");
  eq(withSetAdded(sets, "warmup", "new")[1], { id: "new", type: "warmup", weight: "", reps: "", done: false }, "+ Warm-up: an empty one, with the id it was given");
  const none = sets.slice(1);
  eq(show(withSetAdded(none, "warmup", "new")), "W -x- (not done), 1 80x8@8, 2 82.5x6.5, D 60x12F", "+ Warm-up with none: first");
  const lower = sets.map((s, i) => (i === 2 ? withKind(s, "warmup") : s));
  eq(show(withSetAdded(lower, "warmup", "new")), "W 40x10, 1 80x8@8, W 82.5x6.5, W -x- (not done), D 60x12F", "+ Warm-up with one made further down: after the last of them");
  eq(show(withSetAdded(sets.slice(0, 1), "warmup", "new")), "W 40x10, W -x- (not done)", "+ Warm-up with nothing else: last");
  eq(show(sets), "W 40x10, 1 80x8@8, 2 82.5x6.5, D 60x12F", "adding leaves the list it was given alone");
}

// ─── Taken out of anywhere, and the others keep theirs ──────────────────────
{
  const sets = open()[0].sets;
  const without = (i: number) => withoutSetId(sets, sets[i].id);
  eq(show(without(0)), "1 80x8@8, 2 82.5x6.5, D 60x12F", "− on the warm-up");
  eq(show(without(1)), "W 40x10, 1 82.5x6.5, D 60x12F", "− on set 1: set 2 is numbered 1, its numbers its own");
  eq(show(without(3)), "W 40x10, 1 80x8@8, 2 82.5x6.5", "− on the drop set");
  eq(without(1).map(s => s.id), [sets[0].id, sets[2].id, sets[3].id], "− keeps every other row's id");
  eq(withoutSetId(sets, "gone").length, sets.length, "− on one gone already: nothing");
  const only = open()[3].sets;
  eq(show(withoutSetId(only, only[0].id)), "1 -x60", "an exercise keeps its only set");
}

// ─── Rated from the sheet ───────────────────────────────────────────────────
{
  const opened = open();
  const start = inUnit(opened, true);
  const second = start[0].sets[2].id;
  const rate = (list: readonly OpenExercise[], id: string, pick: Parameters<typeof withEffort>[1]) => change(list, 0, ex => changeSet(ex, id, s => withEffort(s, pick)));

  const nine = rate(start, second, { rpe: 9 });
  eq(show(saved(nine, opened)[0].sets), "W 40x10, 1 80x8@8, 2 82.5x6.5@9, D 60x12F", "rated 9: that set alone");
  eq(editChanged(nine, opened, true), true, "rated: a change");
  eq(show(saved(rate(nine, second, { failure: true }), opened)[0].sets), "W 40x10, 1 80x8@8, 2 82.5x6.5F, D 60x12F", "then to failure: the 9 goes");
  eq(editChanged(rate(nine, second, null), opened, true), false, "cleared again: no change");

  const first = start[0].sets[1].id;
  eq(editChanged(rate(start, first, { rpe: 8 }), opened, true), false, "rated 8, as it was already: no change");
  eq(effortPickOf(rate(start, first, null)[0].sets[1]), null, "cleared: nothing on it");
  const drop = start[0].sets[3].id;
  eq(show(saved(rate(start, drop, null), opened)[0].sets), "W 40x10, 1 80x8@8, 2 82.5x6.5, D 60x12", "the drop set's cleared: a drop set still");

  // A tap on its number, on the card or in the sheet: a warm-up is never rated.
  const tap = (list: readonly OpenExercise[], id: string, drops = true) => change(list, 0, ex => ({ ...ex, sets: withSetTapped(ex.sets, id, { drops, hold: !!ex.isIsometric }) }));
  const tapped = tap(start, first);
  eq(show(saved(tapped, opened)[0].sets), "W 40x10, W 80x8, 1 82.5x6.5, D 60x12F", "set 1 made a warm-up: its 8 goes with it");
  eq(show(saved(tap(tapped, first), opened)[0].sets), "W 40x10, 1 80x8, 2 82.5x6.5, D 60x12F",
    "tapped again: set 1, its numbers kept and unrated, as nothing before it is a set to drop from");
  const w2 = tap(start, second);
  eq(show(saved(w2, opened)[0].sets), "W 40x10, 1 80x8@8, W 82.5x6.5, D 60x12F", "set 2 made a warm-up where it stands");
  eq(show(saved(tap(w2, second), opened)[0].sets), "W 40x10, 1 80x8@8, D 82.5x6.5, D 60x12F", "tapped again: a drop set from set 1");
  eq(show(saved(tap(tap(w2, second), second), opened)[0].sets), "W 40x10, 1 80x8@8, 2 82.5x6.5, D 60x12F", "and again: set 2, as it was");
  eq(show(saved(tap(w2, second, false), opened)[0].sets), "W 40x10, 1 80x8@8, 2 82.5x6.5, D 60x12F", "Drop Sets off: straight back to set 2");
  eq(editChanged(tap(tap(tap(start, start[0].sets[0].id), start[0].sets[0].id), start[0].sets[0].id), opened, true), true,
    "the warm-up tapped three times, W → 1 → W → 1, ends a straight set: a change to save");
  const onlyStraight = tap(tapped, start[0].sets[2].id);
  eq(show(saved(onlyStraight, opened)[0].sets), "W 40x10, W 80x8, 1 82.5x6.5, D 60x12F", "the last straight set keeps its number: its drop set drops from it");
  eq(tap(start, "nobody")[0].sets, start[0].sets, "a set no one has: nothing changes");
  eq(saved(tapped, opened)[0].sets.some(s => "id" in s), false, "tapped and saved: no page id reaches the history");
}

// ─── Timed Hold ─────────────────────────────────────────────────────────────
{
  const opened = open();
  const start = inUnit(opened, true);
  const on = change(start, 0, withHoldSwitched);
  eq([on[0].isIsometric, editChanged(on, opened, true)], [true, true], "Timed Hold on: a hold, and a change");
  const back = change(on, 0, withHoldSwitched);
  eq(["isIsometric" in back[0], editChanged(back, opened, true)], [false, false], "and off again: as it was saved, no change");
  const plank = change(start, 3, withHoldSwitched);
  eq("isIsometric" in saved(plank, opened)[3], false, "a hold switched off: saved with no mark of one");
}

// ─── Exercises added, moved, supersetted and removed ────────────────────────
{
  const opened = open();
  const start = inUnit(opened, true);
  const dip = addedExercise("Dip", undefined, () => "dip");
  eq(dip, { key: "dip", name: "Dip", sets: [{ id: "dip", type: "working", weight: "", reps: "", done: false }], notes: "" }, "added: one working set to fill in");
  eq(addedExercise("My Curl", "custom_1").customId, "custom_1", "added: a custom one is that one");
  const added = addedExercise("Dip");
  eq(new Set([added.key, added.sets[0].id, ...idsOf(openExercises(LOGGED))]).size, 2 + idsOf(opened).length, "added: ids nothing else has");
  eq(saved([...start, dip], opened)[4], { name: "Dip", sets: [{ type: "working", weight: "", reps: "", done: false }], notes: "" }, "added and left empty: not done, so nothing counts it");

  const names = (list: readonly { name: string; supersetId?: string }[]) => list.map(ex => (ex.supersetId ? `${ex.name}*` : ex.name)).join(", ");
  const paired = joinSuperset(start, 1, 2);
  eq(names(saved(paired, opened)), "Bench Press, Seated Cable Row*, My Curl*, Plank", "Superset With: kept as a pair");
  eq(names(saved(leaveSuperset(paired, 1), opened)), "Bench Press, Seated Cable Row, My Curl, Plank", "Remove from Superset: no pair");
  eq(names(saved(paired.filter(ex => ex.name !== "My Curl"), opened)), "Bench Press, Seated Cable Row, Plank", "its partner removed: one left alone is in no superset");
  const moved = moveKeepingSupersets(paired, 0, 3);
  eq(names(saved(moved, opened)), "Seated Cable Row*, My Curl*, Plank, Bench Press", "moved: last, the pair still a pair");
  eq(saved(moved, opened)[3], LOGGED[0], "moved: every set, mark and note its own");
  eq(editChanged(moveKeepingSupersets(start, 0, 3), opened, true), true, "moved: a change");
  eq(editChanged(moveKeepingSupersets(moveKeepingSupersets(start, 0, 3), 3, 0), opened, true), false, "and back: none");
}

// ─── What the tick saves of what was typed ──────────────────────────────────
{
  const opened = open();
  const type = (list: readonly OpenExercise[], at: number, id: string, weight: string, reps: string) =>
    change(list, at, ex => changeSet(ex, id, s => ({ ...s, weight: typedNumber(weight), reps: typedNumber(reps) })));

  const start = change(inUnit(opened, true), 0, ex => ({ ...ex, sets: withSetAdded(ex.sets, "working", "new") }));
  eq(show(saved(start, opened)[0].sets), "W 40x10, 1 80x8@8, 2 82.5x6.5, D 60x12F, 3 -x- (not done)", "one added and left empty isn't done");
  eq(show(saved(type(start, 0, "new", "62,5", "8"), opened)[0].sets), "W 40x10, 1 80x8@8, 2 82.5x6.5, D 60x12F, 3 62.5x8", "filled in, it's done: a comma is a point");
  eq(show(saved(type(start, 0, "new", "", "8"), opened)[0].sets.slice(-1)), "1 -x8", "reps alone are a set done");
  const curl = opened[2].sets[1].id;
  eq(show(saved(type(inUnit(opened, true), 2, curl, "10", "12"), opened)[2].sets), "1 0x12, 2 10x12", "one it was logged without, filled in later, is done");

  // In pounds: the one typed is converted, the rest exactly as they were.
  const shown = inUnit(opened, false);
  const typed = saved(type(shown, 0, shown[0].sets[2].id, "185", "6"), opened, false);
  eq(typed[0].sets.map(s => s.weight), ["40", "80", "83.915", "60"], "in lb, one typed: 185 lbs, and the others in the kg they were saved in");
  eq(formatWeightForDisplay(typed[0].sets[2].weight, false), "185", "in lb, one typed: read back as it was typed");
  eq([typed[1], typed[2], typed[3]], [LOGGED[1], LOGGED[2], LOGGED[3]], "in lb: no other exercise touched");
}

// ─── Log Workout's exercise sheet ───────────────────────────────────────────
// Its ··· opens the Workout tab's sheet (user request, 2026-12-23), whose sets
// go by their row key: each set has an id of its own on the page, made as the
// day's laid out, as one's added and as one's swapped, given to a draft kept
// before ids were, and never saved.
{
  const DAY: Exercise[] = [
    { id: "p_bench", name: "Bench Press", sets: [{ type: "warmup", reps: "10" }, { type: "working", reps: "8" }, { type: "working", reps: "8", failure: true }] } as Exercise,
    { id: "p_fly", name: "Cable Fly", sets: [{ type: "working", reps: "12" }] } as Exercise,
  ];
  const cards = logExercisesFor(DAY, counted());
  const ids = cards.flatMap(ex => ex.sets.map(s => s.id));
  eq(ids.every(Boolean) && new Set(ids).size === ids.length, true, "log: every set laid out has an id, none twice");
  const keys = logSetKeys(cards[0].sets);
  eq(keys, cards[0].sets.map(s => s.id), "log: a set's row key is its id");

  // Typed in: 40x10, 80x8, 85x6.
  const typedIn = cards[0].sets.map((s, i) => ({ ...s, weight: ["40", "80", "85"][i], reps: ["10", "8", "6"][i], done: true }));
  const warm = withLogSetAdded(typedIn, "warmup", () => "added_w");
  eq(warm.map(s => s.id ?? "").indexOf("added_w"), 1, "log: + Warm-up goes after the warm-ups");
  eq(warm.filter(s => s.id !== "added_w"), typedIn, "log: + Warm-up leaves every other set as it was");
  eq(warm[1].type, "warmup", "log: + Warm-up adds a warm-up");
  const drop = withLogSetAdded(typedIn, "drop", () => "added_d");
  eq([drop.at(-1)?.id, drop.at(-1)?.type, drop.at(-1)?.drop], ["added_d", "working", true], "log: + Drop Set goes at the end, a working set marked drop");
  eq(withLogSetAdded(typedIn, "working", () => "added_k").at(-1)?.done, true, "log: an added set is ticked, as Log Workout's always were");

  const middle = typedIn[1].id ?? "";
  const without = withoutLogSet(typedIn, middle);
  eq(without.map(s => [s.weight, s.reps]), [["40", "10"], ["85", "6"]], "log: the set taken out of the middle is that one, the rest keep their numbers");
  eq(without[1].programSet, typedIn[2].programSet, "log: the set after it keeps its own target (its failure)");
  eq(withoutLogSet([typedIn[0]], typedIn[0].id ?? ""), [typedIn[0]], "log: an exercise keeps its only set");
  eq(withoutLogSet(typedIn, "nobody"), typedIn, "log: a key no set has takes nothing");

  // A draft kept before sets had ids: each given one, nothing else changed.
  const old = cards.map(ex => ({ ...ex, sets: ex.sets.map(({ id: _id, ...s }) => s) }));
  const restored = withLogSetIds(old, counted());
  eq(restored.every(ex => ex.sets.every(s => !!s.id)), true, "log: an old draft's sets are given ids");
  eq(restored.map(ex => ex.sets.map(({ id: _id, ...s }) => s)), old.map(ex => ex.sets), "log: an old draft's sets keep everything else");
  eq(withLogSetIds(cards) === cards, true, "log: a draft with ids is taken as it is");
  // Removing by key on a set with no id still finds the right one.
  eq(withoutLogSet(old[0].sets, "working-1").map(s => s.reps), ["", ""], "log: no ids, a key by place takes that set");
  eq(withoutLogSet(old[0].sets, "working-1").map(s => s.programSet?.failure ?? false), [false, false], "log: no ids, the second working set is the one taken");

  // Swapped: new sets, each with a new id, the note gone with the old one.
  const swapped = swapInLog({ ...cards[0], sets: typedIn, notes: "Elbows in" }, { name: "Dumbbell Bench Press" });
  eq(swapped.sets.every(s => !!s.id && !typedIn.some(t => t.id === s.id)), true, "log: a swap's sets each have a new id");
  eq(swapped.notes, "", "log: a swap leaves the old exercise's note behind");

  // Rated in the sheet, as a logged workout's page rates one.
  const lastId = typedIn[2].id ?? "";
  const rated = withLogSetRated(typedIn, lastId, { rpe: 8 });
  eq(rated.map(s => s.rpe ?? null), [null, null, 8], "log: Rate marks that set and no other");
  eq(withLogSetRated(rated, lastId, { failure: true })[2], { ...typedIn[2], failure: true }, "log: Failure takes the RPE's place");
  eq(withLogSetRated(rated, lastId, null)[2], typedIn[2], "log: Clear takes the rating off, the set as it was");
  eq(withLogSetRated(typedIn, typedIn[0].id ?? "", { rpe: 9 }), typedIn, "log: a warm-up is never rated");
  const droppedIn = withLogSetRated(drop, "added_d", { rpe: 9.5 });
  eq([droppedIn.at(-1)?.drop, droppedIn.at(-1)?.rpe], [true, 9.5], "log: a drop set is rated like any working set, keeping its mark");
  const ratedOut = loggedExercises([{ ...cards[0], sets: withLogSetRated(droppedIn, lastId, { failure: true }) }], true)[0].sets;
  eq(ratedOut.map(s => [s.drop ?? false, s.rpe ?? null, s.failure ?? false]), [[false, null, false], [false, null, false], [false, null, true], [true, 9.5, false]], "log: ratings saved with the sets, as a logged workout's are");
  const swappedRated = swapInLog({ ...cards[0], sets: rated }, { name: "Dumbbell Bench Press" });
  eq(swappedRated.sets.some(s => s.rpe !== undefined || s.failure !== undefined), false, "log: a swap leaves the old exercise's ratings behind");

  // A tap on a set's number in the sheet (user request, 2026-12-23): where it
  // stands, and each set's placeholders the program's set of its kind and
  // number, so the set after it reads set 1's target and not its own F.
  const opts = { drops: true, hold: false };
  const reps = (sets: typeof typedIn) => logTargetsOf(sets).map(p => p?.reps ?? null);
  eq(reps(typedIn), ["10", "8", "8"], "log: untapped, each set reads its own target");
  eq(logTargetsOf(typedIn), typedIn.map(s => s.programSet), "log: untapped, the targets are the sets' own");
  const one = withLogSetTapped(typedIn, typedIn[1].id ?? "", opts);
  eq(one.map(s => [s.type, s.weight, s.reps, s.drop ?? false]), [["warmup", "40", "10", false], ["warmup", "80", "8", false], ["working", "85", "6", false]],
    "log: set 1 tapped to a warm-up where it stands, its numbers kept");
  eq([reps(one), logTargetsOf(one).map(isFailureSet)], [["10", null, "8"], [false, false, false]],
    "log: the new warm-up reads the program's second warm-up (none), the set after it set 1's target, not its own F");
  const back = withLogSetTapped(one, typedIn[1].id ?? "", opts);
  eq(back, typedIn, "log: tapped again, set 1 as it was typed in: nothing before it to drop from");
  eq([reps(back), logTargetsOf(back).map(isFailureSet)], [["10", "8", "8"], [false, false, true]], "log: and the targets, set 2's F with it");
  const last = typedIn[2].id ?? "";
  const lastW = withLogSetTapped(typedIn, last, opts);
  const lastD = withLogSetTapped(lastW, last, opts);
  eq([lastW[2].type, lastD[2].type, lastD[2].drop ?? false, reps(lastD), logTargetsOf(lastD).map(isFailureSet)],
    ["warmup", "working", true, ["10", "8", null], [false, false, false]], "log: set 2 to a warm-up, then a drop set from set 1, with no target (the program has no drop set)");
  eq(withLogSetTapped(lastD, last, opts), typedIn, "log: and back to set 2");
  eq(withLogSetTapped(one, typedIn[2].id ?? "", opts), one, "log: the only straight set left keeps its number");
  eq(withLogSetTapped(typedIn, "nobody", opts), typedIn, "log: a key no set has changes nothing");
  const ratedTap = withLogSetTapped(withLogSetRated(typedIn, typedIn[1].id ?? "", { rpe: 8 }), typedIn[1].id ?? "", opts);
  eq(ratedTap[1].rpe ?? null, null, "log: a rated set made a warm-up loses its rating");
  const outTap = loggedExercises([{ ...cards[0], sets: one }], true)[0].sets;
  eq(outTap.map(s => [s.type, s.weight, s.reps, s.rpe ?? null, "id" in s, "programSet" in s]), [
    ["warmup", "40", "10", null, false, false], ["warmup", "80", "8", null, false, false], ["working", "85", "6", null, false, false],
  ], "log: saved as tapped, no id or target with it");
  // A set added after a tap takes the target of its number, if one's left.
  eq(reps(withLogSetAdded(one, "working", () => "added_t")), ["10", null, "8", "8"], "log: a set added after reads set 2's target, left over");

  // Saved: no id reaches the history.
  const out = loggedExercises([{ ...cards[0], sets: warm }], true);
  eq(out[0].sets.some(s => "id" in s), false, "log: no set's id is saved");
  eq(out[0].sets.map(s => [s.type, s.weight, s.reps]), [["warmup", "40", "10"], ["warmup", "", ""], ["working", "80", "8"], ["working", "85", "6"]], "log: saved in the sheet's order, the added warm-up among the warm-ups");
}

// ─── Last time's notes on a logged workout ──────────────────────────────────
// While it's edited, each exercise's notes box offers the note it had the time
// before this workout (utils/workout.ts finishedSessionPrevNotes; user request,
// 2026-12-23), as the Workout tab does: never this workout's own, nor one
// logged after it.
{
  const session = (id: string, date: string, workoutName: string, exercises: CompletedExercise[]): CompletedWorkout => ({
    id, date, completedAt: `${date}T18:00:00.000Z`, workoutName, programId: "", durationSeconds: 3600, exercises,
  });
  const bench = (notes: string): CompletedExercise => ({ name: "Bench Press", notes, sets: [set("working", "80", "8")] });
  const older = session("w1", "2026-12-01", "Upper", [bench("Old note")]);
  const before = session("w2", "2026-12-08", "Upper", [bench("Last week's"), { name: "Cable Fly", notes: "", sets: [set("working", "20", "12")] }]);
  const lower = session("w3", "2026-12-10", "Lower", [{ name: "Back Squat", notes: "Knees out", sets: [set("working", "100", "5")] }]);
  const self = session("w4", "2026-12-15", "Upper", [bench("This one's own"), { name: "Cable Fly", notes: "", sets: [set("working", "20", "12")] }]);
  const after = session("w5", "2026-12-22", "Upper", [bench("Later")]);
  const history = [after, self, lower, before, older];
  const noteOf = finishedSessionPrevNotes(self, history, null);
  eq(noteOf({ name: "Bench Press" })?.text, "Last week's", "logged: Bench's note is the one before this workout, not its own or a later one");
  eq(noteOf({ name: "Cable Fly" }), undefined, "logged: last time's empty note offers none (the older one isn't reached for)");
  const squat = noteOf({ name: "Back Squat" });
  eq([squat?.text, squat?.from?.workoutName], ["Knees out", "Lower"], "logged: one added in the edit reads its last time elsewhere, saying where");
  eq(finishedSessionPrevNotes(older, history, null)({ name: "Bench Press" }), undefined, "logged: the first time has no previous note");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ a logged workout's edit changes what was changed and nothing else");
