// utils/chatStore.ts
//
// Chat data layer the screens talk to. Since migration 0011 this is a HYBRID:
//   - real connections (contact id = auth uid) → Supabase `messages`/`chat_reads`
//     via lib/chat.ts, so both accounts see the same thread and history survives
//     account switches on this device;
//   - mock-roster people (local non-uuid ids) and signed-out use → the legacy
//     local AsyncStorage blob (one CHATS_KEY map, contactId → messages).
// Cloud reads degrade gracefully offline (local-only view); cloud SENDS throw
// so the UI can tell the user instead of silently keeping a message the other
// side would never receive.

import { getJSON, setJSON, removeKey } from "./storage";
import { loadClients, loadCoaches, loadAssignedPT, loadOtherTrainers } from "./trainerStore";
import {
  getMyUid, isCloudContactId, fetchAllCloudThreads, fetchCloudThread,
  sendCloudMessage, sendCloudBroadcast, fetchCloudReads, markCloudThreadRead,
  deleteCloudMessage, reactToCloudMessage,
} from "../lib/chat";
import {
  CHATS_KEY, CHAT_READS_KEY,
  type ChatMessage, type ChatThreads, type ChatReads, type ChatContact, type QuotedMessage,
} from "../constants/chat";
import type { AccountType } from "../contexts/AccountTypeContext";
import { laterStamp, personMark } from "./readMarks";
import { clearReadMarks, loadReadMarks, noteSeen } from "./readMarkStore";

// ─── contacts (who you can message) ──────────────────────────────────────────

/**
 * Everyone the current account can message, normalised to ChatContact:
 *   - trainer (pt):  their clients + the trainers who coach them
 *   - gym user:      their primary trainer + any other trainers
 * Deduped by id (a person added in two roles shows once).
 *
 * LOCAL roster only — app/trainer/messages.tsx merges live connections on top,
 * which is what surfaces people you're connected to but have no local entry for.
 */
export async function loadChatContacts(accountType: AccountType): Promise<ChatContact[]> {
  const out: ChatContact[] = [];
  if (accountType === "pt") {
    const [clients, coaches] = await Promise.all([loadClients(), loadCoaches()]);
    for (const c of clients) out.push({ id: c.id, name: c.name, initials: c.initials, subtitle: c.note || "Client", photoUri: c.photoUri });
    for (const c of coaches) out.push({ id: c.id, name: c.name, initials: c.initials, subtitle: "Trainer", photoUri: c.photoUri });
  } else {
    const [primary, others] = await Promise.all([loadAssignedPT(), loadOtherTrainers()]);
    if (primary) out.push({ id: primary.id, name: primary.name, initials: primary.initials, subtitle: "Your trainer", photoUri: primary.photoUri });
    for (const tr of others) out.push({ id: tr.id, name: tr.name, initials: tr.initials, subtitle: "Trainer", photoUri: tr.photoUri });
  }
  const seen = new Set<string>();
  return out.filter(c => (seen.has(c.id) ? false : (seen.add(c.id), true)));
}

// ─── local blob (legacy mock threads) ────────────────────────────────────────

/**
 * The local threads map, stripping any legacy demo-seed messages. Earlier
 * builds injected synthetic `seed_*` inbound messages with Date.now()-relative
 * timestamps; we no longer seed, and leftovers from older builds are pruned
 * here on load so the bogus "Today" messages clean themselves up.
 */
async function loadLocalThreads(): Promise<ChatThreads> {
  const all = await getJSON<ChatThreads>(CHATS_KEY, {});
  let changed = false;
  for (const id of Object.keys(all)) {
    const pruned = all[id].filter(m => !m.id.startsWith("seed_"));
    if (pruned.length !== all[id].length) {
      all[id] = pruned;
      changed = true;
    }
  }
  if (changed) await setJSON(CHATS_KEY, all);
  return all;
}

/** Wipe local chat threads + read state. Called on account delete / switch so
 *  one account's conversations don't leak into the next (see clearLocalUserData).
 *  Cloud threads are untouched — they belong to the account, not the device. */
export async function clearChatData(): Promise<void> {
  await Promise.all([removeKey(CHATS_KEY), removeKey(CHAT_READS_KEY), clearReadMarks()]);
}

// ─── threads (merged local + cloud) ──────────────────────────────────────────

const byTime = (a: ChatMessage, b: ChatMessage) =>
  new Date(a.sentAtISO).getTime() - new Date(b.sentAtISO).getTime();

/** Interleave a thread's local (pre-0011 / mock) and cloud messages by time.
 *  The id spaces are disjoint, so no dedupe is needed. */
function mergeThreads(local: ChatMessage[] | undefined, cloud: ChatMessage[]): ChatMessage[] {
  if (!local || local.length === 0) return cloud;
  return [...local, ...cloud].sort(byTime);
}

/** Every conversation, contactId → messages oldest → newest. Cloud threads are
 *  merged in when signed in; offline (or signed out) falls back to local only. */
export async function loadAllThreads(): Promise<ChatThreads> {
  const local = await loadLocalThreads();
  const uid = await getMyUid();
  if (!uid) return local;
  try {
    const cloud = await fetchAllCloudThreads(uid);
    const merged: ChatThreads = { ...local };
    for (const [peer, msgs] of Object.entries(cloud)) merged[peer] = mergeThreads(local[peer], msgs);
    return merged;
  } catch (err) {
    if (__DEV__) console.warn("[avenas] load cloud threads", err);
    return local;
  }
}

/** Messages for one contact, oldest → newest ([] if none). */
export async function loadThread(contactId: string): Promise<ChatMessage[]> {
  const local = (await loadLocalThreads())[contactId] ?? [];
  const uid = await getMyUid();
  if (!uid || !isCloudContactId(contactId)) return local;
  try {
    return mergeThreads(local, await fetchCloudThread(uid, contactId));
  } catch (err) {
    if (__DEV__) console.warn("[avenas] load cloud thread", contactId, err);
    return local;
  }
}

// ─── read receipts (unread badges) ───────────────────────────────────────────

/** contactId → ISO time the thread was last opened ({} if none). Cloud stamps
 *  (which survive account switches) are merged in, and this phone's read marks
 *  (utils/readMarks.ts), read last so one made while the cloud's were on their
 *  way counts; newest stamp wins. */
export async function loadReads(): Promise<ChatReads> {
  const local = await getJSON<ChatReads>(CHAT_READS_KEY, {});
  const uid = await getMyUid();
  let merged: ChatReads = local;
  if (uid) {
    try {
      const cloud = await fetchCloudReads(uid);
      merged = { ...local };
      for (const [peer, iso] of Object.entries(cloud)) {
        const l = merged[peer];
        if (!l || new Date(iso).getTime() > new Date(l).getTime()) merged[peer] = iso;
      }
    } catch (err) {
      if (__DEV__) console.warn("[avenas] load cloud reads", err);
    }
  }
  const marks = await loadReadMarks(uid ?? "");
  const out: ChatReads = { ...merged };
  for (const [key, iso] of Object.entries(marks)) {
    if (!key.startsWith("p:")) continue;
    const peer = key.slice(2);
    const later = laterStamp(out[peer], iso);
    if (later) out[peer] = later;
  }
  return out;
}

/**
 * Mark a thread read as of now — opening a conversation clears its unread badge
 * in the messages list. A later inbound message (sentAtISO after this stamp)
 * would surface as unread again. The cloud stamp is best-effort: a failure only
 * costs badge accuracy on the next device, never blocks the UI.
 *
 * `seenUpToISO` is the newest message on screen: it marks the thread seen on
 * this phone first (utils/readMarks.ts), which clears every badge kept from
 * before at once, the Messages button's, the Trainer tab's, the list's; and it
 * is the server's stamp, so the other side's "Seen" (0075) goes by what was on
 * screen, never this phone's clock.
 */
export async function markThreadRead(contactId: string, seenUpToISO?: string): Promise<void> {
  const uid = await getMyUid();
  await noteSeen(uid ?? "", personMark(contactId), seenUpToISO);
  const local = await getJSON<ChatReads>(CHAT_READS_KEY, {});
  local[contactId] = new Date().toISOString();
  await setJSON(CHAT_READS_KEY, local);
  if (uid && isCloudContactId(contactId)) {
    markCloudThreadRead(uid, contactId, seenUpToISO).catch(err => {
      if (__DEV__) console.warn("[avenas] mark cloud read", contactId, err);
    });
  }
}

/**
 * Number of inbound messages newer than the thread's read stamp. Opening the
 * thread (markThreadRead) advances the stamp to now, so this drops to 0 — which
 * is what makes the unread badge disappear once messages are read. With no read
 * stamp yet, every inbound message counts.
 */
export function countUnreadInThread(msgs: Pick<ChatMessage, "mine" | "sentAtISO" | "deleted">[], lastReadISO?: string): number {
  const readMs = lastReadISO ? new Date(lastReadISO).getTime() : 0;
  let n = 0;
  for (const m of msgs) {
    if (m.mine) continue;
    // A deleted message is nothing to read: a badge for it would open onto
    // "Message deleted".
    if (m.deleted) continue;
    if (new Date(m.sentAtISO).getTime() > readMs) n++;
  }
  return n;
}

/**
 * The one-line preview of a thread's last message, for the conversations list
 * (1:1 rows and group rows alike, so the two read the same). A deleted message
 * says so rather than showing an empty line — or its old text, which it no
 * longer has.
 */
export function previewText(last: Pick<ChatMessage, "mine" | "text" | "deleted"> | undefined): string {
  if (!last) return "Tap to start the conversation";
  if (last.deleted) return last.mine ? "You deleted a message" : "Message deleted";
  return last.mine ? `You: ${last.text}` : last.text;
}

// ─── sending ─────────────────────────────────────────────────────────────────

// Collision-proof even within the same millisecond (broadcast loops).
function newId(suffix = ""): string {
  return `chat_${Date.now()}_${Math.floor(Math.random() * 1e6)}${suffix}`;
}

async function appendLocalMessages(contactIds: string[], text: string, replyTo?: QuotedMessage): Promise<ChatMessage[]> {
  const all = await getJSON<ChatThreads>(CHATS_KEY, {});
  const now = new Date().toISOString();
  const body = text.trim();
  const msgs = contactIds.map((cid, i) => {
    const msg: ChatMessage = {
      id: newId(contactIds.length > 1 ? `_${i}` : ""), mine: true, text: body, sentAtISO: now,
      ...(replyTo ? { replyTo } : {}),
    };
    all[cid] = [...(all[cid] ?? []), msg];
    return msg;
  });
  await setJSON(CHATS_KEY, all);
  return msgs;
}

/** Send one message, a reply to `replyTo` when given (0072, the message as
 *  quoted, which the returned message carries); returns the stored message.
 *  Real connections go through the backend and THROW on failure (the screen
 *  alerts and restores the draft); mock contacts append to the local blob as
 *  before. */
export async function appendMessage(contactId: string, text: string, replyTo?: QuotedMessage): Promise<ChatMessage> {
  const uid = await getMyUid();
  if (uid && isCloudContactId(contactId)) {
    const msg = await sendCloudMessage(uid, contactId, text.trim(), replyTo?.id);
    return replyTo ? { ...msg, replyTo } : msg;
  }
  const [msg] = await appendLocalMessages([contactId], text, replyTo);
  return msg;
}

/** Whether a 1:1 thread's messages take reactions (0072): a real connection's,
 *  on the server. A mock contact's local thread has nowhere to keep them. */
export function canReactIn(contactId: string): boolean {
  return isCloudContactId(contactId);
}

/** Put my reaction on a message in a 1:1 thread, or take it off (null).
 *  Returns its reactions as they now stand; THROWS when it didn't happen, so
 *  the screen can put back what it showed. */
export async function reactToMessage(contactId: string, messageId: string, emoji: string | null): Promise<Record<string, string>> {
  if (!canReactIn(contactId) || !isCloudContactId(messageId)) throw new Error("react: not a real conversation");
  return reactToCloudMessage(messageId, emoji);
}

/**
 * Delete a message I sent in a 1:1 thread. It stays in the thread as "Message
 * deleted" on both sides; the words are gone. A real connection's message is
 * deleted on the server (migration 0031) and THROWS if that fails, so the
 * screen can put it back rather than show a deletion that didn't happen. A
 * mock contact's message is blanked in the local blob the same way.
 */
export async function deleteMessage(contactId: string, messageId: string): Promise<void> {
  const uid = await getMyUid();
  if (uid && isCloudContactId(contactId) && isCloudContactId(messageId)) {
    await deleteCloudMessage(messageId);
    return;
  }
  const all = await getJSON<ChatThreads>(CHATS_KEY, {});
  const thread = all[contactId];
  if (!thread) return;
  all[contactId] = thread.map(m => (m.id === messageId && m.mine ? { ...m, text: "", deleted: true } : m));
  await setJSON(CHATS_KEY, all);
}

/**
 * Broadcast one message to several contacts' individual threads (a separate
 * entry per thread). Mirrors the "send a program to multiple people" flow in
 * PTHome — it's not a group chat, each conversation stays 1:1. Real connections
 * go in one backend insert (throws on failure); mock contacts stay local.
 */
export async function broadcastMessage(contactIds: string[], text: string): Promise<void> {
  const uid = await getMyUid();
  const cloudIds = uid ? contactIds.filter(isCloudContactId) : [];
  const localIds = contactIds.filter(id => !cloudIds.includes(id));
  if (localIds.length > 0) await appendLocalMessages(localIds, text);
  if (uid && cloudIds.length > 0) await sendCloudBroadcast(uid, cloudIds, text.trim());
}
