// utils/readMarks.ts
//
// How far a conversation has been seen ON THIS PHONE, and what that does to an
// unread count (user report, 2026-12-03: a group read from its notification
// still had its (1) on the Trainer tab, through a relaunch, until it was opened
// again; and reading any chat and going back showed its (1) for a second).
//
// Each page with a badge keeps the count it last worked out (the Trainer tab's
// saved copy, the Messages button's last count, the Messages list, a group's
// page, a client's page), and works it out again from the server when it's
// next shown. Reading a chat marked it read on the server only, so every one of
// those showed the old count until its reload landed, and a reload that had
// started before the read (the launch's own, which a page joins) brought the
// old count back and saved it.
//
// So reading a chat also leaves a MARK here (utils/readMarkStore.ts): the
// newest message that was on screen, in server time. It does two things:
//
//   - a count kept from before is cleared on sight (`unreadNow`) when every
//     message it counted came at or before the mark: each count is kept with
//     the time of its conversation's newest message from someone else (`lastInAt`);
//     a message that came after the mark keeps its badge;
//   - a count worked out afresh takes the later of the server's read and the
//     mark (`laterStamp`), so a read the server hasn't taken yet (offline, or
//     still on its way) still counts.
//
// Pure: no RN imports, so `scripts/verify-chat-messages.ts` can run it.

/** owner's marks: ("p:" person id | "g:" group id) → ISO time seen up to. */
export type ReadMarks = Record<string, string>;

/** A person's conversation, in the marks. */
export const personMark = (personId: string) => `p:${personId}`;
/** A group's conversation, in the marks. */
export const groupMark = (groupId: string) => `g:${groupId}`;

const ms = (iso: string | undefined): number => {
  if (!iso) return NaN;
  return new Date(iso).getTime();
};

/** The later of two read stamps (either may be missing or unreadable). */
export function laterStamp(a: string | undefined, b: string | undefined): string | undefined {
  const am = ms(a);
  const bm = ms(b);
  if (!Number.isFinite(bm)) return Number.isFinite(am) ? a : undefined;
  if (!Number.isFinite(am)) return b;
  return bm > am ? b : a;
}

/**
 * When the newest message that can count as unread came: someone else's, never
 * a deleted one (countUnreadInThread's rule). "" when there's none.
 */
export function lastInAt(msgs: readonly { mine: boolean; sentAtISO: string; deleted?: boolean }[]): string {
  let best = "";
  let bestMs = -Infinity;
  for (const m of msgs) {
    if (m.mine || m.deleted) continue;
    const t = ms(m.sentAtISO);
    if (Number.isFinite(t) && t > bestMs) {
      bestMs = t;
      best = m.sentAtISO;
    }
  }
  return best;
}

/**
 * A count kept from before, as it stands now. None left once the conversation
 * has been seen up to or past the newest message it could have counted; as it
 * was otherwise (including when it's not known when that came: a copy saved
 * before it was kept, which its next load replaces).
 */
export function unreadNow(count: number, lastInISO: string | undefined, seenISO: string | undefined): number {
  if (count <= 0) return 0;
  const last = ms(lastInISO);
  const seen = ms(seenISO);
  if (!Number.isFinite(last) || !Number.isFinite(seen)) return count;
  return last <= seen ? 0 : count;
}

/** Each group's kept count as it stands now (unreadNow), for a page that keeps
 *  groupId → count and groupId → its newest message from someone else. */
export function groupUnreadNow(
  unreadByGroup: Record<string, number>,
  lastInByGroup: Record<string, string> | undefined,
  marks: ReadMarks,
): Record<string, number> {
  if (!lastInByGroup) return unreadByGroup;
  let changed = false;
  const out: Record<string, number> = {};
  for (const [groupId, n] of Object.entries(unreadByGroup)) {
    const now = unreadNow(n, lastInByGroup[groupId], marks[groupMark(groupId)]);
    if (now !== n) changed = true;
    out[groupId] = now;
  }
  return changed ? out : unreadByGroup;
}

/** The marks with `key` seen up to `iso`, or null when that's nothing new (a
 *  mark only ever moves forward). */
export function withMark(marks: ReadMarks, key: string, iso: string): ReadMarks | null {
  if (!Number.isFinite(ms(iso))) return null;
  const now = laterStamp(marks[key], iso);
  if (now === marks[key]) return null;
  return { ...marks, [key]: iso };
}
