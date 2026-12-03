// Unread messages across this account's conversations: the total, for the badge
// on the trainer hub's Messages button, and each person's own count, for a gym
// user's hub (its Message button shows its trainer's, the My Trainers pill
// everyone else's, and the My Trainers page each trainer's). Refreshes on screen
// focus, so it updates after you read a thread (markThreadRead) and return.
//
// Mirrors app/trainer/messages.tsx's load (same thread source + blocked/hidden
// filter), so the total always equals the sum of the per-row badges in the list.
//
// A hub mounting later in the launch starts on the last counts for this account
// rather than on 0, so the badges are there with the page instead of popping in
// a second after it. hooks/useTrainerHubPrefetch.ts counts once shortly after
// startup; every recount keeps it current.
//
// A chat read clears its count here at once, without waiting for the recount
// (user report, 2026-12-03: back from a chat, its (1) stayed a second): each
// count is kept with when its newest message from someone else came, and this
// phone's read marks clear it (utils/readMarks.ts unreadNow). Coming back to
// the app recounts too, while a page using this is on screen.

import { useCallback, useMemo, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useAccountType, type AccountType } from "../contexts/AccountTypeContext";
import { useAuth } from "../contexts/AuthContext";
import { loadChatContacts, loadAllThreads, loadReads, countUnreadInThread } from "../utils/chatStore";
import { loadGroupRows } from "../utils/groupStore";
import { makeInitials } from "../utils/trainerStore";
import { getMyConnections } from "../lib/connections";
import { loadBlockedIds, loadHiddenMessageIds } from "../utils/moderation";
import { groupMark, lastInAt, personMark, unreadNow, type ReadMarks } from "../utils/readMarks";
import { useReadMarks } from "./useReadMarks";
import type { ChatContact } from "../constants/chat";

/** A conversation's count, and when its newest message from someone else came. */
type Kept = { n: number; lastIn: string };

/** What a count found: each person's and each group's (only those with
 *  something unread are in them). */
type UnreadCounts = { people: Record<string, Kept>; groups: Record<string, Kept> };

const NONE: UnreadCounts = { people: {}, groups: {} };

/** The counts as they stand with this phone's read marks: the total, groups
 *  included, and each person's own (only people with something unread). */
function countsNow(counts: UnreadCounts, marks: ReadMarks): { total: number; byPerson: Record<string, number> } {
  let total = 0;
  const byPerson: Record<string, number> = {};
  for (const [id, k] of Object.entries(counts.people)) {
    const n = unreadNow(k.n, k.lastIn, marks[personMark(id)]);
    if (n > 0) byPerson[id] = n;
    total += n;
  }
  for (const [id, k] of Object.entries(counts.groups)) total += unreadNow(k.n, k.lastIn, marks[groupMark(id)]);
  return { total, byPerson };
}

/** The last counts, and whose they were: account id + role, since the role
 *  decides how contacts are labelled and a different account's count means
 *  nothing. */
let lastCounts: { key: string; counts: UnreadCounts } | null = null;
const countsKey = (owner: string, accountType: AccountType) => `${owner}|${accountType}`;

async function countUnread(accountType: AccountType): Promise<UnreadCounts> {
  // Mirror app/trainer/messages.tsx:gatherContacts so the badge counts the
  // same set of threads as the list — local roster merged with every real
  // accepted connection. Without this merge, unreads from a real connected
  // trainer (who has no local entry) would never reach the header badge.
  const local = await loadChatContacts(accountType);
  let contacts: ChatContact[] = local;
  try {
    const conns = await getMyConnections();
    const real: ChatContact[] = conns
      .filter(c => c.status === "accepted")
      .map(c => ({
        id: c.otherId,
        name: c.name || "User",
        initials: makeInitials(c.name || "User"),
        subtitle: accountType === "pt" ? (c.accountType === "pt" ? "Coach" : "Client") : "Trainer",
        photoUri: c.photoUri,
      }));
    const realIds = new Set(real.map(c => c.id));
    contacts = [...real, ...local.filter(l => !realIds.has(l.id))];
  } catch { /* offline → fall back to local roster */ }

  const [threads, reads, blocked, hidden, groups] = await Promise.all([
    loadAllThreads(),
    loadReads(),
    loadBlockedIds(),
    loadHiddenMessageIds(),
    loadGroupRows(),
  ]);
  const people: Record<string, Kept> = {};
  for (const c of contacts) {
    if (blocked.has(c.id)) continue; // blocked people don't surface in chat
    const msgs = (threads[c.id] ?? []).filter(m => !hidden.has(m.id));
    const n = countUnreadInThread(msgs, reads[c.id]);
    if (n > 0) people[c.id] = { n, lastIn: lastInAt(msgs) };
  }
  const byGroup: Record<string, Kept> = {};
  for (const g of groups) {
    if (g.unreadCount > 0) byGroup[g.group.id] = { n: g.unreadCount, lastIn: g.lastInAtISO ?? "" };
  }
  return { people, groups: byGroup };
}

/** Count now, for a hub that hasn't mounted yet (the startup prefetch). */
export async function warmUnreadMessages(accountType: AccountType, owner: string): Promise<void> {
  const counts = await countUnread(accountType);
  lastCounts = { key: countsKey(owner, accountType), counts };
}

export function useUnreadMessages(): {
  unread: number;
  /** Person id → their unread messages; absent when there are none. */
  byPerson: Record<string, number>;
  refresh: () => Promise<void>;
} {
  const { accountType } = useAccountType();
  const { userId } = useAuth();
  const key = countsKey(userId ?? "", accountType);
  const [counts, setCounts] = useState<UnreadCounts>(() => (lastCounts?.key === key ? lastCounts.counts : NONE));
  const marks = useReadMarks(userId ?? "");

  /** The counts, recomputed. Exposed so a hub's pull-to-refresh updates its
   *  badges in the same gesture as everything else on the page — focus alone
   *  can't, since you never left. */
  const recount = useCallback(async (isCancelled: () => boolean = () => false) => {
    const next = await countUnread(accountType);
    lastCounts = { key, counts: next };
    if (isCancelled()) return;
    setCounts(next);
  }, [accountType, key]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void recount(() => cancelled);
      // Back in the app with this page on screen: what came in meanwhile.
      const sub = AppState.addEventListener("change", s => {
        if (s === "active") void recount(() => cancelled);
      });
      return () => { cancelled = true; sub.remove(); };
    }, [recount]),
  );

  const now = useMemo(() => countsNow(counts, marks), [counts, marks]);
  return { unread: now.total, byPerson: now.byPerson, refresh: () => recount() };
}
