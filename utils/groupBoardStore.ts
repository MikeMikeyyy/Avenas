// utils/groupBoardStore.ts
//
// Doing a program on a group's board (0081; the rules and words are
// utils/groupBoard.ts): joining puts your own copy of it into My Programs and
// tells the group.
//
// Joining, in this order:
//   1. what it meets here is looked at first (lookAtJoin): a copy from before,
//      from the board or a send of the same program, and whether it's still
//      the training the group's doing. A copy you've changed is never changed
//      back without asking. One you've finished isn't one to do it with: it
//      stays exactly as it is, and joining takes a new copy to start again
//      (utils/programCopies.ts; user report, 2026-12-17), its author too;
//   2. anything it would take the place of is asked about (utils/makeActive.ts),
//      before anything's done;
//   3. the server, so with no signal nothing happens and it says so;
//   4. the copy, as an accepted send's is written (utils/trainerStore.ts). If
//      the phone can't keep it, the join is taken back: the group is never told
//      you're doing a program you don't have, and a Decline it took away is
//      put back (0085);
//   5. made active from the day picked, when one was.
//
// Leaving says you're not doing it, and the copy stays yours: it's stopping, as
// another program made active is, so the copy made active again puts you back
// (0086). What the group's told when the copy is deleted, or another program
// takes its place, is utils/boardPresence.ts.
//
// scripts/verify-board-flows.ts plays it through on simulated phones.

import { PROGRAMS_KEY, WORKOUT_HISTORY_KEY, type CompletedWorkout, type SavedProgram } from "../constants/programs";
import { declineBoardPost, fetchBoardPost, joinBoardPost, leaveBoardPost } from "../lib/groupBoard";
import { scheduleCloudPush } from "../lib/syncManager";
import { boardsTold, forgetLeave } from "./boardPresence";
import { boardOrigin, declinedIt, myCopyOf, myFinishedOf, sameProgramming, type BoardPost } from "./groupBoard";
import { makeActive, type MakeActiveGo } from "./makeActive";
import { restoreProgram } from "./programArchive";
import { isFinished } from "./programCopies";
import { completeIfFinished } from "./programFinish";
import { getJSON, inTurn, readList, writeList } from "./storage";
import { NOT_SAVED_TO_PROGRAMS, takeBoardProgram } from "./trainerStore";

/** What joining a post's program meets on this phone. */
export type JoinLook = {
  programs: SavedProgram[];
  history: CompletedWorkout[];
  /** The program it already is in My Programs, archived or not: my copy, or,
   *  on my own post, the program itself. Never one I've finished. */
  mine: SavedProgram | null;
  /** The last time I finished it, which stays as it is whatever's joined. */
  finished: SavedProgram | null;
  /** My copy isn't the training the group's doing: I've changed it, or the
   *  program was changed before it was posted. */
  differs: boolean;
};

/** What's on this phone alone: my program `post`'s is, and what's logged. For
 *  someone who has joined already, with nothing to compare. One whose last day
 *  has gone by is finished first, as My Programs does before it offers
 *  anything, or it'd still be the one being run. */
export async function lookAtMine(post: BoardPost, uid: string): Promise<JoinLook> {
  await completeIfFinished();
  const [saved, logged] = await Promise.all([
    getJSON<SavedProgram[]>(PROGRAMS_KEY, []),
    getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []),
  ]);
  const programs = Array.isArray(saved) ? saved : [];
  const history = Array.isArray(logged) ? logged : [];
  return { programs, history, mine: myCopyOf(post, programs, uid), finished: myFinishedOf(post, programs, uid), differs: false };
}

/** Looks at what joining `post` meets. The server's asked only when there's a
 *  copy to compare; throws when it can't be, or the post has gone. */
export async function lookAtJoin(post: BoardPost, uid: string): Promise<JoinLook> {
  const look = await lookAtMine(post, uid);
  if (!look.mine || look.mine.id === post.program?.id) return look;
  const posted = await fetchBoardPost(post.id);
  if (!posted) throw new Error("post_gone");
  return { ...look, differs: !!posted.program && !sameProgramming(look.mine, posted.program) };
}

/** What's said about a post whose program isn't one this app can read. */
export const UNREADABLE_PROGRAM = "This program couldn't be opened. Ask whoever posted it to post it again.";

/** A program of mine out of the archive, if that's where it is: joining it,
 *  adding it, or opening it in My Programs, is asking for it. True when it was
 *  there. Throws when it can't be. */
function bringBack(programId: string): Promise<boolean> {
  return inTurn(async () => {
    const saved = await readList<SavedProgram>(PROGRAMS_KEY);
    if (!saved.some(p => p.id === programId && p.archivedAt)) return false;
    await writeList(PROGRAMS_KEY, restoreProgram(saved, programId));
    return true;
  });
}

/** My copy of a board's program, ready to open in My Programs: Joined's Open in
 *  My Programs is always there (user request, 2026-12-24: "open in my programs
 *  will always show"), an archived copy too, which comes back for it. Throws
 *  when it can't. */
export async function bringOutOfArchive(programId: string): Promise<void> {
  if (await bringBack(programId)) scheduleCloudPush();
}

/** My Programs, once `programId` is in it: read back, as a write that fails
 *  says nothing (utils/storage.ts). */
async function programsWith(programId: string): Promise<SavedProgram[]> {
  const programs = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
  if (!programs.some(p => p.id === programId)) throw new Error(NOT_SAVED_TO_PROGRAMS);
  return programs;
}

/** `copy` as it is now: null when it's been deleted or finished since it was
 *  looked at (the last workout done, or its last day gone by with the sheet
 *  up), so it isn't the one to do this with. */
async function stillToDo(copy: SavedProgram): Promise<SavedProgram | null> {
  const programs = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
  return programs.find(p => p.id === copy.id && !isFinished(p)) ?? null;
}

/**
 * Puts the program of a post the group has finished with in My Programs, for
 * doing it alone, and answers with it: a copy of my own, or the one I'd
 * archived, back. Nobody's told, as there's nothing left to join.
 */
export async function addBoardProgram(post: BoardPost, program: SavedProgram, uid: string): Promise<SavedProgram> {
  const origin = boardOrigin(post);
  if (!origin) throw new Error("addBoardProgram: no program");
  const { mine } = await lookAtMine(post, uid);
  if (mine) await bringBack(mine.id);
  const programId = mine?.id ?? await takeBoardProgram(program, origin, null);
  const added = (await programsWith(programId)).find(p => p.id === programId)!;
  scheduleCloudPush();
  return added;
}

/**
 * Joins `post`'s program (steps 3 to 5 above). `copy` is my program it lands on
 * (JoinLook.mine), kept as it is or brought back to the group's (`keep`); null
 * takes a new one. `start` is the day it's made active from, once
 * askToMakeActive has said go, null to leave it in My Programs. A copy
 * finished since it was looked at is left as one finished before it is.
 *
 * `started` is false when it was to be made active and couldn't be: it's in My
 * Programs either way. Throws when nothing was joined.
 */
export async function joinProgram(post: BoardPost, uid: string, how: {
  copy: SavedProgram | null;
  keep: boolean;
  start: { ymd: string; go: MakeActiveGo; replaceWorkout: () => void } | null;
}): Promise<{ post: BoardPost; programId: string; started: boolean }> {
  const origin = boardOrigin(post);
  if (!origin) throw new Error("joinProgram: no program");
  const wasOnIt = post.program?.joined.includes(uid) ?? false;
  const hadDeclined = declinedIt(post, uid);
  const joined = await joinBoardPost(post.id);

  let programId: string;
  let programs: SavedProgram[];
  try {
    const copy = how.copy && await stillToDo(how.copy);
    const own = copy !== null && copy.id === post.program?.id;
    if (copy && (how.keep || own)) {
      programId = copy.id;
      await bringBack(programId);
    } else {
      if (!joined.program) throw new Error(UNREADABLE_PROGRAM);
      programId = await takeBoardProgram(joined.program, origin, copy?.id ?? null);
    }
    programs = await programsWith(programId);
  } catch (e) {
    if (!wasOnIt) {
      await leaveBoardPost(post.id).catch(err => {
        if (__DEV__) console.warn("[avenas] take back a board join", err);
      });
      // The join took my Decline away (0085): nothing happened, so it's back.
      if (hadDeclined) {
        await declineBoardPost(post.id, true).catch(err => {
          if (__DEV__) console.warn("[avenas] put back a board decline", err);
        });
      }
    }
    throw e;
  }
  await forgetLeave(origin);
  scheduleCloudPush();

  let started = false;
  if (how.start) {
    try {
      await makeActive(programs, programId, how.start.ymd, how.start.go, how.start.replaceWorkout);
      started = true;
      // The one it took the place of may be on the same board, which is read
      // again as this is done.
      await boardsTold();
    } catch (e) {
      if (__DEV__) console.warn("[avenas] make a joined program active", e);
    }
  }
  return { post: joined.post, programId, started };
}
