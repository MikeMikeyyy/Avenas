// Client wrappers for real account-to-account chat (migration 0011). Messages
// between connected accounts live in Supabase keyed by auth uid, so both sides
// of an accepted connection read the same thread and history survives
// sign-out / account switches on this device. RN-only (imports the Supabase
// client).
//
// utils/chatStore.ts is the store the screens talk to — it routes each contact
// here when the id is an auth uid (real connection) and to the legacy local
// blob otherwise (mock roster people, offline).

import { supabase } from "./supabase";
import type { MessageRow, ChatReadRow } from "./database.types";
import type { ChatMessage, ChatThreads, ChatReads, MessageAttachment, ProgramAttachment } from "../constants/chat";
import type { NewShareRow } from "./shares";
import { sendProgramMessage } from "./chatPrograms";
import { quoteOf } from "../utils/chatMessages";
import { attachmentOf } from "../utils/chatPrograms";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when a contact id is an auth uid (real connection) rather than a
 *  locally-generated mock-roster id. */
export function isCloudContactId(id: string): boolean {
  return UUID_RE.test(id);
}

/** Current session's user id, or null when signed out. Local read — no network. */
export async function getMyUid(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user?.id ?? null;
}

const toChatMessage = (r: MessageRow, uid: string): ChatMessage => ({
  id: r.id,
  mine: r.sender_id === uid,
  // The server blanks a deleted body; this is belt and braces for a row read
  // mid-way, so a deleted message can never render its old text.
  text: r.deleted_at ? "" : r.body,
  sentAtISO: r.created_at,
  deleted: !!r.deleted_at,
  // A deleted message has none (0072 empties them with its words).
  reactions: r.deleted_at ? {} : r.reactions ?? {},
  // Nor a card (0073).
  attachment: r.deleted_at ? undefined : attachmentOf(r.attachment),
});

/** The most quotes read in one go, for replies to messages the thread's own
 *  read didn't reach. */
const QUOTE_READ_MAX = 100;

/**
 * A thread's rows as messages, each reply with the message it answers
 * (0072). That message is nearly always in the same read; one older than it
 * (past the API's 1000 rows) is read on its own. A quote that can't be read
 * is left off, and the reply shows as a plain message.
 */
async function withQuotes(uid: string, rows: MessageRow[]): Promise<ChatMessage[]> {
  const byId = new Map(rows.map(r => [r.id, r]));
  const missing = [...new Set(rows.map(r => r.reply_to).filter((id): id is string => !!id && !byId.has(id)))]
    .slice(0, QUOTE_READ_MAX);
  if (missing.length > 0) {
    const { data, error } = await supabase.from("messages").select("*").in("id", missing);
    if (error) {
      if (__DEV__) console.warn("[avenas] load quoted messages", error.message);
    } else {
      for (const r of (data as MessageRow[] | null) ?? []) byId.set(r.id, r);
    }
  }
  return rows.map(r => {
    const m = toChatMessage(r, uid);
    const quoted = r.reply_to ? byId.get(r.reply_to) : undefined;
    return quoted ? { ...m, replyTo: quoteOf(toChatMessage(quoted, uid)) } : m;
  });
}

/** All of my cloud messages grouped per peer, oldest → newest per thread.
 *  Fetched newest first and reversed: the API caps a read at 1000 rows, and
 *  oldest-first meant that past that the rows dropped were the NEWEST — the
 *  ones the conversation previews and unread badges are built from. */
export async function fetchAllCloudThreads(uid: string): Promise<ChatThreads> {
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .or(`sender_id.eq.${uid},recipient_id.eq.${uid}`)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`load messages: ${error.message}`);
  const out: ChatThreads = {};
  for (const r of (data as MessageRow[] | null) ?? []) {
    const peer = r.sender_id === uid ? r.recipient_id : r.sender_id;
    (out[peer] ??= []).push(toChatMessage(r, uid));
  }
  for (const peer of Object.keys(out)) out[peer].reverse(); // → oldest → newest
  return out;
}

/** One conversation with `otherId`, oldest → newest. Newest first then
 *  reversed, for the same row cap: a long thread keeps its latest messages. */
export async function fetchCloudThread(uid: string, otherId: string): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .or(`and(sender_id.eq.${uid},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${uid})`)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`load thread: ${error.message}`);
  return (await withQuotes(uid, (data as MessageRow[] | null) ?? [])).reverse();
}

/** Insert one message, a reply to `replyToId` when given (0072); returns the
 *  stored row mapped for the UI (its quote is the caller's to add). Throws
 *  when the insert is rejected (offline, or no accepted connection — e.g.
 *  blocked). */
export async function sendCloudMessage(
  uid: string,
  otherId: string,
  body: string,
  replyToId?: string,
  /** A photo or video it carries (0074), its files already uploaded. */
  attachment?: MessageAttachment,
): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from("messages")
    // reply_to only on a reply, and attachment only with one, so a plain
    // message still sends to a server without 0072 or 0073.
    .insert({
      sender_id: uid, recipient_id: otherId, body,
      ...(replyToId ? { reply_to: replyToId } : {}),
      ...(attachment ? { attachment } : {}),
    })
    .select()
    .single();
  if (error) throw new Error(`send message: ${error.message}`);
  return toChatMessage(data as MessageRow, uid);
}

/** One bulk insert for a broadcast — a separate 1:1 message per recipient,
 *  mirroring broadcastMessage's "not a group chat" semantics. */
export async function sendCloudBroadcast(uid: string, otherIds: string[], body: string): Promise<void> {
  if (otherIds.length === 0) return;
  const { error } = await supabase
    .from("messages")
    .insert(otherIds.map(recipient_id => ({ sender_id: uid, recipient_id, body })));
  if (error) throw new Error(`send broadcast: ${error.message}`);
}

/** Delete a message I sent (migration 0031): the server blanks its text and
 *  marks it deleted, and both sides then show "Message deleted" in its place.
 *  Throws when it didn't happen (offline, or not my message). */
export async function deleteCloudMessage(messageId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_message", { p_message_id: messageId });
  if (error) throw new Error(`delete message: ${error.message}`);
}

/** Send `otherId` a program in our chat (0073): the send's rows and its
 *  message together (lib/chatPrograms.ts). Returns the message for the
 *  thread. Throws when it didn't happen, and then none of it did. */
export async function sendCloudProgramMessage(
  uid: string,
  otherId: string,
  rows: NewShareRow[],
  attachment: ProgramAttachment,
): Promise<ChatMessage> {
  const { message } = await sendProgramMessage({ peerId: otherId }, rows, attachment);
  return toChatMessage(message as MessageRow, uid);
}

/** Put my reaction on a message in a chat with one person, or take it off
 *  (null), through react_to_message (0072), which also tells its author.
 *  Returns its reactions as they now stand. Throws when it didn't happen. */
export async function reactToCloudMessage(messageId: string, emoji: string | null): Promise<Record<string, string>> {
  const { data, error } = await supabase.rpc("react_to_message", { p_message_id: messageId, p_emoji: emoji });
  if (error) throw new Error(`react to message: ${error.message}`);
  return (data as Record<string, string> | null) ?? {};
}

/** peer_id → last_read_at for my account ({} when none). */
export async function fetchCloudReads(uid: string): Promise<ChatReads> {
  const { data, error } = await supabase
    .from("chat_reads")
    .select("*")
    .eq("user_id", uid);
  if (error) throw new Error(`load chat reads: ${error.message}`);
  const out: ChatReads = {};
  for (const r of (data as ChatReadRow[] | null) ?? []) out[r.peer_id] = r.last_read_at;
  return out;
}

/**
 * Stamp a thread read (upsert on (user, peer)). Pass `upToISO`, the newest
 * message on screen: a SERVER time, the clock its created_at is on, so the
 * other side's "Seen" (0075) means exactly "read up to here" and isn't moved by
 * this phone's clock (one running fast showed a message sent after the read as
 * seen; one running slow held "Seen" back). Falls back to now for an empty
 * thread, and older builds always stamped now.
 */
export async function markCloudThreadRead(uid: string, peerId: string, upToISO?: string): Promise<void> {
  const { error } = await supabase
    .from("chat_reads")
    .upsert({ user_id: uid, peer_id: peerId, last_read_at: upToISO ?? new Date().toISOString() });
  if (error) throw new Error(`mark thread read: ${error.message}`);
}

/**
 * How far `peerId` has read our thread (their chat_reads row for it, 0075):
 * what "Seen" under my last message goes by. Null when they never have, we're
 * no longer connected, or the server can't be asked (no "Seen" then, never an
 * error: it's a nicety).
 */
export async function fetchPeerRead(uid: string, peerId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("chat_reads")
    .select("last_read_at")
    .eq("user_id", peerId)
    .eq("peer_id", uid)
    .maybeSingle();
  if (error) {
    if (__DEV__) console.warn("[avenas] load peer read", peerId, error.message);
    return null;
  }
  return (data as Pick<ChatReadRow, "last_read_at"> | null)?.last_read_at ?? null;
}

/** Makes every peer-read channel name unique; see subscribeToInbound. */
let peerReadSeq = 0;

/** Live: `peerId` reading our thread, with how far (0075), so "Seen" appears
 *  while the chat is open. Only their stamp of a thread with me reaches here
 *  (the policy). Returns an unsubscribe. */
export function subscribeToPeerRead(uid: string, peerId: string, onRead: (lastReadISO: string) => void): () => void {
  const handle = (row: ChatReadRow) => {
    if (row.peer_id === uid && row.last_read_at) onRead(row.last_read_at);
  };
  const filter = `user_id=eq.${peerId}`;
  const channel = supabase
    .channel(`peer_read_${uid}_${peerId}_${++peerReadSeq}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_reads", filter }, payload => handle(payload.new as ChatReadRow))
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_reads", filter }, payload => handle(payload.new as ChatReadRow))
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/** Makes every inbound channel name unique; see subscribeToInbound. */
let inboundSeq = 0;

/** Live changes to my conversations, with the other person's id: every INSERT
 *  addressed to me (Postgres Changes respects the RLS select policy), and
 *  every UPDATE to a message either of us sent, which is a deletion (0031) or
 *  a reaction (0072), so an open thread shows either the moment it happens on
 *  the other phone. Returns an unsubscribe. The open thread uses this to
 *  refresh without waiting for a refocus; delivery still works without it via
 *  the focus-effect reloads. */
export function subscribeToInbound(uid: string, onInbound: (peerId: string) => void): () => void {
  const toMe = `recipient_id=eq.${uid}`;
  const fromMe = `sender_id=eq.${uid}`;
  // Unique per call: supabase.channel(name) returns an existing channel of the
  // same name, including one still closing from the last visit, whose new
  // listeners then never fire. See lib/groups.ts:subscribeToGroup.
  const channel = supabase
    .channel(`inbound_messages_${uid}_${++inboundSeq}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages", filter: toMe },
      payload => onInbound((payload.new as MessageRow).sender_id),
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "messages", filter: toMe },
      payload => onInbound((payload.new as MessageRow).sender_id),
    )
    // A reaction on one of mine: theirs, or mine from my other phone.
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "messages", filter: fromMe },
      payload => onInbound((payload.new as MessageRow).recipient_id),
    )
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}
