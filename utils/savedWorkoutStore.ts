// utils/savedWorkoutStore.ts
//
// The phone side of utils/savedWorkouts.ts: the saved workouts in storage
// (SAVED_WORKOUTS_KEY), each change a read and a write in turn, one change at a
// time, then backed up (scheduleCloudPush). A delete records its tombstone
// first and waits for it (utils/syncLocal.ts noteDeleted), so it reaches the
// account's other phone and no merge brings it back.
//
// The limit (SAVED_WORKOUTS_MAX) is the screens' to keep, asking to make room
// before a save: a merge with the other phone can bring more, and nothing here
// ever drops one by itself.

import { SAVED_WORKOUTS_KEY, type Exercise, type SavedWorkout } from "../constants/programs";
import { scheduleCloudPush } from "../lib/syncManager";
import { getJSON, setJSON } from "./storage";
import { noteDeleted } from "./syncLocal";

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

let queue: Promise<unknown> = Promise.resolve();
/** One change at a time: two saves landing together each read the other's
 *  write, never the list from before both. */
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function write(list: SavedWorkout[]): Promise<void> {
  await setJSON(SAVED_WORKOUTS_KEY, list);
  scheduleCloudPush();
}

const newId = () => `sw_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Keep a new one. Returns it. */
export function addSavedWorkout(name: string, exercises: Exercise[]): Promise<SavedWorkout> {
  return serial(async () => {
    const now = new Date().toISOString();
    const saved: SavedWorkout = { id: newId(), name, exercises, createdAt: now, updatedAt: now };
    await write([...(await loadSavedWorkouts()), saved]);
    return saved;
  });
}

/** Change one: its name (Rename), or its exercises (Update). False when it's
 *  gone (deleted on the other phone meanwhile). */
export function updateSavedWorkout(id: string, change: { name?: string; exercises?: Exercise[] }): Promise<boolean> {
  return serial(async () => {
    const list = await loadSavedWorkouts();
    if (!list.some(s => s.id === id)) return false;
    const now = new Date().toISOString();
    await write(list.map(s => (s.id === id ? { ...s, ...change, updatedAt: now } : s)));
    return true;
  });
}

/** Delete one: its tombstone first, then the list without it. Its logged
 *  sessions are the history's, and stay. */
export function deleteSavedWorkout(id: string): Promise<void> {
  return serial(async () => {
    const list = await loadSavedWorkouts();
    const gone = list.find(s => s.id === id);
    if (!gone) return;
    await noteDeleted("saved", [gone]);
    await write(list.filter(s => s.id !== id));
  });
}
