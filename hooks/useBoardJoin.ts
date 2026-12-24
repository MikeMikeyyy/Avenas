// hooks/useBoardJoin.ts
//
// Join (and Joined) on a program on a group's board, wherever it's shown: the
// group's page, its Board page and the program's own page
// (app/trainer/group/[id]/program.tsx). Each draws
// components/trainer/BoardJoinSheet.tsx with what this holds.
//
// A tap on Join looks at what it meets on this phone first
// (utils/groupBoardStore.ts lookAtJoin). Someone already running the program as
// the group's doing it joins there and then, with nothing to ask; anyone else
// gets the sheet: when to start, and what to do with a copy they've changed. One
// they've finished is left as it is, and joining takes a new copy to start again
// (utils/programCopies.ts).
// Once the sheet has gone, a program or a custom workout it would replace is
// asked about (utils/makeActive.ts), and only then is anything done.

import { useState } from "react";
import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";

import { useWorkoutActions } from "../contexts/WorkoutTimerContext";
import type { SavedProgram } from "../constants/programs";
import { leaveBoardPost } from "../lib/groupBoard";
import { todayYMD } from "../utils/dates";
import { boardSays, isPostGone, type BoardPost } from "../utils/groupBoard";
import { bringOutOfArchive, joinProgram, lookAtJoin, lookAtMine, type JoinLook } from "../utils/groupBoardStore";
import { askToMakeActive } from "../utils/makeActive";
import { startDay } from "../utils/programStart";
import { sayNotSaved } from "../utils/saveFailed";

const CHECK_CONNECTION = "Check your connection and try again.";

/** What the sheet is open on: a post, what joining it meets, and whether I'm
 *  on it already. */
export type JoinSheet = { post: BoardPost; look: JoinLook; joined: boolean };

/** Whether my program is the one being run now. */
export const isRunning = (look: JoinLook): boolean => look.mine?.status === "active" && !look.mine.archivedAt;

/** The one I've finished, when there's no other of it here to do: starting again
 *  is a new copy, beside it. */
export const onlyFinished = (look: JoinLook): SavedProgram | null => (look.mine ? null : look.finished);

/** Someone running the program as the group's doing it has nothing to be asked. */
const nothingToAsk = (look: JoinLook): boolean => isRunning(look) && !look.differs;

/** Joins, once whatever it takes the place of has been let go: `startOn` is the
 *  day it's made active from, null to leave it in My Programs. Null on Cancel. */
async function joinOnceAsked(
  post: BoardPost, uid: string, look: JoinLook, keep: boolean, startOn: string | null, replaceWorkout: () => void,
): Promise<{ post: BoardPost; started: boolean } | null> {
  if (!startOn) return joinProgram(post, uid, { copy: look.mine, keep, start: null });
  const go = await askToMakeActive(look.programs, { id: look.mine?.id ?? null, name: post.program?.name ?? "" }, startOn);
  return go ? joinProgram(post, uid, { copy: look.mine, keep, start: { ymd: startOn, go, replaceWorkout } }) : null;
}

/** What's said once it's done: where the program is, and when it starts.
 *  `again`: it's a new copy, beside the one I finished, which has its name. */
function joinedSays(name: string, startOn: string | null, started: boolean, running: boolean, again: boolean): string {
  const today = todayYMD();
  if (running) return `"${name}" is your active program already, so there's nothing else to do.`;
  const it = again ? `A new copy of "${name}"` : `"${name}"`;
  const kept = again ? " The one you finished stays as it is." : "";
  if (!startOn) return `${it} is in My Programs. Make it active there when you're ready to start.${kept}`;
  if (!started) return `${it} is in My Programs, but it couldn't be started. Make it active there.${kept}`;
  return startOn === today
    ? `${it} is your active program, starting today.${kept}`
    : `${it} is your active program. It starts ${startDay(startOn, today)}.${kept}`;
}

export function useBoardJoin({ uid, onPost, onGone }: {
  uid: string | null;
  /** A post as it now is: who's on it has changed. */
  onPost: (post: BoardPost) => void;
  /** It went from the board in the meantime. */
  onGone: (postId: string) => void;
}) {
  const router = useRouter();
  const { replaceWorkout } = useWorkoutActions();
  /** The post whose Join or Joined is on its way. */
  const [joining, setJoining] = useState<string | null>(null);
  const [sheet, setSheet] = useState<JoinSheet | null>(null);

  const refuse = (title: string, post: BoardPost, e: unknown) => {
    Alert.alert(title, boardSays(e, CHECK_CONNECTION));
    if (isPostGone(e)) onGone(post.id);
  };

  // Nothing's decided inside a `try` here: the React Compiler gives up on a
  // hook with a ?: or a && in one.

  /** Does it, `startOn` as joinOnceAsked has it, and says so. */
  const join = async (post: BoardPost, look: JoinLook, keep: boolean, startOn: string | null) => {
    if (!uid || !post.program) return;
    const name = post.program.name;
    const wasOnIt = post.program.joined.includes(uid);
    const running = isRunning(look) && !startOn;
    const again = onlyFinished(look) !== null;
    const title = wasOnIt ? (startOn ? "You're All Set" : "Program Added") : post.program.stillOn ? "You've Switched" : "You've Joined";
    const couldnt = wasOnIt ? "Couldn't do that" : "Couldn't join";
    setJoining(post.id);
    try {
      const done = await joinOnceAsked(post, uid, look, keep, startOn, replaceWorkout);
      if (done) {
        onPost(done.post);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert(title, joinedSays(name, startOn, done.started, running, again));
      }
    } catch (e) {
      refuse(couldnt, post, e);
    }
    setJoining(null);
  };

  /** Join, or Joined, tapped on a post. */
  const press = async (post: BoardPost) => {
    if (!uid || joining || !post.program) return;
    const joined = post.program.joined.includes(uid);
    const lookAt = joined ? lookAtMine : lookAtJoin;
    const straightIn = (look: JoinLook) => !joined && nothingToAsk(look);
    setJoining(post.id);
    try {
      const look = await lookAt(post, uid);
      if (straightIn(look)) {
        await join(post, look, true, null);
        return;
      }
      setSheet({ post, look, joined });
    } catch (e) {
      refuse("Couldn't join", post, e);
    }
    setJoining(null);
  };

  /** I'm not doing it: off the post, and my copy stays mine. It's stopping, as
   *  another program made active is, so making my copy active again puts me
   *  back (0086). */
  const leave = async (post: BoardPost) => {
    setJoining(post.id);
    try {
      onPost(await leaveBoardPost(post.id));
    } catch (e) {
      refuse("Couldn't leave it", post, e);
    }
    setJoining(null);
  };

  /** My program, on My Programs: out of the archive first, when that's where it
   *  is (bringOutOfArchive). */
  const open = async (programId: string) => {
    try {
      await bringOutOfArchive(programId);
    } catch (e) {
      if (__DEV__) console.warn("[avenas] bring a board's program out of the archive", e);
      sayNotSaved("that change");
      return;
    }
    router.navigate({ pathname: "/programs", params: { focus: programId } });
  };

  return { joining, sheet, close: () => setSheet(null), press, join, leave, open };
}

export type BoardJoin = ReturnType<typeof useBoardJoin>;
