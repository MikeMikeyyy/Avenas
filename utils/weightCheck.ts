// utils/weightCheck.ts
//
// The typo guard (user request, 2026-11-26): a weight far past anything the
// exercise has been lifted at is asked about before it's logged. A stray extra
// digit (100 typed 1000) or a missed decimal point (62.5 typed 625) became a
// set, a PR trophy, a Home PR card and a Heaviest record, and the next
// session's "last time" filled 1000 back in, so one slip carried on.
//
// When it asks: a set at TYPO_TIMES its exercise's best or more (the best a PR
// has to beat, utils/achievements.ts bestLiftsBefore); with no best to measure
// by (a first time, an exercise only done at bodyweight, an assisted one, whose
// best is the least help, utils/assisted.ts), over TYPO_CEILING_KG. A weight
// said to be right is never asked about again in that session, on that set or
// any other of the exercise, and becomes the best a later set is measured by.
//
// Where: the Workout tab asks as a set is ticked (its checkbox, the timer's
// tick), and again at Finish for a set ticked where nothing can ask (the lock
// screen); Log Workout, whose sets tick themselves as they're typed, asks at
// Save. The questions are utils/weightCheckPrompt.ts.
//
// Pure + RN-free (scripts/verify-weight-check.ts). Copy rule: no em dashes.

import { SAME_KG, formatWeightForDisplay, unitLabel, unitOf } from "./units";

/** A set this many times its exercise's best asks first: an extra digit is
 *  10×, and real progress never jumps 5× in one go (user decision, 2026-11-26). */
export const TYPO_TIMES = 5;

/** With no best to measure by, a set over this asks first: about the
 *  heaviest deadlift ever lifted. */
export const TYPO_CEILING_KG = 500;

/** A weight that asks: `kg`, and the best it was measured by (null: none,
 *  it was over TYPO_CEILING_KG). */
export type WeightCheck = { kg: number; bestKg: number | null };

/**
 * Whether a set's weight (`kg`, utils/units.ts loggedKg: null for none) asks
 * first. `bestKg`: its exercise's best from before the session, undefined for
 * none. `confirmedKg`: weights already said to be right this session on the
 * exercise. Null: it doesn't ask.
 */
export function weightCheckOf(
  kg: number | null,
  bestKg: number | undefined,
  assisted: boolean,
  confirmedKg: readonly number[] = [],
): WeightCheck | null {
  if (kg === null || kg <= 0) return null;
  if (confirmedKg.some(c => Math.abs(c - kg) < SAME_KG)) return null;
  if (assisted) return kg > TYPO_CEILING_KG ? { kg, bestKg: null } : null;
  const known = [...(bestKg !== undefined && bestKg > 0 ? [bestKg] : []), ...confirmedKg.filter(c => c > 0)];
  if (known.length === 0) return kg > TYPO_CEILING_KG ? { kg, bestKg: null } : null;
  const best = Math.max(...known);
  return kg >= best * TYPO_TIMES ? { kg, bestKg: best } : null;
}

/** A set as the guard reads it: ticked or not, its weight in kg (null for
 *  none), and the weight said to be right on it, if one was. */
export type CheckedSet = { done: boolean; kg: number | null; okKg?: number };
/** An exercise as the guard reads it, by its identity (exerciseIdentity), so
 *  an exercise on two cards is one. */
export type CheckedExercise = { identity: string; assisted: boolean; sets: readonly CheckedSet[] };

/** The weights said to be right this session on exercise `identity`, on any
 *  of its cards. */
export function confirmedKgOf(exercises: readonly CheckedExercise[], identity: string): number[] {
  const out: number[] = [];
  for (const ex of exercises) {
    if (ex.identity !== identity) continue;
    for (const s of ex.sets) if (s.okKg !== undefined) out.push(s.okKg);
  }
  return out;
}

/** A ticked set whose weight asks, by its card and its row there. */
export type FlaggedSet = { exIndex: number; setIndex: number; check: WeightCheck };

/**
 * Every ticked set whose weight asks and hasn't been said to be right, card by
 * card in order: what Finish asks about. `bestOf`: an exercise's best from
 * before the session, undefined for none.
 */
export function setsToCheck(
  exercises: readonly CheckedExercise[],
  bestOf: (identity: string) => number | undefined,
): FlaggedSet[] {
  const out: FlaggedSet[] = [];
  exercises.forEach((ex, exIndex) => {
    if (!ex.identity) return;
    const confirmed = confirmedKgOf(exercises, ex.identity);
    ex.sets.forEach((s, setIndex) => {
      if (!s.done) return;
      const check = weightCheckOf(s.kg, bestOf(ex.identity), ex.assisted, confirmed);
      if (check) out.push({ exIndex, setIndex, check });
    });
  });
  return out;
}

/** A weight as the question says it, in the person's unit. */
function shown(kg: number, isKg: boolean): string {
  return `${formatWeightForDisplay(String(kg), isKg)} ${unitLabel(unitOf(isKg))}`;
}

/** The question about one set: "1000 kg on Bench Press is 10× your best of
 *  100 kg. Is that right?" */
export function weightCheckMessage(name: string, check: WeightCheck, isKg: boolean): string {
  if (check.bestKg === null) return `${shown(check.kg, isKg)} is a lot for ${name}. Is that right?`;
  const times = Math.round(check.kg / check.bestKg);
  return `${shown(check.kg, isKg)} on ${name} is ${times}× your best of ${shown(check.bestKg, isKg)}. Is that right?`;
}

/** The question about several, one line each, as Finish asks it. */
export function weightChecksMessage(items: readonly { name: string; check: WeightCheck }[], isKg: boolean): string {
  if (items.length === 1) return weightCheckMessage(items[0].name, items[0].check, isKg);
  const lines = items.map(({ name, check }) => check.bestKg === null
    ? `${name}: ${shown(check.kg, isKg)}`
    : `${name}: ${shown(check.kg, isKg)}, ${Math.round(check.kg / check.bestKg)}× your best`);
  return `${lines.join("\n")}\n\nAre these right?`;
}
