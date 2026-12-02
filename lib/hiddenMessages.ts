// Client wrappers for an account's hidden messages (migration 0072): the
// messages it deleted for itself or reported, kept on the server so they stay
// hidden on every phone it's signed in on and after signing out.
// utils/moderation.ts is what the screens talk to (it keeps this phone's copy).
// RN-only (imports the Supabase client).

import { supabase } from "./supabase";
import type { HiddenMessageRow } from "./database.types";

/** The API's most rows a read; the list is read a page at a time. */
const PAGE = 1000;
/** hide_messages takes at most this many a call. */
const HIDE_MAX = 500;

/** Every message id the signed-in account has hidden. Throws when it can't be
 *  read (offline, or 0072 not applied yet). */
export async function fetchHiddenMessageIds(): Promise<string[]> {
  const out: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("hidden_messages")
      .select("message_id")
      .order("hidden_at", { ascending: true })
      .order("message_id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`load hidden messages: ${error.message}`);
    const rows = (data as Pick<HiddenMessageRow, "message_id">[] | null) ?? [];
    for (const r of rows) out.push(r.message_id);
    if (rows.length < PAGE) return out;
  }
}

/** Hide these messages from the signed-in account, through hide_messages
 *  (0072), which passes over any it can't see. Returns which of them the
 *  account now has hidden. Throws when it didn't happen. */
export async function hideMessagesOnServer(ids: string[]): Promise<string[]> {
  const held: string[] = [];
  for (let i = 0; i < ids.length; i += HIDE_MAX) {
    const { data, error } = await supabase.rpc("hide_messages", { p_message_ids: ids.slice(i, i + HIDE_MAX) });
    if (error) throw new Error(`hide messages: ${error.message}`);
    held.push(...((data as string[] | null) ?? []));
  }
  return held;
}
