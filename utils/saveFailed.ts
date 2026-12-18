// utils/saveFailed.ts
//
// What's said when something the user saved couldn't be written on the phone
// (user decision, 2026-12-18). Storage errors went unsaid (CLAUDE.md: no
// Alerts), so a save that failed closed its page or stayed on screen as if it
// had saved, and what was entered was lost without a word when the app next
// opened. Only for a change the user made and is waiting on: a write in the
// background (a draft's autosave, a check run after a workout) stays quiet.
// Almost always the phone is full.

import { Alert } from "react-native";

type NotSaved = {
  /** What was entered is still on the page, to save again. */
  kept?: boolean;
  /** It's kept on the phone, and saved by itself the next time the app opens
   *  (a finished workout's WorkoutDraft.finishing). */
  later?: boolean;
  /** A Try Again that saves it again, beside Later. */
  retry?: () => void;
};

/** The words for `what` not saved, for a page whose own prompt says it. */
export function notSavedMessage(what: string, opts: Pick<NotSaved, "kept" | "later"> = {}): string {
  const kept = opts.kept ? " Everything you entered is still here." : "";
  const later = opts.later ? " It's kept on your phone, and is saved the next time you open the app." : "";
  return `Your phone couldn't save ${what}.${kept}${later} Try again, or free up some space if your phone is full.`;
}

/** Says `what` ("this workout", "that change") couldn't be saved. */
export function sayNotSaved(what: string, opts: NotSaved = {}): void {
  Alert.alert(
    "Couldn't Save",
    notSavedMessage(what, opts),
    opts.retry
      ? [{ text: "Later", style: "cancel" }, { text: "Try Again", onPress: opts.retry }]
      : [{ text: "OK" }],
  );
}
