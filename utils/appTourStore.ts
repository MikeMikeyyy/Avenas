// utils/appTourStore.ts
//
// The app tour asked for, and who has seen it. Asked for from Home the first
// time an account lands there, or from Settings' App Tour; drawn over the whole
// app by components/tour/AppTourHost.tsx, in app/_layout.tsx.

import { APP_TOUR_SEEN_KEY, type TourAccount } from "../constants/appTour";
import { PROGRAMS_KEY, type SavedProgram } from "../constants/programs";
import { tourIsDueFor, withTourSeen, type TourSeen } from "./appTour";
import { getJSON, setJSON } from "./storage";
import { hydrateTrainerHub, peekPTHub } from "./trainerHub";

// ─── Asked for ───────────────────────────────────────────────────────────────

export type TourRequest = {
  id: number;
  /** The first time on Home, or Settings. */
  from: "start" | "settings";
  /** The other account type's tour, to look at (Settings' dev row). */
  account?: TourAccount;
};

let request: TourRequest | null = null;
let lastId = 0;
const listeners = new Set<() => void>();

function set(next: TourRequest | null): void {
  request = next;
  listeners.forEach(listener => listener());
}

export function subscribeTour(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function currentTour(): TourRequest | null {
  return request;
}

export function askForTour(from: TourRequest["from"], account?: TourAccount): void {
  lastId += 1;
  set({ id: lastId, from, account });
}

export function endTour(): void {
  set(null);
}

// ─── Seen ────────────────────────────────────────────────────────────────────

/** Accounts known to have seen it since the app opened, so Home asks the
 *  phone's storage once and not on every visit. */
const known = new Set<string>();

/** Whether this account is still to be offered the tour on this phone. */
export async function tourIsDue(owner: string): Promise<boolean> {
  if (!owner || known.has(owner)) return false;
  const due = tourIsDueFor(await getJSON<TourSeen>(APP_TOUR_SEEN_KEY, {}), owner);
  if (!due) known.add(owner);
  return due;
}

/** It's been offered: gone on with past its first step, or closed. */
export async function noteTourSeen(owner: string): Promise<void> {
  if (!owner || known.has(owner)) return;
  known.add(owner);
  await setJSON(APP_TOUR_SEEN_KEY, withTourSeen(await getJSON<TourSeen>(APP_TOUR_SEEN_KEY, {}), owner));
}

/** Offers it to this account again the next time it's on Home (Settings' dev
 *  row). */
export async function forgetTourSeen(owner: string): Promise<void> {
  known.delete(owner);
  const seen = { ...(await getJSON<TourSeen>(APP_TOUR_SEEN_KEY, {})) };
  delete seen[owner];
  await setJSON(APP_TOUR_SEEN_KEY, seen);
}

// ─── How it ends ─────────────────────────────────────────────────────────────

/** Whether an account has begun already: a gym user with a program, a trainer
 *  with a client. The tour's last pop-up sends anyone else to do that. */
export async function hasBegun(account: TourAccount, owner: string): Promise<boolean> {
  if (account === "pt") {
    await hydrateTrainerHub("pt", owner);
    return (peekPTHub(owner)?.clients.length ?? 0) > 0;
  }
  return (await getJSON<SavedProgram[]>(PROGRAMS_KEY, [])).length > 0;
}
