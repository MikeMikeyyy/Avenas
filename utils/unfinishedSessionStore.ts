// utils/unfinishedSessionStore.ts
//
// The phone side of utils/unfinishedSession.ts. A session reaches the history
// by one road, Finish's and a filed session's alike (saveSessionToHistory).
// A session its day has left behind, never finished, goes to the Journal with
// what was entered in it (fileStaleDraft), and leaves a notice saying so for
// components/UnfinishedWorkoutWatcher.tsx to show once.

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  PROGRAMS_KEY, UNFINISHED_NOTICE_KEY, WORKOUT_DATES_KEY, WORKOUT_DRAFT_KEY, WORKOUT_HISTORY_KEY,
  WORKOUT_TIMER_PAUSED_KEY, WORKOUT_TIMER_START_KEY,
  type CompletedWorkout, type SavedProgram,
} from "../constants/programs";
import { scheduleCloudPush } from "../lib/syncManager";
import { awardWorkoutAchievements } from "./achievementStore";
import { completeIfFinished } from "./programFinish";
import { inTurn, readList, writeList } from "./storage";
import { UNIT_KEY } from "./units";
import { getEffectiveToday } from "./workout";
import {
  clockLive, completedFromDraft, draftIsOver, noticeFor, sessionSpan,
  type SavedClock, type UnfinishedNotice, type WorkoutDraft,
} from "./unfinishedSession";
import { heldCustomWorkout } from "./customWorkout";

/**
 * Adds a session to the history (newest first) and its day to the workout
 * dates, each read→write awaited in turn so a writer beside it can't be lost
 * (CLAUDE.md), then backs it up and checks it for records and milestones
 * against the history before it. A session already there (by id) isn't added
 * twice, so a filing cut short can run again. In its turn with every other
 * change to the lists (utils/storage.ts inTurn). Returns the history after it.
 * Throws if storage does.
 */
export async function saveSessionToHistory(completed: CompletedWorkout, isKg: boolean): Promise<CompletedWorkout[]> {
  const { history, next } = await inTurn(async () => {
    const dates = await readList<string>(WORKOUT_DATES_KEY);
    if (!dates.includes(completed.date)) await writeList(WORKOUT_DATES_KEY, [...dates, completed.date]);
    const history = await readList<CompletedWorkout>(WORKOUT_HISTORY_KEY);
    if (history.some(w => w.id === completed.id)) return { history, next: null };
    const next = [completed, ...history];
    await writeList(WORKOUT_HISTORY_KEY, next);
    return { history, next };
  });
  if (!next) return history;
  scheduleCloudPush();
  // PRs and workout milestones, checked against the history BEFORE this
  // session. Fire and forget: it never throws, and a failure mustn't block.
  void awardWorkoutAchievements(completed, history, isKg);
  return next;
}

/**
 * A session just logged, tied to the saved workout its finish summary saved
 * it as (CompletedWorkout.savedId; user request, 2026-11-22): saved after it
 * was finished, it was logged without one, so a rename of that saved workout
 * before it was done again left it behind. The caller waits for its own write
 * of the session first (the Workout tab's Finish); read → write, as every
 * history write is. Nothing when it's gone (deleted meanwhile) or already
 * tied to it. Throws if storage does.
 */
export async function linkSessionToSaved(sessionId: string, savedId: string): Promise<void> {
  const linked = await inTurn(async () => {
    const history = await readList<CompletedWorkout>(WORKOUT_HISTORY_KEY);
    const at = history.findIndex(w => w.id === sessionId);
    if (at < 0 || history[at].savedId === savedId) return false;
    await writeList(WORKOUT_HISTORY_KEY, history.map((w, i) => (i === at ? { ...w, savedId } : w)));
    return true;
  });
  if (linked) scheduleCloudPush();
}

/** A custom workout's name added to a program's other workouts
 *  (`extraWorkouts`), when it was started to be added to the program. */
export function addExtraWorkout(programId: string, name: string): Promise<void> {
  return inTurn(async () => {
    const programs = await readList<SavedProgram>(PROGRAMS_KEY);
    let changed = false;
    const next = programs.map(p => {
      if (p.id !== programId) return p;
      const extras = p.extraWorkouts ?? [];
      if (extras.includes(name)) return p;
      changed = true;
      return { ...p, extraWorkouts: [...extras, name] };
    });
    if (changed) await writeList(PROGRAMS_KEY, next);
  });
}

/** A saved number of milliseconds, or null. */
function savedMs(raw: string | null): number | null {
  const n = raw === null ? NaN : parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The workout clock as WorkoutTimerContext saved it. */
export async function loadSavedClock(): Promise<SavedClock> {
  const [startRaw, pausedRaw] = await Promise.all([
    AsyncStorage.getItem(WORKOUT_TIMER_START_KEY),
    AsyncStorage.getItem(WORKOUT_TIMER_PAUSED_KEY),
  ]);
  return { startMs: savedMs(startRaw), pausedMs: savedMs(pausedRaw) };
}

/** The Workout tab's saved session as it was written, if it's one the tab
 *  could have written: a finish cut short's too. */
async function readDraft(): Promise<WorkoutDraft | null> {
  const raw = await AsyncStorage.getItem(WORKOUT_DRAFT_KEY);
  if (!raw) return null;
  const draft = JSON.parse(raw) as WorkoutDraft | null;
  if (!draft || typeof draft !== "object" || !draft.log || !draft.workoutInfo) return null;
  return draft;
}

/** The Workout tab's saved session, if it holds a workout under way: not one
 *  that's being finished (WorkoutDraft.finishing), which fileStaleDraft puts in
 *  the history, so nothing asks to replace, discard or finish it again. */
export async function loadDraft(): Promise<WorkoutDraft | null> {
  const draft = await readDraft();
  return draft && !draft.finishing ? draft : null;
}

/** The custom workout the Workout tab holds, if any (utils/customWorkout.ts
 *  heldCustomWorkout), under way once its clock is going too: what a program
 *  made active replaces (app/programs.tsx, app/new-program.tsx), asking first
 *  once it's started. Read from storage, so a page needn't follow the clock.
 *  Never throws. */
export async function loadHeldCustomWorkout(): Promise<{ name: string; started: boolean } | null> {
  try {
    const [draft, clock] = await Promise.all([loadDraft(), loadSavedClock()]);
    const held = heldCustomWorkout(draft);
    return held && clockLive(clock) ? { ...held, started: true } : held;
  } catch (e) {
    if (__DEV__) console.warn("[avenas]", "loadHeldCustomWorkout", WORKOUT_DRAFT_KEY, e);
    return null;
  }
}

// Told when a workout is filed while the app is open (the Workout tab's day
// ending under it), so the notice shows then rather than on the next return.
const filedListeners = new Set<() => void>();
export function onUnfinishedFiled(listener: () => void): () => void {
  filedListeners.add(listener);
  return () => { filedListeners.delete(listener); };
}

/** The notice of a workout filed unfinished, taken so it shows once. */
export async function takeUnfinishedNotice(): Promise<UnfinishedNotice | null> {
  try {
    const raw = await AsyncStorage.getItem(UNFINISHED_NOTICE_KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(UNFINISHED_NOTICE_KEY);
    return JSON.parse(raw) as UnfinishedNotice;
  } catch (e) {
    if (__DEV__) console.warn("[avenas]", "takeUnfinishedNotice", UNFINISHED_NOTICE_KEY, e);
    return null;
  }
}

/**
 * The Workout tab's saved session, filed to the Journal once it's over: from a
 * day before today and not still being done (utils/unfinishedSession.ts
 * draftIsOver). Run at launch before anything is drawn (app/_layout.tsx), so
 * Home and the Journal open with it and the Workout tab starts on the new day,
 * and by the Workout tab when its day ends with the app open. A session still
 * on its day, or a late night still being logged, is left alone. One that's
 * over is saved if anything was entered in it, leaves a notice for
 * components/UnfinishedWorkoutWatcher.tsx, then goes, its clock with it: the
 * clock was its, and left running it showed a workout under way for hours.
 * Every step can run again, so a filing cut short finishes next time. A finish
 * cut short (WorkoutDraft.finishing) is completed here whatever its day, with
 * no notice: it was finished. `filed` is what was saved unfinished; `stale`
 * says a session that was over was found (and is gone, its clock with it).
 * Never throws.
 */
export function fileStaleDraft(now: Date = new Date()): Promise<{ stale: boolean; filed: CompletedWorkout | null }> {
  // One at a time: the launch, the Workout tab and the watcher can all ask at
  // once, and two reading the same draft would each save it (the history keeps
  // one, by id) and each leave a notice, which then showed twice.
  const run = filing.then(() => fileStaleDraftNow(now));
  filing = run.catch(() => {});
  return run;
}
let filing: Promise<unknown> = Promise.resolve();

/** Finish's own save of a session (the Workout tab's finalizeComplete), taking
 *  its turn with fileStaleDraft, which can meet the same session in the draft
 *  (WorkoutDraft.finishing) as the app comes back to the front: side by side,
 *  both read the history without it, and each saved it and checked it for
 *  records. One after the other, the second finds it saved. Returns the
 *  history after it. Throws if storage does. */
export function saveFinishedSession(completed: CompletedWorkout, isKg: boolean): Promise<CompletedWorkout[]> {
  const run = filing.then(() => saveSessionToHistory(completed, isKg));
  filing = run.catch(() => {});
  return run;
}

async function fileStaleDraftNow(now: Date): Promise<{ stale: boolean; filed: CompletedWorkout | null }> {
  try {
    const [draft, progRaw, histRaw, clock, unitRaw] = await Promise.all([
      readDraft(),
      AsyncStorage.getItem(PROGRAMS_KEY),
      AsyncStorage.getItem(WORKOUT_HISTORY_KEY),
      loadSavedClock(),
      AsyncStorage.getItem(UNIT_KEY),
    ]);
    // None, or not one the tab could have written: its restore throws that away.
    if (!draft) return { stale: false, filed: null };
    const programs: SavedProgram[] = progRaw ? JSON.parse(progRaw) : [];
    const active = programs.find(p => p.status === "active") ?? null;
    // The unit setting is "kg" or "lbs", kg until changed (contexts/UnitContext.tsx).
    const isKg = unitRaw === null || unitRaw === "kg";

    // A finish cut short (WorkoutDraft.finishing): the session goes to the
    // history as it was finished, once (saveSessionToHistory keeps one of an
    // id: it's there already when only the draft's removal was cut short), and
    // the draft goes. Never filed as unfinished: it was finished, with the times
    // its Complete Workout sheet said. Its clock goes with it, unless it's one
    // started since.
    if (draft.finishing) {
      const done = draft.finishing;
      await saveSessionToHistory(done, isKg);
      if (draft.isFreeWorkout && draft.freeWorkoutAddToProgram && active) {
        await addExtraWorkout(active.id, done.workoutName);
      }
      const ownClock = clock.startMs === null || clock.startMs <= new Date(done.completedAt).getTime();
      await AsyncStorage.multiRemove(ownClock ? [WORKOUT_DRAFT_KEY, WORKOUT_TIMER_START_KEY, WORKOUT_TIMER_PAUSED_KEY] : [WORKOUT_DRAFT_KEY]);
      await completeIfFinished(now);
      return { stale: ownClock, filed: null };
    }

    const history: CompletedWorkout[] = histRaw ? JSON.parse(histRaw) : [];
    if (!draftIsOver(draft, getEffectiveToday(active, history, now), clock, now.getTime())) {
      return { stale: false, filed: null };
    }

    // Named by when it ended, so filing the same session again finds it saved.
    const span = sessionSpan(draft, clock);
    const filed = completedFromDraft(draft, clock, `workout_${span ? span.end.getTime() : now.getTime()}`, isKg, now);
    if (filed) {
      await saveSessionToHistory(filed, isKg);
      await AsyncStorage.setItem(UNFINISHED_NOTICE_KEY, JSON.stringify(noticeFor(filed)));
    }
    await AsyncStorage.multiRemove([WORKOUT_DRAFT_KEY, WORKOUT_TIMER_START_KEY, WORKOUT_TIMER_PAUSED_KEY]);
    // As Finish does for a custom workout started to be added to the program,
    // and then: the program's last session ends it (utils/programFinish.ts).
    if (filed && draft.isFreeWorkout && draft.freeWorkoutAddToProgram && active) {
      await addExtraWorkout(active.id, filed.workoutName);
    }
    // Judged at the filing's own moment, as everything above it is.
    if (filed) await completeIfFinished(now);
    if (filed) filedListeners.forEach(l => l());
    return { stale: true, filed };
  } catch (e) {
    if (__DEV__) console.warn("[avenas]", "fileStaleDraft", WORKOUT_DRAFT_KEY, e);
    return { stale: false, filed: null };
  }
}
