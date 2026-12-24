// utils/nextSet.ts
//
// Where a workout session is up to. One answer for everything that points at
// it: the glowing set on the Workout screen, the lock screen's next set (and the
// order its tick button walks the rest in), the card the page opens on after
// a relaunch or a tap on the in-progress bar, and, on one lift alone, the set
// its plates line sits under (utils/plates.ts plateRowUpNext).
//
// It follows the set you ticked LAST, by when you ticked it (user decision,
// 2026-09-30). Sets left unticked behind it were skipped: they wait for the end,
// where Complete Workout's "Incomplete Sets" warning takes you back to them. It
// used to be the first unticked set on the page, so one skipped set held the
// glow and the lock screen on it for the rest of the session, and a lock-screen
// tick landed on the skipped set instead of the one just done.
//
// The session's order is the page's, exercise by exercise, warm-ups first,
// except a superset's (utils/supersets.ts): its members' warm-ups, then its
// rounds, set 1 of each in turn, then set 2 of each (user request, 2026-11-15).
// After the set ticked last, the order is:
//   1. every unticked set after it in that order: the rest of the exercise (or
//      the superset's round) you're on, then the exercises after it;
//   2. then, from the top, exercises you haven't started (you did a later one
//      first while a machine was taken);
//   3. then the skipped sets: unticked, above it, in exercises you've started.
// With nothing ticked it's just the session's order. A set ticked without a
// time (a draft saved by an older build) counts as older than any timed one,
// and between two of those the later in the session's order is the later.
//
// A set unticked since that tick is next (user request, 2026-10-28): you
// untick a set you haven't done yet, so the session goes back to it, the
// highest on the page if you untick several, and the order runs on from there
// as it would from just above it. The next tick, wherever it is, is followed
// again. Only the set ticked last used to go back: any other set unticked
// waited at the end as skipped, so a double tap on the lock screen undone from
// the top left every card on the set after the second tick.

import { restAfterSet, setsInSessionOrder } from "./supersets";

/** A set as the order reads it. `drop`: a drop set, straight after its set
 *  (utils/supersets.ts workingRounds). */
export type TickableSet = { done: boolean; doneAt?: number; untickedAt?: number; drop?: boolean };

type TickableLog = Record<string, { warmup: TickableSet[]; working: TickableSet[] } | undefined>;

export type PendingSetRef = {
  exId: string;
  /** The exercise's place on the page. */
  exIndex: number;
  setType: "warmup" | "working";
  /** Index within that type's array in the log. */
  setIdx: number;
  /** Row on the exercise's card, warmups first, the way the card draws them. */
  flatIdx: number;
  /** Left unticked behind the set ticked last, in an exercise already started. */
  skipped: boolean;
};

/** Every unticked set, in the order the session will get to them.
 *  `supersetIds`: each exercise's supersetId, lined up with `exerciseIds`, so a
 *  superset's sets come in rounds; left out, none is in one. */
export function pendingSetsInOrder(
  exerciseIds: readonly string[],
  log: TickableLog,
  supersetIds: readonly (string | undefined)[] = [],
): PendingSetRef[] {
  type Row = Omit<PendingSetRef, "skipped"> & { set: TickableSet };
  const rows: Row[] = [];
  const counts = exerciseIds.map(id => ({
    warmup: log[id]?.warmup.length ?? 0,
    working: log[id]?.working.length ?? 0,
    drop: log[id]?.working.map(s => s.drop === true),
  }));
  for (const [exIndex, setType, setIdx] of setsInSessionOrder(exerciseIds.map((_, i) => supersetIds[i]), counts)) {
    const exId = exerciseIds[exIndex];
    const exLog = log[exId];
    const set = exLog?.[setType][setIdx];
    if (!exLog || !set) continue;
    rows.push({ exId, exIndex, setType, setIdx, flatIdx: setType === "warmup" ? setIdx : exLog.warmup.length + setIdx, set });
  }

  // The set ticked last. `>=` hands a tie (two untimed ticks) to the lower row.
  let anchor = -1;
  let latest = -Infinity;
  rows.forEach((r, i) => {
    if (!r.set.done) return;
    const at = r.set.doneAt ?? 0;
    if (at >= latest) { latest = at; anchor = i; }
  });

  // A set unticked since then, the highest on the page: the session's back on it.
  const undone = rows.findIndex(r => !r.set.done && r.set.untickedAt !== undefined && r.set.untickedAt > latest);

  const pending = (r: Row, skipped: boolean): PendingSetRef => ({
    exId: r.exId, exIndex: r.exIndex, setType: r.setType, setIdx: r.setIdx, flatIdx: r.flatIdx, skipped,
  });
  if (anchor === -1 && undone === -1) return rows.filter(r => !r.set.done).map(r => pending(r, false));

  // Where "below" starts: the set gone back to, else just under the set ticked last.
  const from = undone !== -1 ? undone : anchor + 1;
  const started = new Set(rows.filter(r => r.set.done).map(r => r.exIndex));
  const below: PendingSetRef[] = [];
  const unstarted: PendingSetRef[] = [];
  const skipped: PendingSetRef[] = [];
  rows.forEach((r, i) => {
    if (r.set.done) return;
    if (i >= from) below.push(pending(r, false));
    else if (!started.has(r.exIndex)) unstarted.push(pending(r, false));
    else skipped.push(pending(r, true));
  });
  return [...below, ...unstarted, ...skipped];
}

/**
 * The rest an untick brings back (user report, 2026-12-23). A tick that does a
 * session's last set takes the rest away (there's nothing left to rest for),
 * on the page and on the lock screen alike, so a double tap on the lock screen
 * at the second last set ticked the last one too, said "All sets done", and
 * threw away the rest for the set really done; unticking the last set took the
 * session back to it with no rest. So an untick that takes a session out of
 * every set done gives back the rest of the set now ticked last (the latest
 * `doneAt` left), for what's left of it from when it was ticked, the rest that
 * tick would have started (utils/supersets.ts restAfterSet, read off the log
 * after the untick, as it stood then). None when that rest has run out, when
 * the session wasn't every set done before the untick (any other untick leaves
 * the rest alone: after a double tap mid-session it's the rest for the set
 * really done), or when no set left ticked has a time.
 */
export function restBackAfterUntick(
  exercises: readonly { id: string; restSeconds?: number; supersetId?: string }[],
  before: TickableLog,
  after: TickableLog,
  now: number,
): { endMs: number; totalSec: number } | null {
  const sets = (log: TickableLog) => exercises.flatMap(ex => {
    const exLog = log[ex.id];
    return exLog ? [...exLog.warmup, ...exLog.working] : [];
  });
  const wasAllDone = sets(before).length > 0 && sets(before).every(s => s.done);
  if (!wasAllDone || sets(after).every(s => s.done)) return null;
  let last: { exId: string; type: "warmup" | "working"; idx: number; at: number } | null = null;
  for (const ex of exercises) {
    for (const type of ["warmup", "working"] as const) {
      const list = after[ex.id]?.[type] ?? [];
      for (let idx = 0; idx < list.length; idx++) {
        const at = list[idx].doneAt;
        if (list[idx].done && at !== undefined && (!last || at > last.at)) last = { exId: ex.id, type, idx, at };
      }
    }
  }
  if (!last) return null;
  const totalSec = restAfterSet(exercises, after, last.exId, last.type, last.idx);
  const endMs = last.at + totalSec * 1000;
  return totalSec > 0 && endMs > now + 1000 ? { endMs, totalSec } : null;
}

/** The set a session is up to: the head of pendingSetsInOrder, or null once every set is ticked. */
export function nextSetOf(
  exerciseIds: readonly string[],
  log: TickableLog,
  supersetIds: readonly (string | undefined)[] = [],
): PendingSetRef | null {
  return pendingSetsInOrder(exerciseIds, log, supersetIds)[0] ?? null;
}
