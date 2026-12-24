// lib/groupBoard.ts
//
// A group's board, its server calls (migrations 0081 to 0086;
// utils/groupBoard.ts has the rules and the words). Everything on a board goes through these
// functions: its tables answer the API with nothing, and the server decides who
// may do what. The read the group's page makes fails soft (null: no Board
// section rather than an empty one it can't vouch for, as on a database without
// 0081); everything else throws, for the page to say (boardSays).

import { supabase } from "./supabase";
import { boardPostOf, boardSnapshotOf, groupBoardOf, type BoardPost, type GroupBoard } from "../utils/groupBoard";
import type { SavedProgram } from "../constants/programs";

/** A group's board: the newest posts, and with them whatever's pinned and
 *  every poll still open. Null when it couldn't be read. */
export async function fetchGroupBoard(groupId: string): Promise<GroupBoard | null> {
  const { data, error } = await supabase.rpc("get_group_board", { p_group: groupId });
  if (error) {
    if (__DEV__) console.warn("[avenas] load group board", error.message);
    return null;
  }
  return groupBoardOf(data);
}

/** The posts before `before` (GroupBoard.next): Show Older Posts. */
export async function fetchOlderPosts(groupId: string, before: string): Promise<GroupBoard> {
  const { data, error } = await supabase.rpc("get_group_board", { p_group: groupId, p_before: before });
  if (error) throw new Error(error.message);
  return groupBoardOf(data) ?? { posts: [], next: null };
}

/** One post, its program with it. */
export type BoardPostWithProgram = { post: BoardPost; program: SavedProgram | null };

function withProgramOf(data: unknown): BoardPostWithProgram | null {
  const d = data as { post?: unknown; program?: unknown } | null;
  const post = boardPostOf(d?.post);
  return post ? { post, program: boardSnapshotOf(d?.program) } : null;
}

/** A post and its program in full, to look through before joining. Null once
 *  it's gone, or I'm not in the group any more. */
export async function fetchBoardPost(postId: string): Promise<BoardPostWithProgram | null> {
  const { data, error } = await supabase.rpc("get_group_post", { p_post: postId });
  if (error) throw new Error(error.message);
  return withProgramOf(data);
}

/** One of a poll's programs in full, with its poll, to look through before
 *  voting. Null once the poll's gone, or I'm not in the group any more. */
export async function fetchPollProgram(postId: string, choice: number): Promise<BoardPostWithProgram | null> {
  const { data, error } = await supabase.rpc("get_group_poll_program", { p_post: postId, p_choice: choice });
  if (error) throw new Error(error.message);
  return withProgramOf(data);
}

/** A call that answers with the post as it now is. */
async function postFrom(fn: string, args: Record<string, unknown>): Promise<BoardPost> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  const post = boardPostOf(data);
  if (!post) throw new Error(`${fn}: no post came back`);
  return post;
}

/** A new post: words, a program, or both. `program` is ready to leave the phone
 *  (utils/trainerStore.ts programToPost). */
export function createBoardPost(groupId: string, post: {
  body: string;
  program: { id: string; snapshot: SavedProgram } | null;
  startsOn: string | null;
  pin: boolean;
  notify: boolean;
}): Promise<BoardPost> {
  return postFrom("create_group_post", {
    p_group: groupId,
    p_body: post.body,
    p_program: post.program?.snapshot ?? null,
    p_program_id: post.program?.id ?? null,
    p_starts_on: post.program ? post.startsOn : null,
    p_pin: post.pin,
    p_notify: post.notify,
  });
}

/** A new poll. An answer that's a program has it ready to leave the phone, as a
 *  post's is. */
export function createBoardPoll(groupId: string, poll: {
  question: string;
  answers: { text: string; program: { id: string; snapshot: SavedProgram } | null }[];
  /** When it ends, null to stay open till it's closed. */
  closesAt: string | null;
  notify: boolean;
}): Promise<BoardPost> {
  return postFrom("create_group_poll", {
    p_group: groupId,
    p_question: poll.question,
    p_options: poll.answers.map(a => a.text),
    p_closes_at: poll.closesAt,
    p_notify: poll.notify,
    // Left out with none: a poll of typed answers goes up on a database
    // without 0082 too.
    ...(poll.answers.some(a => a.program)
      ? { p_programs: poll.answers.map(a => a.program && { id: a.program.id, program: a.program.snapshot }) }
      : {}),
  });
}

export const editBoardPost = (postId: string, body: string, startsOn: string | null): Promise<BoardPost> =>
  postFrom("edit_group_post", { p_post: postId, p_body: body, p_starts_on: startsOn });

/** To the top, in place of whatever was there, or back among the rest. */
export const pinBoardPost = (postId: string, pinned: boolean): Promise<BoardPost> =>
  postFrom("pin_group_post", { p_post: postId, p_pinned: pinned });

export const setBoardPollEnd = (postId: string, closesAt: string | null): Promise<BoardPost> =>
  postFrom("set_group_poll_end", { p_post: postId, p_closes_at: closesAt });

export const closeBoardPoll = (postId: string): Promise<BoardPost> => postFrom("close_group_poll", { p_post: postId });

/** My answer, or null to take it back. */
export const voteBoardPoll = (postId: string, choice: number | null): Promise<BoardPost> =>
  postFrom("vote_group_poll", { p_post: postId, p_choice: choice });

/** I'm doing a post's program: the group sees it, and the program comes back
 *  in full for the copy that goes into My Programs. */
export async function joinBoardPost(postId: string): Promise<BoardPostWithProgram> {
  const { data, error } = await supabase.rpc("join_group_post", { p_post: postId });
  if (error) throw new Error(error.message);
  const joined = withProgramOf(data);
  if (!joined) throw new Error("join_group_post: no post came back");
  return joined;
}

/** Stops a post's program for the group. Nobody's copy changes. */
export const cancelBoardProgram = (postId: string): Promise<BoardPost> => postFrom("cancel_group_program", { p_post: postId });

/** Keep Going, on the post whose program took the place of the one I'm doing:
 *  I stay on mine, and it isn't asked again. */
export const keepBoardProgram = (postId: string): Promise<BoardPost> => postFrom("keep_group_program", { p_post: postId });

/** I'm Not Doing This: off the list of who's doing it, for everyone. It's
 *  stopping, as making another program active is (0086), so my copy made active
 *  again puts me back (switchBoardProgram), and so does Join. */
export const leaveBoardPost = (postId: string): Promise<BoardPost> => postFrom("leave_group_post", { p_post: postId });

/** I'm not doing a post's program (`declined`), or I take that back (0085):
 *  whoever put it up and the group's owner and trainers see it. Joining takes
 *  it back too. */
export const declineBoardPost = (postId: string, declined: boolean): Promise<BoardPost> =>
  postFrom("decline_group_post", { p_post: postId, p_declined: declined });

/** My copy of `author`'s program went: I'm off it in every group it's on the
 *  board of. */
export async function leaveBoardProgram(author: string, programId: string): Promise<void> {
  const { error } = await supabase.rpc("leave_group_program", { p_author: author, p_program_id: programId });
  if (error) throw new Error(error.message);
}

/** My copy of `author`'s program was made active, or stopped being: I'm among
 *  the ones doing it again, or not any more, wherever I'd joined it (0084). */
export async function switchBoardProgram(author: string, programId: string, doing: boolean): Promise<void> {
  const { error } = await supabase.rpc("switch_group_program", { p_author: author, p_program_id: programId, p_doing: doing });
  if (error) throw new Error(error.message);
}

/** Off the board, for everyone. One that's already gone is no error. A program
 *  that was stopped is still asked about on the next one (0082). */
export async function deleteBoardPost(postId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_group_post", { p_post: postId });
  if (error) throw new Error(error.message);
}
