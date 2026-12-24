// utils/logWorkout.ts
//
// Log Workout's exercises (app/log-workout.tsx: a session entered after the
// fact, from the Journal): a program day's as the page opens them, and what
// its Save writes. Pure, so the solo flows run the page's own load and save.
//
// Supersets (utils/supersets.ts; user request, 2026-11-15): the day's come
// with it, so a session logged afterwards is joined as one done on the Workout
// tab is, and Superset With in a card's exercise sheet (components/
// ExerciseSheet.tsx, from its ···, as on the Workout tab) pairs
// exercises for this log alone, like a swap: the program keeps its own. There's
// no rest or round order here, only the numbers after the fact, so a superset
// is the pairing saved.
//
// Its workout can change on the page (user request, 2026-12-20: Workout
// Options as on the Workout tab): another of the date's program days, or a
// custom workout, new or one of the saved ones (LogDay). What was entered for
// the one it leaves is asked about first (logHasEntries, logGoesMessage) and
// goes; the time picked stays, being when the workout was done, whichever it
// was.

import { normaliseSets, type CompletedExercise, type Exercise, type ProgramSet, type SavedProgram } from "../constants/programs";
import { parseWeightToKg } from "./units";
import { cleanSupersets, supersetIdsOf } from "./supersets";
import { marksFor, programSetsForRows, withEffort, withKindTapped, type EffortPick } from "./setMarks";
import { setRowKey } from "./setRows";
import { indexOfDayId, workoutKey } from "./programDays";
import { withFreshIds } from "./savedWorkouts";

/** The workout Log Workout is entering: the day the Journal's Log a Workout
 *  picked, or what its Workout Options put in its place. */
export type LogDay = {
  /** Its name, as the page heads it and the session is saved under. */
  workoutName: string;
  /** The program whose day it is, "" for a custom workout. */
  programId: string;
  /** Its slot in that program (ProgramDayRef.dayId), "" for a custom workout
   *  (or a link that gave none, which goes by its name). */
  dayId: string;
  /** The program a custom workout is added to ("Add to"), "" for none. */
  addToProgramId: string;
  /** The saved workout a custom one was begun from (CompletedWorkout.savedId). */
  savedId?: string;
};

/** What the page opens: the day, and a saved workout's exercises when one is
 *  begun there (its own are read from the program). */
export type LogOpening = { day: LogDay; saved?: readonly Exercise[] };

/** A program's day picked again: nothing to change, and nothing to lose. A
 *  custom workout is never the same one twice: begun again, it starts afresh,
 *  as on the Workout tab (utils/heldSession.ts dayPickOver). */
export function sameLogDay(now: LogDay, picked: LogDay): boolean {
  return !!now.programId && !!now.dayId && now.programId === picked.programId && now.dayId === picked.dayId;
}

/** Whether anything's been entered: a set typed or ticked, or a note (an
 *  exercise's or the session's). What its draft keeps, and what changing the
 *  workout asks about before it goes. The time picked isn't: it stays. */
export function logHasEntries(exercises: readonly LogExercise[], notes: string): boolean {
  return notes.trim().length > 0 || exercises.some(ex =>
    ex.notes.trim().length > 0 ||
    ex.sets.some(s => s.weight.trim().length > 0 || s.reps.trim().length > 0 || s.done),
  );
}

/** What Log Workout asks before another workout takes the place of the one
 *  it's entering, everything typed for it going (the time picked stays). */
export function logGoesMessage(name: string): string {
  return `The sets and notes you've entered for "${name}" will be cleared. Do you want to continue?`;
}

/** Where Focus Mode opens: the first exercise with a set still to tick, or the
 *  last when every one is. */
export function firstOpenExercise(exercises: readonly LogExercise[]): number {
  const i = exercises.findIndex(ex => ex.sets.some(s => !s.done));
  return i === -1 ? Math.max(0, exercises.length - 1) : i;
}

/** A set as a card holds it: the numbers as typed, in the log's unit, and the
 *  program's set it was opened from (`programSet`). A drop set the program
 *  prescribes is one here too, and is saved as one (utils/setMarks.ts). What
 *  its placeholders show is the target of its kind and number among those its
 *  exercise's sets carry (logTargetsOf), so a set whose number is tapped to a
 *  warm-up reads the program's warm-up, and the sets after it their own.
 *
 *  `id` is the page's own, never saved (loggedExercises writes the set field by
 *  field): what its row on the card and in the exercise sheet go by, so a set
 *  added among the warm-ups or taken out of the middle in the sheet is always
 *  that one, and the rows round it keep their boxes. Absent only on a set from
 *  a draft kept before it was there, given one as the draft's read
 *  (withLogSetIds). */
export type LogSet = { id?: string; type: "warmup" | "working"; weight: string; reps: string; done: boolean; programSet?: ProgramSet; drop?: true; failure?: true; rpe?: number };

export type LogExercise = {
  id: string;
  name: string;
  /** Which custom exercise it is (CompletedExercise.customId). */
  customId?: string;
  sets: LogSet[];
  notes: string;
  programNotes?: string;
  isIsometric?: boolean;
  /** What this was swapped in for; saved as CompletedExercise.swappedFrom. */
  swappedFrom?: string;
  swappedFromId?: string;
  /** Which program exercise this is: its id in the day's template. `id` above
   *  is the page's own row id, freshly made, so the program's is kept here.
   *  Absent for one added here. Saved as CompletedExercise.programExerciseId. */
  programExerciseId?: string;
  /** Done in rounds with the ones beside it with the same id: the day's
   *  superset, or one made here. Saved only where it's real. */
  supersetId?: string;
};

/** A card's own id. */
export function makeLogId(): string {
  return `lex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

let setsMade = 0;
/** A set's own id on the page (LogSet.id). */
export function makeLogSetId(): string {
  setsMade += 1;
  return `lset_${Date.now()}_${setsMade}`;
}

/** `exercises` with an id on every set: a draft kept before sets had them. The
 *  same list when every set has one. */
export function withLogSetIds(exercises: LogExercise[], makeId: () => string = makeLogSetId): LogExercise[] {
  if (exercises.every(ex => ex.sets.every(s => !!s.id))) return exercises;
  return exercises.map(ex => (ex.sets.every(s => !!s.id) ? ex : { ...ex, sets: ex.sets.map(s => (s.id ? s : { ...s, id: makeId() })) }));
}

/** A set added on the page (an exercise added, or a set from its sheet): empty
 *  with no target, and ticked, as Log Workout's added sets have always been,
 *  the workout being done already. */
export function addedLogSet(kind: "warmup" | "working" | "drop", makeId: () => string = makeLogSetId): LogSet {
  return {
    id: makeId(),
    type: kind === "warmup" ? "warmup" : "working",
    weight: "", reps: "", done: true,
    ...(kind === "drop" ? { drop: true as const } : {}),
  };
}

/** `sets` with an added one (addedLogSet) from the exercise sheet, where the
 *  Workout tab adds it (utils/loggedEdit.ts withSetAdded): a warm-up after the
 *  last warm-up, a working set or a drop set at the end. */
export function withLogSetAdded(sets: readonly LogSet[], kind: "warmup" | "working" | "drop", makeId: () => string = makeLogSetId): LogSet[] {
  const set = addedLogSet(kind, makeId);
  if (kind !== "warmup") return [...sets, set];
  let at = sets.length;
  while (at > 0 && sets[at - 1].type !== "warmup") at -= 1;
  return [...sets.slice(0, at), set, ...sets.slice(at)];
}

/** `sets` without the one whose row the exercise sheet took out, by its row
 *  key (utils/setRows.ts setRowKey: its id). An exercise keeps its only set. */
export function withoutLogSet(sets: readonly LogSet[], rowKey: string): LogSet[] {
  if (sets.length <= 1) return [...sets];
  const keys = logSetKeys(sets);
  return sets.filter((_, i) => keys[i] !== rowKey);
}

/** `sets` with the one the exercise sheet's Rate step is on rated `pick` (an
 *  RPE, failure, or null to clear it; utils/setMarks.ts withEffort), by its
 *  row key, as a logged workout's page rates one (user request, 2026-12-23:
 *  the same there and here). Never a warm-up: nobody rates one (asWarmUp), and
 *  the sheet offers no Rate on it. Saved with the set's other marks
 *  (loggedExercises, marksFor), stored as RPE whichever way it reads. */
export function withLogSetRated(sets: readonly LogSet[], rowKey: string, pick: EffortPick): LogSet[] {
  const keys = logSetKeys(sets);
  return sets.map((s, i) => (keys[i] === rowKey && s.type !== "warmup" ? withEffort(s, pick) : s));
}

/** `sets` with the one whose number was tapped in the exercise sheet, by its
 *  row key: 1 → W → D → 1 where it stands (utils/setMarks.ts withKindTapped;
 *  user request, 2026-12-23), as a logged workout's. A set made a warm-up
 *  loses its effort; the exercise keeps a straight set. */
export function withLogSetTapped(sets: readonly LogSet[], rowKey: string, opts: { drops: boolean; hold: boolean }): LogSet[] {
  const at = logSetKeys(sets).indexOf(rowKey);
  return at < 0 ? [...sets] : withKindTapped(sets, at, opts);
}

/** Each set's target: the program's set of its kind and number among those
 *  the exercise's sets were opened from (utils/setMarks.ts programSetsForRows),
 *  never the one it was opened from, so a set tapped to a warm-up reads the
 *  program's warm-up (none, for most) and the straight sets after it the
 *  targets of their numbers; tapped back, each has its own again. A set added
 *  here has none of its own, and reads the target of its number if one is
 *  left over. */
export function logTargetsOf(sets: readonly LogSet[]): (ProgramSet | undefined)[] {
  return programSetsForRows(sets.flatMap(s => (s.programSet ? [s.programSet] : [])), sets);
}

/** Each set's row key, as the exercise sheet makes it (utils/setRows.ts
 *  setRowKey, its place among the sets of its type where it has no id): what
 *  the card's rows go by and what the sheet takes a set out by. */
export function logSetKeys(sets: readonly LogSet[]): string[] {
  const seen = { warmup: 0, working: 0 };
  return sets.map(s => setRowKey(s, s.type, seen[s.type]++));
}

/** A program day's exercises as Log Workout opens them: each set empty and
 *  unticked with the program's target as its placeholder, and the day's
 *  supersets. */
export function logExercisesFor(template: readonly Exercise[], makeId: () => string = makeLogId): LogExercise[] {
  return cleanSupersets(template.map((ex): LogExercise => ({
    id: makeId(),
    name: ex.name,
    ...(ex.customId ? { customId: ex.customId } : {}),
    sets: normaliseSets(ex).map((ps): LogSet => ({
      id: makeLogSetId(),
      type: ps.type, weight: "", reps: "", done: false, programSet: ps,
      ...(ps.drop && ps.type === "working" ? { drop: true as const } : {}),
    })),
    notes: "",
    programNotes: ex.programNotes,
    isIsometric: ex.isIsometric,
    programExerciseId: ex.id,
    ...(ex.supersetId ? { supersetId: ex.supersetId } : {}),
  })));
}

/** A day's exercises as Log Workout opens it with nothing entered yet: a
 *  program day's (its slot, by its id: a name lookup matches the FIRST day
 *  called "Upper", which loads the wrong one when the cycle has two; by its
 *  name for a link that gave no slot), a saved workout's begun here, copied
 *  (utils/savedWorkouts.ts withFreshIds) and none of them a program's, or none
 *  for a new custom workout, its exercises added as it's entered. */
export function logExercisesOfDay(
  { day, saved }: LogOpening,
  programs: readonly SavedProgram[],
  makeId: () => string = makeLogId,
): LogExercise[] {
  if (saved) {
    return logExercisesFor(withFreshIds(saved, `log_${Date.now()}`), makeId)
      .map(({ programExerciseId: _notTheProgram, ...ex }) => ex);
  }
  const prog = day.programId ? programs.find(p => p.id === day.programId) : undefined;
  if (!prog || !day.workoutName) return [];
  const slot = day.dayId ? indexOfDayId(prog, day.dayId) : -1;
  const template = slot >= 0
    ? prog.workouts[workoutKey(slot, prog.cyclePattern[slot] ?? day.workoutName)]
    : Object.entries(prog.workouts).find(([key]) =>
        key === day.workoutName || key.endsWith(`:${day.workoutName}`)
      )?.[1];
  // Each set empty with the program's target as its placeholder, and the
  // day's supersets with it.
  return template ? logExercisesFor(template, makeId) : [];
}

/** What Save writes: every set as it stands, the weights typed in the log's
 *  unit stored as kg, and a superset only where it's real (two or more side by
 *  side). */
export function loggedExercises(exercises: readonly LogExercise[], isKg: boolean): CompletedExercise[] {
  const supersets = supersetIdsOf(exercises);
  return exercises.map((ex, i) => ({
    name: ex.name,
    // Which custom exercise it was (utils/exerciseNames.ts exerciseIdentity).
    ...(ex.customId ? { customId: ex.customId } : {}),
    // Each with its marks, a drop set's only on a working set (marksFor).
    sets: ex.sets.map(s => ({ type: s.type, weight: parseWeightToKg(s.weight, isKg), reps: s.reps, done: s.done, ...marksFor(s, s.type) })),
    notes: ex.notes,
    ...(ex.swappedFrom ? { swappedFrom: ex.swappedFrom } : {}),
    ...(ex.swappedFrom && ex.swappedFromId ? { swappedFromId: ex.swappedFromId } : {}),
    ...(ex.programExerciseId ? { programExerciseId: ex.programExerciseId } : {}),
    // The Hold switch (CompletedExercise.isIsometric).
    ...(ex.isIsometric ? { isIsometric: true as const } : {}),
    // Done in rounds with the ones beside it (CompletedExercise.supersetId).
    ...(supersets[i] ? { supersetId: supersets[i] } : {}),
  }));
}
