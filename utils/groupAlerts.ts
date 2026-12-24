// utils/groupAlerts.ts
//
// The number on a group's badge: everything in that group waiting on ME.
//
// Three things can be waiting, and they're deliberately ONE number rather than
// three badges. A group row is a door, and the badge answers "is there anything
// behind it" — which of the three it is becomes obvious the moment you open it,
// and three competing pills on a summary row is a dashboard, not a door.
//
//   unread chat       messages since my last read stamp
//   a program for me  shared into the group, not yet accepted, and not yet
//                     seen on the group's page
//   a review to do    posted to the group, open, not yet sent back, and I
//                     coach there
//
// A program I SENT is not waiting on me, and neither is a review I posted, so
// neither counts: the badge would then never clear for the person who did the
// sending. Nor is a review once it's been SENT BACK: it's waiting on the person
// who asked, to accept it. It stays in the queue (and on the hub, with its
// Returned / Accepted pill) until a coach removes it, but it used to keep
// badging the group all that time, so the badge read "work to do" after the
// work was done.
//
// A program for me is news until the group's page (or its Programs page) has
// been on screen with it (user request, 2026-12-24): it badged the group until
// it was accepted or turned down, however often the group was opened. The
// page leaves a mark for each one as it was offered (offersSeenIn, noted by
// hooks/useOffersSeen.ts; utils/readMarks.ts offerMark), and an update sent
// since offers it again, so it counts again. The Programs tile still says
// it's there.
//
// Pure: no RN imports, so `scripts/verify-group-alerts.ts` can run it.

import type { SharedProgram, SentProgram } from "./trainerStore";
import { shareRejected } from "./trainerLists";
import { laterStamp, offerMark, seenUpTo, type ReadMarks } from "./readMarks";

export type GroupAlertInput = {
  /** groupId → unread message count, from `loadGroupRows`. */
  unreadByGroup: Record<string, number>;
  /** Every share row I can see, both directions. */
  shares: SharedProgram[];
  /** Open group reviews I may act on (already excludes ones I sent). */
  reviews: SentProgram[];
  /** My account id. Null when signed out, which zeroes the program halves. */
  myUid: string | null;
  /** This phone's marks (useReadMarks): a program for me stops counting once
   *  its group's page has shown it as it's offered now. None: each counts. */
  marks?: ReadMarks;
};

/**
 * A program is waiting on me when it was shared INTO this group, addressed to
 * me, and I haven't accepted it. One I've turned down (removed without
 * accepting it, or accepted once and deleted my copy since: shareRejected) is
 * an answer, not a pending decision, until an update re-offers it.
 */
function isPendingForMe(s: SharedProgram, groupId: string, myUid: string): boolean {
  return s.groupId === groupId
    && s.clientId === myUid
    && !s.acceptedAtISO
    && !shareRejected(s);
}

/** When a program sent to me was offered: sent, or updated since. The
 *  sender's phone's clock, so only ever held against its own mark. */
function offeredAt(s: SharedProgram): string {
  return laterStamp(s.sentAtISO, s.lastEditedAtISO) ?? s.sentAtISO;
}

/** The marks a page showing a group's programs leaves (noteAllSeen): each
 *  program there waiting on me, as it was offered. */
export function offersSeenIn(shares: SharedProgram[], groupId: string, myUid: string | null): ReadMarks {
  const out: ReadMarks = {};
  if (!myUid || !groupId) return out;
  for (const s of shares) {
    if (isPendingForMe(s, groupId, myUid)) out[offerMark(s.id)] = offeredAt(s);
  }
  return out;
}

/** groupId → how many things in it are waiting on me. Groups with nothing
 *  waiting are absent rather than zero, so callers can pass `?? 0`. */
export function groupAlertCounts({ unreadByGroup, shares, reviews, myUid, marks }: GroupAlertInput): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (groupId: string | undefined, n: number) => {
    if (!groupId || n <= 0) return;
    out[groupId] = (out[groupId] ?? 0) + n;
  };

  for (const [groupId, n] of Object.entries(unreadByGroup)) add(groupId, n);
  if (myUid) {
    for (const s of shares) {
      if (!s.groupId || !isPendingForMe(s, s.groupId, myUid)) continue;
      if (marks && seenUpTo(offeredAt(s), marks[offerMark(s.id)])) continue;
      add(s.groupId, 1);
    }
  }
  for (const r of reviews) {
    if (r.status !== "returned") add(r.groupId, 1);
  }

  return out;
}
