// utils/importStore.ts
//
// An import from another app saved, and undone (Settings > Import & Export,
// utils/workoutImport.ts). The sessions go in as the Journal's log saves one
// (app/log-workout.tsx): into the workout history, their days into the workout
// dates. No achievement cards: these are old sessions, not ones just done, and
// a hundred-workout milestone for a file would mean nothing.
//
// A day chosen Replace takes your sessions on it out (user decision,
// 2026-11-25): their deletes recorded first (utils/syncLocal.ts noteDeleted),
// as every delete is, and taken back if the write then fails, or the next
// merge would delete them anyway. A program's session the file's took the
// place of leaves no gap in it; the program ends, or picks back up, as with
// any session saved or deleted (utils/programFinish.ts).
//
// What each import added is kept on this phone (IMPORT_LOG_KEY) so it can be
// undone (user request, 2026-10-23): each session by its day, finish and name,
// which every restore keeps (one from a backup made before 0057 gave each
// session a new id). An imported session edited since keeps its place if its
// finish or name changed. With them, whole, the sessions of yours it replaced,
// which the undo puts back. Never synced: a new phone has nothing to undo. An
// undo's sessions are deletions like any other (noteDeleted), so the account's
// other phone loses them too.
//
// One put back is a new copy (broughtBack): a delete is kept for
// TOMBSTONE_DAYS by the session's id AND by what it is (its day, finish and
// name, utils/syncMerge.ts naturalKey), so the same session back would be
// deleted again by the next merge, on this phone or the other. A new id and a
// finish a millisecond on make it another session to the backup; to the
// person it's theirs as it was.
//
// Read and written in one go, with what was there put back if any write fails,
// so an import or an undo happens whole or not at all, and fails out loud
// (throws): the screen says so.
//
// The file read for the review waits here in memory meanwhile
// (setPendingImport), being too big to pass to the review screen as a param.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { IMPORT_LOG_KEY, WORKOUT_DATES_KEY, WORKOUT_HISTORY_KEY, type CompletedWorkout, type SavedProgram } from "../constants/programs";
import { getJSON, inTurn } from "./storage";
import { forgetDeleted, noteDeleted } from "./syncLocal";
import { completeIfFinished, liftAutoHold, putBackAutoHold, reopenIfUnfinishedAfter, staleAutoHold } from "./programFinish";
import type { ImportPlan, ImportSource, ParsedImport } from "./workoutImport";

type SessionKey = { date: string; completedAt: string; workoutName: string };

export type ImportRecord = {
  /** When it was imported (epoch ms): also which one it is. */
  at: number;
  source: ImportSource;
  workouts: SessionKey[];
  /** Your sessions it took out (a day chosen Replace), whole, for its undo
   *  to put back. Absent when it replaced none. */
  replaced?: CompletedWorkout[];
  /** The hold the app put on by itself that it took off, its workouts
   *  showing training the week before it (utils/programFinish.ts
   *  staleAutoHold): the program as it was, held, for its undo to put back,
   *  and the sessions already in the hold's days then (by day, finish and
   *  name): one logged in them since keeps it off. Absent when it took none
   *  off. */
  liftedHold?: { program: SavedProgram; during: SessionKey[] };
};

/** More history than the phone can hold (an Android limit, see saveImport). */
export class ImportTooLargeError extends Error {}

/**
 * The most the saved history may come to on Android, in characters. Android's
 * storage (AsyncStorage's SQLite) reads a value back through a 2 MB window,
 * so a history saved any bigger couldn't be read again and would look empty;
 * about 650 workouts of six exercises fit. iPhones keep each value in a file of
 * its own, with no such limit.
 */
export const ANDROID_HISTORY_LIMIT_CHARS = 1_500_000;

const keyOf = (w: SessionKey) => `${w.date}|${w.completedAt}|${w.workoutName}`;
const sessionKey = (w: SessionKey): SessionKey => ({ date: w.date, completedAt: w.completedAt, workoutName: w.workoutName });

/** Every import still on record, newest first. */
export async function loadImports(): Promise<ImportRecord[]> {
  const list = await getJSON<ImportRecord[]>(IMPORT_LOG_KEY, []);
  return Array.isArray(list) ? list : [];
}

/** A key's raw value; a value that isn't JSON throws rather than reading as
 *  empty, so nothing is written over what's there. */
async function readList<T>(key: string): Promise<{ raw: string | null; list: T[] }> {
  const raw = await AsyncStorage.getItem(key);
  if (raw === null) return { raw, list: [] };
  const list: unknown = JSON.parse(raw);
  if (!Array.isArray(list)) throw new Error(`${key} isn't a list`);
  return { raw, list: list as T[] };
}

type Write = { key: string; value: string; was: string | null };

/** Writes each value in turn; on a failure, puts back what was there and throws. */
async function writeAll(writes: Write[]): Promise<void> {
  const done: Write[] = [];
  try {
    for (const w of writes) {
      await AsyncStorage.setItem(w.key, w.value);
      done.push(w);
    }
  } catch (e) {
    for (const w of done.reverse()) {
      try {
        if (w.was === null) await AsyncStorage.removeItem(w.key);
        else await AsyncStorage.setItem(w.key, w.was);
      } catch {
        // Nothing more to try: the error below is what's reported.
      }
    }
    throw e;
  }
}

/** `writes`, which take `gone` out of the history: their deletes recorded
 *  first, and taken back if a write fails. */
async function writeWithDeletes(gone: CompletedWorkout[], writes: Write[]): Promise<void> {
  await noteDeleted("workouts", gone);
  try {
    await writeAll(writes);
  } catch (e) {
    await forgetDeleted("workouts", gone);
    throw e;
  }
}

/** After a program's sessions come and go: one that ended it and went picks it
 *  back up, and one that finishes it ends it. */
async function settlePrograms(gone: CompletedWorkout[], came: CompletedWorkout[]): Promise<void> {
  // A program's sessions, a legacy one (no programId) included.
  const programs = gone.filter(w => w.programId !== "");
  if (programs.length > 0) await reopenIfUnfinishedAfter(programs);
  if (came.some(w => w.programId)) await completeIfFinished();
}

/**
 * Saves `plan` (utils/workoutImport.ts planImport): its sessions into the
 * history, the sessions of yours it replaces out. A day goes in only as the
 * review saw it: one with a session logged on it since (for a day that was
 * empty, any session) is left out whole, the file's and its Replace alike.
 * `maxHistoryChars` caps the history's saved size: Android's storage can't
 * read back a value much over 2 MB, and a history it can't read back would
 * read as empty.
 */
export async function saveImport(
  plan: Pick<ImportPlan, "workouts" | "replaced" | "seen">,
  source: ImportSource,
  opts: { maxHistoryChars?: number; now?: number } = {},
): Promise<{ added: number; skipped: number; replaced: number }> {
  const saved = await inTurn(() => writeImport(plan, source, opts));
  if (!saved.written) return saved.result;
  // Before the program is settled: a held program doesn't end by its last
  // day going by.
  if (saved.lifting) await liftAutoHold(saved.lifting);
  await settlePrograms(saved.removing, saved.adding);
  return saved.result;
}

/** saveImport's reads and writes, in one turn with every other change to the
 *  lists (utils/storage.ts inTurn): a workout finished as it saved was
 *  otherwise written away by the history it had read. What comes after (the
 *  hold lifted, the programs settled) takes turns of its own, after it. */
async function writeImport(
  plan: Pick<ImportPlan, "workouts" | "replaced" | "seen">,
  source: ImportSource,
  opts: { maxHistoryChars?: number; now?: number },
): Promise<{
  result: { added: number; skipped: number; replaced: number };
  written: boolean;
  lifting: SavedProgram | null;
  removing: CompletedWorkout[];
  adding: CompletedWorkout[];
}> {
  const history = await readList<CompletedWorkout>(WORKOUT_HISTORY_KEY);
  const onDay = new Map<string, CompletedWorkout[]>();
  for (const w of history.list) onDay.set(w.date, [...(onDay.get(w.date) ?? []), w]);
  const asSeen = (date: string) => {
    const now = onDay.get(date) ?? [];
    const seen = plan.seen[date];
    return seen ? now.every(w => seen.includes(w.id)) : now.length === 0;
  };
  const finish = (w: CompletedWorkout) => `${w.date}|${Date.parse(w.completedAt)}`;
  const there = new Set(history.list.map(finish));
  const adding = plan.workouts.filter(w => asSeen(w.date) && !there.has(finish(w)));
  const addingDays = new Set(adding.map(w => w.date));
  const outIds = new Set(plan.replaced.map(w => w.id));
  const removing = history.list.filter(w => outIds.has(w.id) && addingDays.has(w.date));
  const result = { added: adding.length, skipped: plan.workouts.length - adding.length, replaced: removing.length };
  if (adding.length === 0) return { result, written: false, lifting: null, removing, adding };

  const removingIds = new Set(removing.map(w => w.id));
  const nextHistory = JSON.stringify([...history.list.filter(w => !removingIds.has(w.id)), ...adding]);
  if (opts.maxHistoryChars !== undefined && nextHistory.length > opts.maxHistoryChars) {
    throw new ImportTooLargeError("history too large");
  }
  const dates = await readList<string>(WORKOUT_DATES_KEY);
  const nextDates = [...new Set([...dates.list, ...addingDays])];
  const log = await readList<ImportRecord>(IMPORT_LOG_KEY);
  // A hold the app put on by itself, opening for this import after a week
  // with nothing logged here, that these workouts show was a mistake: taken
  // off once they're in, and on record for the undo to put back.
  const lifting = await staleAutoHold(nextDates);
  const record: ImportRecord = {
    at: opts.now ?? Date.now(),
    source,
    workouts: adding.map(sessionKey),
    ...(removing.length > 0 ? { replaced: removing } : {}),
    ...(lifting ? {
      liftedHold: { program: lifting, during: history.list.filter(w => !removingIds.has(w.id) && w.date >= (lifting.pausedAt ?? "")).map(sessionKey) },
    } : {}),
  };
  await writeWithDeletes(removing, [
    { key: WORKOUT_HISTORY_KEY, value: nextHistory, was: history.raw },
    { key: WORKOUT_DATES_KEY, value: JSON.stringify(nextDates), was: dates.raw },
    { key: IMPORT_LOG_KEY, value: JSON.stringify([record, ...log.list]), was: log.raw },
  ]);
  return { result, written: true, lifting, removing, adding };
}

/** A session of yours an undo puts back: a new copy (see the top). */
export function broughtBack(w: CompletedWorkout, at: number): CompletedWorkout {
  const ms = Date.parse(w.completedAt);
  return { ...w, id: `${w.id}_back${at}`, completedAt: Number.isFinite(ms) ? new Date(ms + 1).toISOString() : w.completedAt };
}

/**
 * Takes out what the import made at `at` added, puts back the sessions of
 * yours it replaced, and drops its record. A day keeps its place in the
 * workout dates while anything else is logged on it. How many sessions came
 * out.
 */
export async function undoImport(at: number): Promise<number> {
  const undone = await inTurn(() => writeUndo(at));
  if (!undone) return 0;
  const { record, removed, back } = undone;
  await settlePrograms(removed, back);
  // The hold it took off, back on while nothing's been logged in its days
  // since (the sessions put back included: they were there before).
  if (record.liftedHold) {
    const { program, during } = record.liftedHold;
    const there = new Set([...during, ...back.map(sessionKey)].map(keyOf));
    await putBackAutoHold(program, w => there.has(keyOf(w)));
  }
  return removed.length;
}

/** undoImport's reads and writes, in one turn with every other change to the
 *  lists, as writeImport's are. Null when there's no such import. */
async function writeUndo(at: number): Promise<{ record: ImportRecord; removed: CompletedWorkout[]; back: CompletedWorkout[] } | null> {
  const log = await readList<ImportRecord>(IMPORT_LOG_KEY);
  const record = log.list.find(r => r.at === at);
  if (!record) return null;
  const history = await readList<CompletedWorkout>(WORKOUT_HISTORY_KEY);
  // As many of each as it added: the same session twice comes out twice.
  const owed = new Map<string, number>();
  for (const w of record.workouts) owed.set(keyOf(w), (owed.get(keyOf(w)) ?? 0) + 1);
  const removed: CompletedWorkout[] = [];
  const kept = history.list.filter(w => {
    const n = owed.get(keyOf(w)) ?? 0;
    if (n === 0) return true;
    owed.set(keyOf(w), n - 1);
    removed.push(w);
    return false;
  });
  const replaced = record.replaced ?? [];
  const back = replaced.map(w => broughtBack(w, at));
  const nextHistory = [...back, ...kept];
  // An earlier import's session put back is known to that import's record by
  // its new finish, so its undo still takes it out.
  const moved = new Map(replaced.map((w, i) => [keyOf(w), sessionKey(back[i])]));
  const nextLog = log.list
    .filter(r => r.at !== at)
    .map(r => (r.workouts.some(w => moved.has(keyOf(w))) ? { ...r, workouts: r.workouts.map(w => moved.get(keyOf(w)) ?? w) } : r));
  const dates = await readList<string>(WORKOUT_DATES_KEY);
  const stillLogged = new Set(nextHistory.map(w => w.date));
  const freed = new Set(record.workouts.map(w => w.date).filter(d => !stillLogged.has(d)));
  const nextDates = [...new Set([...dates.list.filter(d => !freed.has(d)), ...back.map(w => w.date)])];
  // Recorded before they go, so the undo reaches the account's other phone and
  // no merge brings them back (utils/syncLocal.ts).
  await writeWithDeletes(removed, [
    { key: WORKOUT_HISTORY_KEY, value: JSON.stringify(nextHistory), was: history.raw },
    { key: WORKOUT_DATES_KEY, value: JSON.stringify(nextDates), was: dates.raw },
    { key: IMPORT_LOG_KEY, value: JSON.stringify(nextLog), was: log.raw },
  ]);
  return { record, removed, back };
}

// ─── The file being reviewed ─────────────────────────────────────────────────

let pending: { parsed: ParsedImport; fileName: string } | null = null;

export function setPendingImport(next: { parsed: ParsedImport; fileName: string } | null): void {
  pending = next;
}

export function pendingImport(): { parsed: ParsedImport; fileName: string } | null {
  return pending;
}
