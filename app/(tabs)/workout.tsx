import React, { useState, useCallback, useRef, useEffect, useMemo } from "react";
import Reanimated, { useSharedValue, useAnimatedStyle, useAnimatedReaction, withSpring, withTiming, Easing as ReEasing } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import {
  View, Text, StyleSheet, ScrollView, TextInput,
  KeyboardAvoidingView, Platform,
  Alert, Animated, AppState, Keyboard, useWindowDimensions,
  type ScrollViewInstance, type TextInputInstance,
} from "react-native";
import { TouchableOpacity } from "../../components/Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlurView } from "expo-blur";
import MaskedView from "../../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import NeuCard, { NEU_BG, NEU_BG_DARK } from "../../components/NeuCard";
import CollapsibleCard from "../../components/CollapsibleCard";
import FadeScreen from "../../components/FadeScreen";
import OfflineBanner from "../../components/OfflineBanner";
import GlassButton, { GlassSurface, GlassWaits } from "../../components/GlassButton";
import type { MenuOption } from "../../components/GlassMenu";
import WorkoutPlusMenu, { PLUS_ICON } from "../../components/WorkoutPlusMenu";
import { FOCUS_NAV_GAP, FOCUS_STACK_GAP, FocusNavButtons, FocusProgress } from "../../components/FocusMode";
import NotesSaveKey from "../../components/NotesSaveKey";
import ExercisePicker from "../../components/ExercisePicker";
import ExerciseSheet, { type SheetSet } from "../../components/ExerciseSheet";
import NumberBadge, { EXERCISE_HEADER, EXERCISE_NAME_LINE, ON_FIRST_LINE } from "../../components/NumberBadge";
import ReorderExercisesSheet from "../../components/ReorderExercisesSheet";
import SupersetLink from "../../components/SupersetLink";
import TrashIcon from "../../components/TrashIcon";
import ExerciseNotesField, { LastNoteCard, PrevNoteTag, ReuseNoteChip, prevNotePlaceholder, useLastNote } from "../../components/ExerciseNotesField";
import UndoToast from "../../components/UndoToast";
import DumbbellIcon from "../../components/DumbbellIcon";
import SquarePenIcon from "../../components/SquarePenIcon";
import StopwatchIcon from "../../components/StopwatchIcon";
import TimeEditSheet from "../../components/TimeEditSheet";
import WorkoutSummarySheet from "../../components/WorkoutSummarySheet";
import CustomWorkoutSheet, { type CustomStart } from "../../components/CustomWorkoutSheet";
import WorkoutOptionsSheet, { type CustomWorkoutOptions } from "../../components/WorkoutOptionsSheet";
import { stampSession } from "../../components/TimeWheelPicker";
import { APP_LIGHT, APP_DARK, FontFamily, ACCT, ON_FILL, PAUSED_ORANGE, DANGER_BRIGHT, CARD_SHADE, CARD_SHADE_DARK, accentTextColor, dangerTextColor, dropTextColor } from "../../constants/theme";
import { glowOpacity, PILL_H, PILL_H_SM, PILL_SHADOW, setInputSurface } from "../../constants/buttons";
import { useTheme } from "../../contexts/ThemeContext";
import { useUnit } from "../../contexts/UnitContext";
import { PROGRAMS_KEY, WORKOUT_DATES_KEY, WORKOUT_HISTORY_KEY, WORKOUT_DAY_OVERRIDE_KEY, WORKOUT_DRAFT_KEY, WORKOUT_VIEW_MODE_KEY, WORKOUT_AUTOFILL_KEY, LIVE_ACTIVITY_KEY, type SavedProgram, type SavedWorkout, type Exercise, type ProgramSet, type CompletedWorkout, type ProgramDayRef, type PlannedExercise, normaliseSets, getCurrentWeek } from "../../constants/programs";
import { displayWorkoutName, workoutKey } from "../../utils/programDays";
import { useWorkoutLiveActivity } from "../../hooks/useWorkoutLiveActivity";
import { buildLiveActivityPayload, logWithLockScreenTicks } from "../../utils/liveActivity";
import { nextSetOf, restBackAfterUntick } from "../../utils/nextSet";
import { fillDownRows, firstRows, flatIndexOf, nextRows, prevFillFor, rowOf, rowTypesOf, rowsChanged, setRowKey, withoutSet, type SetType } from "../../utils/setRows";
import {
  ABOVE_KEYBOARD_TOOLS, ABOVE_REST_ON_KEYBOARD, BAR_INSET_X, BAR_STACK_GAP, COLLAPSED_ROW_END, FOCUS_NAV_BTN, KEYBOARD_TOOLS_GAP, SCROLL_CLEAR_GAP, TAB_BAR_GAP,
  WORKOUT_PLUS_BTN, dropToCollapsedRow, restAboveCollapsedRow,
} from "../../constants/floatingBars";
import { useFieldAboveKeyboard } from "../../hooks/useFieldAboveKeyboard";
import { useTabBar } from "../../hooks/useTabBar";
import { useSheetReturn } from "../../hooks/useSheetReturn";
import { TabBarBackOnLeave, tabBarCollapse, useTabBarScroll } from "../../hooks/useTabBarCollapse";
import { tabScreen } from "../../components/TabScreen";
import type { LiveActivityTickAction } from "../../modules/avenas-live-activity";
import { CUSTOM_KEY, PLATE_SETUP_KEY, type CustomExercise } from "../../constants/exercises";
import { sessionTimeRange, todayYMD } from "../../utils/dates";
import { getEffectiveToday, resolveWorkoutForDate, sessionShownOn, buildPrevSetsLookup, buildPrevNoteLookup, buildPrevSessionNote, finishedSessionPrev, lastSessionOfDay, prevDayScopeFor, prevFromName, prevHintsForRows, type DayOverride, type PrevSource } from "../../utils/workout";
import { lastTimeCues, planForDay, planOf, sessionChanges, type LastTimeCue, type SessionCue } from "../../utils/exerciseChanges";
import { LastTimeCueLine, PrevFromLine, SessionCueLine, SkippedRow } from "../../components/ChangeCue";
import { dayPickOver, keepsHeldSession } from "../../utils/heldSession";
import { confirmWorkoutGoes } from "../../utils/sessionPrompts";
import { noteSharedWorkout } from "../../utils/sharedWorkoutNotice";
import { CUSTOM_WORKOUT_NAME, customPick, withSetsCleared } from "../../utils/customWorkout";
import { savedExercises, withFreshIds } from "../../utils/savedWorkouts";
import type { SaveRequest } from "../../utils/savedWorkoutPrompts";
import { getJSON, inTurn, readList, removeKey, setJSON, writeList } from "../../utils/storage";
import { sayNotSaved } from "../../utils/saveFailed";
import { asConfirmed, completedExercises, draftIsOver, hasEnteredSets, lastActivityAt, sessionSpan, somethingToLose, type WorkoutDraft } from "../../utils/unfinishedSession";
import { addExtraWorkout, fileStaleDraft, linkSessionToSaved, loadSavedClock, saveFinishedSession } from "../../utils/unfinishedSessionStore";
import { completeIfFinished, reopenIfUnfinished } from "../../utils/programFinish";
import { resumeWithPrompt } from "../../utils/programPause";
import { carriedIn, exercisePageParams, exerciseSummaryParams, knownCustomExercises } from "../../utils/customExerciseDetails";
import { customFor } from "../../utils/customExercises";
import { exerciseIdByName } from "../../utils/exerciseLookup";
import { applyRestDay, clearRestDay, isDateSkipped } from "../../utils/restDay";
import { keepMissedQuestion, missedCard, missedPickQuestion, type MissedDismissal } from "../../utils/missedWorkouts";
import { askKeepMissed, askMissedPick, catchUpMissed, dismissMissed, loadMissedDismissal, makeMissedRestDays } from "../../utils/missedWorkoutsStore";
import MissedWorkoutsCard from "../../components/MissedWorkoutsCard";
import LoggedSection from "../../components/LoggedSection";
import WorkoutAchievements from "../../components/WorkoutAchievements";
import { startDay, startsLabel, startsLater } from "../../utils/programStart";
import { takesSessionOn } from "../../utils/programRuns";
import { formatWeightForDisplay, formatPrevHint, loggedKg, reinterpretWeightUnit, prescribedPlaceholder, prescribedWeight, parseWeightToKg, typedNumber } from "../../utils/units";
import { achievementsForWorkout, bestLiftsBefore, prSetsOfWorkout, prTrophySets, repPrRowsOfWorkout } from "../../utils/achievements";
import { repBestsBefore, repPrSets, repPrSetsOfWorkout } from "../../utils/repPrs";
import {
  blocksOf, cleanSupersets, joinSuperset, leaveSuperset, moveKeepingSupersets, restAfterSet,
  supersetChoicesFor, supersetLines, supersetPlaces,
} from "../../utils/supersets";
import { exerciseIdentity } from "../../utils/exerciseNames";
import { programNoteOf, rowsForSwap, swapClears, swapInSession } from "../../utils/exerciseSwap";
import { isAssistedIdentity } from "../../utils/assisted";
import { confirmedKgOf, setsToCheck, weightCheckOf, type CheckedExercise } from "../../utils/weightCheck";
import { askWeightCheck, askWeightChecks } from "../../utils/weightCheckPrompt";
import EffortChips from "../../components/EffortChips";
import FailureTag from "../../components/FailureTag";
import {
  dropSetFits, effortMark, effortPickOf, isDropSet, isFailureSet, kindOf, marksFor, marksInWords, prescribesEffort, programSetsForRows, setLabels,
  ratingAsked, tabKindTapsOf, toFailureAt, withEffort, withRatingAsked, withTabSetTapped, type EffortPick, type EffortScale, type KindTap,
} from "../../utils/setMarks";
import { useSetLogging } from "../../hooks/useSetLogging";
import PrTrophy, { type PrMark } from "../../components/PrTrophy";
import PlateCalculatorSheet from "../../components/PlateCalculatorSheet";
import { PlateLineReveal } from "../../components/PlateLine";
import PlatesIcon from "../../components/icons/PlatesIcon";
import {
  DEFAULT_PLATE_SETUP, plateLiftFor, plateLineFor, plateStartWeight, sideOnBar, typedWeight, withPick,
  type LiftPick, type PlateKind, type PlateLift, type PlateLineInfo, type PlateRow, type PlateSetup, type PlateSides,
} from "../../utils/plates";
import { loadPlateCalcOn, loadPlateSetup, savePlateSetup } from "../../utils/plateStore";
import { scheduleCloudPush } from "../../lib/syncManager";
import { noteDeleted } from "../../utils/syncLocal";
import { useSyncedDataReload } from "../../hooks/useSyncedDataReload";
import { useDayRollover } from "../../hooks/useDayRollover";
import WorkoutTimerScreen from "../../components/WorkoutTimerScreen";
import TourMark from "../../components/tour/TourMark";
import { upNextFrom, type UpNext } from "../../utils/workoutTimer";
import { publishUpNext } from "../../utils/workoutTimerStore";
import { useWorkoutTimer } from "../../contexts/WorkoutTimerContext";
import { useRestTimer } from "../../contexts/RestTimerContext";

// ─── Constants ─────────────────────────────────────────────────────────────────

const WARMUP_ORANGE = "#ffbf0f";

// Dev-only warning helper. Compiled out of release builds via `__DEV__`.
function warnStorage(op: string, key: string, err: unknown) {
  if (__DEV__) {
    console.warn("[avenas]", op, key, err);
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function fmtTime(secs: number): string {
  if (secs >= 3600) {
    const h = Math.floor(secs / 3600);
    const m = String(Math.floor((secs % 3600) / 60)).padStart(2, "0");
    const s = String(secs % 60).padStart(2, "0");
    return `${h}:${m}:${s}`;
  }
  return `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
}

/** How far above the tab bar's top edge list mode pins the + (and the rest
 *  day's): from the bar (useTabBar) rather than the safe area, which left a
 *  big gap on notched phones and nearly touched the bar on others. */
const LIST_CLUSTER_GAP = 8;

/** With the tab bar tucked away on a scroll down (hooks/useTabBarCollapse.ts)
 *  the pinned buttons come down into a row with the round button left in its
 *  place, which has the row's left end and they its right: how far list
 *  mode's + comes down, and focus mode's ‹ › row. A rest timer sits above the
 *  row, so nothing stands on it there. Worked out here, not in the screen: see
 *  useTabBar. The + is that round button's size (WORKOUT_PLUS_BTN), so the
 *  row's two ends match. */
const CLUSTER_DROP = dropToCollapsedRow(LIST_CLUSTER_GAP, WORKOUT_PLUS_BTN);
const FOCUS_NAV_DROP = dropToCollapsedRow(TAB_BAR_GAP, FOCUS_NAV_BTN);

// Focus mode's gaps (FOCUS_NAV_GAP between ‹ and ›, FOCUS_STACK_GAP under its
// card) are components/FocusMode.tsx's, and the + and its menu
// components/WorkoutPlusMenu.tsx's, Log Workout having the same.

/** The session notes card opening on its own (no keyboard rising to follow):
 *  decelerating as it grows out of the +. */
const NOTES_OPEN = { duration: 320, easing: ReEasing.out(ReEasing.cubic) };

/** The space under each exercise card (styles.exCard). */
const EX_CARD_GAP = 20;
/** The column headers' side padding (SET, PREV, WEIGHT, REPS). */
const COL_HEADER_PAD = 4;
/** Where the S of SET starts in its 36pt column, till it's measured: the
 *  lines under a card's name line up with it. */
const SET_LABEL_X = 6;
/** Where the line joining a superset's cards runs (components/SupersetLink.tsx):
 *  through the centre of each card's number circle, exCardInner's 16pt padding
 *  plus half the 32pt NumberBadge. */
const SUPERSET_LINE_X = 32;

// ─── Log types ─────────────────────────────────────────────────────────────────

// `doneAt` is when the set was ticked (epoch ms), set by every tick and cleared
// by an untick: the set ticked last is where the session is up to
// (utils/nextSet.ts). `untickedAt` is the other way round, set by an untick and
// cleared by a tick: a set unticked since the last tick is where the session
// goes back to. `id` is the set's own row on the page: rows animate in and out
// by it, and removing a set removes exactly the one whose row went. All three
// ride in the draft; Finish copies none of them. So does `okKg`: the weight
// (kg) said to be right when the typo guard asked about it (utils/weightCheck.ts),
// so it isn't asked about again; a different weight typed since asks again.
// A set's marks ride in it as a saved set has them, and Finish keeps them
// (utils/setMarks.ts): `drop` (only a working set: Add Drop Set in the sheet),
// `failure` and `rpe` (the effort chips). `toRate` is a set whose chips are
// open (utils/setMarks.ts ratingAsked): in the draft, so a set ticked on the
// lock screen is still to rate when the app's opened again; Finish copies none.
// Nor `fromWorking`: on a warm-up made from a working set by a tap on its
// number in the sheet, where it was among them, so its next tap takes it back
// there (utils/setMarks.ts tabKindTap).
type SetLog = { id?: string; weight: string; reps: string; done: boolean; doneAt?: number; untickedAt?: number; fillKey: number; okKg?: number; drop?: true; failure?: true; rpe?: number; toRate?: true; fromWorking?: number };
type ExerciseLog = { warmup: SetLog[]; working: SetLog[]; notes: string };
type WorkoutLog = Record<string, ExerciseLog>;

/** A set whose weight the plate calculator is for. */
type PlateTarget = { exId: string; type: "warmup" | "working"; idx: number };

/** An exercise in today's session: the program's (or one added mid-session),
 *  plus what Finish records about where it came from. */
type SessionExercise = Exercise & {
  /** What it was swapped in for (CompletedExercise.swappedFrom). */
  swappedFrom?: string;
  swappedFromId?: string;
  /** Which program exercise it is (CompletedExercise.programExerciseId). */
  programExerciseId?: string;
};

/** A program day's exercises as session exercises, each marked with which
 *  program exercise it is. An exercise added mid-session never gets one, so a
 *  session exercise either has a place in the program or plainly doesn't. */
function withProgramIds(exercises: Exercise[]): SessionExercise[] {
  return exercises.map(e => ({ ...e, programExerciseId: e.id }));
}

let setSeq = 0;
const newSetId = () => `set_${Date.now().toString(36)}_${(setSeq++).toString(36)}`;

function makeSet(): SetLog {
  return { id: newSetId(), weight: "", reps: "", done: false, fillKey: 0 };
}

/** Every set with an id, for a draft saved before sets had them. */
function withSetIds(log: WorkoutLog): WorkoutLog {
  const out: WorkoutLog = {};
  for (const [exId, exLog] of Object.entries(log)) {
    const ided = (sets: SetLog[]) => sets.map(s => (s.id ? s : { ...s, id: newSetId() }));
    out[exId] = { ...exLog, warmup: ided(exLog.warmup), working: ided(exLog.working) };
  }
  return out;
}

function initLog(exercises: Exercise[]): WorkoutLog {
  const log: WorkoutLog = {};
  for (const ex of exercises) {
    const sets = normaliseSets(ex);
    log[ex.id] = {
      warmup: sets.filter(s => s.type === "warmup").map(makeSet),
      // A drop set the program prescribes starts as one (utils/setMarks.ts).
      working: sets.filter(s => s.type === "working").map((s): SetLog => (s.drop ? { ...makeSet(), drop: true } : makeSet())),
      notes: "",
    };
  }
  return log;
}

// ─── SetRow ────────────────────────────────────────────────────────────────────

// A set row, glowing while it's the set the session is up to (utils/nextSet.ts).
//
// The glow is drawn from `isActive` itself, and a transition eases it between
// the two. It was a spring on a shared value, whose style started from where
// the value stood when the row first appeared, and the first set of a workout
// appears glowing (a new session is up to it). Drawn again from that start
// partway through a session, after a phone came back from the lock screen, it
// lit up beside the set the session was really up to: two glowing sets.
const SET_ROW_GLOW = { transitionDuration: 250, transitionTimingFunction: "ease-out" } as const;

function SetRow({ isActive, children }: { isActive: boolean; children: React.ReactNode }) {
  return (
    <Reanimated.View style={[
      SET_ROW_GLOW,
      { borderRadius: 14, transitionProperty: "backgroundColor", backgroundColor: isActive ? `${ACCT}33` : `${ACCT}00` },
    ]}>
      {children}
      <Reanimated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          SET_ROW_GLOW,
          { borderWidth: 1, borderColor: ACCT, borderRadius: 14, transitionProperty: "opacity", opacity: isActive ? 1 : 0 },
        ]}
      />
    </Reanimated.View>
  );
}

// ─── KeyboardDismissIcon ───────────────────────────────────────────────────────

function KeyboardDismissIcon({ color }: { color: string }) {
  return (
    <Svg width={34} height={29} viewBox="0 0 26 22" fill="none">
      <Path d="M2 2.5C2 1.67 2.67 1 3.5 1h19c.83 0 1.5.67 1.5 1.5v10c0 .83-.67 1.5-1.5 1.5h-19C2.67 14 2 13.33 2 12.5v-10z" stroke={color} strokeWidth="1.4"/>
      <Path d="M6 5.5h1.2M10 5.5h1.2M14 5.5h1.2M18 5.5h1.2M6 8.5h1.2M10 8.5h1.2M14 8.5h1.2M18 8.5h1.2M8 11.5h10" stroke={color} strokeWidth="1.5" strokeLinecap="round"/>
      <Path d="M13 16v4M10.5 18.5l2.5 2.5 2.5-2.5" stroke={color} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
    </Svg>
  );
}

// ─── CheckboxCell ──────────────────────────────────────────────────────────────

function CheckboxCell({ done, isDark, isActive, onToggle }: { done: boolean; isDark: boolean; isActive?: boolean; onToggle: () => void }) {
  const [scale] = useState(() => new Animated.Value(1));
  const wasDone = useRef(done);

  useEffect(() => {
    if (done && !wasDone.current) {
      Animated.sequence([
        Animated.spring(scale, { toValue: 0.70, useNativeDriver: true, speed: 60, bounciness: 0 }),
        Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 16 }),
      ]).start();
    }
    wasDone.current = done;
  }, [done, scale]);

  return (
    <TouchableOpacity repeat
      onPress={() => {
        Haptics.impactAsync(done ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
        onToggle();
      }}
      activeOpacity={0.7}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Animated.View style={[styles.checkCircle, done ? {
        backgroundColor: ACCT,
        shadowColor: ACCT,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: glowOpacity(0.5, isDark),
        shadowRadius: 6,
        borderWidth: 0,
      } : {
        backgroundColor: "transparent",
        borderWidth: 1,
        borderColor: isDark ? "rgba(255,255,255,0.75)" : APP_LIGHT.ts,
      }, { transform: [{ scale }] }]}>
        {done && <Ionicons name="checkmark" size={14} color="#fff" />}
      </Animated.View>
    </TouchableOpacity>
  );
}

// ─── ExerciseCard ──────────────────────────────────────────────────────────────

// Stable empty fallback for `prevSets` — a fresh [] per render would defeat the
// React.memo below (every card would re-render on every parent keystroke).
const EMPTY_PREV: string[] = [];
// The same for the exercise sheet's sets while it's open on nothing.
const NO_SETS: readonly SheetSet[] = [];
const NO_FAILURE: readonly boolean[] = [];
const NO_TAPS: readonly (KindTap | null)[] = [];
// A set row on the card never closes itself: sets go from the exercise sheet.
const NOOP = () => {};

// All callbacks are exId-FIRST so the parent can pass the same stable function
// references to every card; the card supplies its own exercise.id at the call
// site. Combined with React.memo (below), typing in one card's input no longer
// re-renders every other card on the screen.
interface ExerciseCardProps {
  exercise: SessionExercise;
  exIndex: number;
  totalExercises: number;
  exLog: ExerciseLog;
  isDark: boolean;
  /** `cascade` marks typed input, which may auto-fill the sets below (Settings toggle). */
  onUpdateSet: (exId: string, type: "warmup" | "working", idx: number, field: "weight" | "reps", value: string, cascade?: boolean) => void;
  onToggleDone: (exId: string, type: "warmup" | "working", idx: number) => void;
  /** Before a tick: the typo guard (utils/weightCheck.ts) asks about
   *  `weight`, the set's weight as it's about to be ticked, and runs `tick`
   *  once it's fine, or `fix` (back to the weight box) if it's a typo. */
  onCheckTick: (exId: string, type: "warmup" | "working", idx: number, weight: string, tick: () => void, fix: () => void) => void;
  /** Also how Reuse and Undo write: the notes field puts last time's note in,
   *  or empties the box again, through this same setter. */
  onUpdateNotes: (exId: string, notes: string) => void;
  exNotes: string;
  /** ··· in its corner: the exercise sheet (components/ExerciseSheet.tsx),
   *  where its sets and the exercise itself are changed. */
  onOpenOptions: (exId: string) => void;
  isIsometric: boolean;
  /** `plates`: the set whose weight box took the focus, for the plates key on
   *  the keyboard tools (utils/plates.ts); absent for any other box. */
  onInputFocus: (nextFn: (() => void) | null, prevFn: (() => void) | null, plates?: PlateTarget) => void;
  activeSetFlatIdx: number | null;
  isLocked?: boolean;
  prevSets?: string[];
  /** The note written on this exercise last time (utils/workout.ts
   *  buildPrevNoteLookup). Shown as a hint, never typed into. */
  prevNote?: string;
  /** Where `prevSets` came from when the day had none of the lift
   *  (utils/workout.ts prevFromName): "Previous from Upper Lower", one line
   *  under the name. */
  prevFrom?: string;
  /** Where `prevNote` came from, when it's another day's and not where
   *  `prevFrom` says: named in its "Previous:" tag. */
  prevNoteFrom?: string;
  hideIndexLabel?: boolean;
  numberBadge?: number;
  /** Its card is being taken away: the number's glass dissolves with it. */
  collapsing?: boolean;
  /** What the last session of the day did with this exercise ("Last session:
   *  done 1st"), shown as one line under the name; absent when it did nothing
   *  different (utils/exerciseChanges.ts). One object per exercise from a
   *  memoized map, so it keeps its identity across keystrokes. */
  changeCue?: LastTimeCue;
  /** What today's session has done with this exercise against its plan
   *  ("Planned 2nd", "Instead of Cable Fly", "Added"), the Journal's own line:
   *  on the finished session, and on the one under way as soon as a card is
   *  moved, swapped or added. Wins over `changeCue`: what you've just changed
   *  is the news. */
  sessionCue?: SessionCue | null;
  /** The row (warm-ups first) wearing the PR trophy, worked out across the
   *  session's cards (utils/achievements.ts prTrophySets). Absent: none. */
  prRow?: number;
  /** The row wearing the rep PR medal, worked out the same way
   *  (utils/repPrs.ts repPrSets). Absent: none. */
  repRow?: number;
  /** On the finished session: each row's PR mark (warm-ups first), worked
   *  out from the saved kg rather than the numbers as shown. */
  prMarks?: readonly PrMark[];
  /** A plate-loaded lift's plates line (utils/plates.ts plateLineFor): under
   *  the set up next once a set is ticked. Absent: not a plate-loaded lift, or
   *  the calculator is off; null: no line just now, or just switched off. */
  plateLine?: PlateLineInfo | null;
  /** The line's tap: the Plate Calculator on that set. */
  onOpenPlates?: (exId: string, flatIdx: number) => void;
  /** Which way a set's effort reads, RPE or RIR (Settings; utils/setMarks.ts). */
  effortScale?: EffortScale;
  /** Whether this exercise logs effort (Log Effort, or its program's target):
   *  a set's effort chips (components/EffortChips) are open while it's
   *  ticked and still to rate (utils/setMarks.ts ratingAsked). */
  effortOn?: boolean;
  /** A chip picked: the set's effort, and its chips close. */
  onRate?: (exId: string, type: "warmup" | "working", idx: number, pick: EffortPick) => void;
  /** Skip, or Done: its chips close, the set as it is. */
  onCloseRating?: (exId: string, type: "warmup" | "working", idx: number) => void;
}

function ExerciseCard({ exercise, exIndex, totalExercises, exLog, isDark, onUpdateSet, onToggleDone, onCheckTick, onUpdateNotes, exNotes, onOpenOptions, isIsometric, onInputFocus, activeSetFlatIdx, isLocked = false, prevSets, prevNote, prevFrom, prevNoteFrom, hideIndexLabel = false, numberBadge, collapsing, changeCue, sessionCue, prRow, repRow, prMarks, plateLine, onOpenPlates, effortScale = "rpe", effortOn = false, onRate, onCloseRating }: ExerciseCardProps) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { isKg } = useUnit();
  // Taken from the hook rather than passed in: a prop would be a new value on
  // every parent render and would defeat MemoExerciseCard, which is what keeps
  // typing in a set from re-rendering every other card.
  const router = useRouter();
  const divider = isDark ? "rgba(255,255,255,0.12)" : t.div;
  // Where SET's S starts in its column, measured off it (the lines under the
  // name line up with it).
  const [setLabelX, setSetLabelX] = useState(SET_LABEL_X);
  // A set's weight and reps boxes: the card's button look on light, a step
  // above the card on dark (setInputSurface, shared with every page's boxes).
  const inputSurface = setInputSurface(t, isDark);
  const weightRefs = useRef<(TextInputInstance | null)[]>([]);
  const repsRefs = useRef<(TextInputInstance | null)[]>([]);

  // Flatten all sets: warmup first, then working
  const programSets = normaliseSets(exercise);
  // The program's note on it, never on an exercise swapped in for the day
  // (utils/exerciseSwap.ts).
  const programNote = programNoteOf(exercise);

  // Each row's target is the program's set of its kind and number
  // (utils/setMarks.ts programSetsForRows): a drop set added here never takes
  // the next straight set's, nor a straight set a drop set's.
  const programRows: (ProgramSet | undefined)[] = programSetsForRows(programSets, [
    ...exLog.warmup.map(() => ({ type: "warmup" as const })),
    ...exLog.working.map(s => ({ type: "working" as const, drop: s.drop })),
  ]);
  const allSets = [
    ...exLog.warmup.map((s, i) => ({ ...s, type: "warmup" as const, localIdx: i, isWarmup: true, rowKey: setRowKey(s, "warmup", i), programSet: programRows[i] })),
    ...exLog.working.map((s, i) => ({ ...s, type: "working" as const, localIdx: i, isWarmup: false, rowKey: setRowKey(s, "working", i), programSet: programRows[exLog.warmup.length + i] })),
  ];
  // W, the straight sets numbered, D for a drop set (utils/setMarks.ts).
  const labels = setLabels(allSets);

  // Rows come and go by their set's own key, never by position
  // (utils/setRows.ts). A row opens when its set was just added (in the
  // exercise sheet), to the height the other rows measure.
  const [rowHeight, setRowHeight] = useState(0);
  const rowKeys = allSets.map(s => s.rowKey);
  const [drawn, setDrawn] = useState(() => firstRows(rowKeys));
  if (rowsChanged(drawn, rowKeys)) setDrawn(nextRows(drawn, rowKeys));

  const openSummary = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.navigate({ pathname: "/exercise-summary", params: exerciseSummaryParams(exercise) });
  };

  return (
    <NeuCard dark={isDark} style={styles.exCard}>
      <View style={styles.exCardInner}>

        {/* ── Header ── */}
        <View style={styles.exHeader}>
          {/* Its number opens the summary too, as the name does (user
              request, 2026-12-23). */}
          {numberBadge != null && (
            <NumberBadge n={numberBadge} isDark={isDark} gone={collapsing} onPress={openSummary} accessibilityLabel={`View ${exercise.name} summary`} firstLine />
          )}
          {/* Tapping the name opens that exercise's summary page (with a button
              on to full history) — the same destination the program builder's
              thumbnail goes to. There's no thumbnail on this card, so the name
              is the tap target here. Works on a locked completed workout too. */}
          <TouchableOpacity
            onPress={openSummary}
            activeOpacity={0.7}
            style={styles.exTitleBlock}
            accessibilityRole="button"
            accessibilityLabel={`View ${exercise.name} summary`}
          >
            {!hideIndexLabel && (
              <Text style={[styles.exNumLabel, { color: t.ts }]}>EXERCISE {exIndex + 1} OF {totalExercises}</Text>
            )}
            <Text style={[styles.exName, { color: t.tp }]}>{exercise.name}</Text>
          </TouchableOpacity>
          {!isLocked && (
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onOpenOptions(exercise.id);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={ON_FIRST_LINE}
              accessibilityRole="button"
              accessibilityLabel={`${exercise.name} options`}
            >
              <Ionicons name="ellipsis-horizontal" size={22} color={t.ts} />
            </TouchableOpacity>
          )}
        </View>

        {/* ── Where Previous came from, and what changed ──
            Tucked up under the name, lined up with the S of the SET column
            below (setLabelX, measured off it; user request, 2026-11-27: it
            stood past the number badge, under the name, and read as part of
            the title). First where Previous came from when it's another
            day's ("Previous from Upper Lower"), then what today's session did
            with it, else what last time did ("Last session: Pec Deck
            instead"), each wrapping rather than cut short. */}
        {sessionCue || changeCue || prevFrom ? (
          <View style={[styles.changeCue, { paddingLeft: COL_HEADER_PAD + setLabelX }]}>
            {prevFrom ? <PrevFromLine from={prevFrom} isDark={isDark} /> : null}
            {sessionCue ? (
              <SessionCueLine cue={sessionCue} isDark={isDark} />
            ) : changeCue ? (
              <LastTimeCueLine cue={changeCue} isDark={isDark} />
            ) : null}
          </View>
        ) : null}

        {/* ── Program notes ── */}
        {programNote ? (
          <Text style={{ fontFamily: FontFamily.regular, fontSize: 13, color: t.ts, lineHeight: 19, paddingHorizontal: 2, paddingBottom: 10 }}>
            {programNote}
          </Text>
        ) : null}

        {/* ── Column headers ── */}
        <View style={styles.colHeaderRow}>
          {/* Centred in its column, hugging its text, so its x is where the
              S starts: the lines under the name line up with it. */}
          <View style={styles.setColBox}>
            <Text
              style={[styles.colHeaderText, { color: t.ts }]}
              onLayout={e => { const x = e.nativeEvent.layout.x; if (x !== setLabelX) setSetLabelX(x); }}
            >
              SET
            </Text>
          </View>
          <View style={styles.prevCol}>
            <Text style={[styles.colHeaderText, { color: t.ts }]}>PREV</Text>
          </View>
          <View style={styles.inputHeaderCol}>
            <Text style={[styles.colHeaderText, { color: t.ts }]} numberOfLines={1}>WEIGHT</Text>
          </View>
          <View style={styles.inputHeaderCol}>
            <Text style={[styles.colHeaderText, { color: t.ts }]}>{isIsometric ? "HOLD" : "REPS"}</Text>
          </View>
          <View style={styles.checkCol} />
        </View>

        {/* ── Divider ── */}
        <View style={[styles.headerDivider, { backgroundColor: divider }]} />

        {/* ── Set rows ── */}
        <View>
        {allSets.map((set, flatIdx) => {
          const setLabel = labels[flatIdx];
          const isDrop = isDropSet(set);
          // Its program says to take it to failure (ProgramSet.failure): a red
          // F off its number (components/FailureTag), and its tick asks for
          // its effort whatever Log Effort says, Failure the target.
          const toFailure = isFailureSet(set.programSet);
          // A set ticked and still to rate, rated in its own row
          // (components/EffortChips; utils/setMarks.ts ratingAsked).
          const rating = !isLocked && (effortOn || toFailure) && ratingAsked(set, set.type);
          const effort = effortMark(set, effortScale);
          // The program's target until the set is rated (utils/setMarks.ts).
          // A set to failure's is its F, never an RPE beside the reps.
          const targetMark = effort || toFailure ? null : effortMark({ rpe: set.programSet?.rpe }, effortScale);
          const rowIsActive = flatIdx === activeSetFlatIdx;
          const isNew = !!drawn.added?.has(set.rowKey) && rowHeight > 0;
          // The PR trophy or rep PR medal: the rows the screen worked out
          // across the session's cards. The finished session's own marks come
          // from what it saved.
          const prMark: PrMark = prMarks
            ? prMarks[flatIdx] ?? null
            : flatIdx === prRow ? "weight" : flatIdx === repRow ? (isIsometric ? "hold" : "reps") : null;

          return (
            <CollapsibleCard
              key={set.rowKey}
              isCollapsing={false}
              onCollapsed={NOOP}
              expanding={isNew}
              naturalHeight={isNew ? rowHeight : undefined}
            >
            <SetRow isActive={rowIsActive}>
            <View
              style={styles.dataRow}
              onLayout={!isNew ? e => { const h = e.nativeEvent?.layout?.height; if (h != null && h > 0) setRowHeight(h); } : undefined}
            >
              {/* SET label */}
              <View style={styles.setCell}>
                {/* The trophy hangs off the number's own left edge, so it
                    sits the same gap away from "3" as from "10". */}
                <View>
                  <Text style={[styles.setText, { color: set.isWarmup ? WARMUP_ORANGE : isDrop ? dropTextColor(isDark) : t.tp }]}>
                    {setLabel}
                  </Text>
                  <PrTrophy mark={prMark} />
                  <FailureTag show={toFailure} on="number" />
                </View>
              </View>

              {/* Just ticked, with Log Effort on: how hard it was, in the
                  row's own height, in place of its numbers (canvas pick 5B,
                  2026-11-26). Its tick stays beside them. */}
              {rating ? (
                <EffortChips
                  scale={effortScale}
                  target={toFailure ? undefined : set.programSet?.rpe}
                  targetFailure={toFailure}
                  picked={effortPickOf(set)}
                  isDark={isDark}
                  onPick={pick => onRate?.(exercise.id, set.type, set.localIdx, pick)}
                  onSkip={() => onCloseRating?.(exercise.id, set.type, set.localIdx)}
                />
              ) : (
              <>
              {/* PREV */}
              <View style={styles.prevCol}>
                <Text style={[styles.prevText, { color: `${t.tp}66` }]} numberOfLines={1}>
                  {prevSets?.[flatIdx] ?? "—"}
                </Text>
              </View>

              {/* WEIGHT input. Typing never ticks the set, only its tick does:
                  a box used to tick it when typing ended with both filled, so
                  putting the keyboard down ticked it, and so did stepping
                  through a set Auto-fill had filled (user report, 2026-10-28). */}
              <View style={styles.inputCell}>
                <View style={[styles.inputBox, inputSurface]}>
                  <TextInput
                    key={`w-${set.type}-${set.localIdx}-${set.fillKey}`}
                    ref={r => { weightRefs.current[flatIdx] = r; }}
                    style={[styles.inputBoxText, { color: isDark ? "#ffffff" : t.tp }]}
                    keyboardType="decimal-pad"
                    placeholder={set.programSet?.weightKg ? prescribedPlaceholder(set.programSet.weightKg, set.programSet.weightUnit, isKg) : "—"}
                    placeholderTextColor={`${t.tp}66`}
                    value={set.weight}
                    editable={!isLocked}
                    onFocus={() => onInputFocus(
                      () => repsRefs.current[flatIdx]?.focus(),
                      flatIdx > 0 ? () => repsRefs.current[flatIdx - 1]?.focus() : null,
                      { exId: exercise.id, type: set.type, idx: set.localIdx },
                    )}
                    onChangeText={v => onUpdateSet(exercise.id, set.type, set.localIdx, "weight", v, true)}
                    selectTextOnFocus
                  />
                </View>
              </View>

              {/* REPS input */}
              <View style={styles.inputCell}>
                <View style={[styles.inputBox, inputSurface]}>
                  <TextInput
                    key={`r-${set.type}-${set.localIdx}-${set.fillKey}`}
                    ref={r => { repsRefs.current[flatIdx] = r; }}
                    style={[styles.inputBoxText, { color: isDark ? "#ffffff" : t.tp }]}
                    keyboardType="decimal-pad"
                    placeholder={(() => {
                      const ps = set.programSet;
                      if (!ps) return "—";
                      if (ps.repMode === "range") {
                        const { repsMin: mn, repsMax: mx } = ps;
                        if (!mn && !mx) return "—";
                        if (mn && mx) return `${mn}–${mx}`;
                        return mn || mx || "—";
                      }
                      return ps.reps || "—";
                    })()}
                    placeholderTextColor={`${t.tp}66`}
                    value={set.reps}
                    editable={!isLocked}
                    onFocus={() => {
                      const prevFn = () => weightRefs.current[flatIdx]?.focus();
                      if (flatIdx < allSets.length - 1) {
                        onInputFocus(() => weightRefs.current[flatIdx + 1]?.focus(), prevFn);
                      } else {
                        onInputFocus(null, prevFn);
                      }
                    }}
                    onChangeText={v => onUpdateSet(exercise.id, set.type, set.localIdx, "reps", v, true)}
                    selectTextOnFocus
                  />
                  {/* Its effort, "@8" or "F", at the box's top right
                      (utils/setMarks.ts), never in the way of a tap. */}
                  {effort ? (
                    <View pointerEvents="none" style={styles.effortMarkWrap}>
                      <Text
                        style={[styles.effortMark, { color: effort.failure ? dangerTextColor(isDark) : accentTextColor(isDark) }]}
                        accessibilityLabel={marksInWords(set, effortScale)}
                      >
                        {effort.text}
                      </Text>
                    </View>
                  ) : targetMark ? (
                    <View pointerEvents="none" style={styles.effortMarkWrap}>
                      <Text style={[styles.effortMark, { color: `${t.tp}66` }]} accessibilityLabel={`Target ${targetMark.text}`}>
                        {targetMark.text}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
              </>
              )}

              {/* Checkbox. Sets are added, removed and switched in the
                  exercise sheet, never under the finger here, so the ticks
                  are always live (the card's edit mode used to dim them). */}
              <View style={styles.checkCol}>
                <CheckboxCell
                  done={set.done}
                  isDark={isDark}
                  isActive={rowIsActive}
                  onToggle={isLocked ? () => {} : () => {
                    // Each empty box takes last time's number as it's
                    // ticked, a typed one stays (prevFillFor, the lock
                    // screen's rule too).
                    const fill = set.done ? null : prevFillFor(set, prevSets?.[flatIdx]);
                    const tick = () => {
                      if (fill) {
                        onUpdateSet(exercise.id, set.type, set.localIdx, "weight", fill.weight);
                        onUpdateSet(exercise.id, set.type, set.localIdx, "reps", fill.reps);
                      }
                      onToggleDone(exercise.id, set.type, set.localIdx);
                    };
                    // An untick never asks; a tick asks first about a
                    // weight far past the exercise's best (the typo guard).
                    if (set.done) tick();
                    else onCheckTick(exercise.id, set.type, set.localIdx, fill?.weight ?? set.weight, tick,
                      () => weightRefs.current[flatIdx]?.focus());
                  }}
                />
              </View>
            </View>
            {/* The plates line, under the set the lift is up to, whatever
                its kind, by the session's rule (a set unticked is gone back
                to; utils/plates.ts plateLineFor): a plate-loaded lift's only. */}
            {plateLine !== undefined && !isLocked ? (
              <PlateLineReveal
                info={plateLine?.flatIdx === flatIdx ? plateLine : null}
                unit={isKg ? "kg" : "lb"}
                onPress={() => onOpenPlates?.(exercise.id, flatIdx)}
              />
            ) : null}
            </SetRow>
            </CollapsibleCard>
          );
        })}
        </View>

        {/* ── Exercise notes ── */}
        <View style={[styles.exNotesRow, { borderTopColor: divider }]}>
          {/* Last time's note in its tinted card over the box, with Reuse,
              and Undo beside the box once reused
              (components/ExerciseNotesField).
              Shared with log-workout so the two can't drift. */}
          <ExerciseNotesField
            value={exNotes}
            onChange={v => onUpdateNotes(exercise.id, v)}
            prevNote={prevNote}
            prevFrom={prevNoteFrom}
            editable={!isLocked}
            onFocus={() => onInputFocus(null, null)}
            isDark={isDark}
          />
        </View>

      </View>
    </NeuCard>
  );
}

// Re-render a card only when ITS data changes. The parent re-renders on every
// keystroke (log state lives there), and without this every card — dozens of
// TextInputs and animated views — re-rendered per character, which is exactly
// the typing lag this fixes. Props are memo-friendly by construction: exId-first
// stable callbacks, per-exercise exLog identity, memoized prevSets arrays.
const MemoExerciseCard = React.memo(ExerciseCard);

// Where the page goes to show a card: the top for the first exercise (the page
// opens on it, under the workout's name), else that exercise's card. UP_TO_END
// is the foot of the list, where Complete Workout sits.
const UP_TO_TOP = "__top__";
const UP_TO_END = "__end__";
function cardTargetOf(exercises: Exercise[], exIndex: number): string {
  return exIndex <= 0 ? UP_TO_TOP : exercises[exIndex].id;
}

// The card a session is up to: the one holding the set it's up to
// (utils/nextSet.ts), or Complete Workout once only skipped sets are left,
// since its Incomplete Sets warning is what takes you back to those.
function upToTargetOf(exercises: Exercise[], log: WorkoutLog): string {
  const next = nextSetOf(exercises.map(e => e.id), log, exercises.map(e => e.supersetId));
  if (!next || next.skipped) return UP_TO_END;
  return cardTargetOf(exercises, next.exIndex);
}

// The card holding the first set still unticked, from the top: where the
// Incomplete Sets warning's "Show Me" goes. null when every set is ticked.
function firstUntickedTargetOf(exercises: Exercise[], log: WorkoutLog): string | null {
  const i = exercises.findIndex(ex => {
    const l = log[ex.id];
    return !!l && [...l.warmup, ...l.working].some(s => !s.done);
  });
  return i === -1 ? null : cardTargetOf(exercises, i);
}

// The session as the typo guard reads it (utils/weightCheck.ts): each card's
// sets, warm-ups first as it draws them, their weights in kg.
function checkedExercisesOf(exercises: Exercise[], log: WorkoutLog, isKg: boolean): CheckedExercise[] {
  return exercises.map(ex => {
    const identity = exerciseIdentity(ex);
    const l = log[ex.id];
    return {
      identity,
      assisted: isAssistedIdentity(identity),
      sets: (l ? [...l.warmup, ...l.working] : []).map(s => ({ done: s.done, kg: loggedKg(parseWeightToKg(s.weight, isKg)), okKg: s.okKg })),
    };
  });
}

// The Incomplete Sets warning names what's left, so "Show Me" reads as a list
// to work through: each press of Complete Workout after a fix goes to the next.
function incompleteSetsMessage(exercises: Exercise[], log: WorkoutLog): string {
  const open = exercises
    .map(ex => {
      const l = log[ex.id];
      return { name: ex.name, left: l ? [...l.warmup, ...l.working].filter(s => !s.done).length : 0 };
    })
    .filter(o => o.left > 0);
  if (open.length === 0) return "You haven't ticked off all your sets. Finish anyway?";
  if (open.length === 1) {
    const { name, left } = open[0];
    return `${name} has ${left === 1 ? "a set" : `${left} sets`} you haven't ticked off. Finish anyway?`;
  }
  const names = open.length <= 3
    ? open.map(o => o.name)
    : [open[0].name, open[1].name, `${open.length - 2} more`];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} have sets you haven't ticked off. Finish anyway?`;
}

/** Focus mode shows one exercise: the target's, or the last for the end. */
function upToFocusIndex(target: string, exercises: Exercise[]): number {
  if (target === UP_TO_END) return Math.max(0, exercises.length - 1);
  return Math.max(0, exercises.findIndex(ex => ex.id === target));
}

// ─── Screen ────────────────────────────────────────────────────────────────────

export default tabScreen(WorkoutScreen);

function WorkoutScreen() {
  const insets = useSafeAreaInsets();
  // Latch the bottom inset to its stable max. It never legitimately shrinks in
  // portrait, but react-native-safe-area-context can momentarily re-emit a smaller
  // value while a modal (the exercise picker) presents/dismisses — which would make
  // the pinned bottom UI (cluster, notes card, nav) jump. Latching keeps them put.
  // Held in state (read during render, a ref keeps the React Compiler off the
  // whole screen), and the larger of it and this render's inset is used now.
  const [latchedBottom, setLatchedBottom] = useState(insets.bottom);
  if (insets.bottom > latchedBottom) setLatchedBottom(insets.bottom);
  const safeBottom = Math.max(latchedBottom, insets.bottom);
  // The page's pinned buttons stand on the tab bar, Apple's on iOS 26 and
  // later or the app's own, so they're placed from where it is. Focus mode's
  // ‹ › row sits in the rest timer's own place over the bar (`clearance`), so
  // a rest lifts it by exactly the timer and the gap between bars, and the
  // timer fits under it. It was 80 above the safe area, which on a phone with
  // no home indicator sat over the bar's top.
  const { top: tabBarTop, clearance: focusNavBottom, aboveRest } = useTabBar();
  const listClusterBottom = tabBarTop + LIST_CLUSTER_GAP;
  // A scroll down the session tucks the tab bar away, and the page back at
  // its top brings it back (hooks/useTabBarCollapse.ts).
  const tabBarScroll = useTabBarScroll();
  const { height: winH, width: winW } = useWindowDimensions();
  const router = useRouter();
  const { isDark } = useTheme();
  const { isKg } = useUnit();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { isRunning, isPaused, elapsedSeconds, startEpochMs, discardCount, replaceCount, startTimer, startTimerAt, pauseTimer, resumeTimer, stopTimer, discardWorkout } = useWorkoutTimer();
  const { startRestTimer, resumeRestTimer, dismissRestTimer, restEndsAt, restTotal, restBannerActive } = useRestTimer();

  const [activeProgram, setActiveProgram] = useState<SavedProgram | null>(null);
  const [allPrograms, setAllPrograms] = useState<SavedProgram[]>([]);
  // The training day this screen is showing. Usually the calendar date, but the
  // late-night grace window (getEffectiveToday) can keep it on the previous day
  // until the early hours. Everything day-scoped here — the completed-workout
  // lookup, the scheduled template, the override/draft keys, and the date a new
  // session is stamped with — keys off this, not raw todayYMD(), so the screen
  // rolls over consistently with Home and late sessions attribute correctly.
  const [effectiveToday, setEffectiveToday] = useState<string>(() => todayYMD());
  const effectiveTodayRef = useRef(effectiveToday);
  // Workouts missed since the last session (utils/missedWorkouts.ts): the run
  // whose card was closed, read with the rest in loadData, and an answer
  // being written, which the card's buttons wait for.
  const [missedDismissal, setMissedDismissal] = useState<MissedDismissal | null>(null);
  const [missedBusy, setMissedBusy] = useState(false);
  // `programId` rides along on workoutInfo so it survives the exercise-mutation
  // setters (all spread prev) and is persisted/restored with the draft. It's the
  // program whose day this session is; undefined for a free workout not added to
  // a program → stamped as "" on the CompletedWorkout (definitively no program).
  // `dayId` rides along the same way: the stable id of the cycle slot, so the
  // finished session stays attached to THIS day even after it's renamed, and two
  // days that share a name never pool their history.
  // Two things ride on each session exercise (and so in the draft) until
  // Finish writes them onto its CompletedExercise: `swappedFrom` (see
  // changeExercise) and `programExerciseId`, which program exercise it is, set
  // where the session is built from the program (see withProgramIds).
  // `plan` is the program day as the session was set up from it, its exercises
  // in order (CompletedWorkout.plan): saved with the session, it's what the
  // Journal's "Planned 2nd" and next week's "Last week:" lines read against.
  // It rides in the draft with the rest, so a restored session keeps it.
  // `savedId`: the saved workout a custom workout was started from, which its
  // Save Workout offers to update (utils/savedWorkoutPrompts.ts).
  const [workoutInfo, setWorkoutInfo] = useState<{ name: string; exercises: SessionExercise[]; programId?: string; dayId?: string; plan?: PlannedExercise[]; savedId?: string } | null>(null);
  const [log, setLog] = useState<WorkoutLog>({});
  // Latest committed log for reads inside the stable set-handlers below. Updated
  // in an effect (post-commit), so handlers fired from user events always see
  // fresh state without needing `log` in their deps — which would re-create
  // them every keystroke and defeat MemoExerciseCard.
  const logRef = useRef(log);
  useEffect(() => { logRef.current = log; }, [log]);
  // Which unit the live `log` weight strings are currently expressed in. The log
  // holds DISPLAY-unit strings (converted to canonical kg only at finish), so if
  // the unit toggle changes mid-session we must re-express every string in the
  // new unit — otherwise finishing would parse them in the wrong unit and
  // silently rewrite the stored kg. Seeded from the restored draft's unit; kept
  // in sync by the effect below. See [[unit-toggle-should-convert]].
  const logUnitRef = useRef(isKg);
  // Re-express the live log's weight strings when the unit toggle flips while a
  // session is in progress, keeping every load constant. logUnitRef always
  // tracks the unit the strings are in (seeded from the draft on restore), so
  // this only converts on a genuine change — never on the async unit load at
  // launch, and never double-converts a restored draft.
  useEffect(() => {
    if (logUnitRef.current === isKg) return;
    const from = logUnitRef.current;
    logUnitRef.current = isKg;
    setLog(prev => {
      let changed = false;
      const convert = (sets: SetLog[]) => sets.map(s => {
        const w = reinterpretWeightUnit(s.weight, from, isKg);
        if (w === s.weight) return s;
        changed = true;
        return { ...s, weight: w };
      });
      const next: WorkoutLog = {};
      for (const [exId, exLog] of Object.entries(prev)) {
        next[exId] = { ...exLog, warmup: convert(exLog.warmup), working: convert(exLog.working) };
      }
      return changed ? next : prev;
    });
  }, [isKg]);
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  const [changingExId, setChangingExId] = useState<string | null>(null);
  const [addingExercise, setAddingExercise] = useState(false);
  const [isometricExIds, setIsometricExIds] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  // Mount the full-screen notes overlay only while it's open (kept briefly for the
  // close animation). Leaving an always-mounted absoluteFill overlay in the tree
  // makes the bottom UI recomposite/stutter when other modals (the exercise picker)
  // dismiss over it.
  const [notesMounted, setNotesMounted] = useState(false);
  // Declared before anything that sets them (loadData, openReorder), so the
  // React Compiler can follow them.
  const [prevHistory, setPrevHistory] = useState<CompletedWorkout[]>([]);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [todaysCompletedWorkout, setTodaysCompletedWorkout] = useState<CompletedWorkout | null>(null);
  const [isFreeWorkout, setIsFreeWorkout] = useState(false);
  const [freeWorkoutAddToProgram, setFreeWorkoutAddToProgram] = useState(false);
  // Workout Options' pop-up, and what it opens on: its options, or Custom
  // Workout straight away (the pages with no options to offer, and a new
  // account's first). Everything it goes on to is a step of it
  // (components/WorkoutOptionsSheet.tsx).
  const [workoutSheet, setWorkoutSheet] = useState<"options" | "custom" | null>(null);
  const closeWorkoutSheet = useCallback(() => setWorkoutSheet(null), []);
  // The menu the + at the bottom right opens (renderActionCluster). Shut as
  // the tab is left, so it isn't standing there on the way back.
  const [menuOpen, setMenuOpen] = useState(false);
  useFocusEffect(useCallback(() => () => setMenuOpen(false), []));
  // Workout-complete confirmation sheet (replaces the native finish alert).
  // `pendingComplete` is the in-memory CompletedWorkout captured at Finish; the
  // sheet lets the user adjust its start/end times before it's persisted.
  const [completeSheetOpen, setCompleteSheetOpen] = useState(false);
  const [pendingComplete, setPendingComplete] = useState<CompletedWorkout | null>(null);
  // Post-finish celebratory stats carousel, shown over the locked completed
  // view. Transient — not persisted, so it only appears right after Finish.
  const [summaryWorkout, setSummaryWorkout] = useState<CompletedWorkout | null>(null);
  // A custom workout's Save Workout on the summary: what's kept of it, made
  // as it was finished (the session's torn down after).
  const [summarySave, setSummarySave] = useState<SaveRequest | null>(null);
  // The program the session finished, once Finish's writes say (undefined
  // till then): the summary's story and celebration tell of it.
  const [summaryFinished, setSummaryFinished] = useState<SavedProgram | null | undefined>(undefined);
  // Finish's writes in the background (finalizeComplete), for what follows
  // them: a save from the summary tying the session to its saved workout.
  // Read only in callbacks.
  const finishWriting = useRef<Promise<unknown>>(Promise.resolve());
  // Saved from the summary: the session just logged is that saved workout's
  // (CompletedWorkout.savedId), written after Finish's own write of it.
  const linkSummarySession = (sessionId: string, saved: SavedWorkout) => {
    void finishWriting.current
      .then(() => linkSessionToSaved(sessionId, saved.id))
      .then(() => setPrevHistory(h => h.map(w => (w.id === sessionId ? { ...w, savedId: saved.id } : w))))
      .catch(e => warnStorage("linkSessionToSaved", WORKOUT_HISTORY_KEY, e));
  };
  const [focusMode, setFocusModeState] = useState(false);
  const [focusIndex, setFocusIndex] = useState(0);
  // Auto-fill sets (Settings toggle): typing a value fills the not-yet-done
  // sets below it. Re-read on focus alongside the view mode.
  const [autofillSets, setAutofillSets] = useState(false);
  // Settings' Log Effort (and which way it reads) and Drop Sets
  // (utils/setLoggingStore.ts), read as the tab comes into view.
  const setLogging = useSetLogging();
  // The plate calculator (Settings toggle, on by default) and Your Plates
  // (utils/plateStore.ts), re-read on focus like the above.
  const [plateCalcOn, setPlateCalcOn] = useState(true);
  const [plateSetup, setPlateSetup] = useState<PlateSetup>(DEFAULT_PLATE_SETUP);
  // Lock-screen Live Activity (Settings toggle, ON by default — any stored
  // value other than "0" counts as enabled). Re-read on focus like the above.
  const [liveActivityEnabled, setLiveActivityEnabled] = useState(true);
  const setFocusMode = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setFocusModeState(prev => {
      const v = typeof next === "function" ? (next as (p: boolean) => boolean)(prev) : next;
      AsyncStorage.setItem(WORKOUT_VIEW_MODE_KEY, v ? "focus" : "list")
        .catch((e) => warnStorage("setItem", WORKOUT_VIEW_MODE_KEY, e));
      return v;
    });
  }, []);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const sessionNotesInputRef = useRef<TextInputInstance | null>(null);

  // ── Where you're up to ──────────────────────────────────────────────────────
  // Two ways back into a session open on the card it's up to (upToTargetOf,
  // after the set you ticked last) rather than wherever the page happened to be:
  //  - a relaunch. iOS often ends the app while the phone sits locked between
  //    sets; the draft brings the session back, but the page started at the top.
  //  - a tap on the in-progress bar over the other screens (the `upTo` param
  //    below), which glides there.
  // The Incomplete Sets warning's "Show Me" uses the same machinery to glide to
  // the first unticked set. The list scrolls once the card has laid out. Cards
  // above it, and the header's program line, can land a moment later and push
  // it down, so every layout re-aims until the window closes: 1.5s after the
  // first scroll, or as soon as you touch the page. Focus mode shows that
  // exercise instead.
  const upToRef = useRef<{ target: string; animated: boolean } | null>(null);
  const upToCloseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardYRef = useRef(new Map<string, number>());
  const scrollMetricsRef = useRef({ contentH: 0, viewH: 0 });
  const endUpTo = useCallback(() => {
    upToRef.current = null;
    if (upToCloseRef.current) { clearTimeout(upToCloseRef.current); upToCloseRef.current = null; }
  }, []);
  useEffect(() => endUpTo, [endUpTo]);
  const aimAtUpTo = useCallback(() => {
    const aim = upToRef.current;
    if (!aim) return;
    if (aim.target === UP_TO_TOP) {
      // Nothing above the top can push it down, so no window to keep open.
      scrollRef.current?.scrollTo({ y: 0, animated: aim.animated });
      endUpTo();
      return;
    }
    const y = aim.target === UP_TO_END ? Infinity : cardYRef.current.get(aim.target);
    const { contentH, viewH } = scrollMetricsRef.current;
    if (y == null || !contentH || !viewH) return;
    const maxY = Math.max(0, contentH - viewH);
    scrollRef.current?.scrollTo({ y: Math.min(maxY, Math.max(0, y - insets.top - 16)), animated: aim.animated });
    if (!upToCloseRef.current) upToCloseRef.current = setTimeout(endUpTo, 1500);
  }, [insets.top, endUpTo]);
  // Bring a target on screen now (the page is already laid out): focus mode
  // shows that exercise, the list scrolls to it.
  const showTarget = useCallback((target: string, exercises: Exercise[], animated: boolean) => {
    endUpTo();
    if (focusMode) {
      setFocusIndex(upToFocusIndex(target, exercises));
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    upToRef.current = { target, animated };
    aimAtUpTo();
  }, [focusMode, endUpTo, aimAtUpTo]);

  const lockedData = useMemo(() => {
    if (!todaysCompletedWorkout) return null;
    const exercises = todaysCompletedWorkout.exercises.map((ex, i) => ({
      id: `locked_${i}`,
      name: ex.name,
      sets: [] as ProgramSet[],
      ...(ex.supersetId ? { supersetId: ex.supersetId } : {}),
    }));
    const lockedLog: WorkoutLog = {};
    // Stored weights are canonical kg → show them in the user's unit. Each
    // set's marks too, so a drop set reads D and a rated set its effort.
    todaysCompletedWorkout.exercises.forEach((ex, i) => {
      lockedLog[`locked_${i}`] = {
        warmup: ex.sets.filter(s => s.type === "warmup").map(s => ({ weight: formatWeightForDisplay(s.weight, isKg), reps: s.reps, done: s.done, fillKey: 0, ...marksFor(s, "warmup") })),
        working: ex.sets.filter(s => s.type === "working").map(s => ({ weight: formatWeightForDisplay(s.weight, isKg), reps: s.reps, done: s.done, fillKey: 0, ...marksFor(s, "working") })),
        notes: ex.notes,
      };
    });
    return { exercises, log: lockedLog };
  }, [todaysCompletedWorkout, isKg]);
  // When it started and finished, both always (utils/dates.ts): one that ended
  // in the minute it began used to read a bare "Logged".
  const loggedAt = todaysCompletedWorkout && sessionTimeRange(todaysCompletedWorkout.completedAt, todaysCompletedWorkout.durationSeconds);
  // What today's finished session did with its plan, read the way its Journal
  // page reads it (utils/exerciseChanges.ts): a line under each card it moved,
  // swapped or added, and a Skipped slot where it left an exercise out (user
  // decision, 2026-10-14). Index-aligned with lockedData's cards.
  const lockedChanges = useMemo(
    () => (todaysCompletedWorkout ? sessionChanges(todaysCompletedWorkout, { finished: true }) : null),
    [todaysCompletedWorkout],
  );
  // Each drawn card's number, counting only the cards drawn: one never done
  // is its Skipped row.
  const lockedNumbers = useMemo(() => {
    let n = 0;
    return (lockedData?.exercises ?? []).map((_, i) => (lockedChanges?.left[i] ? 0 : ++n));
  }, [lockedData, lockedChanges]);

  // ── The timer ────────────────────────────────────────────────────────────────
  // The full-screen timer (components/WorkoutTimerScreen.tsx): its own countdown
  // and stopwatch live in utils/workoutTimerStore.ts; this screen owns whether
  // it's open, and hands it the set the session is up to and the tick for it.
  const [showTimerModal, setShowTimerModal] = useState(false);
  // The timer is a modal, and iOS presents one at a time from a screen: a
  // second asked for while it's up is refused and never shows again for the
  // life of the screen. So a sheet wanted while it's open (the Complete Workout
  // sheet from "Forgot to finish your workout?") waits until it's gone. Android
  // stacks them, and says nothing when one goes.
  const afterTimerClosedRef = useRef<(() => void) | null>(null);
  const closeTimerThen = useCallback((then: () => void) => {
    if (!showTimerModal || Platform.OS !== "ios") {
      setShowTimerModal(false);
      then();
      return;
    }
    afterTimerClosedRef.current = then;
    setShowTimerModal(false);
  }, [showTimerModal]);
  const onTimerClosed = useCallback(() => {
    const then = afterTimerClosedRef.current;
    afterTimerClosedRef.current = null;
    then?.();
  }, []);
  // Floating Session Notes card animation (0 = hidden/in-button, 1 = shown), driven
  // by showNotes. The card scales from its bottom-right corner (transformOrigin set in
  // styles.notesFloatCard) while sliding down toward the + (Add Session Notes is in its menu), so it
  // looks pulled out of / sucked back into it. Its lift above the keyboard
  // follows the keyboard frame by frame, and so does its opening while the
  // keyboard rises with it (notesCardStyle, below the keyboard's value).
  const notesAnim = useSharedValue(0);
  /** 1 while the card opens with the keyboard rising under it: it grows as the
   *  keyboard comes up, rather than on a clock of its own. */
  const notesFollowKb = useSharedValue(0);

  const pendingChangingExId = useRef<string | null>(null);
  // Draft persistence — survives full app exit so sets/notes/exercise edits aren't lost.
  // Locked once the session holds something to keep: it has started, or it was
  // shaped before starting (markShaped). Held in a ref so it can short-circuit
  // loadData's reset even when log is still empty (e.g. user reordered or added
  // an exercise but hasn't ticked any sets yet).
  const draftLockedRef = useRef(false);
  // The draft restored here had started. Its clock comes back separately (the
  // timer restores itself), so until it does this is what says so.
  const [restoredStarted, setRestoredStarted] = useState(false);
  // The training day the session held here was built or restored for, whether
  // its workout clock is going, whether it has started, and which workout it
  // is: what decides if it's kept when the day is resolved again
  // (utils/heldSession.ts).
  const sessionDayRef = useRef<string | null>(null);
  const liveRef = useRef(false);
  const startedRef = useRef(false);
  const workoutInfoRef = useRef(workoutInfo);
  const customRef = useRef(false);
  const [draftRestored, setDraftRestored] = useState(false);
  // Started: the clock is going, a set has numbers or a tick, a session note is
  // written, or the draft it came from had started. Shaping it beforehand
  // (moving, swapping, adding or removing exercises and sets) doesn't start it:
  // no clock, no in-progress bar, no lock-screen card. Nor does beginning a
  // custom workout, which went straight to the lock screen as it was named
  // (user request, 2026-11-21): until it starts it's kept as a shaped one
  // (utils/customWorkout.ts).
  const sessionStarted = restoredStarted || isRunning || isPaused
    || hasEnteredSets(log) || notes.trim().length > 0;
  useEffect(() => {
    startedRef.current = sessionStarted;
    liveRef.current = isRunning || isPaused;
    workoutInfoRef.current = workoutInfo;
    customRef.current = isFreeWorkout;
  }, [sessionStarted, isRunning, isPaused, workoutInfo, isFreeWorkout]);

  // The debounced draft write (see the autosave below): what's waiting to be
  // written, and its timer.
  const pendingDraftRef = useRef<WorkoutDraft | null>(null);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // One more for every write or removal of the saved session, so a removal
  // that waits on Finish's own write leaves alone anything written since
  // (finalizeComplete).
  const draftWritesRef = useRef(0);
  // When something was last ticked or typed in the session (the draft's
  // `savedAt`): what says it's been forgotten after an hour of nothing
  // (utils/unfinishedSession.ts), and where it ends if it's filed or finished
  // from the "Forgot to finish?" prompt. A restore brings it back from the
  // draft, and the save the restore itself causes isn't a change, so it
  // doesn't move it (restoredRunRef): every reopen would otherwise make a
  // forgotten workout look just touched.
  const lastActivityRef = useRef<number | null>(null);
  const restoredRunRef = useRef(false);

  // The session held here is let go in memory: nothing more of it is written.
  // Drops any queued write too: a debounced save landing AFTER it would bring
  // back the session just finished or discarded.
  const releaseDraft = useCallback(() => {
    draftLockedRef.current = false;
    lastActivityRef.current = null;
    setRestoredStarted(false);
    if (draftTimerRef.current) { clearTimeout(draftTimerRef.current); draftTimerRef.current = null; }
    pendingDraftRef.current = null;
  }, []);

  // The session held here is let go: nothing of it is kept or restored.
  const clearDraft = useCallback(() => {
    releaseDraft();
    draftWritesRef.current += 1;
    AsyncStorage.removeItem(WORKOUT_DRAFT_KEY).catch((e) => warnStorage("removeItem", WORKOUT_DRAFT_KEY, e));
  }, [releaseDraft]);

  // Debounced draft writer. The autosave effect below runs on every keystroke;
  // stringifying + writing the whole draft each time was measurable typing lag,
  // so state lands in pendingDraftRef immediately and the expensive
  // JSON.stringify + AsyncStorage.setItem coalesces to one write ~400ms after
  // the last change. flushDraft() runs the pending write NOW — called when the
  // app backgrounds so a swipe-kill can't lose more than the debounce window,
  // and before a session its day has left behind is filed (loadData).
  const flushDraft = useCallback(() => {
    if (draftTimerRef.current) { clearTimeout(draftTimerRef.current); draftTimerRef.current = null; }
    const payload = pendingDraftRef.current;
    if (!payload) return;
    pendingDraftRef.current = null;
    draftWritesRef.current += 1;
    AsyncStorage.setItem(WORKOUT_DRAFT_KEY, JSON.stringify(payload))
      .catch((e) => warnStorage("setItem", WORKOUT_DRAFT_KEY, e));
  }, []);

  // An edit to the session before it has started (an exercise moved, swapped,
  // added or removed, a set added or removed, a Hold switched, an exercise
  // note): from here on it's saved as a draft and kept on its day, without
  // starting (utils/heldSession.ts). Nothing marked it, so the day was rebuilt
  // from the program the moment the user left the tab (user report,
  // 2026-10-07). The autosave writes it, since every edit changes the session.
  const markShaped = useCallback(() => { draftLockedRef.current = true; }, []);

  // The workout here makes way for another put on today in its place (a day
  // picked on Change Workout Day, a custom workout begun): its saved session
  // goes, and with one under way its clock (a rest with it, RestTimerContext)
  // and its session note. Whoever calls it sets the new workout and its sets
  // in the same breath, so the old one is never drawn emptied. One under way
  // is asked about first (utils/sessionPrompts.ts; user request, 2026-12-08),
  // and this runs as the change is made, never as it's asked: a Cancel on a
  // later question (a rest day's, the workouts missed) leaves it as it was.
  const leaveSession = useCallback(() => {
    endUpTo();
    stopTimer();
    setNotes("");
    clearDraft();
  }, [endUpTo, stopTimer, clearDraft]);

  const loadData = useCallback((forceReload = false) => {
    // Program, history and override are read together so the effective training
    // day (which depends on all three) is computed from one consistent snapshot,
    // once a session just finished is written (finalizeComplete): read before
    // the history had it, the day came back not done, its completed view gone.
    finishWriting.current.catch(() => {}).then(() => Promise.all([
      AsyncStorage.getItem(PROGRAMS_KEY),
      AsyncStorage.getItem(WORKOUT_HISTORY_KEY),
      AsyncStorage.getItem(WORKOUT_DAY_OVERRIDE_KEY),
      loadMissedDismissal(),
    ])).then(([progRaw, histRaw, overrideRaw, dismissal]) => {
      const programs: SavedProgram[] = progRaw ? JSON.parse(progRaw) : [];
      const found = programs.find(p => p.status === "active") ?? null;
      const history: CompletedWorkout[] = histRaw ? JSON.parse(histRaw) : [];
      const override = overrideRaw ? (JSON.parse(overrideRaw) as DayOverride) : null;

      const effective = getEffectiveToday(found, history);
      effectiveTodayRef.current = effective;
      setEffectiveToday(effective);
      setActiveProgram(found);
      setAllPrograms(programs);
      setMissedDismissal(dismissal);

      // Completed-workout lookup always refreshes (this is what was going stale
      // across midnight): a session counts as "today's" only if it's dated the
      // current effective day.
      setTodaysCompletedWorkout(sessionShownOn(history, effective));
      setPrevHistory(history);

      // What the day schedules now: the template a rebuild uses, and what a
      // session shaped before starting has to still be to stay. Pass the full
      // program list so a change-day override that picked a day from a
      // NON-active program re-resolves to that program's exercises. With no
      // program active, only a custom workout's pick schedules anything.
      const resolved = resolveWorkoutForDate(found, override, effective, programs);
      const workout = found || resolved?.custom ? resolved : null;

      // Re-resolve the scheduled template unless the session held here is
      // kept (utils/heldSession.ts): one started on its own day (don't
      // clobber a workout the user is mid-way through), one shaped before
      // starting while the day still schedules it, a custom workout while
      // the day's pick is still it, or one from another day whose clock is
      // still going. A just-finished session is no longer started —
      // finalizeComplete clears the log — so this correctly advances to the
      // new day after a completion.
      const started = startedRef.current;
      const shaped = draftLockedRef.current && !started;
      const custom = customRef.current;
      const keep = !forceReload && keepsHeldSession({
        day: sessionDayRef.current,
        live: liveRef.current,
        lastActivityAt: lastActivityRef.current,
        started,
        shaped,
        custom,
        workout: workoutInfoRef.current,
      }, effective, workout);
      if (!keep && sessionDayRef.current !== null && (sessionDayRef.current !== effective || shaped || custom)) {
        // A session from another day goes, its order, swaps and adds with it,
        // and its sets, note, custom-workout flags and draft: the day starts
        // again in the program's own order. Kept whenever it judged itself in
        // progress, a session left held here carried its swapped order into
        // the same day a week later. One shaped before it started goes the
        // same way once its day schedules another workout, or none: its edits
        // were for that one.
        setLog({});
        setNotes("");
        setIsometricExIds(new Set());
        setIsFreeWorkout(false);
        setFreeWorkoutAddToProgram(false);
        if (!forceReload && sessionDayRef.current !== effective) {
          // Its day is over and it isn't still being logged: what was entered
          // in it goes to the Journal (utils/unfinishedSession.ts). Its draft,
          // written out now, is filed and then removed by fileStaleDraft, which
          // reads the clock before it's stopped here: a workout forgotten with
          // the app left open had it counting all night.
          flushDraft();
          draftLockedRef.current = false;
          lastActivityRef.current = null;
          setRestoredStarted(false);
          void fileStaleDraft().then(({ filed }) => {
            if (filed) setPrevHistory(h => [filed, ...h]);
          });
          if (liveRef.current) stopTimer();
        } else {
          clearDraft();
        }
        if (!found) {
          setWorkoutInfo(null);
          sessionDayRef.current = null;
        }
      }
      if (!keep && workout?.custom) {
        // The day's pick is a custom workout the tab doesn't hold (its saved
        // session was lost): it's that custom workout, empty, as Home names
        // the day, never an empty workout of no program.
        setIsFreeWorkout(true);
        setFreeWorkoutAddToProgram(false);
        setWorkoutInfo({ name: workout.name, exercises: [] });
        setLog({});
        setIsometricExIds(new Set());
        markShaped();
        sessionDayRef.current = effective;
      } else if (found && !keep) {
        setWorkoutInfo(workout ? {
          name: workout.name,
          exercises: withProgramIds(workout.exercises),
          programId: workout.programId,
          dayId: workout.dayId,
          ...(workout.dayId ? { plan: planOf(workout.exercises) } : {}),
        } : null);
        if (workout) {
          setIsometricExIds(new Set(workout.exercises.filter(e => e.isIsometric).map(e => e.id)));
          setLog(initLog(workout.exercises));
        }
        sessionDayRef.current = effective;
      } else if (forceReload) {
        // No program and no custom workout: there's no workout to build, and
        // the one that was here is gone (a custom workout deleted).
        setWorkoutInfo(null);
        sessionDayRef.current = null;
      }
    }).catch((e) => warnStorage("getItem", PROGRAMS_KEY, e));

    AsyncStorage.getItem(CUSTOM_KEY).then(v => {
      if (!v) return;
      const parsed: unknown = JSON.parse(v);
      if (Array.isArray(parsed)) setCustomExercises(parsed as CustomExercise[]);
    }).catch((e) => warnStorage("getItem", CUSTOM_KEY, e));
  }, [clearDraft, flushDraft, stopTimer, markShaped]);

  // Restore an in-progress workout draft (if any) before loadData runs, so the
  // template loader doesn't clobber a workout the user was mid-way through.
  useEffect(() => {
    // Program + history are read alongside the draft so the draft's day can be
    // matched against the *effective* training day, not the raw calendar date —
    // otherwise an in-progress late-night session's draft would be discarded the
    // moment the clock ticks past midnight.
    Promise.all([
      AsyncStorage.getItem(WORKOUT_DRAFT_KEY),
      AsyncStorage.getItem(PROGRAMS_KEY),
      AsyncStorage.getItem(WORKOUT_HISTORY_KEY),
      loadSavedClock(),
    ]).then(([raw, progRaw, histRaw, clock]) => {
      if (raw) {
        let draft: WorkoutDraft | null;
        try {
          draft = JSON.parse(raw) as WorkoutDraft | null;
        } catch (e) {
          // Not a session the tab could have saved: discard it.
          warnStorage("parse", WORKOUT_DRAFT_KEY, e);
          AsyncStorage.removeItem(WORKOUT_DRAFT_KEY).catch((err) => warnStorage("removeItem", WORKOUT_DRAFT_KEY, err));
          setDraftRestored(true);
          return;
        }
        // A finish cut short (WorkoutDraft.finishing; launch completes these
        // before anything is drawn, so rarely here): the session goes to the
        // history as it was finished, and the day loads once it's there, its
        // completed view with it.
        if (draft?.finishing) {
          void fileStaleDraft()
            .then(({ stale }) => { if (stale) stopTimer(); })
            .finally(() => setDraftRestored(true));
          return;
        }
        // The day it's judged against. Programs or a history that can't be
        // read leave it a session under way, never the draft's fault: thrown
        // away with them, a workout being logged was lost.
        let effective: string | null = null;
        // Read for its day, and handed to its cards as it's restored (below).
        let programs: SavedProgram[] = [];
        let history: CompletedWorkout[] = [];
        try {
          programs = progRaw ? JSON.parse(progRaw) : [];
          const found = programs.find(p => p.status === "active") ?? null;
          history = histRaw ? JSON.parse(histRaw) : [];
          effective = getEffectiveToday(found, history);
          effectiveTodayRef.current = effective;
        } catch (e) {
          warnStorage("parse", PROGRAMS_KEY, e);
        }
        try {
          // Its own day, or a late night still being logged past it
          // (utils/unfinishedSession.ts draftIsOver): carry on with it.
          if (draft?.workoutInfo && draft.log && (effective === null || !draftIsOver(draft, effective, clock, Date.now()))) {
            setWorkoutInfo(draft.workoutInfo);
            // Last time's numbers and notes with it, from the history read
            // here, and the programs they name: a custom workout is drawn as
            // it's restored, before loadData reads them again, and its cards
            // came up bare, last time's notes popping in a moment later
            // (found tapping the real tab, 2026-12-23). A program day waits
            // for its program, which loadData brings with them.
            setPrevHistory(history);
            setAllPrograms(programs);
            sessionDayRef.current = draft.date;
            // When it last changed, which its restore doesn't change.
            lastActivityRef.current = lastActivityAt(draft);
            restoredRunRef.current = true;
            // The draft's weight strings are in the unit that was active when it
            // was saved; record it so a later unit toggle converts correctly.
            // Legacy drafts (pre-unitIsKg) are same-day and predate this — leave
            // the ref at its mount value (current unit), matching an untoggled user.
            if (typeof draft.unitIsKg === "boolean") logUnitRef.current = draft.unitIsKg;
            // The log as the tab wrote it (the autosave): its own sets.
            const draftLog = draft.log as WorkoutLog;
            setLog(withSetIds(draftLog));
            setIsometricExIds(new Set(draft.isometricExIds ?? []));
            setNotes(draft.notes ?? "");
            // Note: the card's open/closed state (showNotes) is intentionally NOT
            // restored — a session always starts with the card closed (button
            // visible). Only the text is restored; re-opening the card re-arms it
            // for the journal, consistent with "saved only if the card is kept".
            setIsFreeWorkout(!!draft.isFreeWorkout);
            setFreeWorkoutAddToProgram(!!draft.freeWorkoutAddToProgram);
            draftLockedRef.current = true;
            // `planned`: only shaped, never started (the autosave). Every draft
            // from before it was a started one.
            setRestoredStarted(!draft.planned);
            upToRef.current = { target: upToTargetOf(draft.workoutInfo.exercises ?? [], draftLog), animated: false };
          } else if (draft?.workoutInfo && draft.log) {
            // A session that's over (a day that's over, and not still being
            // logged), never finished. Launch files these before anything is
            // drawn (app/_layout.tsx); this one's day ended since. What was
            // entered goes to the Journal and its clock stops
            // (utils/unfinishedSessionStore.ts), and the day loads once it's
            // in the history.
            void fileStaleDraft()
              .then(({ stale }) => { if (stale) stopTimer(); })
              .finally(() => setDraftRestored(true));
            return;
          } else {
            // Not a session the tab could have saved: discard it.
            AsyncStorage.removeItem(WORKOUT_DRAFT_KEY).catch((e) => warnStorage("removeItem", WORKOUT_DRAFT_KEY, e));
          }
        } catch (e) {
          warnStorage("parse", WORKOUT_DRAFT_KEY, e);
          AsyncStorage.removeItem(WORKOUT_DRAFT_KEY).catch((err) => warnStorage("removeItem", WORKOUT_DRAFT_KEY, err));
        }
      }
      setDraftRestored(true);
    }).catch((e) => { warnStorage("getItem", WORKOUT_DRAFT_KEY, e); setDraftRestored(true); });
  }, [stopTimer]);

  // Pre-load on mount so data is ready before user navigates here
  useEffect(() => { if (draftRestored) loadData(); }, [draftRestored, loadData]);

  // The day's pick a custom workout writes (utils/customWorkout.ts customPick)
  // as it's begun, renamed, reset or binned: Home names the day by it, and it
  // keeps the custom workout here until it starts (utils/heldSession.ts). One
  // begun before picks said so has a pick that doesn't, put right by any of
  // these once it's no longer started.
  const writeCustomPick = useCallback((name: string) => {
    void setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(sessionDayRef.current ?? effectiveTodayRef.current, name));
  }, []);

  // The session held here goes whole, its clock with it, and the day is read
  // again (loadData), which builds what it schedules now: a program's day
  // discarded, the workout replaced by another day (replaceWorkout: Set
  // Workout Date, a program made active), or a custom workout deleted.
  const dropSession = useCallback(() => {
    endUpTo();
    stopTimer();
    setIsFreeWorkout(false);
    setFreeWorkoutAddToProgram(false);
    customRef.current = false;
    // Its sets and note go too. loadData only rebuilds the log when the day
    // has a workout, so a discard landing on a rest day (Set Workout Date can
    // do that) kept the old log, which still read as a session in progress;
    // and a leftover note re-saved itself as a draft, which the tab's own bin
    // left behind until 2026-11-21 (the workout bar's cleared it).
    setLog({});
    setNotes("");
    setIsometricExIds(new Set());
    // And a draft write still queued from just before, which landing after it
    // would bring the session back.
    clearDraft();
    loadData(true);
  }, [endUpTo, stopTimer, clearDraft, loadData]);

  // A custom workout's bin (user request, 2026-11-21): what was logged in it
  // goes and its clock stops, its name and exercises staying, as a program
  // day's bin starts the day again from the program. It's then not started,
  // saved as shaped (utils/customWorkout.ts withSetsCleared).
  const clearCustomSets = useCallback(() => {
    endUpTo();
    stopTimer();
    setLog(prev => withSetsCleared(prev));
    setNotes("");
    clearDraft();
    markShaped();
    const name = workoutInfoRef.current?.name;
    if (name) writeCustomPick(name);
  }, [endUpTo, stopTimer, clearDraft, markShaped, writeCustomPick]);

  // A discard, from the bin here (handleDiscard), the workout bar's on another
  // page, or "Forgot to finish?" (discardWorkout, which has already stopped
  // the clock and removed the draft).
  const prevDiscardCount = useRef(0);
  useEffect(() => {
    if (discardCount > 0 && discardCount !== prevDiscardCount.current) {
      prevDiscardCount.current = discardCount;
      if (customRef.current) clearCustomSets();
      else dropSession();
    }
  }, [discardCount, clearCustomSets, dropSession]);

  // Another day in the workout's place (replaceWorkout), a custom workout's
  // too: what's held here goes whole.
  const prevReplaceCount = useRef(0);
  useEffect(() => {
    if (replaceCount > 0 && replaceCount !== prevReplaceCount.current) {
      prevReplaceCount.current = replaceCount;
      dropSession();
    }
  }, [replaceCount, dropSession]);

  // The account's other phone's changes merged in while the tab is open: read
  // again as a return to the tab does, which keeps a session under way.
  useSyncedDataReload(() => { if (draftRestored) loadData(); });

  useFocusEffect(useCallback(() => {
    if (draftRestored) loadData();

    // Re-read the workout view-mode preference so a change made in Settings (the
    // tab stays mounted, so the one-time mount load below won't pick it up).
    AsyncStorage.getItem(WORKOUT_VIEW_MODE_KEY)
      .then(v => setFocusModeState(v === "focus"))
      .catch((e) => warnStorage("getItem", WORKOUT_VIEW_MODE_KEY, e));

    // Same for the auto-fill-sets preference (Settings toggle, off by default).
    AsyncStorage.getItem(WORKOUT_AUTOFILL_KEY)
      .then(v => setAutofillSets(v === "1"))
      .catch((e) => warnStorage("getItem", WORKOUT_AUTOFILL_KEY, e));

    // And the plate calculator's switch and Your Plates (Settings).
    loadPlateCalcOn().then(setPlateCalcOn).catch(() => {});
    loadPlateSetup().then(setPlateSetup).catch(() => {});

    // And the lock-screen Live Activity preference (Settings toggle, ON by default).
    AsyncStorage.getItem(LIVE_ACTIVITY_KEY)
      .then(v => setLiveActivityEnabled(v !== "0"))
      .catch((e) => warnStorage("getItem", LIVE_ACTIVITY_KEY, e));

    if (pendingChangingExId.current) {
      setChangingExId(pendingChangingExId.current);
      pendingChangingExId.current = null;
    }
  }, [loadData, draftRestored]));

  // Re-resolve when the training day rolls over while this screen is mounted
  // (midnight / 3am grace cutoff) or when the app returns from the background —
  // neither fires useFocusEffect, so without this the completed-workout view and
  // scheduled day stay frozen on yesterday.
  useDayRollover(useCallback(() => { if (draftRestored) loadData(); }, [loadData, draftRestored]));

  // The draft is written at once when the app goes to the background (flushDraft,
  // declared with clearDraft above), and when the tab goes.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background" || s === "inactive") flushDraft();
    });
    return () => { sub.remove(); flushDraft(); };
  }, [flushDraft]);

  // Autosave draft on any change after restoration. Skip while a completed workout
  // is shown (nothing to save), and skip the untouched pre-start baseline, so a
  // program edit still shows: it saves once the session has started, or once it
  // was shaped before starting (markShaped).
  useEffect(() => {
    // The run a restore causes isn't a change (lastActivityRef), whether or
    // not it goes on to save.
    const restoring = restoredRunRef.current;
    restoredRunRef.current = false;
    if (!draftRestored) return;
    if (!workoutInfo) return;
    if (todaysCompletedWorkout) return;
    if (!sessionStarted && !draftLockedRef.current) return;
    draftLockedRef.current = true;
    if (!restoring) lastActivityRef.current = Date.now();
    pendingDraftRef.current = {
      // The day the session is for, which a late night carried past midnight
      // keeps (utils/heldSession.ts): saved as the day the tab had moved on
      // to, it came back as that day's session and was finished under it.
      date: sessionDayRef.current ?? effectiveTodayRef.current,
      workoutInfo,
      log,
      // The unit `log`'s weight strings are in, so a restore after a unit toggle
      // (or on another day) re-expresses them correctly instead of reinterpreting.
      unitIsKg: logUnitRef.current,
      isometricExIds: Array.from(isometricExIds),
      notes,
      isFreeWorkout,
      freeWorkoutAddToProgram,
      // Shaped but not started: no workout under way, which Set Workout Date
      // reads (app/programs.tsx). Absent once started, and on every draft
      // from before, which were all started ones.
      ...(sessionStarted ? {} : { planned: true }),
      // When it last changed: what says it's been forgotten, and where a
      // session left unfinished ends when it goes to the Journal
      // (utils/unfinishedSession.ts).
      ...(lastActivityRef.current !== null ? { savedAt: lastActivityRef.current } : {}),
    };
    if (!draftTimerRef.current) {
      draftTimerRef.current = setTimeout(() => { draftTimerRef.current = null; flushDraft(); }, 400);
    }
  }, [draftRestored, todaysCompletedWorkout, sessionStarted, workoutInfo, log, isometricExIds, notes, isFreeWorkout, freeWorkoutAddToProgram, isKg, flushDraft]);

  // `cascade` is true only for TYPED input (onChangeText). Programmatic fills
  // (the checkbox's copy-from-prev) stay single-set, or ticking one empty set
  // would overwrite the sets below with that set's prev values.
  const updateSet = useCallback((exId: string, type: "warmup" | "working", idx: number, field: "weight" | "reps", typed: string, cascade = false) => {
    const fillDown = cascade && autofillSets;
    // Its decimal mark a point, whatever the phone's region types
    // (utils/units.ts typedNumber): "62,5" was saved as 62.
    const value = typedNumber(typed);
    setLog(prev => {
      const exLog = prev[exId];
      if (!exLog) return prev;
      if (!fillDown) {
        const sets = [...exLog[type]];
        sets[idx] = { ...sets[idx], [field]: value };
        return { ...prev, [exId]: { ...exLog, [type]: sets } };
      }
      // Auto-fill (utils/setRows.ts fillDownRows): the typed value goes into
      // this set and the sets below it of its kind, warm-ups into warm-ups and
      // working sets into working sets, that are empty or still hold what this
      // one held. A set with its own number keeps it, and so does a set
      // already ticked done: that's real logged performance. Filled sets are
      // NOT ticked; a set is done only by its own tick. A drop set fills drop
      // sets, never the straight sets, which never fill it (RowKind).
      const sets = exLog[type];
      const fill = fillDownRows(sets, idx, s => (s.drop ? "drop" : type), s => s[field], s => s.done);
      return { ...prev, [exId]: { ...exLog, [type]: sets.map((s, i) => (fill[i] ? { ...s, [field]: value } : s)) } };
    });
  }, [autofillSets]);

  // True if marking this one set done would complete the whole workout (every
  // set of every exercise done). Used to suppress the post-set rest timer on the
  // final set — the workout is over, so there's nothing left to rest for.
  const wouldCompleteWorkout = useCallback((exId: string, type: "warmup" | "working", idx: number): boolean => {
    const log = logRef.current;
    if (!workoutInfo || workoutInfo.exercises.length === 0) return false;
    return workoutInfo.exercises.every((ex: Exercise) => {
      const exLog = log[ex.id];
      if (!exLog) return false;
      const warmupDone = exLog.warmup.every((s, i) => (ex.id === exId && type === "warmup" && i === idx) || s.done);
      const workingDone = exLog.working.every((s, i) => (ex.id === exId && type === "working" && i === idx) || s.done);
      return warmupDone && workingDone;
    });
  }, [workoutInfo]);

  // Start the rest timer after completing a set — unless that set completed the
  // whole workout, in which case clear any running timer instead.
  const startRestAfterSet = useCallback((exId: string, type: "warmup" | "working", idx: number) => {
    if (wouldCompleteWorkout(exId, type, idx)) {
      dismissRestTimer();
      return;
    }
    // A superset's round rests once, after its last set: none while another
    // member's set of the round is still to do (utils/supersets.ts).
    startRestTimer(workoutInfo ? restAfterSet(workoutInfo.exercises, logRef.current, exId, type, idx) : 0);
  }, [wouldCompleteWorkout, dismissRestTimer, startRestTimer, workoutInfo]);

  // The effort chips (components/EffortChips; canvas pick 5B, 2026-11-26):
  // open in the row of a working set as it's ticked, with Log Effort on, and
  // put away by a pick, Skip or an untick. They ride on the set itself
  // (`toRate`, utils/setMarks.ts), so a row added or removed elsewhere never
  // moves them. That's all that shuts them: every set still to rate keeps its
  // own, whatever's ticked after it (user request, 2026-11-27; a setting, Rate
  // Every Set, till 2026-12-08, when the user took it out: always).
  // Whether an exercise logs effort: Settings' Log Effort, or its program
  // prescribes a target on it (utils/setMarks.ts; user decision, 2026-11-26:
  // a program turns them on for its own sessions, no switch).
  const effortOnFor = useCallback((exId: string) => {
    if (setLogging.effort) return true;
    const ex = workoutInfo?.exercises.find(e => e.id === exId);
    return !!ex && prescribesEffort(normaliseSets(ex));
  }, [setLogging.effort, workoutInfo]);
  // Whether working set `idx` asks for its effort as it's ticked: any of an
  // exercise that logs effort, and one its program says to take to failure
  // whatever Settings says (ProgramSet.failure; user pick, 2026-12-09, the
  // Failure Sets canvas: the chips open with Failure ringed as its target).
  // `working` is the exercise's working rows as they stand, which line up
  // with the program's sets by kind (utils/setMarks.ts toFailureAt).
  const asksEffort = useCallback((exId: string, working: readonly { drop?: boolean }[], idx: number) => {
    if (effortOnFor(exId)) return true;
    const ex = workoutInfo?.exercises.find(e => e.id === exId);
    return !!ex && toFailureAt(normaliseSets(ex), working, idx);
  }, [effortOnFor, workoutInfo]);
  const toggleDone = useCallback((exId: string, type: "warmup" | "working", idx: number) => {
    const was = logRef.current[exId]?.[type]?.[idx];
    const becomingDone = !was?.done;
    setLog(current => {
      const done = !current[exId]?.[type][idx]?.done;
      const exLog = current[exId];
      if (!exLog?.[type][idx]) return current;
      const sets = [...exLog[type]];
      const now = Date.now();
      // A tick opens its chips, a working set's: nobody rates a warm-up. An
      // untick puts them away.
      sets[idx] = withRatingAsked(
        { ...sets[idx], done, doneAt: done ? now : undefined, untickedAt: done ? undefined : now },
        done && type === "working" && asksEffort(exId, exLog.working, idx),
      );
      return { ...current, [exId]: { ...exLog, [type]: sets } };
    });
    startTimer();
    if (becomingDone) {
      startRestAfterSet(exId, type, idx);
      return;
    }
    // Unticking a session's last set gives back the rest its tick took away
    // (utils/nextSet.ts restBackAfterUntick): a double tap on the lock screen
    // at the second last set had ticked it too.
    const before = logRef.current;
    const exLog = before[exId];
    if (!workoutInfo || !exLog?.[type][idx]) return;
    const after = { ...before, [exId]: { ...exLog, [type]: exLog[type].map((s, i) => (i === idx ? { ...s, done: false } : s)) } };
    const back = restBackAfterUntick(workoutInfo.exercises, before, after, Date.now());
    if (back) resumeRestTimer(back.endMs, back.totalSec);
  }, [startTimer, startRestAfterSet, asksEffort, workoutInfo, resumeRestTimer]);

  // A set rated, by its chips (components/EffortChips). Its RPE or failure
  // as picked (utils/setMarks.ts withEffort), and the chips close.
  const rateSet = useCallback((exId: string, type: "warmup" | "working", idx: number, pick: EffortPick) => {
    setLog(prev => {
      const exLog = prev[exId];
      if (!exLog?.[type][idx]) return prev;
      const sets = [...exLog[type]];
      sets[idx] = withRatingAsked(withEffort(sets[idx], pick), false);
      return { ...prev, [exId]: { ...exLog, [type]: sets } };
    });
  }, []);
  // Skip (or Done): the set's chips close, the set as it is.
  const closeRating = useCallback((exId: string, type: "warmup" | "working", idx: number) => {
    setLog(prev => {
      const exLog = prev[exId];
      const set = exLog?.[type][idx];
      if (!set?.toRate) return prev;
      const sets = [...exLog[type]];
      sets[idx] = withRatingAsked(set, false);
      return { ...prev, [exId]: { ...exLog, [type]: sets } };
    });
  }, []);

  // A warm-up set goes after the warm-ups and a working set after the working
  // sets: each lands where it belongs, with nothing to switch over after. A
  // drop set (Add Drop Set, utils/setMarks.ts) is a working set, after the
  // set done last: the working sets' end, as many as are added, in order.
  const addSet = useCallback((exId: string, type: SetType | "drop") => {
    markShaped();
    setLog(prev => {
      const exLog = prev[exId];
      if (!exLog) return prev;
      const set: SetLog = type === "drop" ? { ...makeSet(), drop: true } : makeSet();
      return { ...prev, [exId]: type === "warmup"
        ? { ...exLog, warmup: [...exLog.warmup, set] }
        : { ...exLog, working: [...exLog.working, set] } };
    });
  }, [markShaped]);

  // The set whose row just closed, by its key, never "the last set" (see
  // utils/setRows.ts). An exercise always keeps one set.
  const removeSet = useCallback((exId: string, rowKey: string) => {
    markShaped();
    setLog(prev => {
      const exLog = prev[exId];
      const next = exLog && withoutSet(exLog.warmup, exLog.working, rowKey);
      return next ? { ...prev, [exId]: { ...exLog, ...next } } : prev;
    });
  }, [markShaped]);

  // A tap on a set's number in the sheet, by its row key (user request,
  // 2026-12-23): 1 → W → D → 1, the warm-ups first, so one made a warm-up goes
  // up among them and its next tap takes it back (utils/setMarks.ts
  // tabKindTap). Its numbers and tick stay; a warm-up loses its effort and its
  // chips. The D with Settings' Drop Sets on, never on a timed hold.
  const tapSetKind = useCallback((exId: string, rowKey: string) => {
    markShaped();
    const opts = { drops: setLogging.drops, hold: isometricExIds.has(exId) };
    setLog(prev => {
      const exLog = prev[exId];
      const at = exLog && rowOf(exLog, rowKey);
      const next = at && withTabSetTapped(exLog, at.type, at.idx, opts);
      return next ? { ...prev, [exId]: { ...exLog, ...next } } : prev;
    });
  }, [markShaped, setLogging.drops, isometricExIds]);

  // Reuse and Undo both land here: the notes field offers last time's note only
  // while the box is empty, so reusing is just setting it, and undoing is
  // setting it back to empty. (There used to be a separate append-style reuse
  // for a box that already had text; the field no longer offers Reuse then.)
  const updateExNotes = useCallback((exId: string, notes: string) => {
    markShaped();
    setLog(prev => {
      const exLog = prev[exId];
      if (!exLog) return prev;
      return { ...prev, [exId]: { ...exLog, notes } };
    });
  }, [markShaped]);

  // A swap starts the new exercise clean: its numbers and note were the old
  // one's, and go with it (utils/exerciseSwap.ts; the question said so,
  // swapClears). The place in the program is the same, only the exercise in it
  // changed, and what it replaced is remembered.
  const changeExercise = (exId: string, newName: string, customId?: string) => {
    markShaped();
    const next = { name: newName, customId };
    setWorkoutInfo(prev => prev ? {
      ...prev,
      exercises: prev.exercises.map(e => (e.id === exId ? swapInSession(e, next) : e)),
    } : prev);
    setLog(prev => {
      const exLog = prev[exId];
      return exLog ? { ...prev, [exId]: rowsForSwap(exLog, makeSet) } : prev;
    });
  };
  // What the open change would clear, said in its question.
  const changing = changingExId !== null ? workoutInfo?.exercises.find(e => e.id === changingExId) : undefined;
  const changingLog = changing ? log[changing.id] : undefined;
  const changeClears = changing && changingLog
    ? swapClears(changing.name, [...changingLog.warmup, ...changingLog.working], changingLog.notes)
    : "";

  // Removed, an exercise's card folds away first (startCollapse), then it goes.
  const [collapsingIds, setCollapsingIds] = useState<Set<string>>(new Set());
  const removeExercise = useCallback((exId: string) => {
    markShaped();
    // Focus mode stays on the exercise it's showing as one before it goes.
    const at = workoutInfoRef.current?.exercises.findIndex(e => e.id === exId) ?? -1;
    if (at >= 0) setFocusIndex(i => (at < i ? i - 1 : i));
    setWorkoutInfo(prev => prev ? { ...prev, exercises: cleanSupersets(prev.exercises.filter(e => e.id !== exId)) } : prev);
    setLog(prev => { const next = { ...prev }; delete next[exId]; return next; });
    setCollapsingIds(prev => { const next = new Set(prev); next.delete(exId); return next; });
  }, [markShaped]);
  const startCollapse = useCallback((exId: string) => setCollapsingIds(prev => new Set(prev).add(exId)), []);
  // Stable identities for MemoExerciseCard and the memoized exercise sheet
  // (inline closures at the render site would re-create per keystroke and
  // defeat the memo).
  // Re-order from an exercise's ··· pop-up: the reorder sheet's back opens
  // that pop-up again (backToSheet, below).
  const openReorder = useCallback(() => setReorderOpen(true), []);
  const toggleIsometricEx = useCallback((exId: string) => {
    markShaped();
    setIsometricExIds(prev => {
      const next = new Set(prev);
      if (next.has(exId)) next.delete(exId);
      else next.add(exId);
      return next;
    });
  }, [markShaped]);

  // The exercise sheet, from ··· on a card (components/ExerciseSheet.tsx): the
  // exercise it's open on. Its sets and the exercise itself change there; the
  // card only logs. The keyboard goes down first, or it would sit over the
  // sheet.
  const [sheetExId, setSheetExId] = useState<string | null>(null);
  const openExerciseSheet = useCallback((exId: string) => { Keyboard.dismiss(); setSheetExId(exId); }, []);
  const closeExerciseSheet = useCallback(() => setSheetExId(null), []);
  // The pop-up Change or Re-order was picked in, whose back (the picker's,
  // the reorder sheet's) opens it again (user request, 2026-12-23: "I want
  // back buttons to go back to the pop up for this exercise"); null when they
  // were opened some other way, and they have none.
  const [backToSheet, setBackToSheet] = useState<string | null>(null);
  // Opens the pop-up again on an exercise still on the page; false, and
  // nothing opens, for one gone since.
  const reopenSheet = useCallback((exId: string) => {
    if (!workoutInfo?.exercises.some(e => e.id === exId) || !log[exId]) return false;
    openExerciseSheet(exId);
    return true;
  }, [workoutInfo, log, openExerciseSheet]);
  // History holds the way back, and the pop-up opens again as the page is
  // come back to (hooks/useSheetReturn.ts).
  const sheetReturnParams = useSheetReturn(reopenSheet);
  // The screen's own handlers with the sheet's exercise bound in. Change,
  // History and Remove (and Move, openReorder) run once the sheet has closed.
  const sheetAddSet = useCallback((type: SetType | "drop") => {
    if (sheetExId) addSet(sheetExId, type);
  }, [sheetExId, addSet]);
  const sheetRemoveSet = useCallback((rowKey: string) => {
    if (sheetExId) removeSet(sheetExId, rowKey);
  }, [sheetExId, removeSet]);
  const sheetKindTap = useCallback((rowKey: string) => {
    if (sheetExId) tapSetKind(sheetExId, rowKey);
  }, [sheetExId, tapSetKind]);
  const sheetToggleHold = useCallback(() => {
    if (sheetExId) toggleIsometricEx(sheetExId);
  }, [sheetExId, toggleIsometricEx]);
  const sheetChange = useCallback(() => {
    if (sheetExId) { setChangingExId(sheetExId); setBackToSheet(sheetExId); }
  }, [sheetExId]);
  const sheetMove = useCallback(() => {
    setBackToSheet(sheetExId);
    openReorder();
  }, [sheetExId, openReorder]);
  const sheetRemove = useCallback(() => {
    if (sheetExId) startCollapse(sheetExId);
  }, [sheetExId, startCollapse]);
  const sheetHistory = useCallback(() => {
    const ex = workoutInfo?.exercises.find(e => e.id === sheetExId);
    if (ex) router.navigate({ pathname: "/exercise-history", params: { ...exercisePageParams(ex), ...sheetReturnParams(ex.id) } });
  }, [workoutInfo, sheetExId, router, sheetReturnParams]);
  // Supersets made here are today's session's alone, like a swap: the program
  // keeps its own (utils/supersets.ts; user request, 2026-11-15).
  const sheetSuperset = useCallback((key: string) => {
    if (!sheetExId) return;
    markShaped();
    setWorkoutInfo(prev => {
      if (!prev) return prev;
      const at = prev.exercises.findIndex(e => e.id === sheetExId);
      const pick = prev.exercises.findIndex(e => e.id === key);
      return at < 0 || pick < 0 ? prev : { ...prev, exercises: joinSuperset(prev.exercises, at, pick) };
    });
  }, [sheetExId, markShaped]);
  const sheetLeaveSuperset = useCallback(() => {
    if (!sheetExId) return;
    markShaped();
    setWorkoutInfo(prev => {
      if (!prev) return prev;
      const i = prev.exercises.findIndex(e => e.id === sheetExId);
      return i < 0 ? prev : { ...prev, exercises: leaveSuperset(prev.exercises, i) };
    });
  }, [sheetExId, markShaped]);
  const sheetSupersets = useMemo(() => {
    const list = workoutInfo?.exercises ?? [];
    return supersetChoicesFor(list, list.findIndex(e => e.id === sheetExId), e => e.id);
  }, [workoutInfo, sheetExId]);
  // Each card's place in its superset (the line joining them), and each
  // member's line in the reorder sheet.
  const supersetPlaceAt = useMemo(() => supersetPlaces(workoutInfo?.exercises ?? []), [workoutInfo]);
  const lockedSupersetPlaceAt = useMemo(() => supersetPlaces(lockedData?.exercises ?? []), [lockedData]);
  const reorderLines = useMemo(() => supersetLines(workoutInfo?.exercises ?? [], e => e.id), [workoutInfo]);
  const sheetExercise = sheetExId ? workoutInfo?.exercises.find(e => e.id === sheetExId) : undefined;
  const sheetLog = sheetExId ? log[sheetExId] : undefined;
  // Its sets in one list, as its card has them: the warm-ups, then the
  // working sets.
  const sheetSets = useMemo((): readonly SheetSet[] => (sheetLog ? [
    ...sheetLog.warmup.map(s => ({ ...s, type: "warmup" as const })),
    ...sheetLog.working.map(s => ({ ...s, type: "working" as const })),
  ] : NO_SETS), [sheetLog]);
  // What a tap on each of its sets' numbers does there (utils/setMarks.ts
  // tabKindTap), in the same order.
  const sheetKindTaps = useMemo(
    () => (sheetLog && sheetExId ? tabKindTapsOf(sheetLog, { drops: setLogging.drops, hold: isometricExIds.has(sheetExId) }) : NO_TAPS),
    [sheetLog, sheetExId, setLogging.drops, isometricExIds],
  );
  // Which of its working sets its program says to take to failure
  // (ProgramSet.failure, by kind and number: utils/setMarks.ts
  // programSetsForRows): the sheet's F on them.
  const sheetToFailure = useMemo(() => {
    if (!sheetExercise || !sheetLog) return NO_FAILURE;
    return programSetsForRows(normaliseSets(sheetExercise), sheetLog.working.map(s => ({ type: "working" as const, drop: s.drop })))
      .map(isFailureSet);
  }, [sheetExercise, sheetLog]);
  const sheetPosition = sheetExercise && workoutInfo
    ? `EXERCISE ${workoutInfo.exercises.indexOf(sheetExercise) + 1} OF ${workoutInfo.exercises.length}`
    : undefined;
  const reorderExercises = useCallback((exercises: Exercise[]) => {
    markShaped();
    setWorkoutInfo(prev => prev ? { ...prev, exercises } : prev);
  }, [markShaped]);

  // The program a custom workout can be added to today: the active one, once
  // it has started (utils/programRuns.ts takesSessionOn). Before a program set
  // to start later begins, Add to it isn't offered: a session from before its
  // start read as a finished run of it on Compare.
  const programTakingToday = activeProgram && takesSessionOn(activeProgram, effectiveToday) ? activeProgram : null;

  const beginCustomWorkout = ({ name, addToProgram, saved }: CustomStart) => {
    const adding = addToProgram && !!programTakingToday;
    setFreeWorkoutAddToProgram(adding);
    setIsFreeWorkout(true);
    // A new one starts with no exercises, the user adding their own. One from
    // a saved workout starts with a copy of its exercises (ids of the
    // session's own: utils/savedWorkouts.ts withFreshIds), each set row as it
    // was kept and empty, its holds marked; `savedId` is what Save Workout
    // asks about updating.
    const exercises: SessionExercise[] = saved ? withFreshIds(saved.exercises, `session_${Date.now()}`) : [];
    // A free workout only belongs to a program when the user opts to add it.
    setWorkoutInfo({ name, exercises, programId: adding ? programTakingToday.id : undefined, ...(saved ? { savedId: saved.id } : {}) });
    sessionDayRef.current = effectiveTodayRef.current;
    // Clean slate: nothing left over from a just-finished workout or a program
    // session being switched away from (a log, holds, notes, a draft, a clock
    // still going) carries into the fresh session.
    setLog(initLog(exercises));
    setIsometricExIds(new Set(exercises.filter(e => e.isIsometric).map(e => e.id)));
    leaveSession();
    // Begun, not started (sessionStarted): saved as shaped, kept here while
    // the day's pick is it, and gone with nothing saved if its day ends before
    // it starts (utils/customWorkout.ts).
    markShaped();
    writeCustomPick(name);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };
  // A custom workout begun from its sheet, new or a saved one, once the sheet
  // has slid away (components/CustomWorkoutSheet.tsx). Over a workout under
  // way it asks first, here and not on the way to the sheet (user request,
  // 2026-12-08; utils/sessionPrompts.ts): that workout goes with everything
  // logged in it. So it does over one not started with a note typed on an
  // exercise (utils/heldSession.ts dayPickOver). Cancel leaves it as it was.
  const startCustomWorkout = (start: CustomStart) => {
    if (!workoutInfo || !somethingToLose(sessionStarted, log)) {
      beginCustomWorkout(start);
      return;
    }
    void confirmWorkoutGoes("Start Custom Workout?", workoutInfo.name).then(go => {
      if (go) beginCustomWorkout(start);
    });
  };

  // ── A custom workout's + (user request, 2026-11-21; utils/customWorkout.ts) ──
  // Each runs once the sheet has slid away (components/WorkoutOptionsSheet.tsx).

  const customName = displayWorkoutName(workoutInfo?.name ?? CUSTOM_WORKOUT_NAME);
  /** Anything in it to lose: an exercise, or it's started. */
  const customHasContent = (workoutInfo?.exercises.length ?? 0) > 0 || sessionStarted;

  // Reset Workout: as it was begun, its name kept: every exercise, set and
  // note out, and its clock stopped.
  const resetCustomWorkout = () => {
    const running = isRunning || isPaused;
    Alert.alert(
      "Reset Workout",
      `Every exercise in "${customName}" is removed, with its sets and notes.${running ? " The timer stops." : ""}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset", style: "destructive",
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            endUpTo();
            stopTimer();
            setWorkoutInfo(prev => (prev ? { ...prev, exercises: [] } : prev));
            setLog({});
            setNotes("");
            setIsometricExIds(new Set());
            clearDraft();
            markShaped();
            if (workoutInfo) writeCustomPick(workoutInfo.name);
          },
        },
      ],
    );
  };

  // Delete Workout: gone as if it was never begun, its pick with it, and the
  // tab on what the day schedules (today's program day, or No Active Program).
  const deleteCustomWorkout = () => {
    const run = async () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      // The pick first: a custom one still there when the day is read again
      // brings it back, empty.
      const day = sessionDayRef.current ?? effectiveTodayRef.current;
      const pick = await getJSON<DayOverride | null>(WORKOUT_DAY_OVERRIDE_KEY, null);
      if (pick?.date === day) await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      dropSession();
    };
    if (!customHasContent) { void run(); return; }
    Alert.alert(
      "Delete Workout",
      `"${customName}" and everything in it is deleted. Nothing is saved.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => void run() },
      ],
    );
  };

  // Choose a Program, with none active: My Programs, where making one active
  // replaces this custom workout, asking first once it's started
  // (app/programs.tsx).
  const chooseProgram = () => router.navigate("/programs");

  // Save Workout (user request, 2026-11-21; utils/savedWorkouts.ts): its
  // exercises as they are now, each with the set rows it has (an exercise
  // with no log yet, its own), its holds, rest and supersets; nothing typed
  // or ticked. `savedId`: the saved workout it was started from, which Save
  // offers to update.
  const customSaveRequest = (): SaveRequest | null => {
    if (!workoutInfo || workoutInfo.exercises.length === 0) return null;
    const rows = new Map(workoutInfo.exercises.map(ex => {
      const exLog = log[ex.id];
      const own = normaliseSets(ex);
      return [ex.id, exLog
        // Its drop sets where they stand (utils/setMarks.ts).
        ? { warmup: exLog.warmup.length, working: exLog.working.length, drop: exLog.working.map(s => s.drop === true) }
        : { warmup: own.filter(s => s.type === "warmup").length, working: own.filter(s => s.type === "working").length, drop: own.filter(s => s.type === "working").map(s => s.drop === true) }];
    }));
    return {
      name: workoutInfo.name,
      exercises: savedExercises(workoutInfo.exercises, id => rows.get(id) ?? { warmup: 0, working: 0 }, isometricExIds),
      savedId: workoutInfo.savedId,
    };
  };
  // Saved: the session is now that saved workout's, so Save isn't offered
  // again till it changes (isSavedAsIs), and then asks to update it. It takes
  // the saved one's name: kept beside one of its name ("Arms 2", Keep Both),
  // the two read as different, so Save came back at once, and the session
  // would log as the other's.
  const noteCustomSaved = (saved: SavedWorkout) => {
    setWorkoutInfo(prev => (prev ? { ...prev, savedId: saved.id } : prev));
    if (workoutInfo && workoutInfo.name !== saved.name) nameCustomWorkout(saved.name);
  };

  // A custom workout on the tab, not yet finished: the + is its own.
  const customOptions: CustomWorkoutOptions | null = isFreeWorkout && workoutInfo && !todaysCompletedWorkout
    ? {
        name: workoutInfo.name,
        started: sessionStarted,
        hasContent: customHasContent,
        hasExercises: workoutInfo.exercises.length > 0,
        onRename: name => nameCustomWorkout(name),
        onReset: resetCustomWorkout,
        onDelete: deleteCustomWorkout,
        onChooseProgram: activeProgram ? undefined : chooseProgram,
        saveRequest: customSaveRequest,
        onSaved: noteCustomSaved,
      }
    : null;

  // A day picked on Change Workout Day, put on today (handleSelectDay).
  const applyPick = useCallback((day: ProgramDayRef, fromProgram?: SavedProgram) => {
    // A custom workout goes with the day it's on once another is set.
    setIsFreeWorkout(false);
    setFreeWorkoutAddToProgram(false);
    const src = fromProgram ?? activeProgram;
    // The ref already carries the exact slot — no `indexOf(name)`, which always
    // returned the first day of that name and so loaded the wrong exercises for
    // the second one.
    const exercises = withProgramIds(src?.workouts[workoutKey(day.index, day.label)] ?? []);
    // The workout being left goes whole. Edits made to it before it started
    // were for that day: the one picked starts in its program's order,
    // unshaped (utils/heldSession.ts). One under way, asked about first
    // (handleSelectDay), goes with its clock, its note and what was logged:
    // kept, they read as the day picked's own, started with nothing in it.
    leaveSession();
    setWorkoutInfo({ name: day.label, exercises, programId: src?.id, dayId: day.dayId, ...(day.dayId ? { plan: planOf(exercises) } : {}) });
    setLog(initLog(exercises));
    // Its holds marked as the program marks them, as a day built on load is.
    setIsometricExIds(new Set(exercises.filter(e => e.isIsometric).map(e => e.id)));
    sessionDayRef.current = effectiveTodayRef.current;
    // Record the source program AND slot so re-resolution (tab refocus /
    // relaunch) restores THIS day of THIS program.
    const override: DayOverride = {
      date: effectiveTodayRef.current,
      workoutName: day.label,
      programId: src?.id,
      dayId: day.dayId,
    };
    AsyncStorage.setItem(WORKOUT_DAY_OVERRIDE_KEY, JSON.stringify(override))
      .catch((e) => warnStorage("setItem", WORKOUT_DAY_OVERRIDE_KEY, e));
    // Changing your mind after marking today off has to undo the rest day too,
    // or the week strip and the reminders keep saying rest while this screen
    // shows a workout. A push, if one happened, deliberately stands: the cycle
    // moved, and that isn't what picking a day today is asking to reverse.
    if (activeProgram && isDateSkipped(activeProgram, effectiveTodayRef.current)) {
      // The pick just written replaces any a move carried to tomorrow.
      void clearRestDay(activeProgram.id, effectiveTodayRef.current, false);
    }
  }, [activeProgram, leaveSession]);

  // A day picked on Change Workout Day, put on today (handleSelectDay, below,
  // which asks first about a workout under way). A "Rest" selection clears the
  // workout so the rest screen shows; resolveWorkoutForDate maps the stored
  // "Rest" override back to null on reload.
  const putDayOnToday = useCallback((day: ProgramDayRef | "Rest", fromProgram?: SavedProgram) => {
    // A custom workout goes with the day it's on once another is set, not
    // before: Rest asks first, and a Cancel there left it as a workout of no
    // program, its own + gone.
    const leaveCustom = () => {
      setIsFreeWorkout(false);
      setFreeWorkoutAddToProgram(false);
    };
    if (day === "Rest") {
      const ymd = effectiveTodayRef.current;
      // Marking the date off (applyRestDay) is what makes today a rest day
      // everywhere (week strip, reminders, streak); clearing the screen shows it
      // here. A day already off only needs a pick made on it since replaced,
      // which is what the "Rest" override is for.
      const clearScreen = () => {
        leaveCustom();
        // The workout being let go goes whole: edits made before starting
        // were for it, and one under way takes its clock and its note too.
        leaveSession();
        setWorkoutInfo(null);
        setLog({});
      };
      // Nothing to ask about — no program to move, or the day is already off.
      if (!activeProgram || isDateSkipped(activeProgram, ymd)) {
        clearScreen();
        AsyncStorage.setItem(WORKOUT_DAY_OVERRIDE_KEY, JSON.stringify({ date: ymd, workoutName: "Rest" }))
          .catch((e) => warnStorage("setItem", WORKOUT_DAY_OVERRIDE_KEY, e));
        return;
      }
      // Ask FIRST and commit nothing until an answer comes back. Writing the
      // override up front meant cancelling left this screen on Rest while the
      // schedule everywhere else still had the workout — the two disagreed and
      // nothing put them back. Reload after, since a push moved the cycle and
      // this screen's copy of the program is a version behind.
      //
      // No "Rest" override after it: applyRestDay has already settled today's
      // pick (dropped it, or carried it to tomorrow with a move) and today now
      // resolves to nothing. There's one override slot, so writing Rest here
      // threw away a pick that had just moved to tomorrow.
      void applyRestDay(activeProgram.id, ymd, "ask").then(outcome => {
        if (!outcome) return;
        clearScreen();
        loadData(true);
      });
      return;
    }
    // Workouts missed since the last session (utils/missedWorkouts.ts; user
    // request, 2026-12-05): picking the first one asks whether it's being
    // caught up on, picking another whether the ones missed were rest days.
    // Asked first, and nothing written till it's answered (Cancel: nothing).
    const question = activeProgram && day.dayId
      ? missedPickQuestion(activeProgram, prevHistory, effectiveTodayRef.current, { programId: (fromProgram ?? activeProgram).id, dayId: day.dayId }, missedDismissal)
      : null;
    if (!question || !activeProgram) {
      applyPick(day, fromProgram);
      return;
    }
    const programId = activeProgram.id;
    void askMissedPick(question).then(async answer => {
      if (!answer) return;
      if (answer === "catchUp") {
        // Catch Up puts the day picked on today in the program's own days, so
        // no pick is written: the day is built again from them.
        setMissedBusy(true);
        await catchUpMissed(programId);
        setMissedBusy(false);
        // A workout under way goes whole, its clock and note with it, and the
        // day is read again (dropSession); before it started, only its edits.
        if (startedRef.current) {
          dropSession();
          return;
        }
        leaveCustom();
        clearDraft();
        loadData(true);
        return;
      }
      if (answer === "restDays") {
        setMissedBusy(true);
        const written = await makeMissedRestDays(programId);
        setMissedBusy(false);
        if (written) {
          setAllPrograms(written);
          setActiveProgram(written.find(p => p.status === "active") ?? null);
        }
      } else {
        // Just Today, Keep Them Missed: they stay missed, the card closed on them.
        const dismissal = { programId, from: question.run.from };
        setMissedDismissal(dismissal);
        void dismissMissed(dismissal);
      }
      applyPick(day, fromProgram);
    });
  }, [activeProgram, loadData, clearDraft, leaveSession, dropSession, applyPick, prevHistory, missedDismissal]);

  // Change Workout Day's pick (shared by the rest-day and active-workout
  // renders), once its sheet has slid away. A workout under way goes with
  // everything logged in it when another day is put on today, so it's asked
  // about as the day is picked, never on the way to the sheet (user request,
  // 2026-12-08; utils/sessionPrompts.ts), and ahead of the questions a pick
  // can bring (a rest day's, the workouts missed). One not started is asked
  // about too once a note is typed on an exercise. Nothing goes till the
  // change is made: Cancel here, or on one of those, leaves it as it was.
  const handleSelectDay = useCallback((day: ProgramDayRef | "Rest", fromProgram?: SavedProgram) => {
    const held = workoutInfoRef.current;
    const over = dayPickOver(
      held && {
        name: held.name, programId: held.programId, dayId: held.dayId, custom: customRef.current,
        logged: somethingToLose(startedRef.current, logRef.current),
        shaped: draftLockedRef.current,
      },
      day === "Rest" ? null : { name: day.label, programId: (fromProgram ?? activeProgram)?.id, dayId: day.dayId },
    );
    if (!held || over === "pick") {
      putDayOnToday(day, fromProgram);
      return;
    }
    // The day it's on already: nothing to change, and nothing to lose.
    if (over === "same") return;
    void confirmWorkoutGoes("Change Workout Day?", held.name).then(go => {
      if (go) putDayOnToday(day, fromProgram);
    });
  }, [activeProgram, putDayOnToday]);

  // The card for workouts missed since the last session (utils/missedWorkouts.ts
  // missedCard), drawn on a rest day and on a workout not yet started.
  const missed = useMemo(
    () => missedCard(activeProgram, prevHistory, effectiveToday, missedDismissal),
    [activeProgram, prevHistory, effectiveToday, missedDismissal],
  );
  // Catch Up: today is the first one missed, so the day is built again from
  // the program (an edit made before starting was for the workout it replaces).
  // With a note typed on one of its exercises, that's asked about first, as
  // on Change Workout Day.
  const missedCatchUp = useCallback(() => {
    if (!activeProgram) return;
    const programId = activeProgram.id;
    const held = workoutInfoRef.current;
    const asked = held && somethingToLose(startedRef.current, logRef.current) ? confirmWorkoutGoes("Catch Up?", held.name) : Promise.resolve(true);
    void asked.then(async go => {
      if (!go) return;
      setMissedBusy(true);
      await catchUpMissed(programId);
      setMissedBusy(false);
      if (!startedRef.current) clearDraft();
      loadData(true);
    });
  }, [activeProgram, clearDraft, loadData]);
  // Make Rest Days: today stays as it is, so the session here stays too.
  const missedRestDays = useCallback(() => {
    if (!activeProgram) return;
    setMissedBusy(true);
    void makeMissedRestDays(activeProgram.id).then(() => {
      setMissedBusy(false);
      loadData();
    });
  }, [activeProgram, loadData]);
  // The card's X: the days stay missed and the card goes for good, which
  // nothing undoes, so it's asked first (user request, 2026-12-23).
  const missedClose = useCallback(() => {
    if (!activeProgram || !missed) return;
    const dismissal = { programId: activeProgram.id, from: missed.run.from };
    void askKeepMissed(keepMissedQuestion(missed.run)).then(keep => {
      if (!keep) return;
      setMissedDismissal(dismissal);
      void dismissMissed(dismissal);
    });
  }, [activeProgram, missed]);

  const addExercise = (name: string, idOffset = 0, customId?: string) => {
    markShaped();
    const id = `session_${Date.now() + idOffset}`;
    const ex: Exercise = {
      id, name, ...(customId ? { customId } : {}),
      sets: Array.from({ length: 3 }, () => ({ type: "working" as const })),
    };
    setWorkoutInfo(prev => prev ? { ...prev, exercises: [...prev.exercises, ex] } : prev);
    setLog(prev => ({ ...prev, [id]: { warmup: [], working: [makeSet(), makeSet(), makeSet()], notes: "" } }));
    setAddingExercise(false);
  };

  const allDone = !!workoutInfo && workoutInfo.exercises.length > 0 &&
    workoutInfo.exercises.every((ex: Exercise) => {
      const exLog = log[ex.id];
      if (!exLog) return false;
      return [...exLog.warmup, ...exLog.working].every(s => s.done);
    });

  // The set that glows: the one the session is up to (utils/nextSet.ts), after
  // the set you ticked last, which is also the set a lock-screen tick marks.
  const nextSet = useMemo(
    () => (workoutInfo ? nextSetOf(workoutInfo.exercises.map(e => e.id), log, workoutInfo.exercises.map(e => e.supersetId)) : null),
    [workoutInfo, log],
  );

  // Build the in-memory CompletedWorkout from current state. Pure — no I/O.
  const buildCompletedWorkout = (): CompletedWorkout | null => {
    if (!workoutInfo) return null;
    const d = new Date();
    // Stamp the session's own training day, not the raw calendar date, so a
    // session finished in the small hours attributes to the day it belongs to
    // (and stays consistent with the schedule the user was shown). The day it
    // was built for, which a late night carried past it keeps
    // (utils/heldSession.ts): stamped with the day the tab had moved on to, it
    // was filed under the next day.
    const ds = sessionDayRef.current ?? effectiveTodayRef.current;
    const trimmedNotes = notes.trim();
    return {
      id: `workout_${Date.now()}`,
      date: ds,
      completedAt: d.toISOString(),
      workoutName: workoutInfo.name,
      // "" (not undefined) marks a definitive "no program" so the Progress page
      // never treats a free workout as a legacy record to attribute by name.
      programId: workoutInfo.programId ?? "",
      // The cycle slot this session was performed on. Absent for a free workout
      // (no slot to point at); Progress falls back to the name for those.
      dayId: workoutInfo.dayId,
      // What the program planned for the day, as the session was set up.
      ...(workoutInfo.plan ? { plan: workoutInfo.plan } : {}),
      // The saved workout a custom workout was begun from or saved as: what
      // ties it to that one however it's renamed (CompletedWorkout.savedId).
      ...(workoutInfo.savedId ? { savedId: workoutInfo.savedId } : {}),
      durationSeconds: elapsedSeconds,
      // sessionNotes always saves whatever text was written — opening, leaving
      // open, or ticking the notes card all persist it. It's only dropped when
      // the text is cleared (the card's open/closed state no longer gates this).
      sessionNotes: trimmedNotes ? notes : undefined,
      // Live log holds the user's typed display units → store canonical kg.
      // The same build a session left unfinished is filed with
      // (utils/unfinishedSession.ts).
      exercises: completedExercises(workoutInfo.exercises, log, isKg, isometricExIds),
    };
  };

  // Persist a completed workout to AsyncStorage with sequential awaits so
  // rapid back-to-back finishes (or any concurrent writer) can't interleave
  // the read→write pair and lose data (saveSessionToHistory, which also backs
  // it up and checks it for records, in turn with fileStaleDraft:
  // saveFinishedSession). Also refreshes the previous-sets and
  // note hints (prevHistory) from the newly-written history. A write that
  // fails is tried twice more before it's left to the draft (finalizeComplete).
  // True once the history has it.
  const persistCompletedWorkout = async (completed: CompletedWorkout): Promise<boolean> => {
    for (let attempt = 1; ; attempt++) {
      try {
        const newHistory = await saveFinishedSession(completed, isKg);
        // Keep prev-set suggestions correct for any same-session discard → restart.
        setPrevHistory(newHistory);
        return true;
      } catch (e) {
        warnStorage("persistCompletedWorkout", WORKOUT_HISTORY_KEY, e);
        if (attempt >= 3) return false;
        await new Promise(resolve => setTimeout(resolve, attempt * 1000));
      }
    }
  };

  // Commit a (time-adjusted) completed workout: flip to the locked view, persist
  // in the background, optionally attach a free workout to the active program,
  // then tear down the live session. Mirrors the old finish-alert "Done" path.
  const finalizeComplete = (completed: CompletedWorkout) => {
    // Show the locked completed view synchronously so the UI flips on the same
    // tick — persistence runs in the background.
    setTodaysCompletedWorkout(completed);
    setSummaryWorkout(completed);
    setSummarySave(isFreeWorkout ? customSaveRequest() : null);
    setSummaryFinished(undefined);
    const addTo = isFreeWorkout && freeWorkoutAddToProgram && activeProgram && workoutInfo
      ? { programId: activeProgram.id, name: workoutInfo.name }
      : null;
    // Before anything else is written, the session as it's finished takes the
    // draft's place (WorkoutDraft.finishing), in one write: the app closed or
    // a write failing before the history has it, it goes there from the draft
    // at the next launch or return to the app (fileStaleDraft), never lost and
    // never filed as unfinished. Nothing queued of the draft lands over it
    // (releaseDraft), and it goes once the history has the session, unless
    // the tab has saved or let go of a session since (draftWritesRef).
    releaseDraft();
    const finishing: WorkoutDraft = {
      date: completed.date,
      workoutInfo: workoutInfo ?? { name: completed.workoutName, exercises: [] },
      log,
      unitIsKg: logUnitRef.current,
      isometricExIds: Array.from(isometricExIds),
      notes,
      isFreeWorkout,
      freeWorkoutAddToProgram,
      finishing: completed,
    };
    const mark = ++draftWritesRef.current;
    // Whether it's there, for what's said if the history can't take it.
    const marked = AsyncStorage.setItem(WORKOUT_DRAFT_KEY, JSON.stringify(finishing))
      .then(() => true, (e) => { warnStorage("setItem", WORKOUT_DRAFT_KEY, e); return false; });
    // One after the other, each reading what the one before wrote (CLAUDE.md:
    // serialize read→write on shared keys), after any finish before it: the
    // session, the custom workout made one of the program's own, the draft
    // gone, then whether it was the program's last session, which ends it
    // (utils/programFinish.ts; user decision, 2026-11-05). Ended, the tab
    // reads the programs again: the completed view stays, drawn from the
    // session. Kept, so a save from the summary ties the session to its saved
    // workout only once it's written, and the tab reads the history again
    // only once it has it (loadData).
    //
    // A history that still won't take it after its three tries is said, with
    // a Try Again that runs this again (utils/saveFailed.ts), and whether the
    // draft holds it, still the tab's, for the next launch to save.
    const finishOff = async (): Promise<void> => {
      const saved = await persistCompletedWorkout(completed);
      if (saved && addTo) {
        await addExtraWorkout(addTo.programId, addTo.name)
          .catch((e) => warnStorage("addExtraWorkout", PROGRAMS_KEY, e));
      }
      if (saved && draftWritesRef.current === mark) {
        draftWritesRef.current += 1;
        await AsyncStorage.removeItem(WORKOUT_DRAFT_KEY)
          .catch((e) => warnStorage("removeItem", WORKOUT_DRAFT_KEY, e));
      }
      const ended = await completeIfFinished();
      setSummaryFinished(ended);
      if (ended) loadData();
      if (!saved) {
        const later = (await marked) && draftWritesRef.current === mark;
        sayNotSaved("this workout", {
          later,
          retry: () => { finishWriting.current = finishWriting.current.catch(() => {}).then(finishOff); },
        });
      }
    };
    const before = finishWriting.current;
    finishWriting.current = before.catch(() => {}).then(finishOff);
    if (isFreeWorkout) {
      // A finished custom workout shouldn't leave its name as a day-override —
      // otherwise the page could resurface that (now empty) custom day instead of
      // the program's scheduled workout. The completed view renders from history,
      // and the next custom workout starts fresh via startCustomWorkout.
      AsyncStorage.removeItem(WORKOUT_DAY_OVERRIDE_KEY).catch((e) => warnStorage("removeItem", WORKOUT_DAY_OVERRIDE_KEY, e));
    }
    // Stopping the workout's timer also ends a rest still counting ("Finish
    // Anyway" mid-rest), so it doesn't run on over the completed view: a rest
    // belongs to a workout (RestTimerContext).
    stopTimer();
    setIsFreeWorkout(false);
    setFreeWorkoutAddToProgram(false);
    // Tear down the live session so it's no longer counted as started (the
    // locked view renders from todaysCompletedWorkout, not from `log`).
    // Without this the leftover log keeps it started, which would stop
    // loadData from advancing to the next day after the date rolls over.
    setLog({});
    setNotes("");
    setIsometricExIds(new Set());
  };

  const handleFinish = () => {
    // The keyboard goes first. Its box puts the last word right only as the
    // keyboard leaves it, and a tap on this button goes straight through
    // (keyboardShouldPersistTaps) while the question and the times sheet
    // leave the keyboard up over them: the word as it was went into the
    // history, after the sheet. Down now, the word is right in the session
    // before the times are confirmed, and that's what Finish saves
    // (asConfirmed).
    Keyboard.dismiss();
    // Capture the session in memory (end = now, duration = live timer) and open
    // our completion sheet so the user can confirm / adjust the times.
    const doFinish = () => {
      const c = buildCompletedWorkout();
      if (!c) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setPendingComplete(c);
      setCompleteSheetOpen(true);
    };

    // A weight far past its best is asked about first (the typo guard,
    // checkWeightsThen), then sets left unticked.
    checkWeightsThen(() => {
      if (!allDone && workoutInfo) {
        // "Show Me" glides up to the first set still unticked (a skipped set
        // waits here: see utils/nextSet.ts), to tick or fill in. Pressing
        // Complete Workout again after fixing it moves on to the next.
        const { exercises } = workoutInfo;
        const target = firstUntickedTargetOf(exercises, log);
        Alert.alert(
          "Incomplete Sets",
          incompleteSetsMessage(exercises, log),
          [
            { text: "Show Me", style: "cancel", onPress: () => { if (target) showTarget(target, exercises, true); } },
            { text: "Finish Anyway", onPress: doFinish },
          ]
        );
      } else {
        doFinish();
      }
    });
  };

  // The bin. The workout bar's discard on another page, so the two can't
  // differ (answered by the discardCount effect: a custom workout keeps its
  // name and exercises). This one had its own, which left the session note
  // behind, still a session under way: its lock-screen card stayed up.
  const handleDiscard = () => {
    Alert.alert("Discard Workout", "All progress will be lost. Are you sure?", [
      { text: "Keep Going", style: "cancel" },
      {
        text: "Discard", style: "destructive",
        onPress: () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          // Its clock, and with it a running rest (RestTimerContext).
          discardWorkout();
        },
      },
    ]);
  };

  const handleDiscardCompleted = () => {
    Alert.alert(
      "Discard Workout",
      "Today's logged workout will be deleted. You can start fresh.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete & Redo", style: "destructive",
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            const target = todaysCompletedWorkout;
            const targetId = target?.id;
            // Clean up workout_dates for the deleted session's own day, not for
            // "now" — they can differ for a late-night session.
            const targetDate = target?.date ?? effectiveTodayRef.current;
            // Serialize the read→write pairs with sequential awaits (the contract
            // for mutating shared keys — mirrors persistCompletedWorkout and the
            // workout-detail delete). The UI teardown below stays synchronous so
            // the view flips instantly while this commits in the background.
            void (async () => {
              try {
                // After Finish's own write of it, still going if it was just
                // finished: read before it, the delete missed the session
                // and the write then brought it back.
                await finishWriting.current.catch(() => {});
                // Recorded first, so the delete reaches the account's other
                // phone and no merge brings it back (utils/syncLocal.ts).
                if (target) await noteDeleted("workouts", [target]);
                // In its turn with every other change to the lists.
                const updated = await inTurn(async () => {
                  const history = await readList<CompletedWorkout>(WORKOUT_HISTORY_KEY);
                  const kept = history.filter(w => w.id !== targetId);
                  await writeList(WORKOUT_HISTORY_KEY, kept);
                  if (!kept.some(w => w.date === targetDate)) {
                    const dates = await readList<string>(WORKOUT_DATES_KEY);
                    await writeList(WORKOUT_DATES_KEY, dates.filter(d => d !== targetDate));
                  }
                  return kept;
                });
                // Rebuild prev-set suggestions from the post-delete history so the
                // fresh log doesn't keep surfacing the deleted session's numbers as
                // "previous" (persistCompletedWorkout had set them on finish).
                setPrevHistory(updated);
                scheduleCloudPush();
                // The program's last session, which ended it: picked back up,
                // or there'd be nothing to redo it in ("No Active Program").
                if (target) await reopenIfUnfinished(target);
                // The redo starts from the program, in its own order, like any
                // new session: a reorder or swap made in the deleted one was
                // that session's. Once the delete is written, or the reload
                // would find the session still there and show it again.
                loadData(true);
              } catch (e) {
                warnStorage("handleDiscardCompleted", WORKOUT_HISTORY_KEY, e);
              }
            })();
            setTodaysCompletedWorkout(null);
            // What it did is nobody's last time from the same moment: till the
            // delete was written, its own notes and numbers came up as
            // Previous on the fresh cards.
            setPrevHistory(h => h.filter(w => w.id !== targetId));
            if (workoutInfo) setLog(initLog(workoutInfo.exercises));
            stopTimer();
            clearDraft();
          },
        },
      ]
    );
  };

  // Previous-set suggestions derive from history + the CURRENT day, so an
  // exercise programmed on two days (e.g. Lateral Raise on Push and on Arms)
  // suggests that day's last numbers, never the other day's newer ones. The
  // slot id carries that further: two days that merely share a name keep their
  // own numbers too. Only a lift the day has never had reads its last time
  // anywhere else, and its card says where (prevFromById).
  // Deriving (rather than storing the built map) keeps it correct when the day
  // changes mid-screen — change-day override, free workout, day rollover.
  // (prevHistory itself is declared up top, before loadData sets it.)
  // Resolved against the day's OWN program (change-day can pick a day from a
  // non-active one), which is what decides whether this day absorbs sessions
  // that recorded no dayId.
  const prevDayScope = useMemo(() => {
    if (!workoutInfo) return undefined;
    const src = workoutInfo.programId
      ? allPrograms.find(p => p.id === workoutInfo.programId) ?? null
      : null;
    return prevDayScopeFor(workoutInfo, src);
  }, [workoutInfo, allPrograms]);
  // Last time's sets and note for each card, day-scoped. A program exercise is
  // found by its place in the program, so two of the same exercise in one day
  // each keep their own: see buildPrevSetsLookup / buildPrevNoteLookup.
  const prevSetsOf = useMemo(
    () => buildPrevSetsLookup(prevHistory, undefined, prevDayScope),
    [prevHistory, prevDayScope],
  );
  const prevNoteOf = useMemo(
    () => buildPrevNoteLookup(prevHistory, undefined, prevDayScope),
    [prevHistory, prevDayScope],
  );
  // Where each card's Previous came from when the day had none of the lift
  // (user request, 2026-11-25): "Previous from Upper Lower" under its name for
  // the numbers, and its note's "Previous:" names its own only when that's
  // somewhere else again. Names, so the memoized cards keep their props.
  const prevFromById = useMemo(() => {
    const out: Record<string, { sets?: string; note?: string }> = {};
    if (!workoutInfo) return out;
    const nameOf = (from: PrevSource) => prevFromName(from, allPrograms, workoutInfo);
    for (const ex of workoutInfo.exercises) {
      const sets = prevSetsOf(ex)?.from;
      const note = prevNoteOf(ex)?.from;
      if (!sets && !note) continue;
      out[ex.id] = {
        ...(sets ? { sets: nameOf(sets) } : {}),
        ...(note && note.id !== sets?.id ? { note: nameOf(note) } : {}),
      };
    }
    return out;
  }, [workoutInfo, prevSetsOf, prevNoteOf, allPrograms]);
  // And last time's session note: the Previous Session Notes card at the page's top,
  // and the Session Notes card's "Previous:" (components/ExerciseNotesField).
  const prevSessionNote = useMemo(
    () => buildPrevSessionNote(prevHistory, undefined, prevDayScope),
    [prevHistory, prevDayScope],
  );
  const sessionLast = useLastNote(notes, setNotes, prevSessionNote, !todaysCompletedWorkout);
  // "Added to your Session Notes", with Undo, once the Previous Session Notes card's
  // Reuse is tapped: the box it went into is out of sight. Its key starts
  // each one afresh.
  const [noteAdded, setNoteAdded] = useState<number | null>(null);
  // What that same last session did with each of today's exercises: one line
  // under the name of each card it moved, swapped or skipped ("Last session:
  // done 1st"), by session exercise id (utils/exerciseChanges.ts). Read against
  // the plan today's session was set up from, so a day changed in the builder
  // since says nothing until it's been done once as it is now. One object per
  // card, rebuilt only when the session or history changes, never on typing.
  const changeCueById = useMemo(() => {
    const out: Record<string, LastTimeCue> = {};
    if (!workoutInfo || !prevDayScope) return out;
    const last = lastSessionOfDay(prevHistory, undefined, prevDayScope);
    const src = workoutInfo.programId ? allPrograms.find(p => p.id === workoutInfo.programId) : undefined;
    const cues = lastTimeCues(last, workoutInfo.plan ?? planForDay(src, workoutInfo.dayId));
    for (const ex of workoutInfo.exercises) {
      const cue = ex.programExerciseId ? cues[ex.programExerciseId] : undefined;
      if (cue) out[ex.id] = cue;
    }
    return out;
  }, [workoutInfo, prevDayScope, prevHistory, allPrograms]);
  // What THIS session has done to its plan so far, read the way its Journal
  // page will read it once it's finished (utils/exerciseChanges.ts): "Planned
  // 2nd" on a card moved out of order, "Instead of Bench Press" on a swap,
  // "Added" on one added here (user request, 2026-10-22). It takes a card's
  // line over from "Last session". No Skipped rows while it's under way: a
  // removed exercise is gone by choice, and the finished session shows where it
  // was. Rebuilt only when the session's exercises change, never on typing.
  const sessionCueById = useMemo(() => {
    const out: Record<string, SessionCue> = {};
    const changes = workoutInfo ? sessionChanges(workoutInfo) : null;
    if (!workoutInfo || !changes) return out;
    workoutInfo.exercises.forEach((ex, i) => {
      const cue = changes.cues[i];
      if (cue) out[ex.id] = cue;
    });
    return out;
  }, [workoutInfo]);
  // The heaviest each exercise has been lifted before this workout
  // (utils/achievements.ts), and the row on each card wearing the PR trophy
  // by its number: one per exercise, the most reps at the session's heaviest
  // new weight (prTrophySets; user decision, 2026-12-12). Worked out across
  // every card at once, since an exercise can be on two, from the weights as
  // Finish will save them. One row index per card (warm-ups first, as it draws
  // them), so a card re-renders only when its own trophy moves.
  const bestLifts = useMemo(() => bestLiftsBefore(prevHistory), [prevHistory]);
  const prRowById = useMemo(() => {
    const exercises = workoutInfo?.exercises ?? [];
    const asSet = (type: "warmup" | "working") => (s: SetLog) =>
      ({ type, done: s.done, reps: s.reps, weightKg: loggedKg(parseWeightToKg(s.weight, isKg)) });
    const worn = prTrophySets(
      exercises.map(ex => ({
        identity: exerciseIdentity(ex),
        sets: [...(log[ex.id]?.warmup ?? []).map(asSet("warmup")), ...(log[ex.id]?.working ?? []).map(asSet("working"))],
      })),
      identity => bestLifts.get(identity),
    );
    const out: Record<string, number> = {};
    exercises.forEach((ex, i) => {
      const row = worn[i].indexOf(true);
      if (row >= 0) out[ex.id] = row;
    });
    return out;
  }, [workoutInfo, log, bestLifts, isKg]);
  // The rep PR medal's rows the same way (utils/repPrs.ts; user request,
  // 2026-11-14): one per exercise, more reps than ever at a weight done
  // before, a hold's seconds apart from reps.
  const repBests = useMemo(() => repBestsBefore(prevHistory), [prevHistory]);
  const repRowById = useMemo(() => {
    const exercises = workoutInfo?.exercises ?? [];
    // A drop set never wears the medal (utils/repPrs.ts), live as saved.
    const asSet = (type: "warmup" | "working") => (s: SetLog) =>
      ({ type, done: s.done, reps: s.reps, weightKg: loggedKg(parseWeightToKg(s.weight, isKg)), ...(s.drop ? { drop: true } : {}) });
    const worn = repPrSets(
      exercises.map(ex => ({
        identity: exerciseIdentity(ex),
        hold: isometricExIds.has(ex.id),
        sets: [...(log[ex.id]?.warmup ?? []).map(asSet("warmup")), ...(log[ex.id]?.working ?? []).map(asSet("working"))],
      })),
      repBests,
    );
    const out: Record<string, number> = {};
    exercises.forEach((ex, i) => {
      const row = worn[i].indexOf(true);
      if (row >= 0) out[ex.id] = row;
    });
    return out;
  }, [workoutInfo, log, repBests, isometricExIds, isKg]);

  // The typo guard (utils/weightCheck.ts; user request, 2026-11-26): a weight
  // far past the exercise's best (the PR trophy's, above) is asked about
  // before it's logged. "Yes" keeps the weight on the set (okKg), so it isn't
  // asked about again, here or at Finish.
  const confirmWeights = useCallback((sets: readonly { exId: string; flatIdx: number; kg: number }[]) => {
    setLog(prev => {
      const next = { ...prev };
      for (const { exId, flatIdx, kg } of sets) {
        const exLog = next[exId];
        if (!exLog) continue;
        const type = flatIdx < exLog.warmup.length ? "warmup" : "working";
        const idx = type === "warmup" ? flatIdx : flatIdx - exLog.warmup.length;
        const rows = [...exLog[type]];
        if (!rows[idx]) continue;
        rows[idx] = { ...rows[idx], okKg: kg };
        next[exId] = { ...exLog, [type]: rows };
      }
      return next;
    });
  }, []);
  // Before a tick (the card's checkbox, the timer's): `weight` as the set is
  // about to be ticked, last time's filled in included.
  const checkTick = useCallback((exId: string, type: SetType, idx: number, weight: string, tick: () => void, fix: () => void) => {
    const exercises = workoutInfo?.exercises ?? [];
    const ex = exercises.find(e => e.id === exId);
    if (!ex) { tick(); return; }
    const identity = exerciseIdentity(ex);
    const confirmed = confirmedKgOf(checkedExercisesOf(exercises, logRef.current, isKg), identity);
    const check = weightCheckOf(loggedKg(parseWeightToKg(weight, isKg)), bestLifts.get(identity), isAssistedIdentity(identity), confirmed);
    if (!check) { tick(); return; }
    askWeightCheck(ex.name, check, isKg, {
      onFix: fix,
      onConfirm: () => {
        const exLog = logRef.current[exId];
        confirmWeights([{ exId, flatIdx: flatIndexOf(exLog?.warmup.length ?? 0, type, idx), kg: check.kg }]);
        tick();
      },
    });
  }, [workoutInfo, isKg, bestLifts, confirmWeights]);
  // Before the session is saved (Complete Workout, "Forgot to finish your
  // workout?"): every ticked set still asking, the lock screen's ticks
  // included, since nothing could ask there. "Show Me" goes to the first.
  const checkWeightsThen = (then: () => void) => {
    const exercises = workoutInfo?.exercises ?? [];
    const flagged = setsToCheck(checkedExercisesOf(exercises, logRef.current, isKg), identity => bestLifts.get(identity));
    if (flagged.length === 0) { then(); return; }
    askWeightChecks(flagged.map(f => ({ name: exercises[f.exIndex].name, check: f.check })), isKg, {
      fixLabel: "Show Me",
      onFix: () => showTarget(cardTargetOf(exercises, flagged[0].exIndex), exercises, true),
      onConfirm: () => {
        confirmWeights(flagged.map(f => ({ exId: exercises[f.exIndex].id, flatIdx: f.setIndex, kg: f.check.kg })));
        then();
      },
    });
  };
  // Today's FINISHED session's PR marks, from the kg it saved, against the
  // sessions before it (prSetsOfWorkout and repPrSetsOfWorkout, as its Journal
  // page reads them): per card, in the card's row order, warm-ups first.
  const lockedPrMarks = useMemo(() => {
    if (!todaysCompletedWorkout) return null;
    const trophies = prSetsOfWorkout(todaysCompletedWorkout, prevHistory);
    const medals = repPrSetsOfWorkout(todaysCompletedWorkout, prevHistory);
    return todaysCompletedWorkout.exercises.map((ex, i) => {
      const markOf = (j: number): PrMark =>
        trophies[i][j] ? "weight" : medals[i][j] ? (ex.isIsometric ? "hold" : "reps") : null;
      const warm = ex.sets.flatMap((s, j) => (s.type === "warmup" ? [markOf(j)] : []));
      const work = ex.sets.flatMap((s, j) => (s.type === "working" ? [markOf(j)] : []));
      return [...warm, ...work];
    });
  }, [todaysCompletedWorkout, prevHistory]);
  // And what those marks stand for, on its Achievements card under Edit
  // Workout, as on its Journal page (user request, 2026-12-23: a medal on a
  // set said nothing of why): its PRs and milestone, and every rep PR with
  // when the best it beat was last done, read against the same sessions.
  const lockedEarned = useMemo(
    () => (todaysCompletedWorkout ? achievementsForWorkout(todaysCompletedWorkout, prevHistory) : []),
    [todaysCompletedWorkout, prevHistory],
  );
  const lockedRepPrs = useMemo(
    () => (todaysCompletedWorkout ? repPrRowsOfWorkout(todaysCompletedWorkout, prevHistory) : []),
    [todaysCompletedWorkout, prevHistory],
  );
  // And its "Previous" column: what the cards read while the session ran, the
  // day's last session before it (utils/workout.ts finishedSessionPrev), in
  // the unit on screen, with where it came from when that was another day. It
  // went blank once the workout was finished (user report, 2026-11-06).
  // Index-aligned with lockedData's cards.
  const lockedPrev = useMemo(() => {
    if (!todaysCompletedWorkout) return null;
    const src = todaysCompletedWorkout.programId
      ? allPrograms.find(p => p.id === todaysCompletedWorkout.programId) ?? null
      : null;
    const day = { programId: todaysCompletedWorkout.programId, name: todaysCompletedWorkout.workoutName };
    return finishedSessionPrev(todaysCompletedWorkout, prevHistory, src).map(p => ({
      hints: p.hints.map(h => formatPrevHint(h, isKg)),
      from: p.from ? prevFromName(p.from, allPrograms, day) : undefined,
    }));
  }, [todaysCompletedWorkout, prevHistory, allPrograms, isKg]);
  // Each card's rows by kind, warm-ups first (rowTypesOf), which last time's
  // sets are lined up with. Kept by what it reads, as one string: typing
  // changes no row, so the hints below aren't rebuilt as you type.
  const rowTypesKey = useMemo(
    () => JSON.stringify(Object.fromEntries(Object.entries(log).map(([id, l]) => [id, rowTypesOf(l)]))),
    [log],
  );
  // Pre-formatted "prev" hint strings per session exercise, by its id, one per
  // row: a warm-up row shows last time's warm-up and a working row its working
  // set of that number (prevHintsForRows). The card's placeholders and
  // checkbox copy, and the Live Activity, all read this one map. Memoized so
  // each card's `prevSets` prop keeps its identity across keystrokes (a fresh
  // .map() per render would re-render every MemoExerciseCard every
  // character); it only rebuilds when the session's exercises change (a swap,
  // add, remove or reorder) or a card's sets do (one added, removed or turned
  // into the other kind), never on typing.
  const prevHintsById = useMemo(() => {
    const rows = JSON.parse(rowTypesKey) as Record<string, SetType[]>;
    const out: Record<string, string[]> = {};
    for (const ex of workoutInfo?.exercises ?? []) {
      const sets = prevSetsOf(ex);
      if (sets) out[ex.id] = prevHintsForRows(sets, rows[ex.id] ?? []).map(p => formatPrevHint(p, isKg));
    }
    return out;
  }, [workoutInfo, prevSetsOf, isKg, rowTypesKey]);
  const [kbHeight, setKbHeight] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const nextFnRef = useRef<(() => void) | null>(null);
  const prevFnRef = useRef<(() => void) | null>(null);
  // The set whose weight box has the focus, for the plates key (null: some
  // other box).
  const [plateFocus, setPlateFocus] = useState<PlateTarget | null>(null);
  const handleInputFocus = useCallback((fn: (() => void) | null, prevFn: (() => void) | null = null, plates?: PlateTarget) => {
    nextFnRef.current = fn;
    prevFnRef.current = prevFn;
    setHasNext(fn !== null);
    setHasPrev(prevFn !== null);
    setPlateFocus(plates ?? null);
  }, []);

  // The field being typed into ends clear of the keyboard and what floats on
  // it (hooks/useFieldAboveKeyboard.ts): the keyboard's tools, and while a
  // rest runs the rest timer riding above them, with focus mode's ‹ › on top
  // of it. It used to be scrolled clear only during a rest, so with none
  // running, notes low on the page stayed behind the keyboard (user report,
  // 2026-10-13). Only a field in the list, which the cards report as it
  // focuses: the session notes card lifts itself (notesLift), and a sheet's
  // field isn't in this list at all.
  const listFieldFocused = useFieldAboveKeyboard(
    scrollRef,
    kbHeight,
    restBannerActive
      ? ABOVE_REST_ON_KEYBOARD + (focusMode ? FOCUS_NAV_BTN + BAR_STACK_GAP : 0)
      : ABOVE_KEYBOARD_TOOLS,
  );
  const handleListFieldFocus = useCallback((fn: (() => void) | null, prevFn: (() => void) | null, plates?: PlateTarget) => {
    handleInputFocus(fn, prevFn, plates);
    listFieldFocused();
  }, [handleInputFocus, listFieldFocused]);

  // ── The plate calculator (utils/plates.ts; user request, 2026-11-26) ──────
  // A plate-loaded lift (a barbell, EZ bar, Smith machine or trap bar, a
  // plate-loaded machine, a custom exercise loaded with plates), and any other
  // switched on in its sheet (··· on its card), gets the plates key on the
  // keyboard tools while one of its weight boxes is typed in, and the plates
  // line under the set it is up to. Both open the Plate Calculator on that
  // set. Its sheet turns it off too, and Settings turns it off for all of them.
  const plateUnit = isKg ? "kg" as const : "lb" as const;
  // Each lift that has it: what it's loaded on, which sides, and who it is
  // (exerciseIdentity), which its own bar and what's been picked for it are
  // kept by (utils/plates.ts plateLiftFor).
  const plateLiftById = useMemo(() => {
    const out: Record<string, PlateLift> = {};
    for (const ex of workoutInfo?.exercises ?? []) {
      const plated = plateLiftFor(ex, customExercises, plateSetup.picks);
      if (plated.on) out[ex.id] = plated;
    }
    return out;
  }, [workoutInfo, customExercises, plateSetup.picks]);
  // Each set as its plates are counted (utils/plates.ts PlateRow), warm-ups
  // first as the card draws them: ticked and when (where the lift is up to),
  // its weight as typed, else for one not yet ticked what its tick fills in
  // (last time's), and the program's weight for it as the card's placeholder
  // reads it, when it's in the calculator's unit (a prescription is never
  // converted).
  const plateRowsOf = useCallback((exId: string, log: WorkoutLog): PlateRow[] => {
    const l = log[exId];
    if (!l) return [];
    const hints = prevHintsById[exId];
    const ex = workoutInfo?.exercises.find(e => e.id === exId);
    const shapes = [
      ...l.warmup.map(s => ({ s, type: "warmup" as const })),
      ...l.working.map(s => ({ s, type: "working" as const })),
    ];
    const plan = ex ? programSetsForRows(normaliseSets(ex), shapes.map(({ s, type }) => ({ type, drop: s.drop }))) : [];
    return shapes.map(({ s, type }, i) => {
      const p = plan[i];
      const prescribed = p?.weightKg ? prescribedWeight(p.weightKg, p.weightUnit, isKg) : null;
      return {
        done: s.done, doneAt: s.doneAt, untickedAt: s.untickedAt,
        weight: s.done || s.weight.trim() ? s.weight : prevFillFor(s, hints?.[i])?.weight ?? "",
        kind: kindOf({ type, drop: s.drop }),
        planned: prescribed && prescribed.unit === plateUnit ? typedWeight(prescribed.text) : null,
      };
    });
  }, [prevHintsById, workoutInfo, isKg, plateUnit]);
  // Each card's line, kept by what it shows so a card redraws only when its
  // line changes, never on a keystroke elsewhere.
  const plateLineKey = useMemo(() => {
    if (!plateCalcOn) return "{}";
    const out: Record<string, PlateLineInfo | null> = {};
    for (const [exId, { kind, lift, sides }] of Object.entries(plateLiftById)) {
      out[exId] = plateLineFor(plateRowsOf(exId, log), kind, plateSetup[plateUnit], lift, sides);
    }
    return JSON.stringify(out);
  }, [plateCalcOn, plateLiftById, plateRowsOf, log, plateSetup, plateUnit]);
  const plateLineById = useMemo(() => JSON.parse(plateLineKey) as Record<string, PlateLineInfo | null>, [plateLineKey]);
  // A card's line: null with none to show just now, or with the calculator
  // switched off in its sheet, so the line it had closes; absent on a lift
  // that never had one.
  const plateLineOf = (ex: Exercise): PlateLineInfo | null | undefined => {
    if (!plateCalcOn) return undefined;
    if (plateLiftById[ex.id]) return plateLineById[ex.id] ?? null;
    return plateSetup.picks[exerciseIdentity(ex)]?.on === false ? null : undefined;
  };

  // The sheet, on one set: what it opens on is kept apart from whether it's
  // open, so it keeps its content while it slides away.
  const [plateSheetOpen, setPlateSheetOpen] = useState(false);
  const [plateSheetFor, setPlateSheetFor] = useState<(PlateTarget & { kind: PlateKind; lift: string; weight: number | null; name: string; setLabel: string }) | null>(null);
  const openPlates = useCallback((target: PlateTarget) => {
    const exercises = workoutInfo?.exercises ?? [];
    const ex = exercises.find(e => e.id === target.exId);
    const plated = plateLiftById[target.exId];
    const exLog = logRef.current[target.exId];
    if (!ex || !plated || !exLog) return;
    const { kind, lift } = plated;
    const flatIdx = flatIndexOf(exLog.warmup.length, target.type, target.idx);
    const rows = plateRowsOf(target.exId, logRef.current);
    // Its set's number as the card shows it: W for a warm-up.
    const setLabel = target.type === "warmup" ? "Warm-up" : `Set ${target.idx + 1}`;
    setPlateSheetFor({
      ...target, kind, lift, name: ex.name, setLabel,
      // What it has, else last time's, the program's or the set above's: never
      // the bar to count up from when there's a weight to start on. The
      // plates line's weight too (plateLineFor), so the two agree.
      weight: plateStartWeight(rows, flatIdx, rows[flatIdx]?.planned ?? null),
    });
    setPlateSheetOpen(true);
  }, [workoutInfo, plateLiftById, plateRowsOf, setPlateSheetFor, setPlateSheetOpen]);
  // Its lift as it stands, so a pick of its sides there shows at once, and the
  // plates already on it, counted on those sides.
  const plateSheetLift = plateSheetFor ? plateLiftById[plateSheetFor.exId] : undefined;
  const plateSheetSides = plateSheetLift?.sides ?? 2;
  const plateSheetFrom = useMemo(
    () => plateSheetOpen && plateSheetFor
      ? sideOnBar(plateRowsOf(plateSheetFor.exId, log), plateSheetFor.kind, plateSetup[plateUnit], plateSheetFor.lift, plateSheetSides)
      : undefined,
    [plateSheetOpen, plateSheetFor, plateSheetSides, plateRowsOf, log, plateSetup, plateUnit],
  );
  const openPlatesAt = useCallback((exId: string, flatIdx: number) => {
    const exLog = logRef.current[exId];
    if (!exLog) return;
    const warm = flatIdx < exLog.warmup.length;
    openPlates({ exId, type: warm ? "warmup" : "working", idx: warm ? flatIdx : flatIdx - exLog.warmup.length });
  }, [openPlates]);
  // The plates key: the keyboard goes down, the sheet comes up.
  const openPlatesFromKeyboard = () => {
    if (!plateFocus) return;
    Keyboard.dismiss();
    openPlates(plateFocus);
  };
  const changePlateSetup = useCallback((next: PlateSetup) => {
    setPlateSetup(next);
    savePlateSetup(next).catch((e) => warnStorage("setItem", PLATE_SETUP_KEY, e));
  }, []);
  // What's picked for one lift, in the calculator (its sides) or its exercise
  // sheet (its switch and its sides): kept for it from here on.
  const pickPlates = useCallback((lift: string, pick: LiftPick) => {
    changePlateSetup(withPick(plateSetup, lift, pick));
  }, [plateSetup, changePlateSetup]);
  const plateSheetPickSides = useCallback((sides: PlateSides) => {
    if (plateSheetFor) pickPlates(plateSheetFor.lift, { sides });
  }, [plateSheetFor, pickPlates]);
  // The exercise sheet's Plate Calculator switch, on any exercise but an
  // assisted one: its weight is help, with no plates to load. One that already
  // has it (a custom exercise made both) keeps its switch.
  const sheetPlates = useMemo(() => {
    if (!plateCalcOn || !sheetExercise) return null;
    const plated = plateLiftFor(sheetExercise, customExercises, plateSetup.picks);
    const has = plated.on || plateSetup.picks[plated.lift]?.on !== undefined;
    return has || !isAssistedIdentity(plated.lift) ? plated : null;
  }, [plateCalcOn, sheetExercise, customExercises, plateSetup.picks]);
  const sheetTogglePlates = useCallback((on: boolean) => {
    if (sheetPlates) pickPlates(sheetPlates.lift, { on });
  }, [sheetPlates, pickPlates]);
  const sheetPickSides = useCallback((sides: PlateSides) => {
    if (sheetPlates) pickPlates(sheetPlates.lift, { sides });
  }, [sheetPlates, pickPlates]);
  const showPlatesKey = plateCalcOn && !!plateFocus && !!plateLiftById[plateFocus.exId];

  // Add Drop Set in the sheet (utils/setMarks.ts dropSetFits): Settings' Drop
  // Sets on, on any exercise but a timed hold (user pick, 2026-11-27: it
  // waited for a weight, so a new lift had none to find).
  const sheetDropFits = (() => {
    if (!sheetExercise || !sheetLog) return false;
    // Settings' Drop Sets alone (user decision, 2026-11-27: a program's own
    // drop sets used to turn it on for the exercise; they still open as drop
    // sets, setting on or off).
    if (!setLogging.drops) return false;
    return dropSetFits({ hold: isometricExIds.has(sheetExercise.id) });
  })();

  // ── Lock-screen Live Activity ─────────────────────────────────────────────
  // Once today's session has STARTED (shaping it beforehand isn't starting it),
  // project it onto the iOS lock screen / Dynamic Island (dev and
  // production builds only — silently inert in Expo Go). Lock-screen ticks and
  // rest changes made while the app was backgrounded replay into the log and
  // timers on foreground via the two appliers below.
  const sessionActiveForActivity = !!workoutInfo && !todaysCompletedWorkout && sessionStarted;

  const liveActivityPayload = useMemo(() => {
    if (!workoutInfo || todaysCompletedWorkout) return null;
    return buildLiveActivityPayload({
      workoutName: workoutInfo.name,
      exercises: workoutInfo.exercises.map(e => ({
        id: e.id, name: e.name, restSeconds: e.restSeconds, isHold: isometricExIds.has(e.id), supersetId: e.supersetId,
      })),
      log,
      // Exactly the prevSets lookup ExerciseCard feeds its checkboxes.
      prevHintsFor: exId => prevHintsById[exId] ?? EMPTY_PREV,
      isKg,
      isDark,
      timerStartMs: startEpochMs,
      pausedElapsedSec: isPaused ? elapsedSeconds : 0,
      restEndsAt,
      restTotalSec: restTotal,
    });
  }, [workoutInfo, todaysCompletedWorkout, log, isometricExIds, prevHintsById, isKg, isDark, startEpochMs, isPaused, elapsedSeconds, restEndsAt, restTotal]);

  const applyLockScreenTicks = useCallback((actions: LiveActivityTickAction[]) => {
    // Each tick does what the card's checkbox does, last time's numbers filling
    // an empty set (utils/liveActivity.ts).
    // Each working set ticked there comes back still to rate, its chips open
    // (the lock screen has none; user request, 2026-11-27).
    setLog(prev => {
      if (actions.length === 0) return prev;
      return logWithLockScreenTicks(prev, actions, exId => prevHintsById[exId], asksEffort);
    });
    // In-app ticks start the workout timer; anchor to when the first
    // lock-screen tick actually happened, not to this reconciliation moment.
    if (actions.length > 0 && !isRunning && !isPaused) startTimerAt(actions[0].ts);
  }, [isRunning, isPaused, startTimerAt, prevHintsById, asksEffort]);

  const applyLockScreenRest = useCallback((endMs: number) => {
    if (endMs > Date.now() + 1000) {
      startRestTimer(Math.max(1, Math.round((endMs - Date.now()) / 1000)));
    } else {
      dismissRestTimer();
    }
  }, [startRestTimer, dismissRestTimer]);

  useWorkoutLiveActivity({
    enabled: liveActivityEnabled,
    ready: draftRestored,
    active: sessionActiveForActivity,
    payload: sessionActiveForActivity ? liveActivityPayload : null,
    restEndsAt,
    onRemoteTicks: applyLockScreenTicks,
    onRemoteRest: applyLockScreenRest,
  });

  // The set the session is up to, for the timer's card and the workout bar's
  // "Up next": the lock screen card's next set, the head of the same queue
  // (none on a rest day or once today's workout is finished, where there's no
  // payload). Kept by what it reads, since the payload is rebuilt every second.
  const timerUpNextKey = useMemo(
    () => JSON.stringify(upNextFrom(liveActivityPayload?.queue[0], workoutInfo?.exercises.map(e => e.id) ?? [], isKg ? "kg" : "lbs")),
    [liveActivityPayload, workoutInfo, isKg],
  );
  const timerUpNext = useMemo(() => JSON.parse(timerUpNextKey) as UpNext | null, [timerUpNextKey]);
  const allSetsDone = !!liveActivityPayload && liveActivityPayload.queue.length === 0 && liveActivityPayload.totalCount > 0;
  // The workout bar shows it during a rest, which only a started session has.
  useEffect(() => {
    publishUpNext(sessionActiveForActivity ? timerUpNext : null);
  }, [timerUpNext, sessionActiveForActivity]);
  useEffect(() => () => publishUpNext(null), []);

  // The timer's tick does what the set's own checkbox does: each empty box takes
  // last time's number at its row (prevFillFor), then it's ticked, which
  // starts the workout's clock and the exercise's rest (toggleDone).
  const tickUpNext = useCallback(() => {
    if (!timerUpNext) return;
    const { exId, setType, setIdx } = timerUpNext;
    const exLog = logRef.current[exId];
    const set = exLog?.[setType]?.[setIdx];
    if (!exLog || !set || set.done) return;
    const fill = prevFillFor(set, prevHintsById[exId]?.[flatIndexOf(exLog.warmup.length, setType, setIdx)]);
    const tick = () => {
      if (fill) {
        updateSet(exId, setType, setIdx, "weight", fill.weight);
        updateSet(exId, setType, setIdx, "reps", fill.reps);
      }
      toggleDone(exId, setType, setIdx);
    };
    // The typo guard, as the checkbox asks it; "Fix It" closes the timer on
    // the set's card, where its weight is typed.
    checkTick(exId, setType, setIdx, fill?.weight ?? set.weight, tick, () => {
      const exercises = workoutInfo?.exercises ?? [];
      const exIndex = exercises.findIndex(e => e.id === exId);
      closeTimerThen(() => { if (exIndex >= 0) showTarget(cardTargetOf(exercises, exIndex), exercises, true); });
    });
  }, [timerUpNext, prevHintsById, updateSet, toggleDone, checkTick, workoutInfo, closeTimerThen, showTarget]);

  // The timer's card shows that exercise's picture (your own photo of it, or
  // one its program carries, where it's a custom one), and a tap on it opens its
  // page, as its name does on its card here. The timer is a modal over this
  // page, so it goes first; what it counts keeps going.
  const timerExercise = timerUpNext ? workoutInfo?.exercises.find(e => e.id === timerUpNext.exId) : undefined;
  const timerPicture = useMemo(() => {
    const own = timerExercise && exerciseIdByName(timerExercise.name);
    return {
      exerciseId: own ?? "",
      photo: timerExercise && !own
        ? customFor(timerExercise, knownCustomExercises(customExercises, carriedIn({ session: [timerExercise] })))?.imageUri
        : undefined,
    };
  }, [timerExercise, customExercises]);
  const openTimerExercise = () => {
    // A second tap as the timer slides away: the first is on its way.
    if (!timerExercise || afterTimerClosedRef.current) return;
    closeTimerThen(() => router.navigate({ pathname: "/exercise-summary", params: exerciseSummaryParams(timerExercise) }));
  };

  // Open the floating notes card and focus the input, from Add Session Notes
  // in the +'s menu (whose row makes the tap's haptic). The note text always
  // persists in `notes` state (it saves on Finish), so opening/closing never
  // discards anything — closing just dismisses the card.
  const openNotes = () => {
    setShowNotes(true);
    // Focused as soon as the box is there: the keyboard rising is what opens
    // the card (notesCardStyle), so it should start straight away.
    setTimeout(() => sessionNotesInputRef.current?.focus(), 0);
  };
  // Closing puts the keyboard away with it. Whatever was tapped makes the
  // tap's haptic: the card's Save (a glass button, which makes its own), or
  // the dimmed page around the card.
  const closeNotes = () => {
    Keyboard.dismiss();
    setShowNotes(false);
  };
  // The rest timer pops up straight above the tab bar here
  // (constants/floatingBars.ts), right where this page pins its own buttons:
  // focus mode's ‹ › (Complete Workout on the last exercise), list mode's +.
  // Under it they couldn't be pressed until the rest was over.
  // While a rest runs they stand on it instead, rising and settling with it,
  // and the list's end gets the same room so it still scrolls clear of them.
  const focusNavLift = Math.max(0, aboveRest - focusNavBottom);
  const clusterLift = Math.max(0, aboveRest - listClusterBottom);
  const pinnedLift = restBannerActive ? (focusMode ? focusNavLift : clusterLift) : 0;
  const restShown = useSharedValue(restBannerActive ? 1 : 0);
  useEffect(() => {
    restShown.value = restBannerActive
      ? withSpring(1, { damping: 32, stiffness: 280, overshootClamping: true })
      : withTiming(0, { duration: 250 });
  }, [restBannerActive, restShown]);
  // Focus mode's ‹ › stand on the rest timer wherever it is: above the tab
  // bar, or riding the keyboard's tools with the keyboard up, where they follow
  // the keyboard frame by frame as the rest timer does. With no rest they keep
  // their place, which the keyboard covers.
  //
  // With the tab bar tucked away (`away`, 0 to 1, hooks/useTabBarCollapse.ts)
  // they come down into the row with the round button left in its place, the
  // rest timer above the row, so there's nothing to stand on. The bar comes
  // back as the keyboard rises, so what's above the keyboard is as it was.
  const { height: keyboardAnim, progress: keyboardProgress } = useReanimatedKeyboardAnimation();
  const focusNavStyle = useAnimatedStyle(() => {
    const away = tabBarCollapse.value;
    const onRest = Math.max(aboveRest, -keyboardAnim.value + ABOVE_REST_ON_KEYBOARD);
    const lift = Math.max(0, onRest - focusNavBottom) * restShown.value;
    return { transform: [{ translateY: FOCUS_NAV_DROP * away - lift * (1 - away) }] };
  });
  // The notes card's place, worked out every frame from the keyboard as it
  // moves (user report, 2026-11-21: the card came up in two stages). It rests
  // over the + (list mode's stands on the rest timer while one runs), and
  // with the keyboard up sits above the keyboard's tools, where its Save key
  // is (user report, 2026-12-08: 12 above the keyboard, the key at the right
  // covered the card's corner and what was typed under it), or above the rest
  // timer riding those tools. It was lifted by a timed slide begun once the
  // keyboard had said how tall it would be, a beat after it started to rise,
  // so the card grew out of the + and then jumped up after the keyboard.
  const notesRestBottom = safeBottom + 162;
  const notesRestLift = focusMode ? 0 : clusterLift;
  // List mode's + comes down with the tab bar tucked away, and the card
  // rests that much lower over it.
  const notesRestDrop = focusMode ? 0 : CLUSTER_DROP;
  // How far open the card is: its own clock, or while it opens with the
  // keyboard rising under it, the keyboard's own progress, so the card comes
  // out of the + and up onto the keyboard as one motion with it (user
  // report, 2026-11-21: on a clock of its own, it had all but opened before the
  // keyboard started, then went up after it: "it opens once and then expands").
  const notesCardStyle = useAnimatedStyle(() => {
    const v = Math.max(notesAnim.value, notesFollowKb.value * keyboardProgress.value);
    const rest = restShown.value;
    const away = tabBarCollapse.value;
    const resting = notesRestBottom + notesRestLift * rest * (1 - away) - notesRestDrop * away;
    const onKeyboard = -keyboardAnim.value + ABOVE_KEYBOARD_TOOLS + (ABOVE_REST_ON_KEYBOARD - ABOVE_KEYBOARD_TOOLS) * rest;
    const lift = Math.max(resting, onKeyboard) - notesRestBottom;
    return {
      opacity: Math.min(1, v * 1.6),
      transform: [
        { translateY: -lift + (1 - v) * 48 },
        { scale: 0.3 + v * 0.7 },
      ],
    };
  });
  const notesBackdropStyle = useAnimatedStyle(() => ({
    opacity: Math.max(notesAnim.value, notesFollowKb.value * keyboardProgress.value) * 0.5,
  }));
  // Once the keyboard is all the way up, the card stays open on its own clock,
  // so it doesn't fold away if the keyboard goes while the card is still open.
  useAnimatedReaction(
    () => keyboardProgress.value,
    p => {
      if (p >= 0.99 && notesFollowKb.value === 1) {
        notesAnim.value = 1;
        notesFollowKb.value = 0;
      }
    },
  );
  // The keyboard's tools ride on the keyboard the same way, coming up and going
  // down with it, faded in and out over the first and last quarter of its way.
  const kbToolsStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, keyboardProgress.value * 4),
    transform: [{ translateY: keyboardAnim.value }],
  }));
  // List mode's + stands on the rest timer while one runs, and with the tab
  // bar tucked away comes straight down to the bottom right, the rest timer
  // above it. (A rest day's +, too.)
  const clusterStyle = useAnimatedStyle(() => {
    const away = tabBarCollapse.value;
    return { transform: [{ translateY: CLUSTER_DROP * away - clusterLift * restShown.value * (1 - away) }] };
  });
  // The menu stands on the +. Down in that row, a rest timer sits straight
  // above the +, right where the menu opens, and is drawn over the page: there
  // the menu stands on the rest instead (constants/floatingBars.ts). List
  // mode's alone: focus mode's + is in the page, above both.
  const menuOverRest = focusMode ? 0 : restAboveCollapsedRow(WORKOUT_PLUS_BTN);
  const menuRoomStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -menuOverRest * restShown.value * tabBarCollapse.value }],
  }));

  // Cap the notes input so the card never grows past ~3/4 of the screen — and,
  // while the keyboard is up (the card is lifted to sit above its tools), never
  // past the top safe area. Its title is at the top of the card, so an
  // uncapped card pushes it off-screen on long notes. A bounded multiline
  // TextInput scrolls its overflow natively.
  // 74 = card padding (16×2) + header row (32) + header margin (10).
  // With the keyboard up the card sits above the keyboard's tools (its Save
  // key, which covered the card's corner from 12 above the keyboard), or above
  // the rest timer while one runs, which rides above those tools
  // (constants/floatingBars.ts): under it, the note being typed was hidden.
  // With it down, list mode's card opens out of (and closes into) the +,
  // which stands on the rest timer while one runs.
  const notesLift = kbHeight > 0 ? kbHeight + (restBannerActive ? ABOVE_REST_ON_KEYBOARD : ABOVE_KEYBOARD_TOOLS) : 0;
  const notesCardBottom = Math.max(safeBottom + 162 + (focusMode ? 0 : pinnedLift), notesLift);
  const notesInputMaxH = Math.max(
    72,
    Math.min(winH * 0.78, winH - notesCardBottom - insets.top - 8) - 74,
  );
  // (get() / set() rather than .value here: the React Compiler reads a
  // `.value =` in an effect as changing something React holds.)
  useEffect(() => {
    if (showNotes) {
      // Opening with the keyboard down: the card follows the keyboard up
      // (notesCardStyle). With it already up (from a set's field), or with none
      // coming (a hardware keyboard), it opens on its own: decelerating as it
      // grows out (ease-out).
      if (keyboardProgress.get() > 0.01) {
        notesFollowKb.set(0);
        notesAnim.set(withTiming(1, NOTES_OPEN));
        return;
      }
      notesFollowKb.set(1);
      const noKeyboard = setTimeout(() => {
        if (keyboardProgress.get() >= 0.01) return;
        notesFollowKb.set(0);
        notesAnim.set(withTiming(1, NOTES_OPEN));
      }, 200);
      return () => clearTimeout(noKeyboard);
    }
    // Close: from wherever it's got to, accelerating as it gets sucked back
    // into the + (ease-in), the keyboard going down under it.
    notesAnim.set(Math.max(notesAnim.get(), notesFollowKb.get() * keyboardProgress.get()));
    notesFollowKb.set(0);
    notesAnim.set(withTiming(0, { duration: 240, easing: ReEasing.in(ReEasing.cubic) }));
  }, [showNotes, notesAnim, notesFollowKb, keyboardProgress]);
  // Mounted as it opens (set during render, not in an effect a frame later),
  // and kept 300ms past closing for its animation.
  if (showNotes && !notesMounted) setNotesMounted(true);
  useEffect(() => {
    if (showNotes) return;
    const id = setTimeout(() => setNotesMounted(false), 300);
    return () => clearTimeout(id);
  }, [showNotes]);
  // The card is there: open, or on its way out. Its Save stands on the
  // keyboard for as long (components/NotesSaveKey.tsx), in the place of the
  // keyboard's down key, which isn't drawn meanwhile.
  const notesCardThere = notesMounted && !todaysCompletedWorkout && !!workoutInfo;

  // The + at the bottom right, and the menu it opens (user request,
  // 2026-12-08; components/WorkoutPlusMenu.tsx, Log Workout's too). One button
  // for the three that were here and in the top bar: Workout Options (the +
  // beside Start), the session notes button and the green + for an exercise.
  // All three lines with a workout under way as well: Workout Options went
  // from a program's workout once it had started, and now asks before it
  // replaces one (handleSelectDay, startCustomWorkout).
  //
  // Rendered in-scroll below the card in focus mode, and pinned above the nav
  // bar in list mode (see the two call sites), the same in both. At the right
  // since the tab bar, tucked away, leaves its button at the bottom left, and
  // at the page's edge, where the session notes card that grows out of it has
  // its corner. While its menu's open the page doesn't scroll and the top bar
  // and ‹ › let taps through to the layer that shuts it.
  const clusterShown = !todaysCompletedWorkout && !!workoutInfo;
  // Shut with what it stands on: the workout gone or finished, the timer
  // opened over it. Set in render, as state following state is.
  if (menuOpen && (!clusterShown || showTimerModal)) setMenuOpen(false);
  const menuOptions: MenuOption[] = [
    { key: "options", label: "Workout Options", onPress: () => setWorkoutSheet("options") },
    { key: "notes", label: "+ Session Notes", spoken: "Add session notes", onPress: openNotes },
    { key: "exercise", label: "+ Exercise", spoken: "Add an exercise", onPress: () => setAddingExercise(true) },
  ];
  const renderActionCluster = () => (
    <WorkoutPlusMenu
      open={menuOpen}
      onOpenChange={setMenuOpen}
      options={menuOptions}
      // The Add Exercises bubble, only while the workout has no exercises yet.
      hint={(workoutInfo?.exercises.length ?? 0) === 0}
      roomStyle={menuRoomStyle}
    >
      <TourMark id="workout.plus" />
    </WorkoutPlusMenu>
  );
  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", e => setKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardWillHide", () => {
      setKbHeight(0); setHasNext(false); setHasPrev(false); nextFnRef.current = null; prevFnRef.current = null;
      setPlateFocus(null);
    });
    return () => { show.remove(); hide.remove(); };
  }, []);
  // Load persisted view mode preference once.
  useEffect(() => {
    AsyncStorage.getItem(WORKOUT_VIEW_MODE_KEY)
      .then(v => { if (v === "focus") setFocusModeState(true); })
      .catch((e) => warnStorage("getItem", WORKOUT_VIEW_MODE_KEY, e));
  }, []);

  // Back to the first exercise (but not the persisted view mode) when the
  // workout changes; otherwise kept inside the list when exercises go (the one
  // shown removed). Set during render, so it lands with the change rather than
  // in an effect a frame later, and only one of the two per render: a clamp
  // read off the old index would undo the reset. The "where you're up to"
  // effect below still runs after, so on the render a draft lands in, its
  // index is the one that sticks.
  const [focusFor, setFocusFor] = useState(workoutInfo?.name);
  if (workoutInfo?.name !== focusFor) {
    setFocusFor(workoutInfo?.name);
    if (focusIndex !== 0) setFocusIndex(0);
  } else {
    const exCount = workoutInfo?.exercises.length ?? 0;
    const inList = exCount === 0 ? 0 : Math.min(focusIndex, exCount - 1);
    if (inList !== focusIndex) setFocusIndex(inList);
  }

  // Rename Workout on a custom workout: the name alone, its exercises, sets,
  // notes and clock as they were (user request, 2026-11-21). The same
  // workout, so focus mode stays on the exercise it's on. Also a save's name
  // taken (noteCustomSaved).
  function nameCustomWorkout(name: string) {
    setWorkoutInfo(prev => (prev ? { ...prev, name } : prev));
    setFocusFor(name);
    writeCustomPick(name);
  }

  // The step focus mode shows: the block holding the exercise it's on, a
  // superset whole (utils/supersets.ts blocksOf).
  const focusBlock = useMemo(() => {
    const list = workoutInfo?.exercises ?? [];
    const idx = Math.min(focusIndex, Math.max(0, list.length - 1));
    return blocksOf(list).find(b => b.includes(idx)) ?? [idx];
  }, [workoutInfo, focusIndex]);
  // Removed with no card on the page to fold away: focus mode shows one step at
  // a time, and the reorder sheet removes any exercise (or it moved on part-way
  // through the fold). Nothing said it had folded, so it stayed in the workout,
  // counted and saved by Finish, till its turn came round and it vanished. It
  // goes at once. Only one of this workout's: an id left from another is no
  // edit to this one (a program's exercises keep their ids week to week).
  const removedUnseen = focusMode
    ? [...collapsingIds].find(id => workoutInfo?.exercises.some(e => e.id === id) && !focusBlock.some(k => workoutInfo.exercises[k]?.id === id))
    : undefined;
  useEffect(() => {
    if (removedUnseen !== undefined) removeExercise(removedUnseen);
  }, [removedUnseen, removeExercise]);
  // Focus Mode switched in Workout Options, part-way through a workout too
  // (user request, 2026-12-08: "go to focus mode mid workout ... going to and
  // from that"). On, it opens on the exercise the session is up to (see "Where
  // you're up to"), the first with nothing ticked: it used to open on the
  // first whatever was done. Off, the list comes back on the exercise it was
  // showing, once its cards have laid out (aimAtUpTo).
  const toggleFocusMode = (on: boolean) => {
    const exercises = workoutInfo?.exercises ?? [];
    endUpTo();
    setFocusMode(on);
    if (on) {
      setFocusIndex(upToFocusIndex(upToTargetOf(exercises, log), exercises));
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } else if (exercises.length > 0) {
      upToRef.current = { target: cardTargetOf(exercises, focusBlock[0] ?? 0), animated: false };
    }
  };
  // In the row the pinned buttons make with the tab bar tucked away
  // (focusNavStyle), ‹ › go to its right end, as list mode's + is,
  // and on the last exercise ‹ and Complete Workout start clear of the round
  // button at the row's left. One style holding both, each 0 when it's the
  // other's: a view that swaps one animated style for another keeps what the
  // first one last set.
  const focusOnLast = (focusBlock[focusBlock.length - 1] ?? 0) >= (workoutInfo?.exercises.length ?? 0) - 1;
  const focusPairAside = (winW - BAR_INSET_X * 2 - (FOCUS_NAV_BTN * 2 + FOCUS_NAV_GAP)) / 2;
  const focusRowStyle = useAnimatedStyle(() => {
    const away = tabBarCollapse.value;
    return {
      marginLeft: focusOnLast ? COLLAPSED_ROW_END * away : 0,
      transform: [{ translateX: focusOnLast ? 0 : focusPairAside * away }],
    };
  });

  // A restored session in focus mode opens on the exercise it's up to (see
  // "Where you're up to"). An effect, after the reset above (which happens in
  // render), so on the render the draft lands in, this index is the one that
  // sticks.
  useEffect(() => {
    const aim = upToRef.current;
    if (!focusMode || !aim || !workoutInfo) return;
    setFocusIndex(upToFocusIndex(aim.target, workoutInfo.exercises));
    endUpTo();
  }, [focusMode, workoutInfo, endUpTo]);

  // The in-progress bar over the other screens (components/WorkoutActiveBar.tsx)
  // opens this tab with a new `upTo` on every tap. It rides on the navigation,
  // so a tap whose navigation never lands (the builder's Unsaved Changes, then
  // Cancel) can't jump the page on some later visit.
  const { upTo, finish, timer, custom } = useLocalSearchParams<{ upTo?: string; finish?: string; timer?: string; custom?: string }>();
  // A tap on a rest, the pop-up here or the workout bar on another page
  // (hooks/useOpenWorkoutTimer.ts), opens the timer with a new `timer`.
  const takenTimerRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!timer || timer === takenTimerRef.current) return;
    takenTimerRef.current = timer;
    setShowTimerModal(true);
  }, [timer]);
  // Start a Workout on the last sign-up step (app/account-created.tsx) opens
  // this tab with a new `custom`: the custom workout's sheet, a new account's
  // No Active Program page's one action. Not over a day already logged. State
  // following the param, so set in render, never in an effect.
  const [takenCustom, setTakenCustom] = useState<string | undefined>(undefined);
  if (custom && custom !== takenCustom) {
    setTakenCustom(custom);
    if (!todaysCompletedWorkout) setWorkoutSheet("custom");
  }
  const takenUpToRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!upTo || upTo === takenUpToRef.current) return;
    takenUpToRef.current = upTo;
    if (!workoutInfo || todaysCompletedWorkout) return;
    const { exercises } = workoutInfo;
    const target = upToTargetOf(exercises, logRef.current);
    // A frame on, once the tab is on screen, so the glide is seen.
    requestAnimationFrame(() => showTarget(target, exercises, true));
  }, [upTo, workoutInfo, todaysCompletedWorkout, showTarget]);

  // "Forgot to finish your workout?" (components/UnfinishedWorkoutWatcher.tsx)
  // opens this tab with a new `finish`: the Complete Workout sheet, ending at
  // the last thing logged rather than now, so the time away isn't counted as
  // training. Waits for the session to be here (a launch restores it first).
  const takenFinishRef = useRef<string | undefined>(undefined);
  // The sheet, from the session as it stands (kept current after each render).
  const finishAtLastLoggedRef = useRef<() => void>(() => {});
  const checkWeightsRef = useRef<(then: () => void) => void>(then => then());
  useEffect(() => {
    checkWeightsRef.current = checkWeightsThen;
    finishAtLastLoggedRef.current = () => {
      const c = buildCompletedWorkout();
      if (!c) return;
      const clock = isRunning
        ? { startMs: startEpochMs, pausedMs: null }
        : { startMs: null, pausedMs: isPaused ? elapsedSeconds * 1000 : null };
      const span = sessionSpan({ log, savedAt: lastActivityRef.current ?? undefined }, clock);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setPendingComplete(span ? {
        ...c,
        completedAt: span.end.toISOString(),
        durationSeconds: Math.round((span.end.getTime() - span.start.getTime()) / 1000),
      } : c);
      setCompleteSheetOpen(true);
    };
  });
  useEffect(() => {
    if (!finish || finish === takenFinishRef.current) return;
    if (!draftRestored || !workoutInfo || todaysCompletedWorkout) return;
    takenFinishRef.current = finish;
    // The typo guard first, as Complete Workout asks it.
    closeTimerThen(() => checkWeightsRef.current(() => finishAtLastLoggedRef.current()));
  }, [finish, draftRestored, workoutInfo, todaysCompletedWorkout, closeTimerThen]);

  // Workout Options with everything it goes on to, the same on a rest day as on
  // a workout; and Custom Workout by itself, on the pages with no options to
  // offer.
  const workoutOptionsSheet = (
    <WorkoutOptionsSheet
      open={workoutSheet}
      onClose={closeWorkoutSheet}
      changeDay={activeProgram ? {
        program: activeProgram,
        programs: allPrograms,
        name: workoutInfo?.name ?? "Rest",
        dayId: workoutInfo?.dayId,
        onPick: handleSelectDay,
      } : null}
      custom={customOptions}
      program={programTakingToday}
      onStart={startCustomWorkout}
      focusMode={focusMode}
      onToggleFocusMode={toggleFocusMode}
      history={prevHistory}
      today={effectiveToday}
    />
  );
  const customWorkoutSheet = (
    <CustomWorkoutSheet
      visible={workoutSheet === "custom"}
      onClose={closeWorkoutSheet}
      program={programTakingToday}
      history={prevHistory}
      today={effectiveToday}
      onStart={startCustomWorkout}
    />
  );

  // ─── No active program ──────────────────────────────────────────────────────
  // Skip this empty state when today's workout is already logged (e.g. a custom
  // workout with no program): the completed/locked view in the main return must
  // win so "View Today's Workout" shows the finished session, not this screen.
  if (!activeProgram && !isFreeWorkout && !todaysCompletedWorkout) {
    return (
      <FadeScreen style={{ backgroundColor: t.bg }}>
        <View style={[styles.emptyWrap, { paddingTop: insets.top + 60 }]}>
          <NeuCard dark={isDark} radius={40} style={styles.emptyIconCard}>
            <View style={styles.emptyIconInner}><DumbbellIcon size={34} color={t.ts} /></View>
          </NeuCard>
          <Text style={[styles.emptyTitle, { color: t.tp }]}>No Active Program</Text>
          <Text style={[styles.emptySub, { color: t.ts }]}>
            Start a custom workout to log exercises without a program.
          </Text>
          {/* Same pill as the paused screen's pair, but green — it's the only
              action here, so it's the primary one. */}
          <GlassButton brand pill grow size={PILL_H_SM} onPress={() => setWorkoutSheet("custom")} style={{ marginTop: 8 }} contentStyle={styles.pausedPrimaryContent} accessibilityLabel="Start a custom workout">
            <DumbbellIcon size={17} color={ON_FILL} />
            <Text style={[styles.pausedSecondaryText, { color: ON_FILL }]}>Custom Workout</Text>
          </GlassButton>
        </View>

        {customWorkoutSheet}
      </FadeScreen>
    );
  }

  // ─── Paused program ─────────────────────────────────────────────────────────
  // A held program resolves no workout, so without this it would fall through to
  // the Rest Day screen and look like an ordinary rest day. Sits above that
  // branch and below the completed-workout check, so a session logged before the
  // pause still shows its summary.
  if (activeProgram?.pausedAt && !workoutInfo && !todaysCompletedWorkout && !isFreeWorkout) {
    return (
      <FadeScreen style={{ backgroundColor: t.bg }}>
        <View style={[styles.emptyWrap, { paddingTop: insets.top + 60 }]}>
          <NeuCard dark={isDark} radius={40} style={styles.emptyIconCard}>
            <View style={styles.emptyIconInner}>
              <Ionicons name="pause" size={34} color={PAUSED_ORANGE} />
            </View>
          </NeuCard>
          <Text style={[styles.emptyTitle, { color: t.tp }]}>Program Paused</Text>
          <Text style={[styles.emptySub, { color: t.ts }]}>
            {`"${activeProgram.name}" is on hold, so nothing is scheduled and the weeks aren't counting. Resume it whenever you're ready.`}
          </Text>
          {/* Resumes and stays here, re-resolving today from the resumed
              program so the day picked at the prompt is what this screen shows
              next (a workout, or the Rest Day screen if that day rests). It used
              to jump to My Programs, which took you away from the workout you'd
              just chosen. Goes through the same resumeWithPrompt as the actions
              sheet there, so the day choice is offered identically from both
              entry points. */}
          <GlassButton
            brand
            pill
            grow
            size={PILL_H_SM}
            onPress={async () => {
              const updated = await resumeWithPrompt(activeProgram.id);
              // Cancelled at the prompt: nothing was written, so nothing to
              // reload. Otherwise force it: this screen only renders with no
              // workout loaded, so there's no live session to protect.
              if (updated) loadData(true);
            }}
            style={{ marginTop: 8 }}
            contentStyle={styles.pausedPrimaryContent}
            accessibilityLabel="Resume program"
          >
            <Ionicons name="play" size={16} color={ON_FILL} />
            <Text style={[styles.pausedSecondaryText, { color: ON_FILL }]}>Resume Program</Text>
          </GlassButton>
          {/* Clear glass under Resume's green (user request, 2026-12-23; it
              was the white control pill, which it stays below iOS 26). */}
          <GlassButton
            clear
            pill
            grow
            size={PILL_H_SM}
            onPress={() => setWorkoutSheet("custom")}
            style={{ marginTop: 12 }}
            contentStyle={styles.pausedPrimaryContent}
            solidStyle={styles.pausedSecondaryShadow}
            accessibilityLabel="Start a custom workout"
          >
            <DumbbellIcon size={17} color={t.tp} />
            <Text style={[styles.pausedSecondaryText, { color: t.tp }]}>Custom Workout</Text>
          </GlassButton>
        </View>

        {customWorkoutSheet}
      </FadeScreen>
    );
  }

  // ─── Rest day ───────────────────────────────────────────────────────────────
  // A logged workout for the effective day takes precedence over the rest-day
  // screen even when there's no scheduled template (workoutInfo is null) — the
  // main return renders the locked summary from todaysCompletedWorkout.
  if (!workoutInfo && !todaysCompletedWorkout) {
    return (
      <FadeScreen style={{ backgroundColor: t.bg }}>
        <View style={[styles.emptyWrap, { paddingTop: insets.top + 60 }]}>
          <NeuCard dark={isDark} radius={40} style={styles.emptyIconCard}>
            <View style={styles.emptyIconInner}>
              <Ionicons name="moon-outline" size={34} color={t.ts} />
            </View>
          </NeuCard>
          <Text style={[styles.emptyTitle, { color: t.tp }]}>Rest Day</Text>
          <Text style={[styles.emptySub, { color: t.ts }]}>
            {/* Before the day it's set to start (utils/programStart.ts). */}
            {activeProgram && startsLater(activeProgram)
              ? `"${activeProgram.name}" starts ${startDay(startsLater(activeProgram)!)}. Until then, your days are rest days.`
              : "Recovery is where the gains are made. Enjoy the rest."}
          </Text>
          {/* A workout missed can be done today instead (utils/missedWorkouts.ts). */}
          {missed && !isFreeWorkout && (
            <MissedWorkoutsCard
              copy={missed.copy}
              busy={missedBusy}
              onCatchUp={missedCatchUp}
              onRestDays={missedRestDays}
              onClose={missedClose}
              style={styles.missedOnRest}
            />
          )}
        </View>

        {activeProgram && (
          <View style={[styles.topBar, { top: insets.top }]}>
            {/* Nothing at the left: the row's own left end, so the timer keeps the right. */}
            <View style={styles.topBarLeft} />
            {/* Rest days keep the timer/stopwatch available (top-right), same as an active workout. */}
            <GlassButton onPress={() => setShowTimerModal(true)} accessibilityLabel="Open the timer" solidStyle={PILL_SHADOW}>
              <StopwatchIcon size={26} color={t.tp} />
            </GlassButton>
          </View>
        )}

        {/* Workout Options, at the bottom right where a workout's + is (user
            request, 2026-12-08: it was in the top bar). With no workout there
            are no notes to write and no exercise to add, so there's no menu:
            it opens them straight away. On the tab bar, and on a rest timer
            or down with the bar, as that one is (clusterStyle).
            Its key keeps it a view of its own: it has the place the keyboard's
            tools have on the workout's page, and without one a workout turned
            into a rest day handed it their view, see-through with the keyboard
            down, so the + wasn't there (user report, 2026-12-17).
            The green button, as a workout's + is (WorkoutPlusMenu; user report,
            2026-12-23: it was still plain clear glass). */}
        {activeProgram && (
          <Reanimated.View key="rest-day-plus" style={[{ position: "absolute", right: BAR_INSET_X, bottom: listClusterBottom }, clusterStyle]}>
            <GlassButton brand onPress={() => setWorkoutSheet("options")} size={WORKOUT_PLUS_BTN} accessibilityLabel="Workout options">
              <Ionicons name="add" size={PLUS_ICON} color={ON_FILL} />
            </GlassButton>
          </Reanimated.View>
        )}

        <WorkoutTimerScreen
          visible={showTimerModal}
          onClose={() => setShowTimerModal(false)}
          onClosed={onTimerClosed}
          isDark={isDark}
          upNext={timerUpNext}
          allDone={allSetsDone}
          picture={timerPicture}
          onOpenExercise={openTimerExercise}
          onTick={tickUpNext}
        />

        {activeProgram ? workoutOptionsSheet : customWorkoutSheet}
      </FadeScreen>
    );
  }

  // The program named under the header. This is the program the SESSION belongs
  // to, not blindly the active one: change-day can put a non-active program's
  // day on screen, and the locked view carries its own programId ("" = free
  // workout with no program → no line; undefined = legacy record → active).
  const headerProgram = (() => {
    const pid = todaysCompletedWorkout ? todaysCompletedWorkout.programId : workoutInfo?.programId;
    if (pid === "") return null;
    if (pid) return allPrograms.find(p => p.id === pid) ?? null;
    if (!todaysCompletedWorkout && isFreeWorkout && !freeWorkoutAddToProgram) return null;
    return activeProgram;
  })();

  // ─── Workout ────────────────────────────────────────────────────────────────
  return (
    <FadeScreen style={{ backgroundColor: t.bg }}>
      <View
        pointerEvents="none"
        style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}
      >
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <LinearGradient
              colors={["black", "rgba(0, 0, 0, 0.8)", "rgba(0, 0, 0, 0.65)", "rgba(0, 0, 0, 0.5)", "rgba(0, 0, 0, 0.4)", "rgba(0, 0, 0, 0.3)", "rgba(0, 0, 0, 0.25)", "rgba(0, 0, 0, 0.1)", "transparent"]}
              locations={[0, 0.5, 0.6, 0.7, 0.75, 0.85, 0.9, 0.95, 1]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        // Still while the +'s menu is open: focus mode's + is in the page,
        // and a drag would take the menu along with it.
        scrollEnabled={!menuOpen}
        style={{ backgroundColor: t.bg }}
        // The end leaves room for the pinned controls (on the rest timer while
        // one runs): in focus mode, exactly enough that the + stops
        // FOCUS_STACK_GAP above the ‹ › row; in the list, that the last thing
        // (Complete Workout, full width) stops SCROLL_CLEAR_GAP above the +
        // with the tab bar up, where it stands highest. It was the safe area
        // and 150, from when the end made room for the keyboard too
        // (useFieldAboveKeyboard does that now): about 200 under the button,
        // a big gap with the bar tucked away (user report, 2026-12-18). Never
        // less with the bar tucked: the end doesn't change as it goes.
        contentContainerStyle={[styles.scroll, {
          paddingTop: insets.top + 50,
          paddingBottom: todaysCompletedWorkout || !workoutInfo ? tabBarTop
            : focusMode ? focusNavBottom + FOCUS_NAV_BTN + FOCUS_STACK_GAP + pinnedLift
            : listClusterBottom + WORKOUT_PLUS_BTN + SCROLL_CLEAR_GAP + pinnedLift,
        }]}
        onLayout={e => { scrollMetricsRef.current.viewH = e.nativeEvent.layout.height; aimAtUpTo(); }}
        onContentSizeChange={(_w, h) => { scrollMetricsRef.current.contentH = h; aimAtUpTo(); }}
        onTouchStart={endUpTo}
        onScrollBeginDrag={e => { endUpTo(); tabBarScroll.onScrollBeginDrag(e); }}
        // A finger's scroll down tucks the tab bar away, and back to the
        // page's top brings it back (the page's own scrolling, to a set or a
        // field, does neither).
        onScroll={tabBarScroll.onScroll}
        onScrollEndDrag={tabBarScroll.onScrollEndDrag}
        onMomentumScrollEnd={tabBarScroll.onMomentumScrollEnd}
        onScrollToTop={tabBarScroll.onScrollToTop}
        scrollEventThrottle={tabBarScroll.scrollEventThrottle}
      >
        {/* Header scrolls with content. The day's name as it was typed, in
            the tab title's size and place (Home's greeting; user request,
            2026-10-21: it was in capitals and read as a different header). */}
        <View style={styles.header}>
          <Text style={[styles.headerName, { color: t.tp }]}>
            {todaysCompletedWorkout?.workoutName ?? workoutInfo?.name ?? ""}
          </Text>
          {headerProgram && (
            <Text style={[styles.headerSub, { color: t.ts }]}>
              {headerProgram.name} · {startsLater(headerProgram)
                ? startsLabel(startsLater(headerProgram)!)
                : `Week ${getCurrentWeek(headerProgram)} of ${headerProgram.totalWeeks}`}
            </Text>
          )}
        </View>

        {/* Logging needs no signal: the session saves here, and a backup
            that fails meanwhile goes again as the phone comes back online
            (app/_layout.tsx). Only while there's a session to log. */}
        {!todaysCompletedWorkout && workoutInfo && (
          <OfflineBanner message="You're offline. Your workout saves on this phone and backs up when you're back online." />
        )}

        {/* Workouts missed since the last session (utils/missedWorkouts.ts):
            asked about before today's is started, never over a custom one. */}
        {missed && workoutInfo && !todaysCompletedWorkout && !sessionStarted && !isFreeWorkout && (
          <MissedWorkoutsCard
            copy={missed.copy}
            busy={missedBusy}
            onCatchUp={missedCatchUp}
            onRestDays={missedRestDays}
            onClose={missedClose}
            style={styles.missedOnWorkout}
          />
        )}

        {/* Last session's note, at the top where it's seen before the sets
            (user request, 2026-12-20: like an exercise's, over its box, but
            the Session Notes box is out of sight under the +). Its Reuse puts
            it in that box, says so with Undo, and the card closes; Undo, here
            or in the box, brings it back (components/ExerciseNotesField). */}
        {!todaysCompletedWorkout && workoutInfo && sessionLast.cardNote ? (
          <LastNoteCard
            shown={sessionLast.cardShown}
            note={sessionLast.cardNote}
            label={`Previous ${workoutInfo.name} Session Notes`}
            canReuse={sessionLast.canReuse}
            onReuse={() => {
              sessionLast.reuse();
              setNoteAdded(Date.now());
            }}
            gap={16}
            radius={20}
            isDark={isDark}
          />
        ) : null}

        {/* Focus mode: where in the workout it is, under the header. A
            superset is one step, its exercises together (utils/supersets.ts). */}
        {focusMode && !todaysCompletedWorkout && workoutInfo && workoutInfo.exercises.length > 0 && (
          <FocusProgress block={focusBlock} total={workoutInfo.exercises.length} isDark={isDark} />
        )}

        {todaysCompletedWorkout && lockedData ? (
          <>
            <View style={styles.completedBanner}>
              <LoggedSection title={loggedAt ? `Logged · ${loggedAt}` : "Logged"} isDark={isDark} />
            </View>

            {/* Edit in Journal + Discard row. Pills, not the chunky neumorphic
                Finish button: these are secondary actions on a finished
                session, so they're glass like the top bar's buttons (user
                request, 2026-10-30: Edit was a dark slate pill), the page's
                ink on Edit, and Discard red with white words, as every delete
                button is (user request, 2026-12-17). */}
            <View style={{ flexDirection: "row", gap: 10, marginTop: 10, marginBottom: 16 }}>
              {/* edit=1 lands in edit mode: this button is a request to change
                  the numbers, so a second Edit on the next screen was a tap
                  that did nothing but confirm what you'd already said. */}
              <GlassButton
                pill
                size={PILL_H_SM}
                onPress={() => router.navigate({ pathname: "/workout-detail", params: { id: todaysCompletedWorkout.id, edit: "1" } })}
                style={{ flex: 1 }}
                contentStyle={styles.completedActionContent}
                solidStyle={PILL_SHADOW}
                accessibilityLabel="Edit workout"
              >
                <SquarePenIcon size={17} color={t.tp} />
                <Text style={[styles.completedActionText, { color: t.tp }]} numberOfLines={1}>Edit Workout</Text>
              </GlassButton>
              <GlassButton
                pill
                tint={DANGER_BRIGHT}
                size={PILL_H_SM}
                onPress={handleDiscardCompleted}
                style={{ flex: 1 }}
                contentStyle={styles.completedActionContent}
                solidStyle={PILL_SHADOW}
                accessibilityLabel="Discard workout"
              >
                <TrashIcon size={15} color={ON_FILL} />
                <Text style={[styles.completedActionText, { color: ON_FILL }]} numberOfLines={1}>Discard Workout</Text>
              </GlassButton>
            </View>

            {/* What it earned, and why its sets wear their trophies and medals
                (components/WorkoutAchievements.tsx, the Journal page's card). */}
            <WorkoutAchievements
              achievements={lockedEarned}
              repPrs={lockedRepPrs}
              on={todaysCompletedWorkout.date}
              today={todayYMD()}
              isDark={isDark}
              isKg={isKg}
            />

            {/* Locked exercise cards, with a Skipped row in the place of each
                planned exercise the session left out, or kept and never did
                (its card not drawn, utils/exerciseChanges.ts) */}
            {lockedData.exercises.map((exercise, i) => (
              <React.Fragment key={exercise.id}>
                {lockedChanges?.skipped.filter(s => s.before === i).map(s => (
                  <SkippedRow key={s.id} name={s.name} isDark={isDark} style={styles.skippedGap} />
                ))}
                {/* In a box with its line under it when it was in a superset. */}
                {lockedChanges?.left[i] ? null : (
                <View>
                <ExerciseCard
                  exercise={exercise as Exercise}
                  exIndex={i}
                  totalExercises={lockedData.exercises.length}
                  exLog={lockedData.log[exercise.id] ?? { warmup: [], working: [], notes: "" }}
                  isDark={isDark}
                  isLocked
                  hideIndexLabel
                  numberBadge={lockedNumbers[i]}
                  sessionCue={lockedChanges?.cues[i]}
                  prMarks={lockedPrMarks?.[i]}
                  prevSets={lockedPrev?.[i]?.hints}
                  prevFrom={lockedPrev?.[i]?.from}
                  onUpdateSet={() => {}} onToggleDone={() => {}} onCheckTick={() => {}}
                  effortScale={setLogging.scale}
                  exNotes={lockedData.log[exercise.id]?.notes ?? ""}
                  onUpdateNotes={() => {}} onOpenOptions={() => {}}
                  isIsometric={false} onInputFocus={() => {}} activeSetFlatIdx={null}
                />
                {lockedSupersetPlaceAt[i] === "first" || lockedSupersetPlaceAt[i] === "middle" ? (
                  <SupersetLink gap={EX_CARD_GAP} x={SUPERSET_LINE_X} isDark={isDark} />
                ) : null}
                </View>
                )}
              </React.Fragment>
            ))}
            {lockedChanges?.skipped.filter(s => s.before === lockedData.exercises.length).map(s => (
              <SkippedRow key={s.id} name={s.name} isDark={isDark} style={styles.skippedGap} />
            ))}

          </>
        ) : !workoutInfo ? null : workoutInfo.exercises.length === 0 ? (
          <NeuCard dark={isDark} style={{ borderRadius: 20, marginBottom: 16 }}>
            <View style={{ padding: 32, alignItems: "center", gap: 8 }}>
              <Text style={[styles.emptyTitle, { color: t.tp, fontSize: 16 }]}>No exercises added</Text>
              <Text style={[styles.emptySub, { color: t.ts, fontSize: 13 }]}>
                {/* A custom workout has no program to edit: its exercises are added here. */}
                {isFreeWorkout ? "Add your exercises with the + below." : `Edit your program to add exercises to ${workoutInfo.name}.`}
              </Text>
            </View>
          </NeuCard>
        ) : (
          (focusMode
            ? focusBlock.map(k => workoutInfo.exercises[k]).filter(Boolean)
            : workoutInfo.exercises
          ).map((exercise: SessionExercise, localI: number) => {
            const i = focusMode ? (focusBlock[localI] ?? 0) : localI;
            const exLog = log[exercise.id] ?? { warmup: [], working: [] };
            return (
              <CollapsibleCard
                key={exercise.id}
                isCollapsing={collapsingIds.has(exercise.id)}
                onCollapsed={() => removeExercise(exercise.id)}
                onLayout={e => { cardYRef.current.set(exercise.id, e.nativeEvent.layout.y); aimAtUpTo(); }}
              >
                <MemoExerciseCard
                  exercise={exercise}
                  exIndex={i}
                  totalExercises={workoutInfo.exercises.length}
                  exLog={exLog}
                  isDark={isDark}
                  onUpdateSet={updateSet}
                  onToggleDone={toggleDone}
                  onCheckTick={checkTick}
                  effortScale={setLogging.scale}
                  effortOn={effortOnFor(exercise.id)}
                  onRate={rateSet}
                  onCloseRating={closeRating}
                  plateLine={plateLineOf(exercise)}
                  onOpenPlates={openPlatesAt}
                  exNotes={log[exercise.id]?.notes ?? ""}
                  onUpdateNotes={updateExNotes}
                  prevNote={prevNoteOf(exercise)?.text}
                  prevFrom={prevFromById[exercise.id]?.sets}
                  prevNoteFrom={prevFromById[exercise.id]?.note}
                  onOpenOptions={openExerciseSheet}
                  onInputFocus={handleListFieldFocus}
                  isIsometric={isometricExIds.has(exercise.id)}
                  activeSetFlatIdx={nextSet?.exId === exercise.id ? nextSet.flatIdx : null}
                  prevSets={prevHintsById[exercise.id] ?? EMPTY_PREV}
                  hideIndexLabel
                  numberBadge={focusMode ? undefined : i + 1}
                  collapsing={collapsingIds.has(exercise.id)}
                  changeCue={changeCueById[exercise.id]}
                  sessionCue={sessionCueById[exercise.id]}
                  prRow={prRowById[exercise.id]}
                  repRow={repRowById[exercise.id]}
                />
                {supersetPlaceAt[i] === "first" || supersetPlaceAt[i] === "middle" ? (
                  <SupersetLink gap={EX_CARD_GAP} x={SUPERSET_LINE_X} isDark={isDark} />
                ) : null}
              </CollapsibleCard>
            );
          })
        )}

        {/* Focus mode: the + (and the menu it opens) FOCUS_STACK_GAP below the
            exercise / empty card, at the page's right as list mode's is. (In
            list mode it's pinned instead — see below the ScrollView.) The
            scroll's bottom padding keeps it clear of the pinned controls. */}
        {focusMode && !todaysCompletedWorkout && workoutInfo && (
          <View style={{ marginTop: FOCUS_STACK_GAP - EX_CARD_GAP, alignItems: "flex-end" }}>
            {renderActionCluster()}
          </View>
        )}

        {/* Complete Workout button — inline at bottom of scroll, only while running (hidden in focus mode) */}
        {isRunning && !todaysCompletedWorkout && !focusMode && workoutInfo && workoutInfo.exercises.length > 0 && (
          <GlassButton
            brand
            pill
            size={PILL_H}
            onPress={handleFinish}
            style={styles.finishPlace}
            contentStyle={styles.finishContent}
            accessibilityLabel="Complete workout"
          >
            <Ionicons name="checkmark-circle" size={18} color={ON_FILL} />
            <Text style={[styles.finishBtnText, { color: ON_FILL }]}>Complete Workout</Text>
          </GlassButton>
        )}

      </ScrollView>

      {/* The tab bar, tucked away by a scroll down this page, comes back when
          the page shows something with nothing to scroll in its place (a rest
          day, once a workout's discarded). */}
      <TabBarBackOnLeave />

      {/* List mode: the + (and the menu it opens) pinned at the bottom right
          just above the tab bar (listClusterBottom), on the rest timer while
          one runs, and straight down at the bottom right with the tab bar
          tucked away (clusterStyle), the round button the bar leaves at the
          row's other end. Always available while a workout is active (even
          with 0 exercises) so notes / extra exercises can be added without
          scrolling. */}
      {!focusMode && !todaysCompletedWorkout && workoutInfo && (
        <Reanimated.View style={[{ position: "absolute", right: BAR_INSET_X, bottom: listClusterBottom, zIndex: 6 }, clusterStyle]}>
          {renderActionCluster()}
        </Reanimated.View>
      )}

      {/* Floating Session Notes card (both modes). Mounted only while open (plus a
          brief close-animation window) so no full-screen overlay lingers in the tree.
          Its Save closes it: a glass button standing on the keyboard under its
          corner, where the keyboard's down key is for every other field
          (components/NotesSaveKey.tsx, last on this page). So does a tap on
          the dimmed page around it. Either way the note is kept: it's in
          `notes` as it's typed, and saved with the session on Finish. The card
          has no button on it (user decision, 2026-11-21: its green tick did
          exactly what the keyboard's key did). */}
      {notesCardThere && (
        <>
          <Reanimated.View
            pointerEvents={showNotes ? "auto" : "none"}
            style={[StyleSheet.absoluteFill, { backgroundColor: "#000", zIndex: 20 }, notesBackdropStyle]}
          >
            <TouchableOpacity
              style={{ flex: 1 }}
              activeOpacity={1}
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); closeNotes(); }}
              accessibilityRole="button"
              accessibilityLabel="Close session notes"
            />
          </Reanimated.View>
          <Reanimated.View
            pointerEvents={showNotes ? "auto" : "none"}
            style={[
              styles.notesFloatCard,
              {
                bottom: safeBottom + 162,
                backgroundColor: isDark ? NEU_BG_DARK : NEU_BG,
                shadowColor: isDark ? CARD_SHADE_DARK : CARD_SHADE,
              },
              notesCardStyle,
            ]}
          >
            <View style={styles.notesHeader}>
              {/* "Previous" beside the title while the empty box shows last
                  time's note, as the exercise notes do. */}
              <View style={styles.notesTitleRow}>
                <Text style={{ fontFamily: FontFamily.bold, fontSize: 16, color: t.tp }}>Session Notes</Text>
                <PrevNoteTag value={notes} prevNote={prevSessionNote} isDark={isDark} />
              </View>
              <View style={styles.notesHeaderActions}>
                {/* Last session's note: the empty box's placeholder, never its
                    value, with a glass Reuse, Undo once reused. Its glass comes
                    on once the card has faded in, and dissolves as it goes:
                    glass can't be faded. */}
                <GlassWaits.Provider value={NOTES_OPEN.duration}>
                  <ReuseNoteChip
                    value={notes}
                    onChange={setNotes}
                    prevNote={prevSessionNote}
                    onReuse={sessionLast.reuse}
                    shown={showNotes}
                    isDark={isDark}
                  />
                </GlassWaits.Provider>
              </View>
            </View>
            <TextInput
              ref={r => { sessionNotesInputRef.current = r; }}
              style={[styles.notesInput, { color: t.tp, maxHeight: notesInputMaxH }]}
              placeholder={prevNotePlaceholder(prevSessionNote, "How's the session going? Anything to note...")}
              placeholderTextColor={t.ts}
              multiline
              value={notes}
              onChangeText={setNotes}
              onFocus={() => { handleInputFocus(null, null); }}
              textAlignVertical="top"
            />
          </Reanimated.View>
        </>
      )}

      {/* Focus mode: pinned Prev / Next or Complete Workout above the tab bar,
          on the rest timer while one runs */}
      {focusMode && !todaysCompletedWorkout && workoutInfo && workoutInfo.exercises.length > 0 && (() => {
        const total = workoutInfo.exercises.length;
        // A step at a time: a superset's exercises are one.
        const start = focusBlock[0] ?? 0;
        const end = focusBlock[focusBlock.length - 1] ?? 0;
        const isFirst = start === 0;
        const isLast = end >= total - 1;
        const goPrev = () => {
          if (isFirst) return;
          setFocusIndex(start - 1);
          scrollRef.current?.scrollTo({ y: 0, animated: true });
        };
        const goNext = () => {
          setFocusIndex(end + 1);
          scrollRef.current?.scrollTo({ y: 0, animated: true });
        };
        return (
          // Taps go through the row while the +'s menu is open, to the layer
          // that shuts the menu (the + here is in the page, under the row).
          <Reanimated.View pointerEvents={menuOpen ? "none" : "box-none"} style={[{ position: "absolute", left: BAR_INSET_X, right: BAR_INSET_X, bottom: focusNavBottom, zIndex: 5 }, focusNavStyle]}>
            <Reanimated.View
              pointerEvents="box-none"
              style={[
                { flexDirection: "row", gap: FOCUS_NAV_GAP, alignItems: "center", justifyContent: isLast ? "flex-start" : "center" },
                focusRowStyle,
              ]}
            >
              {/* ‹ and ›, Complete Workout in the place of › on the last
                  (components/FocusMode.tsx, Log Workout's too). */}
              <FocusNavButtons
                isFirst={isFirst}
                isLast={isLast}
                onPrev={goPrev}
                onNext={goNext}
                isDark={isDark}
                end={
                  <GlassButton
                    pill
                    size={PILL_H}
                    brand
                    onPress={handleFinish}
                    style={{ flex: 1 }}
                    contentStyle={styles.finishContent}
                    accessibilityLabel="Complete workout"
                  >
                    <Ionicons name="checkmark-circle" size={18} color={ON_FILL} />
                    <Text style={[styles.finishBtnText, { color: ON_FILL }]}>Complete Workout</Text>
                  </GlassButton>
                }
              />
            </Reanimated.View>
          </Reanimated.View>
        );
      })()}

      {/* Fixed top bar — workout timer + discard + rest timer. Taps go through
          it while the +'s menu is open, to the layer that shuts the menu. */}
      <View style={[styles.topBar, { top: insets.top }]} pointerEvents={menuOpen ? "none" : "auto"}>
        <View style={styles.topBarLeft}>
          {todaysCompletedWorkout ? (
            <GlassSurface style={styles.workoutTimerPill} solidStyle={PILL_SHADOW}>
              <Ionicons name="checkmark-circle" size={14} color={ACCT} />
              <Text style={[styles.workoutTimerText, { color: t.tp }]}>
                {todaysCompletedWorkout.durationSeconds > 0 ? fmtTime(todaysCompletedWorkout.durationSeconds) : "Done"}
              </Text>
            </GlassSurface>
          ) : (isRunning || isPaused) ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <GlassSurface style={styles.workoutTimerPill} solidStyle={PILL_SHADOW}>
                <View style={[styles.timerActiveDot, isPaused && styles.timerActiveDotPaused]} />
                <Text style={[styles.workoutTimerText, { color: t.tp }]}>{fmtTime(elapsedSeconds)}</Text>
              </GlassSurface>
              <GlassButton
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  if (isPaused) resumeTimer();
                  else pauseTimer();
                }}
                accessibilityLabel={isPaused ? "Resume workout" : "Pause workout"}
                solidStyle={PILL_SHADOW}
              >
                <Ionicons name={isPaused ? "play" : "pause"} size={16} color={t.tp} />
              </GlassButton>
              <GlassButton onPress={handleDiscard} accessibilityLabel="Discard workout" solidStyle={PILL_SHADOW}>
                <TrashIcon size={18} color={t.ts} />
              </GlassButton>
            </View>
          ) : (
            // Workout Options, which had its + here beside Start, is in the
            // menu the + at the bottom right opens (renderActionCluster).
            <GlassButton
              pill
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); startTimer(); }}
              accessibilityLabel="Start workout"
              contentStyle={styles.workoutTimerPill}
              solidStyle={PILL_SHADOW}
            >
              <Text style={[styles.workoutTimerText, { color: t.tp }]}>Start</Text>
            </GlassButton>
          )}
        </View>
        <GlassButton onPress={() => setShowTimerModal(true)} accessibilityLabel="Open the timer" solidStyle={PILL_SHADOW}>
          <StopwatchIcon size={26} color={t.tp} />
        </GlassButton>
      </View>

      {/* ── The timer, full screen ── */}
      <WorkoutTimerScreen
        visible={showTimerModal}
        onClose={() => setShowTimerModal(false)}
        onClosed={onTimerClosed}
        isDark={isDark}
        upNext={timerUpNext}
        allDone={allSetsDone}
        picture={timerPicture}
        onOpenExercise={openTimerExercise}
        onTick={tickUpNext}
      />

      {/* ── The Plate Calculator, on one set (components/PlateCalculatorSheet.tsx) ── */}
      <PlateCalculatorSheet
        visible={plateSheetOpen}
        onClose={() => setPlateSheetOpen(false)}
        name={plateSheetFor?.name}
        setLabel={plateSheetFor?.setLabel}
        kind={plateSheetFor?.kind}
        lift={plateSheetFor?.lift}
        unit={plateUnit}
        initialWeight={plateSheetFor?.weight}
        fromSide={plateSheetFrom}
        sides={plateSheetSides}
        onSides={plateSheetLift?.pickSides ? plateSheetPickSides : undefined}
        setup={plateSetup}
        onSetupChange={changePlateSetup}
        onUse={weight => {
          // As if typed into the box: Auto-fill carries it down as typing does.
          if (plateSheetFor) updateSet(plateSheetFor.exId, plateSheetFor.type, plateSheetFor.idx, "weight", weight, true);
        }}
      />


      {/* The exercise sheet, from ··· on a card. Its Move and Change open the
          reorder sheet and the picker below once it has closed, and those
          wait on it besides, so two sheets are never up at once. */}
      <ExerciseSheet
        visible={!!sheetExercise && !!sheetLog}
        onClose={closeExerciseSheet}
        name={sheetExercise?.name ?? ""}
        position={sheetPosition}
        sets={sheetSets}
        isHold={!!sheetExId && isometricExIds.has(sheetExId)}
        onAddSet={sheetAddSet}
        canAddDrop={sheetDropFits}
        toFailure={sheetToFailure}
        effortScale={setLogging.scale}
        onRemoveSet={sheetRemoveSet}
        kindTaps={sheetKindTaps}
        onKindTap={sheetKindTap}
        onToggleHold={sheetToggleHold}
        plates={sheetPlates}
        onPlates={sheetTogglePlates}
        onPlateSides={sheetPickSides}
        onMove={sheetMove}
        onChange={sheetChange}
        onHistory={sheetHistory}
        onRemove={sheetRemove}
        supersetChoices={sheetSupersets.choices}
        supersetWith={sheetSupersets.partners}
        onSuperset={sheetSuperset}
        onLeaveSuperset={sheetLeaveSuperset}
      />

      {/* Exercise picker — change exercise for current session */}
      {changingExId !== null && sheetExId === null && (
        <ExercisePicker
          visible
          subtitle="CHANGE EXERCISE"
          changing={changing?.name ?? ""}
          clears={changeClears}
          customExercises={customExercises}
          onSelectMultiple={(names, _sets, customIds) => { changeExercise(changingExId, names[0], customIds[0]); setChangingExId(null); setBackToSheet(null); }}
          onCreateCustom={query => {
            pendingChangingExId.current = changingExId;
            setChangingExId(null);
            setBackToSheet(null);
            router.navigate({ pathname: "/create-custom-exercise", params: { name: query } });
          }}
          onEditCustom={name => {
            pendingChangingExId.current = changingExId;
            setChangingExId(null);
            setBackToSheet(null);
            router.navigate({ pathname: "/create-custom-exercise", params: { edit: name } });
          }}
          onBack={backToSheet !== null && backToSheet === changingExId ? () => {
            setChangingExId(null);
            setBackToSheet(null);
            reopenSheet(backToSheet);
          } : undefined}
          onClose={() => { setChangingExId(null); setBackToSheet(null); }}
          isDark={isDark}
        />
      )}

      {addingExercise && (
        <ExercisePicker
          visible
          subtitle="ADD EXERCISE"
          customExercises={customExercises}
          onSelectMultiple={(names, _sets, customIds) => {
            // Append the new exercises and stay on the exercise the user is
            // currently viewing. New exercises append to the end, so the current
            // focusIndex keeps pointing at the same exercise (no jump in focus mode).
            names.forEach((name, i) => addExercise(name, i, customIds[i]));
            setAddingExercise(false);
          }}
          onCreateCustom={query => {
            setAddingExercise(false);
            router.navigate({ pathname: "/create-custom-exercise", params: { name: query } });
          }}
          onEditCustom={name => {
            setAddingExercise(false);
            router.navigate({ pathname: "/create-custom-exercise", params: { edit: name } });
          }}
          onClose={() => setAddingExercise(false)}
          isDark={isDark}
        />
      )}

      {/* Change and Remove run once the sheet has slid away: the picker can't
          present over it, and a removed card is seen collapsing. */}
      <ReorderExercisesSheet
        visible={reorderOpen && sheetExId === null}
        subtitle={workoutInfo?.name}
        items={workoutInfo?.exercises ?? []}
        keyOf={ex => ex.id}
        nameOf={ex => ex.name}
        metaOf={ex => reorderLines.get(ex.id) ?? ""}
        move={moveKeepingSupersets}
        onReorder={reorderExercises}
        onChange={ex => { setBackToSheet(null); setChangingExId(ex.id); }}
        onRemove={ex => startCollapse(ex.id)}
        closeOnRemove
        onBack={backToSheet !== null ? () => { setBackToSheet(null); reopenSheet(backToSheet); } : undefined}
        onClose={() => { setReorderOpen(false); setBackToSheet(null); }}
      />

      {workoutOptionsSheet}

      {pendingComplete && (
        <TimeEditSheet
          visible={completeSheetOpen}
          isDark={isDark}
          title={pendingComplete.workoutName}
          subtitle="Completed"
          withCheck
          confirmLabel="Complete Workout"
          startDate={new Date(new Date(pendingComplete.completedAt).getTime() - pendingComplete.durationSeconds * 1000)}
          endDate={new Date(pendingComplete.completedAt)}
          onConfirm={(start, end) => {
            // Read against the start as it was stamped: finished after
            // midnight, a session counted as the day before finished the day
            // after it (utils/sessionTime.ts).
            const stamped = new Date(new Date(pendingComplete.completedAt).getTime() - pendingComplete.durationSeconds * 1000);
            const { completedAt, durationSeconds } = stampSession(pendingComplete.date, start, end, stamped);
            // The session as it stands now, not as it was when Complete
            // Workout was pressed (utils/unfinishedSession.ts asConfirmed).
            finalizeComplete({ ...asConfirmed(pendingComplete, buildCompletedWorkout()), completedAt, durationSeconds });
            setCompleteSheetOpen(false);
            setPendingComplete(null);
          }}
          onClose={() => { setCompleteSheetOpen(false); setPendingComplete(null); }}
        />
      )}

      {summaryWorkout && (
        <WorkoutSummarySheet
          visible
          workout={summaryWorkout}
          save={summarySave}
          finished={summaryFinished}
          onSaved={saved => linkSummarySession(summaryWorkout.id, saved)}
          onDone={shared => {
            // Shared to a group (Share closes the pages too): Home says where
            // it went, with Undo, as it comes into view.
            if (shared) noteSharedWorkout(shared);
            setSummaryWorkout(null);
            setSummarySave(null);
            // Land on Home after the celebration — it picks the finished
            // workout up on focus. navigate (not push) just switches tabs.
            router.navigate("/home");
          }}
        />
      )}
    </KeyboardAvoidingView>
    {Platform.OS === "ios" && (
      // Always there, riding on the keyboard (kbToolsStyle) and only touchable
      // while it's up, so it can go down with the keyboard rather than vanish
      // the moment the keyboard starts to. Its key keeps its view from being
      // handed to the rest day's +, which has the same place there.
      <Reanimated.View
        key="keyboard-tools"
        pointerEvents={kbHeight > 0 ? "box-none" : "none"}
        style={[{ position: "absolute", right: 10, bottom: KEYBOARD_TOOLS_GAP, flexDirection: "row", gap: 8, zIndex: 999 }, kbToolsStyle]}
      >
        {/* The arrows step between set inputs. A notes box (an exercise's or
            the session's) has nowhere to step to, so it gets the dismiss key
            alone rather than two greyed-out arrows. */}
        {/* The plates key (user pick, 2026-11-26): only while a plate-loaded
            lift's weight box is typed in, first in the row so the arrows and
            the down key stay where the thumb knows them. The keyboard goes
            down and the Plate Calculator comes up on that set. */}
        {showPlatesKey && (
          <TouchableOpacity
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openPlatesFromKeyboard(); }}
            accessibilityRole="button"
            accessibilityLabel="Plate calculator"
            activeOpacity={0.75}
            style={[styles.kbFloatBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff" }]}
          >
            <PlatesIcon size={26} color={isDark ? "#fff" : "#333"} />
          </TouchableOpacity>
        )}
        {(hasPrev || hasNext) && (
          <>
            <TouchableOpacity repeat
              onPress={() => prevFnRef.current?.()}
              activeOpacity={hasPrev ? 0.75 : 1}
              disabled={!hasPrev}
              style={[styles.kbFloatBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff", opacity: hasPrev ? 1 : 0.35 }]}
            >
              <Ionicons name="chevron-back" size={24} color={isDark ? "#fff" : "#333"} />
            </TouchableOpacity>
            <TouchableOpacity repeat
              onPress={() => nextFnRef.current?.()}
              activeOpacity={hasNext ? 0.75 : 1}
              disabled={!hasNext}
              style={[styles.kbFloatBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff", opacity: hasNext ? 1 : 0.35 }]}
            >
              <Ionicons name="chevron-forward" size={24} color={isDark ? "#fff" : "#333"} />
            </TouchableOpacity>
          </>
        )}
        {/* Not while the session notes card is there (through its close, so it
            doesn't come back on the keyboard's way down): its Save stands in
            this key's place, below. */}
        {!notesCardThere && (
          <TouchableOpacity repeat
            onPress={() => Keyboard.dismiss()}
            accessibilityRole="button"
            accessibilityLabel="Hide keyboard"
            activeOpacity={0.75}
            style={[styles.kbFloatBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff" }]}
          >
            <KeyboardDismissIcon color={isDark ? "#fff" : "#333"} />
          </TouchableOpacity>
        )}
      </Reanimated.View>
    )}
    {/* Typing session notes, the keyboard's key is Save (user request,
        2026-12-08: the down key gave no sign the note was being kept). It does
        what the down key did there: puts the keyboard away AND closes the
        card. Dismissing alone left the card open over the workout with nothing
        left to type into. A round glass button, so it's a view of its own
        riding the keyboard: the row above fades, and glass can't. */}
    {notesCardThere && <NotesSaveKey open={showNotes} onPress={closeNotes} />}

    {/* Last session's note just put in the Session Notes, out of sight under
        the +: said, with Undo, over everything (components/UndoToast). Undo
        empties the box only while it still holds the note as it was put in,
        never something typed since. */}
    {noteAdded !== null ? (
      <View style={styles.toastLayer} pointerEvents="box-none">
        <UndoToast
          key={noteAdded}
          message="Added to your Session Notes."
          onUndo={() => { if (notes === prevSessionNote) sessionLast.undo(); }}
          onHidden={() => setNoteAdded(cur => (cur === noteAdded ? null : cur))}
        />
      </View>
    ) : null}

    </FadeScreen>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: { flex: 1 },
  topGradient: { position: "absolute", left: 0, right: 0, zIndex: 5 },

  // Completed / locked banner
  completedBanner: { marginBottom: 14 },

  // Header
  header:       { paddingBottom: 14, gap: 2, marginBottom: 4 },
  headerName:   { fontFamily: FontFamily.bold, fontSize: 28, marginTop: 2 },
  headerSub:        { fontFamily: FontFamily.regular, fontSize: 14 },
  topBar:           { position: "absolute", left: 20, right: 20, zIndex: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topBarLeft:       { flexDirection: "row", alignItems: "center", gap: 10 },
  // Shape only: the surface (glass, or the solid control) is GlassSurface's.
  workoutTimerPill: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minWidth: 100, paddingHorizontal: 14, height: 40, borderRadius: 20 },
  workoutTimerText: { fontFamily: FontFamily.bold, fontSize: 15, letterSpacing: 0.5 },
  timerActiveDot:       { width: 8, height: 8, borderRadius: 4, backgroundColor: ACCT },
  timerActiveDotPaused: { backgroundColor: "#F59E0B" },

  scroll: { paddingHorizontal: 20 },

  // Exercise card
  exCard:       { marginBottom: EX_CARD_GAP, borderRadius: 20 },
  exCardInner:  { padding: 16, gap: 10 },
  // Its number and ··· centred on the name's first line (components/NumberBadge.tsx).
  exHeader:     { ...EXERCISE_HEADER, gap: 10, marginBottom: 2 },
  exTitleBlock: { flex: 1, justifyContent: "center", gap: 6 },
  exNumLabel:   { fontFamily: FontFamily.semibold, fontSize: 13 },
  // The card's gap is 10; the cue sits 4 under the name, as the design has it.
  changeCue:    { marginTop: -6, gap: 2 },
  // A Skipped row on the finished session keeps the cards' own gap.
  skippedGap:   { marginBottom: EX_CARD_GAP },
  exName:       { fontFamily: FontFamily.bold, fontSize: 22, lineHeight: EXERCISE_NAME_LINE, flex: 1 },
  exNotesRow:    { borderTopWidth: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 },
  // The notes box itself — label, input, Reuse/Undo chip — is
  // components/ExerciseNotesField, shared with log-workout.

  // Column headers
  colHeaderRow:   { flexDirection: "row", alignItems: "flex-end", paddingHorizontal: COL_HEADER_PAD, paddingBottom: 4 },
  colHeaderText:  { fontFamily: FontFamily.semibold, fontSize: 13, textAlign: "center" },
  headerDivider:  { height: 1, marginBottom: 4, opacity: 0.6 },

  // Column widths — match old app exactly
  setColBox:     { width: 36, alignItems: "center" },
  setCell:       { width: 36, alignItems: "center", justifyContent: "center" },
  prevCol:       { width: 72, alignItems: "center", justifyContent: "center" },
  inputHeaderCol:{ flex: 1, alignItems: "center", justifyContent: "flex-end", marginHorizontal: 4 },
  inputCell:     { flex: 1, marginHorizontal: 4, alignItems: "center" },
  checkCol:      { width: 32, alignItems: "center", justifyContent: "center" },

  // Data rows
  dataRow:       { flexDirection: "row", alignItems: "center", height: 56, paddingHorizontal: 4 },
  setText:       { fontFamily: FontFamily.semibold, fontSize: 15, textAlign: "center" },
  prevText:      { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center" },

  // Inputs
  inputBox:      { width: "100%", height: 40, borderRadius: 10, justifyContent: "center" },
  inputBoxText:  { fontFamily: FontFamily.bold, fontSize: 15, textAlign: "center", flex: 1, paddingVertical: 0 },
  // A set's effort in its reps box's corner, in points (CLAUDE.md).
  effortMarkWrap: { position: "absolute", top: 3, right: 5 },
  effortMark:     { fontFamily: FontFamily.bold, fontSize: 10 },

  // Session Notes — floating card + tick button
  notesInput:     { fontFamily: FontFamily.regular, fontSize: 14, minHeight: 72, lineHeight: 22 },
  notesHeader:    { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  notesHeaderActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  notesTitleRow:  { flexDirection: "row", alignItems: "baseline", gap: 6, flexShrink: 1 },
  notesFloatCard: { position: "absolute", left: 20, right: 20, borderRadius: 16, padding: 16, zIndex: 21, transformOrigin: "right bottom", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 18 },

  // Complete Workout, on the list and pinned in focus mode: the app's green
  // button, green to light blue behind clear glass, with nothing round it
  // (user request, 2026-12-18: it was the slate in the list, both with the
  // green and blue flowing round them and its glow).
  finishPlace:      { marginTop: 12 },
  finishContent:    { gap: 8 },
  finishBtnText:    { fontFamily: FontFamily.bold, fontSize: 16, letterSpacing: 0.3 },

  // Completed-workout actions (Edit / Discard). Same control family as the top
  // bar's timer pill and round icon buttons: pill height, fully rounded ends,
  // and a soft drop shadow rather than the Finish button's offset neumorphic
  // one — thinner and quieter, since the session is already saved.
  completedActionContent: { gap: 7, paddingHorizontal: 12 },
  completedActionText: { fontFamily: FontFamily.bold, fontSize: 14, letterSpacing: 0.3, flexShrink: 1 },

  checkCircle:      { width: 24, height: 24, borderRadius: 13, alignItems: "center", justifyContent: "center" },

  // Keyboard floating dismiss button
  kbFloatBtn: { minWidth: 52, height: 42, borderRadius: 12, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.15, shadowRadius: 4 },

  // Empty states
  emptyWrap:      { flex: 1, alignItems: "center", paddingHorizontal: 40, gap: 14 },
  emptyIconCard:  { marginBottom: 6 },
  // The card for workouts missed: on the rest-day screen as wide as the
  // workout screen's cards (its 20pt sides), under the words.
  missedOnRest:   { alignSelf: "stretch", marginHorizontal: -20, marginTop: 10 },
  missedOnWorkout: { marginBottom: 16 },
  // Over everything on the page: the Session Notes' Undo banner.
  toastLayer: { ...StyleSheet.absoluteFill, zIndex: 30 },
  emptyIconInner: { width: 80, height: 80, alignItems: "center", justifyContent: "center" },
  emptyTitle:     { fontFamily: FontFamily.bold, fontSize: 22, textAlign: "center" },
  emptySub:       { fontFamily: FontFamily.regular, fontSize: 15, textAlign: "center", lineHeight: 22 },
  // Both buttons on the paused screen lay out the same, so Resume and Custom
  // Workout are the same pill.
  pausedPrimaryContent: { gap: 8, paddingHorizontal: 24 },
  // Custom Workout's soft shadow, below iOS 26 only (glass casts its own).
  pausedSecondaryShadow: { shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 4 },
  pausedSecondaryText: { fontFamily: FontFamily.bold, fontSize: 14 },
});
