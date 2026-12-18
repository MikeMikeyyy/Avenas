// Typed AsyncStorage wrapper.
//
// Use these helpers in NEW code paths (e.g. the future Program Page) to
// guarantee a consistent error-handling surface:
//   - getJSON: returns the fallback on missing key, malformed JSON, or IO error
//   - setJSON: serializes and writes; surfaces dev-only warnings on failure
//   - removeKey: deletes a key; dev-only warning on failure
//   - inTurn / readList / writeList: a change to one of the lists everything
//     shares (history, workout days, programs, Journal, saved workouts, custom
//     exercises), one at a time, its read and its write throwing on failure
//
// A list read to write a change over it is read with readList, never getJSON:
// its fallback in place of a list that failed to read had the change written
// over everything in it.
//
// getJSON, setJSON and removeKey never throw: a failure emits
// `if (__DEV__) console.warn("[avenas]", ...)`. readList and writeList throw,
// for the change to fail whole; a save the user tapped that fails is said by
// its page (utils/saveFailed.ts sayNotSaved), never here.
//
// Note: existing screens still call AsyncStorage directly for keys of their
// own, with their own bespoke ordering and rollback logic. Do NOT retrofit
// those in bulk — each call site has subtle invariants. Every change to one of
// the shared lists goes through a turn (scripts/verify-storage-turns.ts).

import AsyncStorage from "@react-native-async-storage/async-storage";

function warn(key: string, op: string, err: unknown) {
  if (__DEV__) {
    console.warn("[avenas]", op, key, err);
  }
}

export async function getJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw == null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch (parseErr) {
      warn(key, "getJSON.parse", parseErr);
      return fallback;
    }
  } catch (err) {
    warn(key, "getJSON", err);
    return fallback;
  }
}

export async function setJSON<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    warn(key, "setJSON", err);
  }
}

export async function removeKey(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch (err) {
    warn(key, "removeKey", err);
  }
}

// ── The lists everything shares ──────────────────────────────────────────────
//
// The workout history, the days trained, the programs, the Journal, saved
// workouts and custom exercises are each one stored list that several places
// change: a change is the list read, changed and written back whole.

/**
 * One change to the shared lists at a time (CLAUDE.md: serialize read→write on
 * shared keys). Each writer awaiting its own read and write in turn wasn't
 * enough: two side by side (a workout finished as the other phone's backup
 * merged in, a program accepted as another was made active) each read the
 * list before the other wrote it, and the second write took the first one's
 * change away.
 *
 * A turn holds one change's reads and writes and nothing else: never a call to
 * the server, a question to the user or a wait on anything else, which would
 * hold up every save behind it. And never a call to anything that takes a turn
 * itself: it would wait on itself for ever.
 */
export function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const run = turns.then(() => {
    // (A script under plain Node may have no __DEV__.)
    if (typeof __DEV__ === "undefined" || !__DEV__) return change();
    // A turn taken inside a turn waits for ever, and every save after it.
    const stuck = setTimeout(() => console.warn("[avenas] a change to the lists has held its turn for 10s: is a turn taken inside it?"), 10_000);
    return change().finally(() => clearTimeout(stuck));
  });
  turns = run.catch(() => {});
  return run;
}
let turns: Promise<unknown> = Promise.resolve();

/**
 * A list as it's stored, read to write a change over it: none stored is an
 * empty list, but a read that fails, or a stored value that isn't a list,
 * throws. getJSON's fallback in its place had the change written over
 * everything that was in it (a program accepted, saved as the only one).
 */
export async function readList<T>(key: string): Promise<T[]> {
  const raw = await AsyncStorage.getItem(key);
  if (raw === null) return [];
  const value: unknown = JSON.parse(raw);
  if (value === null) return [];
  if (!Array.isArray(value)) throw new Error(`${key} isn't a list`);
  return value as T[];
}

/** A list written whole. Throws if storage does, unlike setJSON, so a change
 *  that wasn't saved is never taken for one that was. */
export async function writeList<T>(key: string, list: readonly T[]): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(list));
}
