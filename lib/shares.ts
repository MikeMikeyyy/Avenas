// lib/shares.ts
//
// Row-level Supabase wrappers for cross-account program sharing (migration
// 0013). RN-only (imports the Supabase client). This module is a dumb
// transport: utils/trainerStore.ts owns the mapping between rows and the
// SharedProgram / SentProgram shapes the screens consume, plus the merge with
// the local mock roster's on-device entries.

import { supabase } from "./supabase";
import type { SharedProgramRow } from "./database.types";
import type { SavedProgram } from "../constants/programs";

export type { SharedProgramRow };

/** Current session's user id, or null when signed out. Local read — no network. */
export async function getMyUid(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user?.id ?? null;
}

/** Every share/review row I participate in, newest first. */
export async function fetchMyShareRows(uid: string): Promise<SharedProgramRow[]> {
  const { data, error } = await supabase
    .from("shared_programs")
    .select("*")
    .or(`sender_id.eq.${uid},recipient_id.eq.${uid}`)
    .order("sent_at", { ascending: false });
  if (error) throw new Error(`load shares: ${error.message}`);
  return (data as SharedProgramRow[] | null) ?? [];
}

/** Every share row sent to one group, newest first.
 *
 *  Separate from `fetchMyShareRows` because that one narrows to rows I'm a
 *  party to, which for a group send means only my own. A group's coaches are
 *  entitled to the whole batch (migration 0026) — RLS still decides, so a plain
 *  member gets back just their own row here. */
export async function fetchGroupShareRows(groupId: string): Promise<SharedProgramRow[]> {
  const { data, error } = await supabase
    .from("shared_programs")
    .select("*")
    .eq("group_id", groupId)
    .order("sent_at", { ascending: false });
  if (error) throw new Error(`load group shares: ${error.message}`);
  return (data as SharedProgramRow[] | null) ?? [];
}

/** Every OPEN group review I'm entitled to, across all my groups, newest first.
 *
 *  Separate from `fetchMyShareRows` for the same reason `fetchGroupShareRows`
 *  is: that one narrows to rows I'm a party to, and a group review is addressed
 *  to the group's OWNER, so a coach who isn't the owner is not a party to one.
 *  The filter here is deliberately just "an open group review" — the
 *  `shared_programs_select` policy (0026, extended by 0028) is what scopes it to
 *  groups I coach, plus anything I sent myself. */
export async function fetchMyGroupReviewRows(): Promise<SharedProgramRow[]> {
  const { data, error } = await supabase
    .from("shared_programs")
    .select("*")
    .eq("kind", "review")
    .not("group_id", "is", null)
    .is("completed_at", null)
    .order("sent_at", { ascending: false });
  if (error) throw new Error(`load my group reviews: ${error.message}`);
  return (data as SharedProgramRow[] | null) ?? [];
}

/** The most sends one read asks for by key: a chat's newest program cards. */
const CHAT_KEYS_MAX = 100;

/**
 * The sends behind a chat's program cards (0073), by their sent keys: one to
 * one, the rows between the two of us under no group; in a group's chat, the
 * group's (all of them to its coaches, my own to a member: RLS decides, as
 * for the group's Programs page). Throws when it can't be read.
 */
export async function fetchChatShareRows(
  uid: string,
  scope: { peerId: string } | { groupId: string },
  sentKeys: string[],
): Promise<SharedProgramRow[]> {
  const keys = sentKeys.slice(-CHAT_KEYS_MAX);
  let q = supabase.from("shared_programs").select("*").in("sent_key", keys);
  q = "peerId" in scope
    ? q.is("group_id", null).or(`and(sender_id.eq.${uid},recipient_id.eq.${scope.peerId}),and(sender_id.eq.${scope.peerId},recipient_id.eq.${uid})`)
    : q.eq("group_id", scope.groupId);
  const { data, error } = await q;
  if (error) throw new Error(`load chat programs: ${error.message}`);
  return (data as SharedProgramRow[] | null) ?? [];
}

export async function fetchShareRow(id: string): Promise<SharedProgramRow | null> {
  const { data, error } = await supabase
    .from("shared_programs")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`load share: ${error.message}`);
  return (data as SharedProgramRow | null) ?? null;
}

export type NewShareRow = {
  recipientId: string;
  kind: "share" | "review";
  senderProgramId: string;
  programName: string;
  snapshot: SavedProgram;
  sentKey: string;
  /** Set when the send came from a group. See SharedProgram.groupId. */
  groupId?: string;
};

/** Insert one row per recipient. Throws when offline / signed out / not
 *  connected to a recipient — callers surface that instead of pretending the
 *  send worked (the whole point of the cloud path).
 *
 *  Returns each row's id, in the order of `entries`: the server makes them,
 *  so a screen that shows a send it has just made needs these to open it
 *  (user report, 2026-11-12: View Program straight after a send said "no
 *  longer available", holding an id the server never had). Matched back by
 *  recipient, group and send rather than trusted to come back in order. */
export async function insertShareRows(uid: string, entries: NewShareRow[]): Promise<string[]> {
  if (entries.length === 0) return [];
  const { data, error } = await supabase.from("shared_programs").insert(
    entries.map(e => ({
      sender_id: uid,
      recipient_id: e.recipientId,
      kind: e.kind,
      sender_program_id: e.senderProgramId,
      program_name: e.programName,
      snapshot: e.snapshot,
      sent_key: e.sentKey,
      group_id: e.groupId ?? null,
    })),
  ).select("id, recipient_id, group_id, sent_key");
  if (error) throw new Error(`send program: ${error.message}`);
  const left = [...((data ?? []) as Pick<SharedProgramRow, "id" | "recipient_id" | "group_id" | "sent_key">[])];
  return entries.map(e => {
    const i = left.findIndex(r =>
      r.recipient_id === e.recipientId && (r.group_id ?? null) === (e.groupId ?? null) && r.sent_key === e.sentKey);
    if (i < 0) throw new Error("send program: the server didn't say what it saved.");
    return left.splice(i, 1)[0].id;
  });
}

/** Column-level patch. trainerStore maps SharedProgram/SentProgram field names
 *  to these columns; unknown fields must never reach here. Returns how many
 *  rows it changed: 0 when the row is gone (or not this account's to change),
 *  which the API doesn't report as an error. */
export async function updateShareRow(
  id: string,
  patch: Partial<Pick<SharedProgramRow,
    "snapshot" | "program_name" | "last_edited_at" | "accepted_at" |
    "deleted_by_recipient_at" | "draft_snapshot"
  >>,
): Promise<number> {
  const { data, error } = await supabase.from("shared_programs").update(patch).eq("id", id).select("id");
  if (error) throw new Error(`update share: ${error.message}`);
  return data?.length ?? 0;
}

/**
 * Stamp a recipient's accept, but only on the version they took: the row's
 * `last_edited_at` must still be what they read. False when it isn't (the
 * sender saved an update in between) or the row is gone, so the caller can
 * take the new version and try again rather than mark an old one accepted.
 */
export async function stampShareAccepted(id: string, lastEditedAt: string | null, acceptedAt: string): Promise<boolean> {
  let q = supabase
    .from("shared_programs")
    .update({ accepted_at: acceptedAt, deleted_by_recipient_at: null })
    .eq("id", id);
  q = lastEditedAt ? q.eq("last_edited_at", lastEditedAt) : q.is("last_edited_at", null);
  const { data, error } = await q.select("id");
  if (error) throw new Error(`accept share: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** The person it was sent to turns it down (Remove, never having accepted it),
 *  on the version they saw: false when the sender's update has moved
 *  `last_edited_at` on (the new version is theirs to decide on) or they've
 *  accepted it meanwhile, which is nothing to turn down. The sender reads it
 *  as Rejected (utils/trainerLists.ts shareRejected). */
export async function stampShareRemoved(id: string, lastEditedAt: string | null, at: string): Promise<boolean> {
  let q = supabase
    .from("shared_programs")
    .update({ deleted_by_recipient_at: at })
    .eq("id", id)
    .is("accepted_at", null);
  q = lastEditedAt ? q.eq("last_edited_at", lastEditedAt) : q.is("last_edited_at", null);
  const { data, error } = await q.select("id");
  if (error) throw new Error(`turn down share: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** The person who asked accepts what came back, on the version they applied:
 *  false when `returned_at` has moved on (a Send Update landed meanwhile). */
export async function stampReviewApplied(id: string, returnedAt: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("shared_programs")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("returned_at", returnedAt)
    .select("id");
  if (error) throw new Error(`accept review: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** Send a review back, or send an update to one already sent back: copies the
 *  trainer's draft into what the client sees, stamps returned_at and clears
 *  accepted_at so the client can accept again (migration 0034), with the
 *  trainer's comments on that version (0054: blank for none, which clears the
 *  last version's). Raises for the sender and for anyone who isn't the review's
 *  trainer. returned_at, returned_snapshot and trainer_comments are written
 *  only here, never as a column patch. */
export async function returnSharedReview(id: string, comments: string): Promise<void> {
  const { error } = await supabase.rpc("return_shared_review", { p_share: id, p_comments: comments });
  if (error) throw new Error(error.message);
}

/** Mark a group review dealt with, or reopen it. Coach-only — the RPC checks
 *  coaches_group() and raises otherwise, so a sender cannot close their own
 *  review by patching the column. */
export async function setGroupReviewCompleted(id: string, done: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_group_review_completed", { p_share: id, p_done: done });
  if (error) throw new Error(error.message);
}

/** Archive rows, or restore them (migration 0037). Returns how many moved: the
 *  RPC skips rows the caller may not archive rather than raising, so 0 for a
 *  non-empty list means "not yours to archive". A whole send goes in one call,
 *  so it's never half archived. */
export async function setShareArchived(ids: string[], archived: boolean): Promise<number> {
  if (ids.length === 0) return 0;
  const { data, error } = await supabase.rpc("set_share_archived", { p_shares: ids, p_archived: archived });
  if (error) throw new Error(error.message);
  return typeof data === "number" ? data : 0;
}

/** A review's trainer's message to the person who asked, as they remove it
 *  without sending it back, or null to clear it (a restore). Migration 0053:
 *  the RPC lets only the review's trainer write it, and only before it's sent
 *  back. Returns how many rows changed, 0 being "not yours" (as the archive). */
export async function setReviewRemovalNote(id: string, note: string | null): Promise<number> {
  const { data, error } = await supabase.rpc("set_review_removal_note", { p_share: id, p_note: note });
  if (error) throw new Error(error.message);
  return typeof data === "number" ? data : 0;
}

/** Sender-only (RLS): unsend a share/review entirely. */
/** Delete one share row. Returns how many rows actually went (0 or 1): a delete
 *  the policy doesn't allow is not an error to the API, just a no-op, so the
 *  count is the only way a caller can tell "removed" from "silently refused". */
export async function deleteShareRow(id: string): Promise<number> {
  const { data, error } = await supabase.from("shared_programs").delete().eq("id", id).select("id");
  if (error) throw new Error(`delete share: ${error.message}`);
  return data?.length ?? 0;
}
