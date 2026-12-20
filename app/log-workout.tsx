import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Reanimated, { useSharedValue, useAnimatedStyle, useAnimatedReaction, withTiming, Easing as ReEasing } from "react-native-reanimated";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Modal, Animated, Easing, KeyboardAvoidingView,
  Platform, Alert, Keyboard, useWindowDimensions,
  type ScrollViewInstance, type TextInputInstance,
} from "react-native";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFloatingBarsReach, usePinnedLift } from "../hooks/useFloatingBars";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NeuCard, { NEU_BG, NEU_BG_DARK } from "../components/NeuCard";
import GlassButton, { GlassWaits } from "../components/GlassButton";
import type { MenuOption } from "../components/GlassMenu";
import WorkoutPlusMenu from "../components/WorkoutPlusMenu";
import { FOCUS_NAV_GAP, FOCUS_STACK_GAP, FocusNavButtons, FocusProgress } from "../components/FocusMode";
import WorkoutOptionsSheet, { type ChangeDay } from "../components/WorkoutOptionsSheet";
import type { CustomStart } from "../components/CustomWorkoutSheet";
import UndoToast from "../components/UndoToast";
import NotesSaveKey from "../components/NotesSaveKey";
import CollapsibleCard from "../components/CollapsibleCard";
import ExerciseNotesField, { LastNoteCard, PrevNoteTag, ReuseNoteChip, prevNotePlaceholder, useLastNote } from "../components/ExerciseNotesField";
import FadeScreen from "../components/FadeScreen";
import AuroraBackdrop from "../components/AuroraBackdrop";
import TrashIcon from "../components/TrashIcon";
import ExercisePicker from "../components/ExercisePicker";
import ReorderExercisesSheet, { DragHandleIcon } from "../components/ReorderExercisesSheet";
import SupersetLink from "../components/SupersetLink";
import SupersetSheet from "../components/SupersetSheet";
import { SHEET_DIM, SHEET_TOP_ROW, SheetCloseButton, SheetGlass, sheetFootGap, sheetSurface } from "../components/SheetChrome";
import { TimeRow, stampSession, type WorkoutTime } from "../components/TimeWheelPicker";
import SessionDurationLine from "../components/SessionDurationLine";
import SessionHeader from "../components/SessionHeader";
import { APP_LIGHT, APP_DARK, FontFamily, ACCT, BTN_SLATE, BTN_SLATE_DARK, DANGER_BRIGHT, ON_FILL, CARD_SHADE, CARD_SHADE_DARK, accentTextColor, dropTextColor } from "../constants/theme";
import { isDropSet, kindAfterTap, kindInWords, setLabels, withKind } from "../utils/setMarks";
import { useSetLogging } from "../hooks/useSetLogging";
import { cardButton, CARD_BUTTON_BORDER, darkGlow, glowOpacity, pillGlow, PILL_H, PILL_H_XS, PILL_RADIUS, setInputSurface } from "../constants/buttons";
import {
  PROGRAMS_KEY, WORKOUT_HISTORY_KEY, WORKOUT_VIEW_MODE_KEY, logDraftKey,
  type SavedProgram, type CompletedWorkout, type PlannedExercise, type ProgramDayRef,
} from "../constants/programs";
import {
  firstOpenExercise, logExercisesOfDay, logHasEntries, loggedExercises, makeLogId, sameLogDay,
  type LogExercise, type LogOpening, type LogSet,
} from "../utils/logWorkout";
import {
  blocksOf, cleanSupersets, joinSuperset, leaveSuperset, moveKeepingSupersets, supersetChoicesFor, supersetLines, supersetPlaces,
} from "../utils/supersets";
import { planForDay } from "../utils/exerciseChanges";
import { CUSTOM_KEY, type CustomExercise } from "../constants/exercises";
import { sessionTimes } from "../utils/dates";
import { programsAfterPastLog } from "../utils/programLifecycle";
import { completeIfFinished } from "../utils/programFinish";
import { takesSessionOn } from "../utils/programRuns";
import { confirmLogGoes } from "../utils/sessionPrompts";
import { buildPrevSetsLookup, buildPrevNoteLookup, buildPrevSessionNote, getEffectiveToday, prevDayScopeFor, prevFromName, prevHintsForRows, swapOrigin, type PrevExerciseKey, type PrevNote, type PrevSets, type PrevSource } from "../utils/workout";
import { PrevFromLine } from "../components/ChangeCue";
import { parseWeightToKg, formatPrevHint, loggedKg, reinterpretWeightUnit, prescribedPlaceholder, typedNumber } from "../utils/units";
import { fillDownRows } from "../utils/setRows";
import { bestLiftsBefore, prTrophySets } from "../utils/achievements";
import { repBestsBefore, repPrSets } from "../utils/repPrs";
import { exerciseIdentity } from "../utils/exerciseNames";
import { isAssistedIdentity } from "../utils/assisted";
import { setsToCheck } from "../utils/weightCheck";
import { askWeightChecks } from "../utils/weightCheckPrompt";
import { exercisePageParams } from "../utils/customExerciseDetails";
import PrTrophy from "../components/PrTrophy";
import { useUnit } from "../contexts/UnitContext";
import { scheduleCloudPush } from "../lib/syncManager";
import { saveSessionToHistory } from "../utils/unfinishedSessionStore";
import { sayNotSaved } from "../utils/saveFailed";
import { inTurn, readList, writeList } from "../utils/storage";
import { useTheme } from "../contexts/ThemeContext";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";
import { ABOVE_KEYBOARD_TOOLS, BAR_INSET_X, FOCUS_NAV_BTN, SCROLL_CLEAR_GAP, WORKOUT_PLUS_BTN, scrollEndPadding } from "../constants/floatingBars";
import { useFieldAboveKeyboard } from "../hooks/useFieldAboveKeyboard";
import { useSheetDrag } from "../hooks/useSheetDrag";

const WARMUP_ORANGE = "#ffbf0f";
/** Save Workout's bottom, over the safe area; focus mode's ‹ › stand there in
 *  its place. */
const SAVE_BOTTOM = 16;
/** The + (components/WorkoutPlusMenu.tsx) pinned over Save Workout at the
 *  page's right, its bottom this far over the safe area: 16 above the button,
 *  where the notes button and + stood at the left. */
const PLUS_BOTTOM = SAVE_BOTTOM + PILL_H + 16;
/** The session notes card resting over the +, 12 above it, growing out of it
 *  and going back in. */
const NOTES_REST = PLUS_BOTTOM + WORKOUT_PLUS_BTN + 12;
/** Where the line joining a superset's cards runs (components/SupersetLink.tsx):
 *  through the centre of each card's SET column, the card's 16pt padding, the
 *  row's 4 and half the 36pt column. The gap is the card's 20pt bottom margin. */
const SUPERSET_LINE_X = 38;
const EX_CARD_GAP = 20;
/** The session notes card opening on its own (no keyboard rising to follow):
 *  decelerating as it grows out of its button. */
const NOTES_OPEN = { duration: 320, easing: ReEasing.out(ReEasing.cubic) };

// A card's exercise and sets, and what the page loads and saves, are
// utils/logWorkout.ts's (pure, so the solo flows run them).

function defaultSet(type: "warmup" | "working" = "working"): LogSet {
  return { type, weight: "", reps: "", done: true };
}

// ─── Time helpers + wheel ────────────────────────────────────────────────────────
// WheelPicker / TimeRow and the time-math helpers live in the shared
// components/TimeWheelPicker so the journal picker and the workout-complete sheet
// stay visually identical. Imported at the top of this file.

// ─── TimePickerSheet ───────────────────────────────────────────────────────────

function TimePickerSheet({ visible, isDark, initialTime, onConfirm, onClear, onClose }: {
  visible: boolean; isDark: boolean;
  initialTime: WorkoutTime | null;
  onConfirm: (wt: WorkoutTime) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  // In state, not a ref's `.current`: read during render, a ref keeps the
  // React Compiler off the whole sheet (hooks/useSheetDrag.ts).
  const [slideY] = useState(() => new Animated.Value(600));
  const [backdropOp] = useState(() => new Animated.Value(0));

  const makeDefault = (): WorkoutTime => {
    const now = new Date();
    const h = now.getHours();
    const m = Math.floor(now.getMinutes() / 5) * 5;
    const h12 = h % 12 || 12;
    const endH = (h + 1) % 24;
    return {
      start: { hour: h12,          minute: m, period: h < 12 ? "AM" : "PM" },
      end:   { hour: endH % 12 || 12, minute: m, period: endH < 12 ? "AM" : "PM" },
    };
  };

  const [wt, setWt] = useState<WorkoutTime>(() => initialTime ?? makeDefault());
  // Each opening starts from the time given (or now), set as it opens rather
  // than in an effect after, which drew the last time for a frame first.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setWt(initialTime ?? makeDefault());
  }

  useEffect(() => {
    if (visible) {
      slideY.setValue(600);
      backdropOp.setValue(0);
      Animated.parallel([
        Animated.timing(slideY, { toValue: 0, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(backdropOp, { toValue: 1, duration: 300, useNativeDriver: true }),
      ]).start();
    }
  }, [visible, slideY, backdropOp]);

  // What it's closed on, a time saved or cleared, happens once it has gone, as
  // the logged workout's does (TimeEditSheet): the times then come and go under
  // the day in plain sight, and Clear doesn't appear on it as it slides away.
  const dismiss = useCallback((then?: () => void) => {
    Animated.parallel([
      Animated.timing(slideY, { toValue: 600, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(backdropOp, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => { slideY.setValue(600); backdropOp.setValue(0); onClose(); then?.(); });
  }, [onClose, slideY, backdropOp]);
  const close = () => dismiss();
  // Held by its top (the handle and the title row) and dragged down, it closes.
  const drag = useSheetDrag({ slideY, backdrop: backdropOp, onClose: close });

  // A line between rows on a sheet is the sheet's own (t.sheetLine).
  const divider = t.sheetLine;

  return (
    <Modal visible={visible} transparent presentationStyle="overFullScreen" statusBarTranslucent animationType="none" onRequestClose={close}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: SHEET_DIM, opacity: backdropOp }]} />
      <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={close} />
      <Animated.View style={[s.timeSheet, sheetSurface(t.bg), { paddingBottom: sheetFootGap(insets.bottom) + 16, transform: [{ translateY: slideY }] }]}>
        <SheetGlass />
        <View {...drag}>
          <View style={s.sheetHandleArea}><View style={s.sheetHandle} /></View>

          {/* Header */}
          <View style={[s.timeSheetHeader, { borderBottomColor: divider }]}>
            <View style={{ width: 44 }} />
            <Text style={[s.timeSheetTitle, { color: t.tp, flex: 1, textAlign: "center" }]}>Workout Time</Text>
            <View style={{ width: 44, alignItems: "flex-end" }}>
              {initialTime && (
                <TouchableOpacity onPress={() => dismiss(onClear)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={{ fontFamily: FontFamily.semibold, fontSize: 14, color: DANGER_BRIGHT }}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        {/* Pickers — TimeRow is module-level so it never remounts on wt change */}
        <View style={[s.timePickerBody, { borderBottomColor: divider }]}>
          <TimeRow
            label="Start" val={wt.start} isDark={isDark}
            onChange={v => setWt(prev => ({ ...prev, start: v }))}
          />
          <View style={[s.timeRowDivider, { backgroundColor: divider }]} />
          <TimeRow
            label="End" val={wt.end} isDark={isDark}
            onChange={v => setWt(prev => ({ ...prev, end: v }))}
          />
        </View>

        {/* Duration, and what's wrong when the times look like a slip */}
        <SessionDurationLine start={wt.start} end={wt.end} isDark={isDark} />

        {/* Confirm */}
        <View style={{ alignItems: "center", paddingHorizontal: 20 }}>
          <GlassButton brand pill grow size={PILL_H_XS} onPress={() => dismiss(() => onConfirm(wt))} contentStyle={s.timeConfirmContent} accessibilityLabel="Save session time">
            <Text style={s.timeConfirmText}>Save Session Time</Text>
          </GlassButton>
        </View>
        <SheetCloseButton onPress={close} />
      </Animated.View>
    </Modal>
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

// ─── ExpandablePanel ───────────────────────────────────────────────────────────

function ExpandablePanel({ expanded, children, duration = 280, clip = false }: {
  expanded: boolean; children: React.ReactNode; duration?: number; clip?: boolean;
}) {
  const height = useSharedValue(0);
  const opacity = useSharedValue(0);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);

  useEffect(() => {
    if (measuredHeight === null) return;
    if (expanded) {
      height.value = withTiming(measuredHeight, { duration, easing: ReEasing.out(ReEasing.cubic) });
      if (!clip) opacity.value = withTiming(1, { duration: duration * 0.8, easing: ReEasing.out(ReEasing.cubic) });
    } else {
      if (!clip) opacity.value = withTiming(0, { duration: duration * 0.5 });
      height.value = withTiming(0, { duration, easing: ReEasing.out(ReEasing.cubic) });
    }
  }, [expanded, measuredHeight]);

  const animStyle = useAnimatedStyle(() =>
    clip
      ? { height: height.value, overflow: "hidden" }
      : { height: height.value, opacity: opacity.value }
  );

  const clipWrap: object | null = clip ? { paddingHorizontal: 12, paddingBottom: 14 } : null;

  return (
    <View>
      {measuredHeight === null && (
        <View
          style={{ position: "absolute", left: clip ? -12 : 0, right: clip ? -12 : 0, top: 0, opacity: 0 }}
          pointerEvents="none"
          onLayout={e => { const h = e.nativeEvent?.layout?.height; if (h != null && h > 0) setMeasuredHeight(h); }}
        >
          {clip ? <View style={clipWrap!}>{children}</View> : children}
        </View>
      )}
      <Reanimated.View style={[animStyle, clip && { marginHorizontal: -12 }]}>
        {clip ? (
          <View style={clipWrap!}>{children}</View>
        ) : (
          <View
            style={{ position: "absolute", left: 0, right: 0, top: 0 }}
            onLayout={e => {
              const h = e.nativeEvent?.layout?.height;
              if (h == null || h <= 0 || measuredHeight === null || h === measuredHeight) return;
              setMeasuredHeight(h);
              if (expanded) height.set(withTiming(h, { duration: 200, easing: ReEasing.out(ReEasing.cubic) }));
            }}
          >
            {children}
          </View>
        )}
      </Reanimated.View>
    </View>
  );
}

// ─── CheckboxCell ──────────────────────────────────────────────────────────────

function CheckboxCell({ done, isDark, onToggle }: { done: boolean; isDark: boolean; onToggle: () => void }) {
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
    <TouchableOpacity
      onPress={() => {
        Haptics.impactAsync(done ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
        onToggle();
      }}
      activeOpacity={0.7}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Animated.View style={[s.checkCircle, done ? {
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

// ─── ExerciseCard ─────────────────────────────────────────────────────────────

interface ExerciseCardProps {
  ex: LogExercise;
  exIndex: number;
  totalExercises: number;
  /** "EXERCISE 2 OF 5" over its name. Not in focus mode, whose line under the
   *  page's title says it (components/FocusMode.tsx), as the Workout tab's
   *  cards leave their number off there. */
  showIndex: boolean;
  isDark: boolean;
  /** `cascade` marks typed input, which fills down to the sets below. */
  onUpdateSet: (setIdx: number, field: "weight" | "reps", value: string, cascade?: boolean) => void;
  onToggleDone: (setIdx: number) => void;
  onToggleType: (setIdx: number) => void;
  /** Settings' Drop Sets, for what a set's tap is said to make it. */
  drops: boolean;
  onAddSet: () => void;
  onRemoveLastSet: () => void;
  onRemoveExercise: () => void;
  onOpenReorder: () => void;
  onChangeExercise: () => void;
  /** In a superset (utils/supersets.ts): its chip says Edit Superset, in green. */
  inSuperset: boolean;
  /** Superset With (components/SupersetSheet.tsx). */
  onOpenSuperset: () => void;
  onToggleIsometric: () => void;
  onUpdateNotes: (notes: string) => void;
  onInputFocus: (nextFn: (() => void) | null, prevFn: (() => void) | null) => void;
  prevSets?: string[];
  /** The note written on this exercise the time before this date
   *  (utils/workout.ts buildPrevNoteLookup). Shown as the empty box's
   *  placeholder; Reuse and Undo write through onUpdateNotes. */
  prevNote?: string;
  /** Where `prevSets` came from when the day had none of the lift before this
   *  date (utils/workout.ts prevFromName), one line under the name, as on the
   *  Workout tab. */
  prevFrom?: string;
  /** Where `prevNote` came from, when it's another day's and not where
   *  `prevFrom` says: named in its "Previous:" tag. */
  prevNoteFrom?: string;
  /** Per set, whether it wears the PR trophy, worked out across the session's
   *  cards (utils/achievements.ts prTrophySets). */
  prSets?: readonly boolean[];
  /** Per set, whether it wears the rep PR medal, worked out the same way
   *  (utils/repPrs.ts repPrSets). */
  repSets?: readonly boolean[];
}

function ExerciseCard({
  ex, exIndex, totalExercises, showIndex, isDark,
  onUpdateSet, onToggleDone, onToggleType, drops, onAddSet, onRemoveLastSet,
  onRemoveExercise, onOpenReorder, onChangeExercise, inSuperset, onOpenSuperset, onToggleIsometric, onUpdateNotes,
  onInputFocus, prevSets, prevNote, prevFrom, prevNoteFrom, prSets, repSets,
}: ExerciseCardProps) {
  const { isKg } = useUnit();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const router = useRouter();
  const divider = t.div;
  // A set's boxes, as the Workout tab draws them (setInputSurface).
  const inputSurface = setInputSurface(t, isDark);
  const [editing, setEditing] = useState(false);
  const weightRefs = useRef<(TextInputInstance | null)[]>([]);
  const repsRefs = useRef<(TextInputInstance | null)[]>([]);

  const [collapsingSetIdx, setCollapsingSetIdx] = useState<number | null>(null);
  // The set just added grows open (CollapsibleCard reads `expanding` as it
  // mounts), as tall as a set row was measured: in state, set as the count
  // changes, not refs read during render (the program builder's rows do the same).
  const [setCount, setSetCount] = useState(ex.sets.length);
  const [newlyAddedIdx, setNewlyAddedIdx] = useState<number | null>(null);
  if (ex.sets.length !== setCount) {
    setSetCount(ex.sets.length);
    setNewlyAddedIdx(ex.sets.length > setCount ? ex.sets.length - 1 : null);
  }
  const [setRowHeight, setSetRowHeight] = useState(0);

  const labels = setLabels(ex.sets);

  return (
    <NeuCard dark={isDark} style={s.exCard}>
      <View style={s.exInner}>

        {/* Header */}
        <View style={s.exHeader}>
          {/* The name opens the exercise's page, as on the Workout tab (user
              request, 2026-10-30). */}
          <TouchableOpacity
            style={{ flex: 1 }}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.navigate({ pathname: "/exercise-summary", params: exercisePageParams({ name: ex.name, customId: ex.customId }) });
            }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`View ${ex.name} summary`}
          >
            {showIndex ? <Text style={[s.exNumLabel, { color: t.ts }]}>EXERCISE {exIndex + 1} OF {totalExercises}</Text> : null}
            <Text style={[s.exName, { color: t.tp }]}>{ex.name}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setEditing(e => !e); }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {editing ? (
              <View style={{
                width: 22, height: 22, borderRadius: 11, backgroundColor: ACCT,
                alignItems: "center", justifyContent: "center",
                shadowColor: ACCT, shadowOffset: { width: 1, height: 1 }, shadowOpacity: glowOpacity(0.5, isDark), shadowRadius: 3,
              }}>
                <Ionicons name="checkmark" size={14} color="#fff" />
              </View>
            ) : (
              <Ionicons name="ellipsis-horizontal" size={22} color={t.ts} />
            )}
          </TouchableOpacity>
        </View>

        {/* Where Previous came from when it's another day's ("Previous from
            Upper Lower"), tucked up under the name as on the Workout tab. */}
        {prevFrom ? <PrevFromLine from={prevFrom} isDark={isDark} style={s.prevFrom} /> : null}

        {/* Program notes */}
        {ex.programNotes ? (
          <Text style={{ fontFamily: FontFamily.regular, fontSize: 13, color: t.ts, lineHeight: 19, paddingHorizontal: 2, paddingBottom: 10 }}>
            {ex.programNotes}
          </Text>
        ) : null}

        {/* Column headers */}
        <View style={[s.colHeaderRow, { borderBottomColor: divider }]}>
          <Text style={[s.colText, s.setCol,  { color: t.ts }]}>SET</Text>
          <Text style={[s.colText, s.prevCol, { color: t.ts }]}>PREV</Text>
          <Text style={[s.colText, s.inputCol, { color: t.ts }]}>WEIGHT</Text>
          <Text style={[s.colText, s.inputCol, { color: t.ts }]}>REPS</Text>
          <View style={s.checkCol} />
        </View>

        {/* Set rows */}
        <View>
          {ex.sets.map((set, idx) => {
            const isWU = set.type === "warmup";
            // W, the straight sets numbered, D for a drop set (utils/setMarks.ts).
            const setLabel = labels[idx];
            const isLast = idx === ex.sets.length - 1;
            const prMark = prSets?.[idx] ? "weight" : repSets?.[idx] ? (ex.isIsometric ? "hold" : "reps") : null;

            return (
              <CollapsibleCard
                key={idx}
                isCollapsing={idx === collapsingSetIdx}
                onCollapsed={() => { setCollapsingSetIdx(null); onRemoveLastSet(); }}
                expanding={idx === newlyAddedIdx}
                naturalHeight={idx === newlyAddedIdx ? setRowHeight : undefined}
              >
                <View
                  style={s.setRow}
                  onLayout={(idx !== newlyAddedIdx && idx !== collapsingSetIdx) ? e => {
                    const h = e.nativeEvent?.layout?.height;
                    if (h != null && h > 0) setSetRowHeight(h);
                  } : undefined}
                >
                  {/* Type badge */}
                  {editing ? (
                    <TouchableOpacity
                      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onToggleType(idx); }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      activeOpacity={0.6}
                      style={s.setCol}
                      accessibilityRole="button"
                      accessibilityLabel={`${isWU ? "Warm-up set" : isDropSet(set) ? "Drop set" : `Set ${setLabel}`}, make it ${kindInWords(kindAfterTap(ex.sets, idx, { drops, hold: !!ex.isIsometric }))}`}
                    >
                      <View style={[s.setEditBadge, { borderColor: isWU ? WARMUP_ORANGE : isDropSet(set) ? dropTextColor(isDark) : divider, alignSelf: "center" }]}>
                        <Text style={[s.setText, { color: isWU ? WARMUP_ORANGE : isDropSet(set) ? dropTextColor(isDark) : t.tp }]}>{setLabel}</Text>
                      </View>
                    </TouchableOpacity>
                  ) : (
                    <View style={s.setCell}>
                      {/* The trophy hangs off the number's own left edge
                          (components/PrTrophy.tsx). */}
                      <View>
                        <Text style={[s.setText, { color: isWU ? WARMUP_ORANGE : isDropSet(set) ? dropTextColor(isDark) : t.tp }]}>{setLabel}</Text>
                        <PrTrophy mark={prMark} />
                      </View>
                    </View>
                  )}

                  {/* PREV */}
                  <View style={s.prevCol}>
                    <Text style={[s.prevText, { color: `${t.tp}66` }]} numberOfLines={1}>
                      {prevSets?.[idx] ?? "—"}
                    </Text>
                  </View>

                  {/* Weight */}
                  <View style={[s.inputBox, inputSurface]}>
                    <TextInput
                      ref={r => { weightRefs.current[idx] = r; }}
                      style={[s.inputText, { color: isDark ? "#fff" : t.tp }]}
                      keyboardType="decimal-pad"
                      value={set.weight}
                      onChangeText={v => onUpdateSet(idx, "weight", v, true)}
                      onFocus={() => onInputFocus(
                        () => repsRefs.current[idx]?.focus(),
                        idx > 0 ? () => repsRefs.current[idx - 1]?.focus() : null,
                      )}
                      placeholder={set.programSet?.weightKg ? prescribedPlaceholder(set.programSet.weightKg, set.programSet.weightUnit, isKg) : "—"}
                      placeholderTextColor={`${t.tp}66`}
                      selectTextOnFocus
                    />
                  </View>

                  {/* Reps / Hold */}
                  <View style={[s.inputBox, inputSurface]}>
                    <TextInput
                      ref={r => { repsRefs.current[idx] = r; }}
                      style={[s.inputText, { color: isDark ? "#fff" : t.tp }]}
                      keyboardType="decimal-pad"
                      value={set.reps}
                      onChangeText={v => onUpdateSet(idx, "reps", v, true)}
                      onFocus={() => {
                        if (idx < ex.sets.length - 1) {
                          onInputFocus(() => weightRefs.current[idx + 1]?.focus(), () => weightRefs.current[idx]?.focus());
                        } else {
                          onInputFocus(null, () => weightRefs.current[idx]?.focus());
                        }
                      }}
                      placeholder={set.programSet?.reps || "—"}
                      placeholderTextColor={`${t.tp}66`}
                      selectTextOnFocus
                    />
                  </View>

                  {/* Checkbox or remove-set button */}
                  <View style={s.checkCol}>
                    {editing && isLast && ex.sets.length > 1 ? (
                      <TouchableOpacity
                        onPress={() => {
                          if (collapsingSetIdx !== null || ex.sets.length <= 1) return;
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setCollapsingSetIdx(ex.sets.length - 1);
                        }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <View style={[s.removeSetBtn, darkGlow(s.removeSetBtn, isDark)]}>
                          <Ionicons name="remove" size={13} color="#fff" />
                        </View>
                      </TouchableOpacity>
                    ) : (
                      <CheckboxCell
                        done={set.done}
                        isDark={isDark}
                        onToggle={() => {
                          if (!set.done && !set.weight.trim() && !set.reps.trim()) {
                            const prev = prevSets?.[idx];
                            if (prev && prev !== "—") {
                              const parts = prev.split("×");
                              onUpdateSet(idx, "weight", parts[0] ?? "");
                              onUpdateSet(idx, "reps", parts[1] ?? "");
                              // updateSet auto-marks the set done once both fields
                              // are filled; toggling here too would untick it again.
                              if ((parts[0] ?? "").trim() && (parts[1] ?? "").trim()) return;
                            }
                          }
                          onToggleDone(idx);
                        }}
                      />
                    )}
                  </View>
                </View>
              </CollapsibleCard>
            );
          })}
        </View>

        {/* Edit mode controls */}
        <ExpandablePanel expanded={editing} duration={500} clip>
          <>
            {/* Move row + Add Set */}
            <View style={[s.editMoveRow, { borderTopColor: divider }]}>
              {/* Icon AND label in one target, and leaves edit mode, both as in workout.tsx. */}
              <TouchableOpacity
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setEditing(false); onOpenReorder(); }}
                activeOpacity={0.7}
                style={s.exReorderBtn}
                accessibilityLabel="Reorder exercises"
                accessibilityRole="button"
              >
                <View style={s.exReorderIcon}>
                  <DragHandleIcon color={t.ts} />
                </View>
                <Text style={[s.editMoveLabel, { color: t.ts }]}>Move exercise</Text>
              </TouchableOpacity>
              <View style={{ flex: 1 }} />
              <TouchableOpacity
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onAddSet(); }}
                activeOpacity={0.8}
                style={[s.editChip, cardButton(t), { flex: 0, paddingHorizontal: 14 - CARD_BUTTON_BORDER }]}
              >
                <Ionicons name="add" size={13} color={ACCT} />
                <Text style={[s.editChipText, { color: ACCT }]}>Add Set</Text>
              </TouchableOpacity>
            </View>

            {/* Superset With, by Move: both are about where it's done in the
                workout (user request, 2026-11-15). In one, it opens Add to
                Superset and Remove from Superset; it leaves edit mode as Move
                does, so the cards are seen joined. One line in either state:
                the panel's height is measured once. */}
            <View style={s.editSupersetRow}>
              <TouchableOpacity
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setEditing(false); onOpenSuperset(); }}
                activeOpacity={0.8}
                style={{ flex: 1 }}
                accessibilityRole="button"
              >
                <View style={[s.editChip, cardButton(t)]}>
                  <Ionicons name="link-outline" size={13} color={inSuperset ? accentTextColor(isDark) : t.ts} />
                  <Text style={[s.editChipText, { color: inSuperset ? accentTextColor(isDark) : t.ts }]}>
                    {inSuperset ? "Edit Superset" : "Superset With"}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* Three chips */}
            <View style={s.editChipsRow}>
              {[
                {
                  onPress: () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onToggleIsometric(); },
                  icon: <Ionicons name="timer-outline" size={13} color={ex.isIsometric ? ACCT : t.ts} />,
                  label: ex.isIsometric ? "Hold" : "Reps",
                  color: ex.isIsometric ? ACCT : t.ts,
                },
                {
                  onPress: () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onChangeExercise(); },
                  icon: <Ionicons name="swap-horizontal" size={13} color={t.ts} />,
                  label: "Change",
                  color: t.ts,
                },
                {
                  onPress: () => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    Alert.alert(
                      "Remove Exercise",
                      `Remove "${ex.name}" from this workout?`,
                      [
                        { text: "Cancel", style: "cancel" },
                        { text: "Remove", style: "destructive", onPress: onRemoveExercise },
                      ]
                    );
                  },
                  icon: <TrashIcon size={13} color={ON_FILL} />,
                  label: "Remove",
                  color: ON_FILL,
                  danger: true,
                },
              ].map(({ onPress, icon, label, color, danger }) => (
                <TouchableOpacity key={label} onPress={onPress} activeOpacity={0.8} style={{ flex: 1 }}>
                  <View style={[s.editChip, cardButton(t), danger && s.editChipDanger]}>
                    {icon}
                    <Text style={[s.editChipText, { color }]}>{label}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </>
        </ExpandablePanel>

        {/* Exercise notes */}
        <View style={[s.exNotesRow, { borderTopColor: divider }]}>
          {/* The note from the session before this date, as the Workout tab
              shows it: in its tinted card over the box, with Reuse, then
              Undo beside the box. */}
          <ExerciseNotesField
            value={ex.notes ?? ""}
            onChange={onUpdateNotes}
            prevNote={prevNote}
            prevFrom={prevNoteFrom}
            onFocus={() => onInputFocus(null, null)}
            isDark={isDark}
          />
        </View>

      </View>
    </NeuCard>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

/** `exercises`' weights, typed in one unit (`from`, true for kg), as they
 *  read in the other (utils/units.ts reinterpretWeightUnit): the same list
 *  when nothing changes. */
function inUnit(exercises: LogExercise[], from: boolean, to: boolean): LogExercise[] {
  if (from === to) return exercises;
  let changed = false;
  const next = exercises.map(ex => ({
    ...ex,
    sets: ex.sets.map(s => {
      const w = reinterpretWeightUnit(s.weight, from, to);
      if (w === s.weight) return s;
      changed = true;
      return { ...s, weight: w };
    }),
  }));
  return changed ? next : exercises;
}

/** What a log's draft holds (constants/programs.ts logDraftKey): the page as
 *  it was left. Null when there's none, or it can't be read. */
type LogDraft = {
  exercises: LogExercise[];
  notes?: string;
  workoutTime?: WorkoutTime | null;
  /** The unit its weights were typed in: true for kg. Absent in one saved
   *  before it was kept, typed in the unit there is now. */
  unitIsKg?: boolean;
  /** The saved workout it was begun from (utils/logWorkout.ts LogDay). */
  savedId?: string;
};
function parseLogDraft(raw: string | null): LogDraft | null | "unreadable" {
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw);
    return Array.isArray(draft?.exercises) ? (draft as LogDraft) : "unreadable";
  } catch {
    return "unreadable";
  }
}

/** A list read for the page to show: empty when it's missing or unreadable. */
function shownList<T>(raw: string | null): T[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? (list as T[]) : [];
  } catch {
    return [];
  }
}

export default function LogWorkoutScreen() {
  const params = useLocalSearchParams<{
    date: string; workoutName: string; programId?: string; addToProgramId?: string; dayId?: string;
  }>();
  const { date } = params;
  // The workout being entered: the day the Journal's Log a Workout picked, till
  // Workout Options puts another in its place, a day of a program or a custom
  // workout, new or saved (user request, 2026-12-20; utils/logWorkout.ts).
  const [opening, setOpening] = useState<LogOpening>(() => ({
    day: {
      workoutName: params.workoutName ?? "",
      programId: params.programId ?? "",
      dayId: params.dayId ?? "",
      addToProgramId: params.addToProgramId ?? "",
    },
  }));
  const { workoutName, programId, addToProgramId, dayId } = opening.day;
  // What the page holds once it has opened `opening`: its draft restored or its
  // exercises laid out, and last time's numbers and notes read for it. Till
  // then (a moment, as the page opens or its workout changes) no card is drawn
  // and no draft is saved, so one workout's page is never shown or kept under
  // another's name. `savedId`: the saved workout it was begun from, the day's
  // or its draft's.
  const [opened, setOpened] = useState<{ from: LogOpening; savedId?: string } | null>(null);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  // Latch the bottom inset to its stable max so pinned bottom UI (notes cluster,
  // floating card, Save button) doesn't jump when the exercise-picker modal
  // presents/dismisses and safe-area-context momentarily re-emits a smaller value.
  // Held in state (read during render, a ref keeps the React Compiler off the
  // whole screen), and the larger of it and this render's inset is used now.
  const [latchedBottom, setLatchedBottom] = useState(insets.bottom);
  if (insets.bottom > latchedBottom) setLatchedBottom(insets.bottom);
  const safeBottom = Math.max(latchedBottom, insets.bottom);
  // Save Workout, and the notes and + above it, stand on the workout bar while
  // it shows, as one; the notes card opens out of its button wherever it is.
  // From the live inset, as the bar places itself.
  const { lift: pinnedLift, liftStyle: pinnedStyle } = usePinnedLift(insets.bottom + 16);
  const { isDark } = useTheme();
  const { isKg } = useUnit();
  const t = isDark ? APP_DARK : APP_LIGHT;
  // Settings' Drop Sets: the D a set's number taps to (utils/setMarks.ts
  // kindAfterTap).
  const { drops } = useSetLogging();

  const [exercises, setExercises] = useState<LogExercise[]>([]);
  // The exercise Focus Mode is on (below): a superset's, all of its.
  const [focusIndex, setFocusIndex] = useState(0);
  // Which unit `exercises`' weight strings are in (they're display-unit until
  // parsed to kg on save): the unit there is, always. A mid-log unit toggle
  // re-expresses them so Save doesn't reinterpret them in the wrong unit, and
  // a draft left before one is put into it as it's restored.
  const logUnitRef = useRef(isKg);
  useEffect(() => {
    if (logUnitRef.current === isKg) return;
    const from = logUnitRef.current;
    logUnitRef.current = isKg;
    setExercises(prev => inUnit(prev, from, isKg));
  }, [isKg]);
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  const [addExVisible, setAddExVisible] = useState(false);
  const [changingExId, setChangingExId] = useState<string | null>(null);
  const [reorderOpen, setReorderOpen] = useState(false);
  // The card whose Superset With is open (components/SupersetSheet.tsx).
  const [supersetExId, setSupersetExId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  // Last session's note, at the top as on the Workout tab (the Previous
  // Session Notes card, components/ExerciseNotesField.tsx): its Reuse puts it
  // in the Session Notes box, which is out of sight, says so with Undo
  // (`noteAdded`, when), and the card closes.
  const [prevSessionNote, setPrevSessionNote] = useState<string | undefined>(undefined);
  const sessionLast = useLastNote(notes, setNotes, prevSessionNote, true);
  const [noteAdded, setNoteAdded] = useState<number | null>(null);
  // Mount the full-screen notes overlay only while it's open (kept briefly for the
  // close animation) — an always-mounted absoluteFill overlay makes the bottom UI
  // recomposite/stutter when the exercise-picker modal dismisses over it.
  const [notesMounted, setNotesMounted] = useState(false);
  // Floating Session Notes card animation, as the Workout tab's: it scales out
  // of / sucks back into the +, and rises onto the keyboard with it. Its place
  // is worked out every frame from the keyboard's own height as it moves, and
  // while it opens with the keyboard rising under it, so is how far open it is
  // (user report, 2026-11-21: a timed lift begun once the keyboard said its
  // height, and a card that had all but opened before the keyboard started,
  // came up in two stages).
  const sessionNotesInputRef = useRef<TextInputInstance | null>(null);
  const notesAnim = useSharedValue(0);
  /** 1 while the card opens with the keyboard rising under it: it grows as the
   *  keyboard comes up, rather than on a clock of its own. */
  const notesFollowKb = useSharedValue(0);
  const { height: keyboardAnim, progress: keyboardProgress } = useReanimatedKeyboardAnimation();
  // Where it rests: over the +, which stands on the workout bar while it
  // shows (in focus mode, where the + is in the page, the same place). With
  // the keyboard up it sits above the keyboard's tools, where its Save key is
  // (user report, 2026-12-08: 12 above the keyboard, the key at the right
  // covered the card's corner and what was typed under it).
  const notesRestBottom = safeBottom + NOTES_REST + pinnedLift;
  const notesCardStyle = useAnimatedStyle(() => {
    const v = Math.max(notesAnim.value, notesFollowKb.value * keyboardProgress.value);
    const lift = Math.max(notesRestBottom, -keyboardAnim.value + ABOVE_KEYBOARD_TOOLS) - notesRestBottom;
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
  const [saving, setSaving] = useState(false);
  const [workoutTime, setWorkoutTime] = useState<WorkoutTime | null>(null);
  const [timePickerVisible, setTimePickerVisible] = useState(false);
  // Functions in state, so the updater form is needed to store them (a bare
  // function would be called as one). Empty until history has loaded.
  const [prevSetsOf, setPrevSetsOf] = useState<(ex: PrevExerciseKey) => PrevSets | undefined>(() => () => undefined);
  const [prevNoteOf, setPrevNoteOf] = useState<(ex: PrevExerciseKey) => PrevNote | undefined>(() => () => undefined);
  // What a card calls a borrowed Previous's session (prevFromName), against
  // the programs as they were read with history.
  const [prevFromOf, setPrevFromOf] = useState<(from: PrevSource) => string>(() => (from: PrevSource) => from.workoutName);
  // Every saved session, for the PR trophy: a ticked set heavier than its
  // exercise's best from before this log (utils/achievements.ts). "Before" is
  // the moment the log will be saved at (doSave's completedAt), so a trophy
  // here is the one its Journal page shows once it's saved.
  const [history, setHistory] = useState<CompletedWorkout[]>([]);
  // The programs, as read with it: Workout Options' days and Add to.
  const [programs, setPrograms] = useState<SavedProgram[]>([]);
  const logAt = useMemo(() => Date.parse(
    workoutTime
      ? stampSession(date ?? "", workoutTime.start, workoutTime.end).completedAt
      : new Date(`${date}T12:00:00`).toISOString(),
  ), [date, workoutTime]);
  // When it ran, under its day, as its own page will say it: off the times it'll
  // be saved with (doSave).
  const when = useMemo(() => {
    if (!workoutTime) return null;
    const { completedAt, durationSeconds } = stampSession(date ?? "", workoutTime.start, workoutTime.end);
    return sessionTimes(completedAt, durationSeconds);
  }, [date, workoutTime]);
  const historyBefore = useMemo(
    () => (Number.isFinite(logAt) ? history.filter(w => Date.parse(w.completedAt) < logAt) : []),
    [history, logAt],
  );
  const bestLifts = useMemo(() => bestLiftsBefore(historyBefore), [historyBefore]);
  const repBests = useMemo(() => repBestsBefore(historyBefore), [historyBefore]);
  // Which sets wear the trophy: one per exercise, the most reps at the session's
  // heaviest new weight (prTrophySets), across every card at once since an
  // exercise can be on two, from the weights as they'll be saved.
  const prSetsByCard = useMemo(
    () => prTrophySets(
      exercises.map(ex => ({
        identity: exerciseIdentity(ex),
        sets: ex.sets.map(s => ({ type: s.type, done: s.done, reps: s.reps, weightKg: loggedKg(parseWeightToKg(s.weight, isKg)) })),
      })),
      identity => bestLifts.get(identity),
    ),
    [exercises, bestLifts, isKg],
  );
  // And the rep PR medals the same way (utils/repPrs.ts): one per exercise,
  // more reps than ever at a weight done before, a hold's seconds apart.
  const repSetsByCard = useMemo(
    () => repPrSets(
      exercises.map(ex => ({
        identity: exerciseIdentity(ex),
        hold: !!ex.isIsometric,
        // A drop set never wears the medal (utils/repPrs.ts), live as saved.
        sets: ex.sets.map(s => ({ type: s.type, done: s.done, reps: s.reps, weightKg: loggedKg(parseWeightToKg(s.weight, isKg)), ...(s.drop ? { drop: true } : {}) })),
      })),
      repBests,
    ),
    [exercises, repBests, isKg],
  );
  const [kbHeight, setKbHeight] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  // Draft persistence — sets/notes/time entered here are autosaved per (date, workoutName)
  // so a full app exit doesn't lose them. Cleared on successful save, and
  // when Workout Options puts another workout in this one's place.
  // `draftLockedRef`: this workout's draft is being kept (something was
  // entered, or it was restored), so it's kept as it changes, emptied too.
  const draftLockedRef = useRef(false);
  const draftKey = date && workoutName ? logDraftKey(date, workoutName) : null;
  // Opening `opening` (see `opened`): its cards aren't drawn yet.
  const loading = opened?.from !== opening;
  const savedId = opened?.savedId;
  const nextFnRef = useRef<(() => void) | null>(null);
  const prevFnRef = useRef<(() => void) | null>(null);
  const handleInputFocus = useCallback((fn: (() => void) | null, prevFn: (() => void) | null = null) => {
    nextFnRef.current = fn;
    prevFnRef.current = prevFn;
    setHasNext(fn !== null);
    setHasPrev(prevFn !== null);
  }, []);
  // A field in the exercise list ends clear of the keyboard and its tools
  // (hooks/useFieldAboveKeyboard.ts), as on the Workout tab. The floating
  // session notes card lifts itself (notesKbShift), so it reports through
  // handleInputFocus alone.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const listFieldFocused = useFieldAboveKeyboard(scrollRef, kbHeight, ABOVE_KEYBOARD_TOOLS);
  const handleListFieldFocus = useCallback((fn: (() => void) | null, prevFn: (() => void) | null) => {
    handleInputFocus(fn, prevFn);
    listFieldFocused();
  }, [handleInputFocus, listFieldFocused]);

  // The keyboard goes away for good: left up, iOS brings it back as the sheet
  // closes.
  const openTimeSheet = () => {
    Keyboard.dismiss();
    setTimePickerVisible(true);
  };

  // Session notes (floating card, same as the workout screen). The note text always
  // persists in `notes` (saved on Save Workout), so opening/closing never discards.
  // Opened by the +'s Add Session Notes, whose row makes the tap's haptic.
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
  // The note's box is capped, as the Workout tab's is: the card never grows
  // past ~3/4 of the screen, nor, with the keyboard up, past the top safe
  // area. Above the keyboard's tools the card has less room than it had 12
  // above the keyboard, and an uncapped one pushes its title off the top on a
  // long note. A capped many-line box scrolls what's over.
  // 74 = the card's padding (16×2), its header row (32) and the gap under it (10).
  const notesCardBottom = Math.max(notesRestBottom, kbHeight > 0 ? kbHeight + ABOVE_KEYBOARD_TOOLS : 0);
  const notesInputMaxH = Math.max(72, Math.min(winH * 0.78, winH - notesCardBottom - insets.top - 8) - 74);
  // (get() / set() rather than .value here: the React Compiler reads a
  // `.value =` in an effect as changing something React holds.)
  useEffect(() => {
    if (showNotes) {
      // Opening with the keyboard down: the card follows the keyboard up
      // (notesCardStyle). With it already up (from a set's field), or with none
      // coming (a hardware keyboard), it opens on its own.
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
    // into the button (ease-in), the keyboard going down under it.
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

  // Opening a workout, as the page opens and each time Workout Options puts
  // another in its place: its draft, the programs and the history, read
  // together, then all it shows set at once (`opened`). The draft, when there
  // is one, is the page as it was left; otherwise the day's exercises are laid
  // out (utils/logWorkout.ts logExercisesOfDay). Last time's numbers and notes
  // are of the day being logged, or, for a lift it never had, its last time
  // anywhere else before this date, named on its card (buildPrevSetsLookup);
  // the programs, because the day's own decides whether it takes sessions that
  // recorded no dayId, and they name a borrowed one.
  useEffect(() => {
    let gone = false;
    const key = date && opening.day.workoutName ? logDraftKey(date, opening.day.workoutName) : null;
    const read = (k: string | null) => (k
      ? AsyncStorage.getItem(k).catch(e => { if (__DEV__) console.warn("[avenas]", "getItem", k, e); return null; })
      : Promise.resolve(null));
    void Promise.all([read(key), read(PROGRAMS_KEY), read(WORKOUT_HISTORY_KEY)]).then(([draftRaw, progRaw, histRaw]) => {
      if (gone) return;
      const parsed = parseLogDraft(draftRaw);
      if (parsed === "unreadable" && key) {
        AsyncStorage.removeItem(key).catch(e => { if (__DEV__) console.warn("[avenas]", "removeItem", key, e); });
      }
      const draft = parsed === "unreadable" ? null : parsed;
      const progs = shownList<SavedProgram>(progRaw);
      const hist = shownList<CompletedWorkout>(histRaw);
      if (draft) {
        // Its weights in the unit there is now: typed in another before a
        // switch of units, they were saved in it (a draft from before the
        // unit was kept is in this one). Its supersets as the page left them,
        // only where they're real.
        const unit = logUnitRef.current;
        const restored = cleanSupersets(inUnit(draft.exercises, draft.unitIsKg ?? unit, unit));
        setExercises(restored);
        // Focus Mode opens where it was up to, as the Workout tab's does: the
        // first exercise with a set still to tick.
        setFocusIndex(firstOpenExercise(restored));
        setNotes(draft.notes ?? "");
        // The time picked stays when the workout changes: a draft's own
        // takes its place only when it has one.
        if (draft.workoutTime) setWorkoutTime(draft.workoutTime);
        draftLockedRef.current = true;
      } else {
        setExercises(logExercisesOfDay(opening, progs));
      }
      const pid = opening.day.programId || undefined;
      // The saved workout it was begun from: the day's, or, for a custom
      // workout opened again, its draft's.
      const sid = opening.day.savedId ?? (pid ? undefined : draft?.savedId);
      const scope = prevDayScopeFor(
        { name: opening.day.workoutName, programId: pid, dayId: opening.day.dayId || undefined, ...(sid ? { savedId: sid } : {}) },
        pid ? progs.find(p => p.id === pid) ?? null : null,
      );
      setPrograms(progs);
      setHistory(hist);
      // Sets and the Previous notes (each exercise's and the session's), all
      // from sessions of this day before the date being logged. A program
      // exercise is found by its place in the program, so two of the same
      // exercise each keep their own.
      const setsLookup = buildPrevSetsLookup(hist, date, scope);
      const noteLookup = buildPrevNoteLookup(hist, date, scope);
      setPrevSetsOf(() => setsLookup);
      setPrevNoteOf(() => noteLookup);
      setPrevFromOf(() => (from: PrevSource) => prevFromName(from, progs, { programId: pid, name: opening.day.workoutName }));
      setPrevSessionNote(buildPrevSessionNote(hist, date, scope));
      setOpened({ from: opening, ...(sid ? { savedId: sid } : {}) });
    });
    return () => { gone = true; };
  }, [opening, date]);

  // The draft kept as the page changes, once it's open (never one workout's
  // page under another's name). Only once something's been entered or a time
  // picked (an exercise added comes with its sets ticked), so opening the page
  // and leaving makes none; from then on it's kept, emptied too.
  useEffect(() => {
    if (loading || !draftKey) return;
    const hasContent = draftLockedRef.current || workoutTime !== null || logHasEntries(exercises, notes);
    if (!hasContent) return;
    draftLockedRef.current = true;
    AsyncStorage.setItem(
      draftKey,
      JSON.stringify({ exercises, notes, workoutTime, unitIsKg: logUnitRef.current, ...(savedId ? { savedId } : {}) }),
    ).catch(e => { if (__DEV__) console.warn("[avenas]", "setItem", draftKey, e); });
  }, [loading, draftKey, exercises, notes, workoutTime, isKg, savedId]);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", e => setKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardWillHide", () => {
      setKbHeight(0); setHasNext(false); setHasPrev(false); nextFnRef.current = null; prevFnRef.current = null;
    });
    return () => { show.remove(); hide.remove(); };
  }, []);

  // Load custom exercises
  useEffect(() => {
    AsyncStorage.getItem(CUSTOM_KEY).then(v => {
      if (!v) return;
      const parsed: unknown = JSON.parse(v);
      if (Array.isArray(parsed)) setCustomExercises(parsed as CustomExercise[]);
    }).catch(() => {});
  }, []);

  // ── Mutations ──

  // "Fill down" — same as the program builder (utils/setRows.ts fillDownRows):
  // a TYPED value (cascade=true) applies to this set AND the sets below it of
  // its kind (warm-ups to warm-ups, working sets to working sets) that are
  // empty or still hold what this one held, so identical sets are entered once
  // and a set with its own number keeps it. Programmatic fills (the checkbox's
  // copy-from-prev) pass cascade=false and stay single-set — otherwise ticking
  // one empty set would overwrite the sets below with that set's prev values.
  // Each affected set that ends up with both weight + reps is auto-marked done
  // (the existing single-set rule), so e.g. 3 matching sets get logged in one
  // entry instead of three.
  const updateSet = useCallback((exId: string, setIdx: number, field: "weight" | "reps", typed: string, cascade = false) => {
    // Its decimal mark a point, whatever the phone's region types
    // (utils/units.ts typedNumber): "62,5" was saved as 62.
    const value = typedNumber(typed);
    setExercises(prev => prev.map(ex => {
      if (ex.id !== exId) return ex;
      const fill = cascade
        ? fillDownRows(ex.sets, setIdx, s => (s.drop ? "drop" : s.type), s => s[field])
        : ex.sets.map((_, i) => i === setIdx);
      const updatedSets = ex.sets.map((s, i) => {
        if (!fill[i]) return s;
        const next = { ...s, [field]: value };
        if (!next.done && next.weight.trim() && next.reps.trim()) next.done = true;
        return next;
      });
      return { ...ex, sets: updatedSets };
    }));
  }, []);

  const toggleDone = useCallback((exId: string, setIdx: number) => {
    setExercises(prev => prev.map(ex => {
      if (ex.id !== exId) return ex;
      return { ...ex, sets: ex.sets.map((s, i) => i === setIdx ? { ...s, done: !s.done } : s) };
    }));
  }, []);

  // A tap on a set's number while editing: 1 → W → D → 1, the D with Drop Sets
  // on, never on a hold, and only after a straight set, as in the builder and
  // the Journal (utils/setMarks.ts kindAfterTap; user request, 2026-11-27). A
  // warm-up is never a drop set (withKind).
  const toggleType = useCallback((exId: string, setIdx: number) => {
    setExercises(prev => prev.map(ex => {
      if (ex.id !== exId) return ex;
      const kind = kindAfterTap(ex.sets, setIdx, { drops, hold: !!ex.isIsometric });
      return { ...ex, sets: ex.sets.map((s, i) => (i === setIdx ? withKind(s, kind) : s)) };
    }));
  }, [drops]);

  const addSet = useCallback((exId: string) => {
    setExercises(prev => prev.map(ex => {
      if (ex.id !== exId) return ex;
      const lastType = ex.sets.length > 0 ? ex.sets[ex.sets.length - 1].type : "working";
      return { ...ex, sets: [...ex.sets, defaultSet(lastType)] };
    }));
  }, []);

  const removeLastSet = useCallback((exId: string) => {
    setExercises(prev => prev.map(ex => {
      if (ex.id !== exId || ex.sets.length <= 1) return ex;
      return { ...ex, sets: ex.sets.slice(0, -1) };
    }));
  }, []);

  // A superset it leaves with one in it is none (utils/supersets.ts).
  const removeExercise = useCallback((exId: string) => {
    setExercises(prev => cleanSupersets(prev.filter(ex => ex.id !== exId)));
  }, []);

  const addExercise = useCallback((name: string, customId?: string) => {
    setExercises(prev => [...prev, { id: makeLogId(), name, ...(customId ? { customId } : {}), sets: [defaultSet("working")], notes: "" }]);
  }, []);

  // Superset With and Remove from Superset (utils/supersets.ts), for this log
  // alone, like a swap: the program keeps its own. The one picked comes to just
  // after this one's superset (or this one), so the cards are side by side.
  const joinExerciseSuperset = useCallback((exId: string, pickId: string) => {
    setExercises(prev => {
      const at = prev.findIndex(ex => ex.id === exId);
      const pick = prev.findIndex(ex => ex.id === pickId);
      return at < 0 || pick < 0 ? prev : joinSuperset(prev, at, pick);
    });
  }, []);
  const leaveExerciseSuperset = useCallback((exId: string) => {
    setExercises(prev => {
      const i = prev.findIndex(ex => ex.id === exId);
      return i < 0 ? prev : leaveSuperset(prev, i);
    });
  }, []);

  // As on the Workout screen: the numbers and the note were written about the
  // old exercise, so they go. The sets keep their count, type and the program's
  // targets (the placeholders), and start empty and unticked like a program
  // day's, so typing weight and reps ticks them as usual. The swap remembers
  // what it replaced, so the note written on the new one becomes the original's
  // "Previous:" hint (buildPrevNoteLookup). programExerciseId stays: same
  // place in the program, different exercise in it.
  const changeExercise = useCallback((exId: string, newName: string, customId?: string) => {
    setExercises(prev => prev.map(ex => ex.id === exId
      ? {
          ...ex,
          name: newName,
          customId,
          sets: ex.sets.map(s => ({ type: s.type, weight: "", reps: "", done: false, programSet: s.programSet })),
          notes: "",
          ...swapOrigin(ex, { name: newName, customId }),
        }
      : ex));
  }, []);

  const toggleIsometric = useCallback((exId: string) => {
    setExercises(prev => prev.map(ex => ex.id === exId ? { ...ex, isIsometric: !ex.isIsometric } : ex));
  }, []);

  const updateExNotes = useCallback((exId: string, exNotes: string) => {
    setExercises(prev => prev.map(ex => ex.id === exId ? { ...ex, notes: exNotes } : ex));
  }, []);

  // Each card's place in its superset (the line joining them), each member's
  // line in the reorder sheet, and the open Superset With's choices.
  const supersetPlaceAt = useMemo(() => supersetPlaces(exercises), [exercises]);
  const reorderLines = useMemo(() => supersetLines(exercises, ex => ex.id), [exercises]);
  const supersetEx = supersetExId ? exercises.find(ex => ex.id === supersetExId) : undefined;
  const supersetSheet = useMemo(
    () => supersetChoicesFor(exercises, exercises.findIndex(ex => ex.id === supersetExId), ex => ex.id),
    [exercises, supersetExId],
  );

  // ── Focus Mode ──
  // One exercise at a time, a superset's together, as on the Workout tab
  // (components/FocusMode.tsx), switched in Workout Options: the same setting
  // as there and in Settings (WORKOUT_VIEW_MODE_KEY). Null till it's read, the
  // cards not drawn meanwhile, so the page never opens as a list and then
  // jumps to one card.
  const [focusMode, setFocusMode] = useState<boolean | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(WORKOUT_VIEW_MODE_KEY)
      .then(v => setFocusMode(cur => cur ?? v === "focus"))
      .catch(e => {
        if (__DEV__) console.warn("[avenas]", "getItem", WORKOUT_VIEW_MODE_KEY, e);
        setFocusMode(cur => cur ?? false);
      });
  }, []);
  const focusOn = focusMode === true;
  // What's drawn: the workout opened and the mode read.
  const ready = !loading && focusMode !== null;
  // The exercise it's on (`focusIndex`, with the cards, above) kept inside
  // the list as exercises go (the one shown removed). Set in render, as
  // state following state is.
  const focusAt = exercises.length === 0 ? 0 : Math.min(focusIndex, exercises.length - 1);
  if (focusAt !== focusIndex) setFocusIndex(focusAt);
  // The step shown: the block holding the exercise it's on, a superset whole
  // (utils/supersets.ts blocksOf).
  const focusBlock = useMemo(
    () => blocksOf(exercises).find(b => b.includes(focusAt)) ?? [focusAt],
    [exercises, focusAt],
  );
  const focusStart = focusBlock[0] ?? 0;
  const focusEnd = focusBlock[focusBlock.length - 1] ?? 0;
  const focusFirst = focusStart === 0;
  const focusLast = focusEnd >= exercises.length - 1;
  const goPrev = () => {
    if (focusFirst) return;
    setFocusIndex(focusStart - 1);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };
  const goNext = () => {
    if (focusLast) return;
    setFocusIndex(focusEnd + 1);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  // Focus Mode off, the list comes back on the exercise it was showing: the
  // page scrolls to its card once the cards have laid out, and again as each
  // above it lands and pushes it down, till 1.5s after the first scroll or
  // the page is touched (the Workout tab's "where you're up to"). It lands
  // clear of the back button over the page's top.
  const aimRef = useRef<string | null>(null);
  const aimCloseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardYRef = useRef(new Map<string, number>());
  const scrollMetricsRef = useRef({ contentH: 0, viewH: 0 });
  const endAim = useCallback(() => {
    aimRef.current = null;
    if (aimCloseRef.current) { clearTimeout(aimCloseRef.current); aimCloseRef.current = null; }
  }, []);
  useEffect(() => endAim, [endAim]);
  const aimAtCard = useCallback(() => {
    const id = aimRef.current;
    if (!id) return;
    const y = cardYRef.current.get(id);
    const { contentH, viewH } = scrollMetricsRef.current;
    if (y == null || !contentH || !viewH) return;
    const maxY = Math.max(0, contentH - viewH);
    const clear = insets.top + BACK_TOP + BACK_SIZE + 12;
    scrollRef.current?.scrollTo({ y: Math.min(maxY, Math.max(0, y - clear)), animated: false });
    if (!aimCloseRef.current) aimCloseRef.current = setTimeout(endAim, 1500);
  }, [insets.top, endAim]);
  // Switched in Workout Options, part-way through too: on, it opens on the
  // first exercise with a set still to tick (utils/logWorkout.ts
  // firstOpenExercise); off, on the list at the exercise it was showing.
  const toggleFocusMode = (on: boolean) => {
    endAim();
    setFocusMode(on);
    AsyncStorage.setItem(WORKOUT_VIEW_MODE_KEY, on ? "focus" : "list")
      .catch(e => { if (__DEV__) console.warn("[avenas]", "setItem", WORKOUT_VIEW_MODE_KEY, e); });
    if (on) {
      setFocusIndex(firstOpenExercise(exercises));
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } else if (focusStart > 0) {
      aimRef.current = exercises[focusStart]?.id ?? null;
    } else {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  };

  // ── The + and its menu ──
  // At the bottom right, the Workout tab's (components/WorkoutPlusMenu.tsx):
  // Workout Options, Add Session Notes, Add Exercise (user request,
  // 2026-12-20: the notes button and a + for an exercise alone stood at the
  // bottom left). Over Save Workout in the list, in the page under the card in
  // Focus Mode. While its menu's open the page doesn't scroll and what's over
  // it lets taps through to the layer that shuts it.
  const [menuOpen, setMenuOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const menuOptions: MenuOption[] = [
    { key: "options", label: "Workout Options", onPress: () => setOptionsOpen(true) },
    { key: "notes", label: "Add Session Notes", onPress: openNotes },
    { key: "exercise", label: "Add Exercise", onPress: () => setAddExVisible(true) },
  ];
  const plusMenu = (
    <WorkoutPlusMenu
      open={menuOpen}
      onOpenChange={setMenuOpen}
      options={menuOptions}
      // The Add Exercises bubble, while there's no exercise yet.
      hint={ready && exercises.length === 0}
    />
  );

  // ── Workout Options ──
  // The Workout tab's (components/WorkoutOptionsSheet.tsx; user request,
  // 2026-12-20): Change Workout Day with the date's days, the active
  // program's and Other Programs, those that take a session on it
  // (utils/programRuns.ts takesSessionOn) and no Rest Day (the Journal's own
  // Log a Workout offers that); Custom Workout, new or saved, added to the
  // active program when it takes the date; Focus Mode. A pick opens that
  // workout here in place of this one, asking first when something's been
  // entered, which goes (the time picked stays).
  const activeProgram = useMemo(() => programs.find(p => p.status === "active") ?? null, [programs]);
  const programOnDate = activeProgram && date && takesSessionOn(activeProgram, date) ? activeProgram : null;
  // For when each saved workout was last done.
  const today = useMemo(() => getEffectiveToday(activeProgram, history), [activeProgram, history]);

  // Another workout in this one's place: its draft if it has one, else its
  // exercises laid out, and last time's numbers and notes for it. What was
  // entered for this one goes, with its draft; the time picked stays.
  const openDay = async (next: LogOpening) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (draftKey) {
      await AsyncStorage.removeItem(draftKey).catch(e => { if (__DEV__) console.warn("[avenas]", "removeItem", draftKey, e); });
    }
    draftLockedRef.current = false;
    setNotes("");
    setNoteAdded(null);
    endAim();
    setFocusIndex(0);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setOpening(next);
  };
  // As it's picked (the sheet has slid away): a program's day it's on already
  // changes nothing; anything entered is asked about first (utils/
  // sessionPrompts.ts confirmLogGoes), Cancel leaving the page as it was.
  const changeTo = (next: LogOpening, title: string) => {
    if (sameLogDay(opening.day, next.day)) return;
    if (!logHasEntries(exercises, notes)) { void openDay(next); return; }
    void confirmLogGoes(title, workoutName).then(go => { if (go) void openDay(next); });
  };
  const pickDay = (day: ProgramDayRef | "Rest") => {
    // Never offered here (ChangeDay restDay).
    if (day === "Rest") return;
    changeTo({ day: { workoutName: day.label, programId: day.programId, dayId: day.dayId, addToProgramId: "" } }, "Change Workout Day?");
  };
  const startCustom = ({ name, addToProgram, saved }: CustomStart) => {
    changeTo({
      day: {
        workoutName: name,
        programId: "",
        dayId: "",
        addToProgramId: addToProgram && programOnDate ? programOnDate.id : "",
        ...(saved ? { savedId: saved.id } : {}),
      },
      ...(saved ? { saved: saved.exercises } : {}),
    }, "Start Custom Workout?");
  };
  const changeDay: ChangeDay | null = activeProgram && date && programs.some(p => !p.archivedAt && takesSessionOn(p, date))
    ? {
        program: activeProgram,
        programs,
        // The tick on the day it's on, when that's one of the active
        // program's: a day's id is its own program's alone.
        name: programId === activeProgram.id ? workoutName : "",
        dayId: programId === activeProgram.id ? dayId || undefined : undefined,
        onPick: pickDay,
        on: date,
        restDay: false,
      }
    : null;

  // ── Save ──

  const doSave = async () => {
    if (saving) return;
    setSaving(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    // completedAt and durationSeconds from the times picked: the real finish,
    // which for a late session is the day after the one picked
    // (utils/sessionTime.ts). The card shows the day picked, `date`. With no
    // times, midday on that day.
    let completedAt = new Date(`${date}T12:00:00`).toISOString();
    let durationSeconds = 0;
    if (workoutTime) {
      ({ completedAt, durationSeconds } = stampSession(date ?? "", workoutTime.start, workoutTime.end));
    }

    // The program this session belongs to: the day's program (`programId`), or
    // the one a free workout was added to (`addToProgramId`). "" = no program
    // (definitive — not a legacy record). See workoutBelongsToProgram.
    const owningProgramId =
      (programId && programId.length > 0) ? programId
      : (addToProgramId && addToProgramId.length > 0) ? addToProgramId
      : "";

    // What the program plans for the day (CompletedWorkout.plan), read as it
    // saves: a log is filled in and saved in one sitting, from the program as
    // it is, and a restored draft skips the template load the plan would
    // otherwise come from. Absent for a free workout.
    let plan: PlannedExercise[] | undefined;
    if (programId && dayId) {
      try {
        const raw = await AsyncStorage.getItem(PROGRAMS_KEY);
        const progs: SavedProgram[] = raw ? JSON.parse(raw) : [];
        plan = planForDay(progs.find(p => p.id === programId), dayId);
      } catch (e) {
        if (__DEV__) console.warn("[avenas]", "getItem", PROGRAMS_KEY, e);
      }
    }

    const completed: CompletedWorkout = {
      id: `workout_${Date.now()}`,
      date: date ?? "",
      completedAt,
      workoutName,
      programId: owningProgramId,
      // The cycle slot the user picked. Absent for a free workout, and for a
      // session logged from a surface that doesn't know the slot — those fall
      // back to name matching on the Progress page.
      dayId: dayId && dayId.length > 0 ? dayId : undefined,
      ...(plan ? { plan } : {}),
      durationSeconds,
      sessionNotes: notes.trim() || undefined,
      // Inputs are in the user's display unit, stored as canonical kg; its
      // supersets only where they're real (utils/logWorkout.ts).
      exercises: loggedExercises(exercises, isKg),
      // The saved workout it was begun from, which ties it to that one however
      // it's renamed (CompletedWorkout.savedId), as on the Workout tab.
      ...(savedId ? { savedId } : {}),
    };

    // The history first, by the road every session takes there (its day a
    // workout day, a backup, and its records checked against every other
    // workout, before or after its date: saveSessionToHistory). A write that
    // fails leaves the page as it is, everything entered still in it and in
    // its draft, to save again, and says so: it used to close as if it had
    // saved.
    try {
      await saveSessionToHistory(completed, isKg);
    } catch (e) {
      if (__DEV__) console.warn("[avenas]", "doSave", WORKOUT_HISTORY_KEY, e);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setSaving(false);
      sayNotSaved("this workout", { kept: true });
      return;
    }
    // In the history: the draft goes now, so a failure below can't leave it
    // there to be saved a second time.
    if (draftKey) {
      draftLockedRef.current = false;
      await AsyncStorage.removeItem(draftKey).catch(e => { if (__DEV__) console.warn("[avenas]", "removeItem", draftKey, e); });
    }

    try {
      // Update the owning program: record a free workout's name as an extra, and
      // back-date the start of the run under way when this session predates it.
      // Logging a session you actually did earlier (e.g. you "started" today but
      // really began two weeks ago) moves the program's start — and therefore
      // its current week / progress everywhere — back to that date. Only a
      // PROGRAM DAY, never of a run that's over or one set to start later, and
      // never into days an earlier run of it had (programsAfterPastLog).
      if (owningProgramId) {
        await inTurn(async () => {
          const progs = await readList<SavedProgram>(PROGRAMS_KEY);
          const { programs: updated, changed } = programsAfterPastLog(progs, {
            owningProgramId,
            addToProgramId,
            programId,
            date: date ?? "",
            workoutName,
          });
          if (changed) await writeList(PROGRAMS_KEY, updated);
        });
        // Its last session, logged after the fact, ends it as one done on the
        // day does (utils/programFinish.ts). After the write above: both
        // write the programs.
        await completeIfFinished();
      }
      scheduleCloudPush();
    } catch (e) {
      if (__DEV__) console.warn("[avenas]", "doSave", PROGRAMS_KEY, e);
    }

    router.back();
  };

  const saveWorkout = () => {
    // Not while another workout is opening in this one's place: the cards
    // are still the one it's leaving.
    if (loading) return;
    const incomplete = exercises.some(ex =>
      ex.sets.some(s => !s.done || !s.weight.trim() || !s.reps.trim())
    );
    const checkSets = () => {
      if (incomplete) {
        Alert.alert(
          "Incomplete Sets",
          "Some sets haven't been filled out or ticked. Would you like to save anyway?",
          [
            { text: "Go Back", style: "cancel" },
            { text: "Save Anyway", onPress: doSave },
          ]
        );
      } else {
        doSave();
      }
    };
    // The typo guard first (utils/weightCheck.ts): a set here ticks itself as
    // its numbers go in, so a weight far past the exercise's best (the PR
    // trophy's, bestLifts) is asked about here, before it's saved.
    const flagged = setsToCheck(
      exercises.map(ex => {
        const identity = exerciseIdentity(ex);
        return {
          identity,
          assisted: isAssistedIdentity(identity),
          sets: ex.sets.map(s => ({ done: s.done, kg: loggedKg(parseWeightToKg(s.weight, isKg)) })),
        };
      }),
      identity => bestLifts.get(identity),
    );
    if (flagged.length === 0) { checkSets(); return; }
    askWeightChecks(flagged.map(f => ({ name: exercises[f.exIndex].name, check: f.check })), isKg, {
      fixLabel: "Go Back",
      onFix: () => {},
      onConfirm: checkSets,
    });
  };

  return (
    <FadeScreen style={{ backgroundColor: t.bg }}>
      {/* Blush glow — carries the Journal flow's tint into the log screen */}
      <AuroraBackdrop dark={isDark} tint="blush" />
      {/* Top gradient blur */}
      <View pointerEvents="none" style={[s.topGradient, { height: insets.top + 10 }]}>
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <LinearGradient
              colors={["black","rgba(0,0,0,0.8)","rgba(0,0,0,0.6)","rgba(0,0,0,0.3)","transparent"]}
              locations={[0, 0.45, 0.65, 0.85, 1]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>

      {/* Back, over the page's top. Taps go through it while the +'s menu is
          open, to the layer that shuts it. */}
      <View style={s.topButtons} pointerEvents={menuOpen ? "none" : "box-none"}>
        <BackButton />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, backgroundColor: t.bg }}>
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          // Still while the +'s menu is open: in Focus Mode the + is in the
          // page, and a drag would take the menu along with it.
          scrollEnabled={!menuOpen}
          // The end leaves room for what's pinned over it: in the list, the
          // last card stops SCROLL_CLEAR_GAP over the +; in Focus Mode, the +
          // under the card stops FOCUS_STACK_GAP over the ‹ › row.
          contentContainerStyle={[s.scroll, {
            paddingTop: insets.top + BACK_TOP,
            paddingBottom: scrollEndPadding(
              focusOn
                ? safeBottom + SAVE_BOTTOM + FOCUS_NAV_BTN + FOCUS_STACK_GAP + pinnedLift
                : safeBottom + PLUS_BOTTOM + WORKOUT_PLUS_BTN + SCROLL_CLEAR_GAP + pinnedLift,
              barsReach,
            ),
          }]}
          onLayout={e => { scrollMetricsRef.current.viewH = e.nativeEvent.layout.height; aimAtCard(); }}
          onContentSizeChange={(_w, h) => { scrollMetricsRef.current.contentH = h; aimAtCard(); }}
          onTouchStart={endAim}
          onScrollBeginDrag={endAim}
        >
          {/* Nav title — scrolls with content like journal page */}
          <View style={s.scrollTitleRow}>
            <View style={{ width: 66 }} />
            <Text style={[s.navTitle, { color: t.tp }]}>JOURNAL</Text>
            <View style={{ width: 66 }} />
          </View>

          {/* Its name, its day with Add Time beside it, and its times, as its
              own page has them once it's logged. The times wait for the draft,
              which can hold some, the first time the page opens. */}
          <SessionHeader
            name={workoutName}
            date={date ?? ""}
            when={opened ? when : undefined}
            editable
            onEditTime={openTimeSheet}
            isDark={isDark}
          />

          {/* Last session's note, at the top where it's seen before the sets,
              as on the Workout tab: its Reuse puts it in the Session Notes box,
              out of sight in the +'s menu, says so with Undo, and the card
              closes; Undo, there or in the box, brings it back
              (components/ExerciseNotesField). */}
          {ready && sessionLast.cardNote ? (
            <LastNoteCard
              shown={sessionLast.cardShown}
              note={sessionLast.cardNote}
              label={`Previous ${workoutName} Session Notes`}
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

          {/* Focus Mode: where in the workout it is, under the header, a
              superset one step (utils/supersets.ts). */}
          {ready && focusOn && exercises.length > 0 ? (
            <FocusProgress block={focusBlock} total={exercises.length} isDark={isDark} />
          ) : null}

          {ready && exercises.length === 0 ? (
            <NeuCard dark={isDark} style={s.emptyCard}>
              <View style={s.emptyInner}>
                <Text style={[s.emptyTitle, { color: t.tp }]}>No exercises added</Text>
                <Text style={[s.emptySub, { color: t.ts }]}>Add your exercises with the + below.</Text>
              </View>
            </NeuCard>
          ) : null}

          {/* Exercise cards, each in a box with the line joining it to the
              next under it when they're a superset (components/SupersetLink.tsx):
              every one in the list, the step's in Focus Mode. */}
          {ready && (focusOn ? focusBlock.map(k => exercises[k]).filter(Boolean) : exercises).map((ex, localI) => {
            const idx = focusOn ? (focusBlock[localI] ?? 0) : localI;
            const prev = prevSetsOf(ex);
            const prevNote = prevNoteOf(ex);
            return (
            <View key={ex.id} onLayout={e => { cardYRef.current.set(ex.id, e.nativeEvent.layout.y); aimAtCard(); }}>
              <ExerciseCard
                ex={ex}
                exIndex={idx}
                totalExercises={exercises.length}
                // Focus Mode says where it is over the card.
                showIndex={!focusOn}
                isDark={isDark}
                onUpdateSet={(setIdx, field, value, cascade) => updateSet(ex.id, setIdx, field, value, cascade)}
                onToggleDone={setIdx => toggleDone(ex.id, setIdx)}
                onToggleType={setIdx => toggleType(ex.id, setIdx)}
                drops={drops}
                onAddSet={() => addSet(ex.id)}
                onRemoveLastSet={() => removeLastSet(ex.id)}
                onRemoveExercise={() => removeExercise(ex.id)}
                onOpenReorder={() => setReorderOpen(true)}
                onChangeExercise={() => setChangingExId(ex.id)}
                inSuperset={supersetPlaceAt[idx] !== null}
                onOpenSuperset={() => setSupersetExId(ex.id)}
                onToggleIsometric={() => toggleIsometric(ex.id)}
                onUpdateNotes={exNotes => updateExNotes(ex.id, exNotes)}
                onInputFocus={handleListFieldFocus}
                // Last time's sets lined up with this card's rows by kind
                // (prevHintsForRows). A set turned into a warm-up here stays
                // where it is, so a warm-up row can sit between working ones.
                prevSets={prevHintsForRows(prev, ex.sets.map(s => (s.drop ? "drop" : s.type))).map(p => formatPrevHint(p, isKg))}
                prevNote={prevNote?.text}
                // Where a borrowed Previous came from; the note's tag names
                // its own only when that's somewhere else again.
                prevFrom={prev?.from ? prevFromOf(prev.from) : undefined}
                prevNoteFrom={prevNote?.from && prevNote.from.id !== prev?.from?.id ? prevFromOf(prevNote.from) : undefined}
                prSets={prSetsByCard[idx]}
                repSets={repSetsByCard[idx]}
              />
              {/* In Focus Mode too: a superset is one step, its cards and the
                  line between them together. */}
              {supersetPlaceAt[idx] === "first" || supersetPlaceAt[idx] === "middle" ? (
                <SupersetLink gap={EX_CARD_GAP} x={SUPERSET_LINE_X} isDark={isDark} />
              ) : null}
            </View>
            );
          })}

          {/* Focus Mode: the + (and the menu it opens) FOCUS_STACK_GAP under
              the card, at the page's right as the list's is. */}
          {ready && focusOn ? (
            <View style={s.focusPlus}>{plusMenu}</View>
          ) : null}

        </ScrollView>

      </KeyboardAvoidingView>

      {/* The list: the + (and the menu it opens) pinned at the bottom right,
          16 over Save Workout, standing on the workout bar with it. There as
          another workout opens in this one's place: it doesn't move. */}
      {focusMode === false ? (
        <Reanimated.View style={[s.pinnedPlus, { bottom: safeBottom + PLUS_BOTTOM }, pinnedStyle]}>
          {plusMenu}
        </Reanimated.View>
      ) : null}

      {/* Floating Session Notes card (same as the workout screen). Mounted only
          while open (plus a brief close-animation window) so no full-screen overlay
          lingers in the tree. Its Save closes it: a glass button standing on the
          keyboard under its corner, where the keyboard's down key is for every
          other field (components/NotesSaveKey.tsx, after the keyboard toolbar
          below). So does a tap on the dimmed page around it. Either way the
          note is kept: it's in `notes` as it's typed and saved with the
          workout. The card has no button on it (user decision, 2026-11-21: its
          tick did what the keyboard's key did). */}
      {notesMounted && (<>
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
          s.notesFloatCard,
          { bottom: notesRestBottom, backgroundColor: isDark ? NEU_BG_DARK : NEU_BG, shadowColor: isDark ? CARD_SHADE_DARK : CARD_SHADE },
          notesCardStyle,
        ]}
      >
        <View style={s.notesHeader}>
          {/* "Previous" beside the title while the empty box shows last
              time's note, as on the Workout tab. */}
          <View style={s.notesTitleRow}>
            <Text style={{ fontFamily: FontFamily.bold, fontSize: 16, color: t.tp }}>Session Notes</Text>
            <PrevNoteTag value={notes} prevNote={prevSessionNote} isDark={isDark} />
          </View>
          <View style={s.notesHeaderActions}>
            {/* Last time's session note, as on the Workout tab: glass, on
                once the card has faded in and dissolving as it goes. */}
            <GlassWaits.Provider value={NOTES_OPEN.duration}>
              {/* useLastNote's Reuse, so the Previous Session Notes card at
                  the top knows it was reused. */}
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
          style={[s.notesInput, { color: t.tp, maxHeight: notesInputMaxH }]}
          placeholder={prevNotePlaceholder(prevSessionNote, "How's the session going? Anything to note...")}
          placeholderTextColor={t.ts}
          multiline
          value={notes}
          onChangeText={setNotes}
          onFocus={() => { handleInputFocus(null, null); }}
          textAlignVertical="top"
        />
      </Reanimated.View>
      </>)}

      {/* Keyboard toolbar */}
      {Platform.OS === "ios" && (
        // Always there, riding on the keyboard (kbToolsStyle) and only touchable
        // while it's up, so it goes down with the keyboard rather than vanish
        // the moment the keyboard starts to.
        <Reanimated.View
          pointerEvents={kbHeight > 0 ? "box-none" : "none"}
          style={[{ position: "absolute", right: 10, bottom: 8, flexDirection: "row", gap: 8, zIndex: 999 }, kbToolsStyle]}
        >
          {/* Arrows only where there's a set input to step to, as on the
              Workout tab: a notes box gets the dismiss key alone. */}
          {(hasPrev || hasNext) && (
            <>
              <TouchableOpacity
                onPress={() => prevFnRef.current?.()}
                activeOpacity={hasPrev ? 0.75 : 1}
                disabled={!hasPrev}
                style={[s.kbFloatBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff", opacity: hasPrev ? 1 : 0.35 }]}
              >
                <Ionicons name="chevron-back" size={24} color={isDark ? "#fff" : "#333"} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => nextFnRef.current?.()}
                activeOpacity={hasNext ? 0.75 : 1}
                disabled={!hasNext}
                style={[s.kbFloatBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff", opacity: hasNext ? 1 : 0.35 }]}
              >
                <Ionicons name="chevron-forward" size={24} color={isDark ? "#fff" : "#333"} />
              </TouchableOpacity>
            </>
          )}
          {/* Not while the session notes card is there (through its close, so
              it doesn't come back on the keyboard's way down): its Save stands
              in this key's place, below. */}
          {!notesMounted && (
            <TouchableOpacity
              onPress={() => Keyboard.dismiss()}
              accessibilityRole="button"
              accessibilityLabel="Hide keyboard"
              activeOpacity={0.75}
              style={[s.kbFloatBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff" }]}
            >
              <KeyboardDismissIcon color={isDark ? "#fff" : "#333"} />
            </TouchableOpacity>
          )}
        </Reanimated.View>
      )}
      {/* Typing session notes, the keyboard's key is Save, as on the Workout
          tab (user request, 2026-12-08): it puts the keyboard away AND closes
          the card, as the down key did there. The note is kept as it's typed,
          so nothing more is saved by it, and Save Workout is still what saves
          the workout. A round glass button, so it's a view of its own riding
          the keyboard: the row above fades, and glass can't. */}
      {notesMounted && <NotesSaveKey open={showNotes} onPress={closeNotes} />}

      {/* Save Workout, floating over the safe area; in Focus Mode ‹ › in its
          place, and it in the place of › on the last step
          (components/FocusMode.tsx), as Complete Workout is on the Workout
          tab. Taps go through while the +'s menu is open, to the layer that
          shuts it (in Focus Mode the + is in the page, under this row). */}
      {focusOn && exercises.length > 0 ? (
        <Reanimated.View key="focusNav" style={[s.saveRow, { bottom: safeBottom + SAVE_BOTTOM }, pinnedStyle]} pointerEvents={menuOpen ? "none" : "box-none"}>
          <View style={[s.focusRow, { justifyContent: focusLast ? "flex-start" : "center" }]} pointerEvents="box-none">
            <FocusNavButtons
              isFirst={focusFirst}
              isLast={focusLast}
              onPrev={goPrev}
              onNext={goNext}
              isDark={isDark}
              end={(
                <GlassButton
                  pill
                  size={PILL_H}
                  tint={isDark ? BTN_SLATE_DARK : BTN_SLATE}
                  onPress={saveWorkout}
                  disabled={saving}
                  style={s.focusSave}
                  contentStyle={s.saveContent}
                  solidStyle={s.saveGlow}
                  accessibilityLabel="Save workout"
                >
                  {ink => (
                    <>
                      <Ionicons name="checkmark-circle" size={18} color={ink} />
                      <Text style={[s.saveBtnText, { color: ink }]}>Save Workout</Text>
                    </>
                  )}
                </GlassButton>
              )}
            />
          </View>
        </Reanimated.View>
      ) : (
        <Reanimated.View key="save" style={[s.saveRow, { bottom: safeBottom + SAVE_BOTTOM }, pinnedStyle]} pointerEvents="box-none">
          <GlassButton
            pill
            size={PILL_H}
            tint={isDark ? BTN_SLATE_DARK : BTN_SLATE}
            onPress={saveWorkout}
            disabled={saving}
            contentStyle={s.saveContent}
            solidStyle={s.saveGlow}
            accessibilityLabel="Save workout"
          >
            {ink => (
              <>
                <Ionicons name="checkmark-circle" size={18} color={ink} />
                <Text style={[s.saveBtnText, { color: ink }]}>Save Workout</Text>
              </>
            )}
          </GlassButton>
        </Reanimated.View>
      )}

      {/* Previous Session Notes' Reuse put the note in the box, which is out
          of sight in the +'s menu: said, with Undo, over everything
          (components/UndoToast). Undo takes it out again while the box still
          holds it as it went in. */}
      {noteAdded !== null ? (
        <View style={s.toastLayer} pointerEvents="box-none">
          <UndoToast
            key={noteAdded}
            message="Added to your Session Notes."
            onUndo={() => { if (notes === prevSessionNote) sessionLast.undo(); }}
            onHidden={() => setNoteAdded(cur => (cur === noteAdded ? null : cur))}
          />
        </View>
      ) : null}

      {/* Workout Options: what's picked runs once it has slid away. */}
      <WorkoutOptionsSheet
        open={optionsOpen ? "options" : null}
        onClose={() => setOptionsOpen(false)}
        changeDay={changeDay}
        custom={null}
        program={programOnDate}
        onStart={startCustom}
        focusMode={focusOn}
        onToggleFocusMode={toggleFocusMode}
        history={history}
        today={today}
      />

      {/* Add exercise picker */}
      <ExercisePicker
        visible={addExVisible}
        subtitle={workoutName || "WORKOUT"}
        customExercises={customExercises}
        onSelectMultiple={(names, _sets, customIds) => { names.forEach((n, i) => addExercise(n, customIds[i])); setAddExVisible(false); }}
        onCreateCustom={() => {}}
        onClose={() => setAddExVisible(false)}
        isDark={isDark}
      />

      {/* Change exercise picker */}
      <ExercisePicker
        visible={!!changingExId}
        subtitle="CHANGE EXERCISE"
        changing={exercises.find(ex => ex.id === changingExId)?.name ?? ""}
        customExercises={customExercises}
        onSelectMultiple={(names, _sets, customIds) => {
          if (names.length > 0 && changingExId) changeExercise(changingExId, names[0], customIds[0]);
          setChangingExId(null);
        }}
        onCreateCustom={() => {}}
        onClose={() => setChangingExId(null)}
        isDark={isDark}
      />

      {/* Reorder sheet. Its Change runs once it has slid away, so the change
          picker never presents over it; Remove takes the row out in place. */}
      <ReorderExercisesSheet
        visible={reorderOpen}
        subtitle={workoutName ?? undefined}
        items={exercises}
        keyOf={ex => ex.id}
        nameOf={ex => ex.name}
        metaOf={ex => reorderLines.get(ex.id) ?? ""}
        // A superset stays whole: one dragged out leaves it, and one dropped
        // into the middle of another lands just past it.
        move={moveKeepingSupersets}
        onReorder={setExercises}
        onChange={ex => setChangingExId(ex.id)}
        onRemove={ex => removeExercise(ex.id)}
        onClose={() => setReorderOpen(false)}
      />

      {/* Superset With: what's picked happens once it has slid away. */}
      <SupersetSheet
        visible={supersetExId !== null}
        onClose={() => setSupersetExId(null)}
        name={supersetEx?.name ?? ""}
        choices={supersetSheet.choices}
        partners={supersetSheet.partners}
        onJoin={key => { if (supersetExId) joinExerciseSuperset(supersetExId, key); }}
        onLeave={() => { if (supersetExId) leaveExerciseSuperset(supersetExId); }}
      />

      {/* Time picker */}
      <TimePickerSheet
        visible={timePickerVisible}
        isDark={isDark}
        initialTime={workoutTime}
        onConfirm={wt => setWorkoutTime(wt)}
        onClear={() => setWorkoutTime(null)}
        onClose={() => setTimePickerVisible(false)}
      />
    </FadeScreen>
  );
}

const s = StyleSheet.create({
  topGradient: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 5 },
  scrollTitleRow: { flexDirection: "row", alignItems: "center", height: BACK_SIZE, marginBottom: 16 },
  navTitle:       { flex: 1, textAlign: "center", fontFamily: FontFamily.bold, fontSize: 17, letterSpacing: 1.5, textTransform: "uppercase" },
  scroll:      { paddingHorizontal: 20 },

  // Exercise card
  exCard:     { marginBottom: 20, borderRadius: 20 },
  exInner:    { padding: 16, gap: 10 },
  exHeader:   { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 2 },
  // Tucked up under the name, as the Workout tab's lines are.
  prevFrom:   { marginTop: -6 },
  exNumLabel: { fontFamily: FontFamily.semibold, fontSize: 13 },
  exName:     { fontFamily: FontFamily.bold, fontSize: 22, flex: 1 },

  // Prev column
  prevCol:  { width: 72, alignItems: "center", justifyContent: "center" },
  prevText: { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center" },

  // Column headers
  colHeaderRow: { flexDirection: "row", alignItems: "center", paddingBottom: 4, borderBottomWidth: 1, paddingHorizontal: 4, gap: 6 },
  colText:      { fontFamily: FontFamily.semibold, fontSize: 13, textAlign: "center" },
  setCol:       { width: 36, textAlign: "center" },
  setCell:      { width: 36, alignItems: "center", justifyContent: "center" },
  inputCol:     { flex: 1 },
  checkCol:     { width: 32, alignItems: "center", justifyContent: "center" },

  // Set rows
  setRow:      { flexDirection: "row", alignItems: "center", height: 56, paddingHorizontal: 4, gap: 6 },
  setText:     { fontFamily: FontFamily.semibold, fontSize: 15, textAlign: "center" },
  setEditBadge:{ width: 28, height: 28, borderRadius: 6, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  inputBox:    { flex: 1, height: 40, borderRadius: 10, borderWidth: 1, justifyContent: "center" },
  inputText:   { fontFamily: FontFamily.bold, fontSize: 15, textAlign: "center", flex: 1, paddingVertical: 0 },
  checkCircle: { width: 24, height: 24, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  removeSetBtn:{ width: 24, height: 24, borderRadius: 13, backgroundColor: DANGER_BRIGHT, alignItems: "center", justifyContent: "center", shadowColor: DANGER_BRIGHT, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 6 },

  // Edit mode
  editMoveRow:  { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, paddingTop: 10 },
  editMoveLabel:{ fontFamily: FontFamily.regular, fontSize: 12, marginLeft: 2 },
  exReorderBtn: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36, paddingRight: 14 },
  exReorderIcon:{ width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  editSupersetRow: { flexDirection: "row", marginTop: 10 },
  editChipsRow: { flexDirection: "row", gap: 8, marginTop: 10, marginBottom: 6 },
  // A button inside the exercise card (cardButton), a point less padding for
  // its hairline.
  editChip:     { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 10 - CARD_BUTTON_BORDER, paddingHorizontal: 8 - CARD_BUTTON_BORDER, borderRadius: PILL_RADIUS },
  // Remove: red with white words, as every delete button.
  editChipDanger: { backgroundColor: DANGER_BRIGHT, borderColor: DANGER_BRIGHT },
  editChipText: { fontFamily: FontFamily.semibold, fontSize: 12 },

  // Exercise notes
  exNotesRow:   { borderTopWidth: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 },
  // The notes box itself is components/ExerciseNotesField, shared with the
  // Workout tab.

  // The back button's layer, over the page's top: it's placed on the screen.
  topButtons: { ...StyleSheet.absoluteFill, zIndex: 10 },

  // The workout with no exercise yet, as the Workout tab's.
  emptyCard:  { borderRadius: 20, marginBottom: 16 },
  emptyInner: { padding: 32, alignItems: "center", gap: 8 },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center" },
  emptySub:   { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", lineHeight: 22 },

  // The + (components/WorkoutPlusMenu.tsx): pinned at the bottom right in the
  // list, at the page's edge where the bars are inset; in Focus Mode in the
  // page, FOCUS_STACK_GAP under the card (its 20 margin taken back).
  pinnedPlus: { position: "absolute", right: BAR_INSET_X, zIndex: 6 },
  focusPlus:  { marginTop: FOCUS_STACK_GAP - EX_CARD_GAP, alignItems: "flex-end" },

  // Focus Mode's ‹ › row, in Save Workout's place; on the last step ‹ and
  // Save Workout, which takes the rest of the row.
  focusRow:  { flexDirection: "row", gap: FOCUS_NAV_GAP, alignItems: "center" },
  focusSave: { flex: 1 },

  // "Added to your Session Notes", over everything.
  toastLayer: { ...StyleSheet.absoluteFill, zIndex: 30 },

  // Session notes — floating card + tick button
  notesInput:     { fontFamily: FontFamily.regular, fontSize: 14, minHeight: 72, lineHeight: 22 },
  notesHeader:    { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  notesHeaderActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  notesTitleRow:  { flexDirection: "row", alignItems: "baseline", gap: 6, flexShrink: 1 },
  // It grows out of the + at the bottom right, and goes back into it.
  notesFloatCard: { position: "absolute", left: 20, right: 20, borderRadius: 16, padding: 16, zIndex: 21, transformOrigin: "right bottom", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 18 },

  // Keyboard toolbar
  kbFloatBtn: { minWidth: 52, height: 42, borderRadius: 12, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.15, shadowRadius: 4 },

  // Save button
  saveRow:    { position: "absolute", left: 20, right: 20 },
  // Slate, not accent — glow matches the workout screen's slate Finish pill
  // (the solid button's; the glass one is lit by the glass).
  saveContent: { gap: 8 },
  saveGlow:    pillGlow("#4a5568", 0.3),
  saveBtnText:{ fontFamily: FontFamily.bold, fontSize: 16, letterSpacing: 0.3 },

  // The time picker sheet's grabber row, with the X beside it (SheetChrome).
  sheetHandleArea:{ ...SHEET_TOP_ROW },
  sheetHandle:    { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(128,128,128,0.4)" },

  // Time picker sheet
  timeSheet:       { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  timeSheetHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1 },
  timeSheetTitle:  { fontFamily: FontFamily.bold, fontSize: 20 },
  timePickerBody:  { paddingHorizontal: 20, paddingVertical: 8, borderBottomWidth: 1 },
  timeRow:         { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 6, gap: 8 },
  timeRowLabel:    { fontFamily: FontFamily.semibold, fontSize: 13, width: 40, textAlign: "right", letterSpacing: 0.4 },
  timeRowDivider:  { height: 1, marginVertical: 4 },
  wheelGroup:      { flexDirection: "row", alignItems: "center", gap: 2 },
  wheelColon:      { fontFamily: FontFamily.bold, fontSize: 22, paddingHorizontal: 2 },
  timeConfirmContent: { paddingHorizontal: 32 },
  timeConfirmText: { fontFamily: FontFamily.semibold, fontSize: 15, color: ON_FILL },
});
