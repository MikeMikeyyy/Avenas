// A logged workout edited on its page (utils/loggedEdit.ts; user request,
// 2026-12-20: ··· on each card, the Workout tab's sheet, where a set can be
// taken out of anywhere and rated): its cards and rows each given an id for as
// long as the page is open, what's changed made to the one it was made on, the
// page asking before it's left only when something has changed, and what its
// tick saves.
//
// Run:  npx tsx scripts/verify-logged-edit.ts
// Exits non-zero if any assertion fails.

import type { CompletedExercise, CompletedSet } from "../constants/programs";
import {
  addedExercise, editChanged, forHistory, inUnit, openExercises, savedEdit, withHoldSwitched, withSetAdded, withoutSetId,
  type OpenExercise, type OpenSet,
} from "../utils/loggedEdit";
import { effortPickOf, kindAfterTap, setLabels, withEffort, withKind } from "../utils/setMarks";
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

  // A tap on its number, as on the card: a warm-up is never rated.
  const tapped = change(start, 0, ex => changeSet(ex, first, s => withKind(s, kindAfterTap(ex.sets, 1, { drops: true, hold: false }))));
  eq(show(saved(tapped, opened)[0].sets), "W 40x10, W 80x8, 1 82.5x6.5, D 60x12F", "set 1 made a warm-up: its 8 goes with it");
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

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ a logged workout's edit changes what was changed and nothing else");
