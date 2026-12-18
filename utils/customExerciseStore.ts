// utils/customExerciseStore.ts
//
// Deleting or renaming one of your custom exercises (the rules are
// utils/customExercises.ts). Every screen's delete goes through here, so they
// all do the same thing: the builder's used to take it out of the program being
// edited and no other, the Workout tab's only out of the list, and the
// Journal's and a workout page's weren't backed up.
//
// Each change is one turn with every other change to the lists
// (utils/storage.ts inTurn), read as they're stored, and throws when it can't
// be saved. The programs are written before the exercise list: a change cut
// short leaves the list as it was, and doing it again does all of it again.

import * as FileSystem from "expo-file-system/legacy";
import { CUSTOM_KEY, FAVOURITE_EXERCISES_KEY, MAX_CUSTOM, type CustomExercise, type SelectableMuscle } from "../constants/exercises";
import { NEW_PROGRAM_DRAFT_KEY, PROGRAMS_KEY, type SavedProgram, type WorkoutMap } from "../constants/programs";
import { scheduleCloudPush } from "../lib/syncManager";
import { mediaUri } from "../lib/mediaFiles";
import { isRemoteUri } from "./mediaFiles";
import { customNameTaken, liveCustoms, liveIndexOf, newCustomId, tombstoneOf, withRenamedCustom, withoutCustomExercise } from "./customExercises";
import { refreshAssisted } from "./assistedStore";
import { exerciseByName } from "./exerciseLookup";
import { todayYMD } from "./dates";
import { normalizeFavourite } from "./exerciseFavourites";
import { getJSON, inTurn, readList, setJSON, writeList } from "./storage";

/**
 * Delete your live custom exercise called `name`. What was logged with it
 * stays (a session is never rewritten), and so does what those sessions are
 * read with: the exercise stays in the list, hidden (tombstoneOf). The rest of
 * it goes: out of every saved program and the builder's draft, its photo and
 * video off the phone, its star. Backed up. Returns the list as it now stands,
 * for the caller's state; unchanged when there's no live exercise of that name.
 */
export async function deleteCustomExercise(name: string): Promise<CustomExercise[]> {
  const { next, target } = await inTurn(async () => {
    const list = await readList<CustomExercise>(CUSTOM_KEY);
    const i = liveIndexOf(list, name);
    if (i < 0) return { next: list, target: null };
    const target = list[i];

    // Out of every program, finished ones too (one can be run again), and the
    // one in the builder.
    const programs = await readList<SavedProgram>(PROGRAMS_KEY);
    let changed = false;
    const kept = programs.map(p => {
      const workouts = withoutCustomExercise(p.workouts ?? {}, target);
      if (workouts === p.workouts) return p;
      changed = true;
      return { ...p, workouts };
    });
    if (changed) await writeList(PROGRAMS_KEY, kept);
    const draft = await getJSON<{ workouts?: WorkoutMap } | null>(NEW_PROGRAM_DRAFT_KEY, null);
    if (draft?.workouts) {
      const workouts = withoutCustomExercise(draft.workouts, target);
      if (workouts !== draft.workouts) await setJSON(NEW_PROGRAM_DRAFT_KEY, { ...draft, workouts });
    }

    // Its star, so a new exercise later given its name starts without one.
    const favourites = await getJSON<string[]>(FAVOURITE_EXERCISES_KEY, []);
    const key = normalizeFavourite(target.name);
    const unstarred = favourites.filter(f => normalizeFavourite(f) !== key);
    if (unstarred.length !== favourites.length) await setJSON(FAVOURITE_EXERCISES_KEY, unstarred);

    const next = list.map((c, j) => (j === i ? tombstoneOf(c, todayYMD()) : c));
    await writeList(CUSTOM_KEY, next);
    return { next, target };
  });
  if (!target) return next;

  // Its photo and video, off the phone, found where they are now: a full
  // address saved before this install names a folder that's gone
  // (utils/mediaFiles.ts). A copy uploaded with a program you sent stays: the
  // people it went to still show it.
  for (const saved of [target.imageUri, target.videoUri]) {
    if (saved && !isRemoteUri(saved)) await FileSystem.deleteAsync(mediaUri(saved), { idempotent: true }).catch(() => {});
  }

  scheduleCloudPush();
  return next;
}

/**
 * Carry a rename of `target` (as it was before the edit) to `name` through
 * every saved program, the builder's draft and its star. The list itself is the
 * caller's (create-custom-exercise writes it after this, in the same turn:
 * this runs inside the caller's turn, never one of its own), and so is the
 * backup. Only rows that are this exercise: one made before ids by its name,
 * and never a trainer's exercise of the same name carried with a program.
 */
export async function carryRenameInTurn(target: CustomExercise, name: string): Promise<void> {
  const programs = await readList<SavedProgram>(PROGRAMS_KEY);
  let changed = false;
  const renamed = programs.map(p => {
    const workouts = withRenamedCustom(p.workouts ?? {}, target, name);
    if (workouts === p.workouts) return p;
    changed = true;
    return { ...p, workouts };
  });
  if (changed) await writeList(PROGRAMS_KEY, renamed);
  const draft = await getJSON<{ workouts?: WorkoutMap } | null>(NEW_PROGRAM_DRAFT_KEY, null);
  if (draft?.workouts) {
    const workouts = withRenamedCustom(draft.workouts, target, name);
    if (workouts !== draft.workouts) await setJSON(NEW_PROGRAM_DRAFT_KEY, { ...draft, workouts });
  }

  // Its star moves with it: left under the old name, it would star a new
  // exercise later given that name.
  const favourites = await getJSON<string[]>(FAVOURITE_EXERCISES_KEY, []);
  const oldKey = normalizeFavourite(target.name);
  if (oldKey !== normalizeFavourite(name) && favourites.some(f => normalizeFavourite(f) === oldKey)) {
    const kept = favourites.filter(f => normalizeFavourite(f) !== oldKey);
    if (!kept.some(f => normalizeFavourite(f) === normalizeFavourite(name))) kept.push(name);
    await setJSON(FAVOURITE_EXERCISES_KEY, kept);
  }
}

/** A custom exercise to add: what Create Exercise asks for, less a photo. */
export type NewCustomExercise = { name: string; muscles: SelectableMuscle[]; steps?: string[]; assisted?: boolean };

/**
 * New custom exercises added to this phone's list by the same rules Create
 * Exercise adds one by (app/create-custom-exercise.tsx): a new id each, a name
 * neither the catalogue nor your own live exercises have, at least one muscle,
 * no more than MAX_CUSTOM live. Then the Assisted switch is read again and the
 * list goes up with the backup, as it does there. For the AI Program Builder,
 * once the person says yes (components/ai/AiChatScreen.tsx). The ones added,
 * and the names that couldn't be.
 */
export async function addCustomExercises(defs: readonly NewCustomExercise[]): Promise<{ added: CustomExercise[]; skipped: string[] }> {
  const made = await inTurn(async () => {
    const list = await readList<CustomExercise>(CUSTOM_KEY);
    const added: CustomExercise[] = [];
    const skipped: string[] = [];
    for (const def of defs) {
      const name = def.name.trim();
      const taken = exerciseByName(name);
      const all = [...list, ...added];
      if (!name || def.muscles.length === 0 || (taken && !taken.hidden) || customNameTaken(name, all) || liveCustoms(all).length >= MAX_CUSTOM) {
        skipped.push(def.name);
        continue;
      }
      const steps = (def.steps ?? []).map(step => step.trim()).filter(Boolean);
      added.push({
        id: newCustomId(),
        name,
        muscles: [...def.muscles],
        ...(steps.length ? { steps } : {}),
        ...(def.assisted ? { assisted: true } : {}),
      });
    }
    if (added.length) await writeList(CUSTOM_KEY, [...list, ...added]);
    return { added, skipped };
  });
  if (made.added.length) {
    // Its Assisted switch, for every count from here (utils/assisted.ts).
    await refreshAssisted();
    scheduleCloudPush(); // custom exercises are synced
  }
  return made;
}
