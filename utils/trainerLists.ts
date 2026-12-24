// utils/trainerLists.ts
//
// How a trainer's Trainer tab orders and counts its lists, and how its Programs
// page (app/trainer/programs.tsx) groups what's been sent and received:
//
//   * the roster: starred first, then whoever was active most recently;
//   * a group's members: the owner, then trainers, then the rest;
//   * what's been sent, one entry per send ("a batch": one program sent at one
//     moment, to one person, several, or a group);
//   * what's been sent to them for review, 1:1 and from groups they coach,
//     newest first, and where each stands;
//   * programs sent to them (TO ACCEPT, ADDED);
//   * the Programs card's three numbers: new programs, reviews waiting,
//     programs sent;
//   * the rows a send writes, for whatever the send sheet picked.
//
// And the same for a gym user's Trainer tab (components/trainer/MyPTHome.tsx):
// what its Programs and Sent for Review pages list, the two tiles' numbers and
// lines, and the count on its My Trainers pill. And who My Programs' Send for
// Review offers (reviewTargets).
//
// Pure (types only from the stores), so scripts/verify-trainer-lists.ts can
// hold it to those rules. sortByFavourite, batchKeyOf, sentKeyOf,
// returnedKeyOf, isReturnedDismissed and reviewStage live here and are
// re-exported where they always were (utils/groupStore.ts,
// utils/trainerStore.ts, ReviewStatusPill).

import type { Group, GroupRole } from "../constants/groups";
import type { SavedProgram } from "../constants/programs";
import type { AssignedPT, Client, SentProgram, SharedProgram } from "./trainerStore";
import type { GymHubData, PTHubData } from "./trainerHub";

/** Who My Programs' Send for Review offers: my trainers, and the groups I can
 *  ask in. */
export type ReviewTargets = { trainers: AssignedPT[]; groups: Group[] };

/**
 * Who one of my programs can go to for review from My Programs (user request,
 * 2026-11-06: send one to your trainer or a group's trainers without going to
 * the Trainer tab), from the Trainer tab's saved copy of my hub: each trainer
 * I'm connected with, once (for a gym user, the one on the tab first; a copy
 * saved before every trainer was listed has that one), and each group I'm in
 * that isn't mine, as a group's page offers its Send a Program for Review to
 * everyone but its owner. The same for a trainer, whose trainers are the ones
 * on their My Trainers page.
 */
export function reviewTargets(hub: GymHubData | PTHubData): ReviewTargets {
  const listed = "pt" in hub ? hub.trainers ?? (hub.pt ? [hub.pt] : []) : hub.trainers ?? [];
  const seen = new Set<string>();
  const trainers = listed.filter(t => (seen.has(t.id) ? false : (seen.add(t.id), true)));
  const groups = ("pt" in hub ? hub.groups.map(r => r.group) : hub.groups).filter(g => !g.isOwner);
  return { trainers, groups };
}

/**
 * Starred items first, OLDEST favourite at the top; everything else in the
 * order it arrived.
 *
 * The unstarred half is a stable partition on purpose — `fetchMyGroups` returns
 * newest first and `get_group_members` returns owner, then trainers, then name,
 * and those orders should survive underneath the pinned ones. The starred half
 * is ranked by `favourites`' own iteration order rather than by the incoming
 * list, so a group starred months ago stays above one starred today however new
 * either of them is.
 */
export function sortByFavourite<T extends { id: string }>(items: T[], favourites: Set<string>): T[] {
  const rank = new Map<string, number>();
  let i = 0;
  for (const id of favourites) rank.set(id, i++);
  const starred = items
    .filter(x => rank.has(x.id))
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  return [...starred, ...items.filter(x => !rank.has(x.id))];
}

/**
 * A group's members as its pages list them (the group page, Manage Group and
 * View members): the owner at the top, then the group's trainers, then
 * everyone else, and within each of those starred people first (oldest star
 * first), then the roster's own order (by name). Starred people used to lead
 * the whole list, which put the owner, me on my own group, in the middle of it
 * (user request, 2026-10-30).
 */
export function groupMemberOrder<T extends { id: string; role: GroupRole; isOwner?: boolean }>(members: T[], favourites: Set<string>): T[] {
  const tier = (m: T) => (m.isOwner || m.role === "owner" ? 0 : m.role === "trainer" ? 1 : 2);
  return [0, 1, 2].flatMap(n => sortByFavourite(members.filter(m => tier(m) === n), favourites));
}

/**
 * The roster as the Trainer tab lists it: starred clients first (oldest star
 * first, as everywhere), then the rest by when they were last active, most
 * recent first, so the people you're working with lead a long list. Someone
 * with no activity known (a local roster entry, or sharing turned off) goes
 * last, and ties keep the roster's own order.
 *
 * Ordered by the activity the page LOADED with, never by live presence, so a
 * client coming online doesn't make the list jump under your finger.
 */
export function rosterOrder(clients: Client[], favouriteIds: string[]): Client[] {
  const at = (c: Client) => {
    const ms = c.lastActiveISO ? Date.parse(c.lastActiveISO) : NaN;
    return Number.isFinite(ms) ? ms : -Infinity;
  };
  const byActivity = clients
    .map((c, i) => ({ c, i, at: at(c) }))
    .sort((a, b) => (b.at - a.at) || (a.i - b.i))
    .map(x => x.c);
  return sortByFavourite(byActivity, new Set(favouriteIds));
}

/** Stable grouping key — every entry created in a single send call shares the same sentAtISO. */
export function batchKeyOf(s: SharedProgram): string {
  return `${s.programId}|${s.sentAtISO}`;
}

/** A review I sent, by the same programId|sentAtISO form as batchKeyOf. */
export function sentKeyOf(s: SentProgram): string {
  return `${s.programId}|${s.sentAtISO}`;
}

/**
 * The key that removing a review that's come back to me writes into the
 * dismissed list (DISMISSED_SHARES_KEY), the same list as a program a trainer
 * sent me.
 *
 * It carries the send-back time, so it hides THAT version: when the trainer
 * sends an update, returnedAtISO moves and the card comes back with Accept on
 * it. Keyed on sentKeyOf alone, a removed review stayed hidden through every
 * update, so the update never reached anyone who'd tidied their list.
 */
export function returnedKeyOf(s: SentProgram): string {
  return `${sentKeyOf(s)}|${s.returnedAtISO ?? ""}`;
}

/** Whether I've removed this returned review from my lists. A bare sentKeyOf
 *  still counts: that's how a removal was recorded before returnedKeyOf, and
 *  showing all of those again would undo what the user tidied away. */
export function isReturnedDismissed(s: SentProgram, dismissed: Set<string>): boolean {
  return dismissed.has(returnedKeyOf(s)) || dismissed.has(sentKeyOf(s));
}

export type ReviewStage = "awaiting" | "returned" | "accepted" | "removed";

/** Where a review stands: waiting on a trainer, sent back, or taken up. Or,
 *  to the person who asked only, taken off the trainer's list without being
 *  sent back (removedUnreviewedAtISO: "Not reviewed"). */
export function reviewStage(r: SentProgram): ReviewStage {
  if (r.status !== "returned") return r.removedUnreviewedAtISO ? "removed" : "awaiting";
  return r.appliedAtISO ? "accepted" : "returned";
}

/** What a trainer wrote on my request, as I read it on its card and page:
 *  their comments on what they sent back (Send Back's box, migration 0054),
 *  before I accept it and after (user decision, 2026-11-06: re-read while
 *  training it), or why it was removed without a review (0053). */
export type ReviewNote = { kind: "comments" | "removed"; note: string };

export function reviewNoteOf(r: SentProgram): ReviewNote | null {
  const stage = reviewStage(r);
  if (stage === "removed") return r.removalNote ? { kind: "removed", note: r.removalNote } : null;
  if ((stage === "returned" || stage === "accepted") && r.trainerComments) return { kind: "comments", note: r.trainerComments };
  return null;
}

/**
 * Whether the person a program was sent to has turned the version they have
 * down (user request, 2026-11-06: the trainer read Pending for good): removed
 * it without accepting it, or accepted it and deleted their copy since, which
 * the trainer reads the same (user decision, 2026-11-06). Both are the row's
 * deleted_by_recipient_at; accepting clears it, and so does the trainer's Send
 * Update, which re-offers it (migration 0055).
 */
export function shareRejected(s: SharedProgram): boolean {
  return !s.acceptedAtISO && !!s.deletedByRecipientAtISO;
}

/** Where one person stands on a program sent to them, as the sender's lists
 *  show it: the circle by their name (green, red, or empty) and its words. */
export type ShareStatus = "accepted" | "rejected" | "pending";
export function shareStatus(s: SharedProgram): ShareStatus {
  return s.acceptedAtISO ? "accepted" : shareRejected(s) ? "rejected" : "pending";
}

/** One send: everyone a program went to at one moment, and who's taken it. */
export type SendBatch = {
  key: string;
  programId: string;
  programName: string;
  sentAtISO: string;
  programSnapshot?: SavedProgram;
  /** The group it went to; undefined for a send to people picked one by one. */
  groupId?: string;
  entries: SharedProgram[];
  acceptedCount: number;
  /** How many turned it down (shareRejected). */
  rejectedCount: number;
  total: number;
  allAccepted: boolean;
};

/**
 * Everything this trainer has sent, one entry per send, newest first. A
 * program someone sent ME isn't mine to list here: it's in TO ACCEPT or ADDED
 * (trainerReceivedLists).
 */
export function sendBatches(sharedOut: SharedProgram[]): SendBatch[] {
  const byKey = new Map<string, SharedProgram[]>();
  for (const s of sharedOut) {
    if (s.receivedFromCoachId) continue;
    const k = batchKeyOf(s);
    const arr = byKey.get(k);
    if (arr) arr.push(s);
    else byKey.set(k, [s]);
  }
  const batches = Array.from(byKey.entries()).map(([key, entries]) => {
    const head = entries[0];
    const acceptedCount = entries.filter(e => !!e.acceptedAtISO).length;
    return {
      key,
      programId: head.programId,
      programName: head.programName,
      sentAtISO: head.sentAtISO,
      programSnapshot: head.programSnapshot,
      // Every entry in a batch came from the same send, so the head's group is
      // the batch's group.
      groupId: head.groupId,
      entries,
      acceptedCount,
      rejectedCount: entries.filter(shareRejected).length,
      total: entries.length,
      allAccepted: entries.length > 0 && acceptedCount === entries.length,
    };
  });
  return batches.sort((a, b) => (a.sentAtISO < b.sentAtISO ? 1 : a.sentAtISO > b.sentAtISO ? -1 : 0));
}

/** Everything sent to this trainer for review: 1:1 and from the groups they
 *  coach, as one newest-first list. Which route a review came by is a fact
 *  about the database, not about the job: someone is waiting on them either way. */
export function receivedReviews(reviews: SentProgram[], groupReviews: SentProgram[]): SentProgram[] {
  return [...reviews, ...groupReviews].sort(
    (a, b) => (a.sentAtISO < b.sentAtISO ? 1 : a.sentAtISO > b.sentAtISO ? -1 : 0),
  );
}

/**
 * Programs sent to this trainer, for their Programs page (user decision,
 * 2026-10-29): TO ACCEPT, the ones not taken yet (newest first; one accepted
 * once and deleted from My Programs since is here too, and Accept adds it
 * back), and ADDED, the ones taken. From anyone, 1:1 or through a group, one
 * per send. They used to be only at the foot of My Trainers, with nothing
 * anywhere to say one had come, so a program sent to a trainer seemed never to
 * arrive. The load layer has already left out the ones I've removed.
 */
export function trainerReceivedLists(sharedOut: SharedProgram[]): { waiting: SharedProgram[]; added: SharedProgram[] } {
  const seen = new Set<string>();
  const mine: SharedProgram[] = [];
  for (const s of sharedOut) {
    if (!s.receivedFromCoachId) continue;
    const k = batchKeyOf(s);
    if (seen.has(k)) continue;
    seen.add(k);
    mine.push(s);
  }
  mine.sort((a, b) => newestFirst(a.sentAtISO, b.sentAtISO));
  return { waiting: mine.filter(s => !s.acceptedAtISO), added: mine.filter(s => !!s.acceptedAtISO) };
}

/**
 * A trainer's Programs page, the parts about programs coming TO them, as a gym
 * user's two pages list them (fromTrainerLists, sentForReviewList): TO ACCEPT,
 * their own requests sent back first, then programs sent to them not taken
 * yet; ADDED; and SENT FOR REVIEW, their own requests still waiting, removed
 * without a review, or taken up (user report, 2026-10-29: a trainer's own
 * requests were on a group's page at best, and nothing on their Trainer tab
 * said one had come back).
 */
export function trainerProgramLists(
  sharedOut: SharedProgram[],
  myRequests: SentProgram[],
  dismissed: Set<string>,
): { toAccept: FromTrainerItem[]; added: SharedProgram[]; sentForReview: SentProgram[] } {
  const received = trainerReceivedLists(sharedOut);
  const from = fromTrainerLists([...received.waiting, ...received.added], myRequests, dismissed);
  return { toAccept: from.waiting, added: from.added, sentForReview: sentForReviewList(myRequests, dismissed) };
}

/** The Programs card's numbers: what's new to this trainer (programs sent to
 *  them not taken yet, and their own requests sent back), their requests
 *  removed without a review, reviews still waiting on them, and programs
 *  they've sent (one per send). A program taken once and deleted since isn't
 *  new: nothing new came, as on a gym user's tile. */
export function programsSummary(
  reviews: SentProgram[],
  groupReviews: SentProgram[],
  sharedOut: SharedProgram[],
  myRequests: SentProgram[] = [],
  dismissed: Set<string> = new Set(),
): { newPrograms: number; notReviewed: number; toReview: number; sent: number } {
  const mine = trainerProgramLists(sharedOut, myRequests, dismissed);
  return {
    newPrograms: mine.toAccept.filter(i => i.kind === "review" || !shareRejected(i.share)).length,
    notReviewed: mine.sentForReview.filter(r => reviewStage(r) === "removed").length,
    toReview: receivedReviews(reviews, groupReviews).filter(r => reviewStage(r) === "awaiting").length,
    sent: sendBatches(sharedOut).length,
  };
}

// ─── Sending ─────────────────────────────────────────────────────────────────

/** Who a send goes to, as the send sheet (components/trainer/RecipientPickerSheet.tsx)
 *  answers it: every client, or the groups and the clients picked. */
export type RecipientChoice = { all: boolean; groupIds: string[]; clientIds: string[] };

/**
 * The rows a send writes (appendSharedPrograms), one per person.
 *
 *   * every client: one each, as a send to people picked one by one;
 *   * a group: everyone else in it but me (invites still to be answered too),
 *     tagged with the group, as the group's own page sends it, so it shows on
 *     the group's Programs page and reaches a fellow trainer or anyone else in
 *     it who isn't my client (user report, 2026-10-29: a group picked here
 *     ticked only the people in it who were my clients and sent to them one by
 *     one). All of them, whoever else is picked: someone picked one by one who
 *     is in a group picked gets the group's copy (user report and decision,
 *     2026-11-12: with everyone in a group picked one by one as well, the
 *     group got no rows, so the send was on none of its pages; it was the
 *     other way round from 2026-10-29);
 *   * clients picked one by one and in no group picked: one each, straight to
 *     them, on their own Trainer tab and no group's page. Someone picked on
 *     their own, with no group picked, always gets it straight, whatever
 *     groups they share with me (user report, 2026-10-29: it reached them
 *     through a group, onto its page).
 *
 * Everyone gets it once: someone in two of the groups picked gets the first's.
 * Each group's rows, and the one-by-one rows, are a send of their own (their
 * own sent time, so their own batch key), so the Programs page lists each
 * where it went, as if sent from there.
 */
export function shareEntriesFor(
  program: SavedProgram,
  choice: RecipientChoice,
  people: { clientIds: string[]; groupMembers: Record<string, string[]>; myUid: string | null },
  nowMs: number,
): SharedProgram[] {
  const entries: SharedProgram[] = [];
  const covered = new Set<string>(people.myUid ? [people.myUid] : []);
  const add = (clientId: string, sentAtMs: number, groupId?: string) => {
    if (covered.has(clientId)) return;
    covered.add(clientId);
    entries.push({
      id: `share_${nowMs}_${entries.length}`,
      clientId,
      programId: program.id,
      programName: program.name,
      sentAtISO: new Date(sentAtMs).toISOString(),
      programSnapshot: program,
      ...(groupId ? { groupId } : {}),
    });
  };
  if (choice.all) {
    for (const id of people.clientIds) add(id, nowMs);
    return entries;
  }
  // The groups picked first: everyone in one gets the group's copy, so the
  // group's pages show the send to all of them.
  choice.groupIds.forEach((groupId, i) => {
    for (const id of people.groupMembers[groupId] ?? []) add(id, nowMs + i + 1, groupId);
  });
  // Then the ones picked one by one that no group picked has: straight to them.
  for (const id of choice.clientIds) add(id, nowMs);
  return entries;
}

/** Where a send went, for "Program Sent": "Mon Strength and 2 clients". */
export function sentToSummary(groupNames: string[], clientCount: number): string {
  const parts = [...groupNames, ...(clientCount > 0 ? [`${clientCount} client${clientCount === 1 ? "" : "s"}`] : [])];
  if (parts.length <= 1) return parts[0] ?? "no one";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

// ─── A gym user's Trainer tab ────────────────────────────────────────────────

const newestFirst = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

/** One thing on a gym user's Programs page: a program a trainer sent me, or my
 *  own program, sent back reviewed. */
export type FromTrainerItem =
  | { kind: "program"; share: SharedProgram }
  | { kind: "review"; review: SentProgram };

/**
 * What a gym user's Programs page lists (app/trainer/received.tsx; user
 * decisions, 2026-10-21, the Trainer Page canvas):
 *
 *   * waiting: what a trainer has handed me that I haven't taken up. My own
 *     programs back with changes I haven't added lead, sent back most recently
 *     first, then programs sent to me I haven't accepted, newest first. One I
 *     accepted and later deleted from My Programs is here too: Accept adds it
 *     back.
 *   * added: programs sent to me that I've accepted, newest first.
 *
 * A review whose changes I've added has done its job here and is on Sent for
 * Review instead, as "Accepted". One I've removed is on neither page. The programs
 * arrive already without the ones I've removed (the load layer applies the
 * same dismissed list); my own reviews don't, so they're filtered here.
 */
export function fromTrainerLists(
  received: SharedProgram[],
  sent: SentProgram[],
  dismissed: Set<string>,
): { waiting: FromTrainerItem[]; added: SharedProgram[] } {
  const back = sent
    .filter(s => reviewStage(s) === "returned" && !isReturnedDismissed(s, dismissed))
    .sort((a, b) => newestFirst(a.returnedAtISO ?? a.sentAtISO, b.returnedAtISO ?? b.sentAtISO));
  const programs = [...received].sort((a, b) => newestFirst(a.sentAtISO, b.sentAtISO));
  return {
    waiting: [
      ...back.map(review => ({ kind: "review" as const, review })),
      ...programs.filter(p => !p.acceptedAtISO).map(share => ({ kind: "program" as const, share })),
    ],
    added: programs.filter(p => !!p.acceptedAtISO),
  };
}

/**
 * What the Sent for Review page lists (app/trainer/sent-reviews.tsx): my
 * requests still waiting on a trainer, newest first; then the ones a trainer
 * removed without sending back ("Not reviewed"), most recently removed first;
 * then the ones I've taken the changes from ("Accepted"), most recently taken
 * first. One sent back that I haven't taken up is on the Programs page, since
 * it's waiting on me now rather than on them; one I've removed is on neither.
 */
export function sentForReviewList(sent: SentProgram[], dismissed: Set<string>): SentProgram[] {
  const waiting = sent
    .filter(s => reviewStage(s) === "awaiting")
    .sort((a, b) => newestFirst(a.sentAtISO, b.sentAtISO));
  const notReviewed = sent
    .filter(s => reviewStage(s) === "removed")
    .sort((a, b) => newestFirst(a.removedUnreviewedAtISO ?? "", b.removedUnreviewedAtISO ?? ""));
  const accepted = sent
    .filter(s => reviewStage(s) === "accepted" && !isReturnedDismissed(s, dismissed))
    .sort((a, b) => newestFirst(a.appliedAtISO ?? "", b.appliedAtISO ?? ""));
  return [...waiting, ...notReviewed, ...accepted];
}

/** The numbers on a gym user's two tiles: what's new from their trainers and
 *  everything on that page; and on the Sent for Review page, what's still
 *  waiting on a trainer, what one removed without a review, what's been taken
 *  up, and everything. */
export function gymTileCounts(
  received: SharedProgram[],
  sent: SentProgram[],
  dismissed: Set<string>,
): { newPrograms: number; fromTotal: number; awaiting: number; notReviewed: number; accepted: number; sentTotal: number } {
  const from = fromTrainerLists(received, sent, dismissed);
  const asked = sentForReviewList(sent, dismissed);
  return {
    // Not a program I turned down (removed without accepting, or accepted
    // once and deleted since): nothing new came, and it would count as new for
    // as long as it stays on the list. An update since re-offers it, and it's
    // new again.
    newPrograms: from.waiting.filter(i => i.kind === "review" || !shareRejected(i.share)).length,
    fromTotal: from.waiting.length + from.added.length,
    awaiting: asked.filter(s => reviewStage(s) === "awaiting").length,
    notReviewed: asked.filter(s => reviewStage(s) === "removed").length,
    accepted: asked.filter(s => reviewStage(s) === "accepted").length,
    sentTotal: asked.length,
  };
}

/** A name as a search reads it: any case, accents taken off ("Rückentag"
 *  found by "ruck"). */
function searchForm(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    // iOS types a curly apostrophe where autocorrect's on (a program named in
    // the builder) and a straight one where it's off (the search fields).
    .replace(/[\u2018\u2019\u02bc]/g, "'");
}

/** Whether a name holds what's typed in a search, anywhere in it: a program's,
 *  in a program page's search (components/PageSearch.tsx), or a client's, in
 *  the trainer's filter's client list. With nothing typed, every name does. */
export function nameMatches(name: string, query: string): boolean {
  const typed = searchForm(query.trim());
  return typed === "" || searchForm(name).includes(typed);
}

/** Whether every word typed is in one of `texts`, anywhere in it, any case and
 *  no accents: a section's search by who and what, the person who asked (or
 *  the group it came through) and the program (TO REVIEW's,
 *  components/trainer/SectionSearch.tsx; user decision, 2026-12-24: one field
 *  for both), where "sam comeback" finds Sam Carter's Comeback Plan, and so do
 *  "carter" and "comeback". With nothing typed, everything does. */
export function textsMatch(texts: readonly (string | null | undefined)[], query: string): boolean {
  const words = searchForm(query).split(/\s+/).filter(w => w !== "");
  if (words.length === 0) return true;
  const forms = texts.flatMap(text => (text ? [searchForm(text)] : []));
  return words.every(w => forms.some(f => f.includes(w)));
}

/** What the trainer's Programs page lists (app/trainer/programs.tsx), section
 *  by section, in its order. */
export type TrainerPageLists = {
  toAccept: FromTrainerItem[];
  toReview: SentProgram[];
  added: SharedProgram[];
  reviewed: SentProgram[];
  sentForReview: SentProgram[];
  /** SENT, one per send. */
  batches: SendBatch[];
};

/**
 * The trainer's Programs page through its filter (components/trainer/ProgramFilter.tsx;
 * user request and pick, 2026-12-24): a client picked keeps everything between
 * me and them, either way (programs I sent them, alone or in a group; theirs
 * sent to me for review; and, for a client who's a trainer too, what they sent
 * me and my requests to them), and a name typed keeps the programs whose names
 * hold it. Both together keep what both do; neither keeps everything.
 */
export function filterTrainerPage(
  lists: TrainerPageLists,
  { personId, query }: { personId: string | null; query: string },
): TrainerPageLists {
  const named = (name: string) => nameMatches(name, query);
  const theirs = (id: string | undefined) => personId === null || id === personId;
  // A request to a group went to no one person.
  const toThem = (r: SentProgram) => theirs(r.groupId ? undefined : r.recipientId);
  return {
    toAccept: lists.toAccept.filter(item => item.kind === "program"
      ? theirs(item.share.receivedFromCoachId) && named(item.share.programName)
      : toThem(item.review) && named(item.review.programName)),
    toReview: lists.toReview.filter(r => theirs(r.senderId) && named(r.programName)),
    added: lists.added.filter(s => theirs(s.receivedFromCoachId) && named(s.programName)),
    reviewed: lists.reviewed.filter(r => theirs(r.senderId) && named(r.programName)),
    sentForReview: lists.sentForReview.filter(r => toThem(r) && named(r.programName)),
    batches: lists.batches.filter(b => (personId === null || b.entries.some(e => e.clientId === personId)) && named(b.programName)),
  };
}

/** How many programs the page holds with someone, as the filter's client list
 *  says it: what picking them would show. */
export function programsWithCount(lists: TrainerPageLists, personId: string): number {
  const kept = filterTrainerPage(lists, { personId, query: "" });
  return Object.values(kept).reduce((n, list) => n + list.length, 0);
}

/** The first word of someone's name, for "From Jordan · 2d ago". */
export function firstName(name: string): string {
  const trimmed = name.trim();
  return trimmed.split(/\s+/)[0] || trimmed;
}

/**
 * Who the programs on the Programs tile are from, for its line once nothing's
 * new: the trainer when they're the only one (their first name), "your
 * trainers" when there are several, since the page lists what any of them
 * sent. Decided by how many trainers there are rather than by who sent what,
 * so it doesn't change as programs arrive.
 */
export function fromLine(trainerCount: number, featured: { name: string } | null): string {
  if (trainerCount > 1) return "From your trainers";
  return featured ? `From ${firstName(featured.name)}` : "From your trainer";
}

/**
 * The red count on a gym user's My Trainers pill: unread messages from each
 * person on the My Trainers page (their trainers, and anyone else they're
 * connected with) but the trainer on the tab (theirs is on its Message
 * button), and the connection requests waiting behind the page's connect
 * button (user decision, 2026-10-21: no Messages button on a gym user's tab).
 */
export function myTrainersBadge(
  unreadByPerson: Record<string, number>,
  peopleIds: string[],
  featuredId: string | null,
  pendingRequests: number,
): number {
  let n = pendingRequests;
  for (const id of new Set(peopleIds)) if (id !== featuredId) n += unreadByPerson[id] ?? 0;
  return n;
}
