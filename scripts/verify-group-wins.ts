// A group's Group Activity (utils/groupWins.ts; Recent Wins until 0079): a
// card shared as what it holds, a deleted session's win taken back, a row read
// back checked (anyone writes their own), each kind in one line of key words
// ("a" or "an" as it's said), the week's numbers, and a shared workout: its
// row, its words, its filters, and its session's PRs and milestone folded
// into it, never shown twice; and nothing reading a group's activity sends a
// notification.
//
// Run:  npx tsx scripts/verify-group-wins.ts
// Exits non-zero if any assertion fails.

import type { Achievement } from "../constants/achievements";
import type { Tombstone } from "../utils/syncMerge";
import {
  MAX_TAKEN_BACK, aOrAn, compactNumber, deletedSessionIds, foldedWins, headlineText, prsIn, sessionRowOf, sessionWin, sessionWinId,
  shownWins, weekRecapStats, weekTotals, weekWins, winDays, winHeadline, winOf, winRowOf, winWhen, winnerName, winsOf, winsToShare,
  type SharedWin,
} from "../utils/groupWins";
import { storyPayload, type WorkoutStory } from "../utils/workoutStory";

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
  { userId: "u1", id: "x", earnedAt: row("reps", null).earned_at, workoutId: null, kind: "reps", repPrs: [{ exerciseName: "Plank", weightKg: 0, reps: 90, prevReps: 60, hold: true }] },
  "a rep PR keeps what it says, nothing else");
eq(winOf(row("pr", { prs: [{ exerciseName: "Squat", valueKg: 140, prevKg: 135 }] }, { workout_id: "w7" }))?.workoutId, "w7",
  "a win names its session (0079 returns it), for a shared workout to fold it in");

// ─── When, and by whom ───────────────────────────────────────────────────────
const three: Achievement = { ...pr, prs: [
  { exerciseName: "Squat", valueKg: 140, prevKg: 135 }, { exerciseName: "Deadlift", valueKg: 180, prevKg: 177.5 }, { exerciseName: "Barbell Row", valueKg: 90, prevKg: 87.5 },
] };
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

// ─── A shared workout ────────────────────────────────────────────────────────
const story = (over: Partial<WorkoutStory> = {}): WorkoutStory => ({
  name: "Push Day", number: 47, durationSeconds: 52 * 60, volumeKg: 6780, volumeChange: 6, sets: 18,
  prs: [{ kind: "weight", name: "Bench Press", kg: 100, prevKg: 97.5 }],
  records: [], firsts: [],
  exercises: [{ name: "Bench Press", sets: 4, best: { kg: 100, reps: 5 }, mark: "pr" }],
  muscles: [{ group: "Chest", sets: 8 }],
  ...over,
});
const done = { id: "w1", completedAt: ago(0, 2) };
const shared = sessionRowOf(done, story(), "g1");
eq([shared.id, shared.kind, shared.group_id, shared.workout_id, shared.earned_at], [sessionWinId("w1", "g1"), "session", "g1", "w1", done.completedAt],
  "a shared workout: one row a group, its session, when it was finished");
eq(shared.id, "session:w1:g1", "its id: its session and its group, so Undo takes it back from that group alone");
eq(shared.payload, storyPayload(story()), "it carries its story as shared");
const asShared = (s: WorkoutStory, userId = "u1", workoutId = "w1", groupId = "g1") =>
  winOf({ user_id: userId, ...sessionRowOf({ id: workoutId, completedAt: ago(0, 2) }, s, groupId) })!;
const back = asShared(story());
eq([back.kind, back.workoutId, back.kind === "session" ? back.story : null], ["session", "w1", story()], "read back as it was shared");
eq(winOf(row("session", storyPayload(story()))), null, "a shared workout that doesn't name its session: not shown");
eq(winOf(row("session", { name: "Push Day" }, { workout_id: "w1" })), null, "a story missing its numbers: not shown");

// Folded: a PR shows once, in the workout it was set in.
const sessionPr = asWin(pr, "u1"); // pr:w1, Sam's, session w1
const sessionReps: Achievement = { ...reps, id: "reps:w1", workoutId: "w1" };
const sessionMilestone: Achievement = { ...workouts, workoutId: "w1" };
const finishedProgram = asWin(program, "u1");
const withProgram = asShared(story({ program: { name: "Strength Block", weeks: 8, winId: program.id } }));
const feed = [withProgram, sessionPr, asWin(sessionReps, "u1"), asWin(sessionMilestone, "u1"), finishedProgram];
eq(foldedWins(feed).map(w => w.id), [withProgram.id], "its session's PR, rep PR, milestone and finished program: in its row, never rows of their own");
const othersPr = asWin(pr, "u2"); // someone else's session that happens to share the id
const earlierPr = asWin({ ...pr, id: "pr:w0", workoutId: "w0" }, "u1");
const streakWin = asWin(streak, "u1");
eq(foldedWins([back, othersPr, earlierPr, streakWin]).map(w => w.id), [back.id, othersPr.id, earlierPr.id, streakWin.id],
  "only its own session's: another member's, another session's and a streak stay");
eq(foldedWins([sessionPr, asWin(sessionMilestone, "u1")]).map(w => w.id), [sessionPr.id, sessionMilestone.id],
  "in a group it wasn't shared to, the PR and milestone show as before");
eq(shownWins([back, sessionPr], new Set(["u1"]), new Set()).map(w => w.kind), ["session"], "shown: folded, so the PR is there once");
eq(winsOf(foldedWins(feed), "prs").map(w => w.kind), ["session"], "PRs: the workout that set them");
eq([winsOf([back], "workouts").length, winsOf([back], "milestones").length, winsOf([back], "programs").length], [1, 0, 0],
  "a plain workout is under Workouts alone");
eq([winsOf([withProgram], "programs").length, winsOf([asShared(story({ number: 100 }))], "milestones").length], [1, 1],
  "a workout that finished a program or hit a milestone is under those too");
eq(winsOf([asShared(story({ prs: [] }))], "prs").length, 0, "one with no PRs isn't under PRs");
eq([sessionWin([sessionPr, back], "u1", back.id)?.id, sessionWin([sessionPr], "u1", sessionPr.id), sessionWin(undefined, "u1", back.id)],
  [back.id, null, null], "opening one: a shared workout, never another kind");

// ─── Key words (user request, 2026-12-10: "less info and more of the key words") ──
{
  const sam = { name: "Sam Kerr", isMe: false };
  const line = (w: SharedWin, who = sam, isKg = true) => headlineText(winHeadline(w, who, isKg));
  const keys = (w: SharedWin) => winHeadline(w, sam, true).what.filter(p => p.key).map(p => p.text);
  eq(line(asWin(pr)), "Sam hit a Bench Press PR · 100 kg", "a PR in a line: who, the lift, its new best");
  eq(keys(asWin(pr)), ["Bench Press PR"], "...what it was standing out");
  eq(line(asWin(pr), sam, false), "Sam hit a Bench Press PR · 220.5 lbs", "...in the viewer's unit");
  eq(line(asWin(pr), { name: "Sam Kerr", isMe: true }), "You hit a Bench Press PR · 100 kg", "...your own: You");
  eq([line(asWin(three)), winHeadline(asWin(three), sam, true).lines.length], ["Sam hit 3 PRs", 3], "several PRs: how many, each when it's opened");
  eq(line(asWin(reps)), "Sam hit a Pull-Up rep PR · 12 reps", "a rep PR");
  eq(line(asWin({ ...pr, prs: [{ exerciseName: "Assisted Dip", valueKg: 20, prevKg: 25 }] })), "Sam hit an Assisted Dip PR · 20 kg assistance",
    "an assisted lift's PR: its help");
  eq(line(asWin({ ...pr, prs: [{ exerciseName: "Assisted Dip", valueKg: 0, prevKg: 5 }] })).endsWith("· no assistance"), true, "...none at all");
  eq(line(asWin({ ...reps, repPrs: [{ exerciseName: "Inverted Row", weightKg: 0, reps: 15, prevReps: 12 }] })), "Sam hit an Inverted Row rep PR · 15 reps",
    "a or an by the lift's name");
  eq([line(asWin({ ...streak, days: 800 })), line(asWin({ ...streak, days: 100 }))], ["Sam hit an 800-day streak", "Sam hit a 100-day streak"],
    "...and by the streak's number");
  // "a" or "an", by how it's said: the library's lifts that start with a
  // vowel or a letter said alone, a name typed in capitals, a number.
  const articles: [string, "a" | "an"][] = [
    ["Bench Press", "a"], ["Incline Bench Press", "an"], ["Overhead Press", "an"], ["Arnold Press", "an"], ["Ab Wheel Rollout", "an"],
    ["Elliptical", "an"], ["EZ-Bar Curl", "an"], ["L-Sit", "an"], ["T-Bar Row", "a"], ["JM Press", "a"], ["V-Up", "a"], ["Z Press", "a"],
    ["90/90 Hip Stretch", "a"], ["Upright Row", "an"], ["One-Arm Row", "a"], ["Unilateral Press", "a"], ["RDL", "an"], ["SSB Squat", "an"],
    ["HIIT Circuit", "a"], ["SQUAT", "a"], ["AMRAP Finisher", "an"], ["hip thrust", "a"],
    ["8", "an"], ["11", "an"], ["18", "an"], ["80", "an"], ["800", "an"], ["10", "a"], ["30", "a"], ["100", "a"], ["110", "a"], ["180", "a"], ["11000", "an"],
  ];
  for (const [words, want] of articles) eq(aOrAn(words), want, `${want} ${words}`);
  eq([line(asWin(workouts)), line(asWin(workouts), { name: "Sam", isMe: true })], ["Sam logged their 100th workout", "You logged your 100th workout"], "a workout milestone");
  eq(line(asWin(program)), "Sam finished Strength Block · 8 weeks", "a finished program");
  eq(line(asWin(streak)), "Sam hit a 30-day streak", "a streak");
  eq(line(back), "Sam finished Push Day · 1 PR", "a shared workout: its name, then its PRs");
  eq(keys(back), ["Push Day"], "...its name standing out");
  eq(line(asShared(story({ prs: [] }))), "Sam finished Push Day", "...no PRs: its name alone");
  eq(line(asShared(story({ number: 100 }))), "Sam finished Push Day · 100th workout", "...its milestone over its PRs");
  eq(line(asShared(story({ program: { name: "Strength Block", weeks: 8, winId: program.id } }))), "Sam finished Push Day · Strength Block done",
    "...the program it finished over everything");
  for (const w of [asWin(pr), asWin(three), asWin(reps), asWin(workouts), asWin(program), asWin(streak), back]) {
    eq(line(w).includes("—"), false, `no em dash in "${line(w)}"`);
  }

  // The week (WeekRecap): its numbers, from what's shared to the group.
  const sharedBy = (userId: string, workoutId: string, completedAt: string, s: WorkoutStory) =>
    winOf({ user_id: userId, ...sessionRowOf({ id: workoutId, completedAt }, s, "g1") })!;
  const pull = story({ name: "Pull Day", volumeKg: 5220, prs: [] });
  const feedOf = [
    asWin(pr, "u1"), asWin(reps, "u2"), asWin(workouts, "u1"), asWin(program, "u3"), asWin(streak, "u2"),
    sharedBy("u4", "w9", ago(0, 3), story()), sharedBy("u1", "w8", ago(1), pull),
  ];
  const week = weekTotals(feedOf, NOW);
  eq(weekWins(feedOf, NOW).length, 6, "the week: the last seven days (the 30-day streak was 40 days ago)");
  eq(week, { workouts: 5, prs: 3, volumeKg: 12000 },
    "its numbers: the workouts seen (two shared, three a card came from), every PR (a card's, a shared workout's), the weight of the workouts shared");
  eq(weekTotals([sharedBy("u1", "w8", ago(1), pull), asWin(pr, "u1"), asWin(reps, "u1")], NOW).workouts, 3,
    "one workout shared and two more that set PRs: 3 workouts, never the shared one alone (user: \"call it workouts when we have more than 1 done\")");
  eq(weekTotals([asWin(pr, "u1"), asWin({ ...reps, id: "reps:w1", workoutId: "w1" }, "u1"), sharedBy("u1", "w1", ago(0, 2), story())], NOW).workouts, 1,
    "a workout once: its PR card, its rep PR card and it shared");
  eq(weekTotals([asWin(pr, "u1"), asWin(pr, "u2")], NOW).workouts, 2, "...by whose it is: two people's sessions are two");
  eq(weekTotals([asWin(program), asWin({ ...streak, earnedAt: ago(2) })], NOW).workouts, 0, "a program finished and a streak: no workout of their own");
  eq(weekTotals([], NOW), { workouts: 0, prs: 0, volumeKg: 0 }, "...a quiet week: nothing");
  eq(weekRecapStats(week, true), [{ value: "5", label: "Workouts" }, { value: "3", label: "PRs" }, { value: "12k", label: "kg lifted" }],
    "as shown: workouts, PRs, kg lifted");
  eq(weekRecapStats(week, false)[2], { value: "26.5k", label: "lbs lifted" }, "...in the viewer's unit");
  eq(weekRecapStats({ workouts: 1, prs: 1, volumeKg: 0 }, true).map(s => `${s.value} ${s.label}`), ["1 Workout", "1 PR", "0 kg lifted"], "one of each: singular");
  eq([780, 6780, 9999.6, 12480, 999960, 1234567].map(compactNumber), ["780", "6,780", "10k", "12.5k", "1M", "1.2M"], "a big number, short");
  eq([prsIn(asWin(three)), prsIn(back), prsIn(asWin(streak))], [3, 1, 0], "the PRs in a win");
}

// ─── Nobody's phone rings for someone else's win or workout ──────────────────
// (user request, 2026-12-10): a group's members see them in Group Activity
// alone. What reads or keeps a group's activity (lib/groupWins.ts and every
// file importing it, utils/groupWins.ts or utils/winsStore.ts) never sends a
// notification; the server's side is verify-db's (22). Your own achievements'
// notification (utils/achievementStore.ts) is no part of it.
/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
const fs = require("node:fs") as {
  readdirSync(dir: string, opts: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
  readFileSync(file: string, enc: "utf8"): string;
};
const nodePath = require("node:path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */
declare const __dirname: string;
const ROOT = nodePath.join(__dirname, "..");
function sourcesIn(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = nodePath.join(dir, e.name);
    if (e.isDirectory()) return sourcesIn(full);
    return /\.tsx?$/.test(e.name) ? [full] : [];
  });
}
const READS_ACTIVITY = /from "(?:\.{1,2}\/)+(?:lib|utils)\/(?:groupWins|winsStore)"|from "\.\/(?:groupWins|winsStore)"/;
const NOTIFIES = /expo-notifications|notificationScheduler|scheduleNotificationAsync|presentNotificationAsync|notifyAchievement/;
const readers = ["app", "components", "contexts", "hooks", "lib", "utils"]
  .flatMap(dir => sourcesIn(nodePath.join(ROOT, dir)))
  .map(file => ({ name: file.slice(ROOT.length + 1).replace(/\\/g, "/"), source: fs.readFileSync(file, "utf8") }))
  .filter(f => f.name === "lib/groupWins.ts" || READS_ACTIVITY.test(f.source));
eq(["lib/groupWins.ts", "utils/winsStore.ts", "app/trainer/group/[id]/wins.tsx", "components/trainer/WinRow.tsx"]
  .every(n => readers.some(f => f.name === n)), true, "the check finds what reads a group's activity");
eq(readers.filter(f => NOTIFIES.test(f.source)).map(f => f.name), [],
  "no notification for someone's win or workout: nothing reading a group's activity sends one");

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  throw new Error("group wins invariants violated");
}
console.log(`${passed} passed, 0 failed`);
console.log("✓ a group's activity is shared, read back, folded and said as it should be");
