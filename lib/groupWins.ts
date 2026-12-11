// lib/groupWins.ts
//
// Group Activity's server calls (Recent Wins until 2026-12-10; migrations
// 0070, 0079 and 0080; utils/groupWins.ts has the rules and the words). A group's
// activity is read through get_group_activity (builds before 0079 read
// get_group_wins, the cards alone); this account's own rows are written
// straight to shared_wins, which RLS keeps to its owner. Reads fail soft
// (null: the group page shows no Group Activity rather than an empty one it
// can't vouch for, as on a database without 0079); writes throw, for the
// background sync (utils/winsStore.ts) to drop and Share to Group to say.

import { supabase } from "./supabase";
import { groupWeekOf, winOf, type GroupWeek, type SharedWin, type WinRow } from "../utils/groupWins";

/** A group's activity, the last 30 days, newest first. Null when it couldn't
 *  be read (offline, or a database without 0079). */
export async function fetchGroupWins(groupId: string): Promise<SharedWin[] | null> {
  const { data, error } = await supabase.rpc("get_group_activity", { p_group: groupId });
  if (error) {
    if (__DEV__) console.warn("[avenas] load group wins", error.message);
    return null;
  }
  const rows = (data as { user_id: unknown; id: unknown; kind: unknown; payload: unknown; earned_at: unknown; workout_id?: unknown }[] | null) ?? [];
  return rows.map(winOf).filter((w): w is SharedWin => w !== null);
}

/** The group's last 7 days, every member's logged workouts added up by the
 *  server. Null when they couldn't be read (offline, or a database without
 *  0080): the page shows no numbers rather than ones it can't vouch for. */
export async function fetchGroupWeek(groupId: string): Promise<GroupWeek | null> {
  const { data, error } = await supabase.rpc("get_group_week", { p_group: groupId });
  if (error) {
    if (__DEV__) console.warn("[avenas] load group week", error.message);
    return null;
  }
  return groupWeekOf((data as unknown[] | null)?.[0]);
}

/** This account's wins, shared (or shared again, which changes nothing). */
export async function shareWins(uid: string, rows: readonly WinRow[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await supabase
    .from("shared_wins")
    .upsert(rows.map(r => ({ ...r, user_id: uid })), { onConflict: "user_id,id", ignoreDuplicates: true });
  if (error) throw new Error(`share wins: ${error.message}`);
}

/** A finished workout shared to groups (Share to Group, one row a group:
 *  utils/groupWins.ts sessionRowOf). Throws when it can't be (offline, or
 *  not in a group any longer): the summary says so. */
export async function shareWorkout(uid: string, rows: readonly WinRow[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await supabase
    .from("shared_wins")
    .upsert(rows.map(r => ({ ...r, user_id: uid })), { onConflict: "user_id,id", ignoreDuplicates: true });
  if (error) throw new Error(`share workout: ${error.message}`);
}

/** A shared workout taken back from the groups its rows are for (Undo, and
 *  Remove from Group on its story). */
export async function unshareWorkout(uid: string, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from("shared_wins").delete().eq("user_id", uid).eq("kind", "session").in("id", [...ids]);
  if (error) throw new Error(`unshare workout: ${error.message}`);
}

/** Take back the wins of sessions this account deleted. */
export async function unshareWinsOf(uid: string, workoutIds: readonly string[]): Promise<void> {
  if (workoutIds.length === 0) return;
  const { error } = await supabase.from("shared_wins").delete().eq("user_id", uid).in("workout_id", [...workoutIds]);
  if (error) throw new Error(`unshare wins: ${error.message}`);
}

/** Share My Wins (profiles.share_wins, on by default). Throws when signed out
 *  or it can't be read (the switch stays disabled till it loads). */
export async function getShareWins(): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession();
  const uid = session?.user?.id;
  if (!uid) throw new Error("not signed in");
  const { data, error } = await supabase.from("profiles").select("share_wins").eq("id", uid).single();
  if (error) throw new Error(`load share_wins: ${error.message}`);
  return (data?.share_wins as boolean | null) ?? true;
}

/** Set Share My Wins. Enforced by get_group_activity: off, none of this
 *  account's cards reach another phone (a workout shared by hand still does). */
export async function setShareWins(share: boolean): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  const uid = session?.user?.id;
  if (!uid) throw new Error("not signed in");
  const { error } = await supabase.from("profiles").update({ share_wins: share }).eq("id", uid);
  if (error) throw new Error(`save share_wins: ${error.message}`);
}
