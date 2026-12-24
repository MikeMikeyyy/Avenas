import { useState, useCallback, useEffect, useLayoutEffect, useRef, useMemo, memo, createContext, useContext } from "react";
import Reanimated, { useSharedValue, useAnimatedStyle, withSpring } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Alert,
  Platform,
  Keyboard,
  Animated,
  ScrollView,
  useWindowDimensions,
  type GestureResponderEvent,
  type ScrollViewInstance,
  type TextInputInstance,
} from "react-native";
import { TouchableOpacity, Pressable, TextInput } from "../components/Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scrollEndPadding } from "../constants/floatingBars";
import { useFloatingBarsReach, usePinnedLift } from "../hooks/useFloatingBars";
import { useRouter, useFocusEffect, useLocalSearchParams, usePreventRemove } from "expo-router";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { APP_LIGHT, APP_DARK, FontFamily, ACCT, ACCT_DEEP, BTN_SLATE, BTN_SLATE_DARK, NEU_BG, NEU_BG_DARK, PAUSED_ORANGE, WARMUP_ORANGE, accentTextColor, dangerTextColor, dropTextColor, tipFill, ON_FILL } from "../constants/theme";
import { cardButton, CARD_BUTTON_BORDER, glowOpacity, pill, PILL_H_CHIP, PILL_H_SM, PILL_SHADOW, setInputSurface, PILL_H_XS } from "../constants/buttons";
import { CUSTOM_KEY, type CarriedExercise, type CustomExercise } from "../constants/exercises";
import { PROGRAMS_KEY, CYCLE_COACHMARK_KEY, WORKOUTS_COACHMARK_KEY, WARMUP_TIP_KEY, WORKOUT_DAY_OVERRIDE_KEY, WORKOUT_HISTORY_KEY, NEW_PROGRAM_DRAFT_KEY, type CompletedWorkout, type SavedProgram, type Exercise, type ProgramSet, type WorkoutMap, getCurrentWeek, normaliseSets, programFinishDate } from "../constants/programs";
import { SAVED_WORKOUTS_MAX } from "../utils/savedWorkouts";
import {
  MAX_CYCLE_DAYS, changedDays, dayFrom, daysInWords, daysOfSources, openDayFor, programSources, savedSource, withSourceOnDay, withSourceTakenOff,
  type BuilderCycle, type DaySource,
} from "../utils/reuseDays";
import { useSavedWorkouts } from "../hooks/useSavedWorkouts";
import { useReusablePrograms } from "../hooks/useReusablePrograms";
import ReuseDaySheet, { type ReuseProgram, type ReuseStep } from "../components/ReuseDaySheet";
import { tellBoardsOfSwitch } from "../utils/boardPresence";
import { activateProgram, carryOnProgram, minTotalWeeks, withTotalWeeks, type FinishedProgram } from "../utils/programLifecycle";
import { replaceMessage, storedStart } from "../utils/programStart";
import ProgramStartSheet from "../components/ProgramStartSheet";
import { ALERT_SETTLE_MS } from "../lib/photoPicker";
import { getJSON, inTurn, readList, writeList } from "../utils/storage";
import { marksAfterEdit } from "../utils/skippedDates";
import { getEffectiveToday } from "../utils/workout";
import { tabBarScrollRules } from "../utils/tabBarCollapse";
import { scheduleCloudPush } from "../lib/syncManager";
import { awardProgramAchievement } from "../utils/achievementStore";
import { batchKeyOf, loadGroupReviewPrograms, loadSentPrograms, loadSharedPrograms, reviewTakenBack, ReviewWithdrawnError, updateSentProgram, updateSharedProgramBatch, type SentProgram } from "../utils/trainerStore";
import { useOffline } from "../contexts/ConnectivityContext";
import NeuCard from "../components/NeuCard";
import BounceButton from "../components/BounceButton";
import GlassButton, { GLASS, GlassSurface } from "../components/GlassButton";
import GlassOrb from "../components/GlassOrb";
import { ShrinkingSummaryPill } from "../components/ProgramActionFabs";
import AuroraBackdrop from "../components/AuroraBackdrop";
import ExercisePicker from "../components/ExercisePicker";
import CollapsibleCard, { CARD_FADE_MS } from "../components/CollapsibleCard";
import DayTypeToggle, { DayTypePicture } from "../components/DayTypeToggle";
import SupersetLink from "../components/SupersetLink";
import ExpandReveal, { REVEAL_HEIGHT_MS, useReveal } from "../components/ExpandReveal";
import NumberBadge from "../components/NumberBadge";
import FailureTag from "../components/FailureTag";
import ReorderExercisesSheet, { DragHandleIcon, ReorderExerciseList } from "../components/ReorderExercisesSheet";
import GoToDaySheet, { type GoToDayRow } from "../components/GoToDaySheet";
import ProgramExerciseSheet, { formatRest } from "../components/ProgramExerciseSheet";
import SimpleSheet from "../components/trainer/SimpleSheet";
import { useSheetStep } from "../components/SheetSteps";
import { GuideBody, GuideDemo, GuideGotIt, GuideOverlay, GuideTitle } from "../components/GuideCard";
import PenIcon from "../components/PenIcon";
import ExerciseImage from "../components/ExerciseImage";
import { useTheme } from "../contexts/ThemeContext";
import { UnitLens, useUnit } from "../contexts/UnitContext";
import { useWorkoutActions } from "../contexts/WorkoutTimerContext";
import { customWorkoutGoes } from "../utils/customWorkout";
import { loadHeldCustomWorkout } from "../utils/unfinishedSessionStore";
import { formatWeightForDisplay, parseWeightToKg, stampWeightUnits, typedNumber, unitLabel, unitOf, type WeightUnit } from "../utils/units";
import { fetchPeopleUnits } from "../lib/clientTraining";
import { formatStoredDate, todayYMD } from "../utils/dates";
import { exerciseIdByName } from "../utils/exerciseLookup";
import { musclesForExercise } from "../utils/muscleGroups";
import { carriedIn, customIdentity, exerciseSummaryParams, knownCustomExercises, stampCustomDetails } from "../utils/customExerciseDetails";
import { swapClears, swapInProgram } from "../utils/exerciseSwap";
import { loadCarriedExercises } from "../lib/exerciseMedia";
import { arrangeTrainingDays, canonicalizeWorkouts, dayLabel, forkChangedDayIds, normalizeDayIds, parseDayKey, readsAsRest, reorderCycleSlots, REST_NAME_TAKEN, trainingDayKeys, trainingDayName, type CycleSlots } from "../utils/programDays";
import { fillDownRows } from "../utils/setRows";
import {
  badgeAfterTap, badgeInWords, effortTargetOf, effortTargetText, isDropSet, isFailureSet, prescribesDrop, setLabels, withBadgeTapped,
  withEffortTarget, withoutDropSets, withStraightSetAdded,
} from "../utils/setMarks";
import { useSetLogging } from "../hooks/useSetLogging";
import { useKeyboardFirst } from "../hooks/useKeyboardFirst";
import { DEFAULT_SET_LOGGING, type SetLogging } from "../utils/setLoggingStore";

import { cleanSupersets, joinSuperset, leaveSuperset, moveKeepingSupersets, runOf, supersetChoicesFor, supersetLines, supersetPlaces } from "../utils/supersets";
import { alertMessage } from "../utils/errors";
import { exerciseIdentity } from "../utils/exerciseNames";
import { newlyDeleted, withCurrentCustomNames, withoutCustomExercise } from "../utils/customExercises";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";

/** Settings' set logging on the builder's cards, given once by the screen
 *  rather than through every memoised card: which way an effort target reads
 *  (Effort As), and Drop Sets, the D a set's number taps to. */
const SetLoggingContext = createContext<SetLogging>(DEFAULT_SET_LOGGING);

// ─── Constants ────────────────────────────────────────────────────────────────

const DRAFT_KEY = NEW_PROGRAM_DRAFT_KEY;

// Stable empty list, so a closed sheet doesn't hand its list a fresh array
// identity on every render (which would rebuild its drag PanResponders).
const NO_EXERCISES: Exercise[] = [];
const NO_HISTORY: CompletedWorkout[] = [];

// The pinned day name's chevron (Go to Day), at DropdownPicker's page-pill
// size, and the room it takes after the name.
const PIN_CHEVRON = 15;
const PIN_CHEVRON_GAP = 6;

// The gap between the floating + and Create Program under it (create mode).
const PLUS_ABOVE_CREATE = 12;

// The slide between Setup and Workouts: a spring with no bounce, at about the
// pace of iOS's own push. A spring, never a timing: a timing goes by the clock,
// so with the phone busy drawing a page as it began, it was over by its first
// frame and the page changed at once (user report, 2026-12-23: "it still
// instantly switches page rather than a swipe across and back"). A spring
// moves at most a frame's worth each frame, so it slides however it began.
const PANE_SLIDE = { damping: 26, stiffness: 170, mass: 1, overshootClamping: true } as const;
// When Workouts is put up behind Setup: once the page has come in and the
// program's been read. The first Next then slides at once, never waiting on
// every card being drawn.
const WORKOUTS_EARLY_MS = 700;

// Dev-only warning helper. Compiled out of release builds via `__DEV__`.
function warnStorage(op: string, key: string, err: unknown) {
  if (__DEV__) {
    console.warn("[avenas]", op, key, err);
  }
}

/**
 * Compare two WorkoutMaps by value. Key insertion order is irrelevant
 * (sorting keys before stringify). Use this anywhere we ask "did the
 * workouts actually change?" — the `hasChanges` flag behind both the Update
 * button and the unsaved-changes guard, so they agree and nothing prompts
 * spuriously.
 */
function workoutsEqual(a: WorkoutMap, b: WorkoutMap): boolean {
  const sortedJson = (w: WorkoutMap) =>
    JSON.stringify(Object.fromEntries(Object.keys(w).sort().map(k => [k, w[k]])));
  return sortedJson(a) === sortedJson(b);
}

// ─── Icons ────────────────────────────────────────────────────────────────────

function KeyboardDismissIcon({ color }: { color: string }) {
  return (
    <Svg width={34} height={29} viewBox="0 0 26 22" fill="none">
      <Path d="M2 2.5C2 1.67 2.67 1 3.5 1h19c.83 0 1.5.67 1.5 1.5v10c0 .83-.67 1.5-1.5 1.5h-19C2.67 14 2 13.33 2 12.5v-10z" stroke={color} strokeWidth="1.4"/>
      <Path d="M6 5.5h1.2M10 5.5h1.2M14 5.5h1.2M18 5.5h1.2M6 8.5h1.2M10 8.5h1.2M14 8.5h1.2M18 8.5h1.2M8 11.5h10" stroke={color} strokeWidth="1.5" strokeLinecap="round"/>
      <Path d="M13 16v4M10.5 18.5l2.5 2.5 2.5-2.5" stroke={color} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
    </Svg>
  );
}

// ─── Types ────────────────────────────────────────────────────────────────────

type ProgramDraft = {
  step: 1 | 2;
  name: string;
  totalWeeks: number;
  cycleDays: number;
  cyclePattern: string[];
  /** Parallel to cyclePattern — see SavedProgram.dayIds. Carried through the
   *  draft so a day keeps the id its logged sessions point at across an
   *  interrupted edit. Absent in drafts written before this field existed. */
  dayIds?: string[];
  isTrainingDay: boolean[];
  workouts: WorkoutMap;
  editId?: string;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

// Day-key helpers (trainingDayKeys / dayLabel / parseDayKey) and the rename-safe
// re-key pass (canonicalizeWorkouts) live in utils/programDays.ts — pure logic,
// covered by scripts/verify-data-layer.ts.

// Collision-proof exercise id. A bare `Date.now()` collides when two exercises
// are added on the same millisecond (multi-select batches, or a second add
// right after a first), and a duplicate id corrupts React keys + the shared
// `collapsingIds` identity, making an exercise render/act under the wrong day.
function makeExerciseId(): string {
  return `pex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// Heal a loaded WorkoutMap whose exercises may carry duplicate ids from the old
// `Date.now() + offset` scheme. Reassigns a fresh unique id to any repeat so an
// already-saved program stops misbehaving on edit. Ids are local-only identity,
// so reassigning is safe.
function dedupeExerciseIds(workouts: WorkoutMap): WorkoutMap {
  const seen = new Set<string>();
  const out: WorkoutMap = {};
  for (const day of Object.keys(workouts)) {
    out[day] = (workouts[day] ?? []).map(ex => {
      if (!ex.id || seen.has(ex.id)) {
        const fresh = makeExerciseId();
        seen.add(fresh);
        return { ...ex, id: fresh };
      }
      seen.add(ex.id);
      return ex;
    });
  }
  return out;
}

/** Every set of an exercise on one rep mode: a target, or a range. The card's
 *  Reps header and its sheet's Rep Range both set it. */
function withRepMode(sets: ProgramSet[], mode: "target" | "range"): ProgramSet[] {
  return sets.map(s => ({ ...s, repMode: mode }));
}

// ─── Warm-up tip ──────────────────────────────────────────────────────────────

// A set's number badge, and its inset from the left of its row (the badge
// column's padding). The warm-up tip's pointer lands on the badge's centre.
const SET_BADGE_SIZE = 28;
const SET_BADGE_INSET = 10;
// The pointer is a small square turned 45°, centred on the tip's top edge;
// REACH is how far its point stands above that edge (half its diagonal).
const TIP_POINTER = 10;
const TIP_POINTER_REACH = 8;
// It unfolds this long after it mounts, so it opens in view rather than
// arriving with the page or with the exercise it's under.
const TIP_OPEN_DELAY_MS = 400;

type WarmupTipPhase = "open" | "closing";

/**
 * The first-time tip that tapping a set's number switches it between a
 * working set and a warm-up (user request, 2026-10-29). It sits under the
 * first exercise's sets on the page, pointing up at their numbers, and
 * unfolds a moment after it mounts. Once it's done with (Got it, or any set
 * switched) the screen sets it "closing": it folds away, then unmounts. It says
 * the tap reaches a set to failure, and with Settings' Drop Sets on a drop set
 * too (utils/setMarks.ts badgeAfterTap), with no order, since the top set
 * skips the drop set.
 */
function WarmupTip({ open, isDark, drops, onDone }: { open: boolean; isDark: boolean; drops: boolean; onDone: () => void }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const fill = tipFill(isDark);
  // The demo badges sit on the card's own colour, as the real ones do.
  const card = isDark ? NEU_BG_DARK : NEU_BG;
  const reveal = useReveal();
  useEffect(() => {
    if (!open) { reveal.setOpen(false); return; }
    const timer = setTimeout(() => reveal.setOpen(true), TIP_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [open, reveal]);

  return (
    <ExpandReveal progress={reveal.progress} fade={reveal.fade} open={open}>
      <View style={styles.tipWrap}>
        <View style={[styles.tipPointer, { backgroundColor: fill }]} />
        <View style={[styles.tipBox, { backgroundColor: fill }]}>
          <View style={styles.tipHead}>
            <View style={styles.tipDemo} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={[styles.exSetBadge, { backgroundColor: card, borderColor: t.div }]}>
                <Text style={[styles.exSetBadgeText, { color: t.tp }]}>1</Text>
              </View>
              <Ionicons name="swap-horizontal" size={16} color={t.ts} />
              <View style={[styles.exSetBadge, { backgroundColor: card, borderColor: WARMUP_ORANGE }]}>
                <Text style={[styles.exSetBadgeText, { color: WARMUP_ORANGE }]}>W</Text>
              </View>
            </View>
            <Text style={[styles.tipTitle, { color: t.tp }]}>Warm-up sets</Text>
          </View>
          <View style={styles.tipFoot}>
            <Text style={[styles.tipBody, { color: t.ts }]}>
              {drops
                ? "Tap a set's number to switch it between a working set, a warm-up, a set to failure and a drop set."
                : "Tap a set's number to make it a warm-up. Tap it again for a set to failure, and once more for a working set."}
            </Text>
            <BounceButton onPress={onDone} accessibilityLabel="Got it" accessibilityRole="button">
              <View style={[styles.tipBtn, cardButton(t)]}>
                <Text style={[styles.tipBtnText, { color: accentTextColor(isDark) }]}>Got it</Text>
              </View>
            </BounceButton>
          </View>
        </View>
      </View>
    </ExpandReveal>
  );
}

// ─── First-time guide pop-up ──────────────────────────────────────────────────

/**
 * A first-time guide of the builder's (tap-a-day, Add Exercise): the shared
 * guide card (components/GuideCard.tsx: glass, the X counting as Got it) in a
 * Modal of its own, which doesn't animate: the card grows in and its dim
 * fades on a layer of its own, since glass draws wrongly under a fading parent.
 */
function GuidePopup({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <GuideOverlay onClose={onClose}>{children}</GuideOverlay>
    </Modal>
  );
}

// ─── Exercise Row ─────────────────────────────────────────────────────────────

interface ExerciseRowProps {
  day: string;
  exercise: Exercise;
  exIndex: number;
  totalExercises: number;
  isDark: boolean;
  // Day-scoped handlers, all referentially stable (useCallback at the root/Step2
  // level) so the memo below can bail out. Per-exercise closures are derived
  // inside the row — inline arrows here would defeat the memo.
  onUpdateExercise: (day: string, id: string, field: keyof Exercise, value: string | number | boolean) => void;
  onUpdateExerciseSets: (day: string, id: string, sets: ProgramSet[]) => void;
  /** ··· on the card: its sheet (components/ProgramExerciseSheet.tsx), which
   *  the SCREEN owns, as every modal on it. */
  onOpenOptions: (day: string, id: string) => void;
  onEditExercise: (day: string, id: string) => void;
  onInputFocus: (nextFn: (() => void) | null, prevFn: (() => void) | null) => void;
  /** Its card is being removed, fading as it goes (CollapsibleCard): its
   *  glass dissolves meanwhile. */
  collapsing?: boolean;
  /** Lowercased exercise name → custom photo URI, for custom exercises. */
  customImageById: Record<string, string>;
  /** The warm-up tip under this exercise's sets, open or folding away: the
   *  first exercise on the page only, null on every other. */
  warmupTip: WarmupTipPhase | null;
  /** Ends the warm-up tip for good: its Got it, or any set switched. */
  onWarmupTipDone: () => void;
  /** A superset member that isn't its last: there's no rest after it in a
   *  round, so its label leaves the rest to the last (utils/supersets.ts). */
  restInRound?: boolean;
}

/**
 * Prescribed-weight input. Storage is canonical kg; the user edits in their
 * display unit. Each keystroke commits its parsed kg value immediately so the
 * fill-down reaches the sets below live (matching the reps fields). To avoid
 * mangling decimals ("2." round-tripped through the converter would drop the
 * dot), the field keeps a local display-text buffer that is never re-synced
 * while focused — the buffer re-syncs on blur and whenever the stored kg
 * changes while the field is NOT being edited (fill-down from an earlier set,
 * program load, unit toggle). Commits only fire on actual keystrokes, so an
 * untouched focus+blur can't nudge a fractional-kg value into a phantom
 * "unsaved change".
 */
function WeightSetInput({
  valueKg, isKg, onCommitKg, inputRef, onFocus, style, placeholderColor,
}: {
  valueKg: string | undefined;
  isKg: boolean;
  onCommitKg: (kg: string) => void;
  inputRef: (r: TextInputInstance | null) => void;
  onFocus: () => void;
  style: any;
  placeholderColor: string;
}) {
  const [text, setText] = useState(() => formatWeightForDisplay(valueKg ?? "", isKg));
  const isFocused = useRef(false);
  useEffect(() => {
    if (isFocused.current) return;
    setText(formatWeightForDisplay(valueKg ?? "", isKg));
  }, [valueKg, isKg]);
  return (
    <TextInput
      ref={inputRef}
      style={style}
      value={text}
      onChangeText={typed => {
        // Its decimal mark a point, whatever the phone's region types
        // (utils/units.ts typedNumber).
        const v = typedNumber(typed);
        setText(v);
        onCommitKg(parseWeightToKg(v, isKg));
      }}
      onEndEditing={() => {
        isFocused.current = false;
        // Re-sync the buffer to the canonical display form ("080" → "80").
        setText(formatWeightForDisplay(valueKg ?? "", isKg));
      }}
      placeholder="—"
      placeholderTextColor={placeholderColor}
      keyboardType="decimal-pad"
      selectTextOnFocus
      onFocus={() => { isFocused.current = true; onFocus(); }}
    />
  );
}

// Memoized: a keystroke in one exercise's set input must re-render only that
// exercise's row, not every row in the day. All function props are stable, and
// updateExerciseSets preserves the identity of untouched Exercise objects, so
// the shallow compare bails for every row except the one being edited.
const ExerciseRow = memo(function ExerciseRow({ day, exercise, exIndex, totalExercises, isDark, onUpdateExercise, onUpdateExerciseSets, onOpenOptions, onEditExercise, onInputFocus, customImageById, warmupTip, onWarmupTipDone, restInRound = false, collapsing = false }: ExerciseRowProps) {
  const router = useRouter();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { isKg } = useUnit();
  const divider = isDark ? "rgba(255,255,255,0.12)" : t.div;
  // The target boxes, as the Workout tab draws a set's boxes (setInputSurface).
  const inputSurface = setInputSurface(t, isDark);
  const restSecs = exercise.restSeconds ?? 0;
  const sets = normaliseSets(exercise);

  const exId = exercise.id;
  const onUpdate = useCallback((field: keyof Exercise, value: string | number | boolean) => {
    onUpdateExercise(day, exId, field, value);
  }, [onUpdateExercise, day, exId]);
  const onUpdateSets = useCallback((next: ProgramSet[]) => {
    onUpdateExerciseSets(day, exId, next);
  }, [onUpdateExerciseSets, day, exId]);

  const [collapsingSetIdx, setCollapsingSetIdx] = useState<number | null>(null);
  // Removing a set must not hinge on the collapse animation finishing either.
  // The Remove Set button is disabled while a collapse is pending, so a
  // withTiming that never reported `finished` left the row invisible AND the
  // button dead for the rest of the session. The ref latch keeps the animation
  // callback and the safety timer from both trimming a set.
  // The sets as of the last commit, for the timer that trims one. Kept up in a
  // layout effect rather than written during render, which keeps the React
  // Compiler off the whole row.
  const setsRef = useRef(sets);
  useLayoutEffect(() => { setsRef.current = sets; }, [sets]);
  const setRemovalPending = useRef(false);
  const setCollapseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitRemoveSet = useCallback(() => {
    if (!setRemovalPending.current) return;
    setRemovalPending.current = false;
    if (setCollapseTimer.current) { clearTimeout(setCollapseTimer.current); setCollapseTimer.current = null; }
    setCollapsingSetIdx(null);
    onUpdateSets(setsRef.current.slice(0, -1));
  }, [onUpdateSets]);
  const startRemoveSet = useCallback(() => {
    if (setsRef.current.length <= 1 || setRemovalPending.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRemovalPending.current = true;
    setCollapsingSetIdx(setsRef.current.length - 1);
    setCollapseTimer.current = setTimeout(commitRemoveSet, 340);
  }, [commitRemoveSet]);
  useEffect(() => () => { if (setCollapseTimer.current) clearTimeout(setCollapseTimer.current); }, []);

  // The set just added grows open (CollapsibleCard, which reads `expanding` as
  // it mounts), as tall as a set row was measured. Both in state, set as the
  // count changes, not refs read during render.
  const [setCount, setSetCount] = useState(sets.length);
  const [newlyAddedIdx, setNewlyAddedIdx] = useState<number | null>(null);
  if (sets.length !== setCount) {
    setSetCount(sets.length);
    setNewlyAddedIdx(sets.length > setCount ? sets.length - 1 : null);
  }
  const [setRowHeight, setSetRowHeight] = useState(0);

  // Refs for keyboard prev/next navigation across set inputs
  const weightRefs  = useRef<Array<TextInputInstance | null>>([]);
  const repsRefs    = useRef<Array<TextInputInstance | null>>([]);
  const repsMaxRefs = useRef<Array<TextInputInstance | null>>([]);

  // Set labels: W, the straight sets numbered, D for a drop set
  // (utils/setMarks.ts).
  const labels = setLabels(sets);
  // Its Target Effort, on a line of its own under the name. Beside its rest
  // above the name, "EXERCISE 3 OF 8 · REST 2m 30s · RPE 8" needed 233pt of a
  // 375pt phone's 195, so the target was the part cut to "…".
  const { scale: effortScale, drops } = useContext(SetLoggingContext);
  // What a tap on a set's number makes it: 1 → W → F → D → 1, the D with Drop
  // Sets on and never on a hold (utils/setMarks.ts badgeAfterTap).
  const tapOpts = { drops, hold: !!exercise.isIsometric };
  const target = effortTargetOf(sets);
  const targetLine = target === null ? "" : target === "varies" ? "EFFORT VARIES" : `TARGET ${effortTargetText(target, effortScale).toUpperCase()}`;

  // "Fill down" (utils/setRows.ts fillDownRows): typing a value into a set
  // applies it to that set and the sets BELOW it of its kind (a warm-up's to
  // warm-ups, a working set's to working sets) that are empty or still hold
  // what this one held, leaving sets above, and any with a number of their
  // own, untouched. Lets the user enter one value instead of repeating it per
  // set; a warm-up's weight typed after the working sets' used to make them
  // all the warm-up's. `field` is the one being typed, `patch` what it writes.
  // Used for the numeric fields (weight/reps/range), NOT the type toggle — that
  // stays a single-set edit via patchSet.
  const fillDown = useCallback((idx: number, field: "weightKg" | "reps" | "repsMin" | "repsMax", patch: Partial<ProgramSet>) => {
    // A drop set fills drop sets, never the straight sets (utils/setRows.ts RowKind).
    const fill = fillDownRows(sets, idx, s => (s.drop ? "drop" : s.type), s => s[field] ?? "");
    onUpdateSets(sets.map((s, i) => (fill[i] ? { ...s, ...patch } : s)));
  }, [sets, onUpdateSets]);

  // Rep mode is a single per-exercise choice: the header toggle, or Rep Range
  // in the card's ··· sheet. The second box springs open or shut from the
  // mode itself, so it does the same whichever of the two changed it.
  const currentRepMode: "target" | "range" = sets[0]?.repMode ?? "target";
  const RANGE_EXTENSION_WIDTH = 72;
  const rangeProgress = useSharedValue(currentRepMode === "range" ? 1 : 0);
  useEffect(() => {
    rangeProgress.set(withSpring(currentRepMode === "range" ? 1 : 0, { damping: 22, stiffness: 300, mass: 0.9 }));
  }, [currentRepMode, rangeProgress]);
  const rangeOuterStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.max(0, rangeProgress.value));
    return { width: p * RANGE_EXTENSION_WIDTH };
  });
  const rangeInnerStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.max(0, rangeProgress.value));
    return { opacity: p, transform: [{ scaleX: Math.max(p, 0.001) }] };
  });

  const toggleAllRepMode = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onUpdateSets(withRepMode(sets, currentRepMode === "target" ? "range" : "target"));
  }, [currentRepMode, sets, onUpdateSets]);


  return (
    // NOTE: no `layout` animation here. A view with LinearTransition has its frame
    // managed by Reanimated and will NOT live-reflow when a descendant's animated
    // height changes — it freezes until the next commit. That froze the card body
    // during a set's CollapsibleCard collapse/expand, so everything below jumped
    // only after the animation finished (two-phase). A plain View follows the
    // collapse live, in one smooth phase (matches the working workout.tsx layout).
    <View style={styles.exRowWrap}>
      {/* Row 1: thumbnail + name + ··· (the exercise's sheet: rest, Rep
          Range, Timed Hold, move, change, remove; user request, 2026-11-07:
          the bin, rest chip, move handle and Reps / Hold were all across the
          card, and Reps / Hold was rarely used). */}
      <View style={styles.exTopRow}>
        {/* Tap the thumbnail → that exercise's summary page (with a button on to
            full history). The name (next to it) still opens the edit panel. */}
        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.navigate({ pathname: "/exercise-summary", params: exerciseSummaryParams(exercise) });
          }}
          activeOpacity={0.7}
          accessibilityLabel={`View ${exercise.name} summary`}
          accessibilityRole="button"
        >
          <ExerciseImage
            exerciseId={exerciseIdByName(exercise.name) ?? ""}
            overrideUri={customImageById[exerciseIdentity(exercise)]}
            variant="thumb"
            size={52}
            radius={12}
            backgroundColor={t.div}
            fallbackColor={t.ts}
          />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onEditExercise(day, exId)} activeOpacity={0.7} style={styles.exNameBtn}>
          {/* Its rest, quietly, now its button is in the sheet (user pick,
              2026-11-07); nothing when it has none. */}
          <Text style={[styles.exNumLabel, { color: t.ts }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
            EXERCISE {exIndex + 1} OF {totalExercises}{restSecs > 0 && !restInRound ? ` · REST ${formatRest(restSecs)}` : ""}
          </Text>
          {/* Two lines before an ellipsis (user request, 2026-11-05: long names
              ended in "…"), tight enough that two barely outgrow the photo;
              a longer custom name shrinks a little first. */}
          <Text
            style={[styles.exName, { color: t.tp }]}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            ellipsizeMode="tail"
          >
            {exercise.name}
          </Text>
          {targetLine ? (
            <Text style={[styles.exNumLabel, { color: t.ts }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {targetLine}
            </Text>
          ) : null}
        </TouchableOpacity>
        {/* As the Workout tab card's ···. */}
        <TouchableOpacity
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onOpenOptions(day, exId); }}
          activeOpacity={0.7}
          style={styles.exMoreBtn}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityLabel={`${exercise.name} options`}
          accessibilityRole="button"
        >
          <Ionicons name="ellipsis-horizontal" size={22} color={t.ts} />
        </TouchableOpacity>
      </View>

      {/* Coaching notes */}
      <View style={[styles.exNotesRow, { borderTopColor: divider }]}>
        <TextInput
          style={[styles.exNotesInput, { color: t.tp }]}
          value={exercise.programNotes ?? ""}
          onChangeText={v => onUpdate("programNotes", v)}
          placeholder="Add Exercise Notes..."
          placeholderTextColor={t.ts}
          multiline
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
        />
      </View>

      {/* Column headers */}
      <View style={[styles.exSetHeaderRow, { borderTopColor: divider }]}>
        <View style={styles.exSetBadgeCol}>
          <Text style={[styles.exSetHeaderLabel, { color: t.ts, width: SET_BADGE_SIZE, textAlign: "center" }]}>Set</Text>
        </View>
        <View style={[styles.exSetValueCol, { flexDirection: "column", alignItems: "center", gap: 1 }]}>
          <Text style={[styles.exSetTargetLabel, { color: t.ts }]}>Target</Text>
          <Text style={[styles.exSetHeaderLabel, { color: t.ts }]}>{"Weight"}</Text>
        </View>
        <TouchableOpacity
          style={[styles.exSetValueCol, styles.exSetColRep, styles.exSetHeaderToggle, { flexDirection: "column", alignItems: "center", gap: 1 }]}
          onPress={toggleAllRepMode}
          activeOpacity={0.7}
        >
          <Text style={[styles.exSetTargetLabel, { color: t.ts }]}>Target</Text>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Ionicons name="chevron-down" size={12} color="transparent" style={{ marginRight: 2 }} />
            <Text style={[styles.exSetHeaderLabel, { color: t.ts }]}>
              {exercise.isIsometric
                ? (currentRepMode === "range" ? "Hold Range" : "Hold")
                : (currentRepMode === "range" ? "Rep Range" : "Reps")}
            </Text>
            <Ionicons name="chevron-down" size={12} color={t.ts} style={{ marginLeft: 2 }} />
          </View>
        </TouchableOpacity>
      </View>

      {/* Set rows */}
      {sets.map((set, idx) => {
        const isWarmup = set.type === "warmup";
        const isDrop = isDropSet(set);
        // To be taken to failure (ProgramSet.failure): its number stays, a
        // red F on the badge's corner, as the client sees it (components/
        // FailureTag; user picks, 2026-12-09, the Failure Sets canvas, B and T1).
        const toFailure = isFailureSet(set);
        const label = labels[idx];
        const repMode = set.repMode ?? currentRepMode;
        const spoken = isWarmup ? "Warm-up set" : isDrop ? "Drop set" : `Set ${label}${toFailure ? ", to failure" : ""}`;
        return (
          <CollapsibleCard
            key={idx}
            isCollapsing={idx === collapsingSetIdx}
            onCollapsed={commitRemoveSet}
            expanding={idx === newlyAddedIdx}
            naturalHeight={idx === newlyAddedIdx ? setRowHeight : undefined}
          >
          <View
            style={[styles.exSetRow, { borderTopColor: divider }]}
            onLayout={(idx !== newlyAddedIdx && idx !== collapsingSetIdx) ? e => { const h = e.nativeEvent.layout.height; if (h > 0) setSetRowHeight(h); } : undefined}
          >
            {/* Set type badge */}
            <View style={styles.exSetBadgeCol}>
              <TouchableOpacity repeat
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  // A working set to W, W to a set to failure (F), F to a drop
                  // set (D) with Drop Sets on and a straight set before it
                  // (else back to a straight set), and D to a straight set: the
                  // exercise's effort target goes with the switch
                  // (utils/setMarks.ts withBadgeTapped).
                  onUpdateSets(withBadgeTapped(sets, idx, tapOpts));
                  // Switching a set is what the warm-up tip teaches, so it's done with.
                  onWarmupTipDone();
                }}
                style={[styles.exSetBadge, { borderColor: isWarmup ? WARMUP_ORANGE : isDrop ? dropTextColor(isDark) : divider }]}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${spoken}, make it ${badgeInWords(badgeAfterTap(sets, idx, tapOpts))}`}
              >
                <Text style={[styles.exSetBadgeText, { color: isWarmup ? WARMUP_ORANGE : isDrop ? dropTextColor(isDark) : t.tp }]}>{label}</Text>
                <FailureTag show={toFailure} on="badge" />
              </TouchableOpacity>
            </View>

            {/* Weight column */}
            <View style={styles.exSetValueCol}>
              <View style={[styles.exSetInputBox, inputSurface]}>
                <WeightSetInput
                  inputRef={r => { weightRefs.current[idx] = r; }}
                  style={[styles.exSetInputText, { color: t.tp }]}
                  placeholderColor={t.ts}
                  valueKg={set.weightKg}
                  isKg={isKg}
                  // With the unit it was typed in, so it reads as typed for
                  // whoever sees the program (fill-down carries it too).
                  onCommitKg={kg => fillDown(idx, "weightKg", { weightKg: kg, weightUnit: unitOf(isKg) })}
                  onFocus={() => {
                    const next = () => repsRefs.current[idx]?.focus();
                    const prev = idx > 0
                      ? (currentRepMode === "range"
                          ? () => repsMaxRefs.current[idx - 1]?.focus()
                          : () => repsRefs.current[idx - 1]?.focus())
                      : null;
                    onInputFocus(next, prev);
                  }}
                />
              </View>
            </View>

            {/* Rep column */}
            <View style={[styles.exSetValueCol, styles.exSetColRep]}>
              <View style={[styles.exSetInputBox, inputSurface]}>
                <TextInput
                  ref={r => { repsRefs.current[idx] = r; }}
                  style={[styles.exSetInputText, { color: t.tp }]}
                  value={repMode === "target" ? (set.reps ?? "") : (set.repsMin ?? "")}
                  onChangeText={typed => {
                    const v = typedNumber(typed);
                    if (repMode === "target") fillDown(idx, "reps", { reps: v });
                    else fillDown(idx, "repsMin", { repsMin: v });
                  }}
                  placeholder="—"
                  placeholderTextColor={t.ts}
                  keyboardType={exercise.isIsometric ? "number-pad" : "decimal-pad"}
                  selectTextOnFocus
                  onFocus={() => {
                    const next = currentRepMode === "range"
                      ? () => repsMaxRefs.current[idx]?.focus()
                      : (idx < sets.length - 1 ? () => weightRefs.current[idx + 1]?.focus() : null);
                    const prev = () => weightRefs.current[idx]?.focus();
                    onInputFocus(next, prev);
                  }}
                />
              </View>
              <Reanimated.View style={[{ overflow: "hidden" }, rangeOuterStyle]}>
                <Reanimated.View style={[{ flexDirection: "row", alignItems: "center", width: RANGE_EXTENSION_WIDTH, transformOrigin: "left" }, rangeInnerStyle]}>
                  <Text style={{ color: t.ts, fontSize: 13, fontFamily: FontFamily.semibold, marginHorizontal: 4 }}>–</Text>
                  <View style={[styles.exSetInputBox, inputSurface]}>
                    <TextInput
                      ref={r => { repsMaxRefs.current[idx] = r; }}
                      style={[styles.exSetInputText, { color: t.tp }]}
                      value={set.repsMax ?? ""}
                      onChangeText={typed => fillDown(idx, "repsMax", { repsMax: typedNumber(typed) })}
                      placeholder="—"
                      placeholderTextColor={t.ts}
                      keyboardType="number-pad"
                      selectTextOnFocus
                      onFocus={() => {
                        const next = idx < sets.length - 1 ? () => weightRefs.current[idx + 1]?.focus() : null;
                        const prev = () => repsRefs.current[idx]?.focus();
                        onInputFocus(next, prev);
                      }}
                    />
                  </View>
                </Reanimated.View>
              </Reanimated.View>
            </View>
          </View>
          </CollapsibleCard>
        );
      })}

      {warmupTip && <WarmupTip open={warmupTip === "open"} isDark={isDark} drops={drops} onDone={onWarmupTipDone} />}

      {/* Add / Remove row: glass over the card's button colour, as the notes
          box's Reuse and Undo are (user request, 2026-12-23: "the remove set
          and add set buttons are not glass"); below iOS 26 the card's button
          as before. The card fades as it's removed (CollapsibleCard), and
          glass under a fade draws wrongly, so its glass dissolves in the same
          time. */}
      <View style={[styles.exAddRemoveRow, { borderTopColor: divider }]}>
        <GlassButton
          pill
          size={ADD_REMOVE_H}
          under={t.cardCtrl}
          solidStyle={cardButton(t)}
          shown={GLASS ? !collapsing : undefined}
          dissolve={CARD_FADE_MS}
          disabled={sets.length <= 1}
          onPress={startRemoveSet}
          style={styles.exRemoveWrap}
          contentStyle={styles.exAddRemoveBtn}
          accessibilityLabel="Remove set"
        >
          <Ionicons name="remove" size={14} color={t.ts} />
          <Text style={[styles.exAddRemoveText, { color: t.ts }]}>Remove Set</Text>
        </GlassButton>
        <GlassButton
          pill
          size={ADD_REMOVE_H}
          under={t.cardCtrl}
          solidStyle={cardButton(t)}
          shown={GLASS ? !collapsing : undefined}
          dissolve={CARD_FADE_MS}
          // Duplicate the last straight set's targets so a typed value carries
          // into new sets (never a warm-up's or a drop set's), put before the
          // drop set the exercise ends with (utils/setMarks.ts
          // withStraightSetAdded).
          onPress={() => onUpdateSets(withStraightSetAdded(sets))}
          style={styles.exAddWrap}
          contentStyle={styles.exAddRemoveBtn}
          accessibilityLabel="Add set"
        >
          {/* GREEN words, not a green fill: the summary FAB and the
              add-exercise button on this screen are both green, and a third
              would leave nothing reading as the primary action. */}
          <Ionicons name="add" size={14} color={accentTextColor(isDark)} />
          <Text style={[styles.exAddRemoveText, { color: accentTextColor(isDark) }]}>Add Set</Text>
        </GlassButton>
      </View>

    </View>
  );
});

/** How much of the green buttons' green is behind From Other Programs' glass
 *  (user pick A, 2026-12-23). */
const REUSE_BRAND_STRENGTH = 0.8;

/** Add Set and Remove Set's height: as they were, 10pt above and below their
 *  13pt words. */
const ADD_REMOVE_H = 38;

// ─── Stepper ──────────────────────────────────────────────────────────────────

/** A stepper's − and +. */
const STEP_BTN = 36;

function Stepper({
  label, value, onDecrement, onIncrement, isDark, atMin = false,
}: {
  label: string; value: number;
  onDecrement: () => void; onIncrement: () => void; isDark: boolean;
  /** As low as it goes: the minus is dimmed (a tap still does nothing). */
  atMin?: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <NeuCard dark={isDark} radius={16} style={styles.stepperCard}>
      <View style={styles.stepperInner}>
        <Text style={[styles.fieldLabel, { color: t.ts }]}>{label}</Text>
        <View style={styles.stepperControls}>
          {/* Round glass buttons on the card, as Add Set is (user request,
              2026-12-23); the solid ones below iOS 26 cardButton's. At its
              lowest the minus is off, its icon faded, never its glass. */}
          <GlassButton
            repeat
            size={STEP_BTN}
            under={t.cardCtrl}
            solidStyle={cardButton(t)}
            disabled={atMin}
            onPress={onDecrement}
            accessibilityLabel={`Fewer ${label.toLowerCase()}`}
          >
            {ink => <Ionicons name="remove" size={18} color={ink} />}
          </GlassButton>
          <Text style={[styles.stepValue, { color: t.tp }]}>{value}</Text>
          <GlassButton
            repeat
            size={STEP_BTN}
            under={t.cardCtrl}
            solidStyle={cardButton(t)}
            onPress={onIncrement}
            accessibilityLabel={`More ${label.toLowerCase()}`}
          >
            {ink => <Ionicons name="add" size={18} color={ink} />}
          </GlassButton>
        </View>
      </View>
    </NeuCard>
  );
}

// ─── Step Indicator ───────────────────────────────────────────────────────────

/** A step's dot: glass on iOS 26 (user request and pick A, 2026-12-23, of
 *  four tried on the phone: "Not sure what colour"): a step reached is the
 *  green buttons' green to light blue behind clear glass, its number white;
 *  one not reached yet grey behind the same glass. Not picked: mint glass with
 *  a green number (B), clear glass with a green number (C), the app's green
 *  behind glass (D). Below iOS 26, the solid dot it was. Never faded by its
 *  opacity: a step not open yet fades its number alone. */
function StepDot({ n, reached, off, isDark, muted, divider, rim }: {
  n: 1 | 2;
  /** On it, or past it: in the colour. */
  reached: boolean;
  /** Can't be gone to yet. */
  off: boolean;
  isDark: boolean;
  muted: string;
  divider: string;
  rim: string;
}) {
  if (!GLASS) {
    return (
      <View style={[styles.stepDot, reached ? {
        backgroundColor: ACCT,
        borderColor: rim,
        shadowColor: ACCT,
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: glowOpacity(0.55, isDark),
        shadowRadius: 8,
      } : { backgroundColor: divider, borderColor: rim }]}>
        <Text style={[styles.stepDotText, { color: reached ? ON_FILL : muted }]}>{n}</Text>
      </View>
    );
  }
  // Reached: GlassOrb's own green to light blue (brand). Not yet: grey, no glow.
  return (
    <GlassOrb
      size={STEP_DOT}
      color={ACCT}
      fill={divider}
      brand={reached}
      colors={reached ? undefined : [divider, divider]}
      glow={reached ? undefined : null}
      dimmed={off}
    >
      <Text style={[styles.stepDotText, { color: reached ? ON_FILL : muted }]}>{n}</Text>
    </GlassOrb>
  );
}

/** A step dot's size. */
const STEP_DOT = 28;

function StepIndicator({ step, isDark, canStep2, onStepPress }: {
  step: 1 | 2;
  isDark: boolean;
  canStep2: boolean;
  onStepPress: (s: 1 | 2) => void;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  // The green aurora glows behind this indicator, so light mode needs stronger
  // colors than the usual pale grays / bright ACCT: a deeper green for the
  // text, a translucent slate for inactive parts, and a frosted white rim on
  // the dots to lift them off the tint (same rim as the Home orbs). The line,
  // once on Workouts, is the page's ink, black on light (user request,
  // 2026-10-29: in ACCT_DEEP it read mustardy, and ACCT_INK was too dark a green).
  const accent  = isDark ? ACCT : ACCT_DEEP;
  const divider = isDark ? "rgba(255,255,255,0.12)" : "rgba(45,55,72,0.18)";
  const muted   = isDark ? t.ts : "rgba(45,55,72,0.55)";
  const rim     = isDark ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.9)";
  return (
    <View style={styles.stepIndicatorWrap}>
      <View style={[styles.stepLine, { backgroundColor: step === 2 ? t.tp : divider }]} />
      <View style={styles.stepIndicatorRow}>
        <BounceButton style={styles.stepItem} onPress={() => onStepPress(1)} accessibilityLabel="Go to setup" accessibilityRole="button">
          <StepDot n={1} reached off={false} isDark={isDark} muted={muted} divider={divider} rim={rim} />
          <Text style={[styles.stepDotLabel, { color: accent }]}>Setup</Text>
        </BounceButton>
        <BounceButton
          // Off, its words fade and its dot's number, never the dot's glass.
          style={[styles.stepItem, !canStep2 && !GLASS && { opacity: 0.4 }]}
          onPress={() => canStep2 && onStepPress(2)}
          accessibilityLabel="Go to workouts"
          accessibilityRole="button"
        >
          <StepDot n={2} reached={step === 2} off={!canStep2 && GLASS} isDark={isDark} muted={muted} divider={divider} rim={rim} />
          <Text style={[styles.stepDotLabel, { color: step === 2 ? accent : muted }, !canStep2 && GLASS && { opacity: 0.4 }]}>Workouts</Text>
        </BounceButton>
      </View>
    </View>
  );
}

/** Where a day came from (utils/reuseDays.ts): the bookmark for a saved
 *  workout, the layers (Progress's program icon, its filter docked) for a day
 *  of another program. Outlines both, the bookmark as on Save Workout (user
 *  decision, 2026-11-22: a filled bookmark beside the outline layers looked
 *  out of place). */
function FromMark({ kind, isDark, size = 13, label, color }: { kind: "saved" | "program"; isDark: boolean; size?: number; label?: string; color?: string }) {
  return (
    <Ionicons
      name={kind === "saved" ? "bookmark-outline" : "layers-outline"}
      size={size}
      color={color ?? accentTextColor(isDark)}
      accessibilityLabel={label}
    />
  );
}

// ─── Step 1 ───────────────────────────────────────────────────────────────────

function Step1({
  name, setName,
  totalWeeks, setTotalWeeks, minWeeks, weeksNote,
  cycleDays, onCycleDaysChange,
  cyclePattern, isTrainingDay, onToggleDay, onSetDayName,
  onInputFocus,
  programCount, savedCount, onReuse, cameFrom,
  isDark,
}: {
  name: string; setName: (v: string) => void;
  totalWeeks: number; setTotalWeeks: (v: number) => void;
  /** The fewest weeks it can be: the week a program already run has reached
   *  (utils/programLifecycle.ts minTotalWeeks), else 1. */
  minWeeks: number;
  /** Under the steppers: when it finishes, and why it goes no shorter. */
  weeksNote: string | null;
  cycleDays: number; onCycleDaysChange: (v: number) => void;
  cyclePattern: string[]; isTrainingDay: boolean[];
  onToggleDay: (i: number) => void; onSetDayName: (i: number, t: string) => void;
  /** The floating keyboard bar's back / forward arrows (see handleInputFocus). */
  onInputFocus: (nextFn: (() => void) | null, prevFn: (() => void) | null) => void;
  /** Reusing a day (utils/reuseDays.ts): the card above the cycle, From Other
   *  Programs while a program has a day to copy, From Saved Workouts while one
   *  is saved. Neither, no card. */
  programCount: number;
  savedCount: number;
  onReuse: (from: ReuseStep) => void;
  /** Where each day came from (utils/reuseDays.ts dayFrom): its mark. */
  cameFrom: ReadonlyMap<number, DaySource>;
  isDark: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const divider = isDark ? "rgba(255,255,255,0.12)" : t.div;
  const nameInputRef = useRef<TextInputInstance | null>(null);
  const dayInputRefs = useRef<Array<TextInputInstance | null>>([]);

  /**
   * The keyboard bar's arrows step through the WORKOUT days' names, top to
   * bottom, with the program name above the first. A rest day has no name
   * field, so it's skipped: the nearest day that has one in that direction is
   * where the arrow goes. They used to sit greyed out on this step, since only
   * Step 2's set fields told the bar where to go.
   *
   * Looked up from the refs when pressed, not when focused, so toggling a day
   * to Rest or back while typing can't leave an arrow pointing at a field
   * that's gone.
   */
  const dayAfter = useCallback((from: number, step: 1 | -1): number | null => {
    const refs = dayInputRefs.current;
    for (let j = from + step; j >= 0 && j < refs.length; j += step) {
      if (refs[j]) return j;
    }
    return null;
  }, []);
  const focusDayAfter = useCallback((from: number, step: 1 | -1) => {
    const j = dayAfter(from, step);
    if (j !== null) dayInputRefs.current[j]?.focus();
    else if (step === -1) nameInputRef.current?.focus();
  }, [dayAfter]);
  const registerDayNav = useCallback((i: number) => {
    onInputFocus(
      dayAfter(i, 1) !== null ? () => focusDayAfter(i, 1) : null,
      () => focusDayAfter(i, -1),
    );
  }, [onInputFocus, dayAfter, focusDayAfter]);
  const registerNameNav = useCallback(() => {
    onInputFocus(dayAfter(-1, 1) !== null ? () => focusDayAfter(-1, 1) : null, null);
  }, [onInputFocus, dayAfter, focusDayAfter]);
  const hasRendered = useRef(false);
  useEffect(() => { hasRendered.current = true; }, []);
  // The day just added grows open, as tall as a day row was measured: in
  // state, set as the count changes, as the exercise rows' sets are.
  const [dayCount, setDayCount] = useState(cycleDays);
  const [expandingIdx, setExpandingIdx] = useState<number | null>(null);
  if (cycleDays !== dayCount) {
    setDayCount(cycleDays);
    setExpandingIdx(cycleDays > dayCount ? cycleDays - 1 : null);
  }
  const [cycleCollapsingIdx, setCycleCollapsingIdx] = useState<number | null>(null);
  const pendingCycleDays = useRef<number | null>(null);
  const [dayRowHeight, setDayRowHeight] = useState(0);

  const handleCycleDecrement = useCallback(() => {
    if (cycleCollapsingIdx !== null) return;
    const next = clamp(cycleDays - 1, 2, 14);
    setCycleCollapsingIdx(cycleDays - 1);
    pendingCycleDays.current = next;
  }, [cycleDays, cycleCollapsingIdx]);

  const handleCycleCollapsed = useCallback(() => {
    const next = pendingCycleDays.current;
    if (next === null) return;
    pendingCycleDays.current = null;
    setCycleCollapsingIdx(null);
    onCycleDaysChange(next);
  }, [onCycleDaysChange]);
  const trainingIndices = cyclePattern.map((_, i) => i).filter(i => isTrainingDay[i]);

  // One of the card's two buttons: its icon (the day marks', so a day copied
  // shows where from in the same picture), what it does, a chevron to its
  // sheet.
  const reuseRow = (from: ReuseStep, title: string, sub: string, lined: boolean) => (
    <BounceButton key={from} onPress={() => onReuse(from)} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`}>
      <View style={[styles.reuseRow, lined && { borderTopWidth: 1, borderTopColor: t.div }]}>
        {/* Glass on iOS 26 (components/GlassOrb.tsx): From Other Programs in
            the green buttons' green to light blue, its icon white (user
            request, 2026-12-23: "our blue/green glass"), at 80% so the glass
            reads clearer (pick A of 100, 80, 65 and 50%, "a little clearer"),
            From Saved Workouts the green. */}
        <GlassOrb size={36} color={ACCT} fill={`${ACCT}24`} brand={from === "programs"} strength={REUSE_BRAND_STRENGTH}>
          <FromMark
            kind={from === "saved" ? "saved" : "program"}
            size={18}
            isDark={isDark}
            color={from === "programs" && GLASS ? ON_FILL : undefined}
          />
        </GlassOrb>
        <View style={styles.reuseText}>
          <Text style={[styles.reuseTitle, { color: t.tp }]}>{title}</Text>
          <Text style={[styles.reuseSub, { color: t.ts }]}>{sub}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={t.ts} />
      </View>
    </BounceButton>
  );

  return (
    <>
      <Text style={[styles.sectionHeading, { color: t.tp }]}>Program Name</Text>
      <NeuCard dark={isDark} radius={16} style={styles.inputCard}>
        <TextInput
          ref={nameInputRef}
          style={[styles.textInput, { color: t.tp }]}
          placeholder="e.g. Push Pull Legs (PPL)"
          placeholderTextColor={t.ts}
          value={name}
          onChangeText={setName}
          onFocus={registerNameNav}
          returnKeyType="done"
          autoCapitalize="words"
        />
      </NeuCard>

      <View style={styles.stepperRow}>
        <View style={{ flex: 1 }}>
          <Stepper
            label="TOTAL WEEKS"
            value={totalWeeks}
            onDecrement={() => setTotalWeeks(clamp(totalWeeks - 1, minWeeks, 52))}
            onIncrement={() => setTotalWeeks(clamp(totalWeeks + 1, minWeeks, 52))}
            isDark={isDark}
            atMin={totalWeeks <= minWeeks}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Stepper
            label="CYCLE DAYS"
            value={cycleDays}
            onDecrement={handleCycleDecrement}
            onIncrement={() => onCycleDaysChange(cycleDays + 1)}
            isDark={isDark}
          />
        </View>
      </View>
      {weeksNote ? <Text style={[styles.weeksNote, { color: t.ts }]}>{weeksNote}</Text> : null}

      {/* Reusing a day (user request and picks, 2026-11-22, the Saved
          Workouts canvas's row 4): above the cycle, two buttons so the card
          never grows however many programs or saved workouts there are, each
          opening the ReuseDaySheet. A button with nothing behind it isn't
          there; with neither, no card. */}
      {programCount > 0 || savedCount > 0 ? (
        <NeuCard dark={isDark} radius={16} style={styles.reuseCard}>
          <View style={styles.reuseList}>
            {programCount > 0 ? reuseRow("programs", "From Other Programs", "Copy a day from one of your programs", false) : null}
            {savedCount > 0 ? reuseRow("saved", "From Saved Workouts", `${savedCount} of ${SAVED_WORKOUTS_MAX} saved`, programCount > 0) : null}
          </View>
        </NeuCard>
      ) : null}

      <Text style={[styles.sectionHeading, { color: t.tp }]}>Cycle Pattern</Text>
      <NeuCard dark={isDark} radius={16} style={styles.cycleCard}>
        <View style={styles.cycleCardInner}>
          {cyclePattern.map((day, i) => {
            const isTraining = isTrainingDay[i];
            return (
              <Reanimated.View key={i}>
              <CollapsibleCard
                isCollapsing={cycleCollapsingIdx === i}
                onCollapsed={handleCycleCollapsed}
                expanding={expandingIdx === i}
                naturalHeight={i === expandingIdx ? dayRowHeight : undefined}
              >
              <View
                onLayout={e => {
                  const h = e.nativeEvent.layout.height;
                  if (h > 0 && i !== expandingIdx) setDayRowHeight(h);
                }}
                style={[
                  styles.dayRow,
                  i > 0 && { borderTopWidth: 1, borderTopColor: divider },
                ]}
              >
                <Text style={[styles.dayLabel, { color: t.ts }]}>Day {i + 1}</Text>
                <View style={styles.nameArea}>
                  {isTraining ? (
                    <>
                      <TextInput
                        ref={(r) => { dayInputRefs.current[i] = r; }}
                        style={[styles.dayNameInput, { color: t.tp }]}
                        value={day}
                        onChangeText={(text) => onSetDayName(i, text)}
                        onFocus={() => registerDayNav(i)}
                        placeholder="Workout"
                        placeholderTextColor={t.ts}
                        returnKeyType={trainingIndices.at(-1) === i ? "done" : "next"}
                        onSubmitEditing={() => {
                          const pos = trainingIndices.indexOf(i);
                          const nextIdx = trainingIndices[pos + 1];
                          if (nextIdx !== undefined) dayInputRefs.current[nextIdx]?.focus();
                        }}
                      />
                      {/* Where it came from, while it's still as it was
                          copied (utils/reuseDays.ts). */}
                      {(() => {
                        const src = cameFrom.get(i);
                        if (!src) return null;
                        return src.from.kind === "saved"
                          ? <FromMark kind="saved" isDark={isDark} label="From a saved workout" />
                          : <FromMark kind="program" isDark={isDark} label={`From ${src.from.programName}`} />;
                      })()}
                      <PenIcon size={12} color={t.ts} />
                      {/* Absolutely positioned — zero layout impact, text stays centred */}
                      <View style={[styles.nameUnderline, { backgroundColor: t.ts }]} />
                    </>
                  ) : (
                    <Text style={[styles.restLabel, { color: t.ts }]}>Rest</Text>
                  )}
                </View>
                <DayTypeToggle
                  training={isTraining}
                  onPress={() => onToggleDay(i)}
                  restFill={divider}
                  gone={cycleCollapsingIdx === i}
                  arriving={expandingIdx === i}
                />
              </View>
              </CollapsibleCard>
              </Reanimated.View>
            );
          })}
        </View>
      </NeuCard>
      {/* A training day called Rest (in any case) would save as a rest day
          (utils/programDays.ts readsAsRest): why Next stays dim. Under the
          card, not in a row, whose height the add-a-day animation measures. */}
      {(() => {
        const at = cyclePattern.findIndex((n, i) => isTrainingDay[i] && readsAsRest(n));
        return at >= 0 ? (
          <Text style={[styles.restNameNote, { color: dangerTextColor(isDark) }]}>
            {`Day ${at + 1}: ${REST_NAME_TAKEN}`}
          </Text>
        ) : null;
      })()}

      {/* No "Next" button down here any more — it's a floating pill at the
          bottom of the screen, matching Step 2's Create Program. */}
    </>
  );
}

// ─── Workout Summary sheet ────────────────────────────────────────────────────
// Compact overview of the whole program, opened from the floating Summary
// button on Step 2 (whose full page gets very long once exercises are added).
// Two steps of one sheet, which glides from one's height to the other's:
//   - days list: every cycle day (Training AND Rest) with exercise/set counts
//     and the muscle groups it hits. Drag the handle to reorder the cycle —
//     each day's exercises travel with it (see reorderCycleDays).
//   - day detail: that day's exercises in the shared ReorderExerciseList
//     (components/ReorderExercisesSheet.tsx: drag to reorder, Change, delete),
//     the reorder sheet's own rows, plus Go to Day (jump the long Step 2 page
//     straight to it) and Add Exercise shortcuts.

function DraggableDayList({ cyclePattern, isTrainingDay, workouts, customExercises, isDark, t, onReorder, onDragStateChange, onOpenDay }: {
  cyclePattern: string[];
  isTrainingDay: boolean[];
  workouts: WorkoutMap;
  customExercises: CustomExercise[];
  isDark: boolean;
  t: typeof APP_LIGHT | typeof APP_DARK;
  onReorder: (from: number, to: number) => void;
  onDragStateChange: (dragging: boolean) => void;
  onOpenDay: (cycleIdx: number) => void;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const activeIdxRef = useRef<number | null>(null);
  const hoverIdxRef = useRef<number | null>(null);
  const rowHeightRef = useRef(62);
  /** Where the dragging finger came down (pageY): how far it's gone is from here. */
  const dragFromY = useRef(0);
  const count = cyclePattern.length;

  // Rows are uniform height and reorder commits on release, so index-keyed
  // Animated.Values are safe here (the exercise list keys by id because its
  // rows carry identity; a cycle slot IS its position). Made afresh when the
  // count changes: they all rest at 0 between drags, so nothing carries over.
  const rowAnims = useMemo(() => Array.from({ length: count }, () => new Animated.Value(0)), [count]);

  // The latest count and callbacks, for the drag's handlers: kept up after
  // each commit, never written during render (which keeps the React Compiler
  // off the whole list).
  const countRef = useRef(count);
  const onReorderRef = useRef(onReorder);
  const onDragStateRef = useRef(onDragStateChange);
  useLayoutEffect(() => {
    countRef.current = count;
    onReorderRef.current = onReorder;
    onDragStateRef.current = onDragStateChange;
  });

  // Unmounting mid-drag skips the release, so the parent's scroll lock would
  // stay on with no gesture left to lift it: hand it back on the way out.
  useEffect(() => () => { onDragStateRef.current(false); }, []);

  useLayoutEffect(() => {
    rowAnims.forEach(a => a.setValue(0));
  }, [rowAnims, cyclePattern, isTrainingDay]);

  const endDrag = () => {
    activeIdxRef.current = null;
    hoverIdxRef.current = null;
    setActiveIdx(null);
    onDragStateRef.current(false);
  };
  // A row's handle, held and dragged: the view's own responder props, as
  // hooks/useSheetDrag.ts reads them. A PanResponder is made during render,
  // and the refs its handlers read kept the React Compiler off the list.
  const dragHandle = (idx: number) => ({
    onStartShouldSetResponder: () => true,
    onStartShouldSetResponderCapture: () => true,
    onMoveShouldSetResponder: () => true,
    onMoveShouldSetResponderCapture: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      dragFromY.current = e.nativeEvent.pageY;
      activeIdxRef.current = idx;
      hoverIdxRef.current = idx;
      rowAnims.forEach(a => a.setValue(0));
      setActiveIdx(idx);
      onDragStateRef.current(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const dy = e.nativeEvent.pageY - dragFromY.current;
      rowAnims[idx]?.setValue(dy);
      const rh = rowHeightRef.current;
      const newHover = Math.max(0, Math.min(countRef.current - 1, Math.round(idx + dy / rh)));
      if (newHover !== hoverIdxRef.current) {
        hoverIdxRef.current = newHover;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        for (let i = 0; i < countRef.current; i++) {
          if (i === idx) continue;
          let toVal = 0;
          if (newHover > idx && i > idx && i <= newHover) toVal = -rh;
          else if (newHover < idx && i < idx && i >= newHover) toVal = rh;
          Animated.spring(rowAnims[i], {
            toValue: toVal, useNativeDriver: false, damping: 20, stiffness: 280,
          }).start();
        }
      }
    },
    onResponderRelease: () => {
      const from = activeIdxRef.current!;
      const to = hoverIdxRef.current ?? from;
      if (to !== from) {
        onReorderRef.current(from, to);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } else {
        rowAnims.forEach(a => a.setValue(0));
      }
      endDrag();
    },
    onResponderTerminate: () => {
      rowAnims.forEach(a => a.setValue(0));
      endDrag();
    },
  });

  // The lines between the days: a sheet's (t.sheetLine). A faint tint of
  // their own all but vanished on the glass sheet (user request, 2026-11-06:
  // lines between each workout day).
  const divider = t.sheetLine;

  return (
    <>
      {cyclePattern.map((name, i) => {
        const isTraining = isTrainingDay[i];
        const label = name.trim() || "Workout";
        const exs = isTraining ? (workouts[`${i}:${label}`] ?? []) : [];
        const setCount = exs.reduce((n, e) => n + normaliseSets(e).length, 0);
        const muscles = isTraining
          ? Array.from(new Set(exs.flatMap(e => musclesForExercise(e, customExercises))))
          : [];
        const isActive = activeIdx === i;
        return (
          <Animated.View
            key={i}
            style={[
              styles.sumDayRow,
              i < count - 1 && { borderBottomWidth: 1, borderBottomColor: isActive ? "transparent" : divider },
              { transform: [{ translateY: rowAnims[i] }], zIndex: isActive ? 10 : 1 },
              isActive && {
                backgroundColor: isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.04)",
                borderRadius: 8,
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.2,
                shadowRadius: 8,
              },
            ]}
            onLayout={i === 0 ? (e) => { rowHeightRef.current = e.nativeEvent.layout.height; } : undefined}
          >
            <View {...dragHandle(i)} style={styles.dragHandleArea}>
              <DragHandleIcon color={t.ts} />
            </View>
            {/* The pop-ups' faded green number, its words' green so it reads
                (NumberBadge `wash`); a rest day's grey. */}
            <NumberBadge n={i + 1} isDark={isDark} size={26} wash muted={!isTraining} />
            {isTraining ? (
              <TouchableOpacity
                style={styles.sumDayBody}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onOpenDay(i); }}
                activeOpacity={0.7}
                accessibilityLabel={`Open ${label}`}
                accessibilityRole="button"
              >
                <Text style={[styles.sumDayName, { color: t.tp }]} numberOfLines={1}>{label}</Text>
                <Text style={[styles.sumDayMeta, { color: t.ts }]} numberOfLines={1}>
                  {exs.length} exercise{exs.length === 1 ? "" : "s"} · {setCount} set{setCount === 1 ? "" : "s"}
                  {muscles.length > 0 ? ` · ${muscles.join(", ")}` : ""}
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.sumDayBody}>
                <Text style={[styles.sumDayName, { color: t.ts }]}>Rest</Text>
              </View>
            )}
            {isTraining
              ? <Ionicons name="chevron-forward" size={16} color={t.ts} />
              : <Ionicons name="moon-outline" size={15} color={t.ts} />}
          </Animated.View>
        );
      })}
    </>
  );
}

function ProgramSummarySheet({ visible, isDark, t, programName, cyclePattern, isTrainingDay, workouts, customExercises, onReorderDays, onReorderExercises, onRemoveExercise, onEditExercise, onAddExercise, onJumpToDay, onClose }: {
  visible: boolean;
  isDark: boolean;
  t: typeof APP_LIGHT | typeof APP_DARK;
  /** The name as typed in Step 1: the sheet's title over the days. */
  programName: string;
  cyclePattern: string[];
  isTrainingDay: boolean[];
  workouts: WorkoutMap;
  customExercises: CustomExercise[];
  onReorderDays: (from: number, to: number) => void;
  onReorderExercises: (day: string, exercises: Exercise[]) => void;
  onRemoveExercise: (day: string, id: string) => void;
  /** These three run once the sheet has slid away. */
  onEditExercise: (day: string, id: string) => void;
  onAddExercise: (day: string) => void;
  onJumpToDay: (cycleIdx: number) => void;
  onClose: () => void;
}) {
  // null = days overview; a cycle index = that day's exercise list.
  const { step: detailIdx, goTo, entering } = useSheetStep<number | null>(visible, null);
  // The sheet's scroll must not fight row drags — same trick as Step 2. Both
  // lists hand it back as they go.
  const [dragging, setDragging] = useState(false);

  // What runs once the sheet has slid away (`leave` below): after its close.
  const after = useRef<(() => void) | null>(null);
  const handleClose = useCallback(() => {
    const next = after.current;
    after.current = null;
    onClose();
    next?.();
  }, [onClose]);
  const leaveBy = (close: () => void) => (then: () => void) => { after.current = then; close(); };

  const detailLabel = detailIdx != null ? (cyclePattern[detailIdx] ?? "").trim() || "Workout" : "";
  const detailKey = detailIdx != null ? `${detailIdx}:${detailLabel}` : null;
  const detailExs = detailKey ? (workouts[detailKey] ?? []) : [];
  const detailSets = detailExs.reduce((n, e) => n + normaliseSets(e).length, 0);
  // Each superset member's line in its rows.
  const detailLines = supersetLines(detailExs, e => e.id);

  const trainingCount = isTrainingDay.filter(Boolean).length;
  let totalEx = 0;
  let totalSets = 0;
  cyclePattern.forEach((n, i) => {
    if (!isTrainingDay[i]) return;
    const exs = workouts[`${i}:${n.trim() || "Workout"}`] ?? [];
    totalEx += exs.length;
    totalSets += exs.reduce((s, e) => s + normaliseSets(e).length, 0);
  });
  const stepKey = detailIdx == null ? "days" : "day";

  return (
    <SimpleSheet
      visible={visible}
      onClose={handleClose}
      stepKey={stepKey}
      scrollEnabled={!dragging}
      header={
        // Its line as the day list's below it (t.sheetLine), there through
        // both steps.
        <View style={[styles.sumHeader, { borderBottomColor: t.sheetLine }]}>
          <Reanimated.View key={stepKey} entering={entering} style={styles.sumHeaderRow}>
            {detailIdx != null ? (
              <TouchableOpacity
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); goTo(null); }}
                style={styles.sumBackBtn}
                activeOpacity={0.7}
                accessibilityLabel="Back to summary"
                accessibilityRole="button"
              >
                <Ionicons name="chevron-back" size={20} color={t.tp} />
              </TouchableOpacity>
            ) : <View style={styles.sumBackBtn} />}
            <View style={{ flex: 1, alignItems: "center" }}>
              {/* Over the days, the program's name as typed (user request,
                  2026-11-12: it said "Workout Summary"), whole and wrapping,
                  never cut short; over one day, that day's name. */}
              {detailIdx != null ? (
                <Text style={[styles.sumTitle, { color: t.tp }]} numberOfLines={1}>{detailLabel}</Text>
              ) : (
                <Text style={[styles.sumTitle, styles.sumProgramName, { color: t.tp }]}>
                  {programName.trim() || "Workout Summary"}
                </Text>
              )}
              <Text style={[styles.sumSubtitle, { color: t.ts }]} numberOfLines={1}>
                {detailIdx != null
                  ? `${detailExs.length} exercise${detailExs.length === 1 ? "" : "s"} · ${detailSets} set${detailSets === 1 ? "" : "s"}`
                  : `${trainingCount} training day${trainingCount === 1 ? "" : "s"} · ${totalEx} exercise${totalEx === 1 ? "" : "s"} · ${totalSets} set${totalSets === 1 ? "" : "s"}`}
              </Text>
            </View>
            <View style={styles.sumBackBtn} />
          </Reanimated.View>
        </View>
      }
      // A day open: go to it, or add to it. The days' list has no Done: the
      // glass X and a drag down close it (user request, 2026-11-06).
      footer={detailIdx == null ? undefined : close => (
        <View style={styles.restBtnPairRow}>
          <BounceButton
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); leaveBy(close)(() => onJumpToDay(detailIdx)); }}
            accessibilityLabel="Go to day"
            accessibilityRole="button"
          >
            <View style={[styles.restApplyAllBtn, { backgroundColor: isDark ? BTN_SLATE_DARK : BTN_SLATE }]}>
              <Text style={[styles.restApplyAll, { color: isDark ? APP_DARK.bg : "#fff" }]}>Go to Day</Text>
            </View>
          </BounceButton>
          <GlassButton
            brand
            pill
            grow
            size={PILL_H_SM}
            onPress={() => leaveBy(close)(() => onAddExercise(detailKey!))}
            contentStyle={styles.restDoneContent}
            accessibilityLabel="Add exercise"
          >
            <Text style={styles.restDone}>Add Exercise</Text>
          </GlassButton>
        </View>
      )}
    >
      {close => (
        <Reanimated.View key={stepKey} entering={entering} style={styles.sumListWrap}>
          {detailIdx == null ? (
            <DraggableDayList
              cyclePattern={cyclePattern}
              isTrainingDay={isTrainingDay}
              workouts={workouts}
              customExercises={customExercises}
              isDark={isDark}
              t={t}
              onReorder={onReorderDays}
              onDragStateChange={setDragging}
              onOpenDay={goTo}
            />
          ) : detailExs.length === 0 ? (
            <Text style={[styles.daySummaryEmpty, { color: t.ts }]}>No exercises yet</Text>
          ) : (
            <ReorderExerciseList
              items={detailExs}
              keyOf={ex => ex.id}
              nameOf={ex => ex.name}
              metaOf={ex => detailLines.get(ex.id) ?? ""}
              move={moveKeepingSupersets}
              onReorder={exs => onReorderExercises(detailKey!, exs)}
              onDragStateChange={setDragging}
              onRemove={ex => onRemoveExercise(detailKey!, ex.id)}
              onChange={ex => leaveBy(close)(() => onEditExercise(detailKey!, ex.id))}
            />
          )}
        </Reanimated.View>
      )}
    </SimpleSheet>
  );
}

// ─── Step 2 ───────────────────────────────────────────────────────────────────

interface DayCardProps {
  day: string;
  exercises: Exercise[];
  isDark: boolean;
  collapsingIds: Set<string>;
  customImageById: Record<string, string>;
  onOpenPicker: (day: string) => void;
  onEditExercise: (day: string, id: string) => void;
  onUpdateExercise: (day: string, id: string, field: keyof Exercise, value: string | number | boolean) => void;
  onUpdateExerciseSets: (day: string, id: string, sets: ProgramSet[]) => void;
  onRemoveExercise: (day: string, id: string) => void;
  onInputFocus: (nextFn: (() => void) | null, prevFn: (() => void) | null) => void;
  onOpenOptions: (day: string, id: string) => void;
  /** The day's heading: Go to Day, as the pinned name opens it. */
  onOpenDays: (day: string) => void;
  onMeasureDay: (day: string, y: number) => void;
  /** The warm-up tip, for this day's first exercise: null unless this day
   *  holds the first exercise on the page. */
  warmupTip: WarmupTipPhase | null;
  onWarmupTipDone: () => void;
  /** Where it came from while it's still as copied (utils/reuseDays.ts
   *  dayFrom), said under its name: a saved workout, or `fromProgram`'s day. */
  fromKind?: "saved" | "program";
  fromProgram?: string;
}

// One day's heading + full exercise list (always expanded — no collapsed/summary
// view). Memoized so editing one day only re-renders that day; every prop is kept
// referentially stable by the parent (callbacks via useCallback), so untouched
// days bail out.
/** Where the line joining a superset's cards runs (components/SupersetLink.tsx):
 *  through the centre of each card's photo, exRowWrap's 16pt padding plus half
 *  the 52pt thumbnail. The gap is exerciseCard's bottom margin. */
const SUPERSET_LINE_X = 42;
const EXERCISE_CARD_GAP = 14;

const DayCard = memo(function DayCard({
  day, exercises, isDark, collapsingIds, customImageById,
  onOpenPicker, onEditExercise, onUpdateExercise, onUpdateExerciseSets,
  onRemoveExercise,
  onInputFocus, onOpenOptions, onOpenDays, onMeasureDay,
  warmupTip, onWarmupTipDone, fromKind, fromProgram,
}: DayCardProps) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  // Each card's place in its superset, for the line joining them.
  const supersetPlaceAt = useMemo(() => supersetPlaces(exercises), [exercises]);

  // The sticky day header docks a day the moment its HEADING CARD reaches the
  // top (plain onLayout — no measureLayout, which can throw on Fabric). It used
  // to dock on the first exercise's "EXERCISE 1 OF N" label instead, which made
  // the pinned title lag on the previous day while the next day's heading (and
  // first exercise) were already on screen.
  const dayTopRef = useRef(0);
  const reportDock = useCallback(() => {
    onMeasureDay(day, dayTopRef.current);
  }, [day, onMeasureDay]);

  return (
    <View
      style={{ marginBottom: 16 }}
      onLayout={e => { dayTopRef.current = e.nativeEvent.layout.y; reportDock(); }}
    >
      {/* A button: Go to Day, as the pinned name at the top opens it (user
          request, 2026-11-07), looking as it always has (user request: no
          chevron, nothing changed on it). */}
      <BounceButton
        onPress={() => onOpenDays(day)}
        accessibilityRole="button"
        accessibilityLabel={`${dayLabel(day)}. Go to another day, or reorder the days`}
      >
        <NeuCard dark={isDark} radius={16} style={styles.dayHeadingCard} innerStyle={styles.dayHeadingCardInner}>
          <View style={styles.dayHeadingRow}>
            <View style={styles.dayHeadingLeft}>
              <View style={[styles.dayAccentBar, { backgroundColor: ACCT }]} />
              <Text style={[styles.dayHeading, { color: t.tp }]}>{dayLabel(day).toUpperCase()}</Text>
              {exercises.length > 0 && (
                <NumberBadge n={exercises.length} isDark={isDark} size={28} />
              )}
            </View>
          </View>
          {fromKind ? (
            <View style={styles.fromRow}>
              <FromMark kind={fromKind} isDark={isDark} />
              {/* A program's name wraps, never cut short. */}
              <Text style={[styles.fromText, { color: accentTextColor(isDark) }]}>
                {fromKind === "saved" ? "From your saved workout" : `From ${fromProgram ?? "another program"}`}
              </Text>
            </View>
          ) : null}
        </NeuCard>
      </BounceButton>

      {/* Full exercise list, always shown — no collapsed/summary view. A plain
          View (no Reanimated layout-anim ancestor) so the per-set CollapsibleCards
          reflow live as sets are added. */}
      <View>
          {exercises.length === 0 && (
            <NeuCard dark={isDark} radius={16} style={styles.emptyCard}>
              <Text style={[styles.emptyHint, { color: t.ts }]}>No exercises yet</Text>
            </NeuCard>
          )}
          {exercises.map((ex, i) => {
            const place = supersetPlaceAt[i];
            const card = (
              <NeuCard dark={isDark} radius={16} style={styles.exerciseCard}>
                <ExerciseRow
                  day={day}
                  exercise={ex}
                  exIndex={i}
                  totalExercises={exercises.length}
                  isDark={isDark}
                  onUpdateExercise={onUpdateExercise}
                  onUpdateExerciseSets={onUpdateExerciseSets}
                  onOpenOptions={onOpenOptions}
                  onEditExercise={onEditExercise}
                  onInputFocus={onInputFocus}
                  customImageById={customImageById}
                  warmupTip={i === 0 ? warmupTip : null}
                  onWarmupTipDone={onWarmupTipDone}
                  restInRound={place === "first" || place === "middle"}
                  collapsing={collapsingIds.has(ex.id)}
                />
              </NeuCard>
            );
            return (
              <CollapsibleCard
                key={ex.id}
                isCollapsing={collapsingIds.has(ex.id)}
                onCollapsed={() => onRemoveExercise(day, ex.id)}
              >
                {card}
                {place === "first" || place === "middle" ? (
                  <SupersetLink gap={EXERCISE_CARD_GAP} x={SUPERSET_LINE_X} isDark={isDark} />
                ) : null}
              </CollapsibleCard>
            );
          })}
          <GlassButton brand pill grow size={PILL_H_XS} onPress={() => onOpenPicker(day)} style={styles.addExBtn} contentStyle={styles.addExContent} accessibilityLabel="Add exercise">
            <Ionicons name="add" size={18} color={ON_FILL} />
            <Text style={styles.addExText}>Add Exercise</Text>
          </GlassButton>
      </View>
    </View>
  );
});

function Step2({
  workouts, onOpenPicker, onEditExercise, onUpdateExercise, onUpdateExerciseSets, onRemoveExercise, isDark, collapsingIds, onInputFocus, customImageById, onMeasureDay, onOpenOptions, onOpenDays, warmupTip, onWarmupTipDone, cameFrom,
}: {
  workouts: WorkoutMap;
  /** Where each day (by place) came from (utils/reuseDays.ts dayFrom). */
  cameFrom: ReadonlyMap<number, DaySource>;
  onOpenPicker: (day: string) => void;
  onEditExercise: (day: string, id: string) => void;
  onUpdateExercise: (day: string, id: string, field: keyof Exercise, value: string | number | boolean) => void;
  onUpdateExerciseSets: (day: string, id: string, sets: ProgramSet[]) => void;
  onRemoveExercise: (day: string, id: string) => void;
  isDark: boolean;
  collapsingIds: Set<string>;
  onInputFocus: (nextFn: (() => void) | null, prevFn: (() => void) | null) => void;
  customImageById: Record<string, string>;
  onMeasureDay: (day: string, y: number) => void;
  /** Opens an exercise's ··· sheet, which the SCREEN owns — every modal on
      this screen is mounted from one place so two can never be presented at once. */
  onOpenOptions: (day: string, id: string) => void;
  /** A day's heading: Go to Day, also the screen's. */
  onOpenDays: (day: string) => void;
  warmupTip: WarmupTipPhase | null;
  onWarmupTipDone: () => void;
}) {
  const days = Object.keys(workouts);
  // The warm-up tip goes under the first exercise on the page.
  const tipDay = warmupTip ? days.find(d => (workouts[d]?.length ?? 0) > 0) : undefined;

  return (
    <>
      {days.map((day) => {
        const src = cameFrom.get(parseDayKey(day)?.idx ?? -1);
        return (
        <DayCard
          key={day}
          day={day}
          exercises={workouts[day] ?? []}
          isDark={isDark}
          collapsingIds={collapsingIds}
          customImageById={customImageById}
          onOpenPicker={onOpenPicker}
          onEditExercise={onEditExercise}
          onUpdateExercise={onUpdateExercise}
          onUpdateExerciseSets={onUpdateExerciseSets}
          onRemoveExercise={onRemoveExercise}
          onInputFocus={onInputFocus}
          onOpenOptions={onOpenOptions}
          onOpenDays={onOpenDays}
          onMeasureDay={onMeasureDay}
          warmupTip={day === tipDay ? warmupTip : null}
          onWarmupTipDone={onWarmupTipDone}
          fromKind={src?.from.kind}
          fromProgram={src?.from.kind === "program" ? src.from.programName : undefined}
        />
        );
      })}

      {/* No "Create Program" button down here any more — it's a floating pill
          paired with Summary at the bottom of the screen, so it's reachable
          without scrolling to the end of a long program. */}
    </>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function NewProgramScreen() {
  const insets = useSafeAreaInsets();
  // Which way an effort target reads (Settings' Effort As): its sheet's
  // Target Effort and its cards' line.
  const setLogging = useSetLogging();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  // Next, Create Program and Summary stand on the workout bar while it shows.
  const { lift: pinnedLift, liftStyle: pinnedStyle } = usePinnedLift(insets.bottom + 24);
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  // Whether leaving a review can ask the server if it's been taken back.
  const offline = useOffline();
  // A program made active here replaces a custom workout under way on the
  // Workout tab (utils/customWorkout.ts). The actions alone: useWorkoutTimer
  // would draw this page again every second of a workout.
  const { replaceWorkout } = useWorkoutActions();
  const { id: editId, reviewId, sharedId, groupId } = useLocalSearchParams<{ id?: string; reviewId?: string; sharedId?: string; groupId?: string }>();
  const isEditMode = !!editId;
  const isReviewMode = !!reviewId && !editId;
  const isSharedEditMode = !!sharedId && !editId && !reviewId;
  // A new program: the one mode with the floating Create Program pill.
  const isCreateMode = !isEditMode && !isReviewMode && !isSharedEditMode;
  // Set as Active's when it starts (components/ProgramStartSheet.tsx): open
  // with the history it reads (a workout today keeps it from starting today)
  // and what follows the pick.
  const [startPick, setStartPick] = useState<{ name: string; history: CompletedWorkout[]; then: (ymd: string) => void } | null>(null);

  // ── Units ──────────────────────────────────────────────────────────────────
  // Every weight typed here records the unit it was typed in, and reads in that
  // unit for whoever sees the program (utils/units.ts, prescribedWeight). You
  // type in your own unit unless you switch this program to the other person's.
  const { isKg: ownIsKg } = useUnit();
  const [entryIsKg, setEntryIsKg] = useState<boolean | null>(null);
  const builderIsKg = entryIsKg ?? ownIsKg;
  // The unit of whoever is on the other end: the person whose program you're
  // reviewing, or the one you sent this to. Unknown for your own programs, a
  // group send, or a server without migration 0036.
  const [otherUnit, setOtherUnit] = useState<WeightUnit | undefined>(undefined);
  // What an untagged weight (from before units were recorded) is stamped with
  // on save: the unit it was being READ in by the person it belongs to, so it
  // keeps reading the same way. A review's weights are the client's, so they
  // wait for the client's unit rather than guess.
  const stampUnit: WeightUnit | undefined = isReviewMode ? otherUnit : unitOf(ownIsKg);
  const stampUnits = useCallback(
    (w: WorkoutMap): WorkoutMap => (stampUnit ? stampWeightUnits(w, stampUnit) : w),
    [stampUnit],
  );

  /**
   * The review being edited, found the way the screen that opened us found it.
   *
   * A GROUP review is a single row addressed to the group's OWNER, so
   * `loadSentPrograms` — which is scoped by address — can't see it when another
   * coach of that group is the one reviewing. The review screen passes its
   * groupId through for exactly this, and all three places below (seed the
   * builder, save on leave, save on finish) have to use it: without it the
   * builder opened blank and then wrote that blank program back over nothing.
   */
  const loadReviewEntry = useCallback(async (): Promise<SentProgram | undefined> => {
    if (!reviewId) return undefined;
    const list = groupId ? await loadGroupReviewPrograms(groupId) : await loadSentPrograms();
    return list.find(s => s.id === reviewId);
  }, [reviewId, groupId]);

  // Look up the other person's unit, for the banner and for stamping a review.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let personId: string | undefined;
      if (isReviewMode) {
        personId = (await loadReviewEntry())?.senderId;
      } else if (isSharedEditMode && sharedId) {
        // One person only: a group send or a broadcast has no single unit.
        const share = (await loadSharedPrograms()).find(s => s.id === sharedId);
        if (share && !share.groupId && share.clientId !== "all") personId = share.clientId;
      }
      if (!personId) return;
      const units = await fetchPeopleUnits([personId]);
      if (!cancelled) setOtherUnit(units[personId]);
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [isReviewMode, isSharedEditMode, sharedId, loadReviewEntry]);

  const [step, setStep] = useState<1 | 2>(1);
  // Setup and Workouts are two pages side by side, and a change of step
  // slides from one to the other (user request, 2026-12-23: "I want to make it
  // slide back and forth rather than an instant switch"): 0 is Setup in view,
  // 1 Workouts. Workouts is put up behind Setup soon after the page opens
  // (WORKOUTS_EARLY_MS), or at the first Next if that comes sooner, and kept,
  // so each page is where it was left.
  const [workoutsDrawn, setWorkoutsDrawn] = useState(false);
  if (step === 2 && !workoutsDrawn) setWorkoutsDrawn(true);
  useEffect(() => {
    const id = setTimeout(() => setWorkoutsDrawn(true), WORKOUTS_EARLY_MS);
    return () => clearTimeout(id);
  }, []);
  const { width: paneW } = useWindowDimensions();
  const paneAt = useSharedValue(step - 1);
  useEffect(() => {
    paneAt.set(withSpring(step - 1, PANE_SLIDE));
  }, [step, paneAt]);
  const setupPaneStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -paneW * paneAt.get() }] }));
  const workoutsPaneStyle = useAnimatedStyle(() => ({ transform: [{ translateX: paneW * (1 - paneAt.get()) }] }));
  const [name, setName] = useState("");
  const [totalWeeks, setTotalWeeks] = useState(8);
  const [cycleDays, setCycleDays] = useState(7);
  const [cyclePattern, setCyclePattern] = useState<string[]>(Array(7).fill(""));
  // Stable per-slot ids, parallel to cyclePattern. Renaming a day leaves these
  // untouched (that's the whole point); reordering permutes them alongside it,
  // and a cycle resize grows/trims them. Saved onto the program so completed
  // sessions can point at a day rather than at its current name.
  const [dayIds, setDayIds] = useState<string[]>(() => normalizeDayIds(undefined, 7));
  const [isTrainingDay, setIsTrainingDay] = useState<boolean[]>([true, true, true, false, false, false, false]);
  const [workouts, setWorkouts] = useState<WorkoutMap>({});
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  // Other people's custom exercises that your programs carry, e.g. a trainer's
  // (utils/customExerciseDetails.ts). What a "From your trainer" pick is
  // stamped from on save, and part of what a name is looked up in here.
  const [programCarried, setProgramCarried] = useState<CarriedExercise[]>([]);
  // And the ones THIS program carries, which matters when it isn't in your list
  // (a client's program you're reviewing). Keyed by content: `workouts` changes
  // on every keystroke, what it carries almost never, and a new identity here
  // would re-render every exercise row through customImageById.
  const carriedHereKey = useMemo(() => JSON.stringify(carriedIn(workouts)), [workouts]);
  const carriedHere = useMemo(() => JSON.parse(carriedHereKey) as CarriedExercise[], [carriedHereKey]);
  // Every custom exercise a name here can mean: yours first, then this
  // program's, then your other programs'. For photos and muscles only; the
  // picker's slots, edit and delete stay on your own list.
  const knownCustoms = useMemo(
    () => knownCustomExercises(customExercises, carriedHere, programCarried),
    [customExercises, carriedHere, programCarried],
  );
  // Exercise identity → custom photo URI, so the builder's exercise rows can
  // show the photo (custom exercises aren't in the bundled image maps). By
  // identity, the first (yours) winning, so a trainer's exercise of the same
  // name never lends a row its photo.
  const customImageById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of knownCustoms) {
      const k = customIdentity(c);
      if (c.imageUri && !(k in map)) map[k] = c.imageUri;
    }
    return map;
  }, [knownCustoms]);
  // Weights stamped with their unit, and every exercise picked from "From your
  // trainer" carrying its details, so it keeps them in this program even after
  // the program it came from is gone. Your own custom exercises aren't stamped
  // here (your list has them); a send stamps those (lib/exerciseMedia.ts).
  const stampForSave = useCallback(
    (w: WorkoutMap): WorkoutMap => stampCustomDetails(stampUnits(w), {
      own: customExercises,
      stampOwn: false,
      carried: programCarried,
    }),
    [stampUnits, customExercises, programCarried],
  );
  const [collapsingIds, setCollapsingIds] = useState<Set<string>>(new Set());
  // ── Modals ──────────────────────────────────────────────────────────────────
  // Every modal surface on this screen is owned here, and AT MOST ONE may be
  // mounted at a time. iOS presents each RN <Modal> from this screen's view
  // controller, and UIKit silently refuses a second presentation while the first
  // is up — but RN has already set its internal _isPresented flag, so that modal
  // is then permanently stuck "presented" and never appears again for the life of
  // the screen (RCTModalHostViewComponentView.mm: ensurePresentedOnlyIfNeeded).
  // That is what froze the builder: the Reorder sheet opened the picker without
  // closing itself, and Add Exercise / tap-to-swap died until you left the page.
  // So: sheet openers close the others, and the picker render is gated below.
  // `thenGo`: opened from the floating +, so once its exercises are added the
  // page goes to the day they went into.
  const [pickerState, setPickerState] = useState<{ day: string; replaceId?: string; thenGo?: boolean } | null>(null);
  // Workout Summary sheet (floating button on Step 2).
  const [summaryOpen, setSummaryOpen] = useState(false);
  // Per-day Reorder sheet (drag handle on an exercise row).
  const [reorderDay, setReorderDay] = useState<string | null>(null);
  // An exercise's ··· sheet (components/ProgramExerciseSheet.tsx).
  const [optionsFor, setOptionsFor] = useState<{ day: string; id: string } | null>(null);
  // Go to Day (the pinned day name on Step 2). The same sheet is the floating
  // +'s first step ("add"): the day to add exercises to.
  const [goToDayOpen, setGoToDayOpen] = useState(false);
  const [goToDayPurpose, setGoToDayPurpose] = useState<"go" | "add">("go");
  // First-run coach mark teaching the tap-to-toggle Training/Rest interaction.
  const [showCycleCoach, setShowCycleCoach] = useState(false);
  // First-run coach mark for Step 2: the green Add Exercise button and its
  // multi-select picker.
  const [showWorkoutsCoach, setShowWorkoutsCoach] = useState(false);
  // The warm-up tip (WarmupTip), under the first exercise's sets. "closing"
  // keeps it mounted while it folds away.
  const [warmupTip, setWarmupTip] = useState<WarmupTipPhase | null>(null);

  // Show the coach mark once, only when freshly creating a program (never in
  // edit/review/shared flows, where the user already knows the builder).
  useEffect(() => {
    if (isEditMode || isReviewMode || isSharedEditMode) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    AsyncStorage.getItem(CYCLE_COACHMARK_KEY)
      .then(seen => {
        if (cancelled || seen) return;
        // Brief delay so the popup lands after the screen's entrance settles.
        timer = setTimeout(() => { if (!cancelled) setShowCycleCoach(true); }, 450);
      })
      .catch(e => warnStorage("getItem", CYCLE_COACHMARK_KEY, e));
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [isEditMode, isReviewMode, isSharedEditMode]);

  const dismissCycleCoach = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowCycleCoach(false);
    AsyncStorage.setItem(CYCLE_COACHMARK_KEY, "1")
      .catch(e => warnStorage("setItem", CYCLE_COACHMARK_KEY, e));
  }, []);

  // Step 2 coach mark: same one-shot pattern, but triggered on first ARRIVAL at
  // the Workouts step (not at mount) so it lands on the screen it explains.
  useEffect(() => {
    if (step !== 2 || isEditMode || isReviewMode || isSharedEditMode) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    AsyncStorage.getItem(WORKOUTS_COACHMARK_KEY)
      .then(seen => {
        if (cancelled || seen) return;
        timer = setTimeout(() => { if (!cancelled) setShowWorkoutsCoach(true); }, 450);
      })
      .catch(e => warnStorage("getItem", WORKOUTS_COACHMARK_KEY, e));
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [step, isEditMode, isReviewMode, isSharedEditMode]);

  const dismissWorkoutsCoach = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowWorkoutsCoach(false);
    AsyncStorage.setItem(WORKOUTS_COACHMARK_KEY, "1")
      .catch(e => warnStorage("setItem", WORKOUTS_COACHMARK_KEY, e));
  }, []);

  // The warm-up tip shows in every mode (create, edit, review, shared edit:
  // sets switch the same way in all of them), visit after visit, until it's
  // done with. Its own key, so people who saw the old Step 2 coach mark, which
  // taught this before any set was on screen, still get it once.
  const warmupTipOpen = useRef(false);
  const warmupTipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(WARMUP_TIP_KEY)
      .then(seen => {
        if (cancelled || seen) return;
        warmupTipOpen.current = true;
        setWarmupTip("open");
      })
      .catch(e => warnStorage("getItem", WARMUP_TIP_KEY, e));
    return () => { cancelled = true; };
  }, []);
  useEffect(() => () => { if (warmupTipTimer.current) clearTimeout(warmupTipTimer.current); }, []);

  // Got it, or any set's number tapped: it folds away and never comes back.
  const doneWithWarmupTip = useCallback(() => {
    if (!warmupTipOpen.current) return;
    warmupTipOpen.current = false;
    setWarmupTip("closing");
    warmupTipTimer.current = setTimeout(() => setWarmupTip(null), REVEAL_HEIGHT_MS + 40);
    AsyncStorage.setItem(WARMUP_TIP_KEY, "1")
      .catch(e => warnStorage("setItem", WARMUP_TIP_KEY, e));
  }, []);

  // Tracks whether the draft has been loaded — prevents auto-save overwriting it before load completes
  const isDraftLoaded = useRef(false);
  // Snapshot of the program state as it was loaded in edit mode
  // `dayIds` rides along purely so the save can tell which days changed identity
  // (see forkChangedDayIds). It is deliberately NOT part of `hasChanges` — ids
  // are internal, and a program whose ids were just filled in by the one-shot
  // backfill must not read as edited.
  // State, not a ref: the Update button reads it as it renders (hasChanges).
  const [originalEdit, setOriginalEdit] = useState<{ name: string; totalWeeks: number; cycleDays: number; isTrainingDay: boolean[]; cyclePattern: string[]; dayIds: string[]; workouts: WorkoutMap } | null>(null);
  // Remembers the picker that was open before navigating to create-custom-exercise:
  // its day, and for a change the exercise being changed, so coming back from
  // making a new exercise mid-swap reopens the swap rather than an Add.
  const pendingPicker = useRef<{ day: string; replaceId?: string } | null>(null);

  // Editing one of my own programs: the program as stored, for how short it
  // can be (the week its run has reached; user decision, 2026-11-05) and what
  // the weeks say under the stepper. Null for a new program and for someone
  // else's (a review, a send), whose run isn't on this phone.
  const [editedRun, setEditedRun] = useState<SavedProgram | null>(null);
  // The app's today as it opened (before 3am, still yesterday): saving reads
  // the moves from the next day, and the finish under the stepper reads it
  // the same way.
  const [editToday, setEditToday] = useState<string | null>(null);
  // As short as it already was, for a program saved shorter than its run
  // before there was a floor, so opening it isn't an edit.
  const minWeeks = editedRun ? Math.min(minTotalWeeks(editedRun), editedRun.totalWeeks) : 1;
  const weeksNote = useMemo(() => {
    if (!editedRun) return null;
    const atFloor = totalWeeks <= minWeeks && minWeeks > 1;
    if (editedRun.status === "completed") {
      if (totalWeeks > editedRun.totalWeeks) return "Saving picks it back up as your active program, from where it finished.";
      return atFloor ? `It ran ${minWeeks} weeks. Add weeks to carry it on.` : null;
    }
    if (editedRun.status === "paused") return atFloor ? `It stopped in week ${minWeeks}, so it can't be any shorter.` : null;
    if (editedRun.status !== "active") return null;
    if (editedRun.pausedAt) return atFloor ? `It's on hold in week ${minWeeks}, so it can't be any shorter.` : null;
    // Where the finish lands at this length, rest days and moves settled as
    // saving settles them (marksAfterEdit).
    const finish = editToday ? programFinishDate(marksAfterEdit(editedRun, { ...editedRun, totalWeeks }, editToday)) : null;
    return [
      finish ? `Finishes ${formatStoredDate(finish)}.` : null,
      atFloor ? `It's in week ${minWeeks}, so it can't be any shorter.` : null,
    ].filter(Boolean).join(" ") || null;
  }, [editedRun, editToday, totalWeeks, minWeeks]);

  const hasChanges = useMemo(() => {
    if (!isEditMode && !isReviewMode && !isSharedEditMode) return false;
    const orig = originalEdit;
    if (!orig) return false;
    return (
      name !== orig.name ||
      totalWeeks !== orig.totalWeeks ||
      cycleDays !== orig.cycleDays ||
      JSON.stringify(isTrainingDay) !== JSON.stringify(orig.isTrainingDay) ||
      JSON.stringify(cyclePattern) !== JSON.stringify(orig.cyclePattern) ||
      !workoutsEqual(workouts, orig.workouts)
    );
  }, [isEditMode, isReviewMode, isSharedEditMode, originalEdit, name, totalWeeks, cycleDays, isTrainingDay, cyclePattern, workouts]);

  const updateBtnScale = useSharedValue(0);
  const updateBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: updateBtnScale.value }],
  }));
  useEffect(() => {
    updateBtnScale.set(withSpring(hasChanges ? 1 : 0, { damping: 18, stiffness: 280, mass: 0.8 }));
  }, [hasChanges, updateBtnScale]);

  const [kbHeight, setKbHeight] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const nextFnRef = useRef<(() => void) | null>(null);
  const prevFnRef = useRef<(() => void) | null>(null);
  const handleInputFocus = useCallback((nextFn: (() => void) | null, prevFn: (() => void) | null = null) => {
    nextFnRef.current = nextFn;
    prevFnRef.current = prevFn;
    setHasNext(nextFn !== null);
    setHasPrev(prevFn !== null);
  }, []);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", e => setKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardWillHide", () => { setKbHeight(0); setHasNext(false); setHasPrev(false); nextFnRef.current = null; prevFnRef.current = null; });
    return () => { show.remove(); hide.remove(); };
  }, []);

  // The custom exercises held here, so the next focus can tell which were
  // deleted while away (utils/customExercises.ts newlyDeleted).
  const heldCustoms = useRef<CustomExercise[]>([]);
  useLayoutEffect(() => { heldCustoms.current = customExercises; }, [customExercises]);

  // Reload custom exercises and re-open picker when returning from create-custom-exercise
  useFocusEffect(useCallback(() => {
    AsyncStorage.getItem(CUSTOM_KEY).then(v => {
      if (!v) return;
      const parsed: unknown = JSON.parse(v);
      // An empty list is taken too (every custom exercise gone, by a restore or
      // the other phone), or the picker kept the ones held here, and its
      // Custom chip with them. Only the old string[] form is left to the mount
      // read's migration.
      if (Array.isArray(parsed) && (parsed.length === 0 || typeof parsed[0] !== "string")) {
        const list = parsed as CustomExercise[];
        // A rename or a delete made on an exercise's page (Edit in the
        // picker; its Delete is at the page's foot) reaches the days held
        // here too, or the next save would put the old name, or the deleted
        // exercise, back. Your own program's saved copy has them already
        // (utils/customExerciseStore.ts), so the edit's baseline takes them
        // as well: they aren't unsaved changes.
        const gone = newlyDeleted(heldCustoms.current, list);
        const current = (w: typeof workouts) => gone.reduce((acc, c) => withoutCustomExercise(acc, c), withCurrentCustomNames(w, list));
        setCustomExercises(list);
        setWorkouts(prev => current(prev));
        if (isEditMode) {
          setOriginalEdit(prev => prev ? { ...prev, workouts: current(prev.workouts) } : prev);
        }
      }
    }).catch((e) => warnStorage("getItem", CUSTOM_KEY, e));
    loadCarriedExercises()
      .then(r => setProgramCarried(r.carried))
      .catch((e) => warnStorage("getItem", PROGRAMS_KEY, e));

    if (pendingPicker.current) {
      setPickerState(pendingPicker.current);
      pendingPicker.current = null;
    }
  }, [isEditMode]));

  // Load custom exercises and draft on mount
  useEffect(() => {
    AsyncStorage.getItem(CUSTOM_KEY).then(v => {
      if (!v) return;
      const parsed: unknown = JSON.parse(v);
      if (!Array.isArray(parsed) || parsed.length === 0) return;
      if (typeof parsed[0] === "string") {
        // Migrate old string[] format to CustomExercise[]
        const migrated: CustomExercise[] = (parsed as string[]).map(n => ({ name: n, muscles: [] }));
        setCustomExercises(migrated);
        // Read again in its turn with every other change to the lists
        // (utils/storage.ts inTurn), and written only while still the old kind.
        inTurn(async () => {
          const stored = await readList<unknown>(CUSTOM_KEY);
          if (typeof stored[0] !== "string") return;
          await writeList<CustomExercise>(CUSTOM_KEY, (stored as string[]).map(n => ({ name: n, muscles: [] })));
        }).catch((e) => warnStorage("setItem", CUSTOM_KEY, e));
      } else {
        setCustomExercises(parsed as CustomExercise[]);
      }
    }).catch((e) => warnStorage("getItem", CUSTOM_KEY, e));

    (async () => {
      try {
        if (isSharedEditMode && sharedId) {
          // Shared-edit mode — load the SharedProgram the trainer sent to a client.
          // Saving will write back to that SharedProgram so the client can re-accept
          // the update. Loaded via the store (NOT raw AsyncStorage): shares to real
          // accounts live in the cloud table and only the store merges them in.
          const list = await loadSharedPrograms();
          const target = list.find(s => s.id === sharedId);
          const snap = target?.programSnapshot;
          if (snap) {
            const isTraining = snap.cyclePattern.map(d => d !== "Rest");
            const names = snap.cyclePattern.map(d => d === "Rest" ? "" : d);
            const canonicalWorkouts = dedupeExerciseIds(
              canonicalizeWorkouts(snap.workouts ?? {}, names, isTraining),
            );
            setName(snap.name);
            setTotalWeeks(snap.totalWeeks);
            setCycleDays(snap.cycleDays);
            setIsTrainingDay(isTraining);
            setCyclePattern(names);
            setDayIds(normalizeDayIds(snap.dayIds, snap.cyclePattern.length));
            setWorkouts(canonicalWorkouts);
            setOriginalEdit({
              name: snap.name,
              totalWeeks: snap.totalWeeks,
              cycleDays: snap.cycleDays,
              isTrainingDay: isTraining,
              cyclePattern: names,
              dayIds: normalizeDayIds(snap.dayIds, snap.cyclePattern.length),
              workouts: canonicalWorkouts,
            });
          }
        } else if (isReviewMode && reviewId) {
          // Review mode — load the SentProgram snapshot the gym user sent.
          // We treat its snapshot as the seed for the builder; saving will
          // write the edited program back into that same SentProgram entry.
          const target = await loadReviewEntry();
          const snap = target?.programSnapshot;
          if (snap) {
            const isTraining = snap.cyclePattern.map(d => d !== "Rest");
            const names = snap.cyclePattern.map(d => d === "Rest" ? "" : d);
            const canonicalWorkouts = dedupeExerciseIds(
              canonicalizeWorkouts(snap.workouts ?? {}, names, isTraining),
            );
            setName(snap.name);
            setTotalWeeks(snap.totalWeeks);
            setCycleDays(snap.cycleDays);
            setIsTrainingDay(isTraining);
            setCyclePattern(names);
            setDayIds(normalizeDayIds(snap.dayIds, snap.cyclePattern.length));
            setWorkouts(canonicalWorkouts);
            setOriginalEdit({
              name: snap.name,
              totalWeeks: snap.totalWeeks,
              cycleDays: snap.cycleDays,
              isTrainingDay: isTraining,
              cyclePattern: names,
              dayIds: normalizeDayIds(snap.dayIds, snap.cyclePattern.length),
              workouts: canonicalWorkouts,
            });
          }
        } else if (editId) {
          // Edit mode — check for an in-progress draft first, then fall back to saved program
          const draftRaw = await AsyncStorage.getItem(DRAFT_KEY);
          let loadedFromDraft = false;
          // Day ids the draft supplied, if any. A draft written before this
          // field existed has none, so the saved program's ids are used below
          // rather than minting a second set that its history wouldn't match.
          let draftDayIds: string[] | null = null;
          if (draftRaw) {
            const draft = JSON.parse(draftRaw) as ProgramDraft;
            if (draft.editId === editId) {
              // Always land on Step 1 (setup), even if the draft was saved on Step 2.
              // Opening Create/Edit should never jump straight to the exercise list.
              if (draft.name !== undefined) setName(draft.name);
              if (draft.totalWeeks) setTotalWeeks(draft.totalWeeks);
              if (draft.cycleDays) setCycleDays(draft.cycleDays);
              if (draft.cyclePattern) setCyclePattern(draft.cyclePattern);
              if (draft.isTrainingDay) setIsTrainingDay(draft.isTrainingDay);
              if (draft.dayIds) {
                draftDayIds = normalizeDayIds(draft.dayIds, (draft.cyclePattern ?? draft.dayIds).length);
                setDayIds(draftDayIds);
              }
              if (draft.workouts) {
                // Canonicalize draft workouts so stale key formats don't cause
                // false "hasChanges" — carrying by index, because a draft saved
                // mid-rename holds the OLD key for a day the pattern already
                // calls something else. Looking up the new key alone is what
                // used to wipe that day's exercises on reopen.
                setWorkouts(dedupeExerciseIds(
                  canonicalizeWorkouts(draft.workouts, draft.cyclePattern ?? [], draft.isTrainingDay ?? []),
                ));
              }
              loadedFromDraft = true;
            }
          }
          // Always load originalEdit from the saved program (for change-detection)
          const raw = await AsyncStorage.getItem(PROGRAMS_KEY);
          const programs: SavedProgram[] = raw ? JSON.parse(raw) : [];
          const program = programs.find(p => p.id === editId);
          if (program) {
            const isTraining = program.cyclePattern.map(d => d !== "Rest");
            const names = program.cyclePattern.map(d => d === "Rest" ? "" : d);
            // Canonicalize workouts to the same key format `handleNext` produces so
            // navigating between steps never triggers a spurious "hasChanges" diff.
            const canonicalWorkouts = dedupeExerciseIds(
              canonicalizeWorkouts(program.workouts ?? {}, names, isTraining),
            );
            if (!loadedFromDraft) {
              setName(program.name);
              setTotalWeeks(program.totalWeeks);
              setCycleDays(program.cycleDays);
              setIsTrainingDay(isTraining);
              setCyclePattern(names);
              setWorkouts(canonicalWorkouts);
            } else {
              // A draft saved weeks ago can be shorter than the run has got
              // to since.
              const floor = Math.min(minTotalWeeks(program), program.totalWeeks);
              setTotalWeeks(w => Math.max(w, floor));
            }
            const logged = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
            setEditToday(getEffectiveToday(programs.find(p => p.status === "active") ?? null, Array.isArray(logged) ? logged : []));
            setEditedRun(program);
            // The saved program's ids are the ones its logged sessions point at,
            // so they win unless the draft carried its own (a cycle resize mid-
            // draft, say). Never mint a fresh set here.
            if (!draftDayIds) setDayIds(normalizeDayIds(program.dayIds, program.cyclePattern.length));
            setOriginalEdit({
              name: program.name,
              totalWeeks: program.totalWeeks,
              cycleDays: program.cycleDays,
              isTrainingDay: isTraining,
              cyclePattern: names,
              dayIds: normalizeDayIds(program.dayIds, program.cyclePattern.length),
              workouts: canonicalWorkouts,
            });
          }
        } else {
          // Create mode — load draft (ignore drafts that belong to an edit session)
          const raw = await AsyncStorage.getItem(DRAFT_KEY);
          if (raw) {
            const draft = JSON.parse(raw) as ProgramDraft;
            if (draft.editId) { isDraftLoaded.current = true; return; }
            // Always land on Step 1 (see edit-mode note above) — never auto-jump to Step 2.
            if (draft.name !== undefined) setName(draft.name);
            if (draft.totalWeeks) setTotalWeeks(draft.totalWeeks);
            if (draft.cycleDays) setCycleDays(draft.cycleDays);
            if (draft.cyclePattern) setCyclePattern(draft.cyclePattern);
            if (draft.isTrainingDay) setIsTrainingDay(draft.isTrainingDay);
            if (draft.dayIds) setDayIds(normalizeDayIds(draft.dayIds, (draft.cyclePattern ?? draft.dayIds).length));
            if (draft.workouts) {
              setWorkouts(dedupeExerciseIds(
                canonicalizeWorkouts(draft.workouts, draft.cyclePattern ?? [], draft.isTrainingDay ?? []),
              ));
            }
          }
        }
      } catch { /* corrupt data — use defaults */ }
      isDraftLoaded.current = true;
    })();
  }, []);

  // Auto-save draft on state changes, debounced one keystroke-burst at a time —
  // serializing + writing the whole draft per keystroke added to the set-input
  // fill-down latency. Review-mode edits don't persist a create-flow draft —
  // they live in the SentProgram entry and would otherwise pollute the next
  // plain "New Program" session.
  //
  // `draftDeleted` is set right before the intentional DRAFT_KEY removals
  // (Finish / Discard) so a trailing debounce write can't resurrect the draft;
  // any other unmount (e.g. "Save Draft") flushes the pending write instead.
  const draftDeleted = useRef(false);
  const draftSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraft = useRef<ProgramDraft | null>(null);
  useEffect(() => {
    if (!isDraftLoaded.current) return;
    if (isReviewMode || isSharedEditMode) return;
    const draft: ProgramDraft = { step, name, totalWeeks, cycleDays, cyclePattern, dayIds, isTrainingDay, workouts, ...(editId ? { editId } : {}) };
    pendingDraft.current = draft;
    if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current);
    draftSaveTimer.current = setTimeout(() => {
      draftSaveTimer.current = null;
      pendingDraft.current = null;
      if (draftDeleted.current) return;
      AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
        .catch((e) => warnStorage("setItem", DRAFT_KEY, e));
    }, 400);
  }, [step, name, totalWeeks, cycleDays, cyclePattern, dayIds, isTrainingDay, workouts, editId, isReviewMode, isSharedEditMode]);
  useEffect(() => () => {
    if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current);
    const pending = pendingDraft.current;
    if (pending && !draftDeleted.current) {
      AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(pending))
        .catch((e) => warnStorage("setItem", DRAFT_KEY, e));
    }
  }, []);

  // Leaving with something unsaved asks first: save it or discard it. Unsaved
  // is a program being edited that has changed (`hasChanges`, through
  // workoutsEqual's sorted keys: plain JSON.stringify read insertion-order
  // differences as phantom changes), or a new one begun. usePreventRemove
  // holds the screen while it would ask (expo-router 58 dropped the
  // `beforeRemove` event this used to listen for); leaving on purpose, a save
  // or Discard, stands it down first.
  const [leaving, setLeaving] = useState(false);
  const unsaved = isEditMode || isReviewMode || isSharedEditMode
    ? hasChanges
    : name.trim().length > 0 || step === 2 || Object.values(workouts).some(exs => exs.length > 0);
  const standDownLeaveGuard = usePreventRemove(!leaving && unsaved, async ({ repeat }) => {
    // A review its asker has taken back (user request, 2026-11-22) has
    // nowhere to save to: it leaves without asking, and the review screen
    // under it says who took it back. Asked only when the server can answer,
    // and never for long: with no answer it asks as always, so nothing edited
    // is let go on a guess.
    if (isReviewMode && reviewId && !offline) {
      const gone = await Promise.race([
        reviewTakenBack(reviewId),
        new Promise<boolean>(resolve => setTimeout(() => resolve(false), 2500)),
      ]);
      if (gone) {
        setLeaving(true);
        repeat();
        return;
      }
    }
    Alert.alert(
      "Unsaved Changes",
      "Would you like to save your progress or discard it?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => {
            setLeaving(true);
            draftDeleted.current = true;
            AsyncStorage.removeItem(DRAFT_KEY).catch((err) => warnStorage("removeItem", DRAFT_KEY, err));
            repeat();
          },
        },
        {
          text: isReviewMode ? "Save" : "Save Draft",
          onPress: async () => {
            if (isReviewMode && reviewId) {
              // Review mode has no auto-save draft — persist edits to the
              // SentProgram snapshot before navigating away.
              const programName = name.trim() || "My Program";
              const savedCyclePattern = cyclePattern.map((n, i) => isTrainingDay[i] ? trainingDayName(n) : "Rest");
              const savedDayIds = normalizeDayIds(dayIds, savedCyclePattern.length);
              // Same re-key as handleFinish — this path can fire from Step 1,
              // where a typed rename hasn't been folded into the keys yet.
              const savedWorkouts = stampForSave(canonicalizeWorkouts(workouts, savedCyclePattern, isTrainingDay));
              const trainingDays = isTrainingDay.filter(Boolean).length;
              try {
                const target = await loadReviewEntry();
                const prev = target?.programSnapshot;
                const startDate = formatStoredDate(new Date());
                const updatedSnap: SavedProgram = {
                  id: prev?.id ?? `snap_${Date.now()}`,
                  name: programName,
                  totalWeeks,
                  currentWeek: prev?.currentWeek ?? 0,
                  status: prev?.status ?? "created",
                  startDate: prev?.startDate ?? startDate,
                  trainingDays,
                  cycleDays,
                  cyclePattern: savedCyclePattern,
                  dayIds: savedDayIds,
                  workouts: savedWorkouts,
                  extraWorkouts: prev?.extraWorkouts,
                  cycleOffset: prev?.cycleOffset,
                  completedDate: prev?.completedDate,
                };
                await updateSentProgram(reviewId, { programSnapshot: updatedSnap, programName, lastEditedAtISO: new Date().toISOString() });
              } catch (err) {
                // Taken back meanwhile: nowhere to save it, so it leaves, and
                // the review screen says who took it back.
                if (err instanceof ReviewWithdrawnError) {
                  setLeaving(true);
                  repeat();
                  return;
                }
                // Stay put and say so: leaving looked like a save that
                // worked (offline). Discard is still there to leave without it.
                Alert.alert("Couldn't save", alertMessage(err, "Check your connection and try again."));
                return;
              }
            }
            setLeaving(true);
            repeat();
          },
        },
      ]
    );
  });
  /** Saved: back out without the guard asking. */
  const leaveSaved = useCallback(() => {
    setLeaving(true);
    standDownLeaveGuard();
    router.back();
  }, [standDownLeaveGuard, router]);

  const handleCycleDaysChange = useCallback((next: number) => {
    const clamped = clamp(next, 2, 14);
    setCycleDays(clamped);
    setCyclePattern(prev =>
      clamped > prev.length ? [...prev, ...Array(clamped - prev.length).fill("")] : prev.slice(0, clamped)
    );
    setIsTrainingDay(prev =>
      clamped > prev.length ? [...prev, ...Array(clamped - prev.length).fill(false)] : prev.slice(0, clamped)
    );
    // Grow/trim alongside the pattern. Existing slots keep their ids, so
    // shrinking and re-growing the cycle doesn't renumber the days that stayed.
    setDayIds(prev => normalizeDayIds(prev, clamped));
  }, []);

  const toggleDay = useCallback((index: number) => {
    setIsTrainingDay(prev => { const next = [...prev]; next[index] = !next[index]; return next; });
  }, []);

  const setDayName = useCallback((index: number, text: string) => {
    setCyclePattern(prev => { const next = [...prev]; next[index] = text; return next; });
  }, []);

  // ── Reusing a day (user request, 2026-11-22; utils/reuseDays.ts) ──
  // Setup's From Other Programs and From Saved Workouts, for a program of your
  // own (not one being reviewed or a send being edited): a day copied from
  // another of your programs (never this one, never an archived one) or from
  // a saved workout. Ticked is read off the days themselves (daysOfSources),
  // so a draft brought back or a program opened to edit shows the same, and a
  // day changed since is the program's own. Cheap on every keystroke: a day's
  // exercises are compared only with a source of its name. One can be on
  // several days (user request, 2026-11-21: Push twice a week, then one of
  // them changed a little), each a copy of its own.
  const offersReuse = !isReviewMode && !isSharedEditMode;
  const { saved: savedList, reload: reloadSaved } = useSavedWorkouts(offersReuse);
  // Back on this page, one may have been saved meanwhile (the Workout tab's
  // under it in the stack). The programs are read again on focus by the hook.
  useFocusEffect(useCallback(() => {
    if (offersReuse) void reloadSaved();
  }, [offersReuse, reloadSaved]));
  const otherPrograms = useReusablePrograms(offersReuse, editId);
  const savedSources = useMemo(() => savedList.map(savedSource), [savedList]);
  const reusePrograms = useMemo<ReuseProgram[]>(
    () => otherPrograms.map(p => ({ id: p.id, name: p.name, days: programSources(p) })),
    [otherPrograms],
  );
  // Saved workouts first: a day holding one shows its bookmark.
  const reuseSources = useMemo(() => [...savedSources, ...reusePrograms.flatMap(p => p.days)], [savedSources, reusePrograms]);
  const sourceDays = useMemo(
    () => daysOfSources({ cyclePattern, isTrainingDay, dayIds, workouts }, reuseSources),
    [reuseSources, cyclePattern, isTrainingDay, dayIds, workouts],
  );
  const cameFrom = useMemo(() => dayFrom(reuseSources, sourceDays), [reuseSources, sourceDays]);
  // The ReuseDaySheet, by the step it opened on; null while it's shut.
  const [reuseOpen, setReuseOpen] = useState<ReuseStep | null>(null);

  const applyReuseCycle = useCallback((next: BuilderCycle) => {
    setCyclePattern(next.cyclePattern);
    setIsTrainingDay(next.isTrainingDay);
    setDayIds(next.dayIds);
    setWorkouts(next.workouts);
    if (next.cyclePattern.length !== cycleDays) setCycleDays(next.cyclePattern.length);
  }, [cycleDays]);
  // A copy of it on the next open training day (openDayFor): its tick, and
  // its + once it's on one already.
  const placeSource = useCallback((s: DaySource) => {
    const cycle: BuilderCycle = { cyclePattern, isTrainingDay, dayIds, workouts };
    const at = openDayFor(cycle);
    if (at === null) {
      Alert.alert(
        "No Day for It",
        `Every day of the cycle has a workout, and a cycle can't be longer than ${MAX_CYCLE_DAYS} days. Clear a day to put ${s.name} on it.`,
      );
      return;
    }
    applyReuseCycle(withSourceOnDay(cycle, at, s, makeExerciseId()));
  }, [cyclePattern, isTrainingDay, dayIds, workouts, applyReuseCycle]);
  const toggleSource = useCallback((s: DaySource) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!sourceDays.has(s.key)) {
      placeSource(s);
      return;
    }
    // Unticked: off every day holding it, each open again. Nothing of the
    // program's own goes with it (a day changed since isn't one), but numbers
    // or notes put in since would, so that asks first.
    const cycle: BuilderCycle = { cyclePattern, isTrainingDay, dayIds, workouts };
    const takeOff = () => applyReuseCycle(withSourceTakenOff(cycle, s));
    const changed = changedDays(cycle, s);
    if (changed.length === 0) {
      takeOff();
      return;
    }
    Alert.alert(
      `Take ${s.name} Off?`,
      `${daysInWords(changed)} ${changed.length === 1 ? "has" : "have"} weights, reps or notes put in since it was added, and they'd go with it.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Take Off", style: "destructive", onPress: takeOff },
      ],
    );
  }, [cyclePattern, isTrainingDay, dayIds, workouts, sourceDays, applyReuseCycle, placeSource]);

  const handleNext = useCallback(() => {
    const days = trainingDayKeys(cyclePattern, isTrainingDay);
    setWorkouts(prev => {
      const prevKeys = Object.keys(prev);
      if (prevKeys.length === days.length && days.every(d => d in prev)) return prev;
      return canonicalizeWorkouts(prev, cyclePattern, isTrainingDay);
    });
    // Setup stays drawn beside Workouts now, so a box on it kept the keyboard
    // up over a page it isn't on: it goes down with the page.
    Keyboard.dismiss();
    setStep(2);
  }, [cyclePattern, isTrainingDay]);

  const addExercise = useCallback((day: string, exName: string, setCount = 1, customId?: string) => {
    setWorkouts(prev => {
      // A stale day key must not conjure a phantom day into the map (it would
      // render as a bogus day card and get saved with the program).
      if (!(day in prev)) {
        if (__DEV__) console.warn("[avenas] addExercise: unknown day key", day);
        return prev;
      }
      // New exercises inherit the prevailing rest timer: the most common
      // restSeconds (> 0) across the whole draft. Once the user sets a rest
      // anywhere (or applies one to all), later additions follow it — no
      // repeated wheel trips. Ties keep the first-seen value (stable).
      const restCounts = new Map<number, number>();
      for (const d of Object.keys(prev)) {
        for (const e of prev[d] ?? []) {
          const r = e.restSeconds ?? 0;
          if (r > 0) restCounts.set(r, (restCounts.get(r) ?? 0) + 1);
        }
      }
      let inheritedRest: number | undefined;
      let bestCount = 0;
      restCounts.forEach((n, r) => { if (n > bestCount) { bestCount = n; inheritedRest = r; } });

      const sets: ProgramSet[] = Array.from(
        { length: Math.max(1, Math.round(setCount)) },
        () => ({ type: "working" as const })
      );
      return {
        ...prev,
        [day]: [...(prev[day] ?? []), {
          id: makeExerciseId(),
          name: exName,
          // Which custom exercise it is (utils/exerciseNames.ts exerciseIdentity).
          ...(customId ? { customId } : {}),
          sets,
          ...(inheritedRest !== undefined ? { restSeconds: inheritedRest } : {}),
        }],
      };
    });
  }, []);

  // `day` is a captured key string ("2:Push"), and several paths re-key the
  // workouts map (day reorder, a rename between steps). A stale key used to
  // throw here (`prev[day].map` on undefined); it has to be a no-op instead.
  const updateExercise = useCallback((day: string, id: string, field: keyof Exercise, value: string | number | boolean) => {
    setWorkouts(prev => {
      const list = prev[day];
      if (!list) return prev;
      return { ...prev, [day]: list.map(e => e.id === id ? { ...e, [field]: value } : e) };
    });
  }, []);

  // Change an exercise for another IN ITS PLACE (the reorder sheet's Change, or
  // a tap on its name): only the exercise changes (utils/exerciseSwap.ts
  // swapInProgram). Its sets stay as they are, warm-ups, target weights, reps
  // and ranges included, with its rest and Hold setting, and so does its id, its
  // place in the day, so it never needs deleting, re-adding at the bottom and
  // dragging back up. Its note goes with it, the question having said so: kept,
  // the new exercise wore the old one's every week (user report, 2026-12-21).
  // Like removeExercise, a stale day key falls back to the day holding the id.
  const swapExercise = useCallback((day: string, id: string, name: string, customId?: string) => {
    setWorkouts(prev => {
      const owner = prev[day]?.some(e => e.id === id)
        ? day
        : Object.keys(prev).find(k => prev[k]?.some(e => e.id === id));
      if (!owner) return prev;
      return {
        ...prev,
        [owner]: prev[owner].map(e => (e.id === id ? swapInProgram(e, { name, customId }) : e)),
      };
    });
  }, []);

  /** The exercise a swap is replacing, for the picker's "Replacing …" line and
   *  its question. */
  const exerciseById = (id: string) => {
    for (const list of Object.values(workouts)) {
      const ex = list.find(e => e.id === id);
      if (ex) return ex;
    }
    return undefined;
  };
  const replacing = pickerState?.replaceId ? exerciseById(pickerState.replaceId) : undefined;

  const updateExerciseSets = useCallback((day: string, id: string, sets: ProgramSet[]) => {
    setWorkouts(prev => {
      const list = prev[day];
      if (!list) return prev;
      return { ...prev, [day]: list.map(e => e.id === id ? { ...e, sets } : e) };
    });
  }, []);

  // "Apply to All" in the rest picker: one rest value for every exercise on
  // every day. Individual exercises can still be changed afterwards.
  const applyRestToAll = useCallback((secs: number) => {
    setWorkouts(prev => {
      const next: WorkoutMap = {};
      for (const day of Object.keys(prev)) {
        next[day] = prev[day].map(e => ({ ...e, restSeconds: secs }));
      }
      return next;
    });
  }, []);

  // Pending "remove after the collapse animation" timers, keyed by exercise id.
  const collapseTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // Idempotent: a no-op when the day key is stale or the exercise is already
  // gone, and it returns the SAME workouts object so it can't spawn a phantom
  // draft write. Both the animation callback and the safety timer call it.
  const removeExercise = useCallback((day: string, id: string) => {
    const timer = collapseTimers.current.get(id);
    if (timer) { clearTimeout(timer); collapseTimers.current.delete(id); }
    setWorkouts(prev => {
      const list = prev[day];
      if (list?.some(e => e.id === id)) return { ...prev, [day]: cleanSupersets(list.filter(e => e.id !== id)) };
      // The day key can be rewritten between the tap and the removal (a day
      // reorder re-indexes every key), so fall back to whichever day holds the
      // id. Exercise ids are unique across the whole map — dedupeExerciseIds
      // guarantees it — so this stays exact, and a delete can never be lost.
      const owner = Object.keys(prev).find(k => prev[k]?.some(e => e.id === id));
      if (!owner) return prev;
      return { ...prev, [owner]: cleanSupersets(prev[owner].filter(e => e.id !== id)) };
    });
    setCollapsingIds(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  // The collapse animation is cosmetic; the removal is NOT allowed to depend on
  // it. CollapsibleCard only removes the exercise from its withTiming callback
  // when `finished` is true and latches so it can never retry — so an animation
  // cut short (a reorder re-parenting the keyed card, a re-render storm) used to
  // leave the exercise sitting at height 0: invisible, still counted in the day
  // badge, still saved on Update, impossible to delete. Schedule it either way.
  const startCollapse = useCallback((day: string, id: string) => {
    setCollapsingIds(prev => prev.has(id) ? prev : new Set(prev).add(id));
    const existing = collapseTimers.current.get(id);
    if (existing) clearTimeout(existing);
    // Slightly past CollapsibleCard's 280ms collapse, so the animation normally
    // lands first and this only fires when it didn't.
    collapseTimers.current.set(id, setTimeout(() => removeExercise(day, id), 340));
  }, [removeExercise]);

  useEffect(() => () => {
    collapseTimers.current.forEach(clearTimeout);
    collapseTimers.current.clear();
  }, []);

  // Stable identities for the Step 2 handlers that end up as DayCard /
  // ExerciseRow props — inline arrows here would defeat their memo() and make
  // every keystroke in a set input re-render every day card (that lag was
  // user-visible on device).
  //
  // Both picker openers close the sheets first: see the single-modal note above.
  const openPickerForDay = useCallback((day: string) => {
    setSummaryOpen(false);
    setReorderDay(null);
    setOptionsFor(null);
    setPickerState({ day });
  }, []);
  const editExerciseInPicker = useCallback((day: string, id: string) => {
    setSummaryOpen(false);
    setReorderDay(null);
    setOptionsFor(null);
    setPickerState({ day, replaceId: id });
  }, []);
  const openReorderForDay = useCallback((day: string) => {
    setSummaryOpen(false);
    setPickerState(null);
    setOptionsFor(null);
    setReorderDay(day);
  }, []);
  const openOptions = useCallback((day: string, id: string) => {
    Keyboard.dismiss();
    setSummaryOpen(false);
    setReorderDay(null);
    setPickerState(null);
    setOptionsFor({ day, id });
  }, []);
  // The ··· sheet Change or Re-order was picked in, whose back (the picker's,
  // the reorder sheet's) opens it again (user request, 2026-12-23: "I want
  // back buttons to go back to the pop up for this exercise"); null when they
  // were opened some other way (the +, a reorder row's Change), and they have
  // none.
  const [backToSheet, setBackToSheet] = useState<{ day: string; id: string } | null>(null);
  // Opens it again on an exercise still in the program; nothing for one gone
  // since (an options sheet on nothing would hold every other sheet back).
  const reopenOptions = (to: { day: string; id: string }) => {
    setBackToSheet(null);
    if (Object.values(workouts).some(list => list?.some(e => e.id === to.id))) openOptions(to.day, to.id);
  };

  // A superset member's rest is the superset's, after each round, so setting
  // it sets every member's (utils/supersets.ts).
  const setExerciseRest = useCallback((day: string, id: string, secs: number) => {
    setWorkouts(prev => {
      const list = prev[day];
      const i = list?.findIndex(e => e.id === id) ?? -1;
      if (!list || i < 0) return prev;
      const members = new Set(runOf(list, i) ?? [i]);
      return { ...prev, [day]: list.map((e, k) => (members.has(k) && e.restSeconds !== secs ? { ...e, restSeconds: secs } : e)) };
    });
  }, []);
  // Superset With: the exercise picked comes to just after this one (after
  // its superset's last) and takes its rest. Remove from Superset takes it out.
  const joinExerciseSuperset = useCallback((day: string, id: string, pickId: string) => {
    setWorkouts(prev => {
      const list = prev[day];
      const at = list?.findIndex(e => e.id === id) ?? -1;
      const pick = list?.findIndex(e => e.id === pickId) ?? -1;
      return !list || at < 0 || pick < 0 ? prev : { ...prev, [day]: joinSuperset(list, at, pick) };
    });
  }, []);
  const leaveExerciseSuperset = useCallback((day: string, id: string) => {
    setWorkouts(prev => {
      const list = prev[day];
      const i = list?.findIndex(e => e.id === id) ?? -1;
      return !list || i < 0 ? prev : { ...prev, [day]: leaveSuperset(list, i) };
    });
  }, []);

  const reorderExercises = useCallback((day: string, exercises: Exercise[]) => {
    setWorkouts(prev => (day in prev ? { ...prev, [day]: exercises } : prev));
  }, []);

  // Reorder the cycle (Workout Summary sheet): move the day at `from` to `to`,
  // carrying its Training/Rest flag, its stable id AND its exercises. Or put
  // the training days in a new order in their own slots (Go to Day's Reorder),
  // each carrying the same. The rules live in utils/programDays.ts (day
  // identity owns them, and they're covered by
  // scripts/verify-program-edits.ts); this just fans the result into state.
  const applyCycle = useCallback((next: CycleSlots) => {
    setCyclePattern(next.cyclePattern);
    setIsTrainingDay(next.isTrainingDay);
    setDayIds(next.dayIds);
    setWorkouts(next.workouts);
  }, []);
  const reorderCycleDays = useCallback((from: number, to: number) => {
    applyCycle(reorderCycleSlots(from, to, { cyclePattern, isTrainingDay, dayIds, workouts }));
  }, [cyclePattern, isTrainingDay, dayIds, workouts, applyCycle]);
  const arrangeCycleDays = useCallback((slots: number[]) => {
    applyCycle(arrangeTrainingDays(slots, { cyclePattern, isTrainingDay, dayIds, workouts }));
  }, [cyclePattern, isTrainingDay, dayIds, workouts, applyCycle]);

  const handleFinish = useCallback(() => {
    const programName = name.trim() || "My Program";
    const savedCyclePattern = cyclePattern.map((n, i) => isTrainingDay[i] ? trainingDayName(n) : "Rest");
    const trainingDays = isTrainingDay.filter(Boolean).length;
    const startDate = formatStoredDate(new Date());
    // Re-key onto the names being saved. Step 2 already produces this form, but
    // Update is reachable from Step 1 — a rename typed there would otherwise be
    // written with the day labelled one thing and its exercises filed under the
    // old label, which reads to every other screen as an empty day. Weights
    // from before units were recorded are stamped with the unit they were being
    // read in, so they read the same on the other end.
    const savedWorkouts = stampForSave(canonicalizeWorkouts(workouts, savedCyclePattern, isTrainingDay));
    // A day that was BOTH renamed and re-stocked is a different workout now, so
    // it gets a new id and its logged sessions stay with the old one — which the
    // Progress page then shows as a historical day beside the new one. Renaming
    // alone, re-stocking alone, and moving a day to another slot all keep the id
    // (and so keep one continuous trend). Only meaningful against a program that
    // already exists: a fresh one has no sessions to strand.
    const editedFrom = originalEdit;
    const savedDayIds = editedFrom
      ? forkChangedDayIds(
          { cyclePattern: editedFrom.cyclePattern, dayIds: editedFrom.dayIds, workouts: editedFrom.workouts },
          {
            cyclePattern: savedCyclePattern,
            dayIds: normalizeDayIds(dayIds, savedCyclePattern.length),
            workouts: savedWorkouts,
          },
        )
      : normalizeDayIds(dayIds, savedCyclePattern.length);

    if (isSharedEditMode && sharedId) {
      // Shared-edit mode — write the edited program back into the SharedProgram
      // snapshot and clear acceptedAtISO so the recipient gets a tick to re-accept the update.
      const doSharedSave = async () => {
        try {
          // Store load (not raw AsyncStorage) — cloud shares only exist there.
          const list = await loadSharedPrograms();
          const target = list.find(s => s.id === sharedId);
          const prev = target?.programSnapshot;
          const updatedSnap: SavedProgram = {
            id: prev?.id ?? `snap_${Date.now()}`,
            name: programName,
            totalWeeks,
            currentWeek: prev?.currentWeek ?? 0,
            status: prev?.status ?? "created",
            startDate: prev?.startDate ?? startDate,
            trainingDays,
            cycleDays,
            cyclePattern: savedCyclePattern,
            dayIds: savedDayIds,
            workouts: savedWorkouts,
            extraWorkouts: prev?.extraWorkouts,
            cycleOffset: prev?.cycleOffset,
            completedDate: prev?.completedDate,
          };
          if (!target) throw new Error("Shared program not found");
          await updateSharedProgramBatch(batchKeyOf(target), {
            programSnapshot: updatedSnap,
            programName,
            lastEditedAtISO: new Date().toISOString(),
            acceptedAtISO: undefined,
          });
        } catch (e) {
          Alert.alert("Save failed", alertMessage(e, "Please try again."));
          return;
        }
        leaveSaved();
      };
      doSharedSave();
      return;
    }

    if (isReviewMode && reviewId) {
      // Review mode — write the edited program back into the SentProgram's
      // snapshot so the trainer's edits are what gets returned on Send Back.
      const doReview = async () => {
        try {
          // Store load (not raw AsyncStorage) — cloud review rows only exist there.
          const target = await loadReviewEntry();
          const prev = target?.programSnapshot;
          const updatedSnap: SavedProgram = {
            id: prev?.id ?? `snap_${Date.now()}`,
            name: programName,
            totalWeeks,
            currentWeek: prev?.currentWeek ?? 0,
            status: prev?.status ?? "created",
            startDate: prev?.startDate ?? startDate,
            trainingDays,
            cycleDays,
            cyclePattern: savedCyclePattern,
            dayIds: savedDayIds,
            workouts: savedWorkouts,
            extraWorkouts: prev?.extraWorkouts,
            cycleOffset: prev?.cycleOffset,
            completedDate: prev?.completedDate,
          };
          await updateSentProgram(reviewId, { programSnapshot: updatedSnap, programName, lastEditedAtISO: new Date().toISOString() });
        } catch (e) {
          // Taken back while it was open (user request, 2026-11-22): nowhere
          // to save it. It leaves, and the review screen says who took it
          // back; "Save failed" left the trainer on a page with nothing to do.
          if (e instanceof ReviewWithdrawnError) {
            leaveSaved();
            return;
          }
          Alert.alert("Save failed", alertMessage(e, "Please try again."));
          return;
        }
        leaveSaved();
      };
      doReview();
      return;
    }

    if (isEditMode) {
      // Edit mode — update the existing program in place
      // Its rest days and moves kept legal for the cycle as edited
      // (marksAfterEdit), as every save of a program must; and never shorter
      // than its run has reached, read again as it saves since the week can
      // have moved on with the builder open (withTotalWeeks). A change of its
      // days keeps the cycle it ran with for the days gone by, before `today`,
      // the app's today (utils/programCycles.ts; user request, 2026-12-03).
      const edit = (p: SavedProgram, today: string): SavedProgram => marksAfterEdit(p, {
        ...withTotalWeeks(p, totalWeeks),
        name: programName,
        trainingDays,
        cycleDays,
        cyclePattern: savedCyclePattern,
        dayIds: savedDayIds,
        workouts: savedWorkouts,
      }, today);
      // The programs changed as they're stored as it saves, in its turn with
      // every other change to them (utils/storage.ts inTurn): written over the
      // list read before a question (Carry On?), whatever changed while it was
      // up (a workout finishing a program, the other phone's backup) went.
      // Throws when they can't be read or written; nothing's left then.
      const write = async <T,>(change: (stored: SavedProgram[]) => { next: SavedProgram[]; out: T }): Promise<T> => {
        const out = await inTurn(async () => {
          const { next, out } = change(await readList<SavedProgram>(PROGRAMS_KEY));
          await writeList(PROGRAMS_KEY, next);
          return out;
        });
        draftDeleted.current = true;
        // Saved: a draft left behind says nothing about the save.
        await AsyncStorage.removeItem(DRAFT_KEY).catch(err => warnStorage("removeItem", DRAFT_KEY, err));
        scheduleCloudPush();
        return out;
      };
      const doUpdate = async () => {
        let existing: SavedProgram[];
        try {
          existing = await readList<SavedProgram>(PROGRAMS_KEY);
        } catch (e) {
          Alert.alert("Save failed", alertMessage(e, "Please try again."));
          return;
        }
        const stored = existing.find(p => p.id === editId);
        // More weeks on a finished program carries it on (user decision,
        // 2026-11-05): asked first, since it becomes the active program.
        if (stored?.status === "completed" && totalWeeks > stored.totalWeeks) {
          void confirmCarryOn(existing, stored);
          return;
        }
        // The app's today (before 3am, still yesterday): the days gone by end
        // the day before it, and the moves are paired again from the next.
        const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
        const logged = Array.isArray(history) ? history : [];
        try {
          await write(stored => {
            const today = getEffectiveToday(stored.find(p => p.status === "active") ?? null, logged);
            return { next: stored.map(p => (p.id === editId ? edit(p, today) : p)), out: null };
          });
        } catch (e) {
          Alert.alert("Save failed", alertMessage(e, "Please try again."));
          return;
        }
        leaveSaved();
      };
      // The finished program, edited, picked back up where it finished as the
      // active program (carryOnProgram), in place of the one active now.
      // Cancel leaves the builder as it is, nothing saved.
      const confirmCarryOn = async (existing: SavedProgram[], stored: SavedProgram) => {
        const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
        const logged = Array.isArray(history) ? history : [];
        // The edit made by carryOnProgram, which reads where the run left off
        // from the program as it finished.
        const { programs: carried } = carryOnProgram(
          existing,
          stored.id,
          p => edit(p, todayYMD()),
          logged,
          todayYMD(),
        );
        const resumed = carried.find(p => p.id === stored.id);
        if (!resumed || resumed.status !== "active") return;
        const current = existing.find(p => p.status === "active");
        const currentWeek = current ? getCurrentWeek(current) : 0;
        const replacing = !current ? ""
          : currentWeek >= current.totalWeeks
            ? ` "${current.name}" has reached its last week, so it will be marked complete.`
            : ` "${current.name}" stops being your active program, and making it active again later starts it over from week 1.`;
        // Made active, it replaces a custom workout on the Workout tab, as
        // My Programs' Make Active does: one under way is said here.
        const custom = await loadHeldCustomWorkout();
        const started = custom?.started ? custom : null;
        Alert.alert(
          "Carry On?",
          `"${programName}" is complete. Saving ${totalWeeks} weeks picks it back up as your active program from where it finished, in week ${getCurrentWeek(resumed)} of ${totalWeeks}. The days since it finished don't count.${replacing}${started ? `\n\n${customWorkoutGoes(started.name, programName, true)}` : ""}`,
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Carry On",
              style: current || started ? "destructive" : "default",
              onPress: async () => {
                // Carried on from the programs as they are now, the question
                // answered: as they were before it, a change made while it was
                // up was written away.
                let made: { before: SavedProgram[]; after: SavedProgram[]; ended: FinishedProgram | null };
                try {
                  made = await write(now => {
                    const again = carryOnProgram(now, stored.id, p => edit(p, todayYMD()), logged, todayYMD());
                    return { next: again.programs, out: { before: now, after: again.programs, ended: again.finished } };
                  });
                  // A day picked for today belonged to the program that was
                  // active, as when another is made active, and a custom
                  // workout's goes, the custom workout with it while it
                  // isn't started (utils/heldSession.ts).
                  await AsyncStorage.removeItem(WORKOUT_DAY_OVERRIDE_KEY);
                } catch (e) {
                  Alert.alert("Save failed", alertMessage(e, "Please try again."));
                  return;
                }
                void tellBoardsOfSwitch(made.before, made.after);
                // Under way, the Workout tab keeps it until told, after the pick.
                if (started) replaceWorkout();
                // The one it replaced, run to its end, finishes as Mark
                // Complete would finish it.
                if (made.ended) void awardProgramAchievement(made.ended.program, made.ended.week);
                leaveSaved();
              },
            },
          ],
        );
      };
      doUpdate();
      return;
    }

    // Create mode — add new program
    const newProgram: SavedProgram = {
      id: Date.now().toString(),
      name: programName,
      totalWeeks,
      currentWeek: 0,
      status: "created",
      startDate,
      trainingDays,
      cycleDays,
      cyclePattern: savedCyclePattern,
      dayIds: savedDayIds,
      workouts: savedWorkouts,
    };

    // `startYMD`: the day picked for it to start (utils/programStart.ts), when
    // it's made active. `replaceStarted`: a custom workout under way on the
    // Workout tab, which the prompt said goes.
    const save = async (makeActive: boolean, startYMD?: string, replaceStarted = false) => {
      try {
        const history = makeActive ? await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []) : [];
        // Added to the programs as they're stored now, in its turn with every
        // other change to them (utils/storage.ts inTurn).
        const { existing, updated, finished } = await inTurn(async () => {
          const existing = await readList<SavedProgram>(PROGRAMS_KEY);
          let updated = [...existing, newProgram];
          // The outgoing program, when activating this one finishes it.
          let finished: FinishedProgram | null = null;
          if (makeActive) {
            // My Programs' Make Active, the one rule for both: the old active
            // demoted by the week it reached (utils/programLifecycle.ts).
            ({ programs: updated, finished } = activateProgram(
              updated, newProgram.id, startDate, Array.isArray(history) ? history : [], startYMD ? storedStart(startYMD) : startDate,
            ));
          }
          await writeList(PROGRAMS_KEY, updated);
          return { existing, updated, finished };
        });
        // A same-day change-day override belongs to the demoted program — clear
        // it so the workout tab shows the new program's scheduled day. A
        // custom workout's goes too, and the custom workout with it while it
        // isn't started (utils/heldSession.ts); under way, the tab keeps it
        // until told, after the pick.
        if (makeActive) {
          await AsyncStorage.removeItem(WORKOUT_DAY_OVERRIDE_KEY)
            .catch((err) => warnStorage("removeItem", WORKOUT_DAY_OVERRIDE_KEY, err));
          if (replaceStarted) replaceWorkout();
        }
        scheduleCloudPush();
        // The program it took the place of may be one a group's doing.
        if (makeActive) void tellBoardsOfSwitch(existing, updated);
        // Same as programs.tsx handleMakeActive: replacing a program that ran
        // to its end finishes it, which earns the achievement.
        const done = finished as FinishedProgram | null;
        if (done) void awardProgramAchievement(done.program, done.week);
      } catch (e) {
        Alert.alert("Save failed", alertMessage(e, "Please try again."));
        return;
      }
      draftDeleted.current = true;
      AsyncStorage.removeItem(DRAFT_KEY).catch((err) => warnStorage("removeItem", DRAFT_KEY, err));
      leaveSaved();
    };

    // Making it active ends the current program's run: it's shelved where it
    // stands, and making it active again later starts it over from week 1. Set
    // as Active is the first prompt's first button, so with another program
    // active it asks again, rather than let a stray tap cost someone their place
    // in a program (user request, 2026-10-13). Keep Current Program saves this
    // one inactive, which is what the first prompt's "has been saved" promised.
    const confirmMakeActive = async (startYMD: string) => {
      let current: SavedProgram | undefined;
      try {
        const raw = await AsyncStorage.getItem(PROGRAMS_KEY);
        current = (raw ? (JSON.parse(raw) as SavedProgram[]) : []).find(p => p.status === "active");
      } catch (e) {
        warnStorage("getItem", PROGRAMS_KEY, e);
      }
      // It replaces a custom workout on the Workout tab too, as My Programs'
      // Make Active does (utils/customWorkout.ts): one under way is asked
      // about, and keeping it saves this one, not active.
      const custom = await loadHeldCustomWorkout();
      const started = custom?.started ? custom : null;
      if (!current && !started) {
        void save(true, startYMD);
        return;
      }
      if (!current) {
        Alert.alert(
          "Replace your custom workout?",
          customWorkoutGoes(started!.name, programName, false),
          [
            { text: "Replace", style: "destructive", onPress: () => save(true, startYMD, true) },
            { text: "Keep Custom Workout", onPress: () => save(false) },
            { text: "Cancel", style: "cancel" },
          ],
        );
        return;
      }
      Alert.alert(
        "Replace your active program?",
        `${replaceMessage(current, programName, startYMD)}${started ? `\n\n${customWorkoutGoes(started.name, programName, true)}` : ""}`,
        [
          { text: "Replace", style: "destructive", onPress: () => save(true, startYMD, !!started) },
          { text: "Keep Current Program", onPress: () => save(false) },
          { text: "Cancel", style: "cancel" },
        ],
      );
    };

    // When it starts first (components/ProgramStartSheet.tsx; user request,
    // 2026-11-16), then whether it replaces the one running, which can then say
    // when. The sheet waits for the prompt to go (one at a time).
    const askStart = async () => {
      const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
      setTimeout(() => setStartPick({
        name: programName,
        history: Array.isArray(history) ? history : [],
        then: ymd => void confirmMakeActive(ymd),
      }), ALERT_SETTLE_MS);
    };

    Alert.alert(
      "Program Created!",
      `"${programName}" has been saved. Would you like to set it as your active program?`,
      [
        { text: "Set as Active", onPress: () => void askStart() },
        { text: "Not Now", onPress: () => save(false) },
        { text: "Cancel", style: "cancel" },
      ]
    );
  }, [name, totalWeeks, cycleDays, cyclePattern, dayIds, isTrainingDay, workouts, originalEdit, leaveSaved, isEditMode, editId, isReviewMode, reviewId, isSharedEditMode, sharedId, loadReviewEntry, stampForSave, replaceWorkout]);
  // Update and Create Program take the keyboard down first and save once it's
  // gone (hooks/useKeyboardFirst.ts): iOS puts an exercise note's last word
  // right only as the keyboard leaves its box, and Update, tapped with it up,
  // saved the word as typed. What's saved is the program as it is by then,
  // handleFinish's latest through its ref.
  const keyboardFirst = useKeyboardFirst();
  const handleFinishRef = useRef(handleFinish);
  useLayoutEffect(() => { handleFinishRef.current = handleFinish; });
  const onFinishTap = () => keyboardFirst(() => handleFinishRef.current());

  const backToSetup = () => { Keyboard.dismiss(); setStep(1); };
  const handleBack = () => { if (step === 2) backToSetup(); else router.back(); };
  const onStepPress = (s: 1 | 2) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (s === 2) handleNext();
    else backToSetup();
  };

  // A training day can't be called Rest, in any case: the word marks a rest
  // day (utils/programDays.ts readsAsRest), and Step 1 says so under the days.
  const canProceed =
    name.trim().length > 0 &&
    isTrainingDay.some(Boolean) &&
    isTrainingDay.every((isTraining, i) => !isTraining || (cyclePattern[i].trim().length > 0 && !readsAsRest(cyclePattern[i])));

  // ── Sticky day header (Step 2) ──────────────────────────────────────────────
  // A scroll-linked filmstrip of the day names, pinned at the top next to the back
  // button. Every name is stacked in one strip and a single scrollY-driven
  // translateY rolls the active one into place — so it animates identically in BOTH
  // scroll directions (no discrete state flip that only played one way). Each title
  // also fades as it rolls off centre, so titles dissolve instead of hard-clipping
  // at the bar edges. scrollY is native RN Animated (not Reanimated — avoids the
  // Reanimated.ScrollView reflow bug).
  const [scrollY] = useState(() => new Animated.Value(0));
  const scrollRef = useRef<ScrollViewInstance>(null);

  // The Summary button goes small on a scroll down Step 2, a round button with
  // its icon alone, and is the pill again on a scroll back up (user request,
  // 2026-12-08). The tab bar's own rules (utils/tabBarCollapse.ts): a finger's
  // scroll and the glide after it, never the page's own scrolling (Go to Day,
  // a field brought above the keyboard), and whole again at the page's top.
  // The tab bar itself now waits for the page's top and a scroll back up
  // leaves it away; the Summary keeps the scroll back up (`backOnScrollUp`),
  // having no tap that brings it back: a tap opens it. Workouts keeps its own
  // scroll while Setup is in view, so the Summary keeps its size with it, as
  // it was left (it went whole on a change of step while the two pages shared
  // one scroll).
  const [summarySmall, setSummarySmall] = useState(false);
  const [summaryScroll] = useState(() => tabBarScrollRules(setSummarySmall, { backOnScrollUp: true }));
  const dayOffsets = useRef<Record<string, number>>({});
  // What render reads of them: a copy, taken once a frame as they settle (the
  // ref itself is read only by handlers, never while rendering).
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  const daysOrder = useMemo(() => Object.keys(workouts), [workouts]);
  const PIN_TOP = insets.top + BACK_TOP;   // screen-Y where a day docks (aligns with back button)
  const PIN_H = 40;                  // one title row's height / roll distance
  // Coalesced to one re-render per frame: a CollapsibleCard's height animation
  // re-lays-out every day below it on every frame, so a bump per changed day
  // meant N full-screen renders per frame while an exercise was collapsing.
  const bumpFrame = useRef<number | null>(null);
  const onMeasureDay = useCallback((day: string, y: number) => {
    if (dayOffsets.current[day] === y) return;
    dayOffsets.current[day] = y;
    if (bumpFrame.current !== null) return;
    bumpFrame.current = requestAnimationFrame(() => {
      bumpFrame.current = null;
      setOffsets({ ...dayOffsets.current });
    });
  }, []);
  useEffect(() => () => {
    if (bumpFrame.current !== null) cancelAnimationFrame(bumpFrame.current);
  }, []);

  // The glass behind the pinned day name (user request, 2026-11-05: the white
  // pill was hard to see over the white cards). iOS draws glass wrongly under a
  // fade or a clip, so it can't roll and fade with the names: it stays put
  // behind them, as wide as the docked day's name, going from one name's width
  // to the next's over the same stretch of scroll the names roll over. It's
  // there once the first day docks, iOS dissolving it in (and out again above
  // it). Read off the scroll in JS, the names' roll staying native.
  const [nameWidths, setNameWidths] = useState<Record<string, number>>({});
  // The bar's width: the names' filmstrip spans it, past the pill's edge.
  const [pinBarW, setPinBarW] = useState(0);
  const pinWidth = useSharedValue(0);
  const pinWidthStyle = useAnimatedStyle(() => ({ width: pinWidth.value }));
  const [pinShown, setPinShown] = useState(false);
  const pinShownRef = useRef(false);
  const lastScrollY = useRef(0);
  const placePin = useCallback((y: number) => {
    lastScrollY.current = y;
    const docks = daysOrder.map(d => dayOffsets.current[d]);
    const widths = daysOrder.map(d => nameWidths[d]);
    // Workouts keeps its place while Setup is in view, and the pin with it,
    // sliding away and back with the page.
    const ready = docks.length > 0 && docks.every(o => o != null) && widths.every(w => w != null);
    const at = ready ? docks.map(o => (o as number) - PIN_TOP) : [];   // scrollY at which each day docks
    const shown = ready && y >= at[0] - PIN_H / 2;
    if (shown !== pinShownRef.current) {
      pinShownRef.current = shown;
      setPinShown(shown);
    }
    if (!ready) return;
    // Day i's name rolls in over the PIN_H before it docks; the glass goes
    // from the name before's width to its own over the same stretch.
    const ws = widths as number[];
    let w = ws[0];
    for (let i = 1; i < at.length && y > at[i] - PIN_H; i++) {
      const t = Math.min(1, (y - (at[i] - PIN_H)) / PIN_H);
      w = ws[i - 1] + (ws[i] - ws[i - 1]) * t;
    }
    pinWidth.set(w);
  }, [daysOrder, PIN_TOP, pinWidth, nameWidths]);
  // Again whenever the days move or are renamed, from where the page is.
  useEffect(() => { placePin(lastScrollY.current); }, [placePin, offsets]);
  // A name measured anew: kept, and placePin changing with it puts the glass
  // right from where the page is (the effect above).
  const onMeasureName = useCallback((day: string, w: number) => {
    setNameWidths(prev => (prev[day] === w ? prev : { ...prev, [day]: w }));
  }, []);
  useEffect(() => {
    const id = scrollY.addListener(({ value }) => placePin(value));
    return () => scrollY.removeListener(id);
  }, [scrollY, placePin]);

  // Jump the long Step 2 page to a day (Workout Summary's "Go to Day", and the
  // pinned day name's Go to Day). Lands exactly on the day's dock boundary, so
  // the pinned title strip shows it — the same scroll position you'd reach
  // scrolling there by hand. The small delay lets the sheet's modal finish
  // unmounting before the scroll animates.
  const jumpToDayKey = useCallback((key: string) => {
    const off = dayOffsets.current[key];
    if (off == null) return;
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, off - PIN_TOP + 2), animated: true }), 80);
  }, [PIN_TOP]);
  const jumpToDay = useCallback((cycleIdx: number) => {
    jumpToDayKey(`${cycleIdx}:${(cyclePattern[cycleIdx] ?? "").trim() || "Workout"}`);
  }, [cyclePattern, jumpToDayKey]);

  // Go to Day's rows: every training day in the page's order.
  const goToDays = useMemo<GoToDayRow[]>(() => daysOrder.flatMap(key => {
    const idx = parseDayKey(key)?.idx;
    if (idx == null) return [];
    const exs = workouts[key] ?? [];
    const sets = exs.reduce((n, e) => n + normaliseSets(e).length, 0);
    return [{
      key, idx, id: dayIds[idx] ?? key, name: dayLabel(key),
      contents: `${exs.length} exercise${exs.length === 1 ? "" : "s"} · ${sets} set${sets === 1 ? "" : "s"}`,
    }];
  }), [daysOrder, workouts, dayIds]);
  // From the pinned name, and from a day's own heading (user request,
  // 2026-11-07: the same sheet from there). No day is ticked (user request,
  // 2026-11-12): each has a + instead.
  const openGoToDay = useCallback(() => {
    Keyboard.dismiss();
    setGoToDayPurpose("go");
    setGoToDayOpen(true);
  }, []);

  // The floating + (user request, 2026-11-12: adding to a day meant scrolling
  // to the Add Exercise at its end, in every mode, a trainer's review and
  // shared edit included): pick the day (Go to Day's sheet, "add"), then the
  // exercise picker opens on it, and once they're added the page goes to that
  // day. One training day needs no picking. A day's + in Go to Day comes here
  // too. Closes the other sheets first, as every opener here does (the
  // single-modal note).
  const addFromPlus = useCallback((day: string) => {
    setSummaryOpen(false);
    setReorderDay(null);
    setOptionsFor(null);
    setPickerState({ day, thenGo: true });
  }, []);
  const openAddToDay = useCallback(() => {
    Keyboard.dismiss();
    if (daysOrder.length === 0) return;
    if (daysOrder.length === 1) { addFromPlus(daysOrder[0]); return; }
    setSummaryOpen(false);
    setReorderDay(null);
    setOptionsFor(null);
    setPickerState(null);
    setGoToDayPurpose("add");
    setGoToDayOpen(true);
  }, [daysOrder, addFromPlus]);

  // Strip translateY(scrollY): day 0 rolls in from one row below over the last PIN_H
  // before it docks (so it enters/exits like every other transition, not a pop);
  // thereafter it holds day i centred through day i's section and shifts by one row
  // over the last PIN_H before day i+1 docks. Piecewise + fully scroll-linked, so
  // it's symmetric both ways.
  const dayBoundaries = daysOrder.map(d => {
    const off = offsets[d];
    return off != null ? off - PIN_TOP : null;   // scrollY at which this day docks
  });
  let stripReady = dayBoundaries.length >= 1 && dayBoundaries.every(b => b != null);
  const stripInput: number[] = [];
  const stripOutput: number[] = [];
  if (stripReady) {
    for (let i = 0; i < dayBoundaries.length; i++) {
      const Bi = dayBoundaries[i] as number;
      // Roll from the previous row (day 0's "previous" is one row below = +PIN_H,
      // i.e. off-screen under the bar) up to this day centred, over [Bi-PIN_H, Bi].
      const fromTY = i === 0 ? PIN_H : -(i - 1) * PIN_H;
      stripInput.push(Bi - PIN_H); stripOutput.push(fromTY);
      stripInput.push(Bi);         stripOutput.push(-i * PIN_H);
    }
    // interpolate() needs a strictly-increasing input range; a mid-measure can
    // briefly produce non-monotonic offsets, so bail to static until stable.
    for (let k = 1; k < stripInput.length; k++) {
      if (stripInput[k] <= stripInput[k - 1]) { stripReady = false; break; }
    }
  }
  const stripTYNode = stripReady
    ? scrollY.interpolate({ inputRange: stripInput, outputRange: stripOutput, extrapolate: "clamp" })
    : null;
  const stripTY = stripTYNode ?? 0;
  // Each title is fully opaque only while centred (stripTY ≈ -i*PIN_H), fading to 0
  // one row away in either direction — so it's transparent by the time it reaches a
  // bar edge (no hard clip line) and hidden entirely before day 0 has rolled in.
  const titleOpacity = (i: number) =>
    stripTYNode
      ? stripTYNode.interpolate({ inputRange: [-(i + 1) * PIN_H, -i * PIN_H, -(i - 1) * PIN_H], outputRange: [0, 1, 0], extrapolate: "clamp" })
      : 0;
  // Below iOS 26 the pill is solid, so it can fade: in with the first day's
  // name, and there from then on.
  const solidPinOpacity = stripTYNode
    ? stripTYNode.interpolate({ inputRange: [0, PIN_H], outputRange: [1, 0], extrapolate: "clamp" })
    : 0;
  const updateBtnGap = isEditMode || isReviewMode || isSharedEditMode;   // leave room for the Update button
  // Is a modal surface already presented? Nothing else may mount its <Modal>
  // while this is true — see the single-modal note where these states are declared.
  const sheetUp = summaryOpen || reorderDay !== null || goToDayOpen || optionsFor !== null || reuseOpen !== null;
  // The exercise the ··· sheet is for, and its place in its day. A stale day
  // key (the days re-keyed under it) falls back to the day holding the id, as
  // removeExercise does.
  const optionsDay = optionsFor
    ? (workouts[optionsFor.day]?.some(e => e.id === optionsFor.id)
        ? optionsFor.day
        : Object.keys(workouts).find(k => workouts[k]?.some(e => e.id === optionsFor.id)))
    : undefined;
  const optionsList = optionsDay ? workouts[optionsDay] ?? NO_EXERCISES : NO_EXERCISES;
  const optionsIdx = optionsFor ? optionsList.findIndex(e => e.id === optionsFor.id) : -1;
  const optionsEx = optionsIdx >= 0 ? optionsList[optionsIdx] : undefined;
  const optionsSets = optionsEx ? normaliseSets(optionsEx) : [];
  const optionsIsRange = (optionsSets[0]?.repMode ?? "target") === "range";
  const optionsSupersets = supersetChoicesFor(optionsList, optionsIdx, e => e.id);
  // Each superset member's line in the reorder sheet.
  const reorderLines = supersetLines(reorderDay ? (workouts[reorderDay] ?? NO_EXERCISES) : NO_EXERCISES, e => e.id);
  const modalUp = sheetUp || pickerState !== null;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      {/* Glow matches where you came FROM, not the file you're in: creating a
          program is the green New Program orb on Home, editing one is reached
          through My Programs and carries that page's blue. Review and
          shared-edit are also edits of an existing program, so they follow it. */}
      <AuroraBackdrop dark={isDark} tint={isEditMode || isReviewMode || isSharedEditMode ? "aqua" : "green"} />

      {/* Back button */}
      <BackButton onPress={handleBack} accessibilityLabel={step === 2 ? "Back to setup" : "Go back"} />


      {(isEditMode || isReviewMode || isSharedEditMode) && (
        <Reanimated.View style={[{ position: "absolute", top: insets.top + BACK_TOP, right: 20, zIndex: 10 }, updateBtnStyle]} pointerEvents={hasChanges ? "box-none" : "none"}>
          {/* The green buttons' green to light blue behind glass, editing your
              own, reviewing someone's and changing one shared alike (user
              request, 2026-12-23; it was slate). */}
          <GlassButton
            brand
            pill
            size={BACK_SIZE}
            onPress={onFinishTap}
            contentStyle={styles.updateContent}
            accessibilityLabel="Save changes"
          >
            {ink => <Text style={[styles.updateBtnText, { color: ink }]}>Update</Text>}
          </GlassButton>
        </Reanimated.View>
      )}

      <View pointerEvents="none" style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}>
        <MaskedView style={StyleSheet.absoluteFill} maskElement={
          <LinearGradient
            colors={["black", "rgba(0, 0, 0, 0.8)", "rgba(0, 0, 0, 0.65)", "rgba(0, 0, 0, 0.5)", "rgba(0, 0, 0, 0.4)", "rgba(0, 0, 0, 0.3)", "rgba(0, 0, 0, 0.25)", "rgba(0, 0, 0, 0.1)", "transparent"]}
            locations={[0, 0.5, 0.6, 0.7, 0.75, 0.85, 0.9, 0.95, 1]}
            style={StyleSheet.absoluteFill}
          />
        }>
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>

      {/* Setup and Workouts are two pages side by side, each its own scroll:
          Next slides Setup out to the left as Workouts comes in from the right,
          and Back the other way (user request, 2026-12-23: "I want to make it
          slide back and forth rather than an instant switch"). Each keeps its
          place, Workouts put up behind Setup soon after the page opens. The one
          out of view takes no touches and isn't read out. */}
      <Reanimated.View
        style={[StyleSheet.absoluteFill, setupPaneStyle]}
        pointerEvents={step === 1 ? "auto" : "none"}
        accessibilityElementsHidden={step !== 1}
        importantForAccessibility={step === 1 ? "auto" : "no-hide-descendants"}
      >
        <ScrollView
          showsVerticalScrollIndicator
          indicatorStyle={isDark ? "white" : "black"}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          scrollsToTop={step === 1}
          // Clearance for its floating Next: ~22pt under the last card.
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 90 + pinnedLift, barsReach) }}
        >
          <View style={styles.header}>
            <View style={{ width: 66 }} />
            <Text style={[styles.screenTitle, { color: t.tp }]}>{isEditMode ? "EDIT PROGRAM" : "NEW PROGRAM"}</Text>
            <View style={{ width: 66 }} />
          </View>

          <StepIndicator
            step={1}
            isDark={isDark}
            canStep2={canProceed}
            onStepPress={onStepPress}
          />

          <Step1
            name={name} setName={setName}
            totalWeeks={totalWeeks} setTotalWeeks={setTotalWeeks} minWeeks={minWeeks} weeksNote={weeksNote}
            cycleDays={cycleDays} onCycleDaysChange={handleCycleDaysChange}
            cyclePattern={cyclePattern} isTrainingDay={isTrainingDay}
            onToggleDay={toggleDay} onSetDayName={setDayName}
            onInputFocus={handleInputFocus}
            programCount={offersReuse ? reusePrograms.length : 0} savedCount={offersReuse ? savedList.length : 0}
            onReuse={setReuseOpen} cameFrom={cameFrom}
            isDark={isDark}
          />
        </ScrollView>
      </Reanimated.View>

      {workoutsDrawn ? (
        <Reanimated.View
          style={[StyleSheet.absoluteFill, workoutsPaneStyle]}
          pointerEvents={step === 2 ? "auto" : "none"}
          accessibilityElementsHidden={step !== 2}
          importantForAccessibility={step === 2 ? "auto" : "no-hide-descendants"}
        >
          {/* RN Animated.ScrollView (core RN Animated, NOT Reanimated.ScrollView) so the
              sticky day header can read scrollY on the native thread. This is distinct
              from Reanimated.ScrollView, which caused the set-overflow reflow bug — the
              native scroll view still reflows its content normally. */}
          <Animated.ScrollView
            ref={scrollRef}
            showsVerticalScrollIndicator
            indicatorStyle={isDark ? "white" : "black"}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            scrollEventThrottle={16}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true, listener: summaryScroll.onScroll })}
            onScrollBeginDrag={summaryScroll.onScrollBeginDrag}
            onScrollEndDrag={summaryScroll.onScrollEndDrag}
            onMomentumScrollEnd={summaryScroll.onMomentumScrollEnd}
            onScrollToTop={summaryScroll.onScrollToTop}
            // Clearance for the floating pills, whose top edge sits at roughly
            // insets.bottom + 68: Step 2 keeps its longer-standing 120 because its
            // content runs much further (Step 1's own scroll leaves ~22pt under
            // its last card). Padding on the CONTENT, not a fixed height, so
            // adding exercises keeps the same gap rather than eating into it.
            // Its end clears the floating buttons: in create mode the + stands
            // above Create Program, a button's height and its gap higher.
            // The one in view scrolls to the top on a tap on the status bar.
            scrollsToTop={step === 2}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 120 + (isCreateMode ? PILL_H_SM + PLUS_ABOVE_CREATE : 0) + pinnedLift, barsReach) }}
          >
            <View style={styles.header}>
              <View style={{ width: 66 }} />
              <Text style={[styles.screenTitle, { color: t.tp }]}>{isEditMode ? "EDIT PROGRAM" : "NEW PROGRAM"}</Text>
              <View style={{ width: 66 }} />
            </View>

            <StepIndicator
              step={2}
              isDark={isDark}
              canStep2={canProceed}
              onStepPress={onStepPress}
            />

            {/* The person on the other end logs in the other unit. Weights read
                for them in the unit they're typed in, so say which one that is,
                and let this program be written in theirs instead. */}
            {otherUnit && otherUnit !== unitOf(ownIsKg) && (() => {
              const inTheirs = unitOf(builderIsKg) === otherUnit;
              const who = isReviewMode ? "the person who sent this" : "the person you sent this to";
              return (
                <NeuCard dark={isDark} radius={16} style={styles.unitBanner}>
                  <View style={styles.unitBannerRow}>
                    <Ionicons name="alert-circle-outline" size={20} color={PAUSED_ORANGE} />
                    <Text style={[styles.unitBannerText, { color: t.tp }]}>
                      {inTheirs
                        ? `Entering weights in ${unitLabel(otherUnit)}, the unit ${who} logs in.`
                        : `${who[0].toUpperCase()}${who.slice(1)} logs in ${unitLabel(otherUnit)}. You're entering weights in ${unitLabel(unitOf(builderIsKg))}, and that's how they'll see them.`}
                    </Text>
                  </View>
                  <BounceButton
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setEntryIsKg(inTheirs ? null : otherUnit === "kg");
                    }}
                    accessibilityRole="button"
                  >
                    <View style={[styles.unitBannerBtn, cardButton(t)]}>
                      <Text style={[styles.unitBannerBtnText, { color: t.tp }]}>
                        Enter in {unitLabel(inTheirs ? unitOf(ownIsKg) : otherUnit)}
                      </Text>
                    </View>
                  </BounceButton>
                </NeuCard>
              );
            })()}
            <UnitLens isKg={builderIsKg}>
            <SetLoggingContext.Provider value={setLogging}>
            <Step2
              workouts={workouts}
              onOpenPicker={openPickerForDay}
              onEditExercise={editExerciseInPicker}
              onUpdateExercise={updateExercise}
              onUpdateExerciseSets={updateExerciseSets}
              onRemoveExercise={removeExercise}
              isDark={isDark}
              collapsingIds={collapsingIds}
              onInputFocus={handleInputFocus}
              customImageById={customImageById}
              onMeasureDay={onMeasureDay}
              onOpenOptions={openOptions}
              onOpenDays={openGoToDay}
              warmupTip={warmupTip}
              onWarmupTipDone={doneWithWarmupTip}
              cameFrom={cameFrom}
            />
            </SetLoggingContext.Provider>
            </UnitLens>
          </Animated.ScrollView>
        </Reanimated.View>
      ) : null}

      {/* Each page's own buttons, over everything on it, sliding with it. */}
      <Reanimated.View
        style={[StyleSheet.absoluteFill, styles.setupChrome, setupPaneStyle]}
        pointerEvents={step === 1 ? "box-none" : "none"}
        accessibilityElementsHidden={step !== 1}
        importantForAccessibility={step === 1 ? "auto" : "no-hide-descendants"}
      >
        {/* Floating Next button — bottom RIGHT. Step 1 has no Summary pill, so the
            right side is free and a forward arrow reads better there. Dimmed and
            inert until the program has a name and at least one named training day. */}
        {kbHeight === 0 && (
          <Reanimated.View style={[{ position: "absolute", right: 20, bottom: insets.bottom + 24, zIndex: 8 }, pinnedStyle]}>
            <GlassButton
              pill
              size={PILL_H_SM}
              tint={isDark ? BTN_SLATE_DARK : BTN_SLATE}
              onPress={handleNext}
              disabled={!canProceed}
              contentStyle={styles.createFab}
              solidStyle={styles.createFabLift}
              accessibilityLabel="Next step"
            >
              {ink => (
                <>
                  <Text style={[styles.createFabText, { color: ink }]}>Next</Text>
                  <Ionicons name="arrow-forward" size={16} color={ink} />
                </>
              )}
            </GlassButton>
          </Reanimated.View>
        )}
      </Reanimated.View>
      {workoutsDrawn ? (
        <Reanimated.View
          style={[StyleSheet.absoluteFill, styles.workoutsChrome, workoutsPaneStyle]}
          pointerEvents={step === 2 ? "box-none" : "none"}
          accessibilityElementsHidden={step !== 2}
          importantForAccessibility={step === 2 ? "auto" : "no-hide-descendants"}
        >
          {/* Sticky day header — pins the current day's name next to the back button,
              on a glass pill that stays put while the names roll over it. The
              pill is a button, its chevron saying so: Go to Day (user request,
              2026-11-07). */}
          {daysOrder.length > 0 && (() => {
            // The pill, and over it one filmstrip of all day names, clipped to
            // the bar; translateY rolls the active one to centre. Each row fades
            // off-centre so the roll dissolves (no clip lines). The names are
            // inside the button so they bounce with the solid pill below iOS 26;
            // they take no touches, the pill under them does.
            const pin = (
              <>
                {/* Glass on iOS 26 (never faded or clipped, so no opacity on it
                    or above it), the solid control below that, fading in with
                    the first day's name. The chevron is what's on it: on glass it
                    fades in itself, as the glass dissolves in. The names fade on
                    their own, so they're outside the solid pill's fade. */}
                <Reanimated.View style={pinWidthStyle}>
                  <Animated.View style={!GLASS && { opacity: solidPinOpacity }}>
                    <GlassSurface interactive shown={GLASS ? pinShown : undefined} style={styles.pinnedDayChip} solidStyle={PILL_SHADOW}>
                      <Animated.View style={[styles.pinnedDayChevron, GLASS && { opacity: solidPinOpacity }]}>
                        <Ionicons name="chevron-down" size={PIN_CHEVRON} color={t.ts} />
                      </Animated.View>
                    </GlassSurface>
                  </Animated.View>
                </Reanimated.View>
                <View pointerEvents="none" style={[styles.pinnedDayNames, { width: pinBarW }]}>
                  <Animated.View style={{ transform: [{ translateY: stripTY }] }}>
                    {daysOrder.map((d, i) => (
                      <Animated.View
                        key={d}
                        style={{ height: PIN_H, justifyContent: "center", alignItems: "flex-start", opacity: titleOpacity(i) }}
                      >
                        <View style={styles.pinnedDayName} onLayout={e => onMeasureName(d, e.nativeEvent.layout.width)}>
                          <Text numberOfLines={1} style={[styles.dayHeading, { color: t.tp }]}>{dayLabel(d).toUpperCase()}</Text>
                        </View>
                      </Animated.View>
                    ))}
                  </Animated.View>
                </View>
              </>
            );
            return (
              <View
                pointerEvents="box-none"
                onLayout={e => setPinBarW(e.nativeEvent.layout.width)}
                style={{ position: "absolute", top: PIN_TOP, left: 92, right: updateBtnGap ? 116 : 20, height: PIN_H, zIndex: 9 }}
              >
                {/* Only there to tap once the first day has docked; until then
                    touches go through to the page. As GlassButton: the glass
                    swells under a finger on iOS 26, the solid pill bounces. */}
                <View pointerEvents={pinShown ? "auto" : "none"} style={styles.pinnedDayPill}>
                  {GLASS ? (
                    <Pressable
                      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openGoToDay(); }}
                      accessibilityRole="button"
                      accessibilityLabel="Go to day"
                    >
                      {pin}
                    </Pressable>
                  ) : (
                    <BounceButton onPress={openGoToDay} accessibilityRole="button" accessibilityLabel="Go to day">
                      {pin}
                    </BounceButton>
                  )}
                </View>
              </View>
            );
          })()}

          {/* Floating Create button — bottom LEFT, paired with Summary on the right.
              Only in create mode: editing, reviewing and shared-edit each commit
              through their own header action, not this one. */}
          {kbHeight === 0 && !isEditMode && !isReviewMode && !isSharedEditMode && (
            <Reanimated.View style={[{ position: "absolute", left: 20, bottom: insets.bottom + 24, zIndex: 8 }, pinnedStyle]}>
              {/* The green buttons' green to light blue behind glass, as Update is
                  (user request, 2026-12-23; it was slate). */}
              <GlassButton
                brand
                pill
                size={PILL_H_SM}
                onPress={onFinishTap}
                contentStyle={styles.createFab}
                accessibilityLabel="Create program"
              >
                {ink => (
                  <>
                    <Ionicons name="checkmark" size={16} color={ink} />
                    <Text style={[styles.createFabText, { color: ink }]}>Create Program</Text>
                  </>
                )}
              </GlassButton>
            </Reanimated.View>
          )}

          {/* The floating + — bottom LEFT, Step 2, every mode (a trainer's review
              and shared edit included): a day, then exercises for it, wherever the
              page is (openAddToDay). Clear, as Summary is: the slate is the commit.
              In create mode it stands above Create Program, which keeps the
              corner. */}
          {kbHeight === 0 && (
            <Reanimated.View style={[{ position: "absolute", left: 20, bottom: insets.bottom + 24 + (isCreateMode ? PILL_H_SM + PLUS_ABOVE_CREATE : 0), zIndex: 8 }, pinnedStyle]}>
              <GlassButton
                size={PILL_H_SM}
                onPress={openAddToDay}
                solidStyle={PILL_SHADOW}
                accessibilityLabel="Add exercises to a day"
              >
                <Ionicons name="add" size={24} color={t.tp} />
              </GlassButton>
            </Reanimated.View>
          )}

          {/* Floating Workout Summary button — Step 2 only, where the full page gets
              long. Hidden while the keyboard is up so it never overlaps the toolbar.
              Clear, (components/ProgramActionFabs.tsx ShrinkingSummaryPill; user
              request, 2026-11-12: it was green). Scrolled down
              it's a round button with the icon alone (`summarySmall`, above); its
              place stays the pill's size, so it lets taps through to the page
              where the word was. */}
          {kbHeight === 0 && (
            <Reanimated.View
              style={[{ position: "absolute", right: 20, bottom: insets.bottom + 24, zIndex: 8 }, pinnedStyle]}
              pointerEvents="box-none"
            >
              <ShrinkingSummaryPill isDark={isDark} small={summarySmall} onPress={() => setSummaryOpen(true)} />
            </Reanimated.View>
          )}
        </Reanimated.View>
      ) : null}

      {/* Floating keyboard toolbar (back / forward / dismiss) */}
      {kbHeight > 0 && Platform.OS === "ios" && (
        <View style={{ position: "absolute", right: 10, bottom: kbHeight + 8, flexDirection: "row", gap: 8, zIndex: 999 }}>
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
          <TouchableOpacity repeat
            onPress={() => Keyboard.dismiss()}
            activeOpacity={0.75}
            style={[styles.kbFloatBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff" }]}
          >
            <KeyboardDismissIcon color={isDark ? "#fff" : "#333"} />
          </TouchableOpacity>
        </View>
      )}

      <ProgramSummarySheet
        visible={summaryOpen}
        isDark={isDark}
        t={t}
        programName={name}
        cyclePattern={cyclePattern}
        isTrainingDay={isTrainingDay}
        workouts={workouts}
        customExercises={knownCustoms}
        onReorderDays={reorderCycleDays}
        onReorderExercises={reorderExercises}
        onRemoveExercise={removeExercise}
        onEditExercise={editExerciseInPicker}
        onAddExercise={openPickerForDay}
        onJumpToDay={(i) => { setSummaryOpen(false); jumpToDay(i); }}
        onClose={() => setSummaryOpen(false)}
      />

      {/* Setup's From Other Programs and From Saved Workouts
          (utils/reuseDays.ts): ticking a day copies it onto the cycle behind
          the sheet as you go. */}
      <ReuseDaySheet
        opensOn={reuseOpen}
        onClose={() => setReuseOpen(null)}
        saved={savedSources}
        programs={reusePrograms}
        daysOf={sourceDays}
        onToggle={toggleSource}
        onAddAgain={placeSource}
      />

      {/* Set as Active's when it starts (utils/programStart.ts). */}
      <ProgramStartSheet
        visible={startPick !== null}
        programName={startPick?.name ?? ""}
        history={startPick?.history ?? NO_HISTORY}
        onPick={ymd => startPick?.then(ymd)}
        onClose={() => setStartPick(null)}
      />

      {/* Per-day Reorder sheet. Lives here, not in Step 2, so that all three
          modal surfaces are opened and closed from one place. Its Change runs
          once the sheet has slid away, so the picker never presents over it. */}
      <ReorderExercisesSheet
        visible={reorderDay !== null}
        subtitle={reorderDay ? dayLabel(reorderDay) : undefined}
        items={reorderDay ? (workouts[reorderDay] ?? NO_EXERCISES) : NO_EXERCISES}
        keyOf={ex => ex.id}
        nameOf={ex => ex.name}
        metaOf={ex => reorderLines.get(ex.id) ?? ""}
        move={moveKeepingSupersets}
        onReorder={exs => { if (reorderDay) reorderExercises(reorderDay, exs); }}
        onChange={ex => { setBackToSheet(null); if (reorderDay) editExerciseInPicker(reorderDay, ex.id); }}
        onRemove={ex => { if (reorderDay) removeExercise(reorderDay, ex.id); }}
        onBack={backToSheet !== null ? () => reopenOptions(backToSheet) : undefined}
        onClose={() => { setReorderDay(null); setBackToSheet(null); }}
      />

      {/* An exercise's ··· sheet. Rest, Rep Range and Timed Hold change it in
          place; Move, Change and Remove run once it has slid away, so the
          reorder sheet or the picker opens with nothing over it. Apply to All
          waits a task more, so its every-day re-render can't hold the sheet
          on screen while it goes. */}
      <ProgramExerciseSheet
        visible={!!optionsEx && !!optionsDay}
        onClose={() => setOptionsFor(null)}
        name={optionsEx?.name ?? ""}
        position={optionsEx ? `EXERCISE ${optionsIdx + 1} OF ${optionsList.length}` : undefined}
        restSeconds={optionsEx?.restSeconds ?? 0}
        isHold={!!optionsEx?.isIsometric}
        isRange={optionsIsRange}
        onSetRest={secs => { if (optionsEx && optionsDay) setExerciseRest(optionsDay, optionsEx.id, secs); }}
        onToggleRange={() => {
          if (optionsEx && optionsDay) updateExerciseSets(optionsDay, optionsEx.id, withRepMode(optionsSets, optionsIsRange ? "target" : "range"));
        }}
        onToggleHold={() => {
          if (!optionsEx || !optionsDay) return;
          updateExercise(optionsDay, optionsEx.id, "isIsometric", !optionsEx.isIsometric);
          // A timed hold has no drop sets and no effort target (utils/setMarks.ts).
          if (!optionsEx.isIsometric && (prescribesDrop(optionsSets) || effortTargetOf(optionsSets) !== null)) {
            updateExerciseSets(optionsDay, optionsEx.id, withEffortTarget(withoutDropSets(optionsSets), null));
          }
        }}
        effortTarget={effortTargetOf(optionsSets)}
        effortScale={setLogging.scale}
        onSetEffortTarget={rpe => { if (optionsEx && optionsDay) updateExerciseSets(optionsDay, optionsEx.id, withEffortTarget(optionsSets, rpe)); }}
        // Whether a set's number on the card taps on to a drop set, for the
        // sheet's line saying so: its Add Drop Set went (user request,
        // 2026-12-23), every drop set a tap on a number, as the card's own.
        drops={setLogging.drops && !optionsEx?.isIsometric}
        onApplyRestToAll={secs => setTimeout(() => applyRestToAll(secs), 0)}
        onMove={() => {
          if (!optionsDay) return;
          if (optionsEx) setBackToSheet({ day: optionsDay, id: optionsEx.id });
          openReorderForDay(optionsDay);
        }}
        onChange={() => {
          if (!optionsEx || !optionsDay) return;
          setBackToSheet({ day: optionsDay, id: optionsEx.id });
          editExerciseInPicker(optionsDay, optionsEx.id);
        }}
        onRemove={() => { if (optionsEx && optionsDay) startCollapse(optionsDay, optionsEx.id); }}
        supersetChoices={optionsSupersets.choices}
        supersetWith={optionsSupersets.partners}
        onSuperset={key => { if (optionsEx && optionsDay) joinExerciseSuperset(optionsDay, optionsEx.id, key); }}
        onLeaveSuperset={() => { if (optionsEx && optionsDay) leaveExerciseSuperset(optionsDay, optionsEx.id); }}
      />

      {/* Go to Day, from the pinned day name. Its day is gone to once the
          sheet has slid away, so the page scrolls with nothing over it. Its
          Reorder moves the days on the page behind it as you go. A day's +,
          and any day picked when the floating + opened it ("add"), opens the
          exercise picker on that day instead, once the sheet has gone (the
          ··· sheet's Change, the same way). */}
      <GoToDaySheet
        visible={goToDayOpen}
        days={goToDays}
        purpose={goToDayPurpose}
        onPick={jumpToDayKey}
        onAdd={addFromPlus}
        onReorder={arrangeCycleDays}
        onClose={() => setGoToDayOpen(false)}
      />

      {/* Exercise picker — rendered above ScrollView so it's never clipped, and
          never while a sheet is still up. The openers above already close the
          sheets; this gate is what makes a missed one recoverable (the picker
          opens as soon as the sheet goes) instead of permanently dead. */}
      {pickerState !== null && !sheetUp && (
        <ExercisePicker
          visible
          subtitle={dayLabel(pickerState.day).toUpperCase()}
          customExercises={customExercises}
          withSetCount={!pickerState.replaceId}
          changing={pickerState.replaceId ? replacing?.name ?? "" : undefined}
          clears={replacing ? swapClears(replacing.name, [], replacing.programNotes) : ""}
          onSelectMultiple={(exNames, setCount, customIds) => {
            if (pickerState.replaceId) {
              swapExercise(pickerState.day, pickerState.replaceId, exNames[0], customIds[0]);
            } else {
              exNames.forEach((name, i) => addExercise(pickerState.day, name, setCount, customIds[i]));
            }
            // From the +: the page goes to the day they went into.
            if (pickerState.thenGo && exNames.length > 0) jumpToDayKey(pickerState.day);
            setPickerState(null);
            setBackToSheet(null);
          }}
          onCreateCustom={query => {
            pendingPicker.current = pickerState;
            setPickerState(null);
            setBackToSheet(null);
            router.navigate({ pathname: "/create-custom-exercise", params: { name: query } });
          }}
          onEditCustom={name => {
            pendingPicker.current = pickerState;
            setPickerState(null);
            setBackToSheet(null);
            router.navigate({ pathname: "/create-custom-exercise", params: { edit: name } });
          }}
          onBack={backToSheet !== null && pickerState.replaceId === backToSheet.id ? () => {
            setPickerState(null);
            reopenOptions(backToSheet);
          } : undefined}
          onClose={() => { setPickerState(null); setBackToSheet(null); }}
          isDark={isDark}
        />
      )}

      {/* First-run coach mark — teaches that each day's pill is tappable to
          switch between Training and Rest. Shown once (CYCLE_COACHMARK_KEY),
          only on Step 1 where the cycle pattern is visible. */}
      {showCycleCoach && step === 1 && !modalUp && (
        <GuidePopup onClose={dismissCycleCoach}>
              <GuideTitle>Set up your week</GuideTitle>
              <GuideBody>
                Tap any day to switch it between Training and Rest. Name your training days and we build the schedule for you.
              </GuideBody>

              {/* Live demo of the two pill states */}
              <GuideDemo>
                {/* The pill's colours, without its glass: the pop-up fades in. */}
                <DayTypePicture training restFill={isDark ? "rgba(255,255,255,0.12)" : t.div} />
                <Ionicons name="swap-horizontal" size={20} color={t.ts} />
                <DayTypePicture training={false} restFill={isDark ? "rgba(255,255,255,0.12)" : t.div} />
              </GuideDemo>

              <GuideGotIt onPress={dismissCycleCoach} />
        </GuidePopup>
      )}

      {/* First-run coach mark for Step 2: the green Add Exercise button opens
          a multi-select picker. Shown once (WORKOUTS_COACHMARK_KEY), only when
          the Workouts step is visible. Backdrop tap dismisses it. It had a
          first page on switching a set to a warm-up, which came up before any
          set was on screen; the warm-up tip teaches that, under real sets. */}
      {showWorkoutsCoach && step === 2 && !modalUp && (
        <GuidePopup onClose={dismissWorkoutsCoach}>
              <GuideTitle>Add your exercises</GuideTitle>
              <GuideBody>
                Every training day has this button. Tap it to browse exercises, and select as many as you like. They are all added in one go.
              </GuideBody>

              {/* The per-day Add Exercise button itself, which does nothing here. */}
              <GuideDemo>
                <View pointerEvents="none">
                  <GlassButton brand pill grow size={PILL_H_XS} inert onPress={() => {}} contentStyle={styles.addExContent} accessibilityLabel="Add exercise">
                    <Ionicons name="add" size={18} color={ON_FILL} />
                    <Text style={styles.addExText}>Add Exercise</Text>
                  </GlassButton>
                </View>
              </GuideDemo>

              <GuideGotIt onPress={dismissWorkoutsCoach} />
        </GuidePopup>
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  // Clipped at its edges: the page out of view sits just past one of them,
  // and would show over the page below as this one slides away (its back
  // swipe, or the pop after Create Program).
  root:             { flex: 1, overflow: "hidden" },
  kbFloatBtn:       { minWidth: 52, height: 42, borderRadius: 12, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.15, shadowRadius: 4 },
  topGradient:      { position: "absolute", left: 0, right: 0, zIndex: 5 },
  // Each page's floating buttons, over the blur at the top as they were before
  // the two pages slid: Next, Create, + and Summary at 8, the pinned day at 9.
  setupChrome:      { zIndex: 8 },
  workoutsChrome:   { zIndex: 9 },
  header:           { flexDirection: "row", alignItems: "center", height: BACK_SIZE, marginBottom: 20 },
  screenTitle:      { fontFamily: FontFamily.bold, fontSize: 20, letterSpacing: 1.5, textAlign: "center", flex: 1 },
  unitBanner:       { marginBottom: 20 },
  unitBannerRow:    { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12 },
  unitBannerText:   { flex: 1, fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20 },
  // A button inside the banner's card (cardButton).
  unitBannerBtn:    { ...pill(36), alignSelf: "flex-start", marginLeft: 46, marginBottom: 14, paddingHorizontal: 16 - CARD_BUTTON_BORDER },
  unitBannerBtnText: { fontFamily: FontFamily.semibold, fontSize: 14 },

  // Step indicator
  stepIndicatorWrap: { marginBottom: 28, position: "relative" },
  stepLine:          { position: "absolute", left: "32%", right: "32%", top: 13, height: 2 },
  stepIndicatorRow:  { flexDirection: "row" },
  stepItem:          { flex: 1, alignItems: "center", gap: 6, zIndex: 1 },
  stepDot:           { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1.5 },
  stepDotText:       { fontFamily: FontFamily.bold, fontSize: 13, color: "#fff" },
  stepDotLabel:      { fontFamily: FontFamily.semibold, fontSize: 11, letterSpacing: 0.5 },

  // Fields
  // Small caption inside a card (the steppers' "WEEKS" / "DAYS"). Section
  // headings on this screen use sectionHeading below instead.
  fieldLabel:       { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10, marginTop: 4 },
  // Matches the trainer hub's headings ("My Clients", "Groups").
  sectionHeading:   { fontFamily: FontFamily.bold, fontSize: 18, marginBottom: 10, marginTop: 4 },
  inputCard:        { marginBottom: 20, borderRadius: 16 },
  textInput:        { fontFamily: FontFamily.regular, fontSize: 16, paddingHorizontal: 18, paddingVertical: 16 },

  // Steppers
  stepperRow:       { flexDirection: "row", gap: 12, marginBottom: 20 },
  stepperCard:      { borderRadius: 16 },
  stepperInner:     { padding: 16, alignItems: "center", gap: 12 },
  stepperControls:  { flexDirection: "row", alignItems: "center", gap: 20 },
  stepValue:        { fontFamily: FontFamily.bold, fontSize: 24, minWidth: 36, textAlign: "center" },
  // Under the steppers, about TOTAL WEEKS on a program already run: when it
  // finishes, and why it goes no shorter.
  weeksNote:        { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, marginTop: -8, marginBottom: 20, paddingHorizontal: 4 },

  // Cycle pattern
  cycleCard:        { marginBottom: 28, borderRadius: 16 },
  // Under the cycle card, which keeps its own 28 below: the note sits up in it.
  restNameNote:     { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18, marginTop: -18, marginBottom: 24, paddingHorizontal: 4 },
  cycleCardInner:   { paddingVertical: 4 },
  dayRow:           { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, height: 54, gap: 12 },
  dayLabel:         { fontFamily: FontFamily.semibold, fontSize: 13, width: 44 },
  nameArea:         { flex: 1, flexDirection: "row", alignItems: "center", gap: 5 },
  nameUnderline:    { position: "absolute", bottom: -6, left: 0, right: 20, height: 1 },
  dayNameInput:     { flex: 1, fontFamily: FontFamily.regular, fontSize: 14 },
  restLabel:        { flex: 1, fontFamily: FontFamily.regular, fontSize: 14 },

  // Reusing a day: the card of two buttons above the cycle, its rows as
  // SavedWorkoutList draws a row that opens something.
  reuseCard:        { marginBottom: 24, borderRadius: 16 },
  reuseList:        { paddingHorizontal: 16 },
  reuseRow:         { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 10 },
  reuseText:        { flex: 1, gap: 1 },
  reuseTitle:       { fontFamily: FontFamily.bold, fontSize: 16 },
  reuseSub:         { fontFamily: FontFamily.regular, fontSize: 13 },

  // Primary button
  // The Update pill (components/GlassButton.tsx, brand: its glow is its own).
  updateContent:    { paddingHorizontal: 14 },
  updateBtnText:    { fontFamily: FontFamily.bold, fontSize: 13, letterSpacing: 0.3 },

  // Step 2 — workout days
  dayHeadingCard:       { borderRadius: 16, marginBottom: 8 },
  dayHeadingCardInner:  { paddingVertical: 12, paddingHorizontal: 16 },
  dayHeadingRow:        { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  // Under a day's name: where it came from, while it's as it was copied.
  fromRow:              { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6, marginLeft: 13 },
  fromText:             { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 12 },
  dayHeadingLeft:       { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  dayAccentBar:         { width: 3, height: 18, borderRadius: 2 },
  dayHeading:           { fontFamily: FontFamily.bold, fontSize: 16, letterSpacing: 1.2 },
  // Matches the workout page's "Start" pill (workoutTimerPill) and the back
  // button height: a 40px-tall pill. Fills the PIN_H (40) roll window exactly.
  // Shape only: the surface (glass, or the solid control) is GlassSurface's,
  // its width the docked name's (pinWidthStyle).
  pinnedDayChip:        { height: 40, borderRadius: 20 },
  pinnedDayPill:        { alignSelf: "flex-start" },
  // Over the pill from its left end, as wide as the bar (pinBarW).
  pinnedDayNames:       { position: "absolute", left: 0, top: 0, height: 40, overflow: "hidden" },
  // A name as wide as it reads, the pill's own 14 either side and the chevron
  // after it: what the glass is sized to.
  pinnedDayName:        { paddingLeft: 14, paddingRight: 14 + PIN_CHEVRON + PIN_CHEVRON_GAP },
  // At the pill's right end, inside its 14, as the pill's width follows the
  // names.
  pinnedDayChevron:     { position: "absolute", top: 0, bottom: 0, right: 14, justifyContent: "center" },
  daySummaryCard:       { borderRadius: 16, marginBottom: 14 },
  daySummaryCardInner:  { paddingVertical: 4, paddingHorizontal: 0 },
  daySummaryEmpty:      { fontFamily: FontFamily.regular, fontSize: 13, fontStyle: "italic", paddingVertical: 14, paddingHorizontal: 16 },
  dragHandleArea:       { paddingHorizontal: 4, paddingVertical: 4, justifyContent: "center", alignItems: "center" },
  daySummaryActions:    { flexDirection: "row", alignItems: "center", gap: 14 },
  workoutDayCard:   { borderRadius: 16 },
  exerciseCard:     { borderRadius: 16, marginBottom: EXERCISE_CARD_GAP },
  emptyCard:        { borderRadius: 16, marginBottom: 14 },
  emptyHint:        { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", paddingVertical: 16 },
  addExBtn:         { alignSelf: "center", marginTop: 6, marginBottom: 8 },
  addExContent:     { paddingHorizontal: 22, gap: 6 },
  addExText:        { fontFamily: FontFamily.semibold, fontSize: 14, color: "#FFFFFF" },

  // Exercise row
  exRowWrap:        { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 0 },
  exTopRow:           { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  // The card's ···, a 36pt target in its top right.
  exMoreBtn:          { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  exNameBtn:        { flex: 1, flexDirection: "column", justifyContent: "center", gap: 3 },
  exNumLabel:       { fontFamily: FontFamily.semibold, fontSize: 11, letterSpacing: 0.8 },
  // A 19pt line: two lines under the "EXERCISE 1 OF 4" label come to 56pt,
  // 4 over the 52pt photo, so a wrapped name hardly grows the row.
  exName:           { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 19, flexShrink: 1 },
  exSetHeaderRow:   { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6, borderTopWidth: 1, paddingRight: 16 },
  exSetHeaderLabel: { fontFamily: FontFamily.semibold, fontSize: 13 },
  exSetTargetLabel: { fontFamily: FontFamily.semibold, fontSize: 13 },
  exSetHeaderToggle:{ flexDirection: "row", alignItems: "center", justifyContent: "center" },
  exSetHeaderToggleSpacer: { width: 14 },
  exSetRow:         { flexDirection: "row", alignItems: "center", justifyContent: "space-between", height: 48, borderTopWidth: 1, paddingRight: 16 },
  exSetBadgeCol:    { width: 54, alignItems: "flex-start", paddingLeft: SET_BADGE_INSET },
  exSetValueCol:    { width: 100, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  exSetColRep:      { width: 128 },
  exSetUnitSpacer:  { width: 22 },
  exSetBadge:       { width: SET_BADGE_SIZE, height: SET_BADGE_SIZE, borderRadius: 6, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  exSetBadgeText:   { fontFamily: FontFamily.semibold, fontSize: 15 },
  exSetInputBox:    { height: 32, width: 56, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  exSetInputText:   { fontFamily: FontFamily.semibold, fontSize: 14, textAlign: "center", width: "100%" },
  exSetUnit:        { fontFamily: FontFamily.semibold, fontSize: 13, marginLeft: 4 },
  // The warm-up tip (WarmupTip), between the sets and Add / Remove Set. Its
  // pointer is placed in points, on the set numbers' centre.
  tipWrap:          { paddingTop: TIP_POINTER_REACH, paddingBottom: 12 },
  tipPointer:       { position: "absolute", top: TIP_POINTER_REACH - TIP_POINTER / 2, left: SET_BADGE_INSET + SET_BADGE_SIZE / 2 - TIP_POINTER / 2, width: TIP_POINTER, height: TIP_POINTER, borderRadius: 2, transform: [{ rotate: "45deg" }] },
  tipBox:           { borderRadius: 14, padding: 14, gap: 8 },
  tipHead:          { flexDirection: "row", alignItems: "center", gap: 12 },
  tipDemo:          { flexDirection: "row", alignItems: "center", gap: 6 },
  tipTitle:         { flex: 1, fontFamily: FontFamily.bold, fontSize: 15 },
  tipFoot:          { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  tipBody:          { flex: 1, fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20 },
  // A button inside the card (cardButton), a point less padding for its hairline.
  tipBtn:           { ...pill(PILL_H_CHIP), paddingHorizontal: 14 - CARD_BUTTON_BORDER },
  tipBtnText:       { fontFamily: FontFamily.semibold, fontSize: 13 },
  exAddRemoveRow:   { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8, paddingHorizontal: 9, borderTopWidth: 1 },
  // Buttons inside the exercise card (cardButton), a point less padding for
  // its hairline.
  exAddRemoveBtn:   { gap: 5 },
  exRemoveWrap:     { flex: 1, marginRight: 6 },
  exAddWrap:        { flex: 1, marginLeft: 6 },
  exAddRemoveText:  { fontFamily: FontFamily.semibold, fontSize: 13 },
  exNotesRow:       { borderTopWidth: 1, paddingVertical: 10, paddingLeft: 9 },
  exNotesInput:     { fontFamily: FontFamily.semibold, fontSize: 13, minHeight: 36, lineHeight: 20, paddingLeft: 0 },

  // The Workout Summary sheet's buttons (once the rest picker's too, before it
  // moved into the exercise's ··· sheet)
  restBtnPairRow:   { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, paddingTop: 16, paddingBottom: 4 },
  restApplyAllBtn:  { ...pill(PILL_H_SM), paddingHorizontal: 24 },
  restApplyAll:     { fontFamily: FontFamily.semibold, fontSize: 16 },
  // A sheet's main button: SheetPill primary's glow, not the floating buttons'
  // brighter halo (haloGlow 0.6/12), which read far too bright in a sheet.
  restDoneContent:  { paddingHorizontal: 24 },
  restDone:         { fontFamily: FontFamily.semibold, fontSize: 16, color: ON_FILL },

  // Workout Summary sheet + floating button
  sumHeader:        { borderBottomWidth: 1 },
  sumHeaderRow:     { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingBottom: 12 },
  sumTitle:         { fontFamily: FontFamily.bold, fontSize: 16 },
  sumSubtitle:      { fontFamily: FontFamily.regular, fontSize: 14, marginTop: 2 },
  sumBackBtn:       { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  // A long name wraps onto a second line, centred as the one line is.
  sumProgramName:   { textAlign: "center" },
  sumListWrap:      { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8 },
  sumDayRow:        { flexDirection: "row", alignItems: "center", gap: 10, height: 62, paddingHorizontal: 8 },
  sumDayBody:       { flex: 1, justifyContent: "center", gap: 2 },
  sumDayName:       { fontFamily: FontFamily.semibold, fontSize: 15 },
  sumDayMeta:       { fontFamily: FontFamily.regular, fontSize: 12 },
  // Same geometry as the Summary pill so the two read as a pair. A neutral drop
  // shadow, the solid pill's only: on iOS 26 it's glass (components/
  // GlassButton.tsx), lit by the glass.
  createFabLift:    { shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10 },
  createFab:        { paddingHorizontal: 18, gap: 6 },
  createFabText:    { fontFamily: FontFamily.semibold, fontSize: 14 },
});
