// Where a workout session is up to (utils/nextSet.ts): after the set ticked
// last, back on a set unticked since, with skipped sets left for the end, and
// the lock-screen queue that walks the same order (utils/liveActivity.ts).
//
// Run:  npx tsx scripts/verify-next-set.ts
// Exits non-zero (throws) if any assertion fails.

import { nextSetOf, pendingSetsInOrder, restBackAfterUntick } from "../utils/nextSet";
import { buildLiveActivityQueue } from "../utils/liveActivity";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

type S = { weight: string; reps: string; done: boolean; doneAt?: number; untickedAt?: number };
/** Unticked. */
const o = (weight = "", reps = ""): S => ({ weight, reps, done: false });
/** Ticked at `at` (epoch-ish ms); no `at` = ticked by a build that kept no time. */
const t = (at?: number): S => (at === undefined ? { weight: "", reps: "", done: true } : { weight: "", reps: "", done: true, doneAt: at });
/** Ticked, then unticked at `at`. */
const u = (at: number): S => ({ weight: "", reps: "", done: false, untickedAt: at });
const ex = (working: S[], warmup: S[] = []) => ({ warmup, working });

const IDS = ["A", "B", "C"];
type Log = Record<string, { warmup: S[]; working: S[] } | undefined>;
/** "B2" = B's working set 2, "Aw1" = A's warmup 1, a trailing * = skipped. */
const order = (log: Log, ids: string[] = IDS) =>
  pendingSetsInOrder(ids, log).map(p => `${p.exId}${p.setType === "warmup" ? "w" : ""}${p.setIdx + 1}${p.skipped ? "*" : ""}`);

// ─── nothing ticked: the page's order ────────────────────────────────────────

eq(order({ A: ex([o(), o()]), B: ex([o(), o()]) }), ["A1", "A2", "B1", "B2"], "nothing ticked: straight down the page");
eq(nextSetOf(IDS, { A: ex([o()]) })?.exIndex, 0, "nothing ticked: the first exercise is up next");

// ─── after the set ticked last ───────────────────────────────────────────────

eq(order({ A: ex([t(1), t(2), o()]), B: ex([o(), o()]) }), ["A3", "B1", "B2"], "in order: the next set, then down the page");
eq(
  order({ A: ex([t(1), t(2), t(3), o()]), B: ex([t(4), o(), o()]), C: ex([o()]) }),
  ["B2", "B3", "C1", "A4*"],
  "a set skipped in A and moved on: B is up next, A's set waits at the end, marked skipped",
);
eq(
  order({ A: ex([t(3), o()]), B: ex([o(), o()]), C: ex([t(1), t(2), o()]) }),
  ["A2", "B1", "B2", "C3"],
  "by WHEN it was ticked, not where: C done first, then back to A, and A is where you are",
);
eq(
  order({ A: ex([t(1), t(3), t(5)]), B: ex([t(2), t(4), o()]) }),
  ["B3"],
  "a superset: A's last set ticked, B's last set is next",
);
eq(
  order({ A: ex([t(1), t(2), o()]), B: ex([{ ...o(), doneAt: 3 }, o()]) }),
  ["A3", "B1", "B2"],
  "an unticked set never counts as ticked last, even with a tick time left on it",
);

// ─── wrapping round ──────────────────────────────────────────────────────────

eq(
  order({ A: ex([o(), o()]), B: ex([o()]), C: ex([t(1), t(2)]) }),
  ["A1", "A2", "B1"],
  "the last exercise done first: back to the top for the ones not started",
);
eq(
  order({ A: ex([t(1), o()]), B: ex([o(), o()]), C: ex([t(2), t(3)]) }),
  ["B1", "B2", "A2*"],
  "wrapping round, an exercise not started comes before a skipped set",
);

// ─── only skipped sets left ──────────────────────────────────────────────────

{
  const log = { A: ex([t(1), o()]), B: ex([t(2), t(3)]), C: ex([t(4)]) };
  eq(order(log), ["A2*"], "everything done but a skipped set: it's all that's left");
  eq(nextSetOf(IDS, log)?.skipped, true, "…and it reads as skipped, so the page goes to Complete Workout");
}
eq(
  order({ A: ex([t(1), t(2), t(3), t(10)]), B: ex([t(4), o(), t(5)]), C: ex([t(6), t(7)]) }),
  ["B2"],
  "fixing one skipped set (A4, ticked last) moves on to the next one below it",
);
eq(nextSetOf(IDS, { A: ex([t(1)]), B: ex([t(2)]), C: ex([t(3)]) }), null, "every set ticked: nothing is next");

// ─── after an untick ─────────────────────────────────────────────────────────
// (user request, 2026-10-28: an untick in the app took no card back unless it
// was the set ticked last)

eq(order({ A: ex([t(1), t(2), u(3)]), B: ex([o(), o()]) }), ["A3", "B1", "B2"], "the set ticked last unticked: it's next again");
eq(
  order({ A: ex([t(1), t(2), u(6), t(4)]), B: ex([t(5), o()]) }),
  ["A3", "B2"],
  "an older set unticked, with B under way: the session goes back to it, then on to B",
);
eq(
  order({ A: ex([t(1), u(4), t(3)]), B: ex([o(), o()]) }),
  ["A2", "B1", "B2"],
  "a double tap undone from the top: back on the first of the two, the second still ticked",
);
eq(order({ A: ex([t(1), u(4), u(5)]), B: ex([o(), o()]) }), ["A2", "A3", "B1", "B2"], "...and both undone: back on the first");
eq(
  order({ A: ex([u(7), t(2)]), B: ex([t(3), u(6)]), C: ex([o()]) }),
  ["A1", "B2", "C1"],
  "several unticked: the highest on the page is next, whichever went first",
);
eq(
  order({ A: ex([t(1), t(2), u(3), o()]), B: ex([t(4), o()]) }),
  ["B2", "A3*", "A4*"],
  "a tick after the untick: the session follows that tick, and the unticked set waits at the end",
);
eq(
  order({ A: ex([o(), o()]), B: ex([u(2), o()]) }),
  ["B1", "B2", "A1", "A2"],
  "the session's only tick undone: back on it, the exercises not started after",
);
eq(
  nextSetOf(IDS, { A: ex([t(1), u(3), t(2)]) }),
  { exId: "A", exIndex: 0, setType: "working", setIdx: 1, flatIdx: 1, skipped: false },
  "a set gone back to is never marked skipped",
);
eq(order({ A: ex([t(1), u(2), t(3)]), B: ex([o()]) }), ["B1", "A2*"], "an untick older than the last tick doesn't count");

// ─── ticks from before times were kept ───────────────────────────────────────

eq(order({ A: ex([t(), t(), o()]), B: ex([t(), o()]) }), ["B2", "A3*"], "untimed ticks: the lowest on the page counts as last");
eq(order({ A: ex([t(5), o()]), B: ex([t(), o()]) }), ["A2", "B2"], "a timed tick beats an untimed one");
eq(order({ A: ex([t(5)]), B: ex([t(5), o()]) }), ["B2"], "a tie goes to the lower row");

// ─── rows, warmups and missing logs ──────────────────────────────────────────

eq(
  nextSetOf(["A"], { A: ex([o(), o()], [t(1)]) }),
  { exId: "A", exIndex: 0, setType: "working", setIdx: 0, flatIdx: 1, skipped: false },
  "after a warmup: working set 1, drawn on the card's second row",
);
eq(order({ A: ex([o()], [o(), o()]) }, ["A"]), ["Aw1", "Aw2", "A1"], "warmups come before working sets");
eq(
  pendingSetsInOrder(IDS, { A: ex([t(1)]), C: ex([o()]) }).map(p => [p.exId, p.exIndex]),
  [["C", 2]],
  "an exercise with no log is passed over, and the others keep their places",
);
{
  const log = { A: ex([t(1), o()]), B: ex([o()]) };
  const before = JSON.stringify(log);
  pendingSetsInOrder(IDS, log);
  eq(JSON.stringify(log), before, "the log is never mutated");
}

// ─── the lock screen walks the same order ────────────────────────────────────

{
  const exercises = [
    { id: "A", name: "Bench Press", restSeconds: 90 },
    { id: "B", name: "Row", restSeconds: 60 },
    { id: "C", name: "Curl" },
  ];
  const log = { A: ex([t(1), t(2), t(3), o()]), B: ex([t(4), o(), o()]), C: ex([o()]) };
  const { queue, doneCount, totalCount } = buildLiveActivityQueue(exercises, log, () => []);
  eq(
    queue.map(q => `${q.exId}${q.setIdx + 1}`),
    ["B2", "B3", "C1", "A4"],
    "lock screen: its head is the set the page glows on, the skipped set last",
  );
  eq(queue.map(q => q.isFinal), [false, false, false, true], "lock screen: only the last pending set finishes the workout");
  eq([doneCount, totalCount], [4, 8], "lock screen: done/total counts every set");
  eq(queue[0].setLabel, "Set 2 of 3", "lock screen: set labels count the exercise's working sets");
  eq(queue[3].exerciseName, "Bench Press", "lock screen: each entry names its own exercise");
  eq(queue[0].restSeconds, 60, "lock screen: rest comes from the set's own exercise");
  eq(queue[2].restSeconds, 0, "lock screen: no rest set means none");
}
{
  // An untick in the app takes the card back with the page (user request,
  // 2026-10-28).
  const exercises = [{ id: "A", name: "Bench Press", restSeconds: 90 }, { id: "B", name: "Row", restSeconds: 60 }];
  const log = { A: ex([t(1), t(2), u(6), t(4)]), B: ex([t(5), o()]) };
  const { queue, doneCount } = buildLiveActivityQueue(exercises, log, () => []);
  eq(queue.map(q => `${q.exId}${q.setIdx + 1}`), ["A3", "B2"], "lock screen: an older set unticked in the app is the card's next set");
  eq(queue[0].setDone, [true, true, false, true], "lock screen: ...its dots keep the sets either side of it done");
  eq(doneCount, 4, "lock screen: ...and the count drops by the set unticked");
}
{
  const exercises = [{ id: "A", name: "Squat" }];
  const hints = ["20×10", "60×8", "60×8"];
  const { queue } = buildLiveActivityQueue(
    exercises,
    { A: ex([o(), o("70", "")], [o()]) },
    id => (id === "A" ? hints : []),
  );
  eq(queue.map(q => q.setLabel), ["Warmup 1", "Set 1 of 2", "Set 2 of 2"], "lock screen: warmups first, labelled as warmups");
  eq([queue[1].weight, queue[1].reps], ["60", "8"], "lock screen: an empty set previews last time's numbers for its row");
  eq([queue[2].weight, queue[2].reps], ["70", "8"], "lock screen: a typed weight wins over the hint, and the empty reps show last time's (what a tick logs, 2026-11-14)");
}
{
  // The card's dots: the lock screen ticks the queue in order, so each set
  // carries its exercise's working sets as they'll stand when it's up.
  const exercises = [
    { id: "A", name: "Bench Press" },
    { id: "B", name: "Plank", isHold: true },
  ];
  const log = { A: ex([t(1), o(), o()], [o()]), B: ex([o()]) };
  const { queue } = buildLiveActivityQueue(exercises, log, () => []);
  eq(queue.map(q => `${q.exId}${q.setType === "warmup" ? "w" : ""}${q.setIdx + 1}`), ["A2", "A3", "B1", "Aw1"],
    "lock screen dots: the queue they're read along, the skipped warmup last");
  eq(queue.map(q => q.setDone), [[true, false, false], [true, true, false], [false], [true, true, true]],
    "lock screen dots: each set shows its exercise's working sets as they'll stand when it's up");
  eq(queue.map(q => q.isHold), [false, false, true, false], "lock screen: a timed hold says so, so its reps read as seconds");
  eq(log.A.working.map(s => s.done), [true, false, false], "lock screen dots: the log itself is left alone");
  eq(queue.map(q => q.warmupDone), [[false], [false], [], [false]], "lock screen dots: ...and its warmups, the skipped one still open");
}
{
  // Two warmups (user report, 2026-10-21: no dot filled on a warmup, as
  // warmups had none): each fills, orange on the card, as the queue passes it.
  const log = { A: ex([o(), o()], [o(), o()]) };
  const { queue } = buildLiveActivityQueue([{ id: "A", name: "Squat" }], log, () => []);
  eq(queue.map(q => q.warmupDone), [[false, false], [true, false], [true, true], [true, true]],
    "lock screen dots: a warmup shows filled once it's done");
  eq(queue.map(q => q.setDone), [[false, false], [false, false], [false, false], [true, false]],
    "lock screen dots: ...and the working sets stay open through the warmups");
  eq(log.A.warmup.map(s => s.done), [false, false], "lock screen dots: the warmups in the log are left alone");
}

{
  // An untick that takes a session out of every set done gives back the rest
  // the last tick took away (user report, 2026-12-23): a double tap on the
  // lock screen at the second last set ticked the last one too, said All sets
  // done and threw the rest away, and unticking it left no rest.
  const exs = [{ id: "A", restSeconds: 90 }, { id: "B", restSeconds: 120 }];
  const all = { A: ex([t(1000), t(2000)]), B: ex([t(10_000), t(11_000)]) };
  const back = { A: ex([t(1000), t(2000)]), B: ex([t(10_000), o()]) };
  eq(restBackAfterUntick(exs, all, back, 12_000), { endMs: 130_000, totalSec: 120 },
    "rest back: unticking the last set brings back the rest of the set ticked before it, from when it was ticked");
  eq(restBackAfterUntick(exs, all, back, 129_500), null, "rest back: ...none once it has run out");
  const notAll = { A: ex([t(1000), t(2000)]), B: ex([t(10_000), t(11_000), o()]) };
  const notAllBack = { A: ex([t(1000), t(2000)]), B: ex([t(10_000), o(), o()]) };
  eq(restBackAfterUntick(exs, notAll, notAllBack, 12_000), null, "rest back: an untick mid-session leaves the rest alone");
  const ssExs = [{ id: "A", restSeconds: 90, supersetId: "s" }, { id: "B", restSeconds: 90, supersetId: "s" }];
  const ssAll = { A: ex([t(1000)]), B: ex([t(2000)]) };
  eq(restBackAfterUntick(ssExs, ssAll, { A: ex([t(1000)]), B: ex([o()]) }, 3000), null,
    "rest back: a superset's set with its partner still to do rests none, so none comes back");
  eq(restBackAfterUntick(exs, { A: ex([t(), t()]) }, { A: ex([t(), o()]) }, 3000), null,
    "rest back: a set ticked with no time gives no rest back");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  throw new Error("next-set invariants violated");
}
console.log(`\n${passed} passed, 0 failed`);
console.log("✓ next-set invariants hold");
