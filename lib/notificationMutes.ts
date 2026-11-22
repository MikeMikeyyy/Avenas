// lib/notificationMutes.ts
//
// Muting a person or a group, on the server (migration 0068): the push
// triggers read notification_mutes, so a mute stops their notifications for
// every phone on the account. RN-only (imports the Supabase client);
// utils/notificationMutes.ts keeps the phone's copy. Each throws when it can't
// reach the server or the migration isn't there yet (server actions fail
// honestly).

import { supabase } from "./supabase";
import type { NotificationMuteRow } from "./database.types";
import type { MuteTarget } from "../utils/mutes";

/** The people and groups the signed-in account has muted, and whose they are
 *  (null when signed out: nothing to read). Row Level Security gives each
 *  account its own rows alone. */
export async function fetchMyMutes(): Promise<{ owner: string; people: string[]; groups: string[] } | null> {
  const { data: { session } } = await supabase.auth.getSession();
  const owner = session?.user.id;
  if (!owner) return null;
  const { data, error } = await supabase.from("notification_mutes").select("muted_user, muted_group");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Pick<NotificationMuteRow, "muted_user" | "muted_group">[];
  return {
    owner,
    people: rows.flatMap(r => (r.muted_user ? [r.muted_user] : [])),
    groups: rows.flatMap(r => (r.muted_group ? [r.muted_group] : [])),
  };
}

/** Mute or unmute one person or one group (set_notification_mute: only
 *  someone I'm connected with or in a group with, or a group I'm in). */
export async function saveMute(target: MuteTarget, muted: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_notification_mute", {
    p_person: "person" in target ? target.person : null,
    p_group: "group" in target ? target.group : null,
    p_muted: muted,
  });
  if (error) throw new Error(error.message);
}
