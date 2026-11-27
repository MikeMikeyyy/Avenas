// The plate calculator (utils/plates.ts): which lifts take plates, what goes
// on each side, the fewest changes from the set before, the line under the
// set up next, and a stored setup read back.
//
// Run:  npx tsx scripts/verify-plates.ts
// Exits non-zero if any assertion fails.

import {
  DEFAULT_PLATE_SETUP, catalogueKind, changeLabel, isPlateKind, loadFor, plateChange, plateKindFor, plateLineFor,
  plateSetupOf, plateStartWeight, plateStep, sideCounts, sideLabel, typedWeight,
} from "../utils/plates";
import { EXERCISES } from "../constants/exerciseData";
import type { CustomExercise } from "../constants/exercises";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

const KG = DEFAULT_PLATE_SETUP.kg;
const LB = DEFAULT_PLATE_SETUP.lb;

// ── Which lifts ──
const kindOf = (name: string) => plateKindFor({ name }, []);
eq(kindOf("Barbell Back Squat"), "barbell", "a barbell lift");
eq(kindOf("EZ-Bar Curl"), "ez", "an EZ bar lift");
eq(kindOf("Smith Machine Squat"), "smith", "a Smith machine lift");
eq(kindOf("Trap Bar Deadlift"), "trap", "the trap bar, by the library's tag");
eq(kindOf("Leg Press"), "machine", "a plate-loaded machine: plates, no bar");
eq(kindOf("Leg Extension"), null, "a stack machine: none");
eq(kindOf("Landmine Press"), null, "a landmine lift (one end loaded): none");
eq(kindOf("Inverted Row"), null, "an inverted row (a body under a bar): none");
eq(kindOf("Dumbbell Bench Press"), null, "dumbbells: none");
eq(kindOf("Nothing Like This"), null, "an unknown name: none");
for (const e of EXERCISES) {
  if (e.plates !== undefined && e.plates !== "none" && !isPlateKind(e.plates)) failures.push(`✗ ${e.name}: unknown plates tag ${String(e.plates)}`);
}
eq(catalogueKind({ equipment: "Barbell", plates: "none" }), null, "\"none\" wins over the equipment");

const customs: CustomExercise[] = [
  { id: "cx_1", name: "Belt Squat Pin", muscles: ["Legs"], plates: "machine" },
  { id: "cx_2", name: "Cable Thing", muscles: ["Back"] },
];
eq(plateKindFor({ name: "Belt Squat Pin", customId: "cx_1" }, customs), "machine", "a custom exercise switched on, on its bar");
eq(plateKindFor({ name: "Cable Thing", customId: "cx_2" }, customs), null, "a custom exercise switched off");
eq(plateKindFor({ name: "Barbell Back Squat", customId: "cx_gone" }, []), null, "an unknown custom never reads as the catalogue's");
eq(plateKindFor({ name: "Trainer Lift", customId: "cx_t", customDetails: { name: "Trainer Lift", muscles: ["Legs"], plates: "barbell" } }, []),
  "barbell", "a custom exercise a program carried, by its details");

// ── Loading ──
eq(loadFor(100, 20, KG.plates), { side: [25, 15], achieved: 100, exact: true }, "100 kg: 25 + 15 a side");
eq(loadFor(142.5, 20, KG.plates).side, [25, 25, 10, 1.25], "142.5 kg: 25 · 25 · 10 · 1.25");
eq(loadFor(20, 20, KG.plates), { side: [], achieved: 20, exact: true }, "the bar alone");
eq(loadFor(15, 20, KG.plates), { side: [], achieved: 20, exact: false }, "under the bar: none, not exact");
eq(loadFor(101, 20, KG.plates), { side: [25, 15], achieved: 100, exact: false }, "what the plates can't make: the most under it");
eq(loadFor(100, 20, [20, 10]), { side: [20, 20], achieved: 100, exact: true }, "only the plates the gym has");
eq(loadFor(225, 45, LB.plates).side, [45, 45], "225 lb: two 45s a side");
eq(loadFor(140, 0, KG.plates).side, [25, 25, 20], "a machine: plates, no bar");
eq(loadFor(100, 20, KG.plates).achieved + loadFor(102.5, 20, KG.plates).achieved, 202.5, "hundredths don't drift");

// The fewest changes from what's on the bar.
eq(loadFor(110, 20, KG.plates, [25, 15]).side, [25, 15, 5], "100 to 110: a 5 on, not the 15 swapped for a 20");
eq(loadFor(145, 20, KG.plates, [25, 25, 10]).side, [25, 25, 10, 2.5], "140 to 145: +2.5");
eq(loadFor(120, 20, KG.plates, [25, 25, 10]).side, [25, 25], "140 to 120: the 10 comes off");
eq(loadFor(110, 20, KG.plates).side, [25, 20], "no bar before: the fewest plates");
eq(loadFor(90, 20, KG.plates, [25, 15, 5]).side, [25, 10], "a change that would leave the plates out of order: the plain load");

eq(plateChange([25, 15], [25, 20]), { off: [15], on: [20] }, "a swap");
eq(changeLabel([25, 25, 10], [25, 25, 10, 2.5]), "+2.5 a side", "the change: added");
eq(changeLabel([25, 25, 10], [25, 25]), "Take off 10 a side", "the change: taken off");
eq(changeLabel([25, 15], [25, 20]), "15 off, 20 on", "the change: swapped");
eq(changeLabel([25], [25]), null, "the change: none");
eq(sideLabel([25, 25, 10, 1.25]), "25 · 25 · 10 · 1.25", "a side in words");
eq(sideCounts([25, 25, 10]), [{ plate: 25, count: 2 }, { plate: 10, count: 1 }], "a side grouped");
eq([plateStep(KG.plates), plateStep(LB.plates), plateStep([10, 5])], [2.5, 5, 10], "the − and + step: a pair of the lightest");
eq([typedWeight("62.5"), typedWeight("62,5"), typedWeight(""), typedWeight("BW")], [62.5, 62.5, null, null], "a weight box read");

// ── The line under the set up next ──
const row = (weight: string, done: boolean) => ({ weight, done });
{
  const first = plateLineFor([row("140", false), row("140", false)], "barbell", KG);
  eq(first && [first.flatIdx, first.side, first.change], [0, [25, 25, 10], null], "nothing ticked: under the first set, its plates and no change");
}
eq(plateLineFor([row("60", false), row("100", false)], "barbell", KG)?.flatIdx, 0, "a warm-up first: the line is under it");
eq(plateLineFor([row("", false), row("100", false)], "barbell", KG), null, "the first set with no weight: no line yet");
{
  const drop = plateLineFor([row("100", true), row("100", true), row("70", false)], "barbell", KG);
  eq(drop && [drop.flatIdx, drop.change], [2, "Take off 15 a side"], "a drop set up next: under it, what comes off (100 is 25 + 15 a side, 70 is 25)");
}
const line = plateLineFor([row("140", true), row("140", true), row("145", false), row("145", false)], "barbell", KG);
eq(line && [line.flatIdx, line.side, line.fromSide, line.change], [2, [25, 25, 10, 2.5], [25, 25, 10], "+2.5 a side"], "under the set up next, with the change");
eq(plateLineFor([row("140", true), row("140", false)], "barbell", KG)?.change, null, "the same weight: the same plates");
eq(plateLineFor([row("140", true), row("", false)], "barbell", KG), null, "no weight for the set up next: no line");
eq(plateLineFor([row("140", true), row("140", true)], "barbell", KG), null, "every set ticked: no line");
eq(plateLineFor([row("60", true), row("100", true), row("110", false)], "barbell", KG)?.side, [20, 20, 5],
  "each ticked set from the one before: 60 is a 20, 100 another 20, 110 a 5 on");
eq(plateLineFor([row("140", true), row("100", false), row("150", false)], "machine", KG)?.flatIdx, 1, "the first set not ticked after the last ticked");

// ── A stored setup ──
eq(plateSetupOf(null), DEFAULT_PLATE_SETUP, "nothing stored: the defaults");
const stored = plateSetupOf({ kg: { plates: [20, 999, 10], bars: { barbell: 15, ez: -3, smith: "x" } } });
eq([stored.kg.plates, stored.kg.bars.barbell, stored.kg.bars.ez, stored.kg.bars.smith, stored.lb], [[20, 10], 15, 10, 15, DEFAULT_PLATE_SETUP.lb],
  "a stored setup: unknown plates and bad bars dropped, the rest kept");

// ── What the calculator opens on (plateStartWeight) ──
{
  // The rows as the plates line reads them: an empty box already holds last time's weight.
  const rows = [
    { weight: "60", kind: "warmup" },
    { weight: "100", kind: "working" },   // last time's 100, nothing typed
    { weight: "", kind: "working" },      // a set more than last time had
    { weight: "", kind: "drop" },
  ];
  eq(plateStartWeight(rows, 1, null), 100, "opens on last time's 100, not the bar");
  eq(plateStartWeight([{ weight: "102,5", kind: "working" }], 0, 90), 102.5, "what's typed first, over the program's");
  eq(plateStartWeight(rows, 2, 105), 105, "no weight of its own: the program's for the set");
  eq(plateStartWeight(rows, 2, null), 100, "nor that: the set above of its kind");
  eq(plateStartWeight(rows, 3, null), null, "a drop set with none above of its kind: the bar");
  eq(plateStartWeight([{ weight: "", kind: "working" }], 0, null), null, "a first time with no program weight: the bar");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ plate calculator rules hold");
