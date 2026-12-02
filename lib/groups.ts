// Client wrappers for client groups + group chat (migration 0016). RN-only
// (imports the Supabase client).
//
// Mirrors lib/chat.ts for the 1:1 case, with one structural difference: a group
// thread has many authors, so every read resolves the member roster and stamps
// each message with its sender's name + photo. Members are generally NOT
// connected to each other, so that resolution has to go through the
// get_group_members() RPC — profiles stay owner-only under RLS.
//
// Reads fail soft (callers fall back to an empty list); WRITES throw so the UI
// can tell the user instead of pretending a message landed.

import { supabase } from "./supabase";
import { makeInitials } from "../utils/trainerStore";
import type {
  GroupInviteRow,
  GroupMemberWithProfile,
  GroupMessageRow,
  GroupReadRow,
  GroupRow,
} from "./database.types";
import type { Group, GroupInvite, GroupMember, GroupMessage, GroupRole } from "../constants/groups";
import { quoteOf } from "../utils/chatMessages";
import { attachmentOf } from "../utils/chatPrograms";
import { sendProgramMessage } from "./chatPrograms";
import type { NewShareRow } from "./shares";
import type { MessageAttachment, ProgramAttachment, QuotedMessage } from "../constants/chat";

/** Every group the signed-in account belongs to (owned or joined), with its
 *  member count. Newest first. */
export async function fetchMyGroups(uid: string): Promise<Group[]> {
  // group_members is readable for groups you're in, and groups_select covers
  // the join, so one nested select gets both without an extra round trip.
  const { data, error } = await supabase
    .from("groups")
    .select("*, group_members(user_id)")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`load groups: ${error.message}`);
  type Row = GroupRow & { group_members: { user_id: string }[] | null };
  return ((data as Row[] | null) ?? []).map(r => ({
    id: r.id,
    ownerId: r.owner_id,
    name: r.name,
    isOwner: r.owner_id === uid,
    photoUri: r.avatar_url ?? undefined,
    memberCount: r.group_members?.length ?? 0,
    createdAtISO: r.created_at,
  }));
}

/** One group, or null when it's gone / the caller isn't a member. */
export async function fetchGroup(uid: string, groupId: string): Promise<Group | null> {
  const { data, error } = await supabase
    .from("groups")
    .select("*, group_members(user_id)")
    .eq("id", groupId)
    .maybeSingle();
  if (error) throw new Error(`load group: ${error.message}`);
  if (!data) return null;
  const r = data as GroupRow & { group_members: { user_id: string }[] | null };
  return {
    id: r.id,
    ownerId: r.owner_id,
    name: r.name,
    isOwner: r.owner_id === uid,
    photoUri: r.avatar_url ?? undefined,
    memberCount: r.group_members?.length ?? 0,
    createdAtISO: r.created_at,
  };
}

/** The group's roster with safe display fields, owner first. */
export async function fetchGroupMembers(groupId: string): Promise<GroupMember[]> {
  const { data, error } = await supabase.rpc("get_group_members", { p_group: groupId });
  if (error) throw new Error(`load group members: ${error.message}`);
  return ((data as GroupMemberWithProfile[] | null) ?? []).map(r => ({
    id: r.user_id,
    name: r.name || "User",
    initials: makeInitials(r.name || "User"),
    photoUri: r.avatar_url ?? undefined,
    isOwner: r.is_owner,
    // Ownership outranks the stored role: the owner's own row still says
    // "member", because their standing comes from groups.owner_id.
    role: r.is_owner ? "owner" : r.role === "trainer" ? "trainer" : "member",
    // Absent on a roster read that predates 0027; those rows are all accepted.
    accepted: r.accepted !== false,
    // Absent from a database without 0063: nothing is offered on them then.
    ...(r.account_type ? { accountType: r.account_type === "pt" ? "pt" as const : "gym_user" as const } : {}),
    ...(r.connection ? { connection: r.connection } : {}),
    // Absent from a database without 0071, and once they've joined.
    ...(r.invited_by ? { invitedBy: r.invited_by } : {}),
  }));
}

/** What request_group_connection answers (migration 0063). "requested" also
 *  covers a request of mine they declined: nothing is sent again. */
export type GroupConnectResult = "requested" | "connected" | "already" | "not_member" | "not_allowed" | "self";

/** Ask someone in a group we're both in to connect, from their sheet. Who may
 *  ask whom is the server's to decide (utils/groupConnect.ts mirrors it);
 *  throws only when it couldn't be asked. */
export async function requestGroupConnection(groupId: string, userId: string): Promise<GroupConnectResult> {
  const { data, error } = await supabase.rpc("request_group_connection", { p_group: groupId, p_user: userId });
  if (error) throw new Error(`request group connection: ${error.message}`);
  return data as GroupConnectResult;
}

/** What I may see of a fellow member on the group's page (0051): the program
 *  they're running and when they were last on the app. Either is absent when
 *  they've turned Activity Status off (a connected trainer still sees their
 *  client's program), or have none. */
export type GroupMemberStatus = { program?: string; lastActiveAt?: string };

/** Each joined member's status but mine, by id (get_group_member_status).
 *  Fails soft to nothing: the page reads fine without it, and a database
 *  without 0051 yet answers with an error rather than rows. */
export async function fetchGroupMemberStatus(groupId: string): Promise<Record<string, GroupMemberStatus>> {
  const { data, error } = await supabase.rpc("get_group_member_status", { p_group: groupId });
  if (error) {
    if (__DEV__) console.warn("[avenas] load group member status", error.message);
    return {};
  }
  const out: Record<string, GroupMemberStatus> = {};
  for (const r of (data as { user_id: string; active_program: string | null; last_active_at: string | null }[] | null) ?? []) {
    out[r.user_id] = {
      ...(r.active_program ? { program: r.active_program } : {}),
      ...(r.last_active_at ? { lastActiveAt: r.last_active_at } : {}),
    };
  }
  return out;
}

/** Groups I've been added to but haven't answered yet.
 *
 *  Fails soft: an invite that can't be loaded shouldn't take the hub down with
 *  it, and it'll be there on the next focus. */
export async function fetchMyGroupInvites(): Promise<GroupInvite[]> {
  const { data, error } = await supabase.rpc("get_my_group_invites");
  if (error) {
    if (__DEV__) console.warn("[avenas] load group invites", error.message);
    return [];
  }
  return ((data as GroupInviteRow[] | null) ?? []).map(r => ({
    groupId: r.group_id,
    name: r.name,
    photoUri: r.avatar_url ?? undefined,
    ownerId: r.owner_id,
    ownerName: r.owner_name || "Your trainer",
    ownerInitials: makeInitials(r.owner_name || "Your trainer"),
    ownerPhotoUri: r.owner_avatar ?? undefined,
    memberCount: r.member_count,
    invitedAtISO: r.invited_at,
    // One of the group's trainers (0071); the owner's own invite needs none.
    ...(r.inviter_id && r.inviter_id !== r.owner_id ? {
      inviter: {
        id: r.inviter_id,
        name: r.inviter_name || "A trainer",
        initials: makeInitials(r.inviter_name || "A trainer"),
        photoUri: r.inviter_avatar ?? undefined,
      },
    } : {}),
  }));
}

/** The database's refusal when the account has already created
 *  MAX_OWNED_GROUPS groups (createGroup) or is in MAX_JOINED_GROUPS of other
 *  people's (acceptGroupInvite), migration 0042. Screens show the limit prompt
 *  for it rather than the raw message. */
export const isGroupLimitError = (e: unknown): boolean =>
  e instanceof Error && e.message.includes("group_limit_reached");

/** The database's refusal when a group already holds MAX_GROUP_MEMBERS people,
 *  invites included (createGroup, setGroupMembers; migration 0042). */
export const isGroupFullError = (e: unknown): boolean =>
  e instanceof Error && e.message.includes("group_full");

/** The database's refusal to make a gym user a trainer of a group: only a
 *  trainer account can be one (setGroupMemberRole; migration 0063). The group
 *  page says so rather than the raw message. */
export const isNotTrainerAccountError = (e: unknown): boolean =>
  e instanceof Error && e.message.includes("not_a_trainer_account");

/** Join a group I was invited to. Idempotent in the RPC, so a double tap on a
 *  slow connection is not an error. */
export async function acceptGroupInvite(groupId: string): Promise<void> {
  const { error } = await supabase.rpc("accept_group_invite", { p_group: groupId });
  if (error) throw new Error(error.message);
}

/** Turn down an invite. Refuses to touch an ACCEPTED membership — leaving a
 *  group you're in is `leaveGroup`, a different action with a different prompt. */
export async function declineGroupInvite(groupId: string): Promise<void> {
  const { error } = await supabase.rpc("decline_group_invite", { p_group: groupId });
  if (error) throw new Error(error.message);
}

/** Promote a member to trainer, or demote back. Owner only — enforced in the
 *  RPC, which raises rather than silently no-opping for anyone else. */
export async function setGroupMemberRole(
  groupId: string,
  userId: string,
  role: "member" | "trainer",
): Promise<void> {
  const { error } = await supabase.rpc("set_group_member_role", {
    p_group: groupId,
    p_user: userId,
    p_role: role,
  });
  if (error) throw new Error(error.message);
}

/** groupId → member ids, for every group the caller belongs to, and the
 *  caller's own role in each. One round trip (RLS already scopes group_members
 *  to my groups), which is what makes it cheap enough to feed the program-send
 *  recipient picker. The members leave out the caller, since a trainer never
 *  sends a program to themselves, and take in invites still to be answered, as
 *  a send from the group's page does. The role says which groups the picker may
 *  send to: one I own (`Group.isOwner`), or one whose owner made me a trainer. */
export async function fetchAllGroupMemberships(uid: string): Promise<{
  members: Record<string, string[]>;
  myRoles: Record<string, Exclude<GroupRole, "owner">>;
}> {
  const { data, error } = await supabase.from("group_members").select("group_id, user_id, role");
  if (error) throw new Error(`load group members: ${error.message}`);
  const members: Record<string, string[]> = {};
  const myRoles: Record<string, Exclude<GroupRole, "owner">> = {};
  for (const r of (data as { group_id: string; user_id: string; role: string | null }[] | null) ?? []) {
    if (r.user_id === uid) {
      myRoles[r.group_id] = r.role === "trainer" ? "trainer" : "member";
      continue;
    }
    (members[r.group_id] ??= []).push(r.user_id);
  }
  return { members, myRoles };
}

/** Create a group and seed its members in one atomic call. Returns the new id. */
export async function createGroup(name: string, memberIds: string[]): Promise<string> {
  const { data, error } = await supabase.rpc("create_group", {
    p_name: name.trim(),
    p_member_ids: memberIds,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function renameGroup(groupId: string, name: string): Promise<void> {
  const { error } = await supabase.from("groups").update({ name: name.trim() }).eq("id", groupId);
  if (error) throw new Error(`rename group: ${error.message}`);
}

/**
 * Upload (or replace) a group's photo and return its public URL (migration
 * 0030). Owner-only at the database.
 *
 * Same shape as lib/cloud.ts:uploadAvatar, one bucket over: the object lives at
 * "<groupId>/avatar" so a replacement overwrites the last one instead of
 * orphaning it, and the returned URL carries a cache-buster so expo-image
 * refetches rather than showing the copy it already has under that name.
 */
export async function uploadGroupAvatar(groupId: string, localUri: string, mimeType?: string): Promise<string> {
  const bytes = await fetch(localUri).then(r => r.arrayBuffer());
  const path = `${groupId}/avatar`;
  const { error } = await supabase.storage
    .from("group-avatars")
    .upload(path, bytes, { contentType: mimeType ?? "image/jpeg", upsert: true });
  if (error) throw new Error(`upload group photo: ${error.message}`);
  const { data } = supabase.storage.from("group-avatars").getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}

/** Point the group row at a photo, or clear it. On a clear the file goes
 *  after the row: the row is what every screen reads, so a delete that failed
 *  leaves a file nothing points at, never a group pointing at nothing. */
export async function setGroupAvatar(groupId: string, url: string | null): Promise<void> {
  const { error } = await supabase.from("groups").update({ avatar_url: url }).eq("id", groupId);
  if (error) throw new Error(`save group photo: ${error.message}`);
  if (url === null) await removeGroupPhotos([groupId]);
}

/**
 * Delete these groups' photo files. Storage is outside the database, so
 * deleting a group never reached its photo, which stayed reachable by its link
 * (the 2026-11-20 audit). Run while the groups still exist: the bucket lets
 * only a group's owner delete its file, and checks that against the group row.
 * Best effort: a photo left behind must never stop the delete it goes with.
 */
async function removeGroupPhotos(groupIds: string[]): Promise<void> {
  if (groupIds.length === 0) return;
  try {
    const { error } = await supabase.storage.from("group-avatars").remove(groupIds.map(id => `${id}/avatar`));
    if (error && __DEV__) console.warn("[avenas] delete group photo", error.message);
  } catch (e) {
    if (__DEV__) console.warn("[avenas] delete group photo", e);
  }
}

/** Delete the photos of every group `uid` owns: Delete Account, before the
 *  account (and so its groups) goes (lib/cloud.ts:deleteAccount). */
export async function removeOwnedGroupPhotos(uid: string): Promise<void> {
  const { data, error } = await supabase.from("groups").select("id").eq("owner_id", uid);
  if (error) {
    if (__DEV__) console.warn("[avenas] list own groups", error.message);
    return;
  }
  await removeGroupPhotos((data ?? []).map(g => g.id as string));
}

/** Invite people to a group (migration 0071): its owner or one of its
 *  trainers, each person a connection of mine. Returns who WAS invited: the
 *  server skips, without a word, anyone already in or invited, no longer
 *  connected, or across a block with the owner. Throws when I may not invite
 *  (isNotGroupTrainerError) or the group is full (isGroupFullError). */
export async function inviteToGroup(groupId: string, userIds: string[]): Promise<string[]> {
  const { data, error } = await supabase.rpc("invite_to_group", { p_group: groupId, p_user_ids: userIds });
  if (error) throw new Error(error.message);
  return (data as string[] | null) ?? [];
}

/** Take back an invite before it's answered (0071): the owner any, a trainer
 *  of the group those they sent. False when there was nothing of mine to take
 *  (they've answered, or it was someone else's). */
export async function cancelGroupInvite(groupId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("cancel_group_invite", { p_group: groupId, p_user: userId });
  if (error) throw new Error(error.message);
  return data === true;
}

/** The database's refusal to invite for someone who isn't the group's owner
 *  or a trainer of it (now, at least: the owner may have changed their role). */
export const isNotGroupTrainerError = (e: unknown): boolean =>
  e instanceof Error && e.message.includes("not_group_trainer");

/** Replace the roster wholesale (owner only). The owner's own membership is
 *  preserved server-side regardless of what's passed. Pass the roster as the
 *  server has it now with my changes on it (rosterAfter), never a list read
 *  when a page opened: a trainer's invite sent since would be taken away. */
export async function setGroupMembers(groupId: string, memberIds: string[]): Promise<void> {
  const { error } = await supabase.rpc("set_group_members", {
    p_group: groupId,
    p_member_ids: memberIds,
  });
  if (error) throw new Error(error.message);
}

/** Delete the group for everyone (owner only). Messages cascade; its photo,
 *  in Storage, doesn't, so it goes first. */
export async function deleteGroup(groupId: string): Promise<void> {
  await removeGroupPhotos([groupId]);
  const { error } = await supabase.from("groups").delete().eq("id", groupId);
  if (error) throw new Error(`delete group: ${error.message}`);
}

/** Leave a group (any member; the owner should delete instead). */
export async function leaveGroup(uid: string, groupId: string): Promise<void> {
  const { error } = await supabase
    .from("group_members")
    .delete()
    .eq("group_id", groupId)
    .eq("user_id", uid);
  if (error) throw new Error(`leave group: ${error.message}`);
}

const toGroupMessage = (
  r: GroupMessageRow,
  uid: string,
  byId: Map<string, GroupMember>,
): GroupMessage => {
  const author = byId.get(r.sender_id);
  return {
    id: r.id,
    mine: r.sender_id === uid,
    text: r.deleted_at ? "" : r.body,
    sentAtISO: r.created_at,
    deleted: !!r.deleted_at,
    senderId: r.sender_id,
    // A member who has since left the group is no longer in the roster, but
    // their messages stay in the thread — don't render a blank author.
    senderName: author?.name ?? "Someone",
    senderPhotoUri: author?.photoUri,
    // A deleted message has none (0072 empties them with its words).
    reactions: r.deleted_at ? {} : r.reactions ?? {},
    // Nor a card (0073).
    attachment: r.deleted_at ? undefined : attachmentOf(r.attachment),
  };
};

/** The most quotes read in one go, for replies to messages the thread's own
 *  read didn't reach. */
const QUOTE_READ_MAX = 100;

/** One group thread, oldest → newest, with authorship resolved and each reply
 *  with the message it answers (0072; one older than the read's 1000 rows is
 *  read on its own, and a quote that can't be read is left off). Pass the
 *  roster when the caller already has it to skip the extra round trip. */
export async function fetchGroupThread(
  uid: string,
  groupId: string,
  members?: GroupMember[],
): Promise<GroupMessage[]> {
  const roster = members ?? (await fetchGroupMembers(groupId));
  const byId = new Map(roster.map(m => [m.id, m]));
  // Newest first, then reversed: the API returns at most 1000 rows, and asking
  // oldest-first meant a thread past that length lost its NEWEST messages.
  const { data, error } = await supabase
    .from("group_messages")
    .select("*")
    .eq("group_id", groupId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`load group thread: ${error.message}`);
  const rows = (data as GroupMessageRow[] | null) ?? [];
  const rowById = new Map(rows.map(r => [r.id, r]));
  const missing = [...new Set(rows.map(r => r.reply_to).filter((id): id is string => !!id && !rowById.has(id)))]
    .slice(0, QUOTE_READ_MAX);
  if (missing.length > 0) {
    const quoted = await supabase.from("group_messages").select("*").in("id", missing);
    if (quoted.error) {
      if (__DEV__) console.warn("[avenas] load quoted group messages", quoted.error.message);
    } else {
      for (const r of (quoted.data as GroupMessageRow[] | null) ?? []) rowById.set(r.id, r);
    }
  }
  return rows.map(r => {
    const m = toGroupMessage(r, uid, byId);
    const q = r.reply_to ? rowById.get(r.reply_to) : undefined;
    return q ? { ...m, replyTo: quoteOf(toGroupMessage(q, uid, byId)) } : m;
  }).reverse();
}

/** Every group message the caller can see, bucketed by group id, oldest → newest.
 *  One round trip (RLS already scopes it to my groups), and deliberately WITHOUT
 *  author resolution — the conversations list only needs previews and unread
 *  counts, and resolving names would cost one get_group_members call per group.
 *
 *  Fetched newest first: the API caps a read at 1000 rows, and oldest-first
 *  meant that once all my groups together passed that, the rows it dropped were
 *  the newest ones — exactly the ones previews and unread badges are about, so
 *  every group chat badge sat at 0 and every preview went stale. Now a cap can
 *  only cost old history nothing here reads. */
export async function fetchAllGroupMessages(uid: string): Promise<Record<string, GroupMessage[]>> {
  const { data, error } = await supabase
    .from("group_messages")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`load group messages: ${error.message}`);
  const out: Record<string, GroupMessage[]> = {};
  const empty = new Map<string, GroupMember>();
  for (const r of (data as GroupMessageRow[] | null) ?? []) {
    (out[r.group_id] ??= []).push(toGroupMessage(r, uid, empty));
  }
  for (const id of Object.keys(out)) out[id].reverse(); // → oldest → newest
  return out;
}

/**
 * Other people's messages in ONE group since `sinceISO` (all of them when I've
 * never opened the thread), newest first. What a single group's unread badge
 * needs and nothing more — rather than every message in every group, which is
 * what the group page used to read to count one badge.
 *
 * Capped at 50: the badge reads "9+" past nine, so a larger exact count would
 * never be shown.
 */
export async function fetchGroupMessagesSince(uid: string, groupId: string, sinceISO?: string): Promise<GroupMessage[]> {
  let q = supabase
    .from("group_messages")
    .select("*")
    .eq("group_id", groupId)
    .neq("sender_id", uid);
  if (sinceISO) q = q.gt("created_at", sinceISO);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(`load group unread: ${error.message}`);
  const empty = new Map<string, GroupMember>();
  return ((data as GroupMessageRow[] | null) ?? []).map(r => toGroupMessage(r, uid, empty));
}

/** Post to a group, a reply to `replyTo` when given (0072, the message as
 *  quoted, which the returned message carries). Throws when rejected
 *  (offline, or no longer a member). */
export async function sendGroupMessage(
  uid: string,
  groupId: string,
  body: string,
  members?: GroupMember[],
  replyTo?: QuotedMessage,
  /** A photo or video it carries (0074), its files already uploaded. */
  attachment?: MessageAttachment,
): Promise<GroupMessage> {
  const { data, error } = await supabase
    .from("group_messages")
    // reply_to only on a reply, and attachment only with one, so a plain
    // message still sends to a server without 0072 or 0073.
    .insert({
      group_id: groupId, sender_id: uid, body,
      ...(replyTo ? { reply_to: replyTo.id } : {}),
      ...(attachment ? { attachment } : {}),
    })
    .select()
    .single();
  if (error) throw new Error(`send group message: ${error.message}`);
  const byId = new Map((members ?? []).map(m => [m.id, m]));
  const msg = toGroupMessage(data as GroupMessageRow, uid, byId);
  return replyTo ? { ...msg, replyTo } : msg;
}

/** Send the group a program in its chat (0073): one row for each of the
 *  others in it and the message, together (lib/chatPrograms.ts). Returns the
 *  message for the thread. Throws when it didn't happen, and then none of it
 *  did. */
export async function sendGroupProgramMessage(
  uid: string,
  groupId: string,
  rows: NewShareRow[],
  attachment: ProgramAttachment,
  members?: GroupMember[],
): Promise<GroupMessage> {
  const { message } = await sendProgramMessage({ groupId }, rows, attachment);
  const byId = new Map((members ?? []).map(m => [m.id, m]));
  return toGroupMessage(message as GroupMessageRow, uid, byId);
}

/** Put my reaction on a group message, or take it off (null), through
 *  react_to_group_message (0072), which also tells its author and nobody
 *  else. Returns its reactions as they now stand. Throws when it didn't
 *  happen (offline, no longer in the group, the message deleted). */
export async function reactToGroupMessage(messageId: string, emoji: string | null): Promise<Record<string, string>> {
  const { data, error } = await supabase.rpc("react_to_group_message", { p_message_id: messageId, p_emoji: emoji });
  if (error) throw new Error(`react to group message: ${error.message}`);
  return (data as Record<string, string> | null) ?? {};
}

/** Delete a message I sent to a group (migration 0031). A soft delete: the text
 *  is blanked on the server and the thread shows "Message deleted" in its place
 *  for everyone. Throws when it didn't happen (offline, or not my message). */
export async function deleteMyGroupMessage(messageId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_group_message", { p_message_id: messageId });
  if (error) throw new Error(`delete group message: ${error.message}`);
}

/** Remove one message outright. The owner's moderation path (a reported
 *  message comes out of the group entirely); an author deleting their own
 *  message goes through deleteMyGroupMessage instead, which leaves a marker. */
export async function deleteGroupMessage(messageId: string): Promise<void> {
  const { error } = await supabase.from("group_messages").delete().eq("id", messageId);
  if (error) throw new Error(`delete message: ${error.message}`);
}

/** groupId → last_read_at for my account ({} when none). */
export async function fetchGroupReads(uid: string): Promise<Record<string, string>> {
  const { data, error } = await supabase.from("group_reads").select("*").eq("user_id", uid);
  if (error) throw new Error(`load group reads: ${error.message}`);
  const out: Record<string, string> = {};
  for (const r of (data as GroupReadRow[] | null) ?? []) out[r.group_id] = r.last_read_at;
  return out;
}

/**
 * Stamp a group thread read (upsert on (user, group)).
 *
 * Pass `upToISO`, the newest message the reader actually has on screen. That's
 * a SERVER time, the same clock every message's created_at is on, so "unread"
 * means "arrived after the last message I saw" exactly. Stamping with this
 * phone's clock instead compared two different clocks: a phone running a little
 * fast swallowed the next messages from the badge, and one running slow kept
 * messages you'd already read counted as unread. Falls back to now for an
 * empty thread, where there's nothing to compare against yet.
 */
export async function markGroupRead(uid: string, groupId: string, upToISO?: string): Promise<void> {
  const { error } = await supabase
    .from("group_reads")
    .upsert({ user_id: uid, group_id: groupId, last_read_at: upToISO ?? new Date().toISOString() });
  if (error) throw new Error(`mark group read: ${error.message}`);
}

/** Makes every realtime channel name unique; see subscribeToGroup. */
let channelSeq = 0;

/** Live inbound group messages while a thread is open. Fires with the author's
 *  id and the change on every INSERT into this group, and on every UPDATE (a
 *  deletion, 0031, or a reaction, 0072), my own echo included. The chat skips
 *  my own INSERTs (send() already has them) but never an UPDATE: a reaction
 *  on my message is someone else's change to a row that's mine. Returns an
 *  unsubscribe. Mirrors lib/chat.ts:subscribeToInbound. */
export function subscribeToGroup(
  groupId: string,
  onMessage: (senderId: string, change: "INSERT" | "UPDATE") => void,
  /** Distinguishes a second listener on the same group — the group page's
   *  unread badge alongside the chat thread. Supabase keys channels by name,
   *  so two screens sharing one could see the other's teardown remove theirs. */
  key?: string,
): () => void {
  const filter = `group_id=eq.${groupId}`;
  // A fresh name every time (channelSeq). supabase.channel(name) hands back an
  // EXISTING channel of that name, and removeChannel only drops one from that
  // list once the server confirms the leave. Re-subscribing under the same name
  // before then (leave the page, come straight back) got the old, closing
  // channel back: its new listeners never fired, and the badge stopped
  // updating until the next visit.
  const channel = supabase
    .channel(`group_messages_${groupId}${key ? `_${key}` : ""}_${++channelSeq}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "group_messages", filter },
      payload => onMessage((payload.new as GroupMessageRow).sender_id, "INSERT"),
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "group_messages", filter },
      payload => onMessage((payload.new as GroupMessageRow).sender_id, "UPDATE"),
    )
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}
