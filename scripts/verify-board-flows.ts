// A program on a group's board, joined and left on simulated phones: the app's
// own code, each phone with its own storage and its own copy of the app,
// against every migration, each phone's requests run as its account
// (scripts/harness/app.ts). The board's rules and words are verify-group-board,
// the database's own verify-db section 24.
//
//   posting   what goes up is the training, and nothing of where its author is
//             with it
//   joining   a copy of your own in My Programs that knows whose it is, started
//             on the group's day, or only added; the group sees you on it. Its
//             author joins with the program itself. Cancel on "Replace your
//             active program?" does nothing anywhere
//   a copy    one from before is the one it lands on, from a send too, archived
//             or not; one you've changed stays yours unless you say otherwise
//   joined    what Joined opens on is read off this phone alone, and starting
//             it from there is the same copy, active
//   declining whoever put it up and the group's trainers see it, nobody else
//             but whoever declined; joining afterwards takes it back, and a
//             join the phone couldn't keep puts it back (0085)
//   again     one I've finished, or its author has, is left exactly as it is,
//             archived or not: doing it again is a new copy, once, and it's the
//             one a trainer's update goes into, or their changes to one I sent
//             and have since deleted. Clearing the finished one away isn't
//             leaving; deleting the new one is
//   finished  one the group's done with is added for doing alone: my own copy,
//             or the one I archived, and nobody's told
//   failing   no signal, a post since deleted, a phone that can't save it: the
//             group is never told you're doing a program you don't have
//   leaving   says so, and your copy stays; deleting the copy is leaving too,
//             now or when the phone's back online, and not once you've joined
//             again, or while another copy of it is here
//   switching making another program active, or theirs inactive, takes someone
//             off the one they were doing, making it active again puts them
//             back, after saying they weren't doing it too (0086), and neither
//             says a thing of one they never joined. A hold and a finish
//             aren't stopping. With no signal the last word waits
//   a poll    my programs put up to be voted on go as a post's does, each to
//             look through in full; the one that wins is posted like any other
//   cancelled the group stops a program and nobody's copy changes; on the next
//             one whoever was doing it keeps going, or switches
//
// Run:  npx tsx scripts/verify-board-flows.ts

import { answerPrompts, takePrompts, tick } from "./harness/solo/env";
import { freshApp, on, warnings } from "./harness/app";
import { CARA, CODY, COLE, EVERYONE, GROUP, TARA, closeWorld, db, resetWorld, setupWorld, type Person } from "./harness/world";
import type * as Store from "../utils/groupBoardStore";
import type * as Presence from "../utils/boardPresence";
import type * as Calls from "../lib/groupBoard";
import type * as Active from "../utils/makeActive";
import type * as Trainer from "../utils/trainerStore";
import { PENDING_BOARD_LEAVES_KEY } from "../constants/groups";
import { PROGRAMS_KEY, WORKOUT_DRAFT_KEY, type SavedProgram } from "../constants/programs";
import { addDaysYMD, todayYMD } from "../utils/dates";
import { archiveProgram } from "../utils/programArchive";
import { completeProgram, deactivateProgram } from "../utils/programLifecycle";
import { storedStart } from "../utils/programStart";
import { shareEntriesFor, batchKeyOf } from "../utils/trainerLists";
import { PROGRAM_QUESTION, boardSays, programStage, type BoardPost } from "../utils/groupBoard";

declare const process: { exitCode?: number };

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

type Phone = typeof Store & typeof Presence & typeof Calls & typeof Active & Pick<typeof Trainer, "programToPost" | "NOT_SAVED_TO_PROGRAMS">;
const phones = new Map<string, Phone>();
const app = (p: Person) => phones.get(p.uid)!;

const START = addDaysYMD(todayYMD(), 10);
const BLOCK: SavedProgram = {
  id: "program_block", name: "Strength Block", totalWeeks: 8, currentWeek: 3, status: "active", startDate: storedStart(addDaysYMD(todayYMD(), -16)),
  trainingDays: 2, cycleDays: 3, cyclePattern: ["Upper", "Lower", "Rest"], dayIds: ["d0", "d1", "d2"],
  skippedDates: [addDaysYMD(todayYMD(), -2)], extraWorkouts: ["My arms"], shareOrigin: `${COLE.uid}|coles_own`,
  workouts: {
    "0:Upper": [{ id: "e1", name: "Barbell Bench Press", sets: [{ type: "working", weightKg: "100", reps: "5" }] }],
    "1:Lower": [{ id: "e2", name: "Barbell Squat", sets: [{ type: "working", reps: "5" }] }],
  },
};
/** Another of Tara's, for what comes after it. */
const NEXT: SavedProgram = { ...BLOCK, id: "program_next", name: "Upper Lower", status: "created", startDate: "", shareOrigin: undefined, skippedDates: undefined };
const CODYS: SavedProgram = {
  id: "program_cody", name: "Cody's Own", totalWeeks: 6, currentWeek: 2, status: "active", startDate: storedStart(addDaysYMD(todayYMD(), -9)),
  trainingDays: 1, cycleDays: 7, cyclePattern: ["Full", "Rest", "Rest", "Rest", "Rest", "Rest", "Rest"], dayIds: ["c0", "c1", "c2", "c3", "c4", "c5", "c6"], workouts: {},
};

const programs = (p: Person): SavedProgram[] => JSON.parse(p.store.get(PROGRAMS_KEY) ?? "[]") as SavedProgram[];
const save = (p: Person, list: SavedProgram[]) => { p.store.set(PROGRAMS_KEY, JSON.stringify(list)); };
/** My Programs as "name (status)", in order. */
const shelf = (p: Person) => programs(p).map(x => `${x.name} (${x.status}${x.archivedAt ? ", archived" : ""})`);
/** What's waiting for a signal: whose program, and what's said of it unless
 *  it's that it was deleted. */
const waiting = (p: Person) => (JSON.parse(p.store.get(PENDING_BOARD_LEAVES_KEY) ?? "[]") as { origin: string; says: string }[])
  .map(w => (w.says === "left" ? w.origin : `${w.origin} ${w.says}`));

/** Who's on a post, as someone in the group reads it. */
async function doing(postId: string, as: Person = TARA): Promise<string[]> {
  const board = await on(as, () => app(as).fetchGroupBoard(GROUP));
  const ids = board?.posts.find(p => p.id === postId)?.program?.joined ?? [];
  return ids.map(id => EVERYONE.find(p => p.uid === id)?.name ?? "?");
}

/** Who has declined a post, as someone in the group reads it. */
async function declinedOn(postId: string, as: Person = TARA): Promise<string[]> {
  const board = await on(as, () => app(as).fetchGroupBoard(GROUP));
  const ids = board?.posts.find(p => p.id === postId)?.program?.declined ?? [];
  return ids.map(id => EVERYONE.find(p => p.uid === id)?.name ?? "?");
}
/** A post as someone in the group reads it now. */
async function seenBy(as: Person, postId: string): Promise<BoardPost> {
  const board = await on(as, () => app(as).fetchGroupBoard(GROUP));
  return board!.posts.find(p => p.id === postId)!;
}

async function put(who: Person, program: SavedProgram, over: { startsOn?: string | null; body?: string; pin?: boolean } = {}): Promise<BoardPost> {
  // The clock the database reads too: each step a minute after the last.
  tick();
  return on(who, async () => app(who).createBoardPost(GROUP, {
    body: over.body ?? "This is the one most of us are doing next.",
    program: { id: program.id, snapshot: await app(who).programToPost(program) },
    startsOn: over.startsOn === undefined ? START : over.startsOn,
    pin: over.pin ?? true,
    notify: false,
  }));
}

let replaced = 0;
/** Join as the sheet does: look, ask, join. `start` null only adds it. */
async function join(who: Person, post: BoardPost, how: { start: string | null; keep?: boolean } ): Promise<{ post: BoardPost; programId: string; started: boolean } | null> {
  tick();
  return on(who, async () => {
    const a = app(who);
    const look = await a.lookAtJoin(post, who.uid);
    const go = how.start ? await a.askToMakeActive(look.programs, { id: look.mine?.id ?? null, name: post.program!.name }, how.start) : null;
    if (how.start && !go) return null;
    return a.joinProgram(post, who.uid, {
      copy: look.mine,
      keep: how.keep ?? !look.differs,
      start: how.start && go ? { ymd: how.start, go, replaceWorkout: () => { replaced += 1; } } : null,
    });
  });
}
const refusal = async (what: Promise<unknown>) => what.then(() => "done", (e: unknown) => boardSays(e, "fallback"));

async function run() {
  await setupWorld();
  for (const p of EVERYONE) {
    phones.set(p.uid, freshApp(() => ({
      /* eslint-disable @typescript-eslint/no-require-imports -- a fresh copy per phone, see freshApp */
      ...(require("../utils/groupBoardStore") as typeof Store),
      ...(require("../utils/boardPresence") as typeof Presence),
      ...(require("../lib/groupBoard") as typeof Calls),
      ...(require("../utils/makeActive") as typeof Active),
      programToPost: (require("../utils/trainerStore") as typeof Trainer).programToPost,
      NOT_SAVED_TO_PROGRAMS: (require("../utils/trainerStore") as typeof Trainer).NOT_SAVED_TO_PROGRAMS,
      /* eslint-enable @typescript-eslint/no-require-imports */
    })));
  }
  TARA.programs = [BLOCK];
  CODY.programs = [CODYS];
  answerPrompts(() => "Replace");

  // ─── Posting ───────────────────────────────────────────────────────────────
  await resetWorld();
  const post = await put(TARA, BLOCK);
  eq([post.pinned, post.program], [true, { id: "program_block", name: "Strength Block", weeks: 8, days: 2, cycleDays: 3, startsOn: START, joined: [] }],
    "Tara pins her program with a message, starting in ten days");
  const kept = (await db.query<{ program: Record<string, unknown> }>(`select program from public.group_posts`)).rows[0].program;
  eq(Object.keys(kept).sort(), ["currentWeek", "cycleDays", "cyclePattern", "dayIds", "id", "name", "startDate", "status", "totalWeeks", "trainingDays", "workouts"],
    "...which goes up without her rest days, her own workouts in it, or whose it was before");
  eq([kept.status, kept.currentWeek, kept.startDate], ["created", 0, ""], "...or where she is with it");
  eq(programs(TARA), [BLOCK], "...and her own is untouched");
  eq(await refusal(put(CARA, CARA.programs[0] ?? BLOCK)), "Only the group's owner and its trainers can post on the board.", "a member can't post one");

  // ─── Joining ───────────────────────────────────────────────────────────────
  const cara = await join(CARA, post, { start: START });
  const copy = programs(CARA)[0];
  eq([cara?.started, programs(CARA).length, cara?.programId === copy.id, copy.id !== BLOCK.id], [true, 1, true, true], "Cara joins: a copy of her own");
  eq([copy.name, copy.status, copy.startDate, copy.currentWeek, copy.shareOrigin, copy.skippedDates, copy.extraWorkouts],
    ["Strength Block", "active", storedStart(START), 1, `${TARA.uid}|program_block`, undefined, undefined], "...active from the group's day, and it knows whose it is");
  eq([cara?.post.program?.joined, await doing(post.id)], [[CARA.uid], ["Cara"]], "...and the group sees her on it");
  eq(takePrompts(), [], "...asked nothing, with no program to replace");

  answerPrompts(() => null);
  eq([await join(CODY, post, { start: START }), shelf(CODY), await doing(post.id)], [null, ["Cody's Own (active)"], ["Cara"]],
    "Cody, with a program of his own, backs out of replacing it: nothing's joined");
  eq(takePrompts(), [{ title: "Replace your active program?", buttons: ["Replace", "Cancel"] }], "...which it asked before doing anything");
  answerPrompts(() => "Replace");
  await join(CODY, post, { start: START });
  takePrompts();
  eq([shelf(CODY), await doing(post.id)], [["Cody's Own (paused)", "Strength Block (active)"], ["Cara", "Cody"]], "...and then goes through with it");

  eq([(await join(COLE, post, { start: null }))?.started, shelf(COLE), takePrompts(), await doing(post.id)],
    [false, ["Strength Block (created)"], [], ["Cara", "Cody", "Cole"]], "Cole only adds it: in My Programs, not started, and he's on it");
  eq([(await join(TARA, post, { start: null }))?.programId, programs(TARA).length, programs(TARA)[0].shareOrigin], ["program_block", 1, `${COLE.uid}|coles_own`],
    "Tara joins her own post with the program itself, never a copy");

  // A custom workout under way goes with it, and the Workout tab's told.
  await resetWorld();
  const solo = await put(TARA, BLOCK);
  CARA.store.set(WORKOUT_DRAFT_KEY, JSON.stringify({ isFreeWorkout: true, date: todayYMD(), workoutInfo: { name: "Arms" }, log: {} }));
  replaced = 0;
  await join(CARA, solo, { start: todayYMD() });
  eq([takePrompts()[0]?.title, replaced, shelf(CARA)], ["Replace your custom workout?", 1, ["Strength Block (active)"]], "a custom workout under way is asked about, then let go");

  // Two taps at once make one copy.
  await resetWorld();
  const twice = await put(TARA, BLOCK);
  await Promise.all([join(CARA, twice, { start: null }), join(CARA, twice, { start: null })]);
  eq([shelf(CARA), await doing(twice.id)], [["Strength Block (created)"], ["Cara"]], "joined twice at once: one copy, on it once");

  // ─── Declining (0085) ──────────────────────────────────────────────────────
  await resetWorld();
  const offered = await put(TARA, BLOCK);
  tick();
  await on(CARA, () => app(CARA).declineBoardPost(offered.id, true));
  eq([await declinedOn(offered.id, TARA), await declinedOn(offered.id, COLE), await declinedOn(offered.id, CARA), await declinedOn(offered.id, CODY), shelf(CARA)],
    [["Cara"], ["Cara"], ["Cara"], [], []],
    "Cara declines Tara's program: Tara, who put it up, and Cole, a trainer of the group, see it; Cara sees her own, Cody nothing; nothing's added");
  eq(await refusal(on(TARA, () => app(TARA).declineBoardPost(offered.id, true))), "It's your program, so there's nothing to decline.", "...and Tara declines nothing of her own");
  const after = await join(CARA, await seenBy(CARA, offered.id), { start: null });
  eq([after?.post.program?.declined, await declinedOn(offered.id), await doing(offered.id), shelf(CARA)], [undefined, [], ["Cara"], ["Strength Block (created)"]],
    "Cara joins it after all, Join still beside Declined: the decline goes");
  eq(await refusal(on(CARA, () => app(CARA).declineBoardPost(offered.id, true))), "You've joined this program. Leave it first to decline it.",
    "...and on it, she leaves before she can decline it");

  // ─── A copy from before ────────────────────────────────────────────────────
  await resetWorld();
  const first = await put(TARA, BLOCK, { startsOn: null });
  await join(CARA, first, { start: todayYMD() });
  const was = programs(CARA)[0];
  const changed: SavedProgram = { ...was, workouts: { ...was.workouts, "0:Upper": [{ ...was.workouts["0:Upper"][0], sets: [{ type: "working", weightKg: "60", reps: "8" }] }] } };
  const again = await put(TARA, BLOCK, { body: "Round two" });
  const looked = await on(CARA, () => app(CARA).lookAtJoin(again, CARA.uid));
  eq([looked.mine?.id, looked.differs], [was.id, false], "posted again, her copy is the one she has, as it was");
  save(CARA, [changed]);
  eq((await on(CARA, () => app(CARA).lookAtJoin(again, CARA.uid))).differs, true, "...and once she's changed it, it isn't the group's");
  await join(CARA, again, { start: null, keep: true });
  eq([programs(CARA), await doing(again.id)], [[changed], ["Cara"]], "she keeps hers as she has it, and she's on it");
  await join(CARA, again, { start: null, keep: false });
  const back = programs(CARA)[0];
  eq([programs(CARA).length, back.workouts["0:Upper"][0].sets[0].weightKg, back.id, back.status, back.startDate], [1, "100", was.id, "active", was.startDate],
    "...or takes the group's: the same copy, its own run kept");
  save(CARA, archiveProgram([{ ...changed, status: "paused" }], changed.id));
  await join(CARA, again, { start: null, keep: true });
  eq(shelf(CARA), ["Strength Block (paused)"], "an archived copy comes back as it was");

  await resetWorld();
  const sent = await on(TARA, () => TARA.app.appendSharedPrograms(shareEntriesFor(
    BLOCK, { all: false, groupIds: [], clientIds: [CARA.uid] }, { clientIds: [CARA.uid], groupMembers: {}, myUid: TARA.uid }, Date.now(),
  )));
  await on(CARA, () => CARA.app.acceptSharedProgramBatch(batchKeyOf(sent[0])));
  const accepted = programs(CARA).map(p => p.id);
  const posted = await put(TARA, BLOCK);
  const sentLook = await on(CARA, () => app(CARA).lookAtJoin(posted, CARA.uid));
  await join(CARA, posted, { start: null });
  eq([accepted.length, sentLook.mine?.id, sentLook.differs, programs(CARA).map(p => p.id)], [1, accepted[0], false, accepted], "a copy accepted from a send of it is the copy, never a second");

  // ─── Joined already ────────────────────────────────────────────────────────
  await resetWorld();
  const on1 = await put(TARA, BLOCK, { startsOn: null });
  const added = (await join(CARA, on1, { start: null }))!;
  save(CARA, programs(CARA).map(p => ({ ...p, totalWeeks: 6 })));
  CARA.offline = true;
  const mineNow = await on(CARA, () => app(CARA).lookAtMine(added.post, CARA.uid));
  CARA.offline = false;
  eq([mineNow.mine?.id, mineNow.mine?.status, mineNow.differs], [added.programId, "created", false], "Joined opens on her copy with no signal, as she has it and not asking about her changes");
  const begun = await on(CARA, () => app(CARA).joinProgram(added.post, CARA.uid, {
    copy: mineNow.mine, keep: true, start: { ymd: todayYMD(), go: { replaceStarted: false }, replaceWorkout: () => {} },
  }));
  eq([begun.started, begun.programId, programs(CARA).map(p => [p.status, p.totalWeeks]), await doing(on1.id)], [true, added.programId, [["active", 6]], ["Cara"]],
    "...and Start It makes that one active, her changes kept, on it once");
  save(CARA, []);
  const without = await on(CARA, () => app(CARA).lookAtMine(begun.post, CARA.uid));
  await on(CARA, () => app(CARA).joinProgram(begun.post, CARA.uid, { copy: without.mine, keep: true, start: null }));
  eq([without.mine, shelf(CARA), await doing(on1.id)], [null, ["Strength Block (created)"], ["Cara"]], "with her copy gone, it's added again");
  // Open in My Programs is always there: an archived copy comes back for it.
  const shelved = programs(CARA)[0].id;
  save(CARA, archiveProgram(programs(CARA), shelved));
  const archivedLook = await on(CARA, () => app(CARA).lookAtMine(begun.post, CARA.uid));
  await on(CARA, () => app(CARA).bringOutOfArchive(shelved));
  eq([archivedLook.mine?.id, !!archivedLook.mine?.archivedAt, shelf(CARA), await doing(on1.id)], [shelved, true, ["Strength Block (created)"], ["Cara"]],
    "Joined's Open in My Programs on an archived copy brings it back to open it, still on it");
  await on(CARA, () => app(CARA).bringOutOfArchive(shelved));
  eq(shelf(CARA), ["Strength Block (created)"], "...and on one that isn't archived changes nothing");

  // ─── Doing it again ────────────────────────────────────────────────────────
  await resetWorld();
  const round1 = await put(TARA, BLOCK, { startsOn: null });
  await join(CARA, round1, { start: todayYMD() });
  /** `id` in My Programs marked complete, with the weeks and day that keeps. */
  const finish = (who: Person, id = programs(who).find(p => p.status === "active")!.id) => {
    save(who, completeProgram(programs(who), id, storedStart(todayYMD())).programs);
    return programs(who).find(p => p.id === id)!;
  };
  const kept1 = finish(CARA);
  const tomorrow = addDaysYMD(todayYMD(), 1);
  const round2 = await put(TARA, BLOCK, { body: "Round two" });
  CARA.offline = true;
  const before2 = await on(CARA, () => app(CARA).lookAtJoin(round2, CARA.uid));
  CARA.offline = false;
  eq([before2.mine, before2.finished?.id, before2.differs], [null, kept1.id, false], "one Cara's finished isn't the one to join with, and there's nothing to compare");
  const second = (await join(CARA, round2, { start: tomorrow }))!;
  eq([programs(CARA).length, programs(CARA)[0], second.programId !== kept1.id, second.started], [2, kept1, true, true],
    "she starts it tomorrow: a new copy, and the finished one exactly as it was");
  const round2Copy = programs(CARA)[1];
  eq([round2Copy.status, round2Copy.startDate, round2Copy.shareOrigin, round2Copy.runs, round2Copy.completedDate, await doing(round2.id)],
    ["active", storedStart(tomorrow), `${TARA.uid}|program_block`, undefined, undefined, ["Cara"]], "...which has been through nothing yet, and the group sees her on it");
  eq(takePrompts(), [], "...and nothing asked, the finished one being nothing to replace");
  const onNow = await on(CARA, () => app(CARA).lookAtMine(second.post, CARA.uid));
  eq([onNow.mine?.id, onNow.finished?.id], [second.programId, kept1.id], "Joined opens on the new one");

  // Both done, then joined a third time, from Joined.
  const kept2 = finish(CARA);
  const third = await on(CARA, async () => {
    const look = await app(CARA).lookAtMine(second.post, CARA.uid);
    return [look, await app(CARA).joinProgram(second.post, CARA.uid, { copy: look.mine, keep: true, start: null })] as const;
  });
  eq([third[0].mine, third[0].finished?.id, programs(CARA).length, programs(CARA).slice(0, 2), await doing(round2.id)], [null, kept2.id, 3, [kept1, kept2], ["Cara"]],
    "finished again, starting it again from Joined is a third, on the post once");

  // Its author's own.
  save(TARA, [BLOCK]);
  const ownKept = finish(TARA, BLOCK.id);
  const tarasLook = await on(TARA, () => app(TARA).lookAtJoin(round2, TARA.uid));
  await Promise.all([join(TARA, round2, { start: null }), join(TARA, round2, { start: null })]);
  eq([tarasLook.mine, tarasLook.finished?.id, shelf(TARA), programs(TARA)[0], programs(TARA)[1]?.shareOrigin, await doing(round2.id)],
    [null, BLOCK.id, ["Strength Block (completed)", "Strength Block (created)"], ownKept, `${TARA.uid}|program_block`, ["Cara", "Tara"]],
    "Tara joins with the program she finished and posted: a new copy of her own beside it, once however many taps");
  eq((await on(TARA, () => app(TARA).lookAtJoin(round2, TARA.uid))).mine?.id, programs(TARA)[1].id, "...which is hers to do from then on");

  // Finished with the sheet up: between the look and the join, by its last day too.
  await resetWorld();
  const mid = await put(TARA, BLOCK, { startsOn: null });
  await join(CODY, mid, { start: todayYMD() });
  const looking2 = await on(CODY, () => app(CODY).lookAtMine(mid, CODY.uid));
  const codysDone = finish(CODY);
  await on(CODY, () => app(CODY).joinProgram(mid, CODY.uid, { copy: looking2.mine, keep: true, start: { ymd: tomorrow, go: { replaceStarted: false }, replaceWorkout: () => {} } }));
  eq([shelf(CODY), programs(CODY)[1]], [["Cody's Own (paused)", "Strength Block (completed)", "Strength Block (active)"], codysDone], "finished since he looked, it's left alone then too");
  save(CODY, programs(CODY).filter(p => p.id !== codysDone.id).map(p => (p.status === "active" ? { ...p, startDate: storedStart(addDaysYMD(todayYMD(), -90)) } : p)));
  const gone = await on(CODY, () => app(CODY).lookAtJoin(mid, CODY.uid));
  eq([gone.mine, gone.finished?.name, shelf(CODY)], [null, "Strength Block", ["Cody's Own (paused)", "Strength Block (completed)"]], "one whose last day has gone by is finished before it's looked at");
  save(CARA, archiveProgram([{ ...kept1, workouts: {} }], kept1.id));
  const archivedDone = programs(CARA)[0];
  await join(CARA, mid, { start: null, keep: false });
  eq([programs(CARA).length, programs(CARA)[0]], [2, archivedDone], "an archived one she's finished stays in the archive, its exercises hers");

  // Deleting either of the two.
  save(CARA, programs(CARA).filter(p => p.id !== archivedDone.id));
  await on(CARA, () => app(CARA).leaveBoardsOf(archivedDone));
  eq(await doing(mid.id), ["Cody", "Cara"], "the finished one cleared away: Cara's still doing it");
  const caras = programs(CARA)[0];
  save(CARA, [archivedDone]);
  await on(CARA, () => app(CARA).leaveBoardsOf(caras));
  eq(await doing(mid.id), ["Cody"], "the new one deleted, with only the finished one left: she isn't");
  save(TARA, [ownKept]);
  const tarasNew = (await join(TARA, mid, { start: null }))!.programId;
  save(TARA, programs(TARA).filter(p => p.id === tarasNew));
  await on(TARA, () => app(TARA).leaveBoardsOf(ownKept));
  eq(await doing(mid.id), ["Cody", "Tara"], "Tara deletes the one she finished and posted: still on it, with the new one");
  const tarasCopy = programs(TARA)[0];
  save(TARA, []);
  await on(TARA, () => app(TARA).leaveBoardsOf(tarasCopy));
  eq(await doing(mid.id), ["Cody"], "...and off it once that goes too");

  // Her trainer sent it first, and changes it once she's doing it again.
  await resetWorld();
  save(TARA, [BLOCK]);
  const [first1] = await on(TARA, () => TARA.app.appendSharedPrograms(shareEntriesFor(
    BLOCK, { all: false, groupIds: [], clientIds: [CARA.uid] }, { clientIds: [CARA.uid], groupMembers: {}, myUid: TARA.uid }, Date.now(),
  )));
  await on(CARA, () => CARA.app.acceptSharedProgramBatch(batchKeyOf(first1)));
  const sentDone = finish(CARA, programs(CARA)[0].id);
  const posted2 = await put(TARA, BLOCK);
  const redo = (await join(CARA, posted2, { start: null }))!.programId;
  const update = async (weight: string) => {
    tick();
    const programSnapshot: SavedProgram = { ...BLOCK, workouts: { ...BLOCK.workouts, "0:Upper": [{ ...BLOCK.workouts["0:Upper"][0], sets: [{ type: "working", weightKg: weight, reps: "5" }] }] } };
    await on(TARA, () => TARA.app.updateSharedProgramBatch(batchKeyOf(first1), { programSnapshot, lastEditedAtISO: new Date().toISOString(), acceptedAtISO: undefined }));
    await on(CARA, () => CARA.app.acceptSharedProgramBatch(batchKeyOf(first1)));
  };
  const weights = () => programs(CARA).map(p => [p.status, p.workouts["0:Upper"][0].sets[0].weightKg]);
  await update("110");
  eq([weights(), programs(CARA)[0], programs(CARA)[1].id], [[["completed", "100"], ["created", "110"]], sentDone, redo], "an update goes into the one she's doing, never the one she finished");
  // A restore clears this phone's record of which send made which copy.
  CARA.store.delete("@avenas/pt/cloud_share_meta");
  await on(CARA, () => CARA.app.loadSharedPrograms());
  const linkedTo = Object.values(JSON.parse(CARA.store.get("@avenas/pt/cloud_share_meta") ?? "{}") as Record<string, { acceptedProgramId?: string }>).map(m => m.acceptedProgramId);
  eq(linkedTo, [redo], "...which is the one her trainer's send is linked to again after a restore");

  // A review Cole asked for of his own, back once he's finished it, done it
  // again and deleted the one he sent.
  await resetWorld();
  const COLES: SavedProgram = { ...NEXT, id: "program_coles", name: "Cole's Block" };
  save(COLE, [COLES]);
  const askedAt = new Date().toISOString();
  await on(COLE, () => COLE.app.appendSentProgram(
    { id: "sent_coles", programId: COLES.id, programName: COLES.name, sentAtISO: askedAt, status: "sent", programSnapshot: COLES }, TARA.uid,
  ));
  const colesPost = await put(COLE, COLES, { startsOn: null });
  finish(COLE, COLES.id);
  const colesDone = finish(COLE, (await join(COLE, colesPost, { start: null }))!.programId);
  const colesNow = (await join(COLE, colesPost, { start: null }))!.programId;
  save(COLE, programs(COLE).filter(p => p.id !== COLES.id));
  tick();
  await on(TARA, async () => {
    const r = (await TARA.app.loadSentPrograms()).find(s => s.sentAtISO === askedAt)!;
    await TARA.app.updateSentProgram(r.id, { programSnapshot: { ...r.programSnapshot!, totalWeeks: 10 }, programName: r.programName, lastEditedAtISO: new Date().toISOString() });
    await TARA.app.returnReview(r.id, "");
  });
  const [goesInto] = await on(COLE, async () => {
    const r = (await COLE.app.loadMyReviewRequests())!.find(s => s.sentAtISO === askedAt)!;
    const into = await COLE.app.returnedUpdateTarget(r);
    await COLE.app.applyReturnedProgram(r.id, "update");
    return [into?.id];
  });
  eq([goesInto, programs(COLE)[0], programs(COLE).slice(1).map(p => [p.id, p.status, p.totalWeeks])], [colesNow, colesDone, [[colesNow, "created", 10]]],
    "a trainer's changes to a program he's since deleted go into the one he's doing it again with, as he's told, never the one he's finished");

  // ─── One the group's finished ──────────────────────────────────────────────
  await resetWorld();
  const past = await put(TARA, BLOCK, { startsOn: addDaysYMD(todayYMD(), -70) });
  const read = (await on(CARA, () => app(CARA).fetchBoardPost(past.id)))!;
  eq([programStage(read.post.program!, todayYMD()).at, read.program?.name], ["finished", "Strength Block"], "a program from ten weeks ago is finished, and can still be looked through");
  const alone = await on(CARA, () => app(CARA).addBoardProgram(read.post, read.program!, CARA.uid));
  eq([alone.name, alone.status, alone.shareOrigin, alone.id !== BLOCK.id, shelf(CARA), await doing(past.id)],
    ["Strength Block", "created", `${TARA.uid}|program_block`, true, ["Strength Block (created)"], []], "...and added for doing alone: a copy of her own, with nobody told");
  eq([(await on(CARA, () => app(CARA).addBoardProgram(read.post, read.program!, CARA.uid))).id, programs(CARA).length], [alone.id, 1], "...once, however many taps");
  save(CARA, archiveProgram(programs(CARA), alone.id));
  eq([(await on(CARA, () => app(CARA).addBoardProgram(read.post, read.program!, CARA.uid))).id, shelf(CARA)], [alone.id, ["Strength Block (created)"]], "...the one she archived coming back instead");
  save(CARA, archiveProgram(completeProgram(programs(CARA), alone.id, storedStart(todayYMD())).programs, alone.id));
  eq([(await on(CARA, () => app(CARA).addBoardProgram(read.post, read.program!, CARA.uid))).id !== alone.id, shelf(CARA)],
    [true, ["Strength Block (completed, archived)", "Strength Block (created)"]], "...or a new one, when the one she archived is one she's finished");

  // ─── What can't be done ────────────────────────────────────────────────────
  await resetWorld();
  const there = await put(TARA, BLOCK);
  CARA.offline = true;
  eq([await refusal(join(CARA, there, { start: todayYMD() })), shelf(CARA)], ["Check your connection and try again.", []], "with no signal she isn't on it, and nothing was added");
  CARA.offline = false;
  eq(await doing(there.id), [], "...nor on the board");

  const keepSet = CARA.store.set.bind(CARA.store);
  CARA.store.set = ((key: string, value: string) => {
    if (key === PROGRAMS_KEY) throw new Error("disk full");
    return keepSet(key, value);
  }) as typeof CARA.store.set;
  eq([await refusal(join(CARA, there, { start: null })), await doing(there.id)], [app(CARA).NOT_SAVED_TO_PROGRAMS, []],
    "a phone that can't keep it takes the join back");
  tick();
  await on(CARA, () => app(CARA).declineBoardPost(there.id, true));
  eq([await refusal(join(CARA, await seenBy(CARA, there.id), { start: null })), await doing(there.id), await declinedOn(there.id)],
    [app(CARA).NOT_SAVED_TO_PROGRAMS, [], ["Cara"]], "...and puts back the decline it took away");
  CARA.store.set = keepSet as typeof CARA.store.set;
  await on(CARA, () => app(CARA).declineBoardPost(there.id, false));

  await db.query(`update public.group_posts set program = program - 'workouts' where id = $1`, [there.id]);
  eq([await refusal(join(CARA, there, { start: null })), await doing(there.id), shelf(CARA)],
    ["This program couldn't be opened. Ask whoever posted it to post it again.", [], []], "nor is she on one that can't be read");
  await on(TARA, () => app(TARA).deleteBoardPost(there.id));
  eq([await refusal(join(CARA, there, { start: todayYMD() })), shelf(CARA)], ["It isn't on the board any more. It may have been deleted.", []], "nor on one that's been deleted since");

  // ─── Leaving ───────────────────────────────────────────────────────────────
  await resetWorld();
  const week = await put(TARA, BLOCK);
  await join(CARA, week, { start: null });
  await join(CODY, week, { start: null });
  await on(CARA, () => app(CARA).leaveBoardPost(week.id));
  eq([await doing(week.id), shelf(CARA)], [["Cody"], ["Strength Block (created)"]], "Cara says she isn't doing it: off it, her copy stays");
  await join(CARA, week, { start: null });

  // Deleting the copy says so too.
  const mine = programs(CARA)[0];
  save(CARA, []);
  await on(CARA, () => app(CARA).leaveBoardsOf(mine));
  eq([await doing(week.id), waiting(CARA)], [["Cody"], []], "her copy deleted: she's off it");

  const codys = programs(CODY).find(p => p.shareOrigin)!;
  save(CODY, [...programs(CODY), { ...codys, id: "another" }].filter(p => p.id !== codys.id));
  await on(CODY, () => app(CODY).leaveBoardsOf(codys));
  eq(await doing(week.id), ["Cody"], "one of two copies deleted: he's still doing it");

  save(CODY, programs(CODY).filter(p => p.id !== "another"));
  CODY.offline = true;
  await on(CODY, () => app(CODY).leaveBoardsOf(codys));
  eq(waiting(CODY), [`${TARA.uid}|program_block`], "deleted with no signal, it waits");
  await on(CODY, () => app(CODY).flushPendingBoardLeaves());
  eq(waiting(CODY), [`${TARA.uid}|program_block`], "...for as long as there's none");
  CODY.offline = false;
  eq(await doing(week.id), ["Cody"], "...the group none the wiser");
  await on(CODY, () => app(CODY).flushPendingBoardLeaves());
  eq([await doing(week.id), waiting(CODY)], [[], []], "...and goes once he's back online");

  await join(CODY, week, { start: null });
  const joinedAgain = programs(CODY).find(p => p.shareOrigin)!;
  CODY.offline = true;
  save(CODY, programs(CODY).filter(p => p.id !== joinedAgain.id));
  await on(CODY, () => app(CODY).leaveBoardsOf(joinedAgain));
  CODY.offline = false;
  await join(CODY, week, { start: null });
  await on(CODY, () => app(CODY).flushPendingBoardLeaves());
  eq([await doing(week.id), waiting(CODY), shelf(CODY)], [["Cody"], [], ["Cody's Own (active)", "Strength Block (created)"]], "joined again before its word got out: he's on it");

  await join(TARA, week, { start: null });
  save(TARA, []);
  await on(TARA, () => app(TARA).leaveBoardsOf(BLOCK));
  eq(await doing(week.id), ["Cody"], "a trainer who deletes the program they posted is off it, and everyone else still on");
  const comeBack = await on(TARA, () => app(TARA).lookAtJoin(week, TARA.uid));
  await join(TARA, week, { start: null });
  eq([comeBack.mine, shelf(TARA), programs(TARA)[0]?.shareOrigin], [null, ["Strength Block (created)"], `${TARA.uid}|program_block`],
    "...and can have it back from their own post");
  CODY.offline = true;
  await on(CODY, () => app(CODY).leaveBoardsOf(CODYS));
  eq(waiting(CODY), [], "a gym user's own program was never on a board, so nothing's said of it");
  CODY.offline = false;

  // ─── Switching to another program ──────────────────────────────────────────
  await resetWorld();
  save(TARA, [BLOCK, NEXT]);
  const CARAS: SavedProgram = { ...CODYS, id: "program_cara", name: "Cara's Own", status: "created", startDate: "" };
  const main = await put(TARA, BLOCK);
  const side = await put(TARA, NEXT, { pin: false });
  await join(CARA, main, { start: todayYMD() });
  await join(CODY, main, { start: todayYMD() });
  takePrompts();
  save(CARA, [...programs(CARA), CARAS]);
  const block = programs(CARA).find(p => p.shareOrigin)!.id;
  /** Make Active Program on My Programs. */
  const activate = (who: Person, id: string) => on(who, async () => {
    await app(who).makeActive(programs(who), id, todayYMD(), { replaceStarted: false }, () => {});
    await app(who).boardsTold();
  });
  const deactivate = (who: Person) => on(who, async () => {
    const before = programs(who);
    save(who, deactivateProgram(before, before.find(p => p.status === "active")!.id, []));
    await app(who).tellBoardsOfSwitch(before, programs(who));
  });
  await activate(CARA, CARAS.id);
  eq([await doing(main.id), await doing(main.id, CARA), waiting(CARA)], [["Cody"], ["Cody"], []], "Cara switches to a program of her own: she isn't among the ones doing the group's, on anyone's phone");
  eq(programs(CARA).map(p => p.id), [block, CARAS.id], "...and her copy stays");
  await activate(CARA, block);
  eq(await doing(main.id), ["Cara", "Cody"], "switched back, she's among them again");
  await deactivate(CARA);
  eq(await doing(main.id), ["Cody"], "made inactive, she isn't");
  await join(CARA, main, { start: null });
  eq(await doing(main.id), ["Cara", "Cody"], "Join puts her back too, with the copy she has");
  await activate(CARA, block);
  await join(CARA, side, { start: todayYMD() });
  takePrompts();
  eq([await doing(main.id), await doing(side.id)], [["Cody"], ["Cara"]], "joining another on the board and starting it: on the one and off the other, as the join's done");

  // Saying he isn't doing it, never joined, or finished.
  const hisCopy = programs(CODY).find(p => p.shareOrigin)!;
  await on(CODY, () => app(CODY).leaveBoardPost(main.id));
  eq(await doing(main.id), [], "Cody says he isn't doing it: off it");
  await activate(CODY, CODYS.id);
  await activate(CODY, hisCopy.id);
  eq(await doing(main.id), ["Cody"], "...and making his copy active again puts him back, as switching back does (0086)");
  await join(CODY, main, { start: null });
  const ran = programs(CODY);
  save(CODY, completeProgram(ran, hisCopy.id, storedStart(todayYMD())).programs);
  await on(CODY, () => app(CODY).tellBoardsOfSwitch(ran, programs(CODY)));
  await activate(CODY, CODYS.id);
  eq(await doing(main.id), ["Cody"], "finished, then on to another: he did it, and stays");
  await activate(TARA, NEXT.id);
  await activate(TARA, BLOCK.id);
  eq(await doing(main.id), ["Cody"], "a copy made active by someone who never joined it puts nobody on the board, its author's own included");

  // Its author, and no signal.
  await join(TARA, main, { start: null });
  await activate(TARA, NEXT.id);
  eq(await doing(main.id), ["Cody"], "its author switches away from her own: off it");
  TARA.offline = true;
  await activate(TARA, BLOCK.id);
  eq(waiting(TARA), [`${TARA.uid}|program_next stopped`, `${COLE.uid}|coles_own doing`, `${TARA.uid}|program_block doing`], "with no signal, back on it waits");
  await activate(TARA, NEXT.id);
  await activate(TARA, BLOCK.id);
  eq(waiting(TARA).filter(w => w.includes("program_block")), [`${TARA.uid}|program_block doing`], "...as the last word on it alone, however often she changes her mind");
  TARA.offline = false;
  await on(TARA, () => app(TARA).flushPendingBoardLeaves());
  eq([await doing(main.id), waiting(TARA)], [["Cody", "Tara"], []], "...and goes once she's back online");

  // ─── A poll of programs ────────────────────────────────────────────────────
  await resetWorld();
  save(TARA, [BLOCK, NEXT]);
  const ask = (who: Person, answers: (SavedProgram | string)[]) => {
    tick();
    return on(who, async () => app(who).createBoardPoll(GROUP, {
      question: PROGRAM_QUESTION,
      answers: await Promise.all(answers.map(async x => (typeof x === "string" ? { text: x, program: null }
        : { text: x.name, program: { id: x.id, snapshot: await app(who).programToPost(x) } }))),
      closesAt: null, notify: false,
    }));
  };
  const which = await ask(TARA, [BLOCK, "Stay as we are", NEXT]);
  eq([which.body, which.poll?.options, which.poll?.programs?.map(x => x?.name ?? null)],
    [PROGRAM_QUESTION, ["Strength Block", "Stay as we are", "Upper Lower"], ["Strength Block", null, "Upper Lower"]], "Tara puts two of her programs to the vote, and staying as they are");
  const votes = (await db.query<{ program: Record<string, unknown> }>(`select program from public.group_poll_programs order by choice`)).rows;
  eq([votes.length, votes.some(v => "shareOrigin" in v.program || "skippedDates" in v.program || "extraWorkouts" in v.program), votes[0].program.status], [2, false, "created"],
    "...each going up as a post's does: the training, and nothing of where she is with it");
  const looking = (await on(CARA, () => app(CARA).fetchPollProgram(which.id, 2)))!;
  eq([looking.program?.name, looking.program?.workouts["0:Upper"][0].name, looking.post.poll?.mine], ["Upper Lower", "Barbell Bench Press", null], "Cara looks through one, day by day");
  eq([await on(CARA, () => app(CARA).fetchPollProgram(which.id, 1)), programs(CARA)], [null, []], "...one that was typed has nothing to look through, and looking puts nothing in My Programs");
  const picked = await on(CARA, () => app(CARA).voteBoardPoll(which.id, 2));
  eq([picked.poll?.mine, picked.poll?.votes, picked.poll?.programs?.[2]?.name], [2, [0, 0, 1], "Upper Lower"], "...and votes for it");
  eq((await ask(TARA, ["Yes", "No"])).poll?.programs, undefined, "a poll of typed answers is as it was");
  CARA.offline = true;
  eq(await refusal(on(CARA, () => app(CARA).fetchPollProgram(which.id, 0))), "Check your connection and try again.", "with no signal it says so");
  CARA.offline = false;

  // ─── The group's program, cancelled ────────────────────────────────────────
  await resetWorld();
  save(TARA, [BLOCK, NEXT]);
  const stops = await put(TARA, BLOCK, { startsOn: addDaysYMD(todayYMD(), -15) });
  await join(CARA, stops, { start: todayYMD() });
  await join(CODY, stops, { start: todayYMD() });
  takePrompts();
  const asTheyWere = [programs(CARA), programs(CODY)];
  tick();
  TARA.offline = true;
  eq(await refusal(on(TARA, () => app(TARA).cancelBoardProgram(stops.id))), "Check your connection and try again.", "with no signal Tara cancels nothing");
  TARA.offline = false;
  eq(await refusal(on(CARA, () => app(CARA).cancelBoardProgram(stops.id))), "You can't change this one any more.", "nor does a member, ever");
  const cancelled = await on(TARA, () => app(TARA).cancelBoardProgram(stops.id));
  eq([programStage(cancelled.program!, todayYMD()), cancelled.pinned, await doing(stops.id)], [{ at: "cancelled", week: 3 }, true, ["Cara", "Cody"]],
    "Tara cancels the group's program in its week 3: it says so where it was, with who's still doing it");
  eq([programs(CARA), programs(CODY)], asTheyWere, "...and nothing on anyone's phone has changed");
  eq([await refusal(join(COLE, stops, { start: null })), shelf(COLE)], ["The group has stopped this program, so there's nothing to join.", []], "Cole, on a board from before, can't join it, and it isn't added");
  const own = await on(COLE, () => app(COLE).fetchBoardPost(stops.id));
  await on(COLE, () => app(COLE).addBoardProgram(own!.post, own!.program!, COLE.uid));
  eq([shelf(COLE), await doing(stops.id)], [["Strength Block (created)"], ["Cara", "Cody"]], "...but he can have a copy to do alone, with nobody told");

  const now = await put(TARA, NEXT);
  /** What someone's asked about on the new one. */
  const askedOf = async (who: Person) => (await on(who, () => app(who).fetchGroupBoard(GROUP)))?.posts.find(p => p.id === now.id)?.program?.stillOn ?? null;
  eq([await askedOf(CARA), await askedOf(CODY), await askedOf(COLE), await askedOf(TARA)], ["Strength Block", "Strength Block", null, null],
    "the next one asks the two who were doing the last, and nobody else");
  CARA.offline = true;
  eq(await refusal(on(CARA, () => app(CARA).keepBoardProgram(now.id))), "Check your connection and try again.", "Keep Going waits for a connection");
  CARA.offline = false;
  const keeps = await on(CARA, () => app(CARA).keepBoardProgram(now.id));
  eq([keeps.program?.stillOn, await askedOf(CARA), programs(CARA), await doing(stops.id)], [undefined, null, asTheyWere[0], ["Cara", "Cody"]],
    "Cara keeps going: she isn't asked again, her program is as it was, and the group sees her still on it");
  answerPrompts(() => null);
  eq([await join(CODY, now, { start: todayYMD() }), await askedOf(CODY), programs(CODY)], [null, "Strength Block", asTheyWere[1]],
    "Cody backs out of replacing his: still asked, and nothing's changed");
  takePrompts();
  answerPrompts(() => "Replace");
  await join(CODY, now, { start: todayYMD() });
  takePrompts();
  eq([shelf(CODY), await doing(stops.id), await doing(now.id), await askedOf(CODY)],
    // Not begun yet, so it goes back to how it was before it was made active.
    [["Cody's Own (paused)", "Strength Block (created)", "Upper Lower (active)"], ["Cara"], ["Cody"], null], "...then switches: the new one's active, the old one kept, and he's on the one and off the other");
  await on(TARA, () => app(TARA).deleteBoardPost(stops.id));
  eq([(await on(CARA, () => app(CARA).fetchGroupBoard(GROUP)))?.posts.map(p => p.id), programs(CARA)], [[now.id], asTheyWere[0]],
    "taken off the board, it's gone from everyone's, and Cara's still doing hers");

  eq(warnings.filter(w => !/disk full|take back a board join|send_expo/.test(w.text)).map(w => `${w.phone}: ${w.text}`), [], "nothing else went wrong quietly");
}

run()
  .catch(e => { failures.push(`✗ threw: ${(e as Error).stack ?? e}`); })
  .finally(async () => {
    await closeWorld().catch(() => {});
    if (failures.length > 0) {
      console.error(failures.join("\n"));
      console.error(`\n${passed} passed, ${failures.length} failed`);
      process.exitCode = 1;
      return;
    }
    console.log(`${passed} passed, 0 failed`);
    console.log("✓ a group's program is joined, kept and left as it should be");
  });
