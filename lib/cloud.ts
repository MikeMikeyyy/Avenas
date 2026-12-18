// Network layer: the account's backup (push, pull, and merging it with another
// phone's), counts, the profile.
//
// Imports the Supabase client and AsyncStorage: on the phone, and in the node
// harness through its stand-ins (scripts/harness/app.ts).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { signOutHere, supabase } from "./supabase";
import { getJSON, inTurn, removeKey, setJSON, writeList } from "../utils/storage";
import { ACHIEVEMENTS_KEY } from "../constants/achievements";
import {
  PROGRAMS_KEY, WORKOUT_DATES_KEY, WORKOUT_HISTORY_KEY, WORKOUT_DRAFT_KEY, WORKOUT_DAY_OVERRIDE_KEY,
  UNFINISHED_NOTICE_KEY, IMPORT_LOG_KEY, SAVED_WORKOUTS_KEY, MISSED_DISMISSED_KEY,
  type CompletedWorkout, type SavedProgram, type SavedWorkout,
} from "../constants/programs";
import { JOURNAL_KEY, type JournalEntry } from "../constants/journal";
import { CUSTOM_KEY, EXERCISE_MEDIA_UPLOADS_KEY, type CustomExercise } from "../constants/exercises";
import { liveCustoms } from "../utils/customExercises";
import { refreshAssisted } from "../utils/assistedStore";
import {
  customFromRow,
  journalFromRows,
  savedFromRow,
  snapshotFromRows,
  toReplaceUserDataPayload,
} from "./mappers";
import type { BackupStateRow, MyBackupPayload } from "./database.types";
import {
  applyChanges, baseOfInSlices, datesAfter, droppedWithoutDelete, hashText, mergeSnapshots, sameBase, sameTombstones,
  undoStaleAutoPause, type MergeResult, type SyncSnapshot, type Tombstone,
} from "../utils/syncMerge";
import {
  SYNC_ACCOUNT_KEYS, addTombstones, clearAutoPause, deviceId, readAutoPause, readLocalChangedAt,
  readSyncState, readTombstones, writeSyncState,
} from "../utils/syncLocal";
import { emitSyncedDataChanged } from "../utils/syncEvents";
import { AUTO_PAUSE_AFTER_DAYS } from "../utils/programHolds";
import { ACCOUNT_TYPE_KEY, type AccountType } from "../contexts/AccountTypeContext";
import { UNIT_KEY } from "../utils/units";
import {
  CLIENTS_KEY, CLIENT_DATA_PREFIX, CONNECTION_ROLES_KEY, PT_SEEDED_KEY, SHARED_PROGRAMS_KEY, TRAINER_CLIENTS_KEY,
  clearTrainerData, relinkSharesAfterRestore,
} from "../utils/trainerStore";
import { clearChatData } from "../utils/chatStore";
import { clearModerationData } from "../utils/moderation";
import { clearProgressSessions } from "../utils/progressSession";
import { unregisterPushToken } from "./push";
import { deleteMyExerciseMedia } from "./exerciseMedia";
import { deleteMyChatMedia } from "./chatMedia";
import { removeOwnedGroupPhotos } from "./groups";

export type SyncCounts = {
  programs: number;
  workouts: number;
  journal: number;
  customExercises: number;
};

/**
 * Make this phone's copy the account's backup, whatever another phone has
 * backed up (Keep Device Data on the "Data found on this device" prompt).
 * Every other backup goes through syncBackup, which merges.
 *
 * replace_user_data (migration 0004) replaces the whole copy in ONE
 * transaction, so a failure rolls back instead of leaving it wiped or partial;
 * workouts point at their program by its place in the list (program_index),
 * which the server turns into the program row it mints.
 */
export async function pushAllLocalDataToCloud(userId: string): Promise<SyncCounts> {
  await syncBackup(userId, "replace");
  return localCounts();
}

/** Row counts currently in the cloud for this user (Data & Sync, and whether
 *  either side has anything). Custom exercises are the ones you can see: a
 *  deleted one stays in the backup for its sessions (0048) but isn't counted,
 *  or Data & Sync would show it there after you'd deleted it. */
export async function cloudCounts(userId: string): Promise<SyncCounts> {
  const count = async (table: "programs" | "workouts" | "journal_entries" | "custom_exercises") => {
    const { count: c, error } = await supabase
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);
    if (error) throw new Error(`count ${table}: ${error.message}`);
    return c ?? 0;
  };
  const liveCustomCount = async () => {
    const { count: c, error } = await supabase
      .from("custom_exercises")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("deleted_at", null);
    if (error) throw new Error(`count custom_exercises: ${error.message}`);
    return c ?? 0;
  };
  const [programs, workouts, journal, customExercises] = await Promise.all([
    count("programs"),
    count("workouts"),
    count("journal_entries"),
    liveCustomCount(),
  ]);
  return { programs, workouts, journal, customExercises };
}

/** Everything the cloud holds for one account, fetched but not yet written. */
type CloudSnapshot = SyncSnapshot;

/**
 * Download the account's whole backup with its version (get_my_backup, 0057:
 * one read, one snapshot, no row cap), `backup` being what syncBackup merges
 * on top of. Network only: throws on ANY failure WITHOUT touching local
 * storage, so callers get an all-or-nothing snapshot and a failed download can
 * never leave the device half-written or wiped.
 */
async function fetchAllFromCloud(): Promise<{ snap: CloudSnapshot; backup: Backup }> {
  const backup = await fetchBackup();
  return { snap: backup.snap, backup };
}

/** Overwrite the local cache with a fetched snapshot (cloud is the source of
 *  truth). workout_dates is rebuilt from the snapshot's workouts. Then which
 *  sends made which of the restored copies, which only the phone kept and a
 *  restore clears (relinkSharesAfterRestore). */
async function writeSnapshotToLocal(snap: CloudSnapshot): Promise<void> {
  // In one turn with every other change to the lists (utils/storage.ts
  // inTurn), so none lands between them.
  await inTurn(async () => {
    await setJSON(PROGRAMS_KEY, snap.programs);
    await setJSON(WORKOUT_HISTORY_KEY, snap.workouts);
    await setJSON(WORKOUT_DATES_KEY, Array.from(new Set(snap.workouts.map((w) => w.date))));
    await setJSON(JOURNAL_KEY, snap.journal);
    await setJSON(CUSTOM_KEY, snap.custom);
    await setJSON(SAVED_WORKOUTS_KEY, snap.saved);
  });
  await relinkSharesAfterRestore();
  // Which custom exercises are assisted, as restored (utils/assisted.ts).
  await refreshAssisted();
}

/** After the phone took the backup whole (a restore, an account switch): it
 *  has seen this version, and knows its deletions. */
async function recordBackupTaken(userId: string, backup: Backup): Promise<void> {
  await addTombstones(backup.deleted);
  const { raw } = await readLocalCopy();
  await writeSyncState({ uid: userId, version: backup.version, base: await baseOfInSlices(backup.snap), raw });
}

/** Row counts currently in local AsyncStorage. */
export async function localCounts(): Promise<SyncCounts> {
  const [programs, history, journal, custom] = await Promise.all([
    getJSON<SavedProgram[]>(PROGRAMS_KEY, []),
    getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []),
    getJSON<JournalEntry[]>(JOURNAL_KEY, []),
    getJSON<CustomExercise[]>(CUSTOM_KEY, []),
  ]);
  return {
    programs: programs.length,
    workouts: history.length,
    journal: journal.length,
    customExercises: liveCustoms(custom).length,
  };
}

const total = (c: SyncCounts) => c.programs + c.workouts + c.journal + c.customExercises;

// ── Two phones on one account (migration 0057) ─────────────────────────────────
//
// Every backup replaces the account's whole copy, and with two phones on one
// account the copy used to be whichever left the app last, the other's new
// workouts dropped from it (user decision, 2026-11-07: merge both phones). Now
// the backup has a version, and a phone sends the one it last saw: refused if
// another phone's backup landed since, it downloads that one, merges it with
// its own copy (utils/syncMerge.ts) and sends the result. The other phone's
// changes also come in when the app opens or comes back to the front ("check").
// A phone alone on its account never merges: its own last backup is always
// the latest, so each one goes straight through as before.

/** Another phone backed up since this one last saw the backup. */
export class StaleBackupError extends Error {
  constructor() {
    super("backup: another phone backed up since");
    this.name = "StaleBackupError";
  }
}

/** The account's backup as the server holds it now: the version, the phone
 *  that sent it, when that phone last changed something. */
type Head = { version: number; device: string | null; changedAt: number };
type Backup = Head & { snap: SyncSnapshot; deleted: Tombstone[] };

/** One small row: has another phone backed up since? */
async function fetchBackupHead(userId: string): Promise<Head> {
  const { data, error } = await supabase
    .from("backup_state").select("version, device, changed_at, backed_up_at").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`backup state: ${error.message}`);
  const row = data as Pick<BackupStateRow, "version" | "device" | "changed_at" | "backed_up_at"> | null;
  if (!row) return { version: 0, device: null, changedAt: 0 };
  return {
    version: Number(row.version) || 0,
    device: row.device ?? null,
    changedAt: Date.parse(row.changed_at ?? row.backed_up_at) || 0,
  };
}

/** The whole backup and its version in one read (get_my_backup: one snapshot,
 *  and no 1000-row cap). */
async function fetchBackup(): Promise<Backup> {
  const { data, error } = await supabase.rpc("get_my_backup");
  if (error) throw new Error(`pull backup: ${error.message}`);
  const p = data as MyBackupPayload | null;
  if (!p) throw new Error("pull backup: nothing came back");
  // Each program and session under its own id (mappers.snapshotFromRows).
  const { programs, workouts } = snapshotFromRows(p.programs ?? [], p.workouts ?? []);
  return {
    version: Number(p.version) || 0,
    device: p.device ?? null,
    changedAt: Date.parse(p.changed_at ?? p.backed_up_at ?? "") || 0,
    deleted: Array.isArray(p.deleted) ? (p.deleted as Tombstone[]) : [],
    snap: {
      programs, workouts, journal: journalFromRows(p.journal ?? []), custom: (p.custom ?? []).map(customFromRow),
      // A server before 0066 sends none.
      saved: (p.saved ?? []).map(savedFromRow),
    },
  };
}

/**
 * Send `snap` as the account's backup on top of `baseVersion`, the version
 * this phone last saw. Refused with StaleBackupError when another phone's has
 * landed since. Returns the new version.
 */
async function sendBackup(
  userId: string,
  snap: SyncSnapshot,
  opts: { baseVersion: number; device: string; deleted: Tombstone[]; changedAt: number },
): Promise<number> {
  // Sent as whoever is signed in now: an account switched mid-backup must
  // never be sent this account's copy.
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user.id !== userId) throw new Error("backup: signed in as someone else");
  const payload = toReplaceUserDataPayload(snap.programs, snap.workouts, snap.journal, snap.custom, userId, snap.saved);
  const send = (p: typeof payload) => supabase.rpc("replace_user_data", {
    ...p,
    p_base_version: opts.baseVersion,
    p_device: opts.device,
    p_deleted: opts.deleted,
    p_changed_at: new Date(opts.changedAt || Date.now()).toISOString(),
  });
  let { data, error } = await send(payload);
  // A server before 0066 has no replace_user_data taking saved workouts: the
  // backup goes without them (left as they are, as an app before them leaves
  // them), so the rest still backs up; they stay on the phone until it has.
  if (error && missingFunction(error)) {
    const { p_saved: _later, ...without } = payload;
    ({ data, error } = await send(without));
  }
  if (!error) return Number(data);
  if (/stale backup/i.test(error.message)) throw new StaleBackupError();
  throw new Error(`replace_user_data: ${error.message}`);
}

/** PostgREST found no function of the arguments sent (PGRST202). */
function missingFunction(error: { code?: string; message: string }): boolean {
  return error.code === "PGRST202" || /could not find the function/i.test(error.message);
}

/** Never let an empty copy replace a backup with things in it unless every
 *  one of them was deleted: an empty phone almost always means "not loaded
 *  yet" or "just cleared for another account", not "deleted everything". */
async function emptyOverFull(userId: string, snap: SyncSnapshot, deleted: Tombstone[], backup: SyncSnapshot | null): Promise<boolean> {
  if (snap.programs.length + snap.workouts.length + snap.journal.length + snap.custom.length + snap.saved.length > 0) return false;
  if (backup) {
    const gone = new Set(deleted.map(t => `${t.k}|${t.id}`));
    const left = backup.programs.filter(p => !gone.has(`programs|${p.id}`)).length
      + backup.workouts.filter(w => !gone.has(`workouts|${w.id}`)).length
      + backup.journal.filter(j => !gone.has(`journal|${j.id}`)).length
      + backup.custom.length
      + backup.saved.filter(s => !gone.has(`saved|${s.id}`)).length;
    return left > 0;
  }
  return total(await cloudCounts(userId)) > 0;
}

const LIST_KEYS = [PROGRAMS_KEY, WORKOUT_HISTORY_KEY, JOURNAL_KEY, CUSTOM_KEY, SAVED_WORKOUTS_KEY] as const;

function listFrom(raw: string | null): unknown[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** The five lists a backup holds, as this phone holds them now, with their
 *  fingerprint (one hash of all five, so "nothing changed" is quick). An
 *  unreadable list reads as empty: the merge then finds everything the backup
 *  has gone with no delete, and writes it back. */
async function readLocalCopy(): Promise<{ snap: SyncSnapshot; raw: string }> {
  const raws: (string | null)[] = [];
  for (const key of LIST_KEYS) raws.push(await AsyncStorage.getItem(key));
  return {
    snap: {
      programs: listFrom(raws[0]) as SavedProgram[],
      workouts: listFrom(raws[1]) as CompletedWorkout[],
      journal: listFrom(raws[2]) as JournalEntry[],
      custom: listFrom(raws[3]) as CustomExercise[],
      saved: listFrom(raws[4]) as SavedWorkout[],
    },
    raw: hashText(raws.map(r => r ?? "").join("\u0000")),
  };
}

/** A list as the phone holds it, for a merge to write over: a read that
 *  fails throws (getJSON's empty list in its place, everything in it was
 *  written away but what the merge brought), and one that can't be parsed is
 *  empty, as readLocalCopy read it, so the merge's copy of it goes back. */
async function listHere<T>(key: string): Promise<T[]> {
  return listFrom(await AsyncStorage.getItem(key)) as T[];
}

/** A merge's changes written on the phone. Each list is read again just
 *  before it's written, and applyChanges leaves alone anything changed in the
 *  meantime (a workout finished while the backup downloaded). All in one turn
 *  with every other change to the lists (utils/storage.ts inTurn): between a
 *  read and its write, a workout saved was written away, or the merge's change
 *  by the save's. The days trained follow the sessions. Errors are thrown: the
 *  backup then fails and is tried again, rather than going up without what it
 *  should have brought. */
async function writeMergeHere(result: MergeResult): Promise<void> {
  const c = result.changes;
  const changed = (k: keyof typeof c) => c[k].put.size > 0 || c[k].drop.size > 0;
  await inTurn(async () => {
    if (changed("programs")) {
      await writeList(PROGRAMS_KEY, applyChanges("programs", await listHere<SavedProgram>(PROGRAMS_KEY), c.programs));
    }
    if (changed("workouts")) {
      const before = await listHere<CompletedWorkout>(WORKOUT_HISTORY_KEY);
      const after = applyChanges("workouts", before, c.workouts);
      await writeList(WORKOUT_HISTORY_KEY, after);
      await writeList(WORKOUT_DATES_KEY, datesAfter(await listHere<string>(WORKOUT_DATES_KEY), before, after));
    }
    if (changed("journal")) {
      await writeList(JOURNAL_KEY, applyChanges("journal", await listHere<JournalEntry>(JOURNAL_KEY), c.journal));
    }
    if (changed("custom")) {
      await writeList(CUSTOM_KEY, applyChanges("custom", await listHere<CustomExercise>(CUSTOM_KEY), c.custom));
    }
    if (changed("saved")) {
      await writeList(SAVED_WORKOUTS_KEY, applyChanges("saved", await listHere<SavedWorkout>(SAVED_WORKOUTS_KEY), c.saved));
    }
  });
  // A program the other phone accepted from a trainer: which send it came
  // from is the phone's own to know, learnt from its origin as after a restore.
  if (changed("programs")) await relinkSharesAfterRestore();
  // The other phone's Assisted switches, and the exercises its programs carry
  // (utils/assisted.ts).
  if (changed("custom") || changed("programs")) await refreshAssisted();
}

/** Why a sync runs. "push": send this phone's changes (merging first if it's
 *  behind). "check": also ask whether another phone backed up, and take its
 *  changes in (the app opening or coming back to the front, Back Up Now).
 *  "replace": this phone's copy becomes the backup, unmerged. */
export type SyncReason = "push" | "check" | "replace";
/** "skipped": nothing was decided (an import choice still open, an empty
 *  copy that would replace a full backup, the phone's data now another
 *  account's). */
export type SyncOutcome = "pushed" | "merged" | "upToDate" | "skipped";

/** An account whose sign-in found unclaimed data on the phone and is waiting
 *  on the person's choice (keepDeviceData / replaceWithCloudData): nothing is
 *  merged or sent for it until they've chosen. */
let choosing: string | null = null;

let syncQueue: Promise<unknown> = Promise.resolve();

/**
 * Bring this phone and the account's backup together, one sync at a time:
 * send this phone's changes, and when another phone has backed up since, merge
 * its copy in first.
 */
export function syncBackup(userId: string, reason: SyncReason): Promise<SyncOutcome> {
  const run = syncQueue.then(() => runSync(userId, reason), () => runSync(userId, reason));
  syncQueue = run.catch(() => {});
  return run;
}

async function runSync(userId: string, reason: SyncReason): Promise<SyncOutcome> {
  if (choosing === userId) return "skipped";
  const device = await deviceId();

  /** The phone's copy as it stands, read in this order: the lists first, then
   *  the deletions, so a delete landing between the two is seen as one (its
   *  tombstone is written before the item goes, utils/syncLocal.ts noteDeleted). */
  const readHere = async () => {
    const copy = await readLocalCopy();
    const deleted = await readTombstones();
    return { ...copy, deleted, changedAt: await readLocalChangedAt() };
  };

  /** What's left once a backup this phone sent (or took) is the latest: the
   *  version, and the copy it was, as the base for the next merge. */
  const seen = async (version: number, snap: SyncSnapshot, raw: string) => {
    await writeSyncState({ uid: userId, version, base: await baseOfInSlices(snap), raw });
    await clearAutoPause();
  };

  if (reason === "replace") {
    const here = await readHere();
    for (let attempt = 0; attempt < 3; attempt++) {
      const head = await fetchBackupHead(userId);
      if (await emptyOverFull(userId, here.snap, here.deleted, null)) {
        if (__DEV__) console.warn("[avenas] skipped empty backup over a full one");
        return "skipped";
      }
      try {
        const v = await sendBackup(userId, here.snap, { baseVersion: head.version, device, deleted: here.deleted, changedAt: here.changedAt });
        await seen(v, here.snap, here.raw);
        return "pushed";
      } catch (e) {
        if (!(e instanceof StaleBackupError)) throw e;
      }
    }
    throw new StaleBackupError();
  }

  // A backup refused because another phone's landed first: straight to merging.
  let behind = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const state = await readSyncState(userId);
    const here = await readHere();

    // Changed since the backup this phone last saw? One hash says no.
    const hereBase = state && here.raw === state.raw ? state.base : await baseOfInSlices(here.snap);
    const unchanged = !!state && (hereBase === state.base || sameBase(hereBase, state.base));
    // An item gone from the phone that no delete explains: something wrote an
    // old list back. The backup still has it: merge, which brings it back.
    let merge = behind || !state || (!unchanged && droppedWithoutDelete(here.snap, state.base, here.deleted) > 0);

    if (!merge && reason === "check") {
      const head = await fetchBackupHead(userId);
      if (state && head.version !== state.version) merge = true;
      else if (unchanged) return "upToDate";
    }

    if (!merge && state) {
      if (unchanged) {
        if (here.raw !== state.raw) await writeSyncState({ ...state, raw: here.raw });
        return "upToDate";
      }
      try {
        const v = await sendBackup(userId, here.snap, { baseVersion: state.version, device, deleted: here.deleted, changedAt: here.changedAt });
        await writeSyncState({ uid: userId, version: v, base: hereBase, raw: here.raw });
        await clearAutoPause();
        return "pushed";
      } catch (e) {
        if (!(e instanceof StaleBackupError)) throw e;
        // Another phone backed up since: merge its copy in.
      }
    }

    const backup = await fetchBackup();
    // The phone's data moved on to another account while this ran: leave it.
    // No owner at all is a phone signed in since before the marker existed
    // (an unclaimed one waiting on its import choice never gets here): its
    // data is this account's, claimed as it merges.
    const owner = await getCacheOwner();
    if (owner !== null && owner !== userId) return "skipped";
    if (owner === null) await setCacheOwner(userId);

    // The backup is this phone's own (its answer lost on the way, or the state
    // that recorded it): then it's what the phone's copy grew from.
    const base = backup.device === device ? await baseOfInSlices(backup.snap) : state?.base ?? null;
    const result = mergeSnapshots({
      local: here.snap,
      remote: backup.snap,
      base,
      localDeleted: here.deleted,
      remoteDeleted: backup.deleted,
      localChangedAt: here.changedAt,
      remoteChangedAt: backup.changedAt,
      // Sent by an app from before 0057 (it says no phone): what it holds
      // differently is old, so only what it adds comes in.
      remoteFromOlderApp: backup.device === null && base !== null,
    });
    undoStaleAutoPause(result, here.snap, backup.snap, await readAutoPause(), AUTO_PAUSE_AFTER_DAYS);
    if (result.changedHere) await writeMergeHere(result);
    await addTombstones(result.deleted);
    if (result.changedHere) emitSyncedDataChanged();

    // What goes up is the phone's copy as it is now, the merge in it.
    const after = await readHere();
    const afterBase = await baseOfInSlices(after.snap);
    const backupBase = await baseOfInSlices(backup.snap);
    if (sameBase(afterBase, backupBase) && sameTombstones(after.deleted, backup.deleted)) {
      await writeSyncState({ uid: userId, version: backup.version, base: backupBase, raw: after.raw });
      await clearAutoPause();
      return "merged";
    }
    if (await emptyOverFull(userId, after.snap, after.deleted, backup.snap)) {
      if (__DEV__) console.warn("[avenas] skipped empty backup over a full one");
      return "skipped";
    }
    try {
      const v = await sendBackup(userId, after.snap, { baseVersion: backup.version, device, deleted: after.deleted, changedAt: after.changedAt });
      await writeSyncState({ uid: userId, version: v, base: afterBase, raw: after.raw });
      await clearAutoPause();
      return "merged";
    } catch (e) {
      if (!(e instanceof StaleBackupError)) throw e;
      // Yet another backup landed while this one merged: again.
      behind = true;
    }
  }
  throw new StaleBackupError();
}

// Which user the local AsyncStorage cache currently belongs to. Used to detect
// account switches so one account's data never leaks into another.
export const CACHE_OWNER_KEY = "@avenas/cache_owner";

/** `true` while this phone holds changes its account's backup doesn't have yet:
 *  set by every scheduled backup, cleared by one that went through
 *  (lib/syncManager.ts). Saved, so a backup that couldn't go (no signal) is
 *  still owed after the app closes. Cleared with the account's data. */
export const BACKUP_OWED_KEY = "@avenas/backup_owed";

export async function getCacheOwner(): Promise<string | null> {
  return getJSON<string | null>(CACHE_OWNER_KEY, null);
}
export async function setCacheOwner(userId: string): Promise<void> {
  await setJSON(CACHE_OWNER_KEY, userId);
}

/**
 * Permanently delete the signed-in user's account: the server RPC removes their
 * auth user (which cascades to all their cloud data), then we wipe the local
 * cache and sign out.
 */
export async function deleteAccount(): Promise<void> {
  // The profile photo lives in the public "avatars" Storage bucket, which the
  // auth.users cascade never reaches, so it stayed reachable by its link after
  // the account was gone (and the Privacy Policy promises it's deleted). Removed
  // FIRST, while this session still owns the folder the storage policy checks.
  // Best effort: a failure here must never block the deletion the user asked for.
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { error: photoError } = await supabase.storage.from("avatars").remove([`${user.id}/avatar`]);
      if (photoError && __DEV__) console.warn("[avenas] delete avatar", photoError.message);
      // And the photos of the groups this account owns, which go with it.
      await removeOwnedGroupPhotos(user.id);
      // Same reason for the custom exercise photos and videos sent with programs.
      await deleteMyExerciseMedia(user.id);
      // ...and the photos and videos sent in chats (0074).
      await deleteMyChatMedia();
    }
  } catch (e) {
    if (__DEV__) console.warn("[avenas] delete avatar", e);
  }
  const { error } = await supabase.rpc("delete_own_account");
  if (error) throw new Error(error.message);
  // Server-side push_tokens rows are already gone (FK cascade from the deleted
  // auth user); this clears the locally-cached token so the next account on
  // this device starts clean. Best effort by design.
  await unregisterPushToken();
  await clearLocalUserData();
  await removeKey(CACHE_OWNER_KEY);
  await signOutHere();
}

/** Wipe the locally-cached user data + in-progress drafts (not auth/theme/unit).
 *  Includes the local-only trainer-hub data (roster, coaches, trainers, shared/
 *  sent programs, chat threads, block list) so one account's data never leaks
 *  into the next account on this device when deleting or switching accounts. */
export async function clearLocalUserData(): Promise<void> {
  // In memory, not storage: the Progress page's remembered selections name this
  // account's programs and clients.
  clearProgressSessions();
  await Promise.all([
    // The lists, in their turn with every other change to them
    // (utils/storage.ts inTurn): none half made as they go.
    inTurn(() => Promise.all([
      removeKey(PROGRAMS_KEY),
      removeKey(WORKOUT_HISTORY_KEY),
      removeKey(WORKOUT_DATES_KEY),
      removeKey(JOURNAL_KEY),
      removeKey(CUSTOM_KEY),
      removeKey(SAVED_WORKOUTS_KEY),
    ])),
    removeKey(EXERCISE_MEDIA_UPLOADS_KEY),
    removeKey(WORKOUT_DRAFT_KEY),
    removeKey(WORKOUT_DAY_OVERRIDE_KEY),
    // It names this account's workout, which the next account doesn't have.
    removeKey(UNFINISHED_NOTICE_KEY),
    // The missed workouts whose card was closed are this account's program's.
    removeKey(MISSED_DISMISSED_KEY),
    // What was owed was this account's; the next account's data comes from
    // its own backup.
    removeKey(BACKUP_OWED_KEY),
    // Local-only, but it describes THIS account's training: the next account on
    // the device mustn't inherit its PR cards or its already-earned milestones.
    removeKey(ACHIEVEMENTS_KEY),
    // What this account's imports added, to undo them: the next account's
    // history has none of it.
    removeKey(IMPORT_LOG_KEY),
    // The backup this account was last merged with, its deletions, its last
    // change, its last automatic hold (utils/syncLocal.ts). The install's own
    // id stays: it's the phone's, not the account's.
    ...SYNC_ACCOUNT_KEYS.map(removeKey),
    clearTrainerData(),
    clearChatData(),
    clearModerationData(),
  ]);
}

/** Thrown when an account switch can't download the new account's data. The
 *  switch is aborted with local storage untouched; the caller should cancel the
 *  sign-in (sign back out) and tell the user, instead of leaving a wiped device. */
export class AccountSwitchLoadError extends Error {
  constructor(cause: string) {
    super(`account switch: ${cause}`);
    this.name = "AccountSwitchLoadError";
  }
}

export type ReconcileResult =
  | "kept"           // same account — local kept, merged with its backup
  | "replaced"       // different account — local replaced with its cloud data
  | "import_choice"; // unclaimed local data found — the UI must ask the user (see below)

/**
 * Reconcile the local cache to the signed-in account:
 *   - same account as before → keep local edits and merge them with the
 *     account's backup (syncBackup "check"): what another phone backed up
 *     meanwhile comes in, and an empty side is filled from the other
 *   - unclaimed local data (no cache owner yet: a pre-backend install or an
 *     upgrade from before the owner marker) → return "import_choice" WITHOUT
 *     touching anything. It may be months of this very user's offline training,
 *     so the caller asks whether to keep it (keepDeviceData) or replace it with
 *     the account's cloud copy (useCloudData). Never silently wiped, and
 *     nothing is merged or backed up for the account until they've chosen.
 *   - any other account → download that account's cloud snapshot FIRST, and
 *     only then clear local and write it. A failed download throws
 *     AccountSwitchLoadError with the device untouched.
 */
export async function reconcileOnSignIn(userId: string): Promise<ReconcileResult> {
  const owner = await getCacheOwner();
  if (owner === userId) {
    await syncBackup(userId, "check");
    return "kept";
  }

  if (owner === null && total(await localCounts()) > 0) {
    choosing = userId;
    return "import_choice";
  }

  let fetched: { snap: CloudSnapshot; backup: Backup };
  try {
    fetched = await fetchAllFromCloud();
  } catch (e) {
    throw new AccountSwitchLoadError(e instanceof Error ? e.message : String(e));
  }
  await clearLocalUserData();
  await writeSnapshotToLocal(fetched.snap);
  await setCacheOwner(userId);
  await recordBackupTaken(userId, fetched.backup);
  return "replaced";
}

/** "import_choice" resolution: keep what's on the device. Claims the cache for
 *  this account and uploads it, so the cloud mirrors what the user chose. */
export async function keepDeviceData(userId: string): Promise<void> {
  await setCacheOwner(userId);
  if (choosing === userId) choosing = null;
  await pushAllLocalDataToCloud(userId);
}

/** "import_choice" resolution: discard the on-device data and use the account's
 *  cloud copy. Fetch-first, so a failed download leaves the device untouched.
 *  (Not `use`-prefixed — it would read as a React hook.) */
export async function replaceWithCloudData(userId: string): Promise<void> {
  const { snap, backup } = await fetchAllFromCloud();
  await clearLocalUserData();
  await writeSnapshotToLocal(snap);
  await setCacheOwner(userId);
  await recordBackupTaken(userId, backup);
  if (choosing === userId) choosing = null;
}

// ── per-account profile (name + role + unit) ───────────────────────────────────
export type CloudProfile = {
  name: string;
  accountType: AccountType;
  unit: "kg" | "lb";
  /** Public URL of the profile photo, or null when none is set. */
  avatarUrl: string | null;
  /** True once the user has finished the name/role step for this account. */
  complete: boolean;
  /** Reachable address when the login identifier isn't one (Apple "Hide My
   *  Email" accounts). Null when unset — most accounts never need it. */
  contactEmail: string | null;
};

// App uses "gym_user"/"pt" + "kg"/"lbs"; the DB column is "user"/"pt" + "kg"/"lb".
const toDbAccountType = (a: AccountType): "user" | "pt" => (a === "pt" ? "pt" : "user");
const toAppAccountType = (a: string | null): AccountType => (a === "pt" ? "pt" : "gym_user");

export async function pushProfile(
  userId: string,
  p: { name: string; email: string; accountType: AccountType; unit: "kg" | "lb" },
): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .update({
      name: p.name,
      email: p.email,
      account_type: toDbAccountType(p.accountType),
      unit: p.unit,
      onboarding_complete: true,
    })
    .eq("id", userId);
  if (error) throw new Error(`save profile: ${error.message}`);
}

/** Write this account's kg/lb preference (profiles.unit), which a trainer reads
 *  to show a client's numbers in the client's unit (migration 0036). Called on
 *  every Settings toggle. No-op when signed out; fails soft, since the next
 *  launch's reconcileUnit tries again. */
export async function pushUnit(unit: "kg" | "lb"): Promise<void> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const uid = session?.user.id;
    if (!uid) return;
    const { error } = await supabase.from("profiles").update({ unit }).eq("id", uid);
    if (error) throw new Error(error.message);
  } catch (e) {
    if (__DEV__) console.warn("[avenas] pushUnit", e);
  }
}

/**
 * Make the server's unit match the one this device uses. Before this build the
 * Settings toggle never reached the cloud, so a trainer would read whatever was
 * chosen at sign-up. Only a unit the person actually CHOSE is pushed: with
 * nothing saved the app is on its kg default, and pushing that from a fresh
 * install would overwrite someone's "lb".
 */
export async function reconcileUnit(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(UNIT_KEY);
    if (saved !== "kg" && saved !== "lbs") return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const local = saved === "kg" ? "kg" : "lb";
    const profile = await pullProfile(user.id);
    if (!profile || profile.unit === local) return;
    await pushUnit(local);
  } catch (e) {
    if (__DEV__) console.warn("[avenas] reconcileUnit", e);
  }
}

/**
 * The account type this phone should be on, when it isn't: the server's.
 *
 * The server's is the real one. Once an account has a connection its type
 * moves only through change_account_type (migration 0064), so a phone that
 * disagrees is out of date: an old build's switch, or one made on the
 * account's other phone. This launch check used to push the phone's own type
 * instead, which let a second phone quietly undo a switch made on the first,
 * without anything the switch does. A phone found to be a trainer's on a gym
 * account drops its coaching data, as the Profile switch does.
 *
 * Null when signed out, offline, mid-onboarding, or already in step.
 */
export async function accountTypeToAdopt(): Promise<AccountType | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const local = await AsyncStorage.getItem(ACCOUNT_TYPE_KEY);
    if (local !== "pt" && local !== "gym_user") return null;
    const profile = await pullProfile(user.id);
    if (!profile?.complete || profile.accountType === local) return null;
    if (local === "pt") await clearCoachingData();
    return profile.accountType;
  } catch (e) {
    if (__DEV__) console.warn("[avenas] accountTypeToAdopt", e);
    return null;
  }
}

/**
 * Tear down everything that only exists because this account was a TRAINER,
 * for a Trainer → Gym User downgrade.
 *
 * Deliberately narrower than clearTrainerData(), which wipes both sides of the
 * hub for an account switch. What survives here is everything the user keeps as
 * a gym user: their own trainers (derived from connections, so untouched),
 * programs they've RECEIVED and accepted, their library, and their membership
 * of other people's groups.
 *
 * What goes from this phone:
 *   - the client roster and each client's cached data
 *   - trainers they had taken on as clients, and their filings
 *   - the programs they SENT (recipients keep any copy they already accepted)
 *
 * This phone's copies only. The server's half (the groups, the programs sent,
 * gym-user clients disconnected, waiting reviews withdrawn, everyone told) is
 * change_account_type's, done whole in one call (migration 0041), so this
 * never touches anyone else's data: it's safe to run whenever the phone finds
 * itself on a gym account (lib/cloud.ts:accountTypeToAdopt).
 */
export async function clearCoachingData(): Promise<void> {
  const allKeys = await AsyncStorage.getAllKeys();
  const clientData = allKeys.filter(k => k.startsWith(CLIENT_DATA_PREFIX));
  // The filings too (a gym account files nothing; the server dropped its copy
  // in change_account_type, migration 0041).
  await AsyncStorage.multiRemove([CLIENTS_KEY, TRAINER_CLIENTS_KEY, CONNECTION_ROLES_KEY, PT_SEEDED_KEY, ...clientData]);

  // Local share entries: drop the ones I SENT, keep what a trainer sent me.
  try {
    const local = await getJSON<{ receivedFromCoachId?: string }[]>(SHARED_PROGRAMS_KEY, []);
    await setJSON(SHARED_PROGRAMS_KEY, local.filter(s => !!s.receivedFromCoachId));
  } catch (e) {
    if (__DEV__) console.warn("[avenas] clearCoachingData local shares", e);
  }
}

/** Update just the display name on this account's profile. */
export async function updateProfileName(userId: string, name: string): Promise<void> {
  const { error } = await supabase.from("profiles").update({ name }).eq("id", userId);
  if (error) throw new Error(error.message);
}

/** Start an email change. Supabase emails a confirmation link to the new address;
 *  the change only takes effect once that link is clicked. */
export async function updateEmail(newEmail: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ email: newEmail.trim() });
  if (error) throw new Error(error.message);
}

/** Change the signed-in user's password. We re-verify the current password first
 *  by re-signing in (updateUser trusts the session alone, so this proves the
 *  person at the keyboard actually knows the old password). On success the user
 *  stays signed in with a fresh session. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  const email = user?.email;
  if (!email) throw new Error("You need to be signed in to change your password.");

  const { error: reauthError } = await supabase.auth.signInWithPassword({ email, password: currentPassword });
  if (reauthError) throw new Error("Your current password is incorrect.");

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
}

export async function pullProfile(userId: string): Promise<CloudProfile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("name, account_type, unit, avatar_url, onboarding_complete, contact_email")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`load profile: ${error.message}`);
  if (!data) return null;
  return {
    name: (data.name as string | null) ?? "",
    accountType: toAppAccountType(data.account_type as string | null),
    unit: (data.unit as string) === "lb" ? "lb" : "kg",
    avatarUrl: (data.avatar_url as string | null) ?? null,
    complete: data.onboarding_complete === true,
    contactEmail: (data.contact_email as string | null) ?? null,
  };
}

/**
 * Set (or clear, with null) the account's contact address.
 *
 * Deliberately NOT supabase.auth.updateUser({ email }): that changes the LOGIN
 * identifier and needs a confirm-link round trip. This is a plain profile field
 * — the address to reach someone on when their login email can't be, which is
 * exactly the Apple "Hide My Email" case. See migration 0017.
 */
export async function updateContactEmail(userId: string, email: string | null): Promise<void> {
  const value = email?.trim() ? email.trim() : null;
  const { error } = await supabase.from("profiles").update({ contact_email: value }).eq("id", userId);
  if (error) throw new Error(`save contact email: ${error.message}`);
}

/**
 * Upload (or replace) the signed-in user's profile photo and return its public
 * URL. The object lives at "<userId>/avatar" so each upload overwrites the last
 * one (upsert) — no orphaned files. A cache-busting query param is appended so
 * expo-image refetches after a replace instead of showing the stale cached copy.
 *
 * `fetch(localUri).then(r => r.arrayBuffer())` is the dependency-free way to read
 * a local file into bytes in Expo/React Native (the Supabase RN guide's pattern).
 */
export async function uploadAvatar(userId: string, localUri: string, mimeType?: string): Promise<string> {
  const bytes = await fetch(localUri).then((r) => r.arrayBuffer());
  const path = `${userId}/avatar`;
  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, bytes, { contentType: mimeType ?? "image/jpeg", upsert: true });
  if (error) throw new Error(`upload avatar: ${error.message}`);
  const { data } = supabase.storage.from("avatars").getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}

/** Persist (or clear) the avatar URL on this account's profile row. */
export async function updateAvatarUrl(userId: string, url: string | null): Promise<void> {
  const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", userId);
  if (error) throw new Error(error.message);
}
