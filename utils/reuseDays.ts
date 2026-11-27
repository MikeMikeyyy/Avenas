// utils/reuseDays.ts
//
// Reusing a day in the program builder (user request, 2026-11-22: "a section
// that also lets you pick workout days from another program to re-use"; the
// design picked on the Saved Workouts canvas, row 4). Setup's card above the
// Cycle Pattern has From Other Programs and From Saved Workouts, each opening
// the builder's ReuseDaySheet, and a day picked in it is copied onto this
// program's cycle. Pure, so scripts/verify-reuse-days.ts covers it.
//
//   - A source (DaySource) is a name and its exercises: a saved workout's as
//     it's saved (utils/savedWorkouts.ts: set rows, holds, supersets and rest,
//     never numbers), or a day of another of your programs as it is there
//     (its sets with their reps and weights, each in the unit it was typed in,
//     its rest, holds, supersets and notes). Never the program being edited,
//     never an archived one (reusablePrograms).
//   - A tick puts a copy on the next open day (openDayFor, withSourceOnDay);
//     a ticked one's + puts another on the next. Each copy has its own ids and
//     supersets (withFreshIds), so changing one leaves the others.
//   - Ticked is read off the days, never kept beside them (daysOfSources,
//     dayStillHolds): a training day holds a source while it has its name and
//     its exercises (the same ones in order, their set rows, holds, rest and
//     supersets). Numbers or notes put in or changed since don't make it
//     another workout, but an untick asks before they'd go (changedDays). A
//     day renamed, or with an exercise or set added, taken off or swapped, is
//     the program's own: no tick and no mark, and an untick leaves it alone.
//   - Where a day came from (dayFrom) is the first source holding it, saved
//     workouts before programs: a bookmark beside its name on Setup and "From
//     your saved workout" under it on Workouts, or the layers (Progress's
//     program icon) and "From <program>".

import { normaliseSets, type Exercise, type SavedProgram, type SavedWorkout, type WorkoutMap } from "../constants/programs";
import { dayExercises, dayIdAt, displayWorkoutName, normalizeDayIds, normalizeDayName, parseDayKey, workoutKey } from "./programDays";
import { sameExercises, sameWorkoutName, withFreshIds } from "./savedWorkouts";
import { exerciseIdentity } from "./exerciseNames";
import { normalRpe } from "./setMarks";

/** The longest cycle the builder makes (its CYCLE DAYS stepper). */
export const MAX_CYCLE_DAYS = 14;

/** What the builder's Setup holds of its cycle. */
export type BuilderCycle = {
  cyclePattern: string[];
  isTrainingDay: boolean[];
  dayIds: string[];
  workouts: WorkoutMap;
};

/** Something a day can be copied from. */
export type DaySource = {
  /** Which one it is: "saved:<saved workout id>", "day:<program id>:<day id>". */
  key: string;
  /** The name the day it's put on takes. */
  name: string;
  exercises: Exercise[];
  from:
    | { kind: "saved" }
    /** `index`: its place in that program's cycle. */
    | { kind: "program"; programId: string; programName: string; index: number };
};

/** A saved workout as a source. */
export function savedSource(saved: SavedWorkout): DaySource {
  return { key: `saved:${saved.id}`, name: displayWorkoutName(saved.name), exercises: saved.exercises, from: { kind: "saved" } };
}

/** An exercise as it's copied: its sets in the shape they have now (never the
 *  legacy counts: constants/programs.ts normaliseSets), each set its own. */
function asCopied(ex: Exercise): Exercise {
  const { warmupSets: _warmups, workingSets: _working, reps: _reps, ...rest } = ex;
  return { ...rest, sets: normaliseSets(ex).map(s => ({ ...s })) };
}

/** A program's days that can be copied: its training days with exercises, in
 *  cycle order, each as it is there. */
export function programSources(program: SavedProgram): DaySource[] {
  const out: DaySource[] = [];
  program.cyclePattern.forEach((label, index) => {
    const name = (label ?? "").trim();
    if (!name || normalizeDayName(name) === "rest") return;
    const exercises = dayExercises(program.workouts, index, name).map(asCopied);
    if (exercises.length === 0) return;
    out.push({
      key: `day:${program.id}:${dayIdAt(program, index)}`,
      name,
      exercises,
      from: { kind: "program", programId: program.id, programName: program.name, index },
    });
  });
  return out;
}

/** The programs From Other Programs lists: every one with a day to copy, but
 *  the one being edited (`exceptId`) and the archived ones, in My Programs'
 *  order (the active one first, then the rest as they're kept). */
export function reusablePrograms(programs: readonly SavedProgram[], exceptId?: string): SavedProgram[] {
  const offered = programs.filter(p => p.id !== exceptId && !p.archivedAt && programSources(p).length > 0);
  return [...offered.filter(p => p.status === "active"), ...offered.filter(p => p.status !== "active")];
}

/** Day `index`'s exercises, under whatever key it's stored. */
function exercisesOn(workouts: WorkoutMap, index: number): Exercise[] {
  for (const [key, list] of Object.entries(workouts)) {
    if (parseDayKey(key)?.idx === index) return list ?? [];
  }
  return [];
}

/** The day a copy goes on: the first training day with no name and no
 *  exercises. With none, a rest day becomes its training day, so the cycle
 *  keeps its length (a week stays a week: four saved workouts in the default
 *  cycle are four on, three off, not an eighth day): the first after the last
 *  training day, else the first of them. With no rest day either, "new" for a
 *  day added at the end, or null once the cycle is MAX_CYCLE_DAYS long. */
export function openDayFor(cycle: BuilderCycle): number | "new" | null {
  const days = cycle.cyclePattern.length;
  const empty = (i: number) => !(cycle.cyclePattern[i] ?? "").trim() && exercisesOn(cycle.workouts, i).length === 0;
  for (let i = 0; i < days; i++) {
    if (cycle.isTrainingDay[i] && empty(i)) return i;
  }
  let lastTraining = -1;
  for (let i = 0; i < days; i++) if (cycle.isTrainingDay[i]) lastTraining = i;
  const rest = (i: number) => !cycle.isTrainingDay[i] && empty(i);
  for (let i = lastTraining + 1; i < days; i++) if (rest(i)) return i;
  for (let i = 0; i <= lastTraining; i++) if (rest(i)) return i;
  return days < MAX_CYCLE_DAYS ? "new" : null;
}

/** Where a key's day is in the cycle, a key that isn't one's last. */
const placeOf = (key: string) => parseDayKey(key)?.idx ?? Number.MAX_SAFE_INTEGER;

/** `cycle` with a copy of `source` on day `at` (a day open for it, or "new"
 *  for one added at the end): a training day of its name, its exercises its
 *  own. The map stays in cycle order: Workouts lists the days in the map's
 *  order, and a day put on day 2 after day 3's was listed after it. */
export function withSourceOnDay(cycle: BuilderCycle, at: number | "new", source: DaySource, idPrefix: string): BuilderCycle & { index: number } {
  const index = at === "new" ? cycle.cyclePattern.length : at;
  const length = Math.max(cycle.cyclePattern.length, index + 1);
  const cyclePattern = Array.from({ length }, (_, i) => (i === index ? source.name : cycle.cyclePattern[i] ?? ""));
  const isTrainingDay = Array.from({ length }, (_, i) => (i === index ? true : cycle.isTrainingDay[i] ?? false));
  const entries = Object.entries(cycle.workouts).filter(([key]) => parseDayKey(key)?.idx !== index);
  entries.push([workoutKey(index, cyclePattern[index].trim() || "Workout"), withFreshIds(source.exercises, idPrefix)]);
  entries.sort((a, b) => placeOf(a[0]) - placeOf(b[0]));
  const workouts: WorkoutMap = Object.fromEntries(entries);
  return { cyclePattern, isTrainingDay, dayIds: normalizeDayIds(cycle.dayIds, length), workouts, index };
}

/** `cycle` with day `index` open again: no name, no exercises, still a
 *  training day (an untick). */
export function withDayOpened(cycle: BuilderCycle, index: number): BuilderCycle {
  const cyclePattern = cycle.cyclePattern.map((n, i) => (i === index ? "" : n));
  const workouts: WorkoutMap = {};
  for (const [key, list] of Object.entries(cycle.workouts)) {
    if (parseDayKey(key)?.idx !== index) workouts[key] = list;
  }
  return { ...cycle, cyclePattern, workouts };
}

/** Whether day `index` still holds `source`: its name, and its exercises as
 *  they were copied, numbers and notes aside (utils/savedWorkouts.ts
 *  sameExercises). */
export function dayStillHolds(cycle: BuilderCycle, index: number, source: DaySource): boolean {
  return sameWorkoutName(cycle.cyclePattern[index] ?? "", source.name)
    && sameExercises(exercisesOn(cycle.workouts, index), source.exercises);
}

/** The training days holding `source`, in order: one can be on several (user
 *  request, 2026-11-21: Push on day 1 and day 4, one of them then changed a
 *  little). */
export function daysHolding(cycle: BuilderCycle, source: DaySource): number[] {
  const out: number[] = [];
  for (let i = 0; i < cycle.cyclePattern.length; i++) {
    if (cycle.isTrainingDay[i] && dayStillHolds(cycle, i, source)) out.push(i);
  }
  return out;
}

/** The days each source is on (by key; one on none isn't in it), for every
 *  tick and mark at once. A day's exercises are only compared with a source
 *  of its name, so it's cheap on every keystroke. */
export function daysOfSources(cycle: BuilderCycle, sources: readonly DaySource[]): Map<string, number[]> {
  const nameKey = (name: string) => normalizeDayName(displayWorkoutName(name));
  const daysNamed = new Map<string, number[]>();
  cycle.cyclePattern.forEach((name, i) => {
    if (!cycle.isTrainingDay[i]) return;
    const k = nameKey(name);
    daysNamed.set(k, [...(daysNamed.get(k) ?? []), i]);
  });
  const out = new Map<string, number[]>();
  for (const s of sources) {
    const days = (daysNamed.get(nameKey(s.name)) ?? []).filter(i => sameExercises(exercisesOn(cycle.workouts, i), s.exercises));
    if (days.length > 0) out.set(s.key, days);
  }
  return out;
}

/** Where each day came from: the first of `sources` holding it (saved
 *  workouts are listed first). `on` is daysOfSources'. */
export function dayFrom(sources: readonly DaySource[], on: ReadonlyMap<string, readonly number[]>): Map<number, DaySource> {
  const out = new Map<number, DaySource>();
  for (const s of sources) {
    for (const day of on.get(s.key) ?? []) {
      if (!out.has(day)) out.set(day, s);
    }
  }
  return out;
}

/** Everything about a day's exercises the builder edits, ids aside: each by
 *  identity, its sets with their numbers and marks, hold, rest, notes, and which share a
 *  superset. A number cleared back to nothing reads as never typed. */
function copiedAs(exercises: readonly Exercise[]): string {
  const groups = new Map<string, number>();
  const text = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());
  return JSON.stringify(exercises.map(ex => {
    let group: number | null = null;
    if (ex.supersetId) {
      group = groups.get(ex.supersetId) ?? groups.size;
      groups.set(ex.supersetId, group);
    }
    return [
      exerciseIdentity(ex),
      normaliseSets(ex).map(s => [
        s.type,
        text(s.weightKg),
        text(s.weightKg) ? s.weightUnit ?? null : null,
        s.repMode ?? "target",
        text(s.reps),
        text(s.repsMin),
        text(s.repsMax),
        // Its marks (utils/setMarks.ts): a Target Effort put on since was
        // taken off by an untick without asking.
        s.drop === true,
        normalRpe(s.rpe) ?? null,
      ]),
      ex.isIsometric === true,
      ex.restSeconds ?? null,
      text(ex.programNotes),
      group,
    ];
  }));
}

/** The days holding `source` that have numbers or notes put in or changed
 *  since it was copied: an untick asks before they go. */
export function changedDays(cycle: BuilderCycle, source: DaySource): number[] {
  const asCopiedNow = copiedAs(source.exercises);
  return daysHolding(cycle, source).filter(i => copiedAs(exercisesOn(cycle.workouts, i)) !== asCopiedNow);
}

/** `cycle` with `source` unticked: every day holding it open again
 *  (withDayOpened). A day that's the program's own now stays. */
export function withSourceTakenOff(cycle: BuilderCycle, source: DaySource): BuilderCycle {
  return daysHolding(cycle, source).reduce((c, i) => withDayOpened(c, i), cycle);
}

/** The days it's on, said short: "Day 1", "Days 1, 4". */
export function daysInWords(days: readonly number[]): string {
  return days.length === 1 ? `Day ${days[0] + 1}` : `Days ${days.map(d => d + 1).join(", ")}`;
}
