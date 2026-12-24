// utils/boardPresence.ts
//
// What the groups with a program of mine on their board are told as it changes
// on this phone (utils/groupBoard.ts; 0081, 0084), so who's doing it is who's
// really doing it:
//
//   left     its copy was deleted: I'm off it
//   stopped  another program was made active, or this one inactive: I'm not
//            among the ones doing it (user request, 2026-12-17), as when I say
//            I'm not doing it (0086)
//   doing    it was made active again, today or to start later: I'm back
//            among them, if I'd joined it, whichever way I'd stopped (user
//            pick, 2026-12-24). Nobody who never joined is ever put on one
//
// A program on hold is still being done, and a finished one was. Which program
// it is goes by its origin; one of my own is mine, and only a trainer's account
// can have put one on a board.
//
// With no signal the last word on each program waits, and goes when the phone's
// back online (hooks/useTrainerHubPrefetch.ts), as an accepted send's "deleted my
// copy" does. Nothing here throws, and nothing waits on it.
//
// scripts/verify-board-flows.ts plays it through on simulated phones.

import { PENDING_BOARD_LEAVES_KEY } from "../constants/groups";
import { PROGRAMS_KEY, type SavedProgram } from "../constants/programs";
import { getMyUid } from "../lib/chat";
import { leaveBoardProgram, switchBoardProgram } from "../lib/groupBoard";
import { isNetworkFailure } from "./errors";
import { copiesOf, gaveUp, isFinished } from "./programCopies";
import { getJSON, setJSON } from "./storage";
import { viewerIsPT } from "./trainerStore";

type Word = { origin: string; says: "left" | "stopped" | "doing" };

/** One change to the waiting list at a time: a delete and the phone coming back
 *  online each read it, wait on the server and write it back. */
let chain: Promise<unknown> = Promise.resolve();
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn);
  chain = run.catch(() => {});
  return run;
}

/** What's waiting. One kept as its origin alone is from before a switch was
 *  said, when all there was to say was "left". */
const waitingWords = async (): Promise<Word[]> => {
  const saved = await getJSON<(Word | string)[]>(PENDING_BOARD_LEAVES_KEY, []);
  return Array.isArray(saved) ? saved.map(w => (typeof w === "string" ? { origin: w, says: "left" } : w)) : [];
};

/** "sender|program" as the two it's made of. A program's id could hold a "|";
 *  an account's can't. */
function partsOf(origin: string): { author: string; programId: string } | null {
  const at = origin.indexOf("|");
  return at > 0 && at < origin.length - 1 ? { author: origin.slice(0, at), programId: origin.slice(at + 1) } : null;
}

/** Tells the server. True when it's been told, or never can be (a database
 *  without 0081 or 0084): only a phone with no signal has something to try
 *  again. */
async function say({ origin, says }: Word): Promise<boolean> {
  const parts = partsOf(origin);
  if (!parts) return true;
  try {
    if (says === "left") await leaveBoardProgram(parts.author, parts.programId);
    else await switchBoardProgram(parts.author, parts.programId, says === "doing");
    return true;
  } catch (e) {
    if (isNetworkFailure(e)) return false;
    if (__DEV__) console.warn("[avenas] tell a group's board", says, e);
    return true;
  }
}

/** Says what `find` finds there is to say, each in place of anything still
 *  waiting about its program. In its turn from the call itself, so boardsTold
 *  after it waits for it. */
function tell(what: string, find: () => Promise<Word[]>): Promise<void> {
  return inTurn(async () => {
    const words = await find();
    if (words.length === 0) return;
    const before = await waitingWords();
    const unsaid: Word[] = [];
    for (const w of words) if (!(await say(w))) unsaid.push(w);
    const rest = before.filter(w => !words.some(x => x.origin === w.origin));
    if (unsaid.length > 0 || rest.length !== before.length) await setJSON(PENDING_BOARD_LEAVES_KEY, [...rest, ...unsaid]);
  }).catch(e => {
    if (__DEV__) console.warn("[avenas]", what, PENDING_BOARD_LEAVES_KEY, e);
  });
}

/** Who a program of mine could be on a board as: its origin, and for a
 *  trainer's account its own. */
const originsOf = (p: Pick<SavedProgram, "id" | "shareOrigin">, uid: string | null): string[] =>
  [p.shareOrigin, uid ? `${uid}|${p.id}` : undefined].filter((o): o is string => !!o);

const myUidAsPoster = async () => (await viewerIsPT() ? getMyUid() : null);

/**
 * `program` has been deleted from My Programs (call it once it's gone): I'm not
 * doing it any more, on any group's board it's on, unless it's here again, to
 * do or finished since (gaveUp).
 */
export function leaveBoardsOf(program: Pick<SavedProgram, "id" | "shareOrigin" | "status" | "completedDate">): Promise<void> {
  return tell("leaveBoardsOf", async () => {
    const left = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
    const uid = await myUidAsPoster();
    return originsOf(program, uid)
      .filter(o => gaveUp(program, copiesOf(o, left, uid)))
      .map(origin => ({ origin, says: "left" }));
  });
}

/**
 * My Programs went from `before` to `after` by one being made active or
 * inactive (call it once that's saved): the one that stopped being active isn't
 * being done any more, unless that finished it, and the one that's active now
 * is.
 */
export function tellBoardsOfSwitch(before: readonly SavedProgram[], after: readonly SavedProgram[]): Promise<void> {
  return tell("tellBoardsOfSwitch", async () => {
    const was = before.find(p => p.status === "active");
    const now = after.find(p => p.status === "active");
    if (was?.id === now?.id) return [];
    const uid = await myUidAsPoster();
    const doing = now ? originsOf(now, uid) : [];
    const then = was && after.find(p => p.id === was.id);
    const stopped = then && !isFinished(then) ? originsOf(then, uid).filter(o => !doing.includes(o)) : [];
    return [
      ...stopped.map((origin): Word => ({ origin, says: "stopped" })),
      ...doing.map((origin): Word => ({ origin, says: "doing" })),
    ];
  });
}

/** Once everything said so far has got there, or is waiting for a signal. */
export const boardsTold = (): Promise<void> => inTurn(async () => {});

/** Sends what waited for a signal, stopping at the first that still can't go. */
export function flushPendingBoardLeaves(): Promise<void> {
  return inTurn(async () => {
    const waiting = await waitingWords();
    if (waiting.length === 0) return;
    const left = [...waiting];
    while (left.length > 0 && await say(left[0])) left.shift();
    if (left.length !== waiting.length) await setJSON(PENDING_BOARD_LEAVES_KEY, left);
  });
}

/** Joined again before its word got out: it isn't true any more. */
export function forgetLeave(origin: string): Promise<void> {
  return inTurn(async () => {
    const waiting = await waitingWords();
    if (waiting.some(w => w.origin === origin)) await setJSON(PENDING_BOARD_LEAVES_KEY, waiting.filter(w => w.origin !== origin));
  }).catch(e => {
    if (__DEV__) console.warn("[avenas]", "forgetLeave", PENDING_BOARD_LEAVES_KEY, e);
  });
}
