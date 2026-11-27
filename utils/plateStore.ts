// utils/plateStore.ts
//
// The plate calculator's two settings, on this phone only (as a gym's plates
// are): Settings' Plate Calculator switch (PLATE_CALC_KEY, on unless turned
// off) and Your Plates (PLATE_SETUP_KEY, utils/plates.ts PlateSetup). Read by
// the Workout tab as it comes into view, so a change in Settings shows there.

import { PLATE_CALC_KEY, PLATE_SETUP_KEY } from "../constants/exercises";
import { getJSON, setJSON } from "./storage";
import { plateSetupOf, type PlateSetup } from "./plates";

/** Whether the plates key and the plates line show: on unless turned off. */
export async function loadPlateCalcOn(): Promise<boolean> {
  return (await getJSON<boolean>(PLATE_CALC_KEY, true)) !== false;
}

export function savePlateCalcOn(on: boolean): Promise<void> {
  return setJSON(PLATE_CALC_KEY, on);
}

export async function loadPlateSetup(): Promise<PlateSetup> {
  return plateSetupOf(await getJSON<unknown>(PLATE_SETUP_KEY, null));
}

export function savePlateSetup(setup: PlateSetup): Promise<void> {
  return setJSON(PLATE_SETUP_KEY, setup);
}
