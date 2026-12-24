// utils/groupBoard.ts
//
// A group's board (user request and picks, 2026-12-13, "Group Board" canvas,
// layout A; migrations 0081 and 0082): what a group's owner and trainers put up
// for everyone in it, on the group's page above Group Activity. A message, a
// program most of the group is doing (or both), one of them pinned to the top,
// and polls, which stand under whatever is pinned.
//
// A poll's answer can be a program, looked through before voting; and the
// group's program can be cancelled, which leaves everyone their copy and asks
// whoever was doing it on the next one: switch, or keep going (user requests,
// 2026-12-16).
//
// What's here is pure (scripts/verify-group-board.ts): a post read back
// (checked, since it's what someone else's phone sent), the order a board is
// shown in and which of it fits on the group's page, what each person may do to
// a post, when a poll is over, which week of its program the group is in, which
// of my programs is my copy of it, and every word of it. The calls are
// lib/groupBoard.ts, joining and leaving utils/groupBoardStore.ts. Who may do
// what is the server's to decide; postActions only hides what it would refuse.
//
// Who picked an answer is shown on it, and who's doing a program on its post,
// with their faces (user request, 2026-12-13).
//
// Anyone in the group but whoever put a program up can Decline it (0085; user
// request and picks, 2026-12-24): whoever put it up and the group's owner and
// trainers see who has, beside who's doing it, and Join stays on the card, for
// joining later. A post is pinned and unpinned by whoever put it up, or the
// owner, and only the owner pins over someone else's (same day; it was any
// trainer, on any post).
//
// Copy rule: no em dashes.

import type { GroupMember } from "../constants/groups";
import { normaliseSets, type SavedProgram, type WorkoutMap } from "../constants/programs";
import { addDaysYMD, daysBetweenYMD, fmtAgo, fromYMD, MONTH_FULL, MONTH_NAMES, toYMD } from "./dates";
import { alertMessage } from "./errors";
import { copiesOf, copyInUse, finishedOn, lastFinished } from "./programCopies";
import { startDay, startOptions, startsLabel, startsLater } from "./programStart";
import { firstName } from "./trainerLists";

// ─── Limits (the server's, 0081 to 0083) ─────────────────────────────────────

export const BOARD_BODY_MAX = 2000;
export const POLL_QUESTION_MAX = 200;
export const POLL_ANSWER_MAX = 80;
export const POLL_ANSWERS_MIN = 2;
export const POLL_ANSWERS_MAX = 6;
/** Polls running on a group's board at once, whoever started them (user
 *  request, 2026-12-16; 0083). One that's over doesn't count. */
export const OPEN_POLLS_MAX = 3;
/** The furthest ahead a poll's last day can be picked: under the year the
 *  server takes, whatever the time of day. */
export const POLL_WITHIN_DAYS = 364;

// ─── What a board holds ──────────────────────────────────────────────────────

export type BoardAuthor = { id: string; name: string; photoUri?: string };

/** A program as the board says it, on a post or as a poll's answer. */
export type ProgramLine = {
  /** Its author's id for it: with the author, whose program a copy is. */
  id: string;
  name: string;
  weeks: number;
  days: number;
  cycleDays: number;
};

/** The program a post carries, as the board says it. The program itself comes
 *  with lib/groupBoard.ts fetchBoardPost, or with joining. */
export type BoardProgram = ProgramLine & {
  /** "YYYY-MM-DD" the group starts it together, null when no day was set. */
  startsOn: string | null;
  /** Who's doing it, the first to join first. */
  joined: string[];
  /** Who has declined it, the first to first (0085): everyone's to whoever put
   *  it up and the group's owner and trainers, my own alone to anyone else.
   *  Absent when nobody has, and on a group page saved on this phone before
   *  it was read with them (utils/groupPage.ts keeps the board as it was). */
  declined?: string[];
  /** When the group stopped it (Cancel program). */
  cancelledAt?: string;
  /** On the program that took the place of one the group stopped: the name of
   *  that one, while I'm still doing it and haven't joined this or said I'm
   *  keeping going. */
  stillOn?: string;
};

export type BoardPoll = {
  options: string[];
  /** The answers that are programs, null in the place of one that was typed.
   *  Absent when none is. */
  programs?: (ProgramLine | null)[];
  /** How many picked each answer. */
  votes: number[];
  /** Who picked each, the first to first: fewer than its count when someone
   *  has left the group or a block is between us. Absent on a board saved on
   *  this phone before it was read with them. */
  voters?: string[][];
  /** The answer I picked, null for none. */
  mine: number | null;
  /** When it ends, null when it stays open till it's closed. */
  closesAt: string | null;
  /** When it was closed by hand. */
  closedAt: string | null;
  /** Whether it was open when the server answered (see pollOpen). */
  open: boolean;
};

export type BoardPost = {
  id: string;
  /** A post's words, "" for a program alone. A poll's question. */
  body: string;
  pinned: boolean;
  createdAt: string;
  editedAt: string | null;
  author: BoardAuthor;
  program: BoardProgram | null;
  poll: BoardPoll | null;
};

/** A board as it's read: newest first, and what to ask with for the ones
 *  before them (null when that's all of them). */
export type GroupBoard = { posts: BoardPost[]; next: string | null };

// ─── Read back ───────────────────────────────────────────────────────────────

type Json = Record<string, unknown>;
const object = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const text = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim().slice(0, max) : null;
const whole = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
const moment = (v: unknown): string | null =>
  typeof v === "string" && Number.isFinite(new Date(v).getTime()) ? v : null;
/** Account ids, each once. */
const people = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((u): u is string => typeof u === "string" && u !== ""))] : [];

/** A program's name and length, or null when it isn't one this app can say: its
 *  author's phone wrote it, so nothing is taken on trust. */
function programLineOf(p: Json | null): ProgramLine | null {
  if (!p) return null;
  const id = text(p.id, 200);
  const name = text(p.name, 200);
  const weeks = whole(p.weeks, 1, 520);
  const days = whole(p.days, 1, 366);
  const cycleDays = whole(p.cycleDays, 1, 366);
  return id && name && weeks && days && cycleDays ? { id, name, weeks, days, cycleDays } : null;
}

/** The program a post carries. */
function programOf(raw: unknown): BoardProgram | null {
  const p = object(raw);
  const line = programLineOf(p);
  if (!p || !line) return null;
  const cancelledAt = moment(p.cancelledAt);
  const stillOn = text(p.stillOn, 200);
  const declined = people(p.declined);
  return {
    ...line,
    startsOn: typeof p.startsOn === "string" && fromYMD(p.startsOn) ? p.startsOn : null,
    joined: people(p.joined),
    ...(declined.length > 0 ? { declined } : {}),
    ...(cancelledAt ? { cancelledAt } : {}),
    ...(stillOn ? { stillOn } : {}),
  };
}

function pollOf(raw: unknown): BoardPoll | null {
  const p = object(raw);
  if (!p || !Array.isArray(p.options) || !Array.isArray(p.votes)) return null;
  const options = p.options.map(o => text(o, POLL_ANSWER_MAX));
  if (options.length < POLL_ANSWERS_MIN || options.length > POLL_ANSWERS_MAX || options.some(o => o === null)) return null;
  const votes = options.map((_, i) => whole((p.votes as unknown[])[i], 0, 1_000_000) ?? 0);
  const voters = Array.isArray(p.voters) ? p.voters : [];
  // One that can't be read is its name alone, as a typed answer is.
  const given = Array.isArray(p.programs) ? p.programs : [];
  const programs = options.map((_, i) => programLineOf(object(given[i])));
  return {
    options: options as string[],
    ...(programs.some(a => a !== null) ? { programs } : {}),
    votes,
    voters: options.map((_, i) => people(voters[i])),
    mine: whole(p.mine, 0, options.length - 1),
    closesAt: moment(p.closesAt),
    closedAt: moment(p.closedAt),
    open: p.open === true,
  };
}

/** A post as the server answers it, or null when it's nothing this app can
 *  show. One whose program can't be read keeps its words. */
export function boardPostOf(raw: unknown): BoardPost | null {
  const p = object(raw);
  const a = object(p?.author);
  if (!p || !a) return null;
  const id = text(p.id, 64);
  const authorId = text(a.id, 64);
  const createdAt = moment(p.createdAt);
  if (!id || !authorId || !createdAt) return null;
  const body = text(p.body, BOARD_BODY_MAX) ?? "";
  const base = {
    id,
    body,
    pinned: p.pinned === true,
    createdAt,
    editedAt: moment(p.editedAt),
    author: {
      id: authorId,
      name: text(a.name, 80) ?? "Someone",
      ...(typeof a.photo === "string" && a.photo !== "" ? { photoUri: a.photo } : {}),
    },
  };
  if (p.kind === "poll") {
    const poll = pollOf(p.poll);
    return poll && body !== "" ? { ...base, program: null, poll } : null;
  }
  // A kind a later build adds isn't a message.
  if (p.kind !== "post") return null;
  const program = programOf(p.program);
  return program || body !== "" ? { ...base, program, poll: null } : null;
}

/** A whole board as the server answers it. Null for anything that isn't one
 *  (someone who isn't in the group is answered null). */
export function groupBoardOf(raw: unknown): GroupBoard | null {
  const b = object(raw);
  if (!b || !Array.isArray(b.posts)) return null;
  return {
    posts: b.posts.map(boardPostOf).filter((p): p is BoardPost => p !== null),
    next: moment(b.next),
  };
}

// ─── The order it's in ───────────────────────────────────────────────────────

const time = (iso: string) => new Date(iso).getTime();
const newestFirst = (a: BoardPost, b: BoardPost) => time(b.createdAt) - time(a.createdAt) || a.id.localeCompare(b.id);

/** `posts` with `post` in it, in place of how it was. One post a group is
 *  pinned, so one that is takes the pin off any other, as the server does. */
export function withPost(posts: readonly BoardPost[], post: BoardPost): BoardPost[] {
  return [
    ...posts.filter(p => p.id !== post.id).map(p => (post.pinned && p.pinned ? { ...p, pinned: false } : p)),
    post,
  ].sort(newestFirst);
}

export const withoutPost = (posts: readonly BoardPost[], id: string): BoardPost[] => posts.filter(p => p.id !== id);

/** The board with the posts before it added (Show Older Posts). What's pinned
 *  and every open poll come with the first read, however old, so an older page
 *  can hold one again. Anything newer than where the first read stopped that
 *  isn't in it has gone from the board since. */
export function withOlder(board: GroupBoard, older: GroupBoard): GroupBoard {
  if (board.next === null) return board;
  const from = time(board.next);
  const have = new Set(board.posts.map(p => p.id));
  const before = older.posts.filter(p => {
    if (have.has(p.id) || time(p.createdAt) >= from) return false;
    have.add(p.id);
    return true;
  });
  return { posts: [...board.posts, ...before].sort(newestFirst), next: older.next };
}

/** The board without what someone I've blocked put on it, or them among who's
 *  doing a program or picked an answer. The server leaves them out (0081); this is for a block made
 *  with no signal, which holds on this phone until it gets there
 *  (utils/moderation.ts syncBlocks), as Group Activity's rows do (shownWins). */
export function withoutBlocked(board: GroupBoard, blocked: ReadonlySet<string>): GroupBoard {
  if (blocked.size === 0) return board;
  const seen = (ids: string[]) => ids.filter(u => !blocked.has(u));
  return {
    ...board,
    posts: board.posts.filter(p => !blocked.has(p.author.id)).map(p => ({
      ...p,
      program: p.program && { ...p.program, joined: seen(p.program.joined) },
      // The counts stay: a result reads the same for the whole group.
      poll: p.poll && { ...p.poll, voters: p.poll.voters?.map(seen) },
    })),
  };
}

const DAY_MS = 86400000;
/** How long a program the group stopped stays on the board (user request,
 *  2026-12-16: "only show the cancelled one for a certain amount of time"). The
 *  server leaves it out after that (0082); this is for a board read before. */
const CANCELLED_DAYS = 7;
const goesAt = (cancelledAt: string): number => time(cancelledAt) + CANCELLED_DAYS * DAY_MS;

/** The Board page's order: what's pinned, the polls still open, then the rest,
 *  each newest first. A cancelled program goes once its week is up. */
export function boardOrder(posts: readonly BoardPost[], now: number): BoardPost[] {
  const rank = (p: BoardPost) => (p.pinned ? 0 : p.poll && pollOpen(p.poll, now) ? 1 : 2);
  return posts
    .filter(p => !p.program?.cancelledAt || now < goesAt(p.program.cancelledAt))
    .sort((a, b) => rank(a) - rank(b) || newestFirst(a, b));
}

/** Whether the group has as many polls running as it can. A board read always
 *  has every one of them on it, however old. */
export const pollsFull = (posts: readonly BoardPost[], now: number): boolean =>
  posts.filter(p => p.poll && pollOpen(p.poll, now)).length >= OPEN_POLLS_MAX;

/** What New Poll says then, before anything's written. One of its trainers
 *  can't close another's, so there's waiting too. */
export const POLLS_FULL_TITLE = `${OPEN_POLLS_MAX} polls are running`;
export const POLLS_FULL_MESSAGE =
  `A group can have up to ${OPEN_POLLS_MAX} polls running at a time. Close one, or wait for one to end, then start another.`;

/** How long a poll that's over keeps its result on the group's page. */
const ENDED_POLL_DAYS = 2;
/** How long the newest message stays on the group's page. */
const RECENT_POST_DAYS = 14;

/**
 * What the group's page shows of its board (layout A): the pinned post in full,
 * the polls under it (the open ones, and one just over with its result), and
 * the newest message in a line. A quiet board's last word stays up only while
 * there's nothing else on it, a poll long over included, so a board with
 * anything on it always shows something. A program the group stopped isn't
 * news: once another's pinned it's behind See all. `more`: there's something
 * to see there.
 */
export function boardOnGroupPage(board: GroupBoard, now: number): {
  pinned: BoardPost | null;
  polls: BoardPost[];
  latest: BoardPost | null;
  more: boolean;
} {
  const ordered = boardOrder(board.posts, now);
  const pinned = ordered.find(p => p.pinned) ?? null;
  const fresh = ordered
    .filter(p => {
      if (!p.poll) return false;
      if (pollOpen(p.poll, now)) return true;
      const ended = pollEndedAt(p.poll);
      return ended !== null && now - time(ended) < ENDED_POLL_DAYS * DAY_MS;
    })
    .slice(0, OPEN_POLLS_MAX);
  const newest = ordered.find(p => !p.pinned && !p.poll && !p.program?.cancelledAt) ?? null;
  const latest = newest && (now - time(newest.createdAt) < RECENT_POST_DAYS * DAY_MS || (!pinned && fresh.length === 0)) ? newest : null;
  const polls = pinned || fresh.length > 0 || latest ? fresh : ordered.slice(0, 1);
  const shown = (pinned ? 1 : 0) + polls.length + (latest ? 1 : 0);
  return { pinned, polls, latest, more: board.next !== null || ordered.length > shown };
}

// ─── Who may do what ─────────────────────────────────────────────────────────

/** Me in this group: whether I'm its owner, and whether I may post (its owner
 *  or one of its trainers). */
export type BoardMe = { uid: string | null; owns: boolean; coaches: boolean };

/** What ··· on a post offers: `poll` adds one under it, `end` changes when a
 *  poll does, `cancel` stops its program for the group. On a program that was
 *  stopped, `leave` says I'm not still doing it (its card has no Joined to say
 *  so from), and `delete` takes it off the board before its week is up. */
export type PostAction = "poll" | "edit" | "pin" | "unpin" | "cancel" | "end" | "close" | "leave" | "report" | "delete";

/** Whether I may pin a post (a new one, or `post`) with `pinned` up there:
 *  over nothing, over my own, or, the group's owner, over anyone's (0085). */
export function pinFree(me: BoardMe, pinned: BoardPost | null | undefined, post?: BoardPost): boolean {
  return me.owns || !pinned || pinned.id === post?.id || pinned.author.id === me.uid;
}

/** What I may do to a post, in the order its menu lists it, with `pinned` the
 *  board's pinned post (left out where only whether there's anything matters,
 *  ··· itself). Nothing on my own that only the server would refuse, and
 *  nothing at all for someone whose account isn't known yet. */
export function postActions(post: BoardPost, me: BoardMe, now: number, pinned?: BoardPost | null): PostAction[] {
  if (!me.uid) return [];
  const mine = post.author.id === me.uid;
  /** A poll and a program are run by whoever put them up, or the owner, and
   *  so is a post's pin (0085). */
  const runs = me.owns || (mine && me.coaches);
  const stopped = !!post.program?.cancelledAt;
  const actions: PostAction[] = [];
  if (post.poll) {
    if (pollOpen(post.poll, now) && runs) actions.push("end", "close");
  } else {
    if (post.pinned && me.coaches) actions.push("poll");
    if (mine && me.coaches && !stopped) actions.push("edit");
    if (runs && post.pinned) actions.push("unpin");
    if (runs && !post.pinned && !stopped && pinFree(me, pinned, post)) actions.push("pin");
    if (post.program && runs && !isOver(post.program, toYMD(new Date(now)))) actions.push("cancel");
  }
  if (stopped && post.program!.joined.includes(me.uid)) actions.push("leave");
  if (!mine) actions.push("report");
  if (mine || me.owns) actions.push("delete");
  return actions;
}

// ─── The group's program ─────────────────────────────────────────────────────

/** Where the group is with a post's program: no day set, still to start, in a
 *  week of it (`day` 1 to 7 of that week), done, or stopped (`week` the one it
 *  was in, null when it hadn't started or had no day). */
export type ProgramStage =
  | { at: "open" }
  | { at: "ahead" }
  | { at: "running"; week: number; day: number }
  | { at: "finished"; endedOn: string }
  | { at: "cancelled"; week: number | null };

type Run = Pick<BoardProgram, "startsOn" | "weeks" | "cancelledAt">;

export function programStage(program: Run, today: string): ProgramStage {
  if (program.cancelledAt) {
    const then = programStage({ startsOn: program.startsOn, weeks: program.weeks }, toYMD(new Date(program.cancelledAt)));
    return { at: "cancelled", week: then.at === "running" ? then.week : null };
  }
  const gone = program.startsOn ? daysBetweenYMD(program.startsOn, today) : null;
  if (!program.startsOn || gone === null) return { at: "open" };
  if (gone < 0) return { at: "ahead" };
  const week = Math.floor(gone / 7) + 1;
  if (week > program.weeks) return { at: "finished", endedOn: addDaysYMD(program.startsOn, program.weeks * 7 - 1) };
  return { at: "running", week, day: (gone % 7) + 1 };
}

/** Whether the group's done with a program: been through it, or stopped it.
 *  There's nothing to join, and only a copy to do alone. */
export const isOver = (program: Run, today: string): boolean => {
  const { at } = programStage(program, today);
  return at === "finished" || at === "cancelled";
};

/** "Stopped in week 3 of 8", or how long ago, for one that hadn't started or
 *  had no day to start. */
export function stoppedLine(program: Run, now: number): string {
  const stage = programStage(program, toYMD(new Date(now)));
  if (stage.at === "cancelled" && stage.week) return `Stopped in week ${stage.week} of ${program.weeks}`;
  return program.cancelledAt ? `Stopped ${fmtAgo(program.cancelledAt, now)}` : "Stopped";
}

/** When a stopped program goes from the board by itself: "It goes by itself in
 *  5 days", beside the way to take it off now. */
export function goesLine(cancelledAt: string, now: number): string {
  const days = Math.ceil((goesAt(cancelledAt) - now) / DAY_MS);
  return days > 1 ? `It goes by itself in ${days} days` : "It goes by itself within a day";
}

/** The line a program's card says its start with: "Starts Mon 4 Jan", "Week 3
 *  of 8". Null with no day set, and once it's over. */
export function stageLabel(program: Pick<BoardProgram, "startsOn" | "weeks">, stage: ProgramStage): string | null {
  if (stage.at === "ahead" && program.startsOn) return startsLabel(program.startsOn);
  if (stage.at === "running") return `Week ${stage.week} of ${program.weeks}`;
  return null;
}

/** How many are doing it, in words, of the `of` people in the group: "5 of 8
 *  have joined" while it's still to start (or has no day), "are in" once it
 *  has, as its list is "Who's In" (peopleTitle; user pick, 2026-12-23: "doing
 *  it" read oddly). "Be the first to join" at none. Null for one that's over
 *  with nobody on it. */
export function joinedLine(joined: number, of: number, stage: ProgramStage): string | null {
  const one = joined === 1;
  if (stage.at === "finished") return joined > 0 ? `${joined} did it` : null;
  if (stage.at === "cancelled") return joined > 0 ? `${joined} ${one ? "is" : "are"} still in` : null;
  if (joined === 0) return "Be the first to join";
  // Never "8 of 7", with a member list read a moment before the board was.
  const all = Math.max(joined, of);
  if (stage.at === "running") return `${joined} of ${all} ${one ? "is" : "are"} in`;
  return `${joined} of ${all} ${one ? "has" : "have"} joined`;
}

/** Over the list of who's on it: "Who's In" (user pick, 2026-12-23; it was
 *  "Doing It", which read oddly), "Joined" before it has started. */
export const peopleTitle = (stage: ProgramStage): string =>
  stage.at === "cancelled" ? "Who's Still In" : stage.at === "running" ? "Who's In" : "Joined";

/** The people with these ids, as far as the group's list has them. */
export const facesOf = (ids: readonly string[], members: ReadonlyMap<string, GroupMember>): GroupMember[] =>
  ids.map(id => members.get(id)).filter((m): m is GroupMember => m !== undefined);

/** "5 October to 29 November", with the years when it isn't all this year's. */
export function runDates(program: Pick<BoardProgram, "startsOn" | "weeks">, today: string): string | null {
  const from = program.startsOn ? fromYMD(program.startsOn) : null;
  const to = program.startsOn ? fromYMD(addDaysYMD(program.startsOn, program.weeks * 7 - 1)) : null;
  if (!from || !to) return null;
  const thisYear = (fromYMD(today) ?? to).getFullYear();
  const day = (d: Date, year: boolean) => `${d.getDate()} ${MONTH_FULL[d.getMonth()]}${year ? ` ${d.getFullYear()}` : ""}`;
  return `${day(from, from.getFullYear() !== to.getFullYear())} to ${day(to, to.getFullYear() !== thisYear)}`;
}

/** How a copy of a post's program knows whose it is (SavedProgram.shareOrigin),
 *  the same as a copy of it accepted from a send. */
export const boardOrigin = (post: BoardPost): string | null => (post.program ? `${post.author.id}|${post.program.id}` : null);

/** A post's program as it's in My Programs: my copies of it, from the board or
 *  a send of the same program, and, on my own post, the program itself. */
function inMyPrograms(post: BoardPost, programs: readonly SavedProgram[], uid: string | null): SavedProgram[] {
  const origin = boardOrigin(post);
  return origin && uid ? copiesOf(origin, programs, uid) : [];
}

/**
 * The program in My Programs I'd do a post's with: the one being run, else its
 * author's own, else the newest copy. Never one I've finished, which stays as
 * it is: with nothing else here it's null, and joining takes a new copy
 * (utils/programCopies.ts).
 */
export const myCopyOf = (post: BoardPost, programs: readonly SavedProgram[], uid: string | null): SavedProgram | null =>
  copyInUse(inMyPrograms(post, programs, uid));

/** The last time I finished a post's program, when it's still here. */
export const myFinishedOf = (post: BoardPost, programs: readonly SavedProgram[], uid: string | null): SavedProgram | null =>
  lastFinished(inMyPrograms(post, programs, uid));

/** What an exercise is told apart by as programming: everything prescribed. Not
 *  its ids, which are each copy's own, nor the details a custom one carries,
 *  which its author can touch up without changing the program. Empty fields are
 *  left out and the rest put in order: the server keeps a program's fields in
 *  an order of its own. */
function prescribed(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(prescribed);
  const o = object(v);
  if (!o) return v;
  return Object.fromEntries(
    Object.keys(o)
      .filter(k => k !== "id" && k !== "customDetails" && o[k] !== undefined && o[k] !== null && o[k] !== false && o[k] !== "")
      .sort()
      .map(k => [k, prescribed(o[k])]),
  );
}

function daysPrescribed(workouts: WorkoutMap | undefined): unknown {
  const map = workouts ?? {};
  return Object.keys(map).sort().map(k => [k, (map[k] ?? []).map(ex => prescribed({ ...ex, sets: normaliseSets(ex) }))]);
}

type Programming = Pick<SavedProgram, "totalWeeks" | "cyclePattern" | "workouts">;

/** Whether two programs are the same training: their weeks, their days and what
 *  each prescribes. A copy they've changed isn't; one that's only been renamed is. */
export function sameProgramming(a: Programming, b: Programming): boolean {
  const said = (p: Programming) => JSON.stringify([p.totalWeeks, p.cyclePattern, daysPrescribed(p.workouts)]);
  return said(a) === said(b);
}

/**
 * The start the Join sheet offers first: the group's day while that's still to
 * come, else the first day it can start here (`earliest`: today, or tomorrow
 * once a workout's logged today). Null when the group set no day: then when to
 * start is the question. `late` is the week the group is already in.
 */
export function joinStart(program: Pick<BoardProgram, "startsOn" | "weeks">, today: string, earliest: string): { ymd: string | null; late: number | null } {
  const stage = programStage(program, today);
  if (stage.at === "ahead" && program.startsOn) return { ymd: program.startsOn < earliest ? earliest : program.startsOn, late: null };
  // On its first day, starting today is starting with them; from tomorrow it's
  // a day late, which isn't worth a word.
  if (stage.at === "running") return { ymd: earliest, late: stage.week > 1 ? stage.week : null };
  return { ymd: null, late: null };
}

/** "You finished this on Wednesday 25 November" (with its year when that isn't
 *  this one), of the one that stays as it is when I do it again. */
export function finishedLine(finished: SavedProgram, today: string): string {
  const day = finishedOn(finished);
  if (!day) return "You've finished this before";
  return day === today ? "You finished this today" : `You finished this on ${startDay(day, today)}`;
}

/** "Start Monday 4 January", "Start Today", "Start Tomorrow". */
export function startButton(ymd: string, today: string): string {
  if (ymd === today) return "Start Today";
  if (ymd === addDaysYMD(today, 1)) return "Start Tomorrow";
  return `Start ${startDay(ymd, today)}`;
}

/** The day a new post offers for its program's start: the one its author's own
 *  is set to start on, else the coming Monday. */
export function groupStartFor(program: SavedProgram, today: string): string {
  const days = startOptions(today, []);
  // A Monday that's tomorrow is offered as Tomorrow.
  const monday = days.find(d => d.key === "monday") ?? days.find(d => d.key === "tomorrow");
  return startsLater(program, today) ?? monday?.ymd ?? today;
}

/** The first day a post's start can be picked: back as far as the group could
 *  still be doing it (a program posted once it's under way). */
export const earliestGroupStart = (weeks: number, today: string): string => addDaysYMD(today, -(Math.max(1, weeks) * 7 - 1));

// ─── Polls ───────────────────────────────────────────────────────────────────

/** Whether a poll still takes answers: closed by hand, or past its end by this
 *  phone's clock since it was read, it doesn't. */
export const pollOpen = (poll: BoardPoll, now: number): boolean =>
  poll.open && poll.closedAt === null && (poll.closesAt === null || time(poll.closesAt) > now);

/** When a poll that's over ended: closed by hand, or its time up. */
export const pollEndedAt = (poll: BoardPoll): string | null => poll.closedAt ?? poll.closesAt;

export const pollTotal = (poll: BoardPoll): number => poll.votes.reduce((n, v) => n + v, 0);

/** The answers that came first, once a poll's over: none while nobody voted. */
export function pollWinners(poll: BoardPoll): number[] {
  const best = Math.max(0, ...poll.votes);
  return best === 0 ? [] : poll.votes.flatMap((n, i) => (n === best ? [i] : []));
}

/** The poll as it'll be with my answer on `choice` (null takes it back), me
 *  (`uid`) among who picked it: shown as it's tapped, put back if the server
 *  says no. */
export function withMyVote(post: BoardPost, choice: number | null, uid: string | null): BoardPost {
  if (!post.poll) return post;
  const { votes, voters, mine } = post.poll;
  return {
    ...post,
    poll: {
      ...post.poll,
      votes: votes.map((n, i) => Math.max(0, n - (i === mine ? 1 : 0) + (i === choice ? 1 : 0))),
      voters: votes.map((_, i) => {
        const others = (voters?.[i] ?? []).filter(u => u !== uid);
        return uid && i === choice ? [...others, uid] : others;
      }),
      mine: choice,
    },
  };
}

// ─── Declining ───────────────────────────────────────────────────────────────

/** Whether the card offers me Decline on a post's program: anyone in the group
 *  but whoever put it up (0085; user request, 2026-12-24: "unless you created
 *  it"), while the group is still to start it or doing it, until I've joined
 *  it. Not while I'm asked about the one the group stopped for it: Keep Going
 *  is my no there. */
export function canDecline(post: BoardPost, uid: string | null, today: string): boolean {
  const p = post.program;
  if (!uid || !p || post.author.id === uid || p.stillOn) return false;
  if (p.joined.includes(uid)) return false;
  const at = programStage(p, today).at;
  return at !== "finished" && at !== "cancelled";
}

/** I've declined a post's program. */
export const declinedIt = (post: BoardPost, uid: string | null): boolean =>
  !!uid && !!post.program?.declined?.includes(uid);

/** The program with me (`uid`) among who declined it, or not: shown as it's
 *  tapped, put back if the server says no. */
export function withMyDecline(post: BoardPost, declined: boolean, uid: string | null): BoardPost {
  if (!post.program || !uid) return post;
  const others = (post.program.declined ?? []).filter(u => u !== uid);
  return { ...post, program: { ...post.program, declined: declined ? [...others, uid] : others } };
}

/** What Decline asks first: who'll see it, and that Join stays (user request,
 *  2026-12-24: "we might choose to join later"). */
export function boardDeclineWords(programName: string): { title: string; body: string } {
  return {
    title: "Decline Program",
    body: `Decline "${programName}"? The group's owner and trainers will see you declined it. You can still join it later.`,
  };
}

/** How many have declined, beside how many are in, for whoever may see them
 *  (whoever put it up, the group's owner and trainers): "2 declined". Null at
 *  none, and to anyone else, who sees only their own. */
export function declinedLine(post: BoardPost, me: BoardMe): string | null {
  const n = post.program?.declined?.length ?? 0;
  const sees = me.coaches || (!!me.uid && post.author.id === me.uid);
  return sees && n > 0 ? `${n} declined` : null;
}

/**
 * Sends one post's taps one at a time, the last tap winning: someone who
 * changes their mind before the first one's answered has the second sent after
 * it, whatever was tapped between. Answers with the post as the server has it
 * once the last is in, or null when an earlier tap is still sending and will
 * answer for this one. What fails, fails the tap that began it, which knows the
 * post as it was before any of them. A poll's votes, and Decline and Declined.
 */
export function lastTapSender<T>(send: (postId: string, value: T) => Promise<BoardPost>) {
  const sending = new Map<string, { next: { value: T } | null }>();
  return async (postId: string, value: T): Promise<BoardPost | null> => {
    const under = sending.get(postId);
    if (under) {
      under.next = { value };
      return null;
    }
    const turn: { next: { value: T } | null } = { next: { value } };
    sending.set(postId, turn);
    try {
      let post: BoardPost | null = null;
      while (turn.next) {
        const picked = turn.next.value;
        turn.next = null;
        post = await send(postId, picked);
      }
      return post;
    } finally {
      sending.delete(postId);
    }
  };
}

/** A poll's votes, one at a time (lastTapSender). */
export const voteSender = (send: (postId: string, choice: number | null) => Promise<BoardPost>) =>
  lastTapSender<number | null>(send);

/** "5 of 8 voted" while it's open, "7 votes" once it's over: who's in the group
 *  changes after that, and the result doesn't. */
export function votesLine(poll: BoardPoll, of: number, now: number): string {
  const total = pollTotal(poll);
  if (total === 0) return pollOpen(poll, now) ? "No votes yet" : "No votes";
  if (!pollOpen(poll, now)) return `${total} ${total === 1 ? "vote" : "votes"}`;
  return `${total} of ${Math.max(total, of)} voted`;
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const shortDay = (d: Date) => `${DAY_SHORT[d.getDay()]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;

/**
 * How long a poll has left (user request: "the poll can have an expiry date or
 * shows how long it will last for"): "Ends in 5 hours" on its last day, "Ends
 * tomorrow", "Ends in 3 days" for a week, then the day, "Ends Mon 21 Dec". One
 * with no end says it's open until it's closed. Once it's over, how long ago.
 */
export function pollEndLine(poll: BoardPoll, now: number): string {
  if (!pollOpen(poll, now)) {
    const ended = pollEndedAt(poll);
    return ended ? `${poll.closedAt ? "Closed" : "Ended"} ${fmtAgo(ended, now)}` : "Closed";
  }
  if (poll.closesAt === null) return "Open until it's closed";
  const end = new Date(poll.closesAt);
  const days = daysBetweenYMD(toYMD(new Date(now)), toYMD(end)) ?? 0;
  if (days >= 7) return `Ends ${shortDay(end)}`;
  if (days > 1) return `Ends in ${days} days`;
  if (days === 1) return "Ends tomorrow";
  // Rounded down: never more time than there is.
  const mins = Math.max(1, Math.floor((end.getTime() - now) / 60000));
  if (mins < 60) return `Ends in ${mins} ${mins === 1 ? "minute" : "minutes"}`;
  const hours = Math.floor(mins / 60);
  return `Ends in ${hours} ${hours === 1 ? "hour" : "hours"}`;
}

/** The ends a new poll offers beside Pick a Date and No End Date. */
export const POLL_LENGTHS: readonly { label: string; days: number }[] = [
  { label: "1 Day", days: 1 },
  { label: "3 Days", days: 3 },
  { label: "1 Week", days: 7 },
  { label: "2 Weeks", days: 14 },
];
/** How long a new poll runs unless it's changed: a week. */
export const POLL_DAYS = 7;

/** The moment a poll ends when `ymd` is its last day: the end of that day where
 *  it was set. */
export function pollEndOf(ymd: string): string | null {
  const d = fromYMD(ymd);
  return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59).toISOString() : null;
}

/** "Ends Mon 21 Dec", for a poll being set: always its day, to check it. */
export function endsOnLabel(ymd: string): string {
  const d = fromYMD(ymd);
  return d ? `Ends ${shortDay(d)}` : "No end date";
}

// ─── Writing one ─────────────────────────────────────────────────────────────

/** Whether a new post starts with its pin on: one with a program, while nothing
 *  else is up there that people still need (a program the group has finished or
 *  stopped isn't). Whoever writes it can say otherwise, where they may pin over
 *  what's there at all (pinFree). */
export function pinsByItself(hasProgram: boolean, pinned: BoardPost | null, today: string): boolean {
  if (!hasProgram) return false;
  return !pinned || (pinned.program !== null && isOver(pinned.program, today));
}

/** Under a new post's Pin to the Top: what pinning it does, or why it's off,
 *  where only the group's owner may pin over what's there (0085). */
export function pinRowSub(me: BoardMe, pinned: BoardPost | null, pin: boolean): string {
  if (pinned && !pinFree(me, pinned)) return `${firstName(pinned.author.name)}'s post is pinned. Only the group's owner can pin over it.`;
  return pin && pinned ? "In place of what's pinned now" : "Stays first until you pin another";
}

/** An answer being written. Its box goes by its id, so it keeps its words and
 *  the keyboard while another is added or taken out. */
export type AnswerBox = {
  id: number;
  text: string;
  /** It's this program, not something typed. */
  program?: SavedProgram;
  /** Taken out, its box still shutting: no part of the poll from the tap, or
   *  Start Poll straight after it sent the answer to everyone. */
  going?: true;
};

/** The boxes a new poll starts with: the two it can't go up without. */
export const FIRST_ANSWERS: readonly AnswerBox[] = Array.from({ length: POLL_ANSWERS_MIN }, (_, id) => ({ id, text: "" }));

/** The answers there are, whatever boxes are still shutting. */
export const answersIn = (boxes: readonly AnswerBox[]): readonly AnswerBox[] => boxes.filter(b => !b.going);

const nextId = (boxes: readonly AnswerBox[]): number => Math.max(-1, ...boxes.map(b => b.id)) + 1;
const isTyped = (b: AnswerBox): boolean => !b.program && b.text.trim() !== "";

/** New Poll's + Answer (user request, 2026-12-16): one more box at the end, six
 *  at the most. */
export function withAnswer(boxes: readonly AnswerBox[]): readonly AnswerBox[] {
  if (answersIn(boxes).length >= POLL_ANSWERS_MAX) return boxes;
  return [...boxes, { id: nextId(boxes), text: "" }];
}

/** An answer's −: it's out, whatever it says, two left at the least. Its box
 *  goes once it has shut (withoutBox). A program that's one of two leaves an
 *  empty box: there's no other way out of it, and a poll needs two. */
export function withoutAnswer(boxes: readonly AnswerBox[], id: number): readonly AnswerBox[] {
  if (answersIn(boxes).length > POLL_ANSWERS_MIN) return boxes.map(b => (b.id === id ? { ...b, going: true as const } : b));
  return boxes.map(b => (b.id === id && b.program ? { id, text: "" } : b));
}

/** The programs among a new poll's answers. */
export const programsIn = (boxes: readonly AnswerBox[]): SavedProgram[] => answersIn(boxes).flatMap(b => (b.program ? [b.program] : []));

/** How many programs a poll can have: the answers left by what's typed. An
 *  empty box is room for one. */
export const programRoom = (boxes: readonly AnswerBox[]): number => POLL_ANSWERS_MAX - answersIn(boxes).filter(isTyped).length;

/** New Poll's + Program: the poll with `picked` as its programs, programRoom at
 *  the most. One it has already keeps its place, one no longer picked goes, and
 *  a new one takes an empty box before it's one more at the end. */
export function withPrograms(boxes: readonly AnswerBox[], picked: readonly SavedProgram[]): readonly AnswerBox[] {
  const kept = answersIn(boxes).filter(b => !b.program || picked.some(p => p.id === b.program!.id));
  const fresh = picked.slice(0, programRoom(boxes)).filter(p => !kept.some(b => b.program?.id === p.id));
  let id = nextId(boxes);
  const boxFor = (program: SavedProgram): AnswerBox => ({ id: id++, text: "", program });
  const filled = kept.map(b => {
    const next = b.program || isTyped(b) ? undefined : fresh.shift();
    return next ? boxFor(next) : b;
  });
  const all = [...filled, ...fresh.map(boxFor)];
  while (all.length < POLL_ANSWERS_MIN) all.push({ id: id++, text: "" });
  return all;
}

/** What a poll of programs asks when nothing's been typed. */
export const PROGRAM_QUESTION = "Which program should we do next?";

/** A box that has shut, gone. */
export const withoutBox = (boxes: readonly AnswerBox[], id: number): readonly AnswerBox[] => boxes.filter(b => b.id !== id);

/** A poll's answer as it goes up: what it says, and the program it is. */
export type PollAnswer = { text: string; program: SavedProgram | null };

/** The answers there are, the empty boxes left out. */
export const answersOf = (boxes: readonly AnswerBox[]): PollAnswer[] =>
  answersIn(boxes).filter(b => b.program || isTyped(b)).map(b => ({ text: b.program?.name ?? b.text.trim(), program: b.program ?? null }));

/** Whether a new poll can go up: a question and two answers or more, no two
 *  typed the same (two programs can share a name: each is looked through by
 *  itself). `say` is what's wrong when it isn't only unfinished. */
export function pollReady(question: string, boxes: readonly AnswerBox[]): { ok: boolean; say: string | null } {
  const answers = answersOf(boxes);
  const typed = answers.filter(a => !a.program).map(a => a.text.toLowerCase());
  const twice = new Set(typed).size < typed.length;
  return {
    ok: question.trim() !== "" && answers.length >= POLL_ANSWERS_MIN && !twice,
    say: twice ? "Two answers are the same." : null,
  };
}

// ─── Words ───────────────────────────────────────────────────────────────────

/** Who put it up, as a card says it: "You", or their name. */
export const postedBy = (post: BoardPost, uid: string | null): string => (post.author.id === uid ? "You" : post.author.name);

/** "Jordan · 2 hours ago", with "Edited" once it has been. */
export function bylineOf(post: BoardPost, uid: string | null, now: number): string {
  return `${postedBy(post, uid)} · ${fmtAgo(post.createdAt, now)}${post.editedAt ? " · Edited" : ""}`;
}

/** The newest message's line on the group's page, after who said it: its words,
 *  or the program it put up. The words that came with a program are on the
 *  board: the line stops after three, and a program's name is never cut short. */
export const lineOf = (post: BoardPost): string => (post.program ? `posted "${post.program.name}"` : post.body);

/** What an answer says: a program's whole name, which the poll itself keeps no
 *  longer than something typed. */
export const answerWords = (poll: BoardPoll, choice: number): string => poll.programs?.[choice]?.name ?? poll.options[choice];

/** Everything a post says, as a report of it keeps it (utils/moderation.ts
 *  reportPost): its words, its program's name, a poll's answers. */
export function wordsOf(post: BoardPost): string {
  const { poll } = post;
  return [
    post.program ? `Program: ${post.program.name}` : null,
    post.body || null,
    ...(poll ? poll.options.map((_, i) => `- ${answerWords(poll, i)}`) : []),
  ].filter(Boolean).join("\n");
}

/** What the server refuses, in plain words (the errors 0081 to 0085 raise). */
const REFUSED: readonly (readonly [RegExp, string])[] = [
  [/post_gone/, "It isn't on the board any more. It may have been deleted."],
  [/poll_closed/, "This poll has closed."],
  [/program_cancelled/, "The group has stopped this program, so there's nothing to join."],
  [/program_stopped/, "The group has stopped this program, so there's nothing to decline."],
  [/program_joined/, "You've joined this program. Leave it first to decline it."],
  [/own_program/, "It's your program, so there's nothing to decline."],
  [/pin_taken/, "Only the group's owner can pin over someone else's post."],
  [/board_limit/, "You've posted as many times as you can in a day. Try again tomorrow."],
  [/polls_running/, POLLS_FULL_MESSAGE],
  [/not_your_post/, "You can't change this one any more."],
  [/not_group_trainer/, "Only the group's owner and its trainers can post on the board."],
];

/** What to say about something the board wouldn't do. */
export function boardSays(e: unknown, fallback: string): string {
  const msg = e instanceof Error ? e.message : "";
  return REFUSED.find(([re]) => re.test(msg))?.[1] ?? alertMessage(e, fallback);
}

/** Whether a post went while it was on screen: the page reads the board again. */
export const isPostGone = (e: unknown): boolean => e instanceof Error && e.message.includes("post_gone");

/** A post's program in full, once it's one this phone can keep: the fields
 *  every copy is built from, checked, since another phone wrote them. */
export function boardSnapshotOf(raw: unknown): SavedProgram | null {
  const p = object(raw);
  if (!p) return null;
  const name = text(p.name, 200);
  const cycle = Array.isArray(p.cyclePattern) && p.cyclePattern.length > 0 && p.cyclePattern.every(d => typeof d === "string");
  const days = object(p.workouts);
  if (!name || !cycle || !days || !whole(p.totalWeeks, 1, 520) || !whole(p.cycleDays, 1, 366) || !whole(p.trainingDays, 0, 366)) return null;
  const exercises = Object.values(days).every(d =>
    Array.isArray(d) && d.every(ex => { const e = object(ex); return !!e && typeof e.name === "string" && typeof e.id === "string"; }));
  return exercises ? ({ ...p, name } as unknown as SavedProgram) : null;
}
