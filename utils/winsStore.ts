// utils/winsStore.ts
//
// This phone's wins kept in step with its groups' Group Activity (migration 0070,
// utils/groupWins.ts): its achievement cards (Home's) shared, and the wins of
// sessions it has deleted taken back. Run as an achievement is earned and
// each time the app opens and is left (components/GroupWinsWatcher.tsx), in
// the background: the server never holds the app up. It's the cards and the
// backup's tombstones as they stand each time, never a queue: one earned
// offline is shared the next time it runs, while its card is still on Home
// (a week). Never throws.

import { supabase } from "../lib/supabase";
import { shareWins, unshareWinsOf } from "../lib/groupWins";
import { loadAchievements } from "./achievementStore";
import { deletedSessionIds, winsToShare } from "./groupWins";
import { readTombstones } from "./syncLocal";

let running: Promise<void> | null = null;

async function sync(): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  const uid = session?.user?.id;
  if (!uid) return;
  const now = new Date();
  const [state, tombstones] = await Promise.all([loadAchievements(), readTombstones()]);
  const deleted = deletedSessionIds(tombstones, now);
  await unshareWinsOf(uid, deleted);
  await shareWins(uid, winsToShare(state.cards, deleted, now));
}

/** Shares this phone's wins and takes back deleted sessions', one run at a
 *  time (a run asked for during one goes after it). */
export function syncMyWins(): Promise<void> {
  const next = (running ?? Promise.resolve()).then(sync).catch(e => {
    if (__DEV__) console.warn("[avenas]", "sync wins", e);
  });
  running = next;
  return next;
}
