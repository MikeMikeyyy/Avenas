// utils/programPause.ts
//
// Putting an ACTIVE program temporarily on hold, and taking it off hold again.
//
// Distinct from Make Inactive: that drops a program out of the active slot so
// another can take its place (and sets status "paused", which means "shelved").
// A hold keeps the program active and in its slot — it just stops scheduling
// workouts and freezes the week counter until resumed. The state is the single
// `pausedAt` field on SavedProgram.
//
// ── The resume arithmetic ────────────────────────────────────────────────────
// utils/workout.ts resolveDayIndex computes
//   dayIndex = (daysPassed + cycleOffset) mod cycleDays,  daysPassed = date - startDate
//
// so shifting startDate forward by the paused days N does TWO jobs at once:
//
//   1. Weeks stop counting across the hold (getCurrentWeek measures from
//      startDate), so the finish date moves back by N.
//   2. daysPassed lands back on its value at the moment of pausing — i.e. the
//      cycle resumes on the day you paused, with no offset change at all.
//
// "Continue with today's workout" is then the same shift plus `cycleOffset += N`
// to cancel (2) while keeping (1).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert } from "react-native";
import { PROGRAMS_KEY, WORKOUT_DATES_KEY, WORKOUT_DAY_OVERRIDE_KEY, getCurrentWeek, type CompletedWorkout, type SavedProgram } from "../constants/programs";
import { scheduleCloudPush } from "../lib/syncManager";
import { addDaysYMD, todayYMD } from "./dates";
import { AUTO_PAUSE_AFTER_DAYS, idleDays } from "./programHolds";
import { noteAutoPause } from "./syncLocal";
import { completeIfFinished } from "./programFinish";
import { resumedFrom, type ResumeMode } from "./programLifecycle";
import { getEffectiveToday, resolveDayIndex } from "./workout";
import { sayNotSaved } from "./saveFailed";
import { inTurn, readList, writeList } from "./storage";

/**
 * The first day a hold asked for on `whenYMD` covers: that day, or the next
 * once a workout is logged on it. A day already trained isn't held: held from
 * it, its workout dropped out of the day's count (its number changed) and a
 * resume "where I left off" came back to the day already done (found by a
 * history probe of the solo flows, 2026-11-16). As a program made active
 * never starts on a day already trained (utils/programStart.ts).
 */
export function holdStartsOn(whenYMD: string, history: readonly Pick<CompletedWorkout, "date">[]): string {
  return history.some(w => w.date === whenYMD) ? addDaysYMD(whenYMD, 1) : whenYMD;
}

/** Put `programId` on hold as of `whenYMD` (from the day after, once a
 *  workout's logged that day: holdStartsOn). Returns the updated list. */
export function pauseProgram(
  programs: SavedProgram[],
  programId: string,
  whenYMD: string,
  history: readonly Pick<CompletedWorkout, "date">[],
): SavedProgram[] {
  const from = holdStartsOn(whenYMD, history);
  return programs.map(p => {
    if (p.id !== programId) return p;
    // Snapshot the COMPUTED week, not the stored one. Nothing writes
    // currentWeek while a program runs — it's set to 1 at activation and only
    // updated when the program is demoted — so p.currentWeek is stale and
    // freezing on it would drop a week-8 program back to week 1. Called before
    // pausedAt is set, so getCurrentWeek still measures from startDate, as of
    // now, the week the program shows: held from the day after a workout,
    // that day can begin the next week, and frozen on it "Paused on week 3"
    // read a week on from the one it was paused in (it resumes there).
    const week = getCurrentWeek(p);
    return { ...p, pausedAt: from, currentWeek: week };
  });
}

/** How a resumed program should pick the cycle back up (utils/programLifecycle.ts). */
export type { ResumeMode } from "./programLifecycle";

/**
 * Take `programId` off hold. Both modes shift startDate forward by the paused
 * days so the remaining weeks are preserved; "today" additionally bumps
 * cycleOffset to cancel the cycle shift that comes with it. The step itself is
 * resumedFrom (utils/programLifecycle.ts), which a finished program carried on
 * takes too.
 *
 * An unparseable startDate just clears the hold rather than trapping the user
 * in it, leaving the dates for the resolvers' own null handling to catch. The
 * hold itself is kept: the shift re-dates every day before it, and this is
 * what lets a past date be read as it was and the run's first day be found
 * again (utils/programHolds.ts). Kept for a same-day resume too, a hold of no
 * days, which moves nothing: it's still the last time the program came back,
 * and the week-idle auto-pause counts from that (idleDays). Left out, a program
 * the auto-pause held after a week off and resumed the same day held itself
 * again the next time the app opened, and after every resume until a workout
 * was logged (user report, 2026-10-13). The rest days and moves around the hold
 * are settled for the shifted timeline (marksAfterHold): what the hold
 * swallowed goes, and each move still standing keeps a rest day, so it picks up
 * exactly where it was on the pause day and still finishes on time.
 */
export function resumeProgram(
  programs: SavedProgram[],
  programId: string,
  mode: ResumeMode,
  onYMD: string = todayYMD(),
): SavedProgram[] {
  return programs.map(p => (p.id !== programId || !p.pausedAt ? p : resumedFrom(p, p.pausedAt, mode, onYMD)));
}

/**
 * The two cycle days a resume could land on, for the "which day?" prompt.
 * `today` is the natural day had the pause not happened; `whereILeftOff` is the
 * day the program was on when it was paused. Equal values mean there's nothing
 * to ask about.
 */
export function resumeDayOptions(
  program: SavedProgram,
  onYMD: string = todayYMD(),
): { today: number | null; whereILeftOff: number | null } {
  if (!program.pausedAt) return { today: null, whereILeftOff: null };
  // Run the real resume both ways and read the day each lands on. It must be the
  // PAUSED program that goes in — resumeProgram no-ops on one without pausedAt,
  // which would make both options identical and the prompt never appear. The
  // results already have pausedAt cleared, so resolveDayIndex's hold guard is
  // satisfied. Nothing is persisted; these are hypotheticals.
  const [withToday] = resumeProgram([program], program.id, "today", onYMD);
  const [withLeftOff] = resumeProgram([program], program.id, "whereILeftOff", onYMD);
  return {
    today: resolveDayIndex(withToday, onYMD),
    whereILeftOff: resolveDayIndex(withLeftOff, onYMD),
  };
}

/** The name of a cycle day index, or null for Rest/empty. */
export function dayNameAt(program: SavedProgram, dayIndex: number | null): string | null {
  if (dayIndex === null) return null;
  const name = program.cyclePattern[dayIndex];
  return !name || name === "Rest" ? null : name;
}

// How long it's been since anything was done: utils/programHolds.ts (pure, so
// the verify scripts can pin it).
export { idleDays } from "./programHolds";

/**
 * Take a program off hold, asking which day to pick up on when the two answers
 * differ, then persist. Returns the updated list, or null when the user
 * cancelled, the program wasn't paused, or it couldn't be saved (said here).
 *
 * Lives here rather than in a screen because two places resume: the actions
 * sheet on My Programs and the paused screen on the Workout tab. Duplicating
 * the prompt would let the two drift, and one of them would eventually stop
 * offering the day choice.
 */
export async function resumeWithPrompt(programId: string): Promise<SavedProgram[] | null> {
  const notSaved = (e: unknown) => {
    if (__DEV__) console.warn("[avenas]", "resumeWithPrompt", PROGRAMS_KEY, e);
    sayNotSaved("that change");
    return null;
  };
  let program: SavedProgram | undefined;
  try {
    program = (await readList<SavedProgram>(PROGRAMS_KEY)).find(p => p.id === programId);
  } catch (e) {
    return notSaved(e);
  }
  if (!program?.pausedAt) return null;

  // Made to the programs as they're stored as the day's picked, in its turn
  // with every other change to them (utils/storage.ts inTurn): written over
  // the list read before the question, a change made while it was up (a group's
  // program joined, the other phone's backup) was written away.
  const commit = async (mode: ResumeMode): Promise<SavedProgram[] | null> => {
    let updated: SavedProgram[];
    try {
      updated = await inTurn(async () => {
        const next = resumeProgram(await readList<SavedProgram>(PROGRAMS_KEY), programId, mode);
        await writeList(PROGRAMS_KEY, next);
        return next;
      });
    } catch (e) {
      return notSaved(e);
    }
    // A resume re-decides what today is, so any same-day override left from
    // before the hold is stale by definition. Leaving it meant the Workout tab
    // kept honouring it while Home read the resumed cycle — the two showed
    // different workouts for the same day with nothing to reconcile them.
    // Going inactive and going on hold already clear it for the same reason.
    // A custom workout's goes too, as with Set Workout Date: the day picked
    // here takes its place, unless it's under way (utils/heldSession.ts).
    await AsyncStorage.removeItem(WORKOUT_DAY_OVERRIDE_KEY).catch(() => {});
    scheduleCloudPush();
    return updated;
  };

  const { today, whereILeftOff } = resumeDayOptions(program);
  // Same day either way (a same-day resume, or two days that land on the same
  // workout): nothing worth interrupting for.
  if (today === whereILeftOff) return commit("whereILeftOff");

  const todayName = dayNameAt(program, today) ?? "Rest";
  const leftOffName = dayNameAt(program, whereILeftOff) ?? "Rest";
  return new Promise<SavedProgram[] | null>(resolve => {
    Alert.alert(
      "Resume Program",
      `You paused on ${leftOffName}. Where should the cycle pick up?`,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
        { text: `Today (${todayName})`, onPress: () => { void commit("today").then(resolve); } },
        { text: `Carry on (${leftOffName})`, onPress: () => { void commit("whereILeftOff").then(resolve); } },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/**
 * What the active program needs as the app opens or comes back to the front
 * (app/_layout.tsx): completed if its run finished while the app was away
 * (utils/programFinish.ts), then held after a week with nothing logged
 * (autoPauseIfIdle). In that order, one after the other, as both write the
 * programs: a run that finished before the week went by is finished, not on
 * hold. Never throws.
 */
export async function settleActiveProgram(): Promise<void> {
  await completeIfFinished();
  await autoPauseIfIdle();
}

/** A week off with nothing logged puts the program on hold by itself. */
export { AUTO_PAUSE_AFTER_DAYS } from "./programHolds";

/**
 * Pause the active program when a full week has gone by with no workouts.
 * Returns the program that was paused, or null when nothing changed.
 *
 * pausedAt is set to TODAY (the day the Workout tab is on) rather than the
 * day the streak actually broke:
 * backdating would retroactively blank days the weekly strip has already shown
 * as scheduled, and this change should only ever apply going forward.
 *
 * Safe to call on every launch and foreground — it no-ops once paused.
 */
export async function autoPauseIfIdle(): Promise<SavedProgram | null> {
  try {
    // In its turn with every other change to the programs (utils/storage.ts
    // inTurn): a session saved as it read them was otherwise written away.
    return await inTurn(async () => {
      const programs = await readList<SavedProgram>(PROGRAMS_KEY);
      const active = programs.find(p => p.status === "active");
      if (!active || active.pausedAt) return null;

      const dates = await readList<string>(WORKOUT_DATES_KEY);
      if (idleDays(active, dates) < AUTO_PAUSE_AFTER_DAYS) return null;

      // From the day the Workout tab is on (before 3am it can still be
      // yesterday), as a pause from My Programs is: from the calendar day, a 1am
      // open left last night's workout up on a held program, and a move put it
      // inside the hold.
      const logged = dates.map(date => ({ date }));
      const updated = pauseProgram(programs, active.id, getEffectiveToday(active, logged), logged);
      await writeList(PROGRAMS_KEY, updated);
      const held = updated.find(p => p.id === active.id) ?? null;
      // Marked as the app's own: on a phone that was behind (the account's other
      // phone trained meanwhile), the next merge with the backup undoes it
      // (utils/syncMerge.ts undoStaleAutoPause). In the same turn, so no merge
      // finds the hold without it.
      if (held?.pausedAt) await noteAutoPause({ programId: held.id, pausedAt: held.pausedAt });
      return held;
    });
  } catch (err) {
    if (__DEV__) console.warn("[avenas] autoPauseIfIdle", err);
    return null;
  }
}
