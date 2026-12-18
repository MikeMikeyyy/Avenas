// utils/makeActive.ts
//
// Making a program active from a page: My Programs' Make Active Program, and
// joining a program on a group's board (utils/groupBoardStore.ts). The two ask
// the same question and change the same things, so one program made active from
// either is the same program. The change to the programs themselves is
// utils/programLifecycle.ts activateProgram; the builder's Set as Active asks
// its own three-way question (app/new-program.tsx).
//
// It ends the current program's run: it's shelved where it stands, and making
// it active again later starts it over from week 1. So with another program
// active this asks first, in the builder's words for its own Set as Active
// (user request, 2026-10-14), with the start picked before it, so it can say
// when. It replaces a custom workout on the Workout tab too
// (utils/customWorkout.ts; user request, 2026-11-21): one under way is asked
// about here, whatever way the page was reached, and one not started goes with
// today's pick.

import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { PROGRAMS_KEY, WORKOUT_DAY_OVERRIDE_KEY, WORKOUT_HISTORY_KEY, type CompletedWorkout, type SavedProgram } from "../constants/programs";
import { scheduleCloudPush } from "../lib/syncManager";
import { awardProgramAchievement } from "./achievementStore";
import { tellBoardsOfSwitch } from "./boardPresence";
import { customWorkoutGoes } from "./customWorkout";
import { formatStoredDate } from "./dates";
import { activateProgram } from "./programLifecycle";
import { replaceMessage, storedStart } from "./programStart";
import { getJSON, inTurn, readList, writeList } from "./storage";
import { loadHeldCustomWorkout } from "./unfinishedSessionStore";

/** What was agreed to: `replaceStarted` when a custom workout under way on the
 *  Workout tab goes with it. */
export type MakeActiveGo = { replaceStarted: boolean };

/**
 * Asks before a program made active from `startYMD` takes anything's place.
 * `id` is the program's own (one not in My Programs yet has none to leave out).
 * Null on Cancel; straight through when it takes nothing's place.
 */
export async function askToMakeActive(
  programs: readonly SavedProgram[],
  program: { id: string | null; name: string },
  startYMD: string,
): Promise<MakeActiveGo | null> {
  const current = programs.find(p => p.status === "active" && p.id !== program.id);
  const custom = await loadHeldCustomWorkout();
  const started = custom?.started ? custom : null;
  if (!current && !started) return { replaceStarted: false };
  return new Promise(resolve => {
    Alert.alert(
      current ? "Replace your active program?" : "Replace your custom workout?",
      current
        ? `${replaceMessage(current, program.name, startYMD)}${started ? `\n\n${customWorkoutGoes(started.name, program.name, true)}` : ""}`
        : customWorkoutGoes(started!.name, program.name, false),
      [
        { text: "Replace", style: "destructive", onPress: () => resolve({ replaceStarted: !!started }) },
        { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
      ],
      { onDismiss: () => resolve(null) },
    );
  });
}

/**
 * Makes `id` the active program from `startYMD`, once askToMakeActive has said
 * go, and answers the programs after it. `onSet` is told them before they're
 * saved, for a page showing them, and again as saved. `replaceWorkout` is
 * useWorkoutActions': a custom workout under way is the Workout tab's to let go.
 * Throws when they couldn't be saved, `onSet` told the programs held again.
 */
export async function makeActive(
  programs: SavedProgram[],
  id: string,
  startYMD: string,
  go: MakeActiveGo,
  replaceWorkout: () => void,
  onSet?: (programs: SavedProgram[]) => void,
): Promise<SavedProgram[]> {
  // A fresh run from the day picked, the outgoing program demoted by the week
  // it reached today (utils/programLifecycle.ts, shared with the builder's "set
  // it as your active program"). The history says whether a run in its first
  // week has anything in it to keep.
  const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
  const logged = Array.isArray(history) ? history : [];
  const today = formatStoredDate(new Date());
  const start = storedStart(startYMD);
  onSet?.(activateProgram(programs, id, today, logged, start).programs);
  // Made to the programs as they're stored now, in its turn with every other
  // change to them (utils/storage.ts inTurn): written over the list the page
  // held, a change made since it read them (a workout ending a run, the other
  // phone's backup) was written away.
  let made: { before: SavedProgram[]; updated: SavedProgram[]; finished: ReturnType<typeof activateProgram>["finished"] };
  try {
    made = await inTurn(async () => {
      const stored = await readList<SavedProgram>(PROGRAMS_KEY);
      const { programs: updated, finished } = activateProgram(stored, id, today, logged, start);
      await writeList(PROGRAMS_KEY, updated);
      return { before: stored, updated, finished };
    });
  } catch (e) {
    onSet?.(programs);
    throw e;
  }
  const { before, updated, finished } = made;
  onSet?.(updated);
  // A same-day change-day override belongs to the PREVIOUS active program:
  // without this the workout tab keeps showing that program's day until the
  // date rolls over. A custom workout's pick goes the same way, and the custom
  // workout with it while it isn't started (utils/heldSession.ts).
  await AsyncStorage.removeItem(WORKOUT_DAY_OVERRIDE_KEY).catch(() => {});
  // Under way, the tab keeps it, so it's told to let it go: after the pick, or
  // reading the day again it would find the custom workout still picked.
  if (go.replaceStarted) replaceWorkout();
  scheduleCloudPush();
  // A group doing either hears which I'm on now.
  void tellBoardsOfSwitch(before, updated);
  // Starting a new program after running the old one to its end finishes the
  // old one just as Mark Complete would, so it earns the same achievement.
  if (finished) void awardProgramAchievement(finished.program, finished.week);
  return updated;
}
