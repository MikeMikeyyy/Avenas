// The typo guard (utils/weightCheck.ts): which weights ask before they're
// logged, what Finish asks about, and the words.
//
// Run:  npx tsx scripts/verify-weight-check.ts
// Exits non-zero if any assertion fails.

import {
  TYPO_CEILING_KG, TYPO_TIMES, confirmedKgOf, setsToCheck, weightCheckMessage, weightChecksMessage, weightCheckOf,
  type CheckedExercise,
} from "../utils/weightCheck";
import { parseWeightToKg } from "../utils/units";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

// ── One set ──
eq(TYPO_TIMES, 5, "asks at 5× the best");
eq(weightCheckOf(1000, 100, false), { kg: 1000, bestKg: 100 }, "an extra digit asks");
eq(weightCheckOf(625, 62.5, false), { kg: 625, bestKg: 62.5 }, "a missed decimal point asks");
eq(weightCheckOf(500, 100, false), { kg: 500, bestKg: 100 }, "5× exactly asks");
eq(weightCheckOf(499, 100, false), null, "under 5× doesn't");
eq(weightCheckOf(110, 100, false), null, "a real PR doesn't");
eq(weightCheckOf(600, 300, false), null, "a strong lifter past the ceiling with a best doesn't");
eq(weightCheckOf(null, 100, false), null, "no weight typed doesn't");
eq(weightCheckOf(0, 100, false), null, "bodyweight doesn't");

// The 1000-kg case: nothing to measure by.
eq(weightCheckOf(1000, undefined, false), { kg: 1000, bestKg: null }, "a first time over the ceiling asks");
eq(weightCheckOf(TYPO_CEILING_KG, undefined, false), null, "the ceiling itself doesn't");
eq(weightCheckOf(140, undefined, false), null, "a first time under the ceiling doesn't");
eq(weightCheckOf(1000, 0, false), { kg: 1000, bestKg: null }, "a best of 0 (bodyweight only) is no best");

// Assisted: the best is the least help, so only the ceiling.
eq(weightCheckOf(150, 20, true), null, "assisted: 5× the help doesn't");
eq(weightCheckOf(600, 20, true), { kg: 600, bestKg: null }, "assisted: over the ceiling asks");

// Said to be right this session.
eq(weightCheckOf(1000, 100, false, [1000]), null, "a confirmed weight doesn't ask again");
eq(weightCheckOf(1000.01, 100, false, [1000]), null, "nor one within SAME_KG of it");
eq(weightCheckOf(1050, 100, false, [1000]), null, "a confirmed weight is the best a later set goes by");
eq(weightCheckOf(5000, 100, false, [1000]), { kg: 5000, bestKg: 1000 }, "5× a confirmed weight still asks");
eq(weightCheckOf(700, undefined, false, [600]), null, "a first time: a confirmed weight lifts the ceiling");
eq(weightCheckOf(700, 20, true, [600]), { kg: 700, bestKg: null }, "assisted: only the same weight is let off");

// Pounds: the same rule in kg.
const lb1000 = parseFloat(parseWeightToKg("1000", false));
eq(weightCheckOf(lb1000, parseFloat(parseWeightToKg("100", false)), false)?.bestKg !== null, true, "lbs: 1000 over a best of 100 asks");

// ── Finish ──
const bench = (sets: CheckedExercise["sets"]): CheckedExercise => ({ identity: "bench press", assisted: false, sets });
const session: CheckedExercise[] = [
  bench([{ done: true, kg: 100 }, { done: true, kg: 1000 }, { done: false, kg: 1000 }]),
  { identity: "squat", assisted: false, sets: [{ done: true, kg: 1400 }] },
  { identity: "", assisted: false, sets: [{ done: true, kg: 5000 }] },
];
const best = (id: string) => ({ "bench press": 100, squat: 140 } as Record<string, number>)[id];
eq(setsToCheck(session, best).map(f => [f.exIndex, f.setIndex]), [[0, 1], [1, 0]], "Finish: ticked sets that ask, card by card (an unticked one doesn't)");

const confirmedOnOne: CheckedExercise[] = [
  bench([{ done: true, kg: 1000, okKg: 1000 }]),
  bench([{ done: true, kg: 1000 }]),
];
eq(confirmedKgOf(confirmedOnOne, "bench press"), [1000], "confirmed weights across an exercise's cards");
eq(setsToCheck(confirmedOnOne, best), [], "Finish: a weight said to be right on one card isn't asked about on another");
eq(setsToCheck([bench([{ done: true, kg: 9000, okKg: 1000 }])], best).length, 1, "Finish: a weight changed since it was confirmed is checked again (by the confirmed one)");
eq(setsToCheck([bench([{ done: true, kg: 900, okKg: 1000 }])], best).length, 0, "Finish: one under the confirmed weight doesn't ask");

// ── Words ──
eq(weightCheckMessage("Bench Press", { kg: 1000, bestKg: 100 }, true),
  "1000 kg on Bench Press is 10× your best of 100 kg. Is that right?", "one set, against its best");
eq(weightCheckMessage("Bench Press", { kg: 1000, bestKg: null }, true),
  "1000 kg is a lot for Bench Press. Is that right?", "one set, no best");
eq(weightCheckMessage("Bench Press", { kg: lb1000, bestKg: parseFloat(parseWeightToKg("100", false)) }, false),
  "1000 lbs on Bench Press is 10× your best of 100 lbs. Is that right?", "in pounds");
eq(weightChecksMessage([
  { name: "Bench Press", check: { kg: 1000, bestKg: 100 } },
  { name: "Squat", check: { kg: 1400, bestKg: null } },
], true), "Bench Press: 1000 kg, 10× your best\nSquat: 1400 kg\n\nAre these right?", "several, one line each");
for (const text of [
  weightCheckMessage("Bench Press", { kg: 1000, bestKg: 100 }, true),
  weightChecksMessage([{ name: "A", check: { kg: 1000, bestKg: 100 } }, { name: "B", check: { kg: 900, bestKg: null } }], false),
]) eq(text.includes("—"), false, "no em dashes");

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ typo guard rules hold");
