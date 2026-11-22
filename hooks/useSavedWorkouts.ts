// hooks/useSavedWorkouts.ts
//
// The saved workouts (utils/savedWorkoutStore.ts), newest first, for a sheet
// or page that lists them: read while `active` (a sheet as it opens, a page as
// it shows), and again when a merge with the account's other phone changes
// them here (useSyncedDataReload) or the caller has changed them (`reload`,
// after a delete or a rename). `loaded`: read since it last became active, so
// a screen deciding by them (whether Save Workout is offered) never goes by a
// list from before.

import { useCallback, useEffect, useState } from "react";
import type { SavedWorkout } from "../constants/programs";
import { newestFirst } from "../utils/savedWorkouts";
import { loadSavedWorkouts } from "../utils/savedWorkoutStore";
import { useSyncedDataReload } from "./useSyncedDataReload";

const readNewestFirst = async () => newestFirst(await loadSavedWorkouts());

export function useSavedWorkouts(active: boolean): { saved: SavedWorkout[]; loaded: boolean; reload: () => Promise<SavedWorkout[]> } {
  const [saved, setSaved] = useState<SavedWorkout[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Becoming active, what was read before isn't trusted till it's read again;
  // set as it changes rather than in an effect after.
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (active) setLoaded(false);
  }
  const reload = useCallback(async () => {
    const list = await readNewestFirst();
    setSaved(list);
    setLoaded(true);
    return list;
  }, []);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void readNewestFirst().then(list => {
      if (!alive) return;
      setSaved(list);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, [active]);
  useSyncedDataReload(() => { if (active) void reload(); });
  return { saved, loaded, reload };
}
