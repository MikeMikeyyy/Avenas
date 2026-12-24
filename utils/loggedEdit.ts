// utils/loggedEdit.ts
//
// A logged workout on its page (app/workout-detail.tsx) and edited there: its
// exercises as the page draws and changes them, and what its tick saves. Pure,
// so the solo flows run the page's own edit and save, and
// scripts/verify-logged-edit.ts each part of it.
//
// A logged exercise and its sets carry no ids, so each is given one as the
// page opens it (`key`, `id`): a card or a row is then its exercise's or its
// set's, whatever goes in, comes out or moves round it. Its ··· sheet takes a
// set out of anywhere (components/ExerciseSheet.tsx; user request, 2026-12-20),
// and by position the next set would have come up on the row just shut
// (utils/setRows.ts). They never leave the page: what's saved has none
// (`forHistory`).
//
// Its weights are typed in the unit they're read in and saved in kg, one left
// as it was shown staying exactly as it was saved (utils/units.ts keepSavedKg).

import type { CompletedExercise, CompletedSet } from "../constants/programs";
import type { RowKind } from "./setRows";
import { withKindTapped } from "./setMarks";
import { cleanSupersets } from "./supersets";
import { formatWeightForDisplay, keepSavedKg } from "./units";

export type OpenSet = CompletedSet & { id: string };
export type OpenExercise = Omit<CompletedExercise, "sets"> & { key: string; sets: OpenSet[] };

let made = 0;
/** A card's or a row's own id, on the page alone. */
export function makeRowId(): string {
  made += 1;
  return `row${made}`;
}

/** A logged workout's exercises as its page holds them: as they're saved (in
 *  kg), each with its key and each set with its id. */
export function openExercises(exercises: readonly CompletedExercise[], makeId: () => string = makeRowId): OpenExercise[] {
  return exercises.map(ex => ({ ...ex, key: makeId(), sets: ex.sets.map(s => ({ ...s, id: makeId() })) }));
}

/** Them as they're read and edited: each weight in the unit shown. */
export function inUnit(exercises: readonly OpenExercise[], isKg: boolean): OpenExercise[] {
  return exercises.map(ex => ({
    ...ex,
    sets: ex.sets.map(s => ({ ...s, weight: formatWeightForDisplay(s.weight, isKg) })),
  }));
}

/** An exercise added to it: one working set to fill in, as Log Workout's. */
export function addedExercise(name: string, customId?: string, makeId: () => string = makeRowId): OpenExercise {
  return {
    key: makeId(),
    name,
    ...(customId ? { customId } : {}),
    sets: withSetAdded([], "working", makeId()),
    notes: "",
  };
}

/** `sets` with an empty one added, where the Workout tab adds it: a warm-up
 *  after the warm-ups, a working set or a drop set at the end. A list here can
 *  have a warm-up further down (a tap on a set's number makes it one where it
 *  stands), so after the warm-ups is after the last of them. */
export function withSetAdded(sets: readonly OpenSet[], kind: RowKind, id: string): OpenSet[] {
  const set: OpenSet = {
    id,
    type: kind === "warmup" ? "warmup" : "working",
    weight: "", reps: "", done: false,
    ...(kind === "drop" ? { drop: true as const } : {}),
  };
  if (kind !== "warmup") return [...sets, set];
  let at = sets.length;
  while (at > 0 && sets[at - 1].type !== "warmup") at -= 1;
  return [...sets.slice(0, at), set, ...sets.slice(at)];
}

/** `sets` with the one whose number was tapped, by its id, on its card or in
 *  its exercise sheet: 1 → W → D → 1 where it stands (utils/setMarks.ts
 *  withKindTapped; user request, 2026-12-23, the sheet's too). A set made a
 *  warm-up loses its effort; the exercise keeps a straight set. */
export function withSetTapped(sets: readonly OpenSet[], id: string, opts: { drops: boolean; hold: boolean }): OpenSet[] {
  const at = sets.findIndex(s => s.id === id);
  return at < 0 ? [...sets] : withKindTapped(sets, at, opts);
}

/** `sets` without the one whose row was taken out. An exercise keeps its
 *  only one. */
export function withoutSetId(sets: readonly OpenSet[], id: string): OpenSet[] {
  return sets.length > 1 ? sets.filter(s => s.id !== id) : [...sets];
}

/** Timed Hold switched on or off. */
export function withHoldSwitched(ex: OpenExercise): OpenExercise {
  const { isIsometric: was, ...rest } = ex;
  return was ? rest : { ...rest, isIsometric: true };
}

/** The same whichever order its fields are in: a set rated 8 and then 8
 *  again, or a switch turned on and off, is no change. */
function asText(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** Whether the edit has changed anything: what leaving the page asks about. */
export function editChanged(edited: readonly OpenExercise[], opened: readonly OpenExercise[], isKg: boolean): boolean {
  return asText(edited) !== asText(inUnit(opened, isKg));
}

/** What the tick saves, `opened` being what the edit began from: back in kg, a
 *  superset only where it's still one, and every set with a number in it done.
 *  There's no checkbox here and a filled set on a logged workout was performed,
 *  so one added would never count otherwise (the stats count done sets alone);
 *  one left empty stays not done, and they pass it by. */
export function savedEdit(edited: readonly OpenExercise[], opened: readonly OpenExercise[], isKg: boolean): OpenExercise[] {
  const toKg = keepSavedKg(opened.flatMap(ex => ex.sets.map(s => s.weight)), isKg);
  return cleanSupersets(edited).map(ex => ({
    ...ex,
    sets: ex.sets.map(s => ({
      ...s,
      weight: toKg(s.weight),
      done: s.done || s.weight.trim() !== "" || s.reps.trim() !== "",
    })),
  }));
}

/** Them as the history keeps them, the page's ids off. */
export function forHistory(exercises: readonly OpenExercise[]): CompletedExercise[] {
  return exercises.map(({ key: _key, ...ex }) => ({
    ...ex,
    sets: ex.sets.map(({ id: _id, ...s }) => s),
  }));
}
