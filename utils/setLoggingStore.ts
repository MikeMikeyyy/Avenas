// utils/setLoggingStore.ts
//
// What a set's marks can be logged with (user decisions, 2026-11-26; marks in
// utils/setMarks.ts), Settings' switches, on this phone only:
//   effort   the effort chips in the row of a set as it's ticked, and a set's
//            Effort in its exercise's ··· sheet. Off by default: most people
//            never rate a set.
//   scale    which way effort reads, RPE or RIR. Kept as RPE either way.
//   every    Rate Every Set: a set's effort chips stay open till it's rated or
//            skipped, whatever's ticked after it, and a set ticked on the lock
//            screen (where there are none) has them open when the app is next
//            opened (user request, 2026-11-27: "I cant log RPE in lock screen
//            ... I want to open the app and have to enter the rpe"; marks in
//            utils/setMarks.ts ratingAsked). On by default. Off, they're open
//            on the set ticked last alone, the next tick, the lock screen's
//            too, shutting them unrated.
//   drops    Add Drop Set in an exercise's ··· sheet (the Workout tab's where
//            a drop set fits, the builder's), and the D a tap on a set's
//            number comes to (utils/setMarks.ts kindAfterTap). On by default
//            (user decision, 2026-11-27: "enable that setting for all
//            users"), and the one switch for them: a program's own drop sets
//            turn nothing on.
// Off hides the buttons, never what's logged: a drop set or an RPE already
// there (logged before, imported, or in a program) still shows, in whichever
// scale is set.
// Read by the screens that log or show them as they come into view
// (hooks/useSetLogging.ts).

import { SET_LOGGING_KEY } from "../constants/programs";
import { getJSON, setJSON } from "./storage";
import type { EffortScale } from "./setMarks";

export type SetLogging = { effort: boolean; scale: EffortScale; drops: boolean; every: boolean };

export const DEFAULT_SET_LOGGING: SetLogging = { effort: false, scale: "rpe", drops: true, every: true };

/** A stored value, anything it lacks or got wrong from the default. */
export function setLoggingOf(stored: unknown): SetLogging {
  const s = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  return {
    effort: s.effort === true,
    scale: s.scale === "rir" ? "rir" : "rpe",
    // On unless turned off.
    drops: s.drops !== false,
    every: s.every !== false,
  };
}

export async function loadSetLogging(): Promise<SetLogging> {
  return setLoggingOf(await getJSON<unknown>(SET_LOGGING_KEY, null));
}

export function saveSetLogging(next: SetLogging): Promise<void> {
  return setJSON(SET_LOGGING_KEY, next);
}
