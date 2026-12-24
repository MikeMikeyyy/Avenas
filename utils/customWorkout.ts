// utils/customWorkout.ts
//
// A custom workout: one begun on the Workout tab with no program's day behind
// it, named as it's begun. What the tab and the screens that make a program
// active share about it (user request, 2026-11-21):
//
//   - Begun, it isn't started: it starts as any session does (its clock, a
//     set ticked or typed, a session note), so it stays off the lock screen
//     till then, and a day that ends with nothing done in it saves nothing
//     (its draft is `planned`: utils/unfinishedSession.ts). Till it starts,
//     the day's pick it wrote (customPick) is what keeps it on the tab
//     (utils/heldSession.ts), and Home names the day by it.
//   - The + on it renames it (the name alone), resets it (every exercise, set
//     and note out, its clock stopped), deletes it (as if it was never begun),
//     and with no program active opens My Programs.
//   - Its bin clears what was logged in it and keeps its name and exercises
//     (withSetsCleared), as a program day's bin starts the day again from the
//     program.
//   - A program made active replaces it, asking first once it's started
//     (heldCustomWorkout, customWorkoutGoes; app/programs.tsx, app/new-program.tsx).
//
// Pure, so scripts/verify-unfinished-session.ts covers it.

import type { DayOverride } from "./workout";
import { somethingToLose, type DraftSet, type WorkoutDraft } from "./unfinishedSession";
import { displayWorkoutName } from "./programDays";

/** The name a custom workout left unnamed takes. */
export const CUSTOM_WORKOUT_NAME = "Custom Workout";

/** The day's pick a custom workout writes as it's begun and as it's renamed. */
export function customPick(date: string, name: string): DayOverride {
  return { date, workoutName: name, custom: true };
}

/** A session's log with what was logged in it gone, as a custom workout's bin
 *  leaves it: every set empty and unticked, each exercise's note cleared, and
 *  every exercise keeping its sets, warm-ups and all. */
export function withSetsCleared<
  S extends DraftSet & { untickedAt?: number },
  L extends { warmup: S[]; working: S[]; notes: string },
>(log: Record<string, L>): Record<string, L> {
  // How hard a set was goes with what was logged on it; a drop set stays one,
  // part of the workout's shape (utils/setMarks.ts).
  const cleared = (sets: S[]): S[] =>
    sets.map(s => ({ ...s, weight: "", reps: "", done: false, doneAt: undefined, untickedAt: undefined, rpe: undefined, failure: undefined }));
  const out: Record<string, L> = {};
  for (const [id, exLog] of Object.entries(log)) {
    out[id] = { ...exLog, warmup: cleared(exLog.warmup), working: cleared(exLog.working), notes: "" };
  }
  return out;
}

/** The custom workout the Workout tab holds, read from its saved session
 *  (utils/unfinishedSessionStore.ts loadDraft): its name, and whether it's
 *  started (a clock going says so too, which the caller reads), or has a note
 *  typed on one of its exercises, which is asked about the same way
 *  (utils/unfinishedSession.ts somethingToLose). Null when the tab holds none,
 *  or holds a program's day. */
export function heldCustomWorkout(draft: WorkoutDraft | null): { name: string; started: boolean } | null {
  if (!draft?.isFreeWorkout) return null;
  return { name: displayWorkoutName(draft.workoutInfo.name), started: somethingToLose(!draft.planned, draft.log ?? {}) };
}

/** What the prompt to make `programName` active says of the started custom
 *  workout it deletes: alone, or after what it says of the active program it
 *  replaces (`afterProgram`). */
export function customWorkoutGoes(customName: string, programName: string, afterProgram: boolean): string {
  return afterProgram
    ? `"${customName}", the custom workout you started, is deleted too, with anything logged in it.`
    : `Making "${programName}" active deletes "${customName}", the custom workout you started, with anything logged in it.`;
}
