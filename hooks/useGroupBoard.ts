// hooks/useGroupBoard.ts
//
// What a page showing a group's board needs round its posts (utils/groupBoard.ts):
// the clock a poll counts down and closes by, voting, Join (useBoardJoin),
// Decline and Keep Going, the sheet that writes and changes posts
// (components/trainer/BoardSheet.tsx), and the board read again when the app's
// come back to or something's posted while it's on screen. The group's page
// (components/trainer/BoardSection.tsx) and its Board page
// (app/trainer/group/[id]/board.tsx) each hold the posts themselves, in the
// group page's saved copy, and are told of every change.

import { useCallback, useEffect, useState } from "react";
import { Alert, AppState } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { useBoardJoin } from "./useBoardJoin";
import type { BoardSheetOpen } from "../components/trainer/BoardSheet";
import { declineBoardPost, fetchGroupBoard, keepBoardProgram, voteBoardPoll } from "../lib/groupBoard";
import { onPushArrived } from "../lib/push";
import { toYMD } from "../utils/dates";
import {
  boardDeclineWords, boardSays, declinedIt, isPostGone, lastTapSender, pollOpen, voteSender, withMyDecline, withMyVote,
  type BoardPost, type GroupBoard,
} from "../utils/groupBoard";

/** How often the clock moves on with nothing else to wait for. */
const TICK_MS = 30000;

const CHECK_CONNECTION = "Check your connection and try again.";

/** Every vote goes through the one sender, whichever page it's tapped on. */
const sendVote = voteSender(voteBoardPoll);
/** And every Decline and Declined. */
const sendDecline = lastTapSender(declineBoardPost);

/** My answer (`uid`'s) shows as it's tapped, and goes back if the server won't
 *  have it. Null takes it back. On the board, and on a poll's program opened
 *  from it (app/trainer/group/[id]/program.tsx). */
export function castVote(post: BoardPost, choice: number | null, uid: string | null, { onPost, onGone, readAgain }: {
  onPost: (post: BoardPost) => void;
  onGone: (postId: string) => void;
  /** It closed while it was on screen: how it ended is the server's to say. */
  readAgain: () => void;
}): void {
  onPost(withMyVote(post, choice, uid));
  sendVote(post.id, choice).then(
    after => { if (after) onPost(after); },
    (e: unknown) => {
      onPost(post);
      Alert.alert("Couldn't vote", boardSays(e, CHECK_CONNECTION));
      if (isPostGone(e)) onGone(post.id);
      else readAgain();
    },
  );
}

/** The board's clock, in ms: on by itself every half minute, and the moment a
 *  poll on it ends, so it closes in front of whoever's reading it. */
export function useBoardClock(posts: readonly BoardPost[]): number {
  const [now, setNow] = useState(() => Date.now());
  const nextEnd = Math.min(
    ...posts.map(p => (p.poll?.closesAt && pollOpen(p.poll, now) ? new Date(p.poll.closesAt).getTime() : Infinity)),
  );
  useEffect(() => {
    const wait = Math.max(250, Math.min(TICK_MS, nextEnd - Date.now() + 50));
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [now, nextEnd]);
  return now;
}

export function useGroupBoard({ groupId, uid, posts, onPost, onGone, onBoard }: {
  groupId: string;
  uid: string | null;
  posts: readonly BoardPost[];
  /** A post that's new, or as it now is. */
  onPost: (post: BoardPost) => void;
  /** One that's off the board. */
  onGone: (postId: string) => void;
  /** The whole board, read again. */
  onBoard: (board: GroupBoard) => void;
}) {
  const router = useRouter();
  const now = useBoardClock(posts);
  const readBoard = () => void fetchGroupBoard(groupId).then(board => { if (board) onBoard(board); });
  /** A post that's new or has changed. With a program the group has stopped, or
   *  another I'm on, a change on one card is one on another (0082: joining takes
   *  me off one that's stopped, and leaving it answers the next one's question;
   *  0084: starting one takes me off the one I was doing), so the board's read
   *  again. */
  const changed = (post: BoardPost) => {
    onPost(post);
    const also = (p: BoardPost) => uid !== null && p.id !== post.id && !!p.program?.joined.includes(uid);
    if ([post, ...posts].some(p => p.program?.cancelledAt || p.program?.stillOn || also(p))) readBoard();
  };
  const join = useBoardJoin({ uid, onPost: changed, onGone });
  const [sheet, setSheet] = useState<BoardSheetOpen | null>(null);

  // Back in the app, what others have posted and voted since; and something
  // posted while the board's on screen, as its notification comes up over it.
  // A tap on that notification lands on the group's page, which may be the one
  // open already: nothing would move, and the post wouldn't be there.
  useFocusEffect(useCallback(() => {
    if (!groupId) return;
    let active = true;
    const readAgain = () => void fetchGroupBoard(groupId).then(board => { if (active && board) onBoard(board); });
    const back = AppState.addEventListener("change", state => { if (state === "active") readAgain(); });
    const stopListening = onPushArrived("groupBoard", data => { if (data.url === `/trainer/group/${groupId}`) readAgain(); });
    return () => { active = false; back.remove(); stopListening(); };
  }, [groupId, onBoard]));

  const vote = (post: BoardPost, choice: number | null) => castVote(post, choice, uid, { onPost, onGone, readAgain: readBoard });

  /** Keep Going with the one the group stopped: the question goes as it's
   *  tapped, and comes back if the server never hears of it. */
  const keep = (post: BoardPost) => {
    if (!post.program) return;
    onPost({ ...post, program: { ...post.program, stillOn: undefined } });
    keepBoardProgram(post.id).then(
      after => { onPost(after); readBoard(); },
      (e: unknown) => {
        onPost(post);
        Alert.alert("Couldn't do that", boardSays(e, CHECK_CONNECTION));
        if (isPostGone(e)) onGone(post.id);
      },
    );
  };

  /** Decline, asked first, or Declined, tapped to take it back with nothing
   *  to ask (0085): the card shows it as it's tapped, and it's put back if the
   *  server never hears of it. Join stays on the card either way (user request,
   *  2026-12-24: "we might choose to join later"). */
  const decline = (post: BoardPost) => {
    if (!post.program || !uid) return;
    const undo = declinedIt(post, uid);
    const send = () => {
      onPost(withMyDecline(post, !undo, uid));
      sendDecline(post.id, !undo).then(
        after => { if (after) onPost(after); },
        (e: unknown) => {
          onPost(post);
          Alert.alert(undo ? "Couldn't do that" : "Couldn't decline it", boardSays(e, CHECK_CONNECTION));
          if (isPostGone(e)) onGone(post.id);
        },
      );
    };
    if (undo) {
      send();
      return;
    }
    const words = boardDeclineWords(post.program.name);
    Alert.alert(words.title, words.body, [
      { text: "Cancel", style: "cancel" },
      { text: "Decline", style: "destructive", onPress: send },
    ]);
  };

  const view = (post: BoardPost) =>
    router.navigate({ pathname: "/trainer/group/[id]/program", params: { id: groupId, post: post.id } });
  /** One of a poll's programs, to look through and vote for. */
  const viewAnswer = (post: BoardPost, choice: number) =>
    router.navigate({ pathname: "/trainer/group/[id]/program", params: { id: groupId, post: post.id, choice: String(choice) } });

  return {
    now,
    today: toYMD(new Date(now)),
    changed,
    join,
    vote,
    keep,
    decline,
    view,
    viewAnswer,
    sheet,
    openNew: () => setSheet({ on: "new" }),
    /** New Post itself: the next program, straight after one's cancelled. */
    openNewPost: () => setSheet({ on: "new", at: "post" }),
    openPost: (post: BoardPost) => setSheet({ on: "post", post }),
    /** Who's doing its program. */
    openPeople: (post: BoardPost) => setSheet({ on: "people", post }),
    closeSheet: () => setSheet(null),
  };
}
