// utils/missedWorkoutsStore.ts
//
// The storage and the prompt around utils/missedWorkouts.ts (pure): the
// Workout tab's card for workouts missed, and Change Workout Day's question as
// a day is picked. Each action re-reads the programs and the history as it
// writes (the Workout tab and Home both write the programs) and works the run
// out again against them, as utils/restDay.ts does, so what's written is for
// the days as they are.

import { Alert } from "react-native";

import { MISSED_DISMISSED_KEY, WORKOUT_HISTORY_KEY, type CompletedWorkout, type SavedProgram } from "../constants/programs";
import { getJSON, setJSON } from "./storage";
import { clearOverrideFor, commitProgram } from "./restDay";
import { getEffectiveToday } from "./workout";
import {
  missedOn, planCatchUp, planRestDays,
  type KeepMissedQuestion, type MissedDismissal, type MissedPickAnswer, type MissedPickQuestion,
} from "./missedWorkouts";

/** The run whose card was closed, if any. */
export function loadMissedDismissal(): Promise<MissedDismissal | null> {
  return getJSON<MissedDismissal | null>(MISSED_DISMISSED_KEY, null);
}

/** Close the card for `dismissal`'s run: those days stay missed. One at a
 *  time: a later run is asked about afresh. Asked first (askKeepMissed). */
export function dismissMissed(dismissal: MissedDismissal): Promise<void> {
  return setJSON(MISSED_DISMISSED_KEY, dismissal);
}

async function readHistory(): Promise<CompletedWorkout[]> {
  const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
  return Array.isArray(history) ? history : [];
}

/**
 * Catch Up on the workouts `programId` has missed: today is the first, the
 * rest follow (utils/missedWorkouts.ts planCatchUp). Today's pick goes, as it
 * would be replacing the workout caught up on: a Change Workout Day pick, or
 * the custom workout's (the Workout tab hides the card while one is held, and
 * a day picked over one takes it, as handleSelectDay's does). Returns the
 * programs as written, or null when there was nothing to catch up on (a
 * workout logged meanwhile, on this phone or the other).
 */
export async function catchUpMissed(programId: string): Promise<SavedProgram[] | null> {
  const history = await readHistory();
  let today = null as string | null;
  const programs = await commitProgram(programId, p => {
    const on = getEffectiveToday(p, history);
    const run = missedOn(p, history, on);
    if (!run) return p;
    today = on;
    return planCatchUp(p, run, on).program;
  });
  if (!programs || today === null) return null;
  await clearOverrideFor(today);
  return programs;
}

/** Make Rest Days: each workout `programId` has missed made a rest day,
 *  today as it was. Returns the programs as written, or null when there was
 *  nothing to do. */
export async function makeMissedRestDays(programId: string): Promise<SavedProgram[] | null> {
  const history = await readHistory();
  let done = false;
  const programs = await commitProgram(programId, p => {
    const run = missedOn(p, history, getEffectiveToday(p, history));
    if (!run) return p;
    done = true;
    return planRestDays(p, run);
  });
  return done ? programs : null;
}

/** Ask before the card's X closes it (utils/missedWorkouts.ts
 *  keepMissedQuestion): true to close, false on Cancel. */
export function askKeepMissed(question: KeepMissedQuestion): Promise<boolean> {
  return new Promise<boolean>(resolve => {
    Alert.alert(
      question.title,
      question.message,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: question.confirm, style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Ask `question` (utils/missedWorkouts.ts missedPickQuestion). Null on
 *  Cancel: nothing's written, and the pick isn't made either. */
export function askMissedPick(question: MissedPickQuestion): Promise<MissedPickAnswer | null> {
  return new Promise<MissedPickAnswer | null>(resolve => {
    Alert.alert(
      question.title,
      question.message,
      [
        ...question.buttons.map(b => ({ text: b.label, onPress: () => resolve(b.answer) })),
        { text: "Cancel", style: "cancel" as const, onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}
