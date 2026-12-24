// utils/programDays.ts
//
// Stable identity for a program's workout days.
//
// A day used to be identified by its name, and by its position in the workouts
// map key (`${index}:${label}`). Both are wrong on their own:
//   - the NAME is not unique — a cycle can schedule "Upper" twice — and it
//     changes when the user renames the day, orphaning everything keyed to it;
//   - the INDEX is unique but moves when the cycle is reordered or resized.
//
// So every slot carries a `dayIds[i]` entry that is minted once and never
// changes: renaming rewrites `cyclePattern[i]`, reordering permutes both arrays
// together, and the id keeps pointing at the same day either way. Completed
// sessions record that id (`CompletedWorkout.dayId`), which is what keeps two
// same-named days' progress separate.
//
// RN-free and pure so it can be unit-tested under plain node/tsx
// (see scripts/verify-data-layer.ts).

import type {
  CompletedWorkout,
  Exercise,
  ProgramDayRef,
  SavedProgram,
  WorkoutMap,
} from "../constants/programs";
import { exerciseIdentity } from "./exerciseNames";
import { cleanSupersets } from "./supersets";

/** Trim + lowercase, the name-matching convention used across the codebase. */
export function normalizeDayName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Whether a workout's name reads as a rest day's: "Rest", in any case. The
 * word marks a rest day in a program's cycle (cyclePattern), so no workout may
 * be called it (found in review, 2026-11-25): a training day named "Rest"
 * saved as a rest day and lost its exercises, one named "rest" was a workout
 * on the Workout tab but left out of Progress's day lists (which skip a name
 * reading as rest), and a custom workout named "Rest" made today a rest day.
 * Every place a workout is named asks this: the builder's days, Custom
 * Workout's name and renames, and the Journal's Name Your Workout.
 */
export function readsAsRest(name: string): boolean {
  return normalizeDayName(name) === "rest";
}

/** What a name field says when it reads as a rest day's (readsAsRest). */
export const REST_NAME_TAKEN = "Rest is the name for a rest day. Give this workout another name.";

/** A training day's name as it's saved: as typed, trimmed, and "Workout" for
 *  none, or for one that reads as a rest day's (readsAsRest), which the
 *  builder doesn't let past its first step but a save from its leave prompt,
 *  or a program the AI wrote, could still carry. */
export function trainingDayName(typed: string): string {
  const name = typed.trim();
  return name && !readsAsRest(name) ? name : "Workout";
}

/**
 * A workout's name as a screen shows it. A custom workout's name field used to
 * open already holding "Custom Workout", and typing could add to it, so
 * sessions were saved as "Custom WorkoutLegs" (user report, 2026-10-22; the
 * field opens empty now). Shown, that reads as the name that was typed,
 * "Legs". Display only: the stored name stays as it is, since it's what
 * matches a session to its day. A capital must follow the words, so "Custom
 * Workouts" and "Custom Workout 2" are left alone.
 */
export function displayWorkoutName(name: string): string {
  const glued = /^Custom Workout(?=[A-Z])(.+)$/.exec(name.trim());
  return glued ? glued[1].trim() : name;
}

/**
 * Which day of Custom workouts a session in no program is on (Progress's
 * Custom workouts, utils/progressStats.ts customWorkoutDays), and what the
 * workout cards count it under (utils/sessionTrack.ts), so the chart's "3rd
 * session" is the card's. Where it came from first: the deleted program it was
 * logged under (by the name kept on it, else by its id until a restore clears
 * that), or nothing for a free workout; then its slot when it recorded one,
 * else its name. So two deleted programs' "Push" days, or a deleted program's
 * "Push" and a free one, are each their own.
 */
export function customDayKey(w: Pick<CompletedWorkout, "programId" | "programName" | "dayId" | "workoutName">): string {
  const from = w.programName ? `name:${normalizeDayName(w.programName)}` : w.programId ? `id:${w.programId}` : "";
  const day = w.dayId ? `id:${w.dayId}` : `name:${normalizeDayName(w.workoutName)}`;
  return `${from}|${day}`;
}

/**
 * Which day of Custom workouts each session in no program is on, read off the
 * whole history: customDayKey, but a saved workout's sessions are one day
 * whatever they were called (CompletedWorkout.savedId; user request,
 * 2026-11-22: renamed, it split in two, its old name and its new), and a free
 * session with none, of a name one saved workout was done under, is that
 * workout's (done before it was saved). A name two saved workouts were done
 * under (one deleted, another saved with its name) says nothing, so such a
 * session keeps its own day. Progress's days of Custom workouts, the cards'
 * counts and Exercise History's filter all read it, so they agree.
 */
export function customDayKeyer(
  history: readonly Pick<CompletedWorkout, "savedId" | "workoutName">[],
): (w: Pick<CompletedWorkout, "programId" | "programName" | "dayId" | "workoutName" | "savedId">) => string {
  const savedByName = new Map<string, Set<string>>();
  for (const w of history) {
    if (!w.savedId) continue;
    const name = normalizeDayName(displayWorkoutName(w.workoutName));
    const ids = savedByName.get(name) ?? new Set<string>();
    ids.add(w.savedId);
    savedByName.set(name, ids);
  }
  return w => {
    if (w.savedId) return `saved:${w.savedId}`;
    // A plain free workout: not a deleted program's, no slot of its own.
    if (!w.programName && !w.programId && !w.dayId) {
      const ids = savedByName.get(normalizeDayName(displayWorkoutName(w.workoutName)));
      if (ids?.size === 1) return `saved:${[...ids][0]}`;
    }
    return customDayKey(w);
  };
}

/**
 * Deterministic id for the slot at `index` of a program that predates `dayIds`.
 *
 * Deliberately derived from the position alone: two devices that run the
 * one-shot backfill independently (each holding its own copy of the same
 * pre-`dayIds` program) must agree on the ids, or one device's history would
 * point at slots the other never minted. Random ids only ever get handed to
 * slots created AFTER a program has a `dayIds` array, where no second device
 * can be inventing them in parallel.
 *
 * Only unique within one program — every match is program-scoped for that
 * reason (see workoutMatchesDay in utils/progressStats.ts).
 */
export function legacyDayId(index: number): string {
  return `d${index}`;
}

/** A fresh id for a newly created slot. */
export function makeDayId(): string {
  return `day_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * `dayIds` grown/trimmed to `length`, preserving the entries already there.
 * A gap takes the deterministic positional id when that id is still free (the
 * legacy-program case: every slot is a gap, so the whole array comes out as
 * d0…dN), and a fresh random id otherwise (a slot appended to a program that
 * already has ids, where `d<index>` could collide with a reordered entry).
 */
export function normalizeDayIds(existing: string[] | undefined, length: number): string[] {
  const out: string[] = [];
  const used = new Set<string>();
  for (let i = 0; i < length; i++) {
    const current = existing?.[i];
    if (current && !used.has(current)) {
      out.push(current);
      used.add(current);
      continue;
    }
    const positional = legacyDayId(i);
    const id = used.has(positional) || existing?.includes(positional) ? makeDayId() : positional;
    out.push(id);
    used.add(id);
  }
  return out;
}

/** The stable id of `program`'s slot at `index`, synthesizing the positional
 *  fallback for a program the backfill hasn't reached yet. */
export function dayIdAt(program: Pick<SavedProgram, "dayIds">, index: number): string {
  const id = program.dayIds?.[index];
  return id && id.length > 0 ? id : legacyDayId(index);
}

/** `program` with a complete `dayIds` array (length = cyclePattern.length).
 *  Returns the SAME object when nothing needed filling, so callers can use
 *  identity to decide whether a write is needed. */
export function ensureDayIds(program: SavedProgram): SavedProgram {
  const length = program.cyclePattern.length;
  const current = program.dayIds;
  if (current && current.length === length && current.every(id => !!id)) return program;
  return { ...program, dayIds: normalizeDayIds(current, length) };
}

/** The cycle index of the slot with `dayId`, or -1. */
export function indexOfDayId(program: SavedProgram, dayId: string): number {
  for (let i = 0; i < program.cyclePattern.length; i++) {
    if (dayIdAt(program, i) === dayId) return i;
  }
  return -1;
}

// ─── workouts-map keys ───────────────────────────────────────────────────────
//
// The map is keyed `${index}:${label}`. The INDEX is what makes a key unique —
// the label is carried for readability and is the reason a rename has to be
// handled explicitly everywhere below.

/** The workouts-map key for a slot. */
export function workoutKey(index: number, label: string): string {
  return `${index}:${label}`;
}

/** The display label of a day key ("3:Push" → "Push"). Splits on the FIRST
 *  colon and rejoins the rest, so a label containing ":" round-trips. */
export function dayLabel(key: string): string {
  return key.split(":").slice(1).join(":");
}

/** Split a day key into index + label, or null when it's malformed — so a
 *  re-key pass can skip it rather than writing "NaN:…" back into the map. */
export function parseDayKey(key: string): { idx: number; label: string } | null {
  const sep = key.indexOf(":");
  if (sep <= 0) return null;
  const idx = Number(key.slice(0, sep));
  if (!Number.isInteger(idx) || idx < 0) return null;
  return { idx, label: key.slice(sep + 1) };
}

/** One key per training day, in cycle order. An unnamed training day is keyed
 *  "Workout", matching what the builder saves. */
export function trainingDayKeys(names: string[], isTraining: boolean[]): string[] {
  const result: string[] = [];
  for (let i = 0; i < isTraining.length; i++) {
    if (!isTraining[i]) continue;
    const label = (names[i] ?? "").trim() || "Workout";
    result.push(workoutKey(i, label));
  }
  return result;
}

/**
 * Rebuild `prev` onto the canonical keys for the current cycle, carrying every
 * day's exercises across by CYCLE INDEX.
 *
 * The label is part of the key, so renaming a day changes it ("0:Upper" →
 * "0:Upper A"). Looking the NEW key up in the old map therefore misses, and the
 * `?? []` behind that lookup silently empties the day — which is exactly how a
 * rename used to delete the exercises already added to it. Carrying by index
 * keeps them attached, because the index is the day's identity within a single
 * editing session (a reorder permutes the keys separately, before this runs).
 *
 * Every path that reloads or re-derives the builder's map goes through this:
 * the step-1 → step-2 hop, the three snapshot loads, the draft restore, and the
 * save. They disagreed before, and the one that didn't carry over won whenever
 * the builder was reopened mid-rename.
 *
 * It also drops the superset id of any exercise left in no superset
 * (utils/supersets.ts cleanSupersets), so every load and save path keeps
 * supersets whole.
 */
export function canonicalizeWorkouts(
  prev: WorkoutMap,
  names: string[],
  isTraining: boolean[],
): WorkoutMap {
  const byIdx = new Map<number, Exercise[]>();
  for (const key of Object.keys(prev)) {
    const parsed = parseDayKey(key);
    if (parsed) byIdx.set(parsed.idx, prev[key] ?? []);
  }
  const next: WorkoutMap = {};
  for (const key of trainingDayKeys(names, isTraining)) {
    const parsed = parseDayKey(key);
    next[key] = cleanSupersets(prev[key] ?? (parsed ? byIdx.get(parsed.idx) : undefined) ?? []);
  }
  return next;
}

/**
 * Move the cycle slot at `from` to `to`, carrying everything that belongs to
 * that day: its Training/Rest flag, its stable id, and its exercises.
 *
 * Ids travel WITH the day, so a session logged against slot 3 still points at
 * that workout once it's dragged to slot 1 — moving a day is not an edit to the
 * day, and `forkChangedDayIds` sees no change to fork on.
 *
 * The workouts map has to be re-keyed because its keys embed the slot index.
 * Each key keeps its OWN label rather than having one rebuilt from
 * `cyclePattern`: a day whose stored label had drifted from the pattern would
 * otherwise look up a key that isn't there, and the `?? []` behind that lookup
 * would silently empty the day.
 *
 * Returns the input unchanged when the move is a no-op or out of range.
 */
export function reorderCycleSlots(from: number, to: number, cycle: CycleSlots): CycleSlots {
  const length = cycle.cyclePattern.length;
  if (from === to || from < 0 || to < 0 || from >= length || to >= length) return cycle;
  const order = cycle.cyclePattern.map((_, i) => i);
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  return permuteCycleSlots(order, cycle);
}

/**
 * Put the training days in a new order in the slots they're in, the rest days
 * staying put: the builder's Go to Day Reorder (user request, 2026-11-07:
 * Upper A and Upper B the other way round, which the Workout Summary's drag
 * could only do by moving the rest days between them too). `slots` is the
 * training days' slots in the order they're to be in: the first training slot
 * takes the day now in `slots[0]`, and so on. Each day carries what
 * `reorderCycleSlots` carries (its name, its Training/Rest flag, its stable id
 * and its exercises), so it's a move as far as history goes: no fork, its
 * sessions still its own.
 *
 * Returns the input unchanged unless `slots` is the training days' slots in a
 * new order.
 */
export function arrangeTrainingDays(slots: number[], cycle: CycleSlots): CycleSlots {
  const length = cycle.cyclePattern.length;
  const training = cycle.isTrainingDay.flatMap((on, i) => (on && i < length ? [i] : []));
  const sorted = [...slots].sort((a, b) => a - b);
  const valid = slots.length === training.length && sorted.every((s, k) => s === training[k]);
  if (!valid || slots.every((s, k) => s === training[k])) return cycle;
  const order = cycle.cyclePattern.map((_, i) => i);
  training.forEach((slot, k) => { order[slot] = slots[k]; });
  return permuteCycleSlots(order, cycle);
}

/** A program's cycle, as the builder holds it: what moving a day moves. */
export interface CycleSlots {
  cyclePattern: string[];
  isTrainingDay: boolean[];
  dayIds: string[];
  workouts: WorkoutMap;
}

/** The cycle with slot `order[i]`'s day in slot i, for both of the above.
 *  The map is built in the new slot order: the builder's Workouts page lists
 *  its days in the map's key order, and built in the old one a dragged day
 *  showed out of place (slot 2 above slot 1) until Setup re-keyed the map. */
function permuteCycleSlots(order: number[], cycle: CycleSlots): CycleSlots {
  const keysAt = new Map<number, string[]>();
  for (const key of Object.keys(cycle.workouts)) {
    const parsed = parseDayKey(key);
    if (!parsed) continue;
    keysAt.set(parsed.idx, [...(keysAt.get(parsed.idx) ?? []), key]);
  }
  const workouts: WorkoutMap = {};
  order.forEach((oldIdx, newIdx) => {
    for (const key of keysAt.get(oldIdx) ?? []) {
      workouts[workoutKey(newIdx, parseDayKey(key)!.label)] = cycle.workouts[key] ?? [];
    }
  });

  return {
    cyclePattern: order.map(i => cycle.cyclePattern[i]),
    isTrainingDay: order.map(i => cycle.isTrainingDay[i]),
    dayIds: normalizeDayIds(order.map(i => cycle.dayIds[i]), order.length),
    workouts,
  };
}

/**
 * Every training day of `program`'s cycle, as identified refs in cycle order.
 *
 * Deliberately NOT deduped by name: a cycle that schedules "Upper" twice has two
 * distinct days with their own exercises, and every day picker used to collapse
 * them — which made the second one unreachable and sent a tap to the first.
 * Rest and unnamed slots are skipped.
 */
export function programDays(program: SavedProgram): ProgramDayRef[] {
  const refs: ProgramDayRef[] = [];
  program.cyclePattern.forEach((label, index) => {
    if (!label) return;
    if (normalizeDayName(label) === "rest") return;
    const dayId = dayIdAt(program, index);
    refs.push({
      key: `${program.id}::${dayId}`,
      dayId,
      index,
      label,
      programId: program.id,
      programName: program.name,
      programExercises: exerciseNamesOn(program, index, label),
      isHistorical: false,
      absorbsUnidentified: true,
      duplicateLabel: false,
    });
  });
  return markDayRefLabels(refs);
}

/** Normalized names of the exercises programmed on a slot right now. */
export function exerciseNamesOn(program: SavedProgram, index: number, label: string): string[] {
  return exercisesAt(program.workouts, index, label);
}

/**
 * Days that have logged sessions but no longer exist in any in-scope program's
 * cycle — deleted from the cycle, or forked away by `forkChangedDayIds`.
 *
 * Derived from history rather than stored on the program: a session's `dayId`
 * is the record of which day it was performed on, so a day with sessions can
 * always be reconstructed even though the program has moved on. That's what
 * keeps a renamed-and-rebuilt "Upper" visible next to the "Upper A" that
 * replaced it, instead of its sessions silently leaving the page.
 *
 * `workouts` must already be scoped (see filterByProgramScope). Sessions whose
 * program is gone are skipped — nothing to attribute them to.
 */
export function historicalDays(
  workouts: CompletedWorkout[],
  programs: SavedProgram[],
  liveRefs: ProgramDayRef[],
): ProgramDayRef[] {
  const live = new Set(liveRefs.map(r => r.key));
  const programById = new Map(programs.map(p => [p.id, p]));
  // key → the session that names it (most recent wins, so a day renamed twice
  // shows the last name it was actually logged under).
  const found = new Map<string, { programId: string; dayId: string; w: CompletedWorkout }>();
  for (const w of workouts) {
    if (!w.dayId || !w.programId) continue;
    const program = programById.get(w.programId);
    if (!program) continue;
    const key = `${w.programId}::${w.dayId}`;
    if (live.has(key)) continue;
    const prev = found.get(key);
    if (!prev || w.completedAt > prev.w.completedAt) {
      found.set(key, { programId: w.programId, dayId: w.dayId, w });
    }
  }
  return Array.from(found.entries()).map(([key, v]) => ({
    key,
    dayId: v.dayId,
    index: -1,
    label: v.w.workoutName,
    programId: v.programId,
    programName: programById.get(v.programId)?.name ?? "",
    programExercises: [],
    isHistorical: true,
    absorbsUnidentified: false,
    duplicateLabel: false,
  }));
}

/**
 * The day ids a program keeps as it takes another version of itself: a
 * trainer's Send Update into a copy of theirs, a program sent again, or a
 * review's changes put into the program sent (utils/trainerStore.ts
 * mergedDayIds, which then runs forkChangedDayIds over them).
 *
 * Each day of `next` keeps the id `mine` has for it, wherever it now sits:
 * `next`'s own id when `mine` has it too (a copy is made with its sender's
 * ids, a review comes back with mine, and the builder carries an id with its
 * day when it's moved). A day `mine` doesn't know takes `mine`'s id at the same
 * place, when no day of `next` is that one; otherwise a new id.
 *
 * By place alone (until 2026-12-23), a trainer swapping two days, putting one
 * in front or taking one out gave the days after it new ids, or another day's
 * (a rest day's, the one taken out's), and every session logged on them fell
 * off their days: the Progress page's days, last time's sets on the Workout
 * tab, the program's weeks. Ids `next` hasn't got (an older copy, a sender
 * from before ids) come out by place, as they always did.
 */
export function matchDayIds(
  mine: { cyclePattern: string[]; dayIds?: string[] },
  next: { cyclePattern: string[]; dayIds?: string[] },
): string[] {
  const own = normalizeDayIds(mine.dayIds, mine.cyclePattern.length);
  const theirs = normalizeDayIds(next.dayIds, next.cyclePattern.length);
  const known = new Set(own);
  const named = new Set(theirs);
  const taken = new Set<string>();
  // The days both have, by id, wherever they've moved.
  const same = theirs.map(id => {
    if (!known.has(id) || taken.has(id)) return null;
    taken.add(id);
    return id;
  });
  return same.map((id, i) => {
    if (id) return id;
    // A day mine doesn't know: mine at its place, unless that's a day next
    // has somewhere else, or one already given out.
    const here = own[i];
    if (here && !taken.has(here) && !named.has(here)) {
      taken.add(here);
      return here;
    }
    let fresh = makeDayId();
    while (taken.has(fresh) || known.has(fresh) || named.has(fresh)) fresh = makeDayId();
    taken.add(fresh);
    return fresh;
  });
}

/**
 * New `dayIds` for `after`, minting a fresh id for every slot whose day changed
 * identity: its name changed AND the set of exercises on it changed.
 *
 * Minting a new id detaches the slot from its logged sessions, which is the
 * point — those sessions keep the old id and resurface as a historical day (see
 * `historicalDays`), so the Progress page shows "Upper" alongside the "Upper A"
 * that replaced it rather than pooling two different workouts into one trend.
 *
 * Exactly one of the two conditions is never enough, deliberately:
 *   - renamed only ("Upper" → "Upper A", same exercises) is the same workout
 *     under a new label; the row simply relabels and its history follows.
 *   - exercises changed only is normal in-program tuning; the swapped-out
 *     exercise is flagged on the day rather than splitting it.
 *   - moving a day to another slot changes neither, so it never forks — ids
 *     travel with the day, and the Progress page doesn't care which cycle day a
 *     session fell on.
 *
 * "Exercises changed" compares the SET of exercise names. Editing sets, reps,
 * weight or rest is programming, not a different workout, and must not fork.
 */
export function forkChangedDayIds(
  before: { cyclePattern: string[]; dayIds: string[]; workouts: WorkoutMap },
  after: { cyclePattern: string[]; dayIds: string[]; workouts: WorkoutMap },
): string[] {
  const beforeById = new Map<string, { label: string; exercises: string[] }>();
  before.cyclePattern.forEach((label, i) => {
    const id = before.dayIds[i];
    if (!id || !label || normalizeDayName(label) === "rest") return;
    beforeById.set(id, { label, exercises: exercisesAt(before.workouts, i, label) });
  });

  return after.dayIds.map((id, i) => {
    const label = after.cyclePattern[i];
    if (!id || !label || normalizeDayName(label) === "rest") return id;
    const was = beforeById.get(id);
    if (!was) return id; // a slot that didn't exist before — nothing to fork from
    if (normalizeDayName(was.label) === normalizeDayName(label)) return id;
    return sameNameSet(was.exercises, exercisesAt(after.workouts, i, label)) ? id : makeDayId();
  });
}

/** Normalized exercise names on a slot. The label is normalized the way
 *  `trainingDayKeys` writes it, so an untrimmed pattern entry still finds its
 *  own exercises instead of reading as an empty day (which would look like
 *  every exercise changed). */
function exercisesAt(workouts: WorkoutMap, index: number, label: string): string[] {
  // Exercise identities (utils/exerciseNames.ts), so an exercise the catalogue
  // has renamed still counts as the one the program lists, and a custom
  // exercise is the one it is, not another later given its name.
  return dayExercises(workouts, index, label).map(e => exerciseIdentity(e));
}

/** The exercises a slot of the cycle programs (named ones only), read the way
 *  `trainingDayKeys` writes them, so an untrimmed pattern entry still finds its
 *  own. */
export function dayExercises(workouts: WorkoutMap, index: number, label: string): Exercise[] {
  return (workouts[workoutKey(index, label.trim() || "Workout")] ?? []).filter(e => !!e.name);
}

/** Do two exercise-name lists hold the same names? Order-independent, and
 *  duplicate-count sensitive (two rows of "Bench Press" is not one). */
function sameNameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((n, i) => n === sortedB[i]);
}

/**
 * `programDays` plus the program's `extraWorkouts` — free workouts the user
 * chose to attach to it. Those have no cycle slot (index -1, id `extra:<name>`)
 * and are deduped by name, since a name is the only identity they have.
 *
 * Only for surfaces that report on what was *logged* (the Progress day list).
 * Day pickers offer the cycle, so they use `programDays`.
 */
export function programDaysWithExtras(program: SavedProgram): ProgramDayRef[] {
  const refs = programDays(program);
  const seen = new Set(refs.map(r => normalizeDayName(r.label)));
  for (const label of program.extraWorkouts ?? []) {
    if (!label) continue;
    const k = normalizeDayName(label);
    if (k === "rest" || seen.has(k)) continue;
    seen.add(k);
    const dayId = `extra:${k}`;
    refs.push({
      key: `${program.id}::${dayId}`,
      dayId,
      index: -1,
      label,
      programId: program.id,
      programName: program.name,
      // A free workout has no prescription, so nothing logged on it can be
      // "swapped out" — leaving this empty suppresses that marker.
      programExercises: [],
      isHistorical: false,
      absorbsUnidentified: true,
      duplicateLabel: false,
    });
  }
  return markDayRefLabels(refs);
}

/**
 * Finalize `absorbsUnidentified` / `duplicateLabel` / `firstInProgram` across a
 * complete day list. First occurrence of a label absorbs the sessions that
 * carry no `dayId` (and no program); the first in each program takes that
 * program's own; every occurrence after the first marks the label as
 * duplicated so both rows can be qualified in the UI.
 */
export function markDayRefLabels(refs: ProgramDayRef[]): ProgramDayRef[] {
  const firstOf = new Map<string, number>();
  const firstInProgramOf = new Map<string, number>();
  refs.forEach((r, i) => {
    const k = normalizeDayName(r.label);
    if (!firstOf.has(k)) firstOf.set(k, i);
    const pk = `${r.programId}|${k}`;
    if (!firstInProgramOf.has(pk)) firstInProgramOf.set(pk, i);
  });
  const counts = new Map<string, number>();
  for (const r of refs) {
    const k = normalizeDayName(r.label);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return refs.map((r, i) => {
    const k = normalizeDayName(r.label);
    return {
      ...r,
      absorbsUnidentified: firstOf.get(k) === i,
      firstInProgram: firstInProgramOf.get(`${r.programId}|${k}`) === i,
      duplicateLabel: (counts.get(k) ?? 0) > 1,
    };
  });
}
