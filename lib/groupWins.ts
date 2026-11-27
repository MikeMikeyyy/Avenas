// lib/groupWins.ts
//
// Recent Wins' server calls (migration 0070; utils/groupWins.ts has the rules
// and the words). A group's wins are read through get_group_wins; this
// account's own are written straight to shared_wins, which RLS keeps to its
// owner. Reads fail soft (null: the group page shows no Recent Wins rather
// than an empty one it can't vouch for, as before 0070 was applied); writes
// throw, for the background sync (utils/winsStore.ts) to drop.

import { supabase } from "./supabase";
import { winOf, type SharedWin, type WinRow } from "../utils/groupWins";

/** A group's wins, the last 30 days, newest first. Null when they couldn't be
 *  read (offline, or a database without 0070). */
export async function fetchGroupWins(groupId: string): Promise<SharedWin[] | null> {
  const { data, error } = await supabase.rpc("get_group_wins", { p_group: groupId });
  if (error) {
    if (__DEV__) console.warn("[avenas] load group wins", error.message);
    return null;
  }
  const rows = (data as { user_id: unknown; id: unknown; kind: unknown; payload: unknown; earned_at: unknown }[] | null) ?? [];
  return rows.map(winOf).filter((w): w is SharedWin => w !== null);
}

/** This account's wins, shared (or shared again, which changes nothing). */
export async function shareWins(uid: string, rows: readonly WinRow[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await supabase
    .from("shared_wins")
    .upsert(rows.map(r => ({ ...r, user_id: uid })), { onConflict: "user_id,id", ignoreDuplicates: true });
  if (error) throw new Error(`share wins: ${error.message}`);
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

/** Set Share My Wins. Enforced by get_group_wins: off, none of this account's
 *  wins reach another phone. */
export async function setShareWins(share: boolean): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  const uid = session?.user?.id;
  if (!uid) throw new Error("not signed in");
  const { error } = await supabase.from("profiles").update({ share_wins: share }).eq("id", uid);
  if (error) throw new Error(`save share_wins: ${error.message}`);
}
