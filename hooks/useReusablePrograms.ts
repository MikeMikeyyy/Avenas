// hooks/useReusablePrograms.ts
//
// The programs the builder's From Other Programs offers days from
// (utils/reuseDays.ts reusablePrograms: not the one being edited, `exceptId`,
// and not an archived one), read while `active`: each time the page comes into
// view (one may have been made or changed meanwhile), and again when a merge
// with the account's other phone changes them here (useSyncedDataReload). Only
// read: the builder never saves this list back.

import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { PROGRAMS_KEY, type SavedProgram } from "../constants/programs";
import { getJSON } from "../utils/storage";
import { reusablePrograms } from "../utils/reuseDays";
import { useSyncedDataReload } from "./useSyncedDataReload";

export function useReusablePrograms(active: boolean, exceptId: string | undefined): SavedProgram[] {
  const [programs, setPrograms] = useState<SavedProgram[]>([]);
  const read = useCallback(async () => {
    const stored = await getJSON<SavedProgram[] | null>(PROGRAMS_KEY, []);
    return reusablePrograms(Array.isArray(stored) ? stored : [], exceptId);
  }, [exceptId]);
  useFocusEffect(useCallback(() => {
    if (!active) return;
    let alive = true;
    void read().then(list => { if (alive) setPrograms(list); });
    return () => { alive = false; };
  }, [active, read]));
  useSyncedDataReload(() => { if (active) void read().then(setPrograms); });
  return programs;
}
