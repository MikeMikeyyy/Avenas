// utils/exerciseSwap.ts
//
// An exercise swapped for another in its place, on each page that does it: the
// Workout tab and Log Workout (for that session alone) and the builder (in the
// program). What stays in the place, and what goes with the old exercise.
//
// A note belongs to the exercise it was written on (user request, 2026-12-21:
// "today for my 5th exercise it had the note on it for an exercise I swapped
// out last week. I dont think it should do that"), so a swap never leaves one
// on the exercise that takes its place:
//
//   - The note typed for it in the session is cleared, with its sets. The
//     question that asks to swap says so first (swapClears): they used to go
//     without a word.
//   - The program's own note on it (Exercise.programNotes: the builder's, a
//     trainer's, the AI's) isn't shown on what's swapped in for the day
//     (programNoteOf), and is there again if it's swapped back.
//   - The builder's swap takes it out of the program with the exercise
//     (swapInProgram). It used to stay, and the new exercise wore it every week.
//
// Last time's note keeps to the same rule (utils/workout.ts
// buildPrevNoteLookup). A logged workout's edit is the one swap that keeps the
// note: it corrects which exercise was done, and the note was written about
// doing it (app/workout-detail.tsx).
//
// Pure, so scripts/verify-exercise-notes.ts runs what the pages run.

import type { Exercise } from "../constants/programs";
import { customIdentity } from "./customExerciseDetails";
import { exerciseIdentity, sameExercise, type ExerciseRef } from "./exerciseNames";
import { makeLogSetId, type LogExercise, type LogSet } from "./logWorkout";
import type { DraftExercise, DraftSet } from "./unfinishedSession";
import { swapOrigin } from "./workout";

/** A custom exercise's details carried in a program (`customDetails`), when
 *  they're the new exercise's. The old one's go with it: kept, they stood for
 *  the new one (a program's custom barbell lift changed to Hack Squat kept its
 *  bar in the plate calculator, utils/plates.ts plateKindFor). */
function detailsFor(ex: Exercise, next: ExerciseRef): Pick<Exercise, "customDetails"> {
  return ex.customDetails && customIdentity(ex.customDetails) === exerciseIdentity(next)
    ? { customDetails: ex.customDetails }
    : {};
}

/** The Workout tab's: another exercise in its place, for today's session. It
 *  keeps the place (programExerciseId) and the program's targets, and what the
 *  program had there (swapOrigin), so swapping back is the original again. */
export function swapInSession(ex: DraftExercise, next: ExerciseRef): DraftExercise {
  const { customDetails: _old, ...rest } = ex;
  return { ...rest, name: next.name, customId: next.customId, ...swapOrigin(ex, next), ...detailsFor(ex, next) };
}

/** ...and its rows: as many of each kind as the old one had, a drop set still
 *  one, each of them new (`makeSet`), and no note. */
export function rowsForSwap<S extends DraftSet>(
  was: { warmup: readonly S[]; working: readonly S[] },
  makeSet: () => S,
): { warmup: S[]; working: S[]; notes: string } {
  return {
    warmup: was.warmup.map(() => makeSet()),
    working: was.working.map(s => (s.drop ? { ...makeSet(), drop: true as const } : makeSet())),
    notes: "",
  };
}

/** Log Workout's, the same: the sets keep their count, their kinds and the
 *  program's targets (the placeholders), and start empty and unticked like a
 *  program day's, so typing weight and reps ticks them as usual. */
export function swapInLog(ex: LogExercise, next: ExerciseRef): LogExercise {
  return {
    ...ex,
    name: next.name,
    customId: next.customId,
    // New sets, each with an id of its own (LogSet.id), as the Workout tab's
    // swap makes (rowsForSwap).
    sets: ex.sets.map((s): LogSet => ({
      id: makeLogSetId(),
      type: s.type, weight: "", reps: "", done: false, programSet: s.programSet,
      ...(s.drop ? { drop: true as const } : {}),
    })),
    notes: "",
    ...swapOrigin(ex, next),
  };
}

/** The builder's: only the exercise changes. Its sets stay as they are,
 *  warm-ups, target weights, reps and ranges included, with its rest, its Hold
 *  setting and its id, which is its place in the day. Its note goes with it. */
export function swapInProgram(ex: Exercise, next: ExerciseRef): Exercise {
  if (sameExercise(ex, next)) return ex;
  const { customDetails: _old, customId: _was, programNotes: _itsNote, ...rest } = ex;
  return { ...rest, name: next.name, ...(next.customId ? { customId: next.customId } : {}), ...detailsFor(ex, next) };
}

/** The program's note to show on a session's exercise: its own, while it's
 *  still the exercise the note was written for. */
export function programNoteOf(ex: { programNotes?: string; swappedFrom?: string }): string | undefined {
  return ex.swappedFrom ? undefined : ex.programNotes || undefined;
}

/** What a swap clears of `name`'s, said in the question that asks
 *  (components/ExercisePicker.tsx): the sets with a number or a tick in them
 *  and the note. "" when there's nothing to lose. The builder's sets stay, so
 *  it passes none. */
export function swapClears(
  name: string,
  sets: readonly { weight: string; reps: string; done: boolean }[],
  note: string | undefined,
): string {
  const noted = !!note?.trim();
  if (sets.some(s => s.done || !!s.weight.trim() || !!s.reps.trim())) {
    return `The sets${noted ? " and note" : ""} you've entered for ${name} will be cleared.`;
  }
  return noted ? `The note on ${name} will be cleared.` : "";
}
