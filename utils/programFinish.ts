// utils/programFinish.ts
//
// The phone side of a program ending by itself (user decision, 2026-11-05: once
// the last session is done it completes; Mark Complete is for ending one
// early). The rules are pure, in utils/programLifecycle.ts: runFinishedOn says
// when a run has finished (its last session done, or its last day gone by),
// completeFinishedRun completes it, and programsAfterDeletedSession picks it
// back up when the session that finished it is deleted (Delete & Redo on the
// last workout). Here they're read from and written to the phone.
//
// Asked after each session is saved (the Workout tab's Finish, a workout filed
// unfinished, a Journal log), after one is deleted, and as the app opens and
// comes back to the front (utils/programPause.ts settleActiveProgram, before
// the week-idle hold). No react-native here: the session store imports this,
// and scripts/verify-unfinished-session.ts loads that under plain Node.

import {
  PROGRAMS_KEY, WORKOUT_DAY_OVERRIDE_KEY, WORKOUT_HISTORY_KEY,
  type CompletedWorkout, type SavedProgram,
} from "../constants/programs";
import { autoPauseWasStale } from "./programHolds";
import { repairMovesFrom } from "./skippedDates";
import { clearAutoPause, noteAutoPause, readAutoPause } from "./syncLocal";
import { scheduleCloudPush } from "../lib/syncManager";
import { awardProgramAchievement } from "./achievementStore";
import { completeFinishedRun, programsAfterDeletedSession } from "./programLifecycle";
import { getJSON, inTurn, readList, removeKey, writeList } from "./storage";
import { getEffectiveToday, type DayOverride } from "./workout";

// Read to decide a change and write it: a read that fails throws, so nothing
// is decided on, or written over, an empty list in its place (readList).
const readPrograms = () => readList<SavedProgram>(PROGRAMS_KEY);
const readHistory = () => readList<CompletedWorkout>(WORKOUT_HISTORY_KEY);

/**
 * Complete the active program when its run has finished, on the day it did,
 * as Mark Complete would: it's backed up, and having run its full length it
 * earns the achievement. Returns the program as completed, or null when
 * nothing finished. Never throws.
 *
 * Today's pick goes with the run when nothing's been done on it, as Mark
 * Complete's does: Home would offer it with no program to do it in, while the
 * Workout tab said No Active Program. One already done stays, so a Delete &
 * Redo of the last session (which picks the program back up) redoes the day
 * that was picked; one from another day is never read, so it's left alone. A
 * custom workout's pick stays, as with Mark Complete (dropRunPick).
 *
 * `now`: the moment it's judged at, the clock's unless a caller judging by a
 * moment of its own passes it (fileStaleDraft, which files by its `now`: by
 * the clock instead, its test began failing the day the real date passed its
 * program's last day, 2026-11-26).
 */
export async function completeIfFinished(now: Date = new Date()): Promise<SavedProgram | null> {
  try {
    const done = await inTurn(async () => {
      const programs = await readPrograms();
      const active = programs.find(p => p.status === "active") ?? null;
      if (!active) return null;
      const history = await readHistory();
      // The day the app is on: before 3am, a last workout from last night can
      // still be done.
      const today = getEffectiveToday(active, history, now);
      const { programs: updated, finished } = completeFinishedRun(programs, history, today);
      if (!finished) return null;
      await writeList(PROGRAMS_KEY, updated);
      const pick = await getJSON<DayOverride | null>(WORKOUT_DAY_OVERRIDE_KEY, null);
      if (pick?.date === today && !pick.custom && !history.some(w => w.date === today)) await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      return { finished, program: updated.find(p => p.id === finished.program.id) ?? null };
    });
    if (!done) return null;
    scheduleCloudPush();
    void awardProgramAchievement(done.finished.program, done.finished.week);
    return done.program;
  } catch (e) {
    if (__DEV__) console.warn("[avenas]", "completeIfFinished", PROGRAMS_KEY, e);
    return null;
  }
}

/**
 * After `deleted` has been taken out of the history: the program it finished
 * picked back up, when it's what finished it and the program's last day hasn't
 * gone by (programsAfterDeletedSession). True when one was. Never throws.
 */
export function reopenIfUnfinished(deleted: CompletedWorkout): Promise<boolean> {
  return reopenIfUnfinishedAfter([deleted]);
}

/**
 * reopenIfUnfinished for sessions taken out together (an import's Replace and
 * its undo): the programs and history read once, not once a session, which
 * for a few hundred took seconds. Never throws.
 */
export async function reopenIfUnfinishedAfter(deleted: readonly CompletedWorkout[]): Promise<boolean> {
  if (deleted.length === 0) return false;
  try {
    return await inTurn(() => reopenInTurn(deleted));
  } catch (e) {
    if (__DEV__) console.warn("[avenas]", "reopenIfUnfinished", PROGRAMS_KEY, e);
    return false;
  }
}

/** reopenIfUnfinishedAfter's change, in its turn. Throws if storage does. */
async function reopenInTurn(deleted: readonly CompletedWorkout[]): Promise<boolean> {
  const programs = await readPrograms();
  const history = await readHistory();
  const updated = deleted.reduce((ps, w) => programsAfterDeletedSession(ps, w, history), programs);
  const reopened = updated !== programs;
  if (reopened) {
    await writeList(PROGRAMS_KEY, updated);
    scheduleCloudPush();
  }
  // Not picked back up, with no program running and nothing left done today:
  // today's pick went with the run that ended (completeIfFinished keeps a
  // done one only for a redo the program comes back for). Left, Home offered
  // it while the Workout tab said No Active Program (found by the solo flows,
  // 2026-11-16: a run that ended when a Journal log moved its start back,
  // then its day's workout deleted).
  if (!updated.some(p => p.status === "active")) {
    const today = getEffectiveToday(null, history);
    const pick = await getJSON<DayOverride | null>(WORKOUT_DAY_OVERRIDE_KEY, null);
    if (pick?.date === today && !pick.custom && !history.some(w => w.date === today)) await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
  }
  return reopened;
}

/**
 * Today's pick, gone with a run that stops (Make Inactive, Pause, Mark
 * Complete): it was one of the run's days, and left behind Home kept offering
 * it. A custom workout's stays, and the custom workout with it
 * (utils/customWorkout.ts): it was never the run's, and it was kept through
 * these while a custom workout counted as started from the moment it was
 * begun. Never throws.
 */
export async function dropRunPick(): Promise<void> {
  const pick = await getJSON<DayOverride | null>(WORKOUT_DAY_OVERRIDE_KEY, null);
  if (pick && !pick.custom) await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
}

/** A hold the app put on by itself (utils/syncLocal.ts AUTO_PAUSE_KEY). */
export type AutoHold = { programId: string; pausedAt: string };

/**
 * The hold the app put on by itself that workouts on `dates` would show was a
 * mistake, one in the week before it began (utils/programHolds.ts
 * autoPauseWasStale), or null. An import of another app's history has to open
 * the app, and the opening held the program first (user report, 2026-11-30;
 * utils/importStore.ts saveImport).
 */
export async function staleAutoHold(dates: readonly string[]): Promise<SavedProgram | null> {
  const marker = await readAutoPause();
  if (!marker) return null;
  const held = (await readPrograms()).find(p => p.id === marker.programId);
  return held && autoPauseWasStale(held, marker, dates) ? held : null;
}

/** `held` with its hold off, as if it was never put on. Still on, the hold
 *  has moved no date (a resume moves the dates; the week it froze at,
 *  currentWeek, is read only while held), so off, the program is on the go,
 *  its days as they were. But nothing found a rest day in it for a move (the
 *  search stops at a hold, utils/skippedDates.ts freeRestDate), so the moves
 *  still owed one are paired from the day it began (repairMovesFrom), as a
 *  resume pairs them from its own day (marksAfterHold): a change of the
 *  program's days while held left two moves with none, though the days it
 *  gave them rest days, and the next move paired them, bringing the finish
 *  forward though it said it was moved a day on (found by the solo flows,
 *  2026-12-03). */
const withoutHold = (held: SavedProgram): SavedProgram => {
  const lifted: SavedProgram = { ...held, pausedAt: undefined };
  return held.pausedAt ? repairMovesFrom(lifted, held.pausedAt) : lifted;
};

/** Take that hold off (`held`: the program as staleAutoHold found it). */
export async function liftAutoHold(held: SavedProgram): Promise<void> {
  await inTurn(async () => {
    const programs = await readPrograms();
    await writeList(PROGRAMS_KEY, programs.map(p => (p.id === held.id && p.pausedAt === held.pausedAt ? withoutHold(p) : p)));
    await clearAutoPause();
  });
  scheduleCloudPush();
}

/**
 * Put back a hold an import took off, as its undo takes the import out
 * (utils/importStore.ts undoImport): `held`, the program as it was, back as
 * it was, while nothing has changed it since the hold came off and nothing's
 * in the hold's days but what was there then (`wasThere`: a session the hold
 * already had, a custom workout logged while held). Something changed or
 * logged since, it stays off. True if it went back on.
 */
export async function putBackAutoHold(held: SavedProgram, wasThere: (w: CompletedWorkout) => boolean): Promise<boolean> {
  const from = held.pausedAt;
  if (!from) return false;
  const putBack = await inTurn(async () => {
    const programs = await readPrograms();
    const now = programs.find(p => p.id === held.id);
    if (!now || JSON.stringify(now) !== JSON.stringify(withoutHold(held))) return false;
    const history = await readHistory();
    if (history.some(w => w.date >= from && !wasThere(w))) return false;
    await writeList(PROGRAMS_KEY, programs.map(p => (p.id === held.id ? held : p)));
    await noteAutoPause({ programId: held.id, pausedAt: from });
    return true;
  });
  if (putBack) scheduleCloudPush();
  return putBack;
}
