// The plate calculator (utils/plates.ts): which lifts take plates, what goes
// on each side or on one, the fewest changes from the set before, the line
// under the set up next, a lift's own bar, its switch and its sides, and a
// stored setup read back.
//
// Run:  npx tsx scripts/verify-plates.ts
// Exits non-zero if any assertion fails.

import {
  DEFAULT_PLATE_SETUP, barFor, catalogueKind, changeLabel, isPlateKind, loadFor, plateChange, plateKindFor, plateLiftFor,
  plateLineFor, plateLineWords, plateRowUpNext, plateSetupOf, plateStartWeight, plateStep, sideCounts, sideLabel, sideOnBar, typedWeight,
  withLiftBar, withPick, withoutSwitch,
  type LiftPick, type PlateRow,
} from "../utils/plates";
import { exerciseIdentity } from "../utils/exerciseNames";
import { EXERCISES } from "../constants/exerciseData";
import type { CustomExercise } from "../constants/exercises";

declare const __dirname: string;
// eslint-disable-next-line @typescript-eslint/no-require-imports -- an `import` would need @types/node
const fs = require("node:fs") as { readFileSync(file: string, enc: "utf8"): string };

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
eq([kindOf("Hack Squat"), kindOf("Pendulum Squat")], ["machine", "machine"], "Hack Squat and Pendulum Squat: plates, no bar (user report, 2026-12-02)");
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

// ── A lift's own switch and sides (user request, 2026-12-11) ──
{
  type Asked = Parameters<typeof plateLiftFor>[0];
  const lift = (ex: string | Asked, pick?: LiftPick) => {
    const ref = typeof ex === "string" ? { name: ex } : ex;
    const p = plateLiftFor(ref, customs, pick ? { [exerciseIdentity(ref)]: pick } : {});
    return [p.on, p.kind, p.sides, p.pickSides];
  };
  eq(lift("Hip Thrust Machine"), [true, "machine", 1, true], "the Hip Thrust Machine: on, one side to begin with");
  eq(lift("Machine Hip Thrust"), [true, "machine", 1, true], "under its old name too");
  eq(lift("Hip Thrust Machine", { sides: 2 }), [true, "machine", 2, true], "both sides picked: both");
  eq(lift("Hip Thrust Machine", { sides: 1 }), [true, "machine", 1, true], "one side picked again: one");
  eq(lift("Hip Thrust Machine", { on: false }), [false, "machine", 1, true], "switched off");
  eq(lift("Leg Press"), [true, "machine", 2, true], "any other plate-loaded machine: both sides");
  eq(lift("Leg Press", { sides: 1 }), [true, "machine", 1, true], "one side picked on it: one");
  eq(lift("Leg Extension"), [false, "machine", 2, true], "a stack machine: off, nothing turned on for it");
  eq(lift("Leg Extension", { on: true }), [true, "machine", 2, true], "switched on: plates alone, both sides");
  eq(lift("Leg Extension", { on: true, sides: 1 }), [true, "machine", 1, true], "and one side picked");
  eq(lift("Leg Extension", { sides: 1 }), [false, "machine", 1, true], "a side picked alone doesn't switch it on");
  eq(lift("Barbell Back Squat"), [true, "barbell", 2, false], "a barbell: both sides, none to pick");
  eq(lift("Barbell Back Squat", { sides: 1 }), [true, "barbell", 2, false], "whatever's stored for it");
  eq(lift("Barbell Back Squat", { on: false }), [false, "barbell", 2, false], "a barbell lift switched off");
  eq([lift("EZ-Bar Curl"), lift("Smith Machine Squat"), lift("Trap Bar Deadlift")],
    [[true, "ez", 2, false], [true, "smith", 2, false], [true, "trap", 2, false]], "every other bar the same");
  eq(lift("Landmine Press"), [false, "barbell", 1, false], "a landmine lift: off");
  eq(lift("Landmine Press", { on: true }), [true, "barbell", 1, false], "switched on: its bar counted, its one end loaded");
  eq(lift("Inverted Row", { on: true }), [true, "machine", 1, true], "an inverted row switched on: plates alone, one lot of them");
  eq(lift("Dumbbell Bench Press", { on: true }), [true, "machine", 2, true], "dumbbells switched on: plates alone");
  const oneLot = EXERCISES.find(e => e.equipment === "Body weight");
  if (oneLot) eq(lift(oneLot.name, { on: true }), [true, "machine", 1, true], "a body weight lift switched on: one lot of plates, on a belt");
  eq(lift({ name: "Belt Squat Pin", customId: "cx_1" }), [true, "machine", 2, true], "a custom exercise loaded with plates: on, both sides");
  eq(lift({ name: "Belt Squat Pin", customId: "cx_1" }, { on: false }), [false, "machine", 2, true], "and switched off");
  eq(lift({ name: "Cable Thing", customId: "cx_2" }), [false, "machine", 2, true], "a custom exercise with none: off");
  eq(lift({ name: "Cable Thing", customId: "cx_2" }, { on: true, sides: 1 }), [true, "machine", 1, true], "switched on, one side");
  eq(lift({ name: "Barbell Back Squat", customId: "cx_gone" }), [false, "machine", 2, true], "an unknown custom never takes the catalogue's bar");
  eq(lift({ name: "Hip Thrust Machine", customId: "cx_hip" }), [false, "machine", 2, true], "nor its one side");
  const trainers = { name: "Trainer Lift", customId: "cx_t", customDetails: { name: "Trainer Lift", muscles: ["Legs"], plates: "barbell" } } as Asked;
  eq(lift(trainers), [true, "barbell", 2, false], "a custom exercise a program carried, by its details");

  // Nobody's exercise starts with a calculator it didn't have, or loses one.
  eq(EXERCISES.filter(e => plateLiftFor({ name: e.name }, [], {}).on !== (plateKindFor({ name: e.name }, []) !== null)).map(e => e.name), [],
    "with nothing picked, on is what it always was");
  eq(EXERCISES.filter(e => plateLiftFor({ name: e.name }, [], {}).on && plateLiftFor({ name: e.name }, [], {}).sides === 1).map(e => e.name),
    ["Hip Thrust Machine"], "the one exercise on one side from the start: the Hip Thrust Machine");
  eq(EXERCISES.filter(e => e.oneSide && e.plates !== "machine" && e.plates !== "none").map(e => e.name), [], "oneSide is a plate machine's or a landmine's");
}
{
  const off = withPick(DEFAULT_PLATE_SETUP, "leg press", { on: false });
  eq(off.picks, { "leg press": { on: false } }, "a switch kept");
  const both = withPick(off, "leg press", { sides: 1 });
  eq(both.picks, { "leg press": { on: false, sides: 1 } }, "its sides kept beside it");
  eq(withPick(both, "hack squat", { on: true }).picks, { "leg press": { on: false, sides: 1 }, "hack squat": { on: true } }, "each lift its own");
  eq([both.kg, both.lb], [DEFAULT_PLATE_SETUP.kg, DEFAULT_PLATE_SETUP.lb], "the plates and bars untouched");
  eq(withoutSwitch(both, "leg press").picks, { "leg press": { sides: 1 } }, "its switch forgotten, its sides kept");
  eq(withoutSwitch(off, "leg press").picks, {}, "with no sides picked, nothing left of it");
  eq(withoutSwitch(both, "hack squat") === both, true, "nothing to forget: the same setup");
  eq(DEFAULT_PLATE_SETUP.picks, {}, "the defaults never written to");
}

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

// All of it on one side (user request, 2026-12-11: the hip thrust machine).
eq(loadFor(60, 0, KG.plates, undefined, 1), { side: [25, 25, 10], achieved: 60, exact: true }, "60 kg on one side: 25 · 25 · 10, not 30 a side");
eq(loadFor(60, 0, KG.plates, undefined, 2), { side: [25, 5], achieved: 60, exact: true }, "on both: 25 · 5 a side");
eq(loadFor(1.25, 0, KG.plates, undefined, 1), { side: [1.25], achieved: 1.25, exact: true }, "one side: the lightest plate alone");
eq(loadFor(1.25, 0, KG.plates), { side: [], achieved: 0, exact: false }, "both sides: no pair makes it");
eq(loadFor(61, 0, KG.plates, undefined, 1), { side: [25, 25, 10], achieved: 60, exact: false }, "one side: the most under what the plates can't make");
eq(loadFor(70, 0, KG.plates, [25, 25, 10], 1).side, [25, 25, 10, 10], "one side, 60 to 70: a 10 on, not the 10 swapped for a 20");
eq(loadFor(40, 20, KG.plates, undefined, 1), { side: [20], achieved: 40, exact: true }, "a landmine's bar counted: 40 is a 20 on its end");
eq(loadFor(15, 20, KG.plates, undefined, 1), { side: [], achieved: 20, exact: false }, "one side, under the bar: none, not exact");
eq(loadFor(90, 0, LB.plates, undefined, 1).side, [45, 45], "90 lb on one side: two 45s");
for (let w = 0; w <= 300; w += 1.25) {
  const one = loadFor(w, 0, KG.plates, undefined, 1);
  if (!one.exact || one.achieved !== w || one.side.reduce((a, p) => a + p, 0) !== w) failures.push(`✗ ${w} kg on one side: ${JSON.stringify(one)}`);
}

eq(plateChange([25, 15], [25, 20]), { off: [15], on: [20] }, "a swap");
eq(changeLabel([25, 25, 10], [25, 25, 10, 2.5]), { off: "", on: "+2.5" }, "the change: added");
eq(changeLabel([25, 25, 10], [25, 25]), { off: "−10", on: "" }, "the change: taken off");
eq(changeLabel([25, 15], [25, 20]), { off: "−15", on: "+20" }, "the change: swapped");
eq(changeLabel([25, 25, 25, 10], [25, 15, 1.25]), { off: "−25×2 −10", on: "+15 +1.25" }, "the change: plates the same counted together");
eq(changeLabel([25], [25]), null, "the change: none");
eq(sideLabel([25, 25, 10, 1.25]), "25×2 · 10 · 1.25", "a side in words");
eq(sideLabel([20]), "20", "one plate: no count");
eq(sideCounts([25, 25, 10]), [{ plate: 25, count: 2 }, { plate: 10, count: 1 }], "a side grouped");
eq([plateStep(KG.plates), plateStep(LB.plates), plateStep([10, 5])], [2.5, 5, 10], "the − and + step: a pair of the lightest");
eq([plateStep(KG.plates, 1), plateStep(LB.plates, 1), plateStep([10, 5], 1), plateStep([], 1)], [1.25, 2.5, 5, 1.25], "on one side: one of the lightest");
eq([typedWeight("62.5"), typedWeight("62,5"), typedWeight(""), typedWeight("BW")], [62.5, 62.5, null, null], "a weight box read");

// ── The line under the set the lift is up to ──
// A set as the Workout tab counts it: ticked (at `at`, a time; none: an older
// build's tick, by place), its weight, its kind, the program's weight.
const row = (weight: string, done: boolean, kind = "working", extra: Partial<PlateRow> = {}): PlateRow => ({ weight, done, kind, ...extra });
const at = (weight: string, doneAt: number, kind = "working"): PlateRow => row(weight, true, kind, { doneAt });
const untickedAt = (weight: string, when: number, kind = "working"): PlateRow => row(weight, false, kind, { untickedAt: when });
{
  const first = plateLineFor([row("140", false), row("140", false)], "barbell", KG, "x");
  eq(first && [first.flatIdx, first.side, first.change], [0, [25, 25, 10], null], "nothing ticked: under the first set, its plates and no change");
}
eq(plateLineFor([row("60", false, "warmup"), row("100", false)], "barbell", KG, "x")?.flatIdx, 0, "a warm-up first: the line is under it");
{
  const none = plateLineFor([row("", false), row("100", false)], "barbell", KG, "x");
  eq(none && [none.flatIdx, none.weight, none.side, none.change], [0, null, [], null],
    "the first set with no weight to go on: the line still shows, offering the calculator (user request, 2026-12-02)");
}
{
  const drop = plateLineFor([row("100", true), row("100", true), row("70", false, "drop")], "barbell", KG, "x");
  eq(drop && [drop.flatIdx, drop.change], [2, { off: "−15", on: "" }], "a drop set up next: under it, what comes off (100 is 25 + 15 a side, 70 is 25)");
}
const line = plateLineFor([row("140", true), row("140", true), row("145", false), row("145", false)], "barbell", KG, "x");
eq(line && [line.flatIdx, line.side, line.fromSide, line.change], [2, [25, 25, 10, 2.5], [25, 25, 10], { off: "", on: "+2.5" }], "under the set up next, with the change");
eq(plateLineFor([row("140", true), row("140", false)], "barbell", KG, "x")?.change, null, "the same weight: the same plates");
{
  const more = plateLineFor([row("140", true), row("", false)], "barbell", KG, "x");
  eq(more && [more.flatIdx, more.weight, more.change], [1, 140, null], "a set more than last time had, nothing typed: the set above's weight, as the calculator opens on it");
}
eq(plateLineFor([row("140", true), row("140", true)], "barbell", KG, "x"), null, "every set ticked: no line");
eq(plateLineFor([row("60", true), row("100", true), row("110", false)], "barbell", KG, "x")?.side, [20, 20, 5],
  "each ticked set from the one before: 60 is a 20, 100 another 20, 110 a 5 on");
eq(plateLineFor([row("140", true), row("100", false), row("150", false)], "machine", KG, "x")?.flatIdx, 1, "the first set not ticked after the last ticked");

// Where the lift is up to: the session's own rule (utils/nextSet.ts), on the lift alone.
{
  // 1, 2, 3 ticked, then 2 unticked (user request, 2026-12-02: the line comes back for it).
  const sets = [at("100", 1), untickedAt("110", 4), at("120", 3), row("120", false)];
  const back = plateLineFor(sets, "barbell", KG, "x");
  eq(back && [back.flatIdx, back.weight, back.fromSide, back.change], [1, 110, [25, 15, 10], { off: "−10", on: "+5" }],
    "a set unticked: the line is back under it, from the plates the set ticked last left on (100 is 25 + 15, 120 a 10 on, 110 the 10 for a 5)");
  eq(plateRowUpNext([at("100", 1), untickedAt("110", 5), untickedAt("120", 4), row("120", false)]), 1, "two unticked: the higher first");
  eq(plateRowUpNext([at("100", 1), untickedAt("110", 4), at("120", 3), at("120", 5), row("120", false)]), 4,
    "a tick after the untick: on from there, the unticked set left for later");
  eq(plateRowUpNext([at("100", 1), untickedAt("110", 4), at("120", 3), at("120", 5)]), 1, "nothing left below: back to the unticked set");
}
eq(plateRowUpNext([at("100", 1), row("100", false), at("100", 2), row("100", false)]), 3, "a set skipped: on after the set ticked last");
eq(plateRowUpNext([at("100", 1), row("100", false), at("100", 2), at("100", 3)]), 1, "every set below done: the skipped one");
eq(plateRowUpNext([at("100", 1), at("100", 2)]), null, "every set ticked: none");
{
  // Warm-ups: every set of the lift has the line when it's up to it.
  const warm = [at("60", 1, "warmup"), row("", false, "warmup"), row("", false, "warmup"), row("100", false)];
  const w = plateLineFor(warm, "barbell", KG, "x");
  eq(w && [w.flatIdx, w.weight, w.change], [1, 60, null], "a warm-up added since last time, no weight: under it, on the warm-up above's 60");
  const fresh = plateLineFor([row("", false, "warmup"), row("", false)], "barbell", KG, "x");
  eq(fresh && [fresh.flatIdx, fresh.weight], [0, null], "a lift never done: under its first warm-up, offering the calculator");
  eq(plateRowUpNext([row("60", false, "warmup"), at("100", 1), row("100", false)]), 2, "a warm-up skipped: on after the working set ticked");
  eq(plateRowUpNext([row("60", false, "warmup"), at("100", 1), at("100", 2)]), 0, "and back to it once the rest are done");
  eq(plateRowUpNext([at("60", 1, "warmup"), at("100", 2), row("80", false, "drop"), row("100", false)]), 2, "a drop set up next");
}
{
  const planned = plateLineFor([row("", false, "working", { planned: 102.5 })], "barbell", KG, "x");
  eq(planned && [planned.weight, planned.side], [102.5, [25, 15, 1.25]], "no weight typed or last time: the program's");
}
eq(sideOnBar([at("100", 2), at("140", 1)], "barbell", KG, "x"), loadFor(100, 20, KG.plates, loadFor(140, 20, KG.plates).side).side,
  "the bar now: the sets in the order they were ticked, 140 then 100");

// ── What the line says: one thing alone (user report, 2026-12-16) ──
// A heavy side and its change were too much for a line, and both were cut
// short with "…".
{
  const says = (rows: PlateRow[], kind: "barbell" | "machine" = "barbell") => {
    const info = plateLineFor(rows, kind, KG, "x");
    const w = info && plateLineWords(info);
    return w && [w.plates, w.off, w.on].filter(Boolean).join(" ") + (w.aSide ? " a side" : "");
  };
  eq(says([row("190", false)]), "25×3 · 10 a side", "the first set: its plates");
  eq(says([row("190", true), row("190", false)]), "25×3 · 10 a side", "the same again: its plates");
  eq(says([row("190", true), row("220", false)]), "−10 +25 a side", "a swap: the change alone, not the plates as well");
  eq(says([row("190", true), row("195", false)]), "+2.5 a side", "more on: the change alone");
  eq(says([row("190", true), row("170", false, "drop")]), "−10 a side", "a drop set: what comes off");
  eq(says([row("60", true), row("20", false)]), "Just the bar", "everything off: what's left, never a list of what came off");
  eq(says([row("60", true), row("0", false)], "machine"), "No plates", "...a machine's, with no bar");
  eq(says([row("", false)]), "Plate Calculator", "no weight to go on: the calculator");
  // The longest there can be, from and to any weight a bar holds: short
  // enough for one line on the narrowest phone, but for a few.
  let longest = "";
  for (let from = 20; from <= 300; from += 2.5) for (let to = 20; to <= 300; to += 2.5) {
    const s = says([row(String(from), true), row(String(to), false)]) ?? "";
    if (s.length > longest.length) longest = s;
  }
  eq(longest.length <= 34, true, `the longest there is, up to 300 kg: "${longest}"`);
  const source = fs.readFileSync(`${__dirname}/../components/PlateLine.tsx`, "utf8");
  eq(/numberOfLines|ellipsizeMode/.test(source), false, "the line wraps: nothing on it is ever cut short with \"…\"");
}

// ── The line on one side (the Hip Thrust Machine) ──
{
  const sets = [row("60", true), row("70", false)];
  const one = plateLineFor(sets, "machine", KG, "hip thrust machine", 1);
  eq(one && [one.side, one.fromSide, one.change, one.sides, one.noBar], [[25, 25, 10, 10], [25, 25, 10], { off: "", on: "+10" }, 1, true],
    "one side: the whole weight on it");
  eq(one && plateLineWords(one), { off: "", on: "+10", plates: "", aSide: false }, "one side: no \"a side\" after it");
  const two = plateLineFor(sets, "machine", KG, "hip thrust machine", 2);
  eq(two && [two.side, two.change, two.sides], [[25, 5, 5], { off: "", on: "+5" }, 2], "both sides: half on each");
  eq(plateLineFor(sets, "machine", KG, "leg press")?.sides, 2, "both unless told");
  eq(sideOnBar([at("60", 1), at("70", 2)], "machine", KG, "hip thrust machine", 1), [25, 25, 10, 10], "what's on the one side, set by set");
}

// ── A lift's own bar (user request, 2026-12-02: a fixed barbell's press at 0 kg, the squat's 20) ──
{
  const PRESS = "overhead press", SQUAT = "barbell back squat";
  eq([barFor(KG, "barbell", PRESS), barFor(KG, "machine", "hack squat")], [20, 0], "no pick: Your Plates' bar; a machine none");
  const picked = withLiftBar(KG, "barbell", PRESS, 0);
  eq([barFor(picked, "barbell", PRESS), barFor(picked, "barbell", SQUAT)], [0, 20], "0 kg picked on the press: the press alone, the squat keeps 20");
  eq(withLiftBar(picked, "barbell", PRESS, 20).lifts, {}, "picking Your Plates' weight again: back on Your Plates");
  const yours = { ...picked, bars: { ...picked.bars, barbell: 15 } };
  eq([barFor(yours, "barbell", PRESS), barFor(yours, "barbell", SQUAT)], [0, 15], "Your Plates' barbell changed: the squat follows, the press keeps its own");
  eq(withLiftBar(KG, "machine", "hack squat", 20), KG, "a machine has no bar to pick");
  eq(barFor({ ...KG, bars: { ...KG.bars, machine: 20 } }, "machine", "hack squat"), 0, "a machine: no bar, whatever's stored");
  const line0 = plateLineFor([row("60", false)], "barbell", picked, PRESS);
  eq(line0 && [line0.side, line0.noBar], [[25, 5], true], "a 0 kg bar: 60 is 30 a side, the line knows there's no bar");
  eq(plateLineFor([row("20", false)], "barbell", KG, SQUAT)?.noBar, false, "a 20 kg bar: \"Just the bar\"");
  eq(sideOnBar([row("60", true), row("70", false)], "barbell", picked, PRESS), [25, 5], "what's on a 0 kg bar after a set");
}

// ── A stored setup ──
eq(plateSetupOf(null), DEFAULT_PLATE_SETUP, "nothing stored: the defaults");
const stored = plateSetupOf({ kg: { plates: [20, 999, 10], bars: { barbell: 15, ez: -3, smith: "x" } } });
eq([stored.kg.plates, stored.kg.bars.barbell, stored.kg.bars.ez, stored.kg.bars.smith, stored.lb], [[20, 10], 15, 10, 15, DEFAULT_PLATE_SETUP.lb],
  "a stored setup: unknown plates and bad bars dropped, the rest kept");
eq(plateSetupOf({ kg: { bars: { barbell: 0 } } }).kg.bars.barbell, 0, "a bar of 0 kept");
eq(plateSetupOf({ kg: { lifts: { "overhead press": 0, "squat": -1, "row": "x", "": 10 } } }).kg.lifts, { "overhead press": 0 },
  "a lift's own bar kept, bad ones dropped");
eq(plateSetupOf({ kg: { lifts: [5] } }).kg.lifts, {}, "lifts stored wrong: none");
eq(plateSetupOf({ kg: { plates: [20], bars: { barbell: 20, ez: 10, smith: 15, trap: 25, machine: 0 } } }).kg.lifts, {},
  "a setup saved before lifts had their own bar: none");

eq(plateSetupOf({ picks: { "leg press": { sides: 1 }, "hip thrust machine": { on: false, sides: 2 }, "leg extension": { on: true } } }).picks,
  { "leg press": { sides: 1 }, "hip thrust machine": { on: false, sides: 2 }, "leg extension": { on: true } }, "what's been picked for a lift kept");
eq(plateSetupOf({ picks: { a: { on: "yes", sides: 3 }, b: null, c: 5, "": { on: true }, d: { on: true, sides: "1", extra: 1 }, e: {} } }).picks, { d: { on: true } },
  "a pick stored wrong dropped, the rest of it kept");
eq([plateSetupOf({ picks: [{ on: true }] }).picks, plateSetupOf({ kg: { plates: [20] } }).picks, plateSetupOf("x").picks], [{}, {}, {}], "picks stored wrong, or before there were any: none");
eq(plateSetupOf(JSON.parse(JSON.stringify(withPick(DEFAULT_PLATE_SETUP, "leg press", { on: false, sides: 1 })))),
  withPick(DEFAULT_PLATE_SETUP, "leg press", { on: false, sides: 1 }), "a setup saved and read back is itself");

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
