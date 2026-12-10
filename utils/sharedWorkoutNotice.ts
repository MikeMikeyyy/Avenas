// utils/sharedWorkoutNotice.ts
//
// A workout just shared to groups from the pages after Finish
// (components/WorkoutSummarySheet.tsx), for Home to say so. Share there takes
// the pages away as Done does and lands on Home as Done does (user request,
// 2026-12-10: "so we dont have to do both"), so it's Home that says where it
// went, with Undo (UndoToast). Held for the app's run only, and taken once:
// Home takes it as it comes into view.
//
// Pure: no RN imports, so `scripts/verify-workout-story.ts` can run it.

/** Where a workout just went: Undo takes its rows back. */
export type SharedWorkoutNotice = {
  /** Who shared it (its rows' owner). */
  owner: string;
  /** Its rows, one per group (lib/groupWins.ts unshareWorkout). */
  ids: string[];
  /** What the banner says (sharedWorkoutLine). */
  message: string;
};

/** The banner's words: the group's name, or how many. */
export function sharedWorkoutLine(groupNames: readonly string[]): string {
  return groupNames.length === 1 ? `Shared to ${groupNames[0]}` : `Shared to ${groupNames.length} groups`;
}

let waiting: SharedWorkoutNotice | null = null;

/** Shared, as the pages go: for Home. */
export function noteSharedWorkout(notice: SharedWorkoutNotice): void {
  waiting = notice;
}

/** Home's, once: what's waiting, if anything, and then nothing. */
export function takeSharedWorkout(): SharedWorkoutNotice | null {
  const notice = waiting;
  waiting = null;
  return notice;
}
