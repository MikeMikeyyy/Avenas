// utils/savedWorkoutStore.ts
//
// The phone side of utils/savedWorkouts.ts: the saved workouts in storage
// (SAVED_WORKOUTS_KEY), each change a read and a write in turn, one change at a
// time with every other change to the lists (utils/storage.ts inTurn), then
// backed up (scheduleCloudPush). A change that can't be read or written throws,
// for the page to say so. A delete records its tombstone first and waits for it
// (utils/syncLocal.ts noteDeleted), so it reaches the account's other phone and
// no merge brings it back.
//
// The limit (SAVED_WORKOUTS_MAX) is the screens' to keep, asking to make room
// before a save: a merge with the other phone can bring more, and nothing here
// ever drops one by itself.

import { SAVED_WORKOUTS_KEY, type Exercise, type SavedWorkout } from "../constants/programs";
import { scheduleCloudPush } from "../lib/syncManager";
import { getJSON, inTurn, readList, writeList } from "./storage";
import { forgetDeleted, noteDeleted } from "./syncLocal";

/** A saved workout the phone could have written. */
function valid(s: unknown): s is SavedWorkout {
  const w = s as SavedWorkout | null;
  return !!w && typeof w === "object" && typeof w.id === "string" && typeof w.name === "string" && Array.isArray(w.exercises);
}

/** The saved workouts, as kept. Never throws: unreadable reads as none. */
export async function loadSavedWorkouts(): Promise<SavedWorkout[]> {
  const list = await getJSON<unknown>(SAVED_WORKOUTS_KEY, []);
  return Array.isArray(list) ? list.filter(valid) : [];
}

/** The saved workouts, read to change: throws on a read that fails, where
 *  loadSavedWorkouts's none had the change written over every one kept. */
async function readSaved(): Promise<SavedWorkout[]> {
  return (await readList<unknown>(SAVED_WORKOUTS_KEY)).filter(valid);
}

/** The list written, inside the caller's turn (never one of its own). */
async function writeInTurn(list: SavedWorkout[]): Promise<void> {
  await writeList(SAVED_WORKOUTS_KEY, list);
  scheduleCloudPush();
}

const newId = () => `sw_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Keep a new one. Returns it. */
export function addSavedWorkout(name: string, exercises: Exercise[]): Promise<SavedWorkout> {
  return inTurn(async () => {
    const now = new Date().toISOString();
    const saved: SavedWorkout = { id: newId(), name, exercises, createdAt: now, updatedAt: now };
    await writeInTurn([...(await readSaved()), saved]);
    return saved;
  });
}

/** Change one: its name (Rename), or its exercises (Update). False when it's
 *  gone (deleted on the other phone meanwhile). */
export function updateSavedWorkout(id: string, change: { name?: string; exercises?: Exercise[] }): Promise<boolean> {
  return inTurn(async () => {
    const list = await readSaved();
    if (!list.some(s => s.id === id)) return false;
    const now = new Date().toISOString();
    await writeInTurn(list.map(s => (s.id === id ? { ...s, ...change, updatedAt: now } : s)));
    return true;
  });
}

/** Delete one: its tombstone first, then the list without it. Its logged
 *  sessions are the history's, and stay. */
export function deleteSavedWorkout(id: string): Promise<void> {
  return inTurn(async () => {
    const list = await readSaved();
    const gone = list.find(s => s.id === id);
    if (!gone) return;
    await noteDeleted("saved", [gone]);
    try {
      await writeInTurn(list.filter(s => s.id !== id));
    } catch (e) {
      // Still kept: nothing for the other phone to drop.
      await forgetDeleted("saved", [gone]);
      throw e;
    }
  });
}
