// utils/sessionPrompts.ts
//
// The question the Workout tab asks before another workout takes the place of
// one under way (utils/heldSession.ts workoutGoesMessage; user request,
// 2026-12-08), and Log Workout's before its Workout Options change the
// workout it's entering (utils/logWorkout.ts logGoesMessage; 2026-12-20). The
// phone's own prompt, so the solo flows answer it as the screen does
// (scripts/harness/solo/flows.ts).

import { Alert } from "react-native";

import { workoutGoesMessage } from "./heldSession";
import { logGoesMessage } from "./logWorkout";
import { displayWorkoutName } from "./programDays";

/** Cancel or Continue on `message`, as `title`: true on Continue. */
function askToContinue(title: string, message: string): Promise<boolean> {
  return new Promise<boolean>(resolve => {
    Alert.alert(
      title,
      message,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Continue", style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Ask whether `workoutName`, under way, may go for what `title` names (a day
 *  picked on Change Workout Day, a custom workout begun). False on Cancel:
 *  nothing changes, and the workout carries on as it was. */
export function confirmWorkoutGoes(title: string, workoutName: string): Promise<boolean> {
  return askToContinue(title, workoutGoesMessage(displayWorkoutName(workoutName)));
}

/** Log Workout's, the same question: whether what's been entered for
 *  `workoutName` may be cleared for what `title` names (utils/logWorkout.ts
 *  logGoesMessage). False on Cancel: the page stays as it is. */
export function confirmLogGoes(title: string, workoutName: string): Promise<boolean> {
  return askToContinue(title, logGoesMessage(displayWorkoutName(workoutName)));
}
