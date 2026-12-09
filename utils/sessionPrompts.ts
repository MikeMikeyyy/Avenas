// utils/sessionPrompts.ts
//
// The question the Workout tab asks before another workout takes the place of
// one under way (utils/heldSession.ts workoutGoesMessage; user request,
// 2026-12-08). The phone's own prompt, so the solo flows answer it as the
// screen does (scripts/harness/solo/flows.ts).

import { Alert } from "react-native";

import { workoutGoesMessage } from "./heldSession";
import { displayWorkoutName } from "./programDays";

/** Ask whether `workoutName`, under way, may go for what `title` names (a day
 *  picked on Change Workout Day, a custom workout begun). False on Cancel:
 *  nothing changes, and the workout carries on as it was. */
export function confirmWorkoutGoes(title: string, workoutName: string): Promise<boolean> {
  return new Promise<boolean>(resolve => {
    Alert.alert(
      title,
      workoutGoesMessage(displayWorkoutName(workoutName)),
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Continue", style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
