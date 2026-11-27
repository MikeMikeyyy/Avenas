// A group's Recent Wins (utils/groupWins.ts): a card shared as what it holds,
// a deleted session's win taken back, a row read back checked (anyone writes
// their own), and each kind said as Home's card says it, about someone else.
//
// Run:  npx tsx scripts/verify-group-wins.ts
// Exits non-zero if any assertion fails.

import type { Achievement } from "../constants/achievements";
import type { Tombstone } from "../utils/syncMerge";
import {
  MAX_TAKEN_BACK, deletedSessionIds, shownWins, winDays, winOf, winRowOf, winWhen, winWords, winnerName, winsOf, winsToShare,
  type SharedWin,
} from "../utils/groupWins";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

const NOW = new Date(2026, 10, 26, 18, 0);
const ago = (days: number, hours = 0) => new Date(NOW.getTime() - days * 86400000 - hours * 3600000).toISOString();

// ─── Shared as what the card holds ───────────────────────────────────────────
const pr: Achievement = { id: "pr:w1", earnedAt: ago(0, 2), category: "pr", workoutId: "w1", prs: [{ exerciseName: "Bench Press", valueKg: 100, prevKg: 97.5 }] };
const reps: Achievement = { id: "reps:w2", earnedAt: ago(1), category: "reps", workoutId: "w2", repPrs: [{ exerciseName: "Pull-Up", weightKg: 0, reps: 12, prevReps: 10 }] };
const workouts: Achievement = { id: "workouts:100", earnedAt: ago(3), category: "workouts", workoutId: "w3", count: 100 };
const program: Achievement = { id: "program:p1:2026-09-01", earnedAt: ago(5), category: "program", programId: "p1", programName: "Strength Block", totalWeeks: 8 };
const streak: Achievement = { id: "streak:30:2026-11-20", earnedAt: ago(40), category: "streak", days: 30 };

eq(winRowOf(pr), { id: "pr:w1", kind: "pr", earned_at: pr.earnedAt, workout_id: "w1", payload: { prs: [{ exerciseName: "Bench Press", valueKg: 100, prevKg: 97.5 }] } },
  "a PR: its lifts and weights, its session");
eq([winRowOf(program).workout_id, winRowOf(program).payload], [null, { programName: "Strength Block", totalWeeks: 8 }], "a program: its name and length, no session");
eq(winRowOf(streak).payload, { days: 30 }, "a streak: its days");

const tombstones: Tombstone[] = [
  { k: "workouts", id: "w2", at: ago(0, 1) },
  { k: "programs", id: "p1", at: ago(0, 1) },
  { k: "workouts", id: "w-old", at: ago(45) },
];
eq(deletedSessionIds(tombstones, NOW), ["w2"], "taken back: sessions deleted in the last 30 days, never a program's tombstone");
eq(deletedSessionIds(Array.from({ length: 150 }, (_, i) => ({ k: "workouts" as const, id: `d${i}`, at: ago(0, i % 24) })), NOW).length, MAX_TAKEN_BACK,
  "taken back: the newest, one call's worth");
eq(winsToShare([pr, reps, workouts, program, streak], ["w2"], NOW).map(r => r.id), ["pr:w1", "workouts:100", "program:p1:2026-09-01"],
  "shared: the cards of the last 30 days, never one whose session was deleted");

// ─── Read back, checked ──────────────────────────────────────────────────────
const row = (kind: string, payload: unknown, over: Record<string, unknown> = {}) =>
  ({ user_id: "u1", id: "x", kind, payload, earned_at: ago(0, 1), ...over });
eq(winOf(row("pr", { prs: [{ exerciseName: "Squat", valueKg: 140, prevKg: 135 }] }))?.kind, "pr", "a PR reads back");
eq(winOf(row("pr", { prs: [] })), null, "a PR with no lifts: not a win");
eq(winOf(row("pr", { prs: [{ exerciseName: "Squat", valueKg: "lots", prevKg: 1 }] })), null, "a PR whose weight isn't a number: not a win");
eq(winOf(row("hack", { anything: true })), null, "a kind this app doesn't know: not shown");
eq(winOf(row("workouts", { count: -4 })), null, "a count below one: not a win");
eq(winOf(row("streak", { days: 30 }, { earned_at: "whenever" })), null, "an unreadable date: not a win");
eq((winOf(row("program", { programName: "x".repeat(500), totalWeeks: 8 })) as Extract<SharedWin, { kind: "program" }>).programName.length, 80,
  "a name too long for any program: cut to what one can be");
eq(winOf(row("reps", { repPrs: [{ exerciseName: "Plank", weightKg: 0, reps: 90, prevReps: 60, hold: true, sneaky: "x" }] })),
  { userId: "u1", id: "x", earnedAt: row("reps", null).earned_at, kind: "reps", repPrs: [{ exerciseName: "Plank", weightKg: 0, reps: 90, prevReps: 60, hold: true }] },
  "a rep PR keeps what it says, nothing else");

// ─── In words ────────────────────────────────────────────────────────────────
const said = (a: Achievement, isMe = false, isKg = true) => {
  const w = winOf({ user_id: "u1", ...winRowOf(a) })!;
  return winWords(w, { name: "Sam Kerr", isMe }, isKg);
};
eq([said(pr).title, said(pr).detail], ["Sam set a PR", "Bench Press · 100 kg, up from 97.5 kg"], "a PR, by their first name, as Home's card says it");
eq(said(pr, false, false).detail, "Bench Press · 220.5 lbs, up from 215 lbs", "in the viewer's unit");
eq(said(pr, true).title, "You set a PR", "your own: You");
const three: Achievement = { ...pr, prs: [
  { exerciseName: "Squat", valueKg: 140, prevKg: 135 }, { exerciseName: "Deadlift", valueKg: 180, prevKg: 177.5 }, { exerciseName: "Barbell Row", valueKg: 90, prevKg: 87.5 },
] };
eq([said(three).title, said(three).detail, said(three).lines.length], ["Sam set 3 PRs", "Squat, Deadlift, Barbell Row", 3], "several PRs: one row, each named when it's opened");
eq([said(reps).title, said(reps).detail], ["Sam set a rep PR", "Pull-Up · 12 reps, up from 10"], "a rep PR");
eq([said(workouts).title, said(workouts, true).title], ["Sam logged their 100th workout", "You logged your 100th workout"], "a workout milestone");
eq([said(program).title, said(program).detail], ["Sam finished a program", "Strength Block · all 8 weeks"], "a finished program");
eq(said(streak).title, "Sam hit a 30-day streak", "a streak");
eq([winnerName("  ", false), winnerName("Priya Nair", false)], ["Someone", "Priya"], "a name: the first, or Someone");

eq([winWhen(ago(0, 0.5), NOW), winWhen(ago(0, 2), NOW), winWhen(ago(1), NOW)], ["30m", "2h", "Yesterday"], "when: minutes, hours, yesterday");
eq(winWhen(ago(3), NOW), "Mon", "when: a weekday this past week");
eq(winWhen(ago(12), NOW), "14 Nov", "when: a date before that");

// ─── See all ─────────────────────────────────────────────────────────────────
const asWin = (a: Achievement, userId = "u1") => winOf({ user_id: userId, ...winRowOf(a) })!;
const all = [asWin(workouts), asWin(pr), asWin(reps), asWin(program)];
eq(winDays(all, NOW).map(d => [d.label, d.wins.map(w => w.kind)]), [["TODAY", ["pr"]], ["YESTERDAY", ["reps"]], ["MONDAY", ["workouts"]], ["SATURDAY", ["program"]]],
  "by day, newest first");
eq([winsOf(all, "prs").map(w => w.kind), winsOf(all, "milestones").map(w => w.kind), winsOf(all, "programs").map(w => w.kind)],
  [["pr", "reps"], ["workouts"], ["program"]], "the filters: PRs (rep PRs too), milestones, programs");
eq(shownWins([asWin(pr, "in"), asWin(reps, "left"), asWin(workouts, "blocked")], new Set(["in", "blocked"]), new Set(["blocked"])).map(w => w.userId), ["in"],
  "shown: only people still in the group, never anyone I've blocked");

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  throw new Error("group wins invariants violated");
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ a group's wins are shared, read back and said as they should be");
