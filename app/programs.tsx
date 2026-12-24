import React, { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, Modal, Animated, Easing, Alert, Keyboard, useWindowDimensions, type AccessibilityActionEvent, type LayoutChangeEvent, type TextInputInstance } from "react-native";
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from "react-native-keyboard-controller";
import { TouchableOpacity, Pressable, TouchableWithoutFeedback } from "../components/Touchables";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ABOVE_KEYBOARD_TOOLS, scrollEndPadding } from "../constants/floatingBars";
import { useFloatingBarsReach } from "../hooks/useFloatingBars";
import { useRouter, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
// Aliased: `Animated` in this file is React Native's, used by the sheets' pan
// responders. Reanimated drives the collapse transition and the actions
// sheet's height between its steps.
import Reanimated, { FadeIn, FadeOut, LinearTransition, ZoomIn, ZoomOut, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { PROGRAMS_KEY, WORKOUT_DAY_OVERRIDE_KEY, WORKOUT_HISTORY_KEY, type CompletedWorkout, type SavedProgram, getCurrentWeek, programFinishDate } from "../constants/programs";
import { scheduleCloudPush } from "../lib/syncManager";
import { forgetDeleted, noteDeleted } from "../utils/syncLocal";
import { useSyncedDataReload } from "../hooks/useSyncedDataReload";
import { awardProgramAchievement } from "../utils/achievementStore";
import { APP_LIGHT, APP_DARK, FontFamily, ACCT, ACCT_DEEP, PAUSED_ORANGE, DANGER_BRIGHT } from "../constants/theme";
import { cardButton, glowOpacity, PILL_H_SM, PILL_RADIUS, PILL_SHADOW, PILL_H } from "../constants/buttons";
import { PROGRESS_ICON } from "../constants/tabIcons";
import DrawnIcon from "../components/DrawnIcon";
import { programIdsWithSessions } from "../utils/progressStats";
import { programProgressParams } from "../utils/progressSession";
import { useHoldProgressReturn } from "../hooks/useProgressReturn";
import { useSheetDrag } from "../hooks/useSheetDrag";
import NeuCard from "../components/NeuCard";
import GlassButton, { GlassWaits } from "../components/GlassButton";
import AiEntryCard from "../components/AiEntryCard";
import GlassMenu, { type MenuOption } from "../components/GlassMenu";
import SearchField from "../components/SearchField";
import KeyboardDismissButton from "../components/KeyboardDismissButton";
import { RevealWhen } from "../components/ExpandReveal";
import BuilderMark from "../components/icons/BuilderMark";
import SheetPill from "../components/SheetPill";
import { SHEET_DIM, SHEET_TOP_GAP, SHEET_TOP_ROW, SHEET_TOP_ROW_H, SheetBackButton, SheetCloseButton, SheetGlass, sheetFootGap, sheetSurface } from "../components/SheetChrome";
import { STEP_GLIDE_EASING, STEP_GLIDE_MS } from "../components/SheetSteps";
import SquarePenIcon from "../components/SquarePenIcon";
import ChevronToggle from "../components/ChevronToggle";
import AuroraBackdrop from "../components/AuroraBackdrop";
import ActiveBadge, { STATUS_BADGE_H } from "../components/ActiveBadge";
import { Image } from "expo-image";
import { PROGRAM_DONE_ICON } from "../constants/icons";
import { formatStoredDate, todayYMD } from "../utils/dates";
import { startsLabel, startsLater, withStartDate } from "../utils/programStart";
import { askToMakeActive, makeActive } from "../utils/makeActive";
import { leaveBoardsOf, tellBoardsOfSwitch } from "../utils/boardPresence";
import ProgramStartStep from "../components/ProgramStartStep";
import { getJSON, inTurn, readList, writeList } from "../utils/storage";
import { sayNotSaved } from "../utils/saveFailed";
import { loadDraft } from "../utils/unfinishedSessionStore";
import { somethingToLose } from "../utils/unfinishedSession";
import { dayIdAt } from "../utils/programDays";
import { getEffectiveToday, normalizeDriftDates } from "../utils/workout";
import { pauseProgram, resumeWithPrompt } from "../utils/programPause";
import { completeIfFinished, dropRunPick } from "../utils/programFinish";
import { runStartDate, runStartYMD } from "../utils/programHolds";
import { completeProgram, deactivateProgram, setWorkoutDay } from "../utils/programLifecycle";
import { useTheme } from "../contexts/ThemeContext";
import { useWorkoutTimer } from "../contexts/WorkoutTimerContext";
import { useAccountType } from "../contexts/AccountTypeContext";
import { loadAssignedPT, newLocalProgramId, tellSendersDeleted } from "../utils/trainerStore";
import { requestReview, reviewSentWords, type ReviewTo } from "../utils/reviewRequest";
import { reviewTargets, type ReviewTargets } from "../utils/trainerLists";
import { fetchGymHub, fetchPTHub, hubKindFor, hydrateTrainerHub, peekGymHub, peekPTHub } from "../utils/trainerHub";
import { hasAcceptedCommunityTerms } from "../utils/agreements";
import { useAuth } from "../contexts/AuthContext";
import { alertOffline, useOffline } from "../contexts/ConnectivityContext";
import PersonRow, { PERSON_AVATAR } from "../components/trainer/PersonRow";
import GroupAvatar from "../components/trainer/GroupAvatar";
import SendIcon from "../components/icons/SendIcon";
import { alertMessage } from "../utils/errors";
import { archiveProgram } from "../utils/programArchive";
import { timeLabel, timeThrough } from "../utils/programCopies";
import { keepDeletedProgramName } from "../utils/programDelete";
import { askArchiveOrDelete } from "../utils/archiveChoice";
import { programStatus } from "../utils/programStatus";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";
import ArchiveButton from "../components/ArchiveButton";
import { ProgramSummaryDays, programSummaryLine } from "../components/ProgramSummarySheet";
import { OpenInBuilderPill } from "../components/ProgramActionFabs";

// Warmup-set accent (matches the orange used for warmup sets across the app).
const WARMUP_ORANGE = "#ffbf0f";

// One layout transition for the whole collapse: the card's own height and the
// cards sliding beneath it must run at the same speed or the list tears.
const CARD_LAYOUT = LinearTransition.duration(220);
/** View Progress at a card's foot: the archive cards' in-card button size. */
const VIEW_PROGRESS_H = 38;

/** The + beside All Programs: the size of every round + beside a heading. */
const NEW_BTN = 36;

// ─── Set Workout Picker ────────────────────────────────────────────────────────

/** "Set Workout Date" while a workout is under way on the Workout tab. Resolves
 *  true to discard it and set the day, false to leave everything as it is. */
function confirmReplaceStartedWorkout(startedName: string | null, nextLabel: string, notesOnly: boolean): Promise<boolean> {
  const which = startedName ? `'${startedName}'` : "a workout";
  return new Promise(resolve => {
    Alert.alert(
      "Replace today's workout?",
      notesOnly
        ? `You've written notes in ${which} today. Setting today to ${nextLabel} will discard them.`
        : `You've already started ${which} today. Setting today to ${nextLabel} will discard it.`,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Discard and Set", style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

interface SetWorkoutPickerProps {
  visible: boolean;
  program: SavedProgram;
  isDark: boolean;
  /** Resolves true once the day is set, false if the user backed out. */
  onConfirm: (dayIndex: number) => Promise<boolean>;
  // reopenMenu=true when dismissed via back/swipe/backdrop (return to the action
  // menu); false after a confirmed day (exit straight to the programs list).
  onClose: (reopenMenu: boolean) => void;
}

function SetWorkoutPicker({ visible, program, isDark, onConfirm, onClose }: SetWorkoutPickerProps) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const [selected, setSelected] = useState<number | null>(null);

  const ROW_H = 52;
  const OVERHEAD = SHEET_TOP_ROW_H + 90 + 16 + 54 + 12 + sheetFootGap(insets.bottom); // grabber row + header + footer padding + button + gap
  const sheetHeight = Math.min(OVERHEAD + program.cyclePattern.length * ROW_H, screenHeight * 0.82);
  // In state, not a ref's `.current`: read during render, a ref keeps the
  // React Compiler off the whole sheet (hooks/useSheetDrag.ts).
  const [slideY] = useState(() => new Animated.Value(600));
  const [backdropOpacity] = useState(() => new Animated.Value(0));
  // Each opening starts with nothing picked, set as it opens rather than in
  // an effect after.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setSelected(null);
  }

  const dismiss = (reopenMenu: boolean) => {
    Animated.parallel([
      Animated.timing(slideY, { toValue: 800, duration: 220, useNativeDriver: true }),
      Animated.timing(backdropOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => { slideY.setValue(600); backdropOpacity.setValue(0); onClose(reopenMenu); });
  };
  // Held by its handle or header and dragged down, it closes back to the menu.
  const drag = useSheetDrag({ slideY, backdrop: backdropOpacity, onClose: () => dismiss(true) });

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(slideY, { toValue: 0, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 320, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      ]).start();
    }
  }, [visible, slideY, backdropOpacity]);

  // The parent may have to ask first (a workout already under way on the
  // Workout tab) and answers false when the user backs out, which keeps the
  // picker open. The alert shows over this sheet, never mid-dismissal.
  const confirming = useRef(false);
  const handleConfirm = async () => {
    if (selected === null || confirming.current) return;
    confirming.current = true;
    try {
      if (await onConfirm(selected)) dismiss(false);   // confirmed → exit to the programs list, not back to the menu
    } finally {
      confirming.current = false;
    }
  };

  return (
    <Modal visible={visible} animationType="none" transparent onRequestClose={() => dismiss(true)}>
      <View style={styles.swBackdrop}>
        <TouchableWithoutFeedback onPress={() => dismiss(true)}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.swOverlay, { opacity: backdropOpacity }]} />
        </TouchableWithoutFeedback>
        <Animated.View style={[styles.swSheet, sheetSurface(t.bg), { height: sheetHeight, transform: [{ translateY: slideY }] }]}>
          <SheetGlass />
          {/* Drag handle + header share the drag, so both close it on a swipe down */}
          <View {...drag}>
            <View style={styles.swHandleArea}>
              <View style={styles.swHandle} />
            </View>
            {/* Header — back chevron returns to the action menu */}
            <View style={[styles.swHeader, { borderBottomColor: t.sheetLine }]}>
            <TouchableOpacity onPress={() => dismiss(true)} style={styles.swBack} activeOpacity={0.7} accessibilityLabel="Back" accessibilityRole="button">
              <Ionicons name="chevron-back" size={24} color={t.tp} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={[styles.swTitle, { color: t.tp }]}>Which day is it today?</Text>
              <Text style={[styles.swSubtitle, { color: t.ts }]} numberOfLines={2}>
                {`Pick where you are in your '${program.name}' cycle`}
              </Text>
            </View>
          </View>
          </View>
          {/* Day list */}
          <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
            {program.cyclePattern.map((day, index) => {
              const isTraining = day !== "Rest";
              const isSelected = selected === index;
              return (
                <TouchableOpacity key={index} onPress={() => setSelected(index)} activeOpacity={0.7}>
                  {/* A line between the days, the sheet's own (t.sheetLine): t.div
                      vanished on the glass (user request, 2026-12-23: "lines
                      between our options"). */}
                  <View style={[styles.swDayRow, index > 0 && { borderTopWidth: 1, borderTopColor: t.sheetLine }, isSelected && { backgroundColor: ACCT + "18" }]}>
                    <View style={[styles.swDayBadge, { backgroundColor: isSelected ? ACCT : t.div }, isSelected && { shadowColor: ACCT, shadowOffset: { width: 0, height: 0 }, shadowOpacity: glowOpacity(0.8, isDark), shadowRadius: 10 }]}>
                      <Text style={[styles.swDayBadgeText, { color: isSelected ? "#fff" : t.ts }]}>{index + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.swDayName, { color: isTraining ? t.tp : t.ts }]}>{day}</Text>
                      {!isTraining && <Text style={[styles.swRestLabel, { color: t.ts }]}>Rest day</Text>}
                    </View>
                    {isSelected && (
                      <View style={{ width: 36, alignItems: "center" }}>
                        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: ACCT, alignItems: "center", justifyContent: "center", shadowColor: ACCT, shadowOffset: { width: 0, height: 0 }, shadowOpacity: glowOpacity(0.8, isDark), shadowRadius: 10 }}>
                          <Ionicons name="checkmark" size={14} color="#fff" />
                        </View>
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {/* Confirm button */}
          <View style={[styles.swFooter, { paddingBottom: sheetFootGap(insets.bottom) + 12, borderTopColor: t.sheetLine }]}>
            <GlassButton brand pill grow size={PILL_H} onPress={handleConfirm} disabled={selected === null} contentStyle={styles.swConfirmContent}>
              {ink => (
                <>
                  <Ionicons name="calendar-outline" size={16} color={ink} />
                  <Text style={[styles.swConfirmText, { color: ink }]}>
                    {selected !== null ? `Set as Day ${selected + 1}` : "Select a day"}
                  </Text>
                </>
              )}
            </GlassButton>
          </View>
          {/* Closes out to the programs list; the back chevron and a drag
              down return to the program's menu. */}
          <SheetCloseButton onPress={() => dismiss(false)} />
        </Animated.View>
      </View>
    </Modal>
  );
}

// ─── Date Chip ─────────────────────────────────────────────────────────────────

// A program's start / finish date as a pill. The start is quiet (t.div fill); the finish line is the green one. Accent
// green washes out as small text on the light card, so the ink takes the
// deeper green there (see theme.ts).
function DateChip({ icon, label, isDark, accent }: { icon: "calendar" | "flag"; label: string; isDark: boolean; accent?: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = accent ? (isDark ? ACCT : ACCT_DEEP) : t.ts;
  return (
    <View style={[styles.dateChip, { backgroundColor: accent ? `${ACCT}26` : t.div }]}>
      <Ionicons name={icon} size={11} color={ink} />
      <Text style={[styles.dateChipText, { color: ink }]}>{label}</Text>
    </View>
  );
}

// ─── Which time through it ─────────────────────────────────────────────────────

/** Under a program's name, which time through it is ("2nd time"), when it's
 *  been finished before: one finished and started again are two cards of one
 *  name (utils/programCopies.ts). With the name, not the dates, so a collapsed
 *  card still says it, and the dates keep to their line. */
function TimeThrough({ label, isDark }: { label: string | null; isDark: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  if (!label) return null;
  return (
    <View style={styles.timeRow}>
      <Ionicons name="repeat" size={13} color={t.ts} />
      <Text style={[styles.timeText, { color: t.ts }]}>{label}</Text>
    </View>
  );
}

// ─── View Progress ─────────────────────────────────────────────────────────────

/** A card's way to its progress (user request and pick, 2026-11-07): the
 *  Progress tab on this program, at the card's foot. On the running program,
 *  and on any other with a session logged on it. Clear glass (user request,
 *  2026-12-23; the in-card button look, cardButton, below iOS 26), with the
 *  Progress tab's own icon. Glass, so nothing round it fades: its card gives
 *  under a finger rather than dimming, and it comes and goes with Collapse by
 *  its size, out of the card's fading details. */
function ViewProgressButton({ name, isDark, onPress }: { name: string; isDark: boolean; onPress: () => void }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <GlassButton
      clear
      pill
      grow
      size={VIEW_PROGRESS_H}
      contentStyle={styles.viewProgressContent}
      solidStyle={cardButton(t)}
      onPress={onPress}
      accessibilityLabel={`View progress for ${name}`}
    >
      <DrawnIcon drawing={PROGRESS_ICON} size={15} color={t.tp} />
      <Text style={[styles.viewProgressText, { color: t.tp }]}>View Progress</Text>
    </GlassButton>
  );
}

/** The pill as an action on its card, for VoiceOver: a card is one element to
 *  it, so the pill inside can't be reached on its own. */
function viewProgressAction(onViewProgress: (() => void) | undefined) {
  if (!onViewProgress) return {};
  return {
    accessibilityActions: [{ name: "viewProgress", label: "View Progress" }],
    onAccessibilityAction: (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === "viewProgress") onViewProgress();
    },
  };
}

// ─── Active Program Card ───────────────────────────────────────────────────────

interface ActiveProgramCardProps {
  program: SavedProgram;
  /** "2nd time", null the first time through (TimeThrough). */
  time: string | null;
  isDark: boolean;
  onOpenActions: () => void;
  onViewProgress: () => void;
}

const ActiveProgramCard = React.memo(function ActiveProgramCard({ program, time, isDark, onOpenActions, onViewProgress }: ActiveProgramCardProps) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  // A held program is still status "active", so everything here has to key off
  // pausedAt or it reads as running: green bars and an "Active" badge.
  const paused = !!program.pausedAt;
  const accent = paused ? PAUSED_ORANGE : ACCT;
  // Its week bars: the bars' own lighter green (ACCT).
  const bar = paused ? PAUSED_ORANGE : ACCT;
  // Set to start later (utils/programStart.ts): week 0, so no bar filled, and
  // when it starts in place of its week.
  const startsOn = startsLater(program);
  const week = getCurrentWeek(program);
  const finish = programFinishDate(program);
  const finishLabel = finish ? formatStoredDate(finish) : null;

  return (
    <NeuCard dark={isDark} style={styles.activeProgramCard}>
      {/* Gives under a finger, never dims: View Progress on it is glass. */}
      <Pressable
        style={({ pressed }) => pressed && styles.cardPressed}
        onPress={onOpenActions}
        accessibilityLabel={`${time ? `${program.name}, ${time}` : program.name} options`}
        accessibilityRole="button"
        // VoiceOver reads the card as one element, the pill inside it too.
        {...viewProgressAction(onViewProgress)}
      >
        <View style={styles.activeProgramInner}>
          <View style={styles.rowBetween}>
            <View style={styles.nameColumn}>
              {/* The whole name, wrapping, never "…" (user request, 2026-11-06). */}
              <Text style={[styles.activeProgramName, { color: t.tp }]}>
                {program.name}
              </Text>
              <TimeThrough label={time} isDark={isDark} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <ActiveBadge paused={paused} />
              <Ionicons name="ellipsis-horizontal" size={18} color={t.ts} />
            </View>
          </View>

          <View style={styles.progressRow}>
            {Array.from({ length: program.totalWeeks }).map((_, i) => (
              <View key={i} style={[styles.progressSeg, { backgroundColor: i < week ? bar : t.div }, i < week && { shadowColor: bar, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.7, shadowRadius: 4 }]} />
            ))}
          </View>
          <Text style={[styles.weekLabel, { color: t.ts }]}>
            {startsOn ? startsLabel(startsOn) : paused ? `Paused on week ${week} of ${program.totalWeeks}` : `Week ${week} of ${program.totalWeeks}`}
          </Text>

          <View style={styles.dateChipRow}>
            <DateChip icon="calendar" label={`${startsOn ? "Starts" : "Started"} ${runStartDate(program)}`} isDark={isDark} />
            {/* The other end of the timeline. Moves out when a day is pushed and
                back when a rest day is spent, which is the only place that trade
                is visible. Not shown while held — a hold has no finish date until
                it's resumed. */}
            {!paused && finishLabel && (
              <DateChip icon="flag" label={`Finishes ${finishLabel}`} isDark={isDark} accent />
            )}
          </View>

          <View style={styles.cycleGrid}>
            {program.cyclePattern.map((day, i) => {
              const isTraining = day !== "Rest";
              return (
                <View
                  key={i}
                  style={[
                    styles.cycleChip,
                    { backgroundColor: isTraining ? accent + "22" : t.div },
                    isTraining && { borderColor: accent, borderWidth: 1 },
                  ]}
                >
                  <Text style={[styles.cycleChipText, { color: isTraining ? t.tp : t.ts }]}>
                    {day}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Always here on the running program, sessions logged or not. */}
          <ViewProgressButton name={program.name} isDark={isDark} onPress={onViewProgress} />
        </View>
      </Pressable>
    </NeuCard>
  );
});

// ─── Program Card ──────────────────────────────────────────────────────────────

interface ProgramCardProps {
  program: SavedProgram;
  /** "2nd time", null the first time through (TimeThrough). */
  time: string | null;
  isDark: boolean;
  /** Hide everything below the header row. The header itself stays mounted. */
  collapsed?: boolean;
  onOpenActions: () => void;
  /** Given when it has sessions logged on it: View Progress at its foot. */
  onViewProgress?: () => void;
}

// Collapsing does NOT swap in a different component. The header row (name,
// status badge, ellipsis) stays mounted either way, so it physically cannot
// shift position — only the detail beneath it is added and removed. An earlier
// version rendered a separate compact card, and its slightly different paddings
// and gaps made everything jump on every toggle.
const ProgramCard = React.memo(function ProgramCard({ program, time, isDark, collapsed, onOpenActions, onViewProgress }: ProgramCardProps) {
  const t = isDark ? APP_DARK : APP_LIGHT;

  const computedWeek = getCurrentWeek(program);
  const filledWeeks = program.status === "completed" ? program.currentWeek : computedWeek;
  // Shared with the archive's cards (utils/programStatus.ts), so a program
  // reads the same on both sides of an archive.
  const { color: statusColor, label: statusLabel, done: statusDone } = programStatus(program, t.ts);
  // Its week bars: the bars' own lighter green where the status is green.
  const barColor = statusColor === ACCT ? ACCT : statusColor;
  const weekText =
    program.status === "completed" ? `Completed ${program.currentWeek} of ${program.totalWeeks} weeks` :
    program.status === "created"   ? `${program.totalWeeks} weeks planned` :
    `Week ${computedWeek} of ${program.totalWeeks}`;
  const dateLabel = program.status === "created" ? "Created" : "Started";
  // One set to start later and let go before it began keeps that day as its
  // start (utils/programLifecycle.ts unbegun): no "Created" date to come.
  const startYMDShown = runStartYMD(program);
  const dateShown = !(program.status === "created" && startYMDShown && startYMDShown > todayYMD());

  return (
    <NeuCard dark={isDark} style={styles.programCard}>
      {/* Gives under a finger, never dims: View Progress on it is glass. */}
      <Pressable
        style={({ pressed }) => pressed && styles.cardPressed}
        onPress={onOpenActions}
        accessibilityLabel={`${time ? `${program.name}, ${time}` : program.name} options`}
        accessibilityRole="button"
        {...viewProgressAction(collapsed ? undefined : onViewProgress)}
      >
        <Reanimated.View style={styles.programCardInner} layout={CARD_LAYOUT}>
          <View style={styles.rowBetween}>
            <View style={styles.nameColumn}>
              <Text style={[styles.programName, { color: t.tp }]}>{program.name}</Text>
              <TimeThrough label={time} isDark={isDark} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={[styles.statusBadge, { backgroundColor: isDark ? `${statusColor}22` : `${statusColor}18` }]}>
                {/* In the header row, so a collapsed card still shows it. */}
                {statusDone && <Image source={PROGRAM_DONE_ICON} style={styles.statusDoneIcon} contentFit="contain" />}
                <Text style={[styles.statusBadgeText, { color: statusColor }]}>{statusLabel}</Text>
              </View>
              <Ionicons name="ellipsis-horizontal" size={18} color={t.ts} />
            </View>
          </View>

          {!collapsed && (
          <Reanimated.View
            entering={FadeIn.duration(160)}
            exiting={FadeOut.duration(110)}
            style={styles.programCardDetail}
          >
          <View style={styles.progressRow}>
            {Array.from({ length: program.totalWeeks }).map((_, i) => (
              <View key={i} style={[styles.progressSeg, { backgroundColor: i < filledWeeks ? barColor : t.div }, i < filledWeeks && { shadowColor: barColor, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.7, shadowRadius: 4 }]} />
            ))}
          </View>
          <Text style={[styles.weekLabel, { color: t.ts }]}>{weekText}</Text>
          <View style={styles.dateChipRow}>
            {dateShown ? <DateChip icon="calendar" label={`${dateLabel} ${runStartDate(program)}`} isDark={isDark} /> : null}
            {program.status === "completed" && program.completedDate && (
              <DateChip icon="flag" label={`Completed ${program.completedDate}`} isDark={isDark} accent />
            )}
          </View>
          <View style={styles.cycleGrid}>
            {program.cyclePattern.map((day, i) => {
              const isTraining = day !== "Rest";
              return (
                <View
                  key={i}
                  style={[
                    styles.cycleChip,
                    { backgroundColor: isTraining ? statusColor + "22" : t.div },
                    isTraining && { borderColor: statusColor, borderWidth: 1 },
                  ]}
                >
                  <Text style={[styles.cycleChipText, { color: isTraining ? t.tp : t.ts }]}>
                    {day}
                  </Text>
                </View>
              );
            })}
          </View>
          </Reanimated.View>
          )}
          {/* Beside the details, not in them: they fade, and glass can't. It
              grows in and shrinks away with them. */}
          {!collapsed && onViewProgress ? (
            <Reanimated.View entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(110)}>
              <ViewProgressButton name={program.name} isDark={isDark} onPress={onViewProgress} />
            </Reanimated.View>
          ) : null}
        </Reanimated.View>
      </Pressable>
    </NeuCard>
  );
});

// ─── Program Actions Sheet ──────────────────────────────────────────────────────
// Bottom-sheet popup opened by tapping a program card. Shows the status-appropriate
// actions (Set Workout / Summary / Edit / Mark Complete / Duplicate / Make Inactive
// for the active program; Make Active / Summary / Edit / Duplicate / Delete
// otherwise). Replaces the old inline dropdown so tapping a card no longer expands it.

interface ProgramAction {
  key: string;
  label: string;
  /** An Ionicons name, or a render for one of the app's own SVG icons. */
  icon: React.ComponentProps<typeof Ionicons>["name"] | ((color: string) => React.ReactNode);
  onPress: () => void;
  primary?: boolean;      // filled accent button
  destructive?: boolean;  // red icon + text
  tint?: string;          // custom icon/text colour
  /** Opens a next step of this sheet instead of closing it (Send for Review's
   *  who to send it to, Program Summary's days): a sheet's interactions are
   *  steps of one sheet. */
  step?: ActionStep;
}

/** `start`: when it starts, Make Active Program's next step and Change Start
 *  Date's (components/ProgramStartStep.tsx). */
type ActionStep = "send" | "summary" | "start";

/** The fade a step comes in with, once the sheet has moved on from its first,
 *  and when the glass of the green buttons on it comes on: after that, since
 *  glass can't be faded (components/GlassButton.tsx GlassWaits). */
const STEP_FADE_MS = 220;
const STEP_FADE = FadeIn.duration(STEP_FADE_MS);
const GLASS_AFTER_FADE_MS = STEP_FADE_MS + 100;
/** Program Summary's foot: Open in Builder and the room above it. */
const SUMMARY_FOOT_GAP = 12;

/** The sheet's steps, under its title, at the height of the step on show,
 *  moving to the next step's height on the UI thread rather than snapping to
 *  it (user report, 2026-11-12: Program Summary jumped straight to its height),
 *  at the pace every sheet's does (components/SheetSteps.tsx).
 *
 *  As ExpandReveal does: the step is absolute inside, so its own height is
 *  measured, and the box tweens to it. The first height of an open is taken
 *  as it is, so the sheet slides up already its size. Mounted with the sheet's
 *  program, so every open starts unmeasured. Not clipped: while it grows,
 *  the step shows down to the sheet's foot, which the sheet's own clip ends,
 *  as a sheet growing reads. A step too tall for the screen caps its own
 *  scroll (the sheet's `bodyMax`), since an absolute step can't shrink. */
function StepBody({ children }: { children: React.ReactNode }) {
  const height = useSharedValue(0);
  const measured = useRef(false);
  const boxStyle = useAnimatedStyle(() => ({ height: height.value }));
  // `.set()`, not `.value =`: the React Compiler's lint takes a write to a
  // hook's value for a mutation.
  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (!measured.current) {
      measured.current = true;
      height.set(h);
      return;
    }
    height.set(withTiming(h, { duration: STEP_GLIDE_MS, easing: STEP_GLIDE_EASING }));
  };
  return (
    <Reanimated.View style={boxStyle}>
      <View style={styles.stepContent} onLayout={onLayout}>
        <GlassWaits.Provider value={GLASS_AFTER_FADE_MS}>{children}</GlassWaits.Provider>
      </View>
    </Reanimated.View>
  );
}

function ProgramActionsSheet({ visible, program, actions, isDark, onClose, sendTargets, onSend, history, onStart }: {
  visible: boolean;
  program: SavedProgram | null;
  actions: ProgramAction[];
  isDark: boolean;
  onClose: () => void;
  /** Who Send for Review offers: my trainers, and the groups I can ask in. */
  sendTargets: ReviewTargets;
  /** Send for Review's pick, run once the sheet has gone. */
  onSend: (program: SavedProgram, to: ReviewTo) => void;
  /** What's logged: a workout today keeps a program from starting today. */
  history: readonly CompletedWorkout[];
  /** The start picked (Make Active Program, Change Start Date), run once the
   *  sheet has gone. */
  onStart: (program: SavedProgram, ymd: string) => void;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const offline = useOffline();
  // In state, not a ref's `.current`: read during render, a ref keeps the
  // React Compiler off the whole sheet (hooks/useSheetDrag.ts).
  const [slideY] = useState(() => new Animated.Value(600));
  const [backdropOpacity] = useState(() => new Animated.Value(0));
  // The actions, or a second step: Send for Review's who it goes to, or
  // Program Summary's days. Back to the actions as the sheet goes, so it
  // opens on them next time.
  const [step, setStep] = useState<"actions" | ActionStep>("actions");
  // Moved off the step it opened on: steps fade in from then on, and the
  // first one shows at once, as the sheet slides up.
  const [moved, setMoved] = useState(false);
  const goTo = (next: "actions" | ActionStep) => { setMoved(true); setStep(next); };
  // The tallest a step can be: the screen, less the gap the sheet keeps under
  // the status bar, its title and its foot. The title is measured; until then
  // a one-line title's height.
  const { height: screenH } = useWindowDimensions();
  const [headH, setHeadH] = useState(SHEET_TOP_ROW_H + 50);
  const footPad = sheetFootGap(insets.bottom) + 16;
  const bodyMax = screenH - (insets.top + SHEET_TOP_GAP) - headH - footPad;

  // Close animates out; `after` (an action) runs once the sheet is gone so any
  // navigation / alert / follow-up sheet appears cleanly.
  const close = (after?: () => void) => {
    Animated.parallel([
      Animated.timing(slideY, { toValue: 800, duration: 220, useNativeDriver: true }),
      Animated.timing(backdropOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => { slideY.setValue(600); backdropOpacity.setValue(0); setStep("actions"); setMoved(false); onClose(); after?.(); });
  };
  // Held by its handle or title and dragged down, it closes.
  const drag = useSheetDrag({ slideY, backdrop: backdropOpacity, onClose: () => close() });

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(slideY, { toValue: 0, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 320, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      ]).start();
    }
  }, [visible, slideY, backdropOpacity]);

  if (!program) return null;

  // A pick sends once the sheet has gone, so the result's alert comes up over
  // the page; offline, it says so and stays (CLAUDE.md, needsConnection by hand).
  const pick = (to: ReviewTo) => {
    if (offline) { alertOffline(); return; }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    close(() => onSend(program, to));
  };
  const sending = step === "send";
  const summing = step === "summary";
  const starting = step === "start";
  // Program Summary's Open in Builder is the sheet's own Edit Program, so it
  // shows where Edit does (not on a finished program) and does what it does.
  const editAction = actions.find(a => a.key === "edit");
  const fadeIn = moved ? STEP_FADE : undefined;

  return (
    <Modal visible={visible} animationType="none" transparent onRequestClose={() => (step !== "actions" ? goTo("actions") : close())}>
      {/* Never past the status bar: a long list of trainers and groups, or of
          a program's days, stops at `bodyMax` and scrolls inside the sheet, as
          a SimpleSheet's does. */}
      <View style={[styles.swBackdrop, { paddingTop: insets.top + SHEET_TOP_GAP }]}>
        <TouchableWithoutFeedback onPress={() => close()}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.swOverlay, { opacity: backdropOpacity }]} />
        </TouchableWithoutFeedback>
        <Animated.View style={[styles.paSheet, sheetSurface(t.bg), { paddingBottom: footPad, transform: [{ translateY: slideY }] }]}>
          <SheetGlass />
          <View
            {...drag}
            onLayout={e => { const h = e.nativeEvent.layout.height; if (h !== headH) setHeadH(h); }}
          >
            <View style={styles.swHandleArea}>
              <View style={styles.swHandle} />
            </View>
            {/* Its plain × that sat on this row is the glass X above now
                (SheetCloseButton, as every pop-up's). Program Summary keeps
                the program's name, so the title stays put as the sheet grows. */}
            <View style={[styles.paHeader, { borderBottomColor: t.div }]}>
              <Text style={[styles.paTitle, { color: t.tp }]}>{sending ? "Send for Review" : program.name}</Text>
            </View>
          </View>
          <StepBody>
          {starting ? (
            // Scrolling past `bodyMax`, as the other steps do: the calendar
            // makes it tall on a small phone.
            <ScrollView
              key="start"
              style={[styles.paScroll, { maxHeight: bodyMax }]}
              contentContainerStyle={styles.startStep}
              alwaysBounceVertical={false}
              showsVerticalScrollIndicator={false}
            >
              <ProgramStartStep
                programName={program.name}
                today={todayYMD()}
                history={history}
                current={startsLater(program)}
                onPick={ymd => close(() => onStart(program, ymd))}
                onCancel={() => goTo("actions")}
              />
            </ScrollView>
          ) : summing ? (
            <>
              {/* Every day and its exercises' names, the Workout Summary the
                  archive and a sent program open (components/ProgramSummarySheet.tsx),
                  as tall as the days until the sheet reaches the top, then
                  scrolling above the foot. */}
              <Reanimated.View key="summary" entering={fadeIn}>
                <ScrollView
                  style={[styles.paScroll, { maxHeight: bodyMax - (editAction ? SUMMARY_FOOT_GAP + PILL_H_SM : 0) }]}
                  alwaysBounceVertical={false}
                  showsVerticalScrollIndicator={false}
                >
                  <Text style={[styles.summaryLine, { color: t.ts }]}>{programSummaryLine(program)}</Text>
                  <ProgramSummaryDays snapshot={program} isDark={isDark} style={styles.summaryDays} />
                </ScrollView>
              </Reanimated.View>
              {/* Bottom right, as on a program someone sent (components/
                  ProgramActionFabs.tsx). Out of the fade: glass can't be
                  faded. It comes into view as the sheet reaches its height. */}
              {editAction ? (
                <View style={styles.summaryFoot}>
                  <OpenInBuilderPill isDark={isDark} onPress={() => close(editAction.onPress)} />
                </View>
              ) : null}
            </>
          ) : sending ? (
            <Reanimated.View key="send" entering={fadeIn}>
            <ScrollView
              style={[styles.paScroll, { maxHeight: bodyMax }]}
              // Room under the last row before the sheet's foot.
              contentContainerStyle={styles.paScrollBody}
              alwaysBounceVertical={false}
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.sendHint, { color: t.ts }]}>
                {`Who should look at "${program.name}"? They'll send it back with their changes.`}
              </Text>
              {offline ? (
                <Text style={[styles.sendHint, { color: t.ts }]}>{"You're offline. Sending needs a connection."}</Text>
              ) : null}
              {sendTargets.trainers.length > 0 ? (
                <>
                  <Text style={[styles.sendSection, { color: t.ts }]}>YOUR TRAINERS</Text>
                  <View style={[styles.sendCard, offline && styles.sendOffline]}>
                    {sendTargets.trainers.map((tr, i) => (
                      <PersonRow
                        key={tr.id}
                        person={tr}
                        first={i === 0}
                        onSheet
                        tags={[]}
                        end={<Ionicons name="chevron-forward" size={16} color={t.ts} />}
                        onPress={() => pick({ kind: "trainer", trainer: tr })}
                        accessibilityLabel={`Send ${program.name} to ${tr.name} for review`}
                      />
                    ))}
                  </View>
                </>
              ) : null}
              {sendTargets.groups.length > 0 ? (
                <>
                  <Text style={[styles.sendSection, { color: t.ts }]}>GROUPS</Text>
                  <Text style={[styles.sendSectionHint, { color: t.ts }]}>{"Its trainers pick it up, and it shows on the group's Programs page."}</Text>
                  <View style={[styles.sendCard, offline && styles.sendOffline]}>
                    {sendTargets.groups.map((g, i) => (
                      <PersonRow
                        key={g.id}
                        person={{ id: g.id, name: g.name }}
                        // The card fades while offline, so the circle's glass goes.
                        leading={<GroupAvatar uri={g.photoUri} size={PERSON_AVATAR} isDark={isDark} colorKey={g.id} flat={offline} />}
                        leadingGlass
                        first={i === 0}
                        onSheet
                        tags={[]}
                        end={<Ionicons name="chevron-forward" size={16} color={t.ts} />}
                        onPress={() => pick({ kind: "group", group: g })}
                        accessibilityLabel={`Send ${program.name} to the trainers in ${g.name} for review`}
                      />
                    ))}
                  </View>
                </>
              ) : null}
            </ScrollView>
            </Reanimated.View>
          ) : (
            <Reanimated.View key="actions" entering={fadeIn} style={styles.paList}>
              {actions.map((a) => (
                <SheetPill
                  key={a.key}
                  label={a.label}
                  variant={a.primary ? "primary" : a.destructive ? "danger" : "default"}
                  tint={a.tint}
                  icon={c => typeof a.icon === "function" ? a.icon(c) : <Ionicons name={a.icon} size={16} color={c} />}
                  onPress={() => (a.step ? goTo(a.step) : close(a.onPress))}
                />
              ))}
            </Reanimated.View>
          )}
          </StepBody>
          {/* The step after the actions faces its way back to them. */}
          {step !== "actions" ? <SheetBackButton onPress={() => goTo("actions")} /> : null}
          <SheetCloseButton onPress={() => close()} />
        </Animated.View>
      </View>
    </Modal>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

/** The gap between the + and the menu it opens, which hangs under it. */
const PLUS_MENU_GAP = 8;

/** The + beside All Programs and the menu it opens: Create New Program and
 *  Search Programs (user request, 2026-12-23: "like the plus button on the
 *  workout page"; it was a + New pill, then a round + straight to the
 *  builder). The menu hangs under it, its right edge the button's, over the
 *  cards, growing from its corner and shrinking back into the + (GlassMenu).
 *  The layer that shuts it is the +'s own child, a screen out every way, as
 *  the Workout tab's is (components/WorkoutPlusMenu.tsx). While searching the
 *  + is a ✕ that shuts the search. */
function ProgramsPlusMenu({ open, onOpenChange, searching, onCreate, onSearch, onCloseSearch }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  searching: boolean;
  onCreate: () => void;
  onSearch: () => void;
  onCloseSearch: () => void;
}) {
  const { width: winW, height: winH } = useWindowDimensions();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const shut = () => onOpenChange(false);
  const options: MenuOption[] = [
    { key: "new", label: "Create New Program", onPress: onCreate },
    { key: "search", label: "Search Programs", onPress: onSearch },
  ];
  return (
    <View style={styles.plusAnchor} collapsable={false} accessibilityViewIsModal={open}>
      {open && (
        <Pressable
          style={{ position: "absolute", top: -winH, bottom: -winH, left: -winW, right: -winW }}
          onPress={shut}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
        />
      )}
      {/* The page's width, less its sides, so the menu is as wide as its words. */}
      <View pointerEvents="box-none" style={[styles.plusRoom, { width: winW - 40 }]}>
        <GlassMenu open={open} options={options} onClose={shut} style={styles.plusPanel} into={PLUS_MENU_INTO} />
      </View>
      <GlassButton
        size={NEW_BTN}
        onPress={() => (searching ? onCloseSearch() : onOpenChange(!open))}
        solidStyle={PILL_SHADOW}
        accessibilityLabel={searching ? "Close search" : "Program menu"}
        accessibilityState={searching ? undefined : { expanded: open }}
      >
        <Ionicons name={searching ? "close" : "add"} size={20} color={t.tp} />
      </GlassButton>
    </View>
  );
}

/** Where the menu shrinks to as it's shut, from its top right corner: the
 *  middle of the +, over it. */
const PLUS_MENU_INTO = { x: -NEW_BTN / 2, y: -(PLUS_MENU_GAP + NEW_BTN / 2) };

export default function ProgramsScreen() {
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const router = useRouter();
  const holdProgressReturn = useHoldProgressReturn();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { isRunning, isPaused, replaceWorkout } = useWorkoutTimer();
  const { accountType } = useAccountType();
  const { userId } = useAuth();
  // Who a program can go to for review from here (user request, 2026-11-06: a
  // fast way to send one to your trainer or a group's trainers without going
  // to the Trainer tab).
  const [sendTargets, setSendTargets] = useState<ReviewTargets>({ trainers: [], groups: [] });

  const [programs, setPrograms] = useState<SavedProgram[]>([]);
  // The sessions logged, read with the programs: which cards offer View
  // Progress. The actions read their own fresh copy when they need one.
  const [history, setHistory] = useState<CompletedWorkout[]>([]);
  const withSessions = useMemo(() => programIdsWithSessions(programs, history), [programs, history]);
  /** Which time through each program is, by its id (TimeThrough). */
  const times = useMemo(
    () => new Map(programs.map(p => [p.id, timeLabel(timeThrough(p, programs, userId ?? null))])),
    [programs, userId],
  );
  const [setWorkoutOpen, setSetWorkoutOpen] = useState(false);
  const [actionsProgram, setActionsProgram] = useState<SavedProgram | null>(null);
  // Transient, like the trainer hub's collapsible sections — not persisted.
  const [collapsedAll, setCollapsedAll] = useState(false);

  const toggleCollapsed = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCollapsedAll(v => !v);
  }, []);
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const scrollRef = useRef<KeyboardAwareScrollViewRef | null>(null);
  // The + beside All Programs: its menu, and the search it opens.
  const [plusOpen, setPlusOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<TextInputInstance>(null);
  // Shutting clears it and takes the keyboard down, so reopening shows no
  // stale filter (the Journal's Programs page's way).
  const closeSearch = useCallback(() => {
    setQuery("");
    Keyboard.dismiss();
    setSearchOpen(false);
  }, []);
  const openSearch = useCallback(() => {
    setSearchOpen(true);
    searchRef.current?.focus();
  }, []);
  // Asked before anything is dismissed: once the keyboard drops, nothing is
  // focused any more.
  const onKeyboardDown = useCallback(() => {
    if (searchRef.current?.isFocused() && !query.trim()) closeSearch();
    else Keyboard.dismiss();
  }, [closeSearch, query]);
  const cardOffsets = useRef<Record<string, number>>({});
  const focusHandled = useRef<string | null>(null);

  const todayFormatted = () => formatStoredDate(new Date());

  // A change to the programs, drawn at once from the list the page holds, then
  // made to them as they're stored now, in its turn with every other change to
  // them (utils/storage.ts inTurn): written as the page held them, a change
  // made since it read them (a workout ending the program, a group's program
  // joined, the other phone's backup) was written away. One that can't be
  // saved is taken back off the page and said so. The list as saved, or null.
  const changePrograms = async (change: (list: SavedProgram[]) => SavedProgram[]): Promise<SavedProgram[] | null> => {
    const before = programs;
    setPrograms(change(before));
    try {
      const saved = await inTurn(async () => {
        const next = change(await readList<SavedProgram>(PROGRAMS_KEY));
        await writeList(PROGRAMS_KEY, next);
        return next;
      });
      setPrograms(saved);
      scheduleCloudPush();
      return saved;
    } catch (e) {
      if (__DEV__) console.warn("[avenas]", "changePrograms", PROGRAMS_KEY, e);
      setPrograms(before);
      sayNotSaved("that change");
      return null;
    }
  };

  // Asks first when another program, or a custom workout under way, goes for
  // it (utils/makeActive.ts, shared with joining a program on a group's board).
  const handleMakeActive = async (program: SavedProgram, startYMD: string) => {
    const go = await askToMakeActive(programs, program, startYMD);
    if (!go) return;
    try {
      await makeActive(programs, program.id, startYMD, go, replaceWorkout, setPrograms);
    } catch (e) {
      if (__DEV__) console.warn("[avenas]", "makeActive", PROGRAMS_KEY, e);
      sayNotSaved("that change");
    }
  };

  // Change Start Date: the active program, before the day it was set to start,
  // moved to another (utils/programStart.ts withStartDate).
  const changeStart = async (program: SavedProgram, startYMD: string) => {
    await changePrograms(list => list.map(p => (p.id === program.id ? normalizeDriftDates(withStartDate(p, startYMD)) : p)));
  };

  // The start step's pick: the active program's is Change Start Date, any
  // other's Make Active Program.
  const handleStart = (program: SavedProgram, startYMD: string) => {
    if (program.status === "active") void changeStart(program, startYMD);
    else void handleMakeActive(program, startYMD);
  };

  // Deactivate the active program without completing it: shelved ("paused";
  // "created" only when nothing was logged in its first week, as if it never
  // started) so no program is active.
  //
  // Clears any hold: "inactive" and "on hold" are different states, and a
  // program can't be both. Once it's out of the active slot the hold is
  // meaningless, and activating it later must give a clean run.
  const handleMakeInactive = async (program: SavedProgram) => {
    const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
    const before = programs;
    const updated = await changePrograms(list => deactivateProgram(list, program.id, Array.isArray(history) ? history : []));
    if (!updated) return;
    // A day picked for today belonged to the run that just stopped. Left
    // behind, Home's Today's Workout card kept offering it (Home resolves a pick
    // with or without an active program) while the Workout tab said No Active
    // Program. A custom workout's stays (dropRunPick).
    void dropRunPick();
    void tellBoardsOfSwitch(before, updated);
  };

  // Put the active program on hold. Unlike Make Inactive it keeps the active
  // slot — nothing is scheduled and the week counter stops until it's resumed.
  const handlePauseProgram = async (program: SavedProgram) => {
    // From the day the Workout tab is on, which before 3am can still be
    // yesterday (getEffectiveToday), as Set Workout Date does. Held from the
    // calendar day, last night's unfinished workout stayed up after pausing,
    // and a Move to Tomorrow then put it inside the hold, where it vanished.
    const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
    const logged = Array.isArray(history) ? history : [];
    // From the day after, once today's workout is logged (holdStartsOn).
    const today = getEffectiveToday(program, logged);
    if (!await changePrograms(list => pauseProgram(list, program.id, today, logged))) return;
    // A change-day override belongs to a running program; it would resurface a
    // workout on the day the hold starts. A custom workout's stays (dropRunPick).
    void dropRunPick();
    Alert.alert(
      "Program Paused",
      `"${program.name}" is on hold. No workouts are scheduled and the weeks stop counting until you resume.`,
    );
  };

  // The prompt, the day maths and the write all live in resumeWithPrompt, so
  // this and the Workout tab's paused screen can't offer different behaviour.
  const handleResumeProgram = async (program: SavedProgram) => {
    const updated = await resumeWithPrompt(program.id);
    if (updated) setPrograms(updated);
  };

  const handleCompleteProgram = () => {
    if (!activeProgram) return;
    const weeksRemaining = activeProgram.totalWeeks - getCurrentWeek(activeProgram);
    const message = weeksRemaining > 0
      ? `Are you sure you want to mark this program as complete? You still have ${weeksRemaining} week${weeksRemaining === 1 ? "" : "s"} remaining.`
      : "Are you sure you want to mark this program as complete?";
    Alert.alert("Mark as Complete", message, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Complete",
        style: "destructive",
        onPress: async () => {
          const completedOn = todayFormatted();
          let weekReached = 0;
          const updated = await changePrograms(list => {
            const done = completeProgram(list, activeProgram.id, completedOn);
            weekReached = done.weekReached;
            return done.programs;
          });
          if (!updated) return;
          // Today's pick goes with the run, as with Make Inactive.
          void dropRunPick();
          // Only an achievement if it ran its full length (checked inside).
          void awardProgramAchievement(activeProgram, weekReached);
        },
      },
    ]);
  };

  const handleDuplicateProgram = async (program: SavedProgram) => {
    const todayStr = todayFormatted();
    const copy: SavedProgram = {
      ...program,
      id: newLocalProgramId(),
      status: "created",
      currentWeek: 0,
      startDate: todayStr,
      cycleOffset: undefined,
      completedDate: undefined,
      archivedAt: undefined,
      // A copy is a brand-new program; the original's hold doesn't come with it,
      // and neither do the days the user rested, pushed or spent during it —
      // those are dated before this copy exists and would all count as drift.
      pausedAt: undefined,
      holds: undefined,
      skippedDates: undefined,
      pushedDates: undefined,
      pulledDates: undefined,
      // Your own copy to change: a trainer's update of the original must not
      // land on it (copyToUpdate matches copies by their origin).
      shareOrigin: undefined,
      // The original's earlier runs are its own history, not the copy's.
      runs: undefined,
      cycles: undefined,
    };
    if (!await changePrograms(list => [...list, copy])) return;
    Alert.alert("Program Duplicated", `"${program.name}" has been duplicated. Find it in your program list to start or edit.`);
  };

  // Remove offers Archive beside Delete (utils/archiveChoice.ts), the same
  // choice a trainer gets on their program cards. Archive keeps the program
  // (and its status) and takes it off this list until it's restored from the
  // archive button in the header; Delete is for good.
  const handleRemoveProgram = (program: SavedProgram) => {
    askArchiveOrDelete({
      title: "Remove Program",
      body: `Archive "${program.name}" to take it off your list until you restore it, or delete it for good. Deleting can't be undone.`,
      onArchive: async () => {
        await changePrograms(list => archiveProgram(list, program.id));
      },
      onDelete: async () => {
        // Its sessions keep its name, to say whose they were (utils/programDelete.ts).
        await keepDeletedProgramName(program);
        // Recorded before it goes, so the delete reaches the account's other
        // phone and no merge brings it back (utils/syncLocal.ts).
        await noteDeleted("programs", [program]);
        if (!await changePrograms(list => list.filter(p => p.id !== program.id))) {
          // Not deleted: nothing for the other phone to drop.
          await forgetDeleted("programs", [program]);
          return;
        }
        // Whoever sent it hears I deleted it, and its card on the From page
        // stops pointing at a copy that's gone.
        await tellSendersDeleted(program);
        // A group doing it stops counting me (utils/boardPresence.ts).
        void leaveBoardsOf(program);
      },
    });
  };

  const handleSetWorkoutDay = async (targetDayIndex: number): Promise<boolean> => {
    if (!activeProgram) return false;
    const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
    // The day the Workout tab is ON, not the calendar day: before 3am it can
    // still be yesterday (getEffectiveToday), and "today is Push" has to land on
    // the day the user is looking at, or the tab shows the day before the one
    // they picked.
    const sessions = Array.isArray(history) ? history : [];
    const today = getEffectiveToday(activeProgram, sessions);
    // A reset from today of every move, then today solved onto the day picked,
    // every day before it read as it was (utils/programLifecycle.ts setWorkoutDay).
    const realigned = setWorkoutDay(activeProgram, targetDayIndex, today);
    if (!realigned) return false;

    // A workout already under way on the Workout tab (the timer started, or
    // anything typed or ticked) is one that tab deliberately never swaps out
    // underneath the user, so without this the new day was written and the tab
    // kept showing the old one: typically a day picked with Change Workout Day
    // and then started. Ask, and discard it only on a yes. No need when it's
    // already the day being set. A session only SHAPED before starting
    // (`planned`: reordered, swapped, sets added) isn't under way: the tab lets
    // it go by itself once today schedules another day (utils/heldSession.ts),
    // unless a note is typed on one of its exercises, which is asked about the
    // same way (utils/unfinishedSession.ts somethingToLose).
    // Through loadDraft: a workout being finished isn't under way, and its
    // Replace would take the draft that's saving it (WorkoutDraft.finishing).
    const draft = await loadDraft().catch(() => null);
    const started = draft?.date === today && somethingToLose(!draft.planned, draft.log) ? draft.workoutInfo : null;
    const underWay = isRunning || isPaused || started !== null;
    const alreadyOnIt = !!started && started.programId === activeProgram.id && started.dayId === dayIdAt(activeProgram, targetDayIndex);
    const replaceStarted = underWay && !alreadyOnIt;
    if (replaceStarted) {
      const targetName = activeProgram.cyclePattern[targetDayIndex];
      const ok = await confirmReplaceStartedWorkout(
        started?.name ?? null,
        !targetName || targetName === "Rest" ? "a rest day" : `'${targetName}'`,
        !isRunning && !isPaused && !!draft?.planned,
      );
      if (!ok) return false;
    }

    // Set on the program as it's stored now, worked out again from it.
    const saved = await changePrograms(list => list.map(p => (p.id === activeProgram.id ? setWorkoutDay(p, targetDayIndex, today) ?? p : p)));
    if (!saved) return false;
    // Picking today's workout by hand is the most explicit statement there is
    // about what today should be, so a leftover same-day override has to go —
    // otherwise the Workout tab keeps honouring it (a stale "Rest", say) while
    // Home's week strip reads the re-aligned cycle, and the two disagree.
    // Awaited: the discard below makes the Workout tab re-read storage at once.
    await AsyncStorage.removeItem(WORKOUT_DAY_OVERRIDE_KEY).catch(() => {});
    // Clears the timer and the draft and tells the (still mounted) Workout tab
    // to let the session go and reload, which now resolves the day just set: a
    // replace, not the workout bar's discard, which keeps a custom workout's
    // exercises.
    if (replaceStarted) replaceWorkout();
    return true;
  };

  // Honor ?focus=<programId>: expand and scroll that program into view once after
  // the cards have laid out. We track the last handled focus value in a ref so we
  // don't re-scroll on every render or when the user manually scrolls away.
  useEffect(() => {
    if (!focus || typeof focus !== "string") return;
    if (focusHandled.current === focus) return;
    if (programs.length === 0) return;
    const target = programs.find(p => p.id === focus);
    if (!target) return;
    // An archived program has no card here to scroll to: the View buttons
    // that link here (an accepted program, a trainer's changes applied) would
    // land on a list without it. Open the archive, where it is, instead.
    if (target.archivedAt) {
      focusHandled.current = focus;
      router.navigate({ pathname: "/program-archive", params: { scope: "programs" } });
      return;
    }

    let cancelled = false;
    const tryScroll = (attempt: number) => {
      if (cancelled) return;
      const y = cardOffsets.current[focus];
      if (typeof y === "number") {
        // Leave room for: safe-area top + back button (40) + gradient blur fade
        // + a generous breathing gap so the program title isn't hugging the chrome.
        const target = Math.max(0, y - (insets.top + 110));
        scrollRef.current?.scrollTo({ y: target, animated: true });
        focusHandled.current = focus;
        return;
      }
      if (attempt < 10) setTimeout(() => tryScroll(attempt + 1), 60);
    };
    const t = setTimeout(() => tryScroll(0), 80);
    return () => { cancelled = true; clearTimeout(t); };
  }, [focus, programs, insets.top, router]);

  // The page's actions are made to the programs as stored (changePrograms),
  // and what it offers them from is the latest: read on focus, and again when
  // the account's other phone's changes merge in while it's open.
  const loadPrograms = useCallback(() => {
    void (async () => {
      // A run that ended by itself since the app last came to the front (its
      // last day went by with the app still open past midnight) ends before its
      // actions are offered: Set Workout Date on it left the Workout tab empty
      // (utils/programFinish.ts; found by the solo flows, 2026-11-16).
      await completeIfFinished();
      try {
        const raw = await AsyncStorage.getItem(PROGRAMS_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        setPrograms(Array.isArray(parsed) ? (parsed as SavedProgram[]) : []);
      } catch {
        setPrograms([]);
      }
      const h = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
      setHistory(Array.isArray(h) ? h : []);
    })();
  }, []);
  useSyncedDataReload(loadPrograms);

  // Who Send for Review offers: the Trainer tab's saved copy of my trainers and
  // groups (kept current by the tab and the prefetch after launch), so it's
  // there at once; the tab's own load only when this phone has never saved
  // one. With no trainer listed, the one picked for the tab stands in. Nobody
  // until this account has agreed to the community guidelines on this phone:
  // sending is the community's, and this is a way to it from outside the
  // screens that ask (components/CommunityGate.tsx).
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    const owner = userId ?? "";
    if (owner) {
      const kind = hubKindFor(accountType);
      void (async () => {
        if (!(await hasAcceptedCommunityTerms(owner))) {
          if (!cancelled) setSendTargets({ trainers: [], groups: [] });
          return;
        }
        await hydrateTrainerHub(kind, owner);
        const saved = kind === "pt" ? peekPTHub(owner) : peekGymHub(owner);
        const hub = saved ?? (kind === "pt" ? await fetchPTHub(owner) : await fetchGymHub(owner));
        let targets = reviewTargets(hub);
        if (kind === "gym" && targets.trainers.length === 0) {
          const picked = await loadAssignedPT().catch(() => null);
          if (picked) targets = { ...targets, trainers: [picked] };
        }
        if (!cancelled) setSendTargets(targets);
      })();
    }
    loadPrograms();
    return () => { cancelled = true; };
  }, [accountType, userId, loadPrograms]));

  const activeProgram = programs.find((p) => p.status === "active") ?? null;
  // Everything under the All Programs heading — the active one has its own
  // section above, and archived ones are in the archive. Derived once: the
  // list, its empty state and the heading's accessibility label all need the
  // same count. The stats card still counts archived programs: they're still
  // programs you ran.
  const otherPrograms = programs.filter((p) => p.status !== "active" && !p.archivedAt);
  // What the search leaves of them, by name.
  const searchWords = query.trim().toLowerCase();
  const shownPrograms = searchWords ? otherPrograms.filter(p => p.name.toLowerCase().includes(searchWords)) : otherPrograms;
  const hasArchived = programs.some(p => !!p.archivedAt);
  // Send for Review shows when there's anyone to send to.
  const canSendForReview = sendTargets.trainers.length > 0 || sendTargets.groups.length > 0;

  // The sheet's second step picked who: the request every place that asks
  // makes (utils/reviewRequest.ts), so the trainer, or the group's trainers,
  // get it on their Programs page as from the Trainer tab.
  const handleSendForReview = async (program: SavedProgram, to: ReviewTo) => {
    try {
      await requestReview(program, to);
    } catch (e) {
      Alert.alert("Couldn't send program", alertMessage(e, "Check your connection and try again."));
      return;
    }
    const done = reviewSentWords(program, to);
    Alert.alert(done.title, done.body);
  };

  // View Progress (user request, 2026-11-07): the Progress tab on this
  // program (utils/progressSession.ts). This page sits over the tabs, so
  // dismissTo goes back to them rather than push a second copy, as Exercise
  // History's See All Progress does. The way back is held first, so the tab
  // has a back button to here (utils/progressReturn.ts).
  const viewProgress = (program: SavedProgram) => {
    const params = programProgressParams(program.id);
    holdProgressReturn(params.programProgressAt);
    router.dismissTo({ pathname: "/(tabs)/progress", params });
  };
  const totalCount = programs.length;
  const weeksTrained = programs.reduce((sum, p) =>
    sum + (p.status === "completed" ? p.totalWeeks : getCurrentWeek(p)), 0);
  const completedCount = programs.filter((p) => p.status === "completed").length;

  // Status-appropriate action buttons for the tapped program, shown in the popup
  // sheet. Each onPress runs after the sheet closes (see ProgramActionsSheet.close).
  const buildActions = (program: SavedProgram): ProgramAction[] => {
    const editAction: ProgramAction = { key: "edit", label: "Edit Program", icon: c => <SquarePenIcon size={16} color={c} />, onPress: () => router.navigate({ pathname: "/new-program", params: { id: program.id } }) };
    // Every program, over Edit (user request, 2026-11-12): what's in it at a
    // glance, the sheet's next step rather than a page.
    const summaryAction: ProgramAction = { key: "summary", label: "Program Summary", icon: "list-outline", step: "summary", onPress: () => {} };
    const duplicateAction: ProgramAction = { key: "duplicate", label: "Duplicate Program", icon: "copy-outline", onPress: () => handleDuplicateProgram(program) };
    const deleteAction: ProgramAction = { key: "remove", label: "Remove", icon: "trash-outline", destructive: true, onPress: () => handleRemoveProgram(program) };
    // Near the top, under Edit (user pick, 2026-11-06): it opens the sheet's
    // next step, who it goes to, rather than closing. In the page's ink, as
    // Edit and Duplicate are (user request, 2026-11-06: it was green).
    const sendAction: ProgramAction | null = canSendForReview
      ? { key: "send", label: "Send for Review", icon: c => <SendIcon size={16} color={c} />, step: "send", onPress: () => {} }
      : null;
    const withSend = (list: ProgramAction[], after: string): ProgramAction[] => {
      if (!sendAction) return list;
      const i = list.findIndex(a => a.key === after);
      return i < 0 ? [...list, sendAction] : [...list.slice(0, i + 1), sendAction, ...list.slice(i + 1)];
    };

    let list: ProgramAction[];
    if (startsLater(program)) {
      // Set to start later (utils/programStart.ts): when it starts leads, as
      // Set Workout Date does on a running one. Nothing to pause, set a day of
      // or complete before it's begun; Make Inactive lets it go.
      list = [
        { key: "start", label: "Change Start Date", icon: "calendar-outline", primary: true, step: "start", onPress: () => {} },
        summaryAction,
        editAction,
        { key: "inactive", label: "Make Inactive", icon: "remove-circle-outline", tint: WARMUP_ORANGE, onPress: () => handleMakeInactive(program) },
        duplicateAction,
      ];
    } else if (program.status === "active") {
      list = [
        // Set Workout Date shifts cycleOffset, which resuming also does — offering
        // both while paused would just mean the resume overwrites your choice.
        ...(program.pausedAt ? [] : [{ key: "setworkout", label: "Set Workout Date", icon: "calendar-outline", primary: true, onPress: () => {
          if (isRunning) {
            Alert.alert("Workout In Progress", "Please end or discard your current workout before changing the workout day.", [{ text: "OK" }]);
          } else {
            setSetWorkoutOpen(true);
          }
        } } as ProgramAction]),
        summaryAction,
        editAction,
        // Pause / Resume sits right under Edit: on a paused program, Resume is
        // the thing you came for, so it leads rather than sitting below Mark
        // Complete. Pause and Make Inactive are different actions: pause keeps
        // the active slot, Make Inactive frees it so another program can take
        // over — hence the different oranges, and why Make Inactive gives up
        // the pause icon.
        program.pausedAt
          ? { key: "resume", label: "Resume Program", icon: "play-circle-outline", tint: ACCT, onPress: () => handleResumeProgram(program) }
          : { key: "pause", label: "Pause Program", icon: "pause-circle-outline", tint: PAUSED_ORANGE, onPress: () => handlePauseProgram(program) },
        { key: "inactive", label: "Make Inactive", icon: "remove-circle-outline", tint: WARMUP_ORANGE, onPress: () => handleMakeInactive(program) },
        // Ending the program is the rarest choice here, so it sits at the foot.
        { key: "complete", label: "Mark Complete", icon: "checkmark-circle-outline", tint: ACCT, onPress: handleCompleteProgram },
        duplicateAction,
      ];
    } else if (program.status === "completed") {
      list = [summaryAction, duplicateAction, deleteAction];
    } else {
      list = [
        // Its next step asks when it starts (utils/programStart.ts).
        { key: "makeactive", label: "Make Active Program", icon: "checkmark-circle-outline", primary: true, step: "start", onPress: () => {} },
        summaryAction,
        editAction,
        duplicateAction,
        deleteAction,
      ];
    }
    // Under Edit; a finished program, which has no Edit, under Duplicate.
    return withSend(list, program.status === "completed" ? "duplicate" : "edit");
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      {/* Pastel glow matching the aqua My Programs orb on Home */}
      <AuroraBackdrop dark={isDark} tint="aqua" />

      <BackButton />
      {/* Pinned top right, across from the back button, so the archive is
          reachable wherever the list is scrolled to. */}
      <ArchiveButton floating onPress={() => router.navigate({ pathname: "/program-archive", params: { scope: "programs" } })} />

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

      {/* Keyboard-aware for the search over the list: every program
          scrolls clear of the keyboard while it's up. Still while the +'s
          menu is open. Its room for the keyboard is a spacer under the cards
          (`layout`), so as the keyboard goes the page slides up with it to
          where a short list of matches now ends (user report, 2026-12-23:
          after a search it shut smoothly, then the page snapped up). The
          default kept that room as an inset worked out as the keyboard came
          up, before the list was filtered, so it no longer fitted what was
          there, and iOS put the page back at the list's end in one jump. */}
      <KeyboardAwareScrollView
        ref={scrollRef}
        mode="layout"
        bottomOffset={ABOVE_KEYBOARD_TOOLS}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!plusOpen}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 40, barsReach) }}
      >
        <View style={styles.header}>
          <View style={{ width: 66 }} />
          <Text style={[styles.screenTitle, { color: t.tp }]}>MY PROGRAMS</Text>
          <View style={{ width: 66 }} />
        </View>

        {/* The AI Program Builder (user pick, 2026-11-13: a card at the top). */}
        <AiEntryCard
          isDark={isDark}
          Mark={BuilderMark}
          title="Build with AI"
          subtitle="Answer a few questions, get a program made for you"
          route="/program-builder"
          accessibilityLabel="Build a program with AI"
          style={styles.aiCard}
        />

        {/* Stats */}
        <NeuCard dark={isDark} style={styles.statsCard}>
          <View style={styles.statsRow}>
            {([
              { value: String(totalCount),    label: "Total"     },
              { value: String(weeksTrained),  label: "Weeks Logged" },
              { value: String(completedCount), label: "Completed" },
            ] as const).map((s, i) => (
              <View key={s.label} style={styles.statCell}>
                {i > 0 && <View style={[styles.divider, { backgroundColor: t.div }]} />}
                <View style={styles.statContent}>
                  <Text style={[styles.statValue, { color: t.tp }]}>{s.value}</Text>
                  <Text style={[styles.statLabel, { color: t.ts }]}>{s.label}</Text>
                </View>
              </View>
            ))}
          </View>
        </NeuCard>

        {/* Active program */}
        {activeProgram !== null && (
          <>
            <Text style={[styles.sectionLabel, { color: t.tp }]}>Active</Text>
            <View onLayout={e => { cardOffsets.current[activeProgram.id] = e.nativeEvent.layout.y; }}>
              <ActiveProgramCard
                program={activeProgram}
                time={times.get(activeProgram.id) ?? null}
                isDark={isDark}
                onOpenActions={() => setActionsProgram(activeProgram)}
                onViewProgress={() => viewProgress(activeProgram)}
              />
            </View>
          </>
        )}

        {/* All programs. The heading collapses the list to compact cards; only
            the left side is pressable, so tapping New never toggles it. */}
        <View style={[styles.rowBetween, styles.allProgramsRow]}>
          <Pressable
            onPress={toggleCollapsed}
            style={styles.allProgramsTap}
            accessibilityRole="button"
            accessibilityLabel={`All Programs, ${otherPrograms.length} ${otherPrograms.length === 1 ? "program" : "programs"}. Toggle list`}
          >
            <Text style={[styles.sectionLabel, { color: t.tp, marginBottom: 0 }]}>All Programs</Text>
            <ChevronToggle expanded={!collapsedAll} color={t.ts} />
          </Pressable>
          {/* A round +, as every other one beside a heading is (the Trainer
              tab's groups, a group's Members; user request, 2026-12-23: it
              was a + New pill), opening its menu. */}
          <ProgramsPlusMenu
            open={plusOpen}
            onOpenChange={setPlusOpen}
            searching={searchOpen}
            onCreate={() => router.navigate("/new-program")}
            onSearch={openSearch}
            onCloseSearch={closeSearch}
          />
        </View>
        {/* The search, under the heading and over the first card, gliding open. */}
        <RevealWhen open={searchOpen}>
          <SearchField
            inputRef={searchRef}
            value={query}
            onChangeText={setQuery}
            placeholder="Search program names"
            style={styles.programSearch}
          />
        </RevealWhen>
        {otherPrograms.length > 0 && shownPrograms.length === 0 ? (
          <Text style={[styles.noMatch, { color: t.ts }]}>{`No programs match “${query.trim()}”.`}</Text>
        ) : null}
        {otherPrograms.length === 0 ? (
          <NeuCard dark={isDark} style={{ borderRadius: 20, marginBottom: 12 }}>
            <View style={{ padding: 32, alignItems: "center", gap: 8 }}>
              <Ionicons name="barbell-outline" size={32} color={t.ts} />
              {/* "No programs yet" would be wrong once everything has been
                  archived, so say where they went. */}
              <Text style={{ fontFamily: FontFamily.semibold, fontSize: 15, color: t.tp, textAlign: "center" }}>
                {hasArchived ? "Nothing else in your list" : "No programs yet"}
              </Text>
              <Text style={{ fontFamily: FontFamily.regular, fontSize: 13, color: t.ts, textAlign: "center" }}>
                {hasArchived ? "Archived programs are in the archive, top right" : "Tap + to create your first program"}
              </Text>
            </View>
          </NeuCard>
        ) : (
          shownPrograms.map((p) => (
            // onLayout feeds cardOffsets, which drives scroll-to-program.
            // Reanimated layout on the wrapper is what makes the cards below
            // slide up and down instead of snapping as one card changes height.
            <Reanimated.View
              key={p.id}
              layout={CARD_LAYOUT}
              onLayout={e => { cardOffsets.current[p.id] = e.nativeEvent.layout.y; }}
            >
              <ProgramCard
                program={p}
                time={times.get(p.id) ?? null}
                isDark={isDark}
                collapsed={collapsedAll}
                onOpenActions={() => setActionsProgram(p)}
                onViewProgress={withSessions.has(p.id) ? () => viewProgress(p) : undefined}
              />
            </Reanimated.View>
          ))
        )}
      </KeyboardAwareScrollView>

      <KeyboardDismissButton onPress={onKeyboardDown} />

      <ProgramActionsSheet
        visible={actionsProgram !== null}
        program={actionsProgram}
        actions={actionsProgram ? buildActions(actionsProgram) : []}
        isDark={isDark}
        onClose={() => setActionsProgram(null)}
        sendTargets={sendTargets}
        onSend={(program, to) => void handleSendForReview(program, to)}
        history={history}
        onStart={handleStart}
      />

      {activeProgram && setWorkoutOpen && (
        <SetWorkoutPicker
          visible={setWorkoutOpen}
          program={activeProgram}
          isDark={isDark}
          onConfirm={handleSetWorkoutDay}
          onClose={(reopenMenu) => {
            setSetWorkoutOpen(false);
            // Back/swipe/backdrop → return to the program's action menu; a confirmed
            // day exits straight to the programs list.
            if (reopenMenu && activeProgram) setActionsProgram(activeProgram);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root:               { flex: 1 },
  topGradient:        { position: "absolute", left: 0, right: 0, zIndex: 5 },
  header:             { flexDirection: "row", alignItems: "center", height: BACK_SIZE, marginBottom: 24 },
  screenTitle:        { fontFamily: FontFamily.bold, fontSize: 20, letterSpacing: 1.5, textTransform: "uppercase", textAlign: "center", flex: 1 },

  aiCard:             { marginBottom: 16 },
  statsCard:          { marginBottom: 24, borderRadius: 20 },
  statsRow:           { flexDirection: "row" },
  statCell:           { flex: 1, flexDirection: "row" },
  divider:            { width: 1, height: 40, alignSelf: "center" },
  statContent:        { flex: 1, alignItems: "center", paddingVertical: 20, gap: 4 },
  statValue:          { fontFamily: FontFamily.bold, fontSize: 22 },
  statLabel:          { fontFamily: FontFamily.regular, fontSize: 14 },

  // Section headings, matching the trainer hub's ("My Clients", "Groups"):
  // bold 18 in primary text. They were 13px uppercase in secondary grey, which
  // read as a caption rather than a heading.
  sectionLabel:       { fontFamily: FontFamily.bold, fontSize: 18, marginBottom: 12 },

  activeProgramCard:  { marginBottom: 20, borderRadius: 20 },
  activeProgramInner: { padding: 20, gap: 14 },
  activeProgramName:  { fontFamily: FontFamily.bold, fontSize: 18 },
  activeBtnRow:           { flexDirection: "row", gap: 10 },
  activeSecondaryBtnInner: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingVertical: 12 },
  activeSecondaryBtnText:  { fontFamily: FontFamily.bold, fontSize: 14, letterSpacing: 0.2, lineHeight: 20 },

  programCard:        { marginBottom: 12, borderRadius: 20 },
  programCardInner:   { padding: 16, gap: 10 },
  programName:        { fontFamily: FontFamily.semibold, fontSize: 15 },
  // A card's name, with which time through it is under it.
  nameColumn:         { flex: 1, marginRight: 8, gap: 3 },
  timeRow:            { flexDirection: "row", alignItems: "center", gap: 4 },
  timeText:           { fontFamily: FontFamily.semibold, fontSize: 12.5 },
  // ActiveBadge's height, so the card stays one size whatever its status.
  statusBadge:        { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 8, paddingHorizontal: 9, height: STATUS_BADGE_H },
  statusBadgeText:    { fontFamily: FontFamily.semibold, fontSize: 12 },
  // The finished program's clipboard in a Completed badge: full-colour
  // artwork fills its square, so a touch over the 12pt word.
  statusDoneIcon:     { width: 14, height: 14 },

  rowBetween:         { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  // Over the cards, so the +'s menu and the layer that shuts it are on top.
  allProgramsRow:     { marginBottom: 12, zIndex: 10 },
  plusAnchor:         { width: NEW_BTN, height: NEW_BTN },
  // Its right edge the +'s, PLUS_MENU_GAP under it; the panel as wide as its
  // words at the room's right end, growing from the corner under the +.
  plusRoom:           { position: "absolute", right: 0, top: NEW_BTN + PLUS_MENU_GAP, alignItems: "flex-end" },
  plusPanel:          { transformOrigin: "right top" },
  programSearch:      { marginBottom: 12 },
  noMatch:            { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", marginVertical: 16 },

  progressRow:        { flexDirection: "row", gap: 4 },
  progressSeg:        { flex: 1, height: 6, borderRadius: 3 },
  weekLabel:          { fontFamily: FontFamily.regular, fontSize: 13 },
  dateChipRow:        { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  dateChip:           { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: PILL_RADIUS },
  dateChipText:       { fontFamily: FontFamily.semibold, fontSize: 12 },
  metaDot:            { width: 3, height: 3, borderRadius: 1.5, backgroundColor: "#8896A7" },
  // The New pill's words (components/GlassButton.tsx: glass on iOS 26, the
  // neutral control below that, with a soft drop shadow rather than the ACCT
  // glow reserved for primary green actions).
  // flex:1 so the tap target spans the row up to the New pill, not just the words.
  allProgramsTap:     { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  // The collapsible half of the card. `gap: 10` matches programCardInner's, so
  // the spacing under the header is identical whether it's mounted or not.
  programCardDetail:  { gap: 10 },
  cardActions:        { paddingHorizontal: 16, paddingBottom: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, gap: 0 },
  deleteBtnText:      { fontFamily: FontFamily.bold, fontSize: 14, color: DANGER_BRIGHT, letterSpacing: 0.2 },

  viewProgressContent: { gap: 7, paddingHorizontal: 12 },
  // A card under a finger: a little smaller, never faded (its glass).
  cardPressed:        { transform: [{ scale: 0.98 }] },
  viewProgressText:   { fontFamily: FontFamily.bold, fontSize: 14 },

  cycleGrid:          { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  cycleChip:          { alignItems: "center", paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8, minWidth: 60 },
  cycleChipText:      { fontFamily: FontFamily.bold, fontSize: 9, textAlign: "center" },

  // Program Actions Sheet
  paSheet:            { borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden", flexShrink: 1 },
  paHeader:           { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth, gap: 12 },
  paTitle:            { flex: 1, fontFamily: FontFamily.bold, fontSize: 18 },
  // A step, under the title: absolute in StepBody, so it measures at its own height.
  stepContent:        { position: "absolute", top: 0, left: 0, right: 0 },
  // Program Summary: what the days add up to, then the days, their number
  // circles in line with the title above; Open in Builder at the foot, right.
  summaryLine:        { fontFamily: FontFamily.regular, fontSize: 13, paddingHorizontal: 20, paddingTop: 14 },
  summaryDays:        { paddingHorizontal: 20 },
  summaryFoot:        { alignItems: "flex-end", paddingHorizontal: 20, paddingTop: SUMMARY_FOOT_GAP },
  paList:             { paddingHorizontal: 20, paddingTop: 16, gap: 10 },
  // When it starts (components/ProgramStartStep.tsx, which has its own sides).
  startStep:          { paddingTop: 12 },
  // Send for Review's and Program Summary's steps: as tall as what's in them
  // until the sheet reaches the top (StepBody's `bodyMax`), then they scroll.
  paScroll:           { flexGrow: 0 },
  paScrollBody:       { paddingBottom: 12 },
  sendHint:           { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, paddingHorizontal: 24, paddingTop: 14 },
  // The recipient picker's labels over its lists (RecipientPickerSheet).
  sendSection:        { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1.2, paddingHorizontal: 24, marginTop: 18, marginBottom: 8 },
  sendSectionHint:    { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 17, paddingHorizontal: 24, marginTop: -4, marginBottom: 8 },
  // Its rows straight on the sheet, as the recipient picker's (user request,
  // 2026-11-25: they were in a white card): 12pt in, the rows 12 more.
  sendCard:           { paddingHorizontal: 12 },
  // Offline: the lines fade as a needsConnection button's do; a tap says why.
  sendOffline:        { opacity: 0.4 },

  // Set Workout Picker
  swBackdrop:         { flex: 1, justifyContent: "flex-end" },
  // The sheets' dim and grabber row with the X beside it: SheetChrome.
  swOverlay:          { backgroundColor: SHEET_DIM },
  swSheet:            { borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  swHandleArea:       { ...SHEET_TOP_ROW },
  swHandle:           { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(128,128,128,0.4)" },
  swHeader:           { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: 1, gap: 12 },
  swTitle:            { fontFamily: FontFamily.bold, fontSize: 18, marginBottom: 4 },
  swSubtitle:         { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  swBack:             { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginLeft: -6, marginTop: -2 },
  swDayRow:           { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 14, gap: 14 },
  swDayBadge:         { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  swDayBadgeText:     { fontFamily: FontFamily.bold, fontSize: 13 },
  swDayName:          { fontFamily: FontFamily.semibold, fontSize: 15 },
  swRestLabel:        { fontFamily: FontFamily.regular, fontSize: 12, marginTop: 1 },
  swFooter:           { paddingHorizontal: 20, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth },
  swConfirmContent:   { gap: 8 },
  swConfirmText:      { fontFamily: FontFamily.bold, fontSize: 16, letterSpacing: 0.2 },
});
