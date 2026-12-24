// A group's board (utils/groupBoard.ts; migrations 0081 and 0082): a post read back
// checked (another phone wrote it), the order a board is shown in and what of
// it the group's page shows, who may do what to a post, where the group is with
// its program, which of my programs is my copy and whether it's still the
// same training, one I've finished told apart from the one to do (utils/
// programCopies.ts), what's left once that program's cancelled, when a poll is over
// and how long it has left, a poll's answers as they're written (typed, or
// programs), and every word of it. The calls and the database's own rules are verify-db section 24;
// joining and leaving, verify-board-flows.
//
// Run:  npx tsx scripts/verify-group-board.ts
// Exits non-zero if any assertion fails.

import type { Exercise, SavedProgram } from "../constants/programs";
import {
  BOARD_BODY_MAX, FIRST_ANSWERS, POLL_ANSWERS_MAX, POLLS_FULL_TITLE, PROGRAM_QUESTION, answerWords, answersIn, answersOf, boardOnGroupPage, boardOrder, boardOrigin, boardPostOf, boardSays,
  pollsFull, boardSnapshotOf, bylineOf, earliestGroupStart, endsOnLabel, finishedLine, goesLine, groupStartFor, groupBoardOf, isOver, isPostGone, joinStart, joinedLine, lineOf, myCopyOf, myFinishedOf, pinsByItself,
  pollEndLine, pollEndOf, pollEndedAt, pollOpen, pollReady, pollTotal, pollWinners, postActions, programRoom, programStage, programsIn, runDates, sameProgramming, stageLabel,
  boardDeclineWords, canDecline, declinedIt, declinedLine, pinFree, pinRowSub, withMyDecline,
  startButton, stoppedLine, voteSender, votesLine, withAnswer, withMyVote, withOlder, withPost, withPrograms, withoutAnswer, withoutBlocked, withoutBox, withoutPost, wordsOf,
  type AnswerBox, type BoardPoll, type BoardPost, type BoardProgram, type GroupBoard,
} from "../utils/groupBoard";
import { acceptedWords, copiesOf, copyFor, copyInUse, finishedOn, gaveUp, lastFinished, timeLabel, timeThrough } from "../utils/programCopies";
import { toYMD } from "../utils/dates";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

// Sunday 13 December 2026, in the afternoon.
const NOW_DATE = new Date(2026, 11, 13, 14, 30);
const NOW = NOW_DATE.getTime();
const TODAY = "2026-12-13";
const HOUR = 3600000;
const DAY = 24 * HOUR;
const at = (days: number, hours = 0) => new Date(NOW + days * DAY + hours * HOUR).toISOString();

const program = (over: Partial<BoardProgram> = {}): BoardProgram =>
  ({ id: "p1", name: "Strength Block", weeks: 8, days: 4, cycleDays: 7, startsOn: null, joined: [], ...over });
const poll = (over: Partial<BoardPoll> = {}): BoardPoll =>
  ({ options: ["Monday", "Friday", "Sunday"], votes: [0, 0, 0], voters: [[], [], []], mine: null, closesAt: null, closedAt: null, open: true, ...over });
const post = (id: string, over: Partial<BoardPost> = {}): BoardPost =>
  ({ id, body: "Morning all", pinned: false, createdAt: at(-1), editedAt: null, author: { id: "coach", name: "Jordan" }, program: null, poll: null, ...over });

// ─── Read back, checked ──────────────────────────────────────────────────────
const raw = {
  id: "x1", kind: "post", body: " Let's go ", pinned: true, createdAt: "2026-12-13T09:00:00Z", editedAt: null,
  author: { id: "coach", name: " Jordan ", photo: "https://p/1" },
  program: { id: "p1", name: "Strength Block", weeks: 8, days: 4, cycleDays: 7, startsOn: "2027-01-04", joined: ["a", "b", "a", 3, ""] },
  poll: null,
};
eq(boardPostOf(raw), {
  id: "x1", body: "Let's go", pinned: true, createdAt: "2026-12-13T09:00:00Z", editedAt: null,
  author: { id: "coach", name: "Jordan", photoUri: "https://p/1" },
  program: { id: "p1", name: "Strength Block", weeks: 8, days: 4, cycleDays: 7, startsOn: "2027-01-04", joined: ["a", "b"] },
  poll: null,
}, "a post with a program reads back, trimmed, nobody on it twice");
eq(boardPostOf({ ...raw, program: { ...raw.program, weeks: null } })?.program, null, "a program it can't say the length of isn't shown as one");
eq(boardPostOf({ ...raw, program: { ...raw.program, weeks: null } })?.body, "Let's go", "...and its words still are");
eq(boardPostOf({ ...raw, body: "", program: { ...raw.program, name: "  " } }), null, "a post with neither words nor a program it can say is nothing");
eq([
  boardPostOf(null), boardPostOf("x"), boardPostOf([]), boardPostOf({ ...raw, id: null }), boardPostOf({ ...raw, author: null }),
  boardPostOf({ ...raw, author: { name: "No id" } }), boardPostOf({ ...raw, createdAt: "soon" }), boardPostOf({ ...raw, kind: "event" }),
], [null, null, null, null, null, null, null, null], "nothing a post must have is guessed at, and a kind from a later build isn't a message");
eq([boardPostOf({ ...raw, author: { id: "c", name: "" } })?.author, boardPostOf({ ...raw, program: { ...raw.program, startsOn: "04/01/2027" } })?.program?.startsOn],
  [{ id: "c", name: "Someone" }, null], "a nameless author is Someone, a start that isn't a day is no day");
eq(boardPostOf({ ...raw, body: "x".repeat(5000) })?.body.length, BOARD_BODY_MAX, "words are never longer than a post can be");

const rawPoll = {
  ...raw, kind: "poll", body: "Which day?", pinned: false, program: null,
  poll: { options: ["Mon", "Fri"], votes: [2, "x"], voters: [["a", "b", "a", 3, ""], null], mine: 1, closesAt: "2026-12-20T23:59:59Z", closedAt: null, open: true },
};
eq(boardPostOf(rawPoll)?.poll, { options: ["Mon", "Fri"], votes: [2, 0], voters: [["a", "b"], []], mine: 1, closesAt: "2026-12-20T23:59:59Z", closedAt: null, open: true },
  "a poll reads back, a count that isn't one as none, nobody on an answer twice");
eq(boardPostOf({ ...rawPoll, poll: { ...rawPoll.poll, voters: undefined } })?.poll?.voters, [[], []], "...and one that doesn't say who picked what shows nobody");
eq([
  boardPostOf({ ...rawPoll, body: "" }), boardPostOf({ ...rawPoll, poll: null }), boardPostOf({ ...rawPoll, poll: { ...rawPoll.poll, options: ["One"] } }),
  boardPostOf({ ...rawPoll, poll: { ...rawPoll.poll, options: ["One", 2] } }), boardPostOf({ ...rawPoll, poll: { ...rawPoll.poll, options: ["1", "2", "3", "4", "5", "6", "7"] } }),
], [null, null, null, null, null], "a poll with no question, or not two to six answers, isn't shown");
eq(boardPostOf({ ...rawPoll, poll: { ...rawPoll.poll, mine: 7 } })?.poll?.mine, null, "my answer is one of its answers or none");
eq([groupBoardOf(null), groupBoardOf({ posts: "x" })], [null, null], "someone not in the group has no board");
eq(groupBoardOf({ posts: [raw, { junk: 1 }, rawPoll], next: "2026-12-01T00:00:00Z" }),
  { posts: [boardPostOf(raw), boardPostOf(rawPoll)], next: "2026-12-01T00:00:00Z" }, "a board keeps what it can say and drops the rest");

// ─── The order it's in ───────────────────────────────────────────────────────
const a = post("a", { createdAt: at(-1) });
const b = post("b", { createdAt: at(-3), pinned: true });
const c = post("c", { createdAt: at(-5), poll: poll() });
const d = post("d", { createdAt: at(-2), poll: poll({ open: false, closedAt: at(-1) }) });
const ids = (ps: readonly BoardPost[]) => ps.map(p => p.id);
eq(ids(boardOrder([a, b, c, d], NOW)), ["b", "c", "a", "d"], "pinned, then polls still open, then the rest newest first");
eq(ids(boardOrder([a, post("e", { createdAt: at(-9), poll: poll({ closesAt: at(0, -1) }) })], NOW)), ["a", "e"], "a poll whose time has gone since it was read isn't open");
eq(withPost([a, b, c], { ...a, pinned: true }).map(p => [p.id, p.pinned]), [["a", true], ["b", false], ["c", false]], "a pin takes the pin off whatever had it");
eq(ids(withPost([a, b], post("n", { createdAt: at(0) }))), ["n", "a", "b"], "a new one goes in by when it was posted");
eq(withPost([a, b, c], { ...a, body: "Changed" }).map(p => [p.id, p.body, p.pinned]), [["a", "Changed", false], ["b", "Morning all", true], ["c", "Morning all", false]],
  "a changed one takes its own place, and the pin stays where it was");
eq(ids(withoutPost([a, b, c], "b")), ["a", "c"], "a deleted one goes");
const older: GroupBoard = { posts: [b, post("z", { createdAt: at(-40) })], next: null };
eq([ids(withOlder({ posts: [a, b], next: at(-3) }, older).posts), withOlder({ posts: [a, b], next: at(-3) }, older).next], [["a", "b", "z"], null],
  "older posts go after, one that came with the first page not twice");
eq([ids(withOlder({ posts: [a], next: at(-2) }, { posts: [post("y", { createdAt: at(-2) }), post("w", { createdAt: at(-8) }), post("w", { createdAt: at(-8) })], next: null }).posts),
  ids(withOlder({ posts: [a], next: null }, older).posts)], [["a", "w"], ["a"]], "...and what the first page has passed and doesn't have was deleted");

// ─── Someone I've blocked ────────────────────────────────────────────────────
// On this phone alone until the block has reached the server, which leaves
// them out itself (verify-db section 24).
const theirs = post("theirs", { author: { id: "gone", name: "Alex" }, pinned: true, program: program({ joined: ["me"] }) });
const withThem = post("mix", { program: program({ joined: ["me", "gone", "sam"] }) });
const board: GroupBoard = { posts: [a, theirs, withThem], next: at(-1) };
const hidden = withoutBlocked(board, new Set(["gone"]));
eq(ids(hidden.posts), ["a", "mix"], "nothing they posted shows, pinned or not");
eq(hidden.posts[1].program?.joined, ["me", "sam"], "...nor are they among who's doing a program");
eq([hidden.next, withThem.program?.joined.length, board.posts.length], [at(-1), 3, 3], "...and the board the page keeps is left as it was read");
const theyVoted = withoutBlocked({ posts: [post("v", { poll: poll({ votes: [2, 1, 0], voters: [["gone", "sam"], ["me"], []] }) })], next: null }, new Set(["gone"])).posts[0].poll;
eq([theyVoted?.votes, theyVoted?.voters], [[2, 1, 0], [["sam"], ["me"], []]], "...nor on the answer they picked, which keeps its count");
eq(withoutBlocked(board, new Set()) === board, true, "with nobody blocked it's the same board");
eq(boardOnGroupPage(hidden, NOW).pinned, null, "a pin of theirs isn't on my board");

// ─── What the group's page shows ─────────────────────────────────────────────
const page = (posts: BoardPost[], next: string | null = null) => {
  const s = boardOnGroupPage({ posts, next }, NOW);
  return { pinned: s.pinned?.id ?? null, polls: ids(s.polls), latest: s.latest?.id ?? null, more: s.more };
};
eq(page([]), { pinned: null, polls: [], latest: null, more: false }, "an empty board shows nothing");
eq(page([a, b, c]), { pinned: "b", polls: ["c"], latest: "a", more: false }, "the pinned post, the open poll under it, the newest message; all of it, so no See All");
eq(page([a, b, c, post("old", { createdAt: at(-6) })]).more, true, "...See All once there's another");
eq(page([a], at(-1)).more, true, "...or once there are older ones still to read");
eq(page([b, post("quiet", { createdAt: at(-20) })]), { pinned: "b", polls: [], latest: null, more: true }, "a message from weeks ago isn't news beside a pinned post");
eq(page([post("quiet", { createdAt: at(-20) }), post("older", { createdAt: at(-30) })]).latest, "quiet", "...but a quiet board shows the last thing said");
eq(page([d]), { pinned: null, polls: ["d"], latest: null, more: false }, "a poll just closed shows its result");
eq(page([a, post("done", { createdAt: at(-9), poll: poll({ open: false, closesAt: at(-3) }) })]), { pinned: null, polls: [], latest: "a", more: true },
  "...for two days, then it's behind See All");
eq(page([post("old", { createdAt: at(-30), poll: poll({ open: false, closesAt: at(-20) }) }), post("older", { createdAt: at(-40), poll: poll({ open: false, closesAt: at(-35) }) })]),
  { pinned: null, polls: ["old"], latest: null, more: true }, "...unless it's all there is: a board with anything on it shows something");
eq(page([1, 2, 3, 4].map(n => post(`q${n}`, { createdAt: at(-n), poll: poll() }))), { pinned: null, polls: ["q1", "q2", "q3"], latest: null, more: true },
  "three polls at the most");

// ─── Three polls running at a time (0083) ────────────────────────────────────
const openPolls = (n: number, over: Partial<Parameters<typeof poll>[0]> = {}) => Array.from({ length: n }, (_, i) => post(`r${i}`, { poll: poll(over) }));
eq([pollsFull([], NOW), pollsFull([a, b, ...openPolls(2)], NOW), pollsFull([a, b, ...openPolls(3)], NOW), pollsFull(openPolls(4), NOW)], [false, false, true, true],
  "there's room for a poll till three are running, and a group with more already has none");
eq([pollsFull([...openPolls(2), d], NOW), pollsFull([...openPolls(2), ...openPolls(1, { closesAt: at(0, -1) })], NOW), pollsFull([...openPolls(2), ...openPolls(1, { closesAt: at(1) })], NOW)], [false, false, true],
  "...one that's over doesn't count, closed by hand or its end gone by since the board was read");
eq([POLLS_FULL_TITLE, boardSays(new Error("polls_running"), "x")],
  ["3 polls are running", "A group can have up to 3 polls running at a time. Close one, or wait for one to end, then start another."],
  "...and New Poll says why, as the server does if another trainer has just started the last one");
eq(page([post("prog", { createdAt: at(-1), program: program() })]).latest, "prog", "a program nobody pinned is the newest message's line");

// ─── Who may do what ─────────────────────────────────────────────────────────
const OWNER = { uid: "owner", owns: true, coaches: true };
const COACH = { uid: "coach", owns: false, coaches: true };
const COACH2 = { uid: "coach2", owns: false, coaches: true };
const MEMBER = { uid: "me", owns: false, coaches: false };
const WAS_COACH = { uid: "coach", owns: false, coaches: false };
eq(postActions(a, COACH, NOW), ["edit", "pin", "delete"], "my own message, as a trainer");
eq(postActions(b, COACH, NOW), ["poll", "edit", "unpin", "delete"], "my own pinned one: a poll under it too");
eq(postActions(a, OWNER, NOW), ["pin", "report", "delete"], "a trainer's, to the owner: never to edit");
eq(postActions(b, COACH2, NOW), ["poll", "report"], "another trainer's pinned one: a poll under it, never theirs to unpin (0085)");
eq(postActions(a, MEMBER, NOW), ["report"], "a member can only report one");
eq(postActions(a, WAS_COACH, NOW), ["delete"], "once I'm no longer a trainer there, mine is only mine to delete");
eq(postActions(a, { ...MEMBER, uid: null }, NOW), [], "nothing till it's known who I am");
eq(postActions(c, COACH, NOW), ["end", "close", "delete"], "my own poll: its end, close it now, delete it");
eq(postActions(c, OWNER, NOW), ["end", "close", "report", "delete"], "any poll, to the owner");
eq(postActions(c, COACH2, NOW), ["report"], "another trainer's poll isn't mine to run");
eq(postActions(d, COACH, NOW), ["delete"], "one that's closed has nothing left to change");

// Pinning (0085): whoever put it up, or the owner, and only the owner over
// someone else's.
const ownersPin = post("op", { pinned: true, author: { id: "owner", name: "Sam Owens" } });
const coach2s = post("c2", { author: { id: "coach2", name: "Riley" } });
eq([postActions(a, COACH, NOW, ownersPin), postActions(a, COACH, NOW, b), postActions(a, COACH, NOW, null), postActions(a, OWNER, NOW, b), postActions(coach2s, COACH, NOW, null)],
  [["edit", "delete"], ["edit", "pin", "delete"], ["edit", "pin", "delete"], ["pin", "report", "delete"], ["report"]],
  "a trainer pins their own over nothing or their own, never over someone else's or someone else's post; the owner pins any over any");
eq([pinFree(COACH, ownersPin), pinFree(COACH, b), pinFree(COACH, null), pinFree(OWNER, b), pinFree(COACH2, b), pinFree(COACH, ownersPin, ownersPin)],
  [false, true, true, true, false, true], "what's pinned may be pinned over by whoever put it up, and the owner");
eq([pinRowSub(COACH, ownersPin, false), pinRowSub(COACH, b, true), pinRowSub(COACH, b, false), pinRowSub(COACH, null, true), pinRowSub(OWNER, b, true)],
  ["Sam's post is pinned. Only the group's owner can pin over it.", "In place of what's pinned now", "Stays first until you pin another", "Stays first until you pin another", "In place of what's pinned now"],
  "a new post's Pin to the Top says why it's off where it is");

// ─── The group's program ─────────────────────────────────────────────────────
const starts = (startsOn: string | null, weeks = 8) => program({ startsOn, weeks });
eq(programStage(starts(null), TODAY), { at: "open" }, "no day set");
eq(programStage(starts("2026-12-14"), TODAY), { at: "ahead" }, "from tomorrow");
eq(programStage(starts(TODAY), TODAY), { at: "running", week: 1, day: 1 }, "its first day is week 1");
eq(programStage(starts("2026-12-07"), TODAY), { at: "running", week: 1, day: 7 }, "Monday to Sunday is all week 1");
eq(programStage(starts("2026-12-06"), TODAY), { at: "running", week: 2, day: 1 }, "...and the day after is week 2");
eq(programStage(starts("2026-10-19"), TODAY), { at: "running", week: 8, day: 7 }, "the last day of eight weeks");
eq(programStage(starts("2026-10-18"), TODAY), { at: "finished", endedOn: "2026-12-12" }, "...and done the day after it");
eq([stageLabel(starts("2027-01-04"), programStage(starts("2027-01-04"), TODAY)), stageLabel(starts("2026-12-01"), programStage(starts("2026-12-01"), TODAY)),
  stageLabel(starts(null), programStage(starts(null), TODAY)), stageLabel(starts("2026-01-05"), programStage(starts("2026-01-05"), TODAY))],
["Starts Mon 4 Jan", "Week 2 of 8", null, null], "when it starts, then its week, then nothing");
const line = (joined: number, of: number, startsOn: string | null) => joinedLine(joined, of, programStage(starts(startsOn), TODAY));
eq([line(0, 8, "2027-01-04"), line(1, 8, "2027-01-04"), line(5, 8, "2027-01-04"), line(5, 8, null)],
  ["Be the first to join", "1 of 8 has joined", "5 of 8 have joined", "5 of 8 have joined"], "who's joined, before it starts or with no day");
eq([line(1, 8, "2026-12-07"), line(5, 8, "2026-12-07"), line(0, 8, "2026-12-07")], ["1 of 8 is in", "5 of 8 are in", "Be the first to join"], "once it has started");
eq([line(7, 8, "2026-01-05"), line(0, 8, "2026-01-05")], ["7 did it", null], "once it's over, of nobody: who's in the group has changed since");
eq(line(9, 8, "2026-12-07"), "9 of 9 are in", "never more than there are");
eq([runDates(starts("2026-10-05"), TODAY), runDates(starts("2026-11-30"), TODAY), runDates(starts("2025-10-06"), TODAY), runDates(starts(null), TODAY)],
  ["5 October to 29 November", "30 November 2026 to 24 January 2027", "6 October to 30 November 2025", null], "its dates, with years only when they're needed");

// Mine: the author's own program, or my copy of it.
const ex = (name: string, over: Partial<Exercise> = {}): Exercise =>
  ({ id: `e-${name}`, name, sets: [{ type: "working", weightKg: "100", reps: "5" }], restSeconds: 120, ...over });
const saved = (id: string, over: Partial<SavedProgram> = {}): SavedProgram => ({
  id, name: "Strength Block", totalWeeks: 8, currentWeek: 1, status: "created", startDate: "13 Dec 2026", trainingDays: 1, cycleDays: 7,
  cyclePattern: ["Push", "Rest"], workouts: { "0:Push": [ex("Squat"), ex("Bench Press")] }, ...over,
});
const withProgram = post("g", { program: program() });
eq([boardOrigin(withProgram), boardOrigin(a)], ["coach|p1", null], "a copy knows whose program it is as a sent one does");
eq(myCopyOf(withProgram, [saved("p1"), saved("c", { shareOrigin: "coach|p1" })], "me")?.id, "c", "my copy, never a program of mine that happens to share its id");
eq(myCopyOf(withProgram, [saved("p1")], "me"), null, "none of mine is it");
eq(myCopyOf(withProgram, [saved("p1"), saved("c", { shareOrigin: "x|p1" })], "coach")?.id, "p1", "its author's is the program itself");
eq(myCopyOf(withProgram, [saved("c", { shareOrigin: "coach|p1" })], "coach")?.id, "c", "...or the copy that stands in for one they deleted");
eq(myCopyOf(withProgram, [saved("c1", { shareOrigin: "coach|p1", status: "active" }), saved("c2", { shareOrigin: "coach|p1" })], "me")?.id, "c1", "the one being run first");
eq([myCopyOf(withProgram, [saved("c", { shareOrigin: "coach|p1" })], null), myCopyOf(a, [saved("c")], "me")], [null, null], "nobody signed in, or no program: none");

// One I've finished is a record, never the one to do it with again.
const done = (id: string, on: string, over: Partial<SavedProgram> = {}) => saved(id, { status: "completed", currentWeek: 8, completedDate: on, shareOrigin: "coach|p1", ...over });
const first = done("c1", "25 Nov 2026");
const ownDone = done("p1", "25 Nov 2026", { shareOrigin: undefined });
const next = saved("c2", { shareOrigin: "coach|p1" });
const found = (programs: SavedProgram[], uid: string) => [myCopyOf(withProgram, programs, uid)?.id ?? null, myFinishedOf(withProgram, programs, uid)?.id ?? null];
eq([found([first], "me"), found([ownDone], "coach")], [[null, "c1"], [null, "p1"]], "finished, it isn't the one to join with, its author's own neither");
eq([found([first, next], "me"), found([next, first], "me"), found([ownDone, next], "coach")], [["c2", "c1"], ["c2", "c1"], ["c2", "p1"]], "...and doing it again is the new copy, whichever way round they are");
eq(found([done("c3", "30 Nov 2025"), first, done("c2", "02 Mar 2026")], "me"), [null, "c1"], "of several finished, the last");
eq(found([saved("c1", { shareOrigin: "coach|p1", status: "paused" }), first], "me"), ["c1", "c1"], "one shelved part way can still be gone on with");
eq([found([saved("p1", { status: "active" }), next], "coach"), found([saved("p1"), saved("c2", { shareOrigin: "coach|p1", status: "active" })], "coach"), found([saved("p1"), next], "coach")],
  [["p1", null], ["c2", null], ["p1", null]], "its author's: the one being run, then their own");
eq([finishedLine(first, TODAY), finishedLine(done("c", "30 Nov 2025"), TODAY), finishedLine(done("c", "13 Dec 2026"), TODAY), finishedLine(done("c", "soon"), TODAY)],
  ["You finished this on Wednesday 25 November", "You finished this on Sunday 30 November 2025", "You finished this today", "You've finished this before"], "when I finished it, in words");
eq([finishedOn(first), finishedOn(next), finishedOn(done("c", "soon"))], ["2026-11-25", null, null], "the day it was finished, for one that was");

// Which of them an accept goes into, and what deleting one says.
eq([copiesOf("coach|p1", [ownDone, next, first], "coach").map(p => p.id), copiesOf("coach|p1", [saved("p1"), next], "me").map(p => p.id), copiesOf("me|x", [], "me")],
  [["c2", "c1", "p1"], ["c2"], []], "every one of mine it names");
const running = saved("c3", { status: "active" });
eq([copyInUse([first]), copyInUse([first, next, saved("c3")])?.id, lastFinished([next])], [null, "c3", null], "the last of those still to do, and none when they're finished");
eq([copyInUse([next, running], "c2")?.id, copyInUse([next, running])?.id, copyInUse([first, next], "c1")?.id, copyInUse([first], "c1")], ["c2", "c3", "c2", null],
  "an update goes into its own copy while that's to do, else the one being run, and never into one I've finished: with nothing else it's a new copy");
eq([copyFor([first, next])?.id, copyFor([done("c3", "01 Dec 2026"), first])?.id, copyFor([])], ["c2", "c3", null], "the one that stands for the program: the one to do, else the one finished last");
eq([acceptedWords("Block", false), acceptedWords("Block", true)], [
  { title: "Program Added", body: '"Block" was added to your programs.' },
  { title: "Program Added", body: 'A new copy of "Block" was added to your programs. The one you finished stays as it is.' },
], "what's said once one's accepted");
eq([gaveUp(next, []), gaveUp(next, [first]), gaveUp(first, []), gaveUp(first, [next])], [true, true, true, false],
  "deleting the last of it, or the new copy, is giving it up; clearing away the finished one while doing it again isn't");
eq([gaveUp(next, [saved("c3")]), gaveUp(first, [done("c3", "20 Dec 2026")]), gaveUp(first, [done("c3", "01 Mar 2026")])], [false, false, true],
  "nor is one of two still to do, or an older finished one");

// Two cards of one name: which time through each is.
const times = (programs: SavedProgram[], uid: string | null = "me") => programs.map(p => timeThrough(p, programs, uid));
eq([times([first]), times([first, next]), times([next, first])], [[1], [1, 2], [2, 1]], "the first time, and the second beside it, in any order");
eq([times([ownDone, next], "coach"), times([ownDone, next], "me"), times([ownDone, next], null)], [[1, 2], [1, 1], [1, 1]], "its author's own and the copy they took of it, for them alone");
eq(times([first, done("c2", "20 Feb 2027"), saved("c3", { shareOrigin: "coach|p1", status: "active" })]), [1, 2, 3], "the third, once the second's finished too");
eq(times([done("c1", "25 Nov 2026"), done("c2", "25 Nov 2026")]), [1, 2], "finished on one day: in the order they were added");
const run = (status: "completed" | "paused", endDate: string) => ({ startDate: "01 Sep 2026", totalWeeks: 8, cycleDays: 2, cyclePattern: ["Push", "Rest"], currentWeek: 8, status, endDate });
eq([times([saved("a", { status: "active", runs: [run("completed", "2026-11-25")] })]), times([saved("a", { status: "active", runs: [run("paused", "2026-11-25")] })])], [[2], [1]],
  "one started over on the same program after it was finished is its second time too; after it was only shelved, its first");
eq(times([done("a", "01 Dec 2026", { runs: [run("completed", "2026-06-01")] }), next]), [2, 3], "...and counts for the copies after it");
eq(times([saved("a"), saved("b"), done("c", "25 Nov 2026", { shareOrigin: undefined })]), [1, 1, 1], "programs that only share a name aren't the same one");
eq([1, 2, 3, 11].map(timeLabel), [null, "2nd time", "3rd time", "11th time"], "nothing's said the first time");

const mine = saved("mine");
eq(sameProgramming(mine, saved("other", { name: "My block", currentWeek: 5, status: "active", startDate: "01 Jan 2026" })), true, "the same training, whatever it's called and wherever it is");
// As the server gives it back: its fields in an order of its own, no undefined ones.
const reordered = {
  ...mine,
  workouts: { "0:Push": [
    { sets: [{ reps: "5", type: "working", weightKg: "100" }], name: "Squat", id: "zz", restSeconds: 120 },
    { restSeconds: 120, isIsometric: false, id: "e2", name: "Bench Press", sets: [{ weightKg: "100", reps: "5", type: "working" }], programNotes: "" },
  ] },
} as unknown as SavedProgram;
eq(sameProgramming(mine, reordered), true, "...and whatever order the server keeps its fields in");
eq(sameProgramming(mine, saved("c", { workouts: { "0:Push": [ex("Squat", { customDetails: { name: "Squat" } as never }), ex("Bench Press")] } })), true, "a custom exercise's details aren't the training");
eq([
  sameProgramming(mine, saved("c", { totalWeeks: 10 })),
  sameProgramming(mine, saved("c", { cyclePattern: ["Pull", "Rest"] })),
  sameProgramming(mine, saved("c", { workouts: { "0:Push": [ex("Bench Press"), ex("Squat")] } })),
  sameProgramming(mine, saved("c", { workouts: { "0:Push": [ex("Squat"), ex("Incline Bench Press")] } })),
  sameProgramming(mine, saved("c", { workouts: { "0:Push": [ex("Squat", { sets: [{ type: "working", weightKg: "105", reps: "5" }] }), ex("Bench Press")] } })),
  sameProgramming(mine, saved("c", { workouts: { "0:Push": [ex("Squat", { sets: [{ type: "working", weightKg: "100", reps: "5", failure: true }] }), ex("Bench Press")] } })),
  sameProgramming(mine, saved("c", { workouts: { "0:Push": [ex("Squat", { programNotes: "Slow" }), ex("Bench Press")] } })),
], [false, false, false, false, false, false, false], "its weeks, a day's name, the order, an exercise, a weight, a mark or a note changed is a change");

// When I'd start.
eq(joinStart(starts("2027-01-04"), TODAY, TODAY), { ymd: "2027-01-04", late: null }, "the group's day while it's still to come");
eq(joinStart(starts(TODAY), TODAY, TODAY), { ymd: TODAY, late: null }, "its first day: today");
eq(joinStart(starts(TODAY), TODAY, "2026-12-14"), { ymd: "2026-12-14", late: null }, "...or tomorrow, having trained already");
eq(joinStart(starts("2026-12-14"), TODAY, "2026-12-14"), { ymd: "2026-12-14", late: null }, "tomorrow either way");
eq(joinStart(starts("2026-11-30"), TODAY, TODAY), { ymd: TODAY, late: 2 }, "under way: today, and it says the group's a week on");
eq([joinStart(starts(null), TODAY, TODAY), joinStart(starts("2026-01-05"), TODAY, TODAY)], [{ ymd: null, late: null }, { ymd: null, late: null }], "no day set, or over: when is the question");
eq([startButton(TODAY, TODAY), startButton("2026-12-14", TODAY), startButton("2026-12-21", TODAY), startButton("2027-01-04", TODAY)],
  ["Start Today", "Start Tomorrow", "Start Monday 21 December", "Start Monday 4 January 2027"], "the button says the day");
eq([
  groupStartFor(saved("p"), TODAY), groupStartFor(saved("p"), "2026-12-16"), groupStartFor(saved("p", { status: "active", startDate: "04 Jan 2027" }), TODAY),
  groupStartFor(saved("p", { status: "active", startDate: "01 Dec 2026" }), TODAY),
], ["2026-12-14", "2026-12-21", "2027-01-04", "2026-12-14"], "a new post offers the coming Monday, or the day its author's own is set to start");
eq([earliestGroupStart(8, TODAY), programStage(starts(earliestGroupStart(8, TODAY)), TODAY).at, earliestGroupStart(1, TODAY)], ["2026-10-19", "running", "2026-12-07"],
  "a program already under way can be posted with the day it started, back to its last week");

// ─── Polls ───────────────────────────────────────────────────────────────────
eq([pollOpen(poll(), NOW), pollOpen(poll({ closesAt: at(1) }), NOW), pollOpen(poll({ closesAt: at(-1) }), NOW), pollOpen(poll({ open: false }), NOW), pollOpen(poll({ closedAt: at(-1) }), NOW)],
  [true, true, false, false, false], "open with no end, till its end, and never once it's closed or the server says it's over");
const ends = (closesAt: string | null) => pollEndLine(poll({ closesAt }), NOW);
const endOf = (daysOn: number) => pollEndOf(toYMD(new Date(NOW + daysOn * DAY)))!;
eq([ends(endOf(0)), ends(at(0, 1)), ends(new Date(NOW + 20 * 60000).toISOString()), ends(new Date(NOW + 5000).toISOString())],
  ["Ends in 9 hours", "Ends in 1 hour", "Ends in 20 minutes", "Ends in 1 minute"], "its last day by the hour, then the minute");
eq([ends(endOf(1)), ends(endOf(2)), ends(endOf(6)), ends(endOf(7)), ends(endOf(60)), ends(null)],
  ["Ends tomorrow", "Ends in 2 days", "Ends in 6 days", "Ends Sun 20 Dec", "Ends Thu 11 Feb", "Open until it's closed"], "then by the day, then its date, or open till it's closed");
eq([pollEndLine(poll({ open: false, closesAt: at(-2) }), NOW), pollEndLine(poll({ open: false, closesAt: at(5), closedAt: at(0, -3) }), NOW), pollEndLine(poll({ open: false }), NOW)],
  ["Ended 2 days ago", "Closed 3 hours ago", "Closed"], "over: ended by itself, or closed by hand");
eq(pollEndedAt(poll({ closesAt: at(5), closedAt: at(-1) })), at(-1), "closed by hand is when it ended, whatever end it had");
eq([votesLine(poll(), 8, NOW), votesLine(poll({ votes: [3, 1, 1] }), 8, NOW), votesLine(poll({ votes: [3, 1, 1] }), 4, NOW)],
  ["No votes yet", "5 of 8 voted", "5 of 5 voted"], "how many have voted");
eq([votesLine(poll({ open: false, votes: [3, 1, 1] }), 8, NOW), votesLine(poll({ open: false, votes: [1, 0, 0] }), 8, NOW), votesLine(poll({ open: false }), 8, NOW)],
  ["5 votes", "1 vote", "No votes"], "...and how many did");
eq([pollWinners(poll({ votes: [1, 4, 4] })), pollWinners(poll())], [[1, 2], []], "what came first, a tie both, nobody's nothing");
const asked = post("q", { poll: poll({ votes: [2, 1, 1], voters: [["me", "sam"], ["leo"], ["kim"]], mine: 0 }) });
eq([withMyVote(asked, 2, "me").poll, withMyVote(asked, null, "me").poll], [
  poll({ votes: [1, 1, 2], voters: [["sam"], ["leo"], ["kim", "me"]], mine: 2 }), poll({ votes: [1, 1, 1], voters: [["sam"], ["leo"], ["kim"]], mine: null }),
], "a vote moves, and me with it, last to pick it; or is taken back");
// A board saved on the phone before it was read with who picked what.
const before = withMyVote(post("q2", { poll: poll({ voters: undefined }) }), 1, "me").poll;
eq([before?.votes, before?.voters], [[0, 1, 0], [[], ["me"], []]], "...or is a first one");
eq([pollTotal(asked.poll!), withMyVote(a, 1, "me")], [4, a], "a message has no vote to move");
eq([pollEndOf("2026-12-21"), pollEndOf("nope")], [new Date(2026, 11, 21, 23, 59, 59).toISOString(), null], "a poll's last day is its whole day, here");
eq([endsOnLabel("2026-12-21"), endsOnLabel("")], ["Ends Mon 21 Dec", "No end date"], "a poll being set says its day");
const boxed = (...texts: string[]): AnswerBox[] => texts.map((text, id) => ({ id, text }));
eq(answersOf(boxed(" Yes ", "", "  ", "No")), [{ text: "Yes", program: null }, { text: "No", program: null }], "empty answers are left out");
eq([pollReady("", boxed("Yes", "No")), pollReady("Which?", boxed("Yes", "")), pollReady("Which?", boxed("Yes", "No", "")), pollReady("Which?", boxed("Yes", "yes "))],
  [{ ok: false, say: null }, { ok: false, say: null }, { ok: true, say: null }, { ok: false, say: "Two answers are the same." }], "a question and two answers, no two the same");

// New Poll's answers: + Answer and each box's −.
const typedIn = (boxes: readonly AnswerBox[], ...texts: string[]) => boxes.map((b, i) => ({ ...b, text: texts[i] ?? b.text }));
const textsOf = (boxes: readonly AnswerBox[]) => boxes.map(b => b.text);
eq([textsOf(FIRST_ANSWERS), textsOf(withAnswer(FIRST_ANSWERS))], [["", ""], ["", "", ""]], "two answer boxes to start with, and a tap adds one, the two still empty or not");
const five = typedIn([1, 2, 3].reduce(withAnswer, FIRST_ANSWERS), "Mon", "Tue", "Wed", "Thu", "Fri");
const six = withAnswer(five);
eq([five.length, textsOf(six), withAnswer(six).length, POLL_ANSWERS_MAX], [5, ["Mon", "Tue", "Wed", "Thu", "Fri", ""], 6, 6], "...an empty one at the end each time, six at the most");
const taken = withoutAnswer(five, five[1].id);
eq([textsOf(answersIn(taken)), textsOf(taken)], [["Mon", "Wed", "Thu", "Fri"], ["Mon", "Tue", "Wed", "Thu", "Fri"]], "a − takes its own answer out of the poll at once, its box there till it has shut");
eq(withoutBox(taken, five[1].id).map(b => b.id), [five[0], five[2], five[3], five[4]].map(b => b.id), "...the rest keeping their boxes");
eq([answersIn(withoutAnswer(FIRST_ANSWERS, FIRST_ANSWERS[0].id)).length, answersIn(withoutAnswer(five, 99)).length], [2, 5], "...never below two");
const three = withAnswer(FIRST_ANSWERS);
eq(answersIn(withoutAnswer(withoutAnswer(three, three[0].id), three[1].id)).map(b => b.id), [three[1].id, three[2].id], "...two taps in a row on three answers taking one, the first box still shutting");
const again = withAnswer(taken);
eq([textsOf(answersIn(again)), new Set(again.map(b => b.id)).size], [["Mon", "Wed", "Thu", "Fri", ""], 6], "...and one added while it shuts has a box of its own");
eq(textsOf(answersIn(withAnswer(withoutAnswer(six, six[5].id)))), ["Mon", "Tue", "Wed", "Thu", "Fri", ""], "...and there's room for it at six as soon as one's out");
eq(answersOf(taken).map(a => a.text), ["Mon", "Wed", "Thu", "Fri"], "...and one still shutting isn't sent");

// + Program: my programs, to be voted on.
const [ppl, upper, full, extra] = ["Push Pull Legs", "Upper Lower", "Full Body", "Extra Core"].map((name, i) => saved(`s${i}`, { name }));
const saysOf = (boxes: readonly AnswerBox[]) => answersIn(boxes).map(b => (b.program ? `[${b.program.name}]` : b.text));
const two = withPrograms(FIRST_ANSWERS, [ppl, upper]);
eq([saysOf(two), pollReady(PROGRAM_QUESTION, two)], [["[Push Pull Legs]", "[Upper Lower]"], { ok: true, say: null }], "two programs picked are the poll, in the two empty boxes");
eq(answersOf(two), [{ text: "Push Pull Legs", program: ppl }, { text: "Upper Lower", program: upper }], "...each sent by its name, with itself");
eq([saysOf(withPrograms(FIRST_ANSWERS, [ppl])), pollReady("Which?", withPrograms(FIRST_ANSWERS, [ppl])).ok], [["[Push Pull Legs]", ""], false], "one leaves a box to answer in, and isn't a poll yet");
const stay = withPrograms(typedIn(withAnswer(FIRST_ANSWERS), "Stay as we are"), [ppl, upper]);
eq(saysOf(stay), ["Stay as we are", "[Push Pull Legs]", "[Upper Lower]"], "what's typed stays, with the programs in the boxes left");
eq(saysOf(withPrograms(typedIn(FIRST_ANSWERS, "Yes", "No"), [ppl])), ["Yes", "No", "[Push Pull Legs]"], "...or after it, with none empty");
const changed = withPrograms(stay, [upper, full]);
eq(saysOf(changed), ["Stay as we are", "[Upper Lower]", "[Full Body]"], "picked again, one unticked goes, one that was there keeps its place and a new one follows");
eq(changed.find(x => x.program === upper)?.id, stay.find(x => x.program === upper)?.id, "...in the box it had");
eq([saysOf(withPrograms(two, [])), new Set(withPrograms(two, []).map(x => x.id)).size], [["", ""], 2], "none ticked leaves the two empty boxes a poll starts with");
eq([programsIn(stay), programsIn(FIRST_ANSWERS)], [[ppl, upper], []], "Pick Programs opens on the ones there");
eq([programRoom(FIRST_ANSWERS), programRoom(five), programRoom(typedIn(six, "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")), programRoom(two), programRoom(taken)], [6, 1, 0, 6, 2],
  "there's room for six less what's typed: an empty box is room, and so is one shutting");
eq(saysOf(withPrograms(five, [ppl, upper])), ["Mon", "Tue", "Wed", "Thu", "Fri", "[Push Pull Legs]"], "...and never more than six");
eq(saysOf(withPrograms(withAnswer(five), [ppl])).length, 6, "...the empty sixth box taken, not added to");
eq([saysOf(withoutAnswer(two, two[0].id)), withoutAnswer(two, two[0].id).some(x => x.going)], [["", "[Upper Lower]"], false], "a program's − at two answers leaves an empty box");
eq([saysOf(withoutAnswer(stay, stay[1].id)), saysOf(withoutAnswer(FIRST_ANSWERS, 0))], [["Stay as we are", "[Upper Lower]"], ["", ""]], "...and above two takes it out, as any other's does");
const sameName = saved("s9", { name: "Push Pull Legs" });
eq(pollReady("Which?", withPrograms(FIRST_ANSWERS, [ppl, sameName])).ok, true, "two programs can share a name");
eq(new Set(withPrograms(taken, [ppl, upper, full]).map(x => x.id)).size, withPrograms(taken, [ppl, upper, full]).length, "no two boxes ever share an id");

// Read back with its programs.
const asLine = { id: "s0", name: "Push Pull Legs", weeks: 8, days: 6, cycleDays: 7 };
const programPoll = boardPostOf({ ...rawPoll, poll: { ...rawPoll.poll, programs: [asLine, null] } })?.poll;
eq(programPoll?.programs, [asLine, null], "a poll's programs read back, null where one was typed");
eq([
  boardPostOf({ ...rawPoll, poll: { ...rawPoll.poll, programs: [{ ...asLine, weeks: "lots" }, null] } })?.poll?.programs,
  boardPostOf({ ...rawPoll, poll: { ...rawPoll.poll, programs: [null, null] } })?.poll?.programs, boardPostOf(rawPoll)?.poll?.programs,
], [undefined, undefined, undefined], "...one that can't be said is only its name, and a poll of typed answers has none");
const cut = poll({ options: ["L".repeat(80), "No"], programs: [{ ...asLine, name: "L".repeat(120) }, null] });
eq([answerWords(cut, 0).length, answerWords(cut, 1), answerWords(poll(), 2)], [120, "No", "Sunday"], "an answer that's a program says its whole name");

// ─── The group's program, cancelled ──────────────────────────────────────────
const cancelledPost = (over: Partial<BoardProgram> = {}, post_: Partial<BoardPost> = {}) =>
  post("gone", { createdAt: at(-16), body: "", program: program({ startsOn: "2026-11-28", cancelledAt: at(-2), joined: ["me", "sam"], ...over }), ...post_ });
const stopped = cancelledPost();
eq([programStage(stopped.program!, TODAY), programStage({ ...stopped.program!, startsOn: null }, TODAY), programStage({ ...stopped.program!, startsOn: "2027-01-04" }, TODAY)],
  [{ at: "cancelled", week: 2 }, { at: "cancelled", week: null }, { at: "cancelled", week: null }], "stopped in the week it was in, not the one it's been since");
eq([stoppedLine(stopped.program!, NOW), stoppedLine({ ...stopped.program!, startsOn: null }, NOW), stoppedLine({ ...stopped.program!, startsOn: "2027-01-04" }, NOW)],
  ["Stopped in week 2 of 8", "Stopped 2 days ago", "Stopped 2 days ago"], "...or how long ago, with no week to say");
const still = (n: number) => joinedLine(n, 8, { at: "cancelled", week: 3 });
eq([still(0), still(1), still(4)], [null, "1 is still in", "4 are still in"], "who's still doing it, and nothing with nobody");
eq([isOver(stopped.program!, TODAY), isOver(starts("2026-01-05"), TODAY), isOver(starts("2026-12-07"), TODAY), isOver(starts(null), TODAY)], [true, true, false, false],
  "there's nothing to join on one that's stopped or finished");
eq([goesLine(at(0), NOW), goesLine(at(-2), NOW), goesLine(at(-5, -1), NOW), goesLine(at(-6, -1), NOW)],
  ["It goes by itself in 7 days", "It goes by itself in 5 days", "It goes by itself in 2 days", "It goes by itself within a day"], "how long it has left on the board");
eq([ids(boardOrder([a, cancelledPost({ cancelledAt: at(-7, 1) })], NOW)), ids(boardOrder([a, cancelledPost({ cancelledAt: at(-7) })], NOW))], [["a", "gone"], ["a"]],
  "a week after it was stopped it's off the board, in a copy read before that too");
const pinnedStop = cancelledPost({}, { pinned: true });
eq([page([a, pinnedStop]), page([a, b, cancelledPost()])], [
  { pinned: "gone", polls: [], latest: "a", more: false }, { pinned: "b", polls: [], latest: "a", more: true },
], "it stays pinned till another is, then it's behind See All");
eq([page([b, cancelledPost({}, { createdAt: at(0) })]).latest, page([cancelledPost()]).polls, page([cancelledPost({ cancelledAt: at(-8) })])],
  [null, ["gone"], { pinned: null, polls: [], latest: null, more: false }], "it's never the newest thing said, and alone on a board it still shows, for its week");
const COACHS = post("g", { program: program({ startsOn: "2026-12-07" }), pinned: true });
eq([postActions(COACHS, COACH, NOW), postActions(COACHS, OWNER, NOW), postActions(COACHS, COACH2, NOW), postActions(COACHS, MEMBER, NOW)], [
  ["poll", "edit", "unpin", "cancel", "delete"], ["poll", "unpin", "cancel", "report", "delete"], ["poll", "report"], ["report"],
], "a program's cancelled by whoever posted it, or the owner");
eq([postActions(stopped, COACH, NOW), postActions(pinnedStop, COACH, NOW), postActions(stopped, OWNER, NOW), postActions(stopped, COACH2, NOW), postActions(stopped, MEMBER, NOW), postActions(stopped, WAS_COACH, NOW)], [
  ["delete"], ["poll", "unpin", "delete"], ["report", "delete"], ["report"], ["leave", "report"], ["delete"],
], "...and once it has been, there's taking it off the board, saying you're not still doing it, and nothing to change");
eq(postActions(post("g", { program: program({ startsOn: "2026-01-05" }) }), COACH, NOW).includes("cancel"), false, "one the group has finished isn't cancelled");
eq([
  pinsByItself(true, pinnedStop, TODAY),
  pinsByItself(true, null, TODAY), pinsByItself(false, null, TODAY), pinsByItself(true, b, TODAY),
  pinsByItself(true, post("p", { pinned: true, program: program({ startsOn: "2026-11-30" }) }), TODAY),
  pinsByItself(true, post("p", { pinned: true, program: program({ startsOn: "2026-01-05" }) }), TODAY),
], [true, true, false, false, false, true], "a program pins itself while nothing's up there, or only one the group has finished or stopped");
const asks = boardPostOf({ ...raw, program: { ...raw.program, cancelledAt: null, stillOn: "Strength Block" } })?.program;
eq([asks?.stillOn, asks && "cancelledAt" in asks, boardPostOf({ ...raw, program: { ...raw.program, cancelledAt: at(-1), stillOn: null } })?.program?.cancelledAt,
  boardPostOf({ ...raw, program: { ...raw.program, cancelledAt: "soon", stillOn: " " } })?.program], ["Strength Block", false, at(-1), boardPostOf(raw)?.program],
"what the server says of it reads back, and what isn't a moment or a name doesn't");

// ─── Declining (0085) ────────────────────────────────────────────────────────
const open = post("o", { program: program() });
const underWay = post("r", { program: program({ startsOn: "2026-12-07" }) });
const ahead = post("h", { program: program({ startsOn: "2027-01-04" }) });
const over = post("f", { program: program({ startsOn: "2026-01-05" }) });
const onIt = post("j", { program: program({ joined: ["me"] }) });
const askedOn = post("s", { program: program({ stillOn: "Old Block" }) });
eq([canDecline(open, "me", TODAY), canDecline(underWay, "me", TODAY), canDecline(ahead, "me", TODAY), canDecline(open, "coach2", TODAY), canDecline(open, "owner", TODAY)],
  [true, true, true, true, true], "anyone in the group declines a program still to start or under way, its trainers and owner too");
eq([canDecline(open, "coach", TODAY), canDecline(onIt, "me", TODAY), canDecline(askedOn, "me", TODAY), canDecline(over, "me", TODAY), canDecline(stopped, "me", TODAY),
  canDecline(open, null, TODAY), canDecline(a, "me", TODAY)],
  [false, false, false, false, false, false, false],
  "...never whoever put it up, nor once joined, nor while asked about the one the group stopped (Keep Going), nor once it's over, nor a message");
const declinedOpen = withMyDecline(open, true, "me");
eq([declinedIt(open, "me"), declinedIt(declinedOpen, "me"), declinedIt(declinedOpen, "coach"), declinedIt(withMyDecline(declinedOpen, false, "me"), "me"),
  canDecline(declinedOpen, "me", TODAY), withMyDecline(withMyDecline(declinedOpen, true, "me"), true, "me").program?.declined, withMyDecline(a, true, "me")],
  [false, true, false, false, true, ["me"], a], "Declined shows as it's tapped, once however many taps, and goes as it's taken back; Join stays beside it");
const others = post("d", { program: program({ declined: ["x", "y"] }) });
eq([declinedLine(others, COACH), declinedLine(others, COACH2), declinedLine(others, OWNER), declinedLine(others, MEMBER), declinedLine(open, OWNER),
  declinedLine(post("d", { program: program({ declined: ["x"] }), author: { id: "me", name: "Me" } }), MEMBER)],
  ["2 declined", "2 declined", "2 declined", null, null, "1 declined"],
  "how many declined, to whoever put it up and the group's owner and trainers; nothing to anyone else, nor at none");
eq(boardDeclineWords("Strength Block"), {
  title: "Decline Program",
  body: "Decline \"Strength Block\"? The group's owner and trainers will see you declined it. You can still join it later.",
}, "Decline asks first, saying who'll see it and that Join stays");
const declinedRead = boardPostOf({ ...raw, program: { ...raw.program, declined: ["x", "x", 3, "", "y"] } })?.program;
eq([declinedRead?.declined, boardPostOf({ ...raw, program: { ...raw.program, declined: [] } })?.program, boardPostOf(raw)?.program],
  [["x", "y"], boardPostOf(raw)?.program, boardPostOf(raw)?.program], "who declined reads back, each once; nobody, and a board from before 0085, read as none");
eq([declinedIt({ ...open, program: { ...open.program!, declined: undefined } }, "me"), declinedLine({ ...others, program: { ...others.program!, declined: undefined } }, OWNER)],
  [false, null], "a group page saved on the phone before it's read with them has nobody declined");
eq([boardSays(new Error("program_joined"), "x"), boardSays(new Error("own_program"), "x"), boardSays(new Error("pin_taken"), "x"), boardSays(new Error("program_stopped"), "x")], [
  "You've joined this program. Leave it first to decline it.", "It's your program, so there's nothing to decline.",
  "Only the group's owner can pin over someone else's post.", "The group has stopped this program, so there's nothing to decline.",
], "what the server refuses of a decline and a pin, in plain words");

// ─── Words ───────────────────────────────────────────────────────────────────
eq([bylineOf(post("w", { createdAt: at(0, -2) }), "me", NOW), bylineOf(post("w", { createdAt: at(-1), editedAt: at(0) }), "coach", NOW)],
  ["Jordan · 2 hours ago", "You · 1 day ago · Edited"], "who and when, and that it's been edited");
eq([lineOf(a), lineOf(withProgram), lineOf({ ...withProgram, body: "" })],
  ["Morning all", "posted \"Strength Block\"", "posted \"Strength Block\""], "the newest message's line: its words, or the program it put up");
eq([wordsOf(a), wordsOf({ ...withProgram, body: "" }), wordsOf(withProgram), wordsOf(post("q", { body: "Which day?", poll: poll() })), wordsOf(post("q", { body: "Next?", poll: cut }))],
  ["Morning all", "Program: Strength Block", "Program: Strength Block\nMorning all", "Which day?\n- Monday\n- Friday\n- Sunday", `Next?\n- ${"L".repeat(120)}\n- No`], "a report keeps everything a post said");
eq(boardSays(new Error("program_cancelled"), "x"), "The group has stopped this program, so there's nothing to join.", "joining one that was stopped meanwhile says so");
eq([boardSays(new Error("post_gone"), "x"), boardSays(new Error("poll_closed"), "x"), boardSays(new Error("board_limit"), "x"), boardSays(new Error("P0001: odd"), "Couldn't post."),
  boardSays(new Error("Network request failed"), "x")],
["It isn't on the board any more. It may have been deleted.", "This poll has closed.", "You've posted as many times as you can in a day. Try again tomorrow.", "Couldn't post.",
  "Check your connection and try again."], "what the server refuses, in plain words");
eq([isPostGone(new Error("post_gone")), isPostGone(new Error("poll_closed")), isPostGone("post_gone")], [true, false, false], "a post that went is known for what it is");

// ─── A program off another phone ─────────────────────────────────────────────
eq(boardSnapshotOf(mine)?.name, "Strength Block", "a program reads back");
eq([
  boardSnapshotOf(null), boardSnapshotOf({ ...mine, name: "" }), boardSnapshotOf({ ...mine, cyclePattern: [] }), boardSnapshotOf({ ...mine, cyclePattern: ["Push", 3] }),
  boardSnapshotOf({ ...mine, totalWeeks: "8" }), boardSnapshotOf({ ...mine, workouts: null }), boardSnapshotOf({ ...mine, workouts: { "0:Push": "x" } }),
  boardSnapshotOf({ ...mine, workouts: { "0:Push": [{ name: "No id" }] } }), boardSnapshotOf({ ...mine, workouts: { "0:Push": [null] } }),
], [null, null, null, null, null, null, null, null, null], "...and one that isn't whole isn't put into My Programs");

// No em dash in a word of it.
eq(/—/.test([stoppedLine(stopped.program!, NOW), still(2), goesLine(at(0), NOW), PROGRAM_QUESTION, lineOf(withProgram), ends(null), votesLine(poll(), 8, NOW), runDates(starts("2026-10-05"), TODAY),
  boardDeclineWords("X").body, pinRowSub(COACH, ownersPin, false), boardSays(new Error("program_joined"), "x")].join(" ")), false, "no em dashes");

// ─── Votes, one at a time and the last tap winning ───────────────────────────
async function votes() {
  const sent: (number | null)[] = [];
  const answers: ((ok: boolean) => void)[] = [];
  const send = voteSender((postId, choice) => new Promise((resolve, reject) => {
    sent.push(choice);
    answers.push(ok => (ok ? resolve(post(postId, { poll: poll({ mine: choice }) })) : reject(new Error("poll_closed"))));
  }));
  const settle = () => new Promise(r => setTimeout(r, 0));

  const first = send("q", 0);
  const others = [send("q", 1), send("q", null), send("q", 2)];
  const elsewhere = send("other", 1);
  eq(sent, [0, 1], "one vote on its way for each poll");
  answers[0](true);
  await settle();
  eq(sent, [0, 1, 2], "...then only the last tap, whatever was tapped between");
  answers[1](true);
  answers[2](true);
  eq([(await first)?.poll?.mine, await Promise.all(others), (await elsewhere)?.poll?.mine], [2, [null, null, null], 1], "the tap that began it answers for them all");

  const fails = send("q", 1).then(() => "sent", (e: Error) => e.message);
  const after = send("q", 0);
  answers[3](false);
  eq([await fails, await after, sent.length], ["poll_closed", null, 4], "a vote refused is the first tap's to put back, and nothing's sent after it");
  const again = send("q", 1);
  answers[4](true);
  eq((await again)?.poll?.mine, 1, "...and the next tap starts afresh");
}

votes().then(() => {
  if (failures.length > 0) {
    console.error(failures.join("\n"));
    console.error(`\n${passed} passed, ${failures.length} failed`);
    throw new Error("group board invariants violated");
  }
  console.log(`${passed} passed, 0 failed`);
  console.log("✓ a group's board is read, ordered and said as it should be");
});
