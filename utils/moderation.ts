// utils/moderation.ts
//
// Client-side moderation for the Trainer hub's user-generated content, built to
// satisfy Apple Guideline 1.2 (Safety — UGC): block abusive users, report
// objectionable content/people, and filter reported messages out of every
// thread. Blocking and hiding take effect immediately and persist locally;
// blocks are also recorded server-side (migration 0040, see `blockUser`).
//
// Reports are REAL server-side (migration 0014): every report against a real
// account is delivered to the reports table for operator review. The on-device
// log is kept as the offline fallback (entries that couldn't reach the server
// are marked pendingSync and retried on the next report) and as the only store
// for mock/local contacts, which have no real account to moderate.

import { getJSON, setJSON, removeKey } from "./storage";
import { insertReportRow } from "../lib/reports";
import { getMyUid, isCloudContactId } from "../lib/chat";
import { deleteForMeOnServer, fetchMessageHides, hideMessagesOnServer, undoDeleteForMeOnServer } from "../lib/hiddenMessages";
import { wordsOf, type BoardPost } from "./groupBoard";
import { hidesToSend, listChanged, mergeHides, type MessageHides, type ServerHide } from "./messageHides";
import { deleteBlock, fetchMyBlocks, insertBlock, type ServerBlock } from "../lib/blocks";
import {
  loadClients, saveClients,
  loadCoaches, removeCoach,
  loadAssignedPT, saveAssignedPT,
  removeOtherTrainer,
  makeInitials,
} from "./trainerStore";
import {
  BLOCKED_USERS_KEY, REPORTS_KEY, HIDDEN_MESSAGES_KEY, DELETED_FOR_ME_KEY,
  type BlockedUser, type Report, type ReportReason,
} from "../constants/chat";
import { disconnectByOtherId } from "../lib/connections";
import type { AccountType } from "../contexts/AccountTypeContext";

function newId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

// ─── blocking ─────────────────────────────────────────────────────────────────

export async function loadBlocked(): Promise<BlockedUser[]> {
  return getJSON<BlockedUser[]>(BLOCKED_USERS_KEY, []);
}

/** Wipe local block list / reports / hidden messages on account delete / switch.
 *  What each account agreed to stays (utils/agreements.ts): each account's is
 *  its own entry, so the next account here has none and is asked. One agreement
 *  for the whole phone, kept here on purpose, let a second account in without
 *  ever seeing the guidelines. */
export async function clearModerationData(): Promise<void> {
  await Promise.all([
    removeKey(BLOCKED_USERS_KEY),
    removeKey(REPORTS_KEY),
    removeKey(HIDDEN_MESSAGES_KEY),
    removeKey(DELETED_FOR_ME_KEY),
  ]);
}

/** Set of blocked ids — handy for filtering the conversation list. */
export async function loadBlockedIds(): Promise<Set<string>> {
  return new Set((await loadBlocked()).map(b => b.id));
}

// Blocks live in two places (migration 0040): this phone's list, which is what
// hides people here, and the server's, which severs, takes them out of the
// blocker's own groups, silences their notifications and carries the block to
// the blocker's other devices. Block, unblock and sync each read the list, talk
// to the server and write it back, so they run one at a time: a sync that
// fetched just before a block landed would otherwise read it as "lifted on
// another device" and drop it.
let blockChain: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const run = blockChain.then(fn, fn);
  blockChain = run.catch(() => {});
  return run;
}

async function markOnServer(ids: Set<string>): Promise<void> {
  if (ids.size === 0) return;
  const list = await loadBlocked();
  await setJSON(BLOCKED_USERS_KEY, list.map(b => (ids.has(b.id) && !b.onServer ? { ...b, onServer: true } : b)));
}

/** Block on this phone at once, then tell the server. Returns whether the
 *  server has it; when it doesn't (offline), the block still holds here and
 *  `syncBlocks` sends it later. A local contact has no account, so there's
 *  nothing to send and that counts as done. */
export function blockUser(user: { id: string; name: string; initials: string }): Promise<boolean> {
  return oneAtATime(async () => {
    const list = await loadBlocked();
    if (!list.some(b => b.id === user.id)) {
      await setJSON(BLOCKED_USERS_KEY, [
        { id: user.id, name: user.name, initials: user.initials, blockedAtISO: new Date().toISOString() },
        ...list,
      ]);
    }
    if (!isCloudContactId(user.id)) return true;
    try {
      await insertBlock(user.id, user.name);
    } catch (e) {
      if (__DEV__) console.warn("[avenas] record block", e);
      return false;
    }
    await markOnServer(new Set([user.id]));
    return true;
  });
}

/** Lift a block. The server goes first and a failure throws, with the block
 *  still in place: lifted here but not there, the next sync would read the
 *  server's row as a block from another device and put it straight back. */
export function unblockUser(id: string): Promise<void> {
  return oneAtATime(async () => {
    if (isCloudContactId(id)) await deleteBlock(id);
    const list = await loadBlocked();
    await setJSON(BLOCKED_USERS_KEY, list.filter(b => b.id !== id));
  });
}

/**
 * Bring this phone's blocks and the server's into line. Run after startup and
 * on coming back online (hooks/useTrainerHubPrefetch.ts):
 *   - a block the server hasn't heard of (made offline, or before 0040) is sent,
 *     which is also when it severs and leaves the blocker's groups;
 *   - a block the server has and this phone doesn't (made on another device)
 *     is added;
 *   - a block this phone knows the server HAD, and the server no longer has,
 *     was lifted on another device, and goes.
 * Nothing changes when the server can't be asked, and local contacts (no
 * account) are never touched.
 */
export function syncBlocks(): Promise<void> {
  return oneAtATime(async () => {
    let server: ServerBlock[];
    try {
      server = await fetchMyBlocks();
    } catch (e) {
      if (__DEV__) console.warn("[avenas] sync blocks", e);
      return;
    }
    const onServer = new Map(server.map(b => [b.id, b]));
    const local = await loadBlocked();

    const sent = new Set<string>();
    for (const b of local) {
      if (!isCloudContactId(b.id) || b.onServer || onServer.has(b.id)) continue;
      try {
        await insertBlock(b.id, b.name);
        sent.add(b.id);
      } catch (e) {
        // Waits for the next sync. Not a break: one the server refuses (their
        // account is gone) mustn't hold up the rest.
        if (__DEV__) console.warn("[avenas] send block", b.id, e);
      }
    }

    const liftedElsewhere = (b: BlockedUser) => b.onServer && isCloudContactId(b.id) && !onServer.has(b.id);
    const known = new Set(local.map(b => b.id));
    const next: BlockedUser[] = [
      ...local
        .filter(b => !liftedElsewhere(b))
        .map(b => (!b.onServer && (onServer.has(b.id) || sent.has(b.id)) ? { ...b, onServer: true } : b)),
      ...server
        .filter(s => !known.has(s.id))
        .map(s => {
          const name = s.name || "User";
          return { id: s.id, name, initials: makeInitials(name), blockedAtISO: s.blockedAtISO, onServer: true };
        }),
    ];
    await setJSON(BLOCKED_USERS_KEY, next);
  });
}

/**
 * Block a person everywhere, in one call. This is the entry point every "Block"
 * button should use (chat, Connect, etc.) so blocking is consistent no matter
 * where it's triggered:
 *   1. record the block locally (so they can't be silently re-added), and on
 *      the server (0040), which also takes them out of every group I OWN and
 *      stops their notifications reaching me,
 *   2. drop any local trainer-hub link (clients / coaches / assigned trainer),
 *   3. sever the live account-to-account connection server-side.
 *
 * Returns `{ severed, recorded }` so callers can tell the user when the
 * server-side steps couldn't run (offline / signed out). The local block always
 * succeeds; the surrounding UI (rosters, lists, the chat-thread guard) filters
 * the blocked contact out on the next focus regardless. `recorded: false` means
 * the server hasn't got the block yet: `syncBlocks` sends it when the phone is
 * back online, and the sever and the group removal happen then.
 */
export async function blockContact(
  contact: { id: string; name: string; initials: string },
  accountType: AccountType,
): Promise<{ severed: boolean; recorded: boolean }> {
  const recorded = await blockUser(contact);
  // unaddContact does both the local roster cleanup and the server-side
  // disconnect; the local block above keeps them filtered out of every list
  // even when the sever couldn't run (offline), unlike a plain un-add. A
  // recorded block has severed already (0040's trigger), so that counts.
  const { severed } = await unaddContact(contact.id, accountType);
  return { severed: severed || recorded, recorded };
}

// ─── reporting ─────────────────────────────────────────────────────────────────

export async function loadReports(): Promise<Report[]> {
  return getJSON<Report[]>(REPORTS_KEY, []);
}

/** Report a person: logged on-device, and delivered to the server when they're
 *  a real account. */
export async function reportUser(
  contact: { id: string; name: string },
  reason: ReportReason,
): Promise<void> {
  await appendReport({
    id: newId("report"),
    kind: "user",
    contactId: contact.id,
    contactName: contact.name,
    reason,
    createdAtISO: new Date().toISOString(),
  });
}

/**
 * Report someone's display name and/or profile photo.
 *
 * Distinct from reportUser because the evidence is perishable: `name` and
 * `avatar_url` are live profile fields the reported account can change the
 * instant they're reported, so what the reporter saw is snapshotted into the
 * report itself (migration 0018). Without that, an operator reviewing an
 * "inappropriate photo" report a day later just sees whatever is there now.
 */
export async function reportProfile(
  contact: { id: string; name: string; photoUri?: string },
  reason: ReportReason,
): Promise<void> {
  await appendReport({
    id: newId("report"),
    kind: "profile",
    contactId: contact.id,
    contactName: contact.name,
    reason,
    reportedName: contact.name,
    reportedAvatarUrl: contact.photoUri,
    createdAtISO: new Date().toISOString(),
  });
}

/**
 * The entry point every "report this person" button should use. Files a
 * 'profile' report (with the perishable name/photo snapshot) when that's what
 * the reporter picked, and a plain 'user' report otherwise — so an operator can
 * tell from `kind` alone whether to review the profile or the conversation.
 */
export async function reportPerson(
  contact: { id: string; name: string; photoUri?: string },
  reason: ReportReason,
): Promise<void> {
  if (reason === "Inappropriate name or photo") return reportProfile(contact, reason);
  return reportUser(contact, reason);
}

/** Report a single message (and hide it everywhere). Delivered server-side for
 *  real accounts, like reportUser. */
export async function reportMessage(
  contact: { id: string; name: string },
  message: { id: string; text: string },
  reason: ReportReason,
): Promise<void> {
  await appendReport({
    id: newId("report"),
    kind: "message",
    contactId: contact.id,
    contactName: contact.name,
    reason,
    messageId: message.id,
    messageText: message.text,
    createdAtISO: new Date().toISOString(),
  });
  await hideMessage(message.id);
}

/** Report a post or a poll on a group's board (0081), with what it said, so a
 *  delete doesn't take the words with it. It stays on the board: it's the
 *  group's, and blocking whoever wrote it takes their posts off mine (0040). */
export async function reportPost(post: BoardPost, reason: ReportReason): Promise<void> {
  await appendReport({
    id: newId("report"),
    kind: "post",
    contactId: post.author.id,
    contactName: post.author.name,
    reason,
    messageId: post.id,
    messageText: wordsOf(post),
    createdAtISO: new Date().toISOString(),
  });
}

async function appendReport(report: Report): Promise<void> {
  // Real account → deliver to the operator (migration 0014); a failed delivery
  // (offline) marks the local entry for retry. Mock contacts stay local-only.
  let pendingSync = false;
  if (isCloudContactId(report.contactId)) {
    try {
      await insertReportRow(report);
    } catch (e) {
      if (__DEV__) console.warn("[avenas] report sync", e);
      pendingSync = true;
    }
  }
  const list = await loadReports();
  await setJSON(REPORTS_KEY, [{ ...report, ...(pendingSync ? { pendingSync } : {}) }, ...list]);
  // Piggyback: whenever a report goes through, retry any queued ones.
  if (!pendingSync) void flushPendingReports();
}

/** Retry delivery of reports filed while offline. Safe to call any time. */
export async function flushPendingReports(): Promise<void> {
  const list = await loadReports();
  const pending = list.filter(r => r.pendingSync);
  if (pending.length === 0) return;
  const delivered = new Set<string>();
  for (const r of pending) {
    try {
      await insertReportRow(r);
      delivered.add(r.id);
    } catch {
      break; // still offline — keep the rest queued
    }
  }
  if (delivered.size > 0) {
    await setJSON(
      REPORTS_KEY,
      (await loadReports()).map(r => delivered.has(r.id) ? { ...r, pendingSync: undefined } : r),
    );
  }
}

// ─── hidden messages (reported, and deleted for me) ──────────────────────────
//
// Two places since 0072, as blocks are: this phone's lists, which are what a
// thread and a preview go by as they load (offline too), and the account's on
// the server (hidden_messages), which carries them to the account's other
// phones and back after signing out (sign-out empties this phone's,
// clearModerationData). Two lists since 0078 (utils/messageHides.ts): hidden
// for good (a report), and deleted for me (each in its place as "Message
// deleted for you", with Undo). syncHiddenMessages merges this phone's and the
// server's as the chats load. Everything here runs one at a time, a delete and
// an Undo with their server calls, so an Undo tapped while its delete is still
// on its way lands after it, and a hide landing mid-sync isn't written away.

let hiddenChain: Promise<unknown> = Promise.resolve();
function hiddenOneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const run = hiddenChain.then(fn, fn);
  hiddenChain = run.catch(() => {});
  return run;
}

async function readHides(): Promise<MessageHides> {
  const [hidden, deletedForMe] = await Promise.all([
    getJSON<string[]>(HIDDEN_MESSAGES_KEY, []),
    getJSON<string[]>(DELETED_FOR_ME_KEY, []),
  ]);
  return { hidden, deletedForMe };
}

/** Every message this account doesn't see as sent, hidden or deleted for it:
 *  what a preview and an unread count leave out. Local: no network. */
export async function loadHiddenMessageIds(): Promise<Set<string>> {
  const { hidden, deletedForMe } = await readHides();
  return new Set([...hidden, ...deletedForMe]);
}

/** The two lists apart, for a thread: the hidden ones aren't drawn, and each
 *  deleted for me is drawn as such, with Undo. Local: no network. */
export async function loadMessageHides(): Promise<{ hidden: Set<string>; deletedForMe: Set<string> }> {
  const { hidden, deletedForMe } = await readHides();
  return { hidden: new Set(hidden), deletedForMe: new Set(deletedForMe) };
}

/** Hide a reported message: here at once (out of the deleted list too, as a
 *  report always hides), and for the account as soon as the server can be
 *  reached (a report filed offline still hides it here, and the next sync
 *  carries it there). */
export async function hideMessage(messageId: string): Promise<void> {
  await hiddenOneAtATime(async () => {
    const { hidden, deletedForMe } = await readHides();
    if (!hidden.includes(messageId)) await setJSON(HIDDEN_MESSAGES_KEY, [...hidden, messageId]);
    if (deletedForMe.includes(messageId)) await setJSON(DELETED_FOR_ME_KEY, deletedForMe.filter(id => id !== messageId));
  });
  if (!isCloudContactId(messageId)) return;
  hideMessagesOnServer([messageId]).catch(err => {
    if (__DEV__) console.warn("[avenas] hide reported message", err);
  });
}

/**
 * Delete for you (0072, several at once and undoable since 0078): the messages
 * stay in this account's chats as "Message deleted for you", on every phone
 * it's signed in on; nobody else's changes. On the server first, and THROWS
 * when that fails, so the screen can put them back rather than show a deletion
 * the account's other phones never hear of. Returns the ids now deleted for
 * me: one the server wouldn't take (since removed, or reported) is left out. A
 * mock contact's local message has no server: this phone alone.
 */
export function deleteForMe(messageIds: string[]): Promise<string[]> {
  return hiddenOneAtATime(async () => {
    const cloud = messageIds.filter(isCloudContactId);
    const held = cloud.length > 0 ? await deleteForMeOnServer(cloud) : [];
    const done = [...messageIds.filter(id => !isCloudContactId(id)), ...held];
    const list = await getJSON<string[]>(DELETED_FOR_ME_KEY, []);
    const next = [...new Set([...list, ...done])];
    if (listChanged(list, next)) await setJSON(DELETED_FOR_ME_KEY, next);
    return done;
  });
}

/**
 * Undo Delete for you (0078): the messages are back as they were sent, on
 * every phone. On the server first, and THROWS when that fails (the screen
 * puts "Message deleted for you" back). Returns the ids this account now sees:
 * a reported one stays hidden and is left out.
 */
export function undoDeleteForMe(messageIds: string[]): Promise<string[]> {
  return hiddenOneAtATime(async () => {
    const cloud = messageIds.filter(isCloudContactId);
    const shown = cloud.length > 0 ? await undoDeleteForMeOnServer(cloud) : [];
    const back = new Set([...messageIds.filter(id => !isCloudContactId(id)), ...shown]);
    const list = await getJSON<string[]>(DELETED_FOR_ME_KEY, []);
    const next = list.filter(id => !back.has(id));
    if (listChanged(list, next)) await setJSON(DELETED_FOR_ME_KEY, next);
    return [...back];
  });
}

/**
 * This phone's lists and the account's, merged (utils/messageHides.ts): what
 * another phone hid, deleted or undid comes here, and a report hidden here
 * while offline (or before 0072) goes there. Ids the server won't take (a
 * message since removed, a group left) are let go. Returns every id now hidden
 * or deleted for me, as loadHiddenMessageIds does; this phone's alone when the
 * server can't be reached, signed out, or before 0078 is applied.
 */
export function syncHiddenMessages(): Promise<Set<string>> {
  return hiddenOneAtATime(async () => {
    const local = await readHides();
    const all = (h: MessageHides) => new Set([...h.hidden, ...h.deletedForMe]);
    if (!(await getMyUid())) return all(local);
    let server: ServerHide[];
    try {
      server = await fetchMessageHides();
    } catch (err) {
      if (__DEV__) console.warn("[avenas] load hidden messages", err);
      return all(local);
    }
    const toSend = hidesToSend(local.hidden, server, isCloudContactId);
    // Kept as they are when they can't be sent now: the next sync tries again.
    let kept = new Set(toSend);
    if (toSend.length > 0) {
      try {
        kept = new Set(await hideMessagesOnServer(toSend));
      } catch (err) {
        if (__DEV__) console.warn("[avenas] send hidden messages", err);
      }
    }
    const next = mergeHides(local, server, kept, isCloudContactId);
    if (listChanged(local.hidden, next.hidden)) await setJSON(HIDDEN_MESSAGES_KEY, next.hidden);
    if (listChanged(local.deletedForMe, next.deletedForMe)) await setJSON(DELETED_FOR_ME_KEY, next.deletedForMe);
    return all(next);
  });
}

// ─── un-add (remove the connection) ──────────────────────────────────────────

/**
 * Remove a person from the current account's connections, wherever they live:
 *   - local roster: trainer (pt) → drop from clients and/or coaches;
 *     gym user → clear as primary trainer and/or remove from other trainers
 *   - server: delete the live account-to-account connections row
 * Idempotent — safe to call for an id that isn't actually connected.
 *
 * The server step is what actually removes a REAL connection: the trainer-hub
 * rosters re-merge accepted connections from getMyConnections() on every focus,
 * so a local-only removal silently reappears. Returns `{ severed }` — `false`
 * means the server couldn't be reached (offline / signed out) and the
 * connection is still up; callers should tell the user to retry, because
 * (unlike blockContact) nothing filters the person out in the meantime.
 */
export async function unaddContact(contactId: string, accountType: AccountType): Promise<{ severed: boolean }> {
  if (accountType === "pt") {
    const clients = await loadClients();
    const nextClients = clients.filter(c => c.id !== contactId);
    if (nextClients.length !== clients.length) await saveClients(nextClients);
    if ((await loadCoaches()).some(c => c.id === contactId)) await removeCoach(contactId);
  } else {
    const primary = await loadAssignedPT();
    if (primary?.id === contactId) await saveAssignedPT(null);
    await removeOtherTrainer(contactId);
  }
  try {
    await disconnectByOtherId(contactId);
    return { severed: true };
  } catch (e) {
    if (__DEV__) console.warn("[avenas] unaddContact disconnect", contactId, e);
    return { severed: false };
  }
}
