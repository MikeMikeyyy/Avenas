// utils/savedWorkoutPrompts.ts
//
// Saving a custom workout, from its + on the Workout tab or as it's finished
// (the summary): the questions on the way, one native prompt each, then the
// save, or Make Room when SAVED_WORKOUTS_MAX are kept (user request,
// 2026-11-21; utils/savedWorkouts.ts).
//
//   - Started from a saved workout: Update it, or Save as New. Unchanged
//     (its name and exercises as saved), there's nothing to ask.
//   - A name already kept: Replace that one, or Keep Both ("Arms 2").
//   - Full: the caller shows Make Room, and saves once there's room
//     (saveAfterRoom).

import { Alert } from "react-native";
import type { Exercise, SavedWorkout } from "../constants/programs";
import { sayNotSaved } from "./saveFailed";
import { freeName, isSavedAsIs, roomNeeded, savedNameOf, savedNamed } from "./savedWorkouts";
import { addSavedWorkout, deleteSavedWorkout, loadSavedWorkouts, updateSavedWorkout } from "./savedWorkoutStore";

/** What's being saved: the session's name and exercises (savedExercises), and
 *  the saved workout it was started from, if it was. */
export type SaveRequest = { name: string; exercises: Exercise[]; savedId?: string };

export type SaveOutcome =
  /** Saved: a new one (`first` when it's the first kept), or one updated. */
  | { kind: "saved"; saved: SavedWorkout; updated: boolean; first: boolean }
  /** Already saved as it is. */
  | { kind: "unchanged"; saved: SavedWorkout }
  /** Five kept: room to make first, then saveAfterRoom with these. */
  | { kind: "room"; name: string; exercises: Exercise[] }
  | { kind: "cancelled" }
  /** It couldn't be saved, and that's been said (utils/saveFailed.ts). */
  | { kind: "failed" };

/** A save the phone couldn't make, said: the session's as it was, to try again. */
function notSaved(e: unknown): void {
  if (__DEV__) console.warn("[avenas]", "save a workout", e);
  sayNotSaved("the workout");
}

type Choice<T> = { text: string; style?: "cancel" | "destructive" | "default"; value: T | null };

/** One prompt, answered: the button's value, null when it's backed out of. */
function ask<T>(title: string, message: string, choices: Choice<T>[]): Promise<T | null> {
  return new Promise(resolve => {
    Alert.alert(
      title,
      message,
      choices.map(c => ({ text: c.text, style: c.style, onPress: () => resolve(c.value) })),
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/** A new one, or Make Room when it's full. */
async function addOrRoom(list: SavedWorkout[], name: string, exercises: Exercise[]): Promise<SaveOutcome> {
  if (roomNeeded(list.length) > 0) return { kind: "room", name, exercises };
  const saved = await addSavedWorkout(name, exercises);
  return { kind: "saved", saved, updated: false, first: list.length === 0 };
}

/** Save a custom workout, asking whatever has to be asked first. */
export async function saveCustomWorkout(req: SaveRequest): Promise<SaveOutcome> {
  try {
    return await saveAsking(req);
  } catch (e) {
    notSaved(e);
    return { kind: "failed" };
  }
}

async function saveAsking(req: SaveRequest): Promise<SaveOutcome> {
  const list = await loadSavedWorkouts();
  const name = savedNameOf(req.name);
  const from = req.savedId ? list.find(s => s.id === req.savedId) : undefined;

  if (from) {
    // Not offered then (isSavedAsIs), but a list changed since it was read.
    if (isSavedAsIs(req, list)) return { kind: "unchanged", saved: from };
    const choice = await ask(
      `Update ${from.name}?`,
      `Save its exercises as they are now, or keep ${from.name} as it was and save this one as a new workout.`,
      [
        { text: `Update ${from.name}`, value: "update" as const },
        { text: "Save as New", value: "new" as const },
        { text: "Cancel", style: "cancel", value: null },
      ],
    );
    if (!choice) return { kind: "cancelled" };
    if (choice === "new") return addOrRoom(list, freeName(list, name), req.exercises);
    // Renamed since it was started: the saved one takes the new name, unless
    // another saved workout has it.
    const named = savedNamed(list, name, from.id) ? from.name : name;
    if (!(await updateSavedWorkout(from.id, { name: named, exercises: req.exercises }))) {
      // Deleted on the account's other phone meanwhile: a new one, then.
      return addOrRoom(await loadSavedWorkouts(), freeName(list, name), req.exercises);
    }
    return { kind: "saved", saved: { ...from, name: named, exercises: req.exercises }, updated: true, first: false };
  }

  const clash = savedNamed(list, name);
  if (clash) {
    const choice = await ask(
      `${clash.name} is already saved`,
      "Replace it with this one, or keep both.",
      [
        { text: "Replace", style: "destructive", value: "replace" as const },
        { text: "Keep Both", value: "both" as const },
        { text: "Cancel", style: "cancel", value: null },
      ],
    );
    if (!choice) return { kind: "cancelled" };
    if (choice === "both") return addOrRoom(list, freeName(list, name), req.exercises);
    await updateSavedWorkout(clash.id, { exercises: req.exercises });
    return { kind: "saved", saved: { ...clash, exercises: req.exercises }, updated: true, first: false };
  }

  return addOrRoom(list, name, req.exercises);
}

/** Make Room's Save, once one has gone. Null while there's still no room, or
 *  when it couldn't be saved (said here): Make Room stays up to try again. */
export async function saveAfterRoom(name: string, exercises: Exercise[]): Promise<SavedWorkout | null> {
  const list = await loadSavedWorkouts();
  if (roomNeeded(list.length) > 0) return null;
  try {
    return await addSavedWorkout(freeName(list, name), exercises);
  } catch (e) {
    notSaved(e);
    return null;
  }
}

export type SaveDone = Extract<SaveOutcome, { kind: "saved" | "unchanged" }>;

/** What a save says once it's done. The first one says where to find it. */
export function savedMessage(outcome: SaveDone): { title: string; message: string } {
  const { saved } = outcome;
  if (outcome.kind === "unchanged") return { title: "Already Saved", message: `${saved.name} is saved as it is.` };
  if (outcome.updated) return { title: "Workout Updated", message: `${saved.name} is saved as it is now.` };
  if (outcome.first) {
    return {
      title: "Workout Saved",
      message: `${saved.name} is in your saved workouts. Start it again from Custom Workout, or add it to a program in the program builder.`,
    };
  }
  return { title: "Workout Saved", message: `${saved.name} is in your saved workouts.` };
}

/** ...said in a prompt, as the Workout tab's + does once its sheet has gone.
 *  The finish summary says it on its own page (components/WorkoutSummarySheet.tsx). */
export function sayWorkoutSaved(outcome: SaveDone): void {
  const { title, message } = savedMessage(outcome);
  Alert.alert(title, message);
}

/** Delete a saved workout, asked first: true once it's gone, false when it
 *  wasn't (backed out of, or it couldn't be: said here). Its logged sessions
 *  are the history's, and stay. */
export async function confirmDeleteSaved(saved: SavedWorkout): Promise<boolean> {
  const sure = await ask(
    `Delete ${saved.name}?`,
    `It comes off your saved workouts. The ${saved.name} sessions you've logged stay in your Journal.`,
    [
      { text: "Delete", style: "destructive", value: true },
      { text: "Cancel", style: "cancel", value: null },
    ],
  );
  if (!sure) return false;
  try {
    await deleteSavedWorkout(saved.id);
  } catch (e) {
    if (__DEV__) console.warn("[avenas]", "delete a saved workout", e);
    sayNotSaved("that change");
    return false;
  }
  return true;
}
