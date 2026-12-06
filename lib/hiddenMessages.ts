// Client wrappers for an account's hidden messages (migrations 0072, 0078):
// the messages it reported (hidden for good) and the ones it deleted for
// itself (each shown in its place, with Undo), kept on the server so they're
// the same on every phone it's signed in on and after signing out.
// utils/moderation.ts is what the screens talk to (it keeps this phone's copy).
// RN-only (imports the Supabase client).

import { supabase } from "./supabase";
import type { HiddenMessageRow } from "./database.types";
import type { ServerHide } from "../utils/messageHides";

/** The API's most rows a read; the list is read a page at a time. */
const PAGE = 1000;
/** Each of these takes at most this many a call. */
const CALL_MAX = 500;

/** Every message the signed-in account has hidden, deleted or undone, and
 *  which. Throws when it can't be read (offline, or 0078 not applied yet). */
export async function fetchMessageHides(): Promise<ServerHide[]> {
  const out: ServerHide[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("hidden_messages")
      .select("message_id, kind")
      .order("hidden_at", { ascending: true })
      .order("message_id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`load hidden messages: ${error.message}`);
    const rows = (data as Pick<HiddenMessageRow, "message_id" | "kind">[] | null) ?? [];
    for (const r of rows) {
      out.push({ id: r.message_id, kind: r.kind === "deleted" || r.kind === "undone" ? r.kind : "hidden" });
    }
    if (rows.length < PAGE) return out;
  }
}

/** One of 0078's calls on these ids, CALL_MAX at a time: the ids it answers
 *  with. Throws when it didn't happen. */
async function callWithIds(fn: string, ids: string[]): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < ids.length; i += CALL_MAX) {
    const { data, error } = await supabase.rpc(fn, { p_message_ids: ids.slice(i, i + CALL_MAX) });
    if (error) throw new Error(`${fn}: ${error.message}`);
    out.push(...((data as string[] | null) ?? []));
  }
  return out;
}

/** Hide these messages from the signed-in account for good (a report),
 *  through hide_messages, which passes over any it can't see. Returns which of
 *  them the account now has hidden. Throws when it didn't happen. */
export function hideMessagesOnServer(ids: string[]): Promise<string[]> {
  return callWithIds("hide_messages", ids);
}

/** Delete these messages for the signed-in account (0078), passing over any it
 *  can't see or has reported. Returns which of them are now deleted for it.
 *  Throws when it didn't happen. */
export function deleteForMeOnServer(ids: string[]): Promise<string[]> {
  return callWithIds("delete_messages_for_me", ids);
}

/** Undo Delete for you on these (0078). Returns which of them the account now
 *  sees (a reported one stays hidden). Throws when it didn't happen. */
export function undoDeleteForMeOnServer(ids: string[]): Promise<string[]> {
  return callWithIds("undo_delete_for_me", ids);
}
