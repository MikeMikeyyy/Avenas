// utils/savedWorkouts.ts
//
// Custom workouts kept to do again, or to build a program from (user request,
// 2026-11-21; SavedWorkout in constants/programs.ts). Pure, so
// scripts/verify-saved-workouts.ts covers it; utils/savedWorkoutStore.ts keeps
// them on the phone and in the backup.
//
//   - What's kept (savedExercises): the exercises in a program day's shape,
//     each set row by its kind (warm-up or working), holds, supersets and rest.
//     Never the numbers: last time's show beside each set wherever it's done,
//     a session in no program answering for a day of its name
//     (utils/workout.ts sessionIsOnDay), a program day built from it included.
//   - Up to SAVED_WORKOUTS_MAX: every one fits on the Custom Workout sheet
//     without scrolling (user decision, 2026-11-21). With that many kept,
//     saving another makes room first (roomNeeded, Make Room). A merge with
//     the account's other phone can bring more: then more must go before the
//     next is saved, never any by itself.
//   - One of each name, as the Workout tab shows it (sameWorkoutName): saving
//     under a name already kept replaces that one or keeps both (freeName,
//     "Arms 2").
//   - Used, it's copied (withFreshIds): a session or a program day gets its own
//     exercises, its own superset ids, and changes apart from the saved one.
//   - The program builder copies one onto a day as it does a day of another
//     program (utils/reuseDays.ts: From Saved Workouts, From Other Programs).

import type { CompletedWorkout, Exercise, ProgramSet, SavedWorkout } from "../constants/programs";
import { cleanSupersets } from "./supersets";
import { displayWorkoutName, normalizeDayName } from "./programDays";
import { exerciseIdentity } from "./exerciseNames";
import { MONTH_NAMES, addDaysYMD, fromYMD } from "./dates";

/** How many are kept. */
export const SAVED_WORKOUTS_MAX = 5;

/** One name, however it was typed or glued ("Custom WorkoutLegs"). */
export function sameWorkoutName(a: string, b: string): boolean {
  return normalizeDayName(displayWorkoutName(a)) === normalizeDayName(displayWorkoutName(b));
}

/** The one kept under `name`, other than `exceptId`. */
export function savedNamed(saved: readonly SavedWorkout[], name: string, exceptId?: string): SavedWorkout | undefined {
  return saved.find(s => s.id !== exceptId && sameWorkoutName(s.name, name));
}

/** The name a session is saved under: as it shows, a blank one "Custom Workout". */
export function savedNameOf(name: string): string {
  return displayWorkoutName(name).trim() || "Custom Workout";
}

/**
 * Whether a session is its saved workout as it's saved: begun from it, or
 * saved since (`savedId`), its name and exercises unchanged (numbers aside,
 * which a saved workout doesn't keep). Save Workout isn't offered then, on the
 * + or the finish summary (user request, 2026-11-21: "if i save a custom
 * workout once, it should not have any save workouts anywhere again ... only
 * unless we make changes"); changed, it's offered, and asks to update it or
 * save it as new. False once the saved one has gone.
 */
export function isSavedAsIs(req: { name: string; exercises: readonly Exercise[]; savedId?: string }, saved: readonly SavedWorkout[]): boolean {
  const from = req.savedId ? saved.find(s => s.id === req.savedId) : undefined;
  return !!from && sameWorkoutName(from.name, savedNameOf(req.name)) && sameExercises(from.exercises, req.exercises);
}

/** `name`, or the first of "name 2", "name 3"… none kept has (Keep Both). */
export function freeName(saved: readonly SavedWorkout[], name: string, exceptId?: string): string {
  const base = savedNameOf(name);
  if (!savedNamed(saved, base, exceptId)) return base;
  for (let n = 2; ; n++) {
    const next = `${base} ${n}`;
    if (!savedNamed(saved, next, exceptId)) return next;
  }
}

/** How many must go before another can be saved: none below the limit. */
export function roomNeeded(count: number): number {
  return Math.max(0, count - SAVED_WORKOUTS_MAX + 1);
}

/** A session's exercise as a saved workout reads it. */
export type SessionExerciseShape = Pick<Exercise, "id" | "name" | "customId" | "restSeconds" | "supersetId">;

/**
 * A session's exercises as a saved workout keeps them: each set row by its
 * kind (`rows`, the session's own warm-ups and working sets), its hold, rest and
 * superset; nothing typed or ticked. Ids are the saved workout's own, by place.
 */
export function savedExercises(
  exercises: readonly SessionExerciseShape[],
  rows: (exId: string) => { warmup: number; working: number; drop?: readonly boolean[] },
  holds: ReadonlySet<string>,
): Exercise[] {
  const kept: Exercise[] = exercises.map((ex, i) => {
    const r = rows(ex.id);
    // Its drop sets where they stand (utils/setMarks.ts): the workout's shape.
    const sets: ProgramSet[] = [
      ...Array.from({ length: r.warmup }, () => ({ type: "warmup" as const })),
      ...Array.from({ length: r.working }, (_, k): ProgramSet => (r.drop?.[k] ? { type: "working", drop: true } : { type: "working" })),
    ];
    return {
      id: `sw_${i + 1}`,
      name: ex.name,
      ...(ex.customId ? { customId: ex.customId } : {}),
      sets,
      ...(holds.has(ex.id) ? { isIsometric: true } : {}),
      ...(typeof ex.restSeconds === "number" ? { restSeconds: ex.restSeconds } : {}),
      ...(ex.supersetId ? { supersetId: ex.supersetId } : {}),
    };
  });
  return cleanSupersets(kept);
}

/**
 * Its exercises for a session or a program day: each with its own id
 * (`prefix` and its place), its own set rows, and each superset with its own,
 * so two copies never share one, and changing one leaves where it came from.
 */
export function withFreshIds(exercises: readonly Exercise[], prefix: string): Exercise[] {
  const supersets = new Map<string, string>();
  return exercises.map((ex, i) => {
    const { supersetId: was, ...own } = ex;
    const rest = own.sets ? { ...own, sets: own.sets.map(s => ({ ...s })) } : own;
    if (!was) return { ...rest, id: `${prefix}_${i + 1}` };
    let now = supersets.get(was);
    if (!now) {
      now = `${prefix}_ss${supersets.size + 1}`;
      supersets.set(was, now);
    }
    return { ...rest, id: `${prefix}_${i + 1}`, supersetId: now };
  });
}

/** What a saved workout is, ids aside: each exercise by identity, its rows
 *  (a drop set apart from a straight set: a saved workout keeps it where it
 *  stands), hold and rest, and which exercises share a superset. */
function shapeOf(exercises: readonly Exercise[]): string {
  const groups = new Map<string, number>();
  return JSON.stringify(exercises.map(ex => {
    let group: number | null = null;
    if (ex.supersetId) {
      group = groups.get(ex.supersetId) ?? groups.size;
      groups.set(ex.supersetId, group);
    }
    return [
      exerciseIdentity(ex),
      (ex.sets ?? []).map(s => (s.type === "warmup" ? "w" : s.drop ? "d" : "s")).join(""),
      ex.isIsometric === true,
      ex.restSeconds ?? null,
      group,
    ];
  }));
}

/** Whether two lists of exercises are the same workout (Save on one already
 *  saved as it is says so, rather than asking to update it). */
export function sameExercises(a: readonly Exercise[], b: readonly Exercise[]): boolean {
  return shapeOf(a) === shapeOf(b);
}

/**
 * When it was last done (YYYY-MM-DD), null when never: the newest of its
 * sessions. Its own by its id (CompletedWorkout.savedId: begun from it or saved
 * as it), whatever they were called, so a rename keeps them (user request,
 * 2026-11-22: it went back to "Not done yet"); and one with no saved workout
 * of its name now, or of a name it's been done under (done before it was
 * saved), a program day's of that name alike (last time's numbers read them
 * as one). Never another saved workout's, whatever its name.
 */
export function lastDoneOn(saved: Pick<SavedWorkout, "id" | "name">, history: readonly CompletedWorkout[]): string | null {
  const names = [saved.name, ...history.filter(w => w.savedId === saved.id).map(w => w.workoutName)];
  const named = (w: CompletedWorkout) => names.some(n => sameWorkoutName(w.workoutName ?? "", n));
  let latest: string | null = null;
  for (const w of history) {
    const mine = w.savedId ? w.savedId === saved.id : named(w);
    if (mine && w.date && (!latest || w.date > latest)) latest = w.date;
  }
  return latest;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A day it was done, said short: "today", "yesterday", "Tue 17 Nov", and the
 *  year when it isn't `today`'s. */
function doneOn(ymd: string, today: string): string {
  if (ymd === today) return "today";
  if (ymd === addDaysYMD(today, -1)) return "yesterday";
  const d = fromYMD(ymd);
  if (!d) return ymd;
  const day = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;
  return ymd.slice(0, 4) === today.slice(0, 4) ? day : `${day} ${d.getFullYear()}`;
}

/** The line under a saved workout's name: "6 exercises · Last done Tue 17 Nov",
 *  "4 exercises · Not done yet". */
export function savedSummary(saved: Pick<SavedWorkout, "id" | "name" | "exercises">, history: readonly CompletedWorkout[], today: string): string {
  const n = saved.exercises.length;
  const last = lastDoneOn(saved, history);
  return `${n} exercise${n === 1 ? "" : "s"} · ${last ? `Last done ${doneOn(last, today)}` : "Not done yet"}`;
}

/** An exercise's sets in words: "3 sets", "1 warm-up, 3 sets". */
export function setsInWords(ex: Pick<Exercise, "sets">): string {
  const sets = ex.sets ?? [];
  const warmups = sets.filter(s => s.type === "warmup").length;
  const working = sets.length - warmups;
  const main = `${working} set${working === 1 ? "" : "s"}`;
  return warmups > 0 ? `${warmups} warm-up${warmups === 1 ? "" : "s"}, ${main}` : main;
}

/** Newest saved first, as the Custom Workout sheet lists them. */
export function newestFirst(saved: readonly SavedWorkout[]): SavedWorkout[] {
  return [...saved].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
