// Body of the Progress page, with data passed in as props so it can render
// either the current user's data (from AsyncStorage) or a PT-viewed client's
// data (their cloud backup, via trainerStore.loadClientData) using identical
// visuals.

import { useState, useCallback, useMemo, useRef, useEffect, useEffectEvent, type ReactElement } from "react";
import {
  View, Text, StyleSheet, Animated, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type RefreshControlProps,
  type ViewInstance,
} from "react-native";
import { useAnimatedRef, useScrollOffset } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView } from "expo-blur";
import MaskedView from "../MaskedView";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import FadeScreen from "../FadeScreen";
import NeuCard from "../NeuCard";
import ProgramScopePicker, { PROGRAM_SCOPE_FACE, ProgramScopeFace, programScopeA11y, scopeLabel } from "../ProgramScopePicker";
import DropdownPicker, { DROPDOWN_BAR_FACE, DropdownBarFace } from "../DropdownPicker";
import { glassContentStyle } from "../GlassButton";
import VolumeBarChart from "../VolumeBarChart";
import StrengthRadarChart from "../StrengthRadarChart";
import DayExerciseList from "../DayExerciseList";
import ExerciseProgressionChart from "../ExerciseProgressionChart";
import DumbbellIcon from "../DumbbellIcon";
import KeyboardDismissButton from "../KeyboardDismissButton";
import AllExercisesList from "./AllExercisesList";
import CompareButton, { COMPARE_HIT, COMPARE_SIZE, CompareMark } from "./CompareButton";
import CompareHeader, { COMPARE_ROW_FACE, CompareRowFace, compareRowA11y } from "./CompareHeader";
import FilterDock, { type DockItem } from "./FilterDock";
import BackButton from "../BackButton";
import CompareSheet, { type CompareSheetSide } from "./CompareSheet";
import CompareGlanceCard from "./CompareGlanceCard";
import CompareWeeksChart from "./CompareWeeksChart";
import CompareLiftList from "./CompareLiftList";
import CompareExerciseCard from "./CompareExerciseCard";
import { RevealOnScrollContext, type RevealWatcher } from "./revealOnScroll";

import { ACCT, APP_DARK, APP_LIGHT, FontFamily, accentTextColor, compareBlue } from "../../constants/theme";
import { PILL_H_XS } from "../../constants/buttons";
import { DOCK_ITEM, DOCK_TOP_GAP, mergeSpan, settleTarget, type Box } from "../../utils/filterDock";
import { useTheme } from "../../contexts/ThemeContext";
import { useUnit } from "../../contexts/UnitContext";
import { useFloatingBarsReach } from "../../hooks/useFloatingBars";
import { useTabBarScroll } from "../../hooks/useTabBarCollapse";
import { SCROLL_CLEAR_GAP, scrollEndPadding } from "../../constants/floatingBars";
import { type CompletedWorkout, type ProgramDayRef, type SavedProgram } from "../../constants/programs";
import { sameExercise, type ExerciseRef } from "../../utils/exerciseNames";
import { type CustomExercise, type SelectableMuscle } from "../../constants/exercises";
import type { ExerciseDataPoint, LoggedExerciseRow, MuscleGroupStat, PRs, RangeKey } from "../../constants/progress";
import { RANGE_OPTIONS } from "../../constants/progress";
import { progressSessionKey, type AllProgressRequest, type ProgramProgressRequest } from "../../utils/progressSession";
import { muscleCardOf } from "../../utils/allExercises";
import { useProgressSelection } from "../../hooks/useProgressSelection";
import { useSectionSearch } from "../../hooks/useSectionSearch";
import {
  bucketMetricByDay,
  bucketMetricByMonth,
  bucketMetricByRollingWeeks,
  collectExerciseHistory,
  collectLoggedExercises,
  computeMuscleGroupStats,
  computePRs,
  computeWorkoutDurationMinutes,
  computeWorkoutReps,
  computeWorkoutTonnage,
  currentScopeProgram,
  filterByDateWindow,
  filterByProgramScope,
  getRangeOption,
  isCustomSession,
  isUnderWay,
  previousComparableWindow,
  autoRangeFor,
  rangeHoldingLast,
  rangeWindow,
  yearBarCount,
  scopedProgramDays,
  windowLengthDays,
  workoutBelongsToProgram,
} from "../../utils/progressStats";
import { buildSessionTracks } from "../../utils/sessionTrack";
import { toDisplayWeight } from "../../utils/units";
import { carriedExercises, knownCustomExercises } from "../../utils/customExerciseDetails";
import { getEffectiveToday } from "../../utils/workout";
import { exerciseDateSlots, exerciseDaySlots } from "../../utils/exerciseDaySlots";
import { planForDay } from "../../utils/exerciseChanges";
import { findRunView, programRunViews, sameRun, type ProgramRunView, type RunRef } from "../../utils/programRuns";
import {
  compareCandidates, compareFirstPicks, compareLifts, compareReadiness, compareStartGreen, glanceStats, liftSlots, missedDates, muscleStatsPerWeek, runDates, runName, runStatus,
  sharedStrength, spanCaption, spanDays, weekOfDay, weeklyTotals,
} from "../../utils/programCompare";

/** A view waiting to be scrolled into sight, and where it sits in the page's
 *  content once measured. */
type Watched = { view: ViewInstance; onReveal: () => void; y?: number; h?: number };
/** The buttons the filter dock draws, by where the page holds them. */
type DockKey = "back" | "compare" | "scope" | "range" | "stop" | "green" | "blue";
/** How far into the screen a view comes before it counts as seen. */
const REVEAL_INSET = 24;

/** A session's numbers in the unit shown (stats are kept in kg). */
function displayPoints(points: ExerciseDataPoint[], isKg: boolean): ExerciseDataPoint[] {
  const dw = (n: number) => toDisplayWeight(n, isKg);
  return points.map(p => ({
    ...p,
    topWeight: dw(p.topWeight),
    bestSetVolume: dw(p.bestSetVolume),
    bestSetWeight: dw(p.bestSetWeight),
    e1rm: dw(p.e1rm),
    e1rmWeight: dw(p.e1rmWeight),
    sessionVolume: dw(p.sessionVolume),
    sets: p.sets.map(s => ({ ...s, weight: dw(s.weight) })),
  }));
}

/** An exercise's records in the unit shown. */
function displayRecords(prs: PRs, isKg: boolean): PRs {
  const dw = (n: number) => toDisplayWeight(n, isKg);
  const c = <T extends { value: number; weight?: number } | null>(pr: T): T =>
    pr ? ({ ...pr, value: dw(pr.value), ...(pr.weight != null ? { weight: dw(pr.weight) } : {}) }) : pr;
  return {
    heaviest: c(prs.heaviest),
    bestSetVolume: c(prs.bestSetVolume),
    bestSessionVolume: c(prs.bestSessionVolume),
    oneRepMax: c(prs.oneRepMax),
    // Its value is reps (a hold's seconds): only the set's weight converts.
    mostReps: prs.mostReps && { ...prs.mostReps, ...(prs.mostReps.weight != null ? { weight: dw(prs.mostReps.weight) } : {}) },
  };
}

// kg → display-unit lens for the radar stats: volume is the only weight-valued
// field, sessions/sets pass through. Unit-invariant consumers (the load set
// counts, the trend ratios) are unaffected by conversion, so it's safe to
// convert always.
function convertMuscleVolumes(
  stats: Record<SelectableMuscle, MuscleGroupStat>,
  isKg: boolean,
): Record<SelectableMuscle, MuscleGroupStat> {
  const out = { ...stats };
  for (const k of Object.keys(out) as (keyof typeof out)[]) {
    out[k] = { ...out[k], volume: toDisplayWeight(out[k].volume, isKg) };
  }
  return out;
}

export interface ProgressViewProps {
  history: CompletedWorkout[];
  programs: SavedProgram[];
  /** The viewer's (or the viewed client's) own custom exercises, used to
   *  resolve muscle groups for the Strength radar, together with the custom
   *  exercises `programs` carry (a trainer's, utils/customExerciseDetails.ts). */
  customExercises?: CustomExercise[];
  loaded: boolean;
  title?: string;
  /** Wrap content in a FadeScreen with the theme bg. Default true (tab use); false when embedding inside another route. */
  asScreen?: boolean;
  /** Add safe-area top padding. Default true. */
  withTopInset?: boolean;
  /** Bottom padding override (defaults to 140 to clear the tab bar). */
  bottomPadding?: number;
  /** Pull to refresh, when the screen embedding this owns a reload (a
   *  trainer's client page). */
  refreshControl?: ReactElement<RefreshControlProps>;
  /** A trainer viewing a client: the exercise chart's history page and PR
   *  tiles then open that client's copy, read-only. */
  clientId?: string;
  /** "See All Progress" from Exercise History (utils/progressSession.ts): All
   *  programs, with this exercise charted. */
  show?: AllProgressRequest | null;
  /** View Progress on My Programs (utils/progressSession.ts): that program.
   *  Handed over only once the sessions and programs were read after the tap,
   *  so a program just made active scopes as Current program. */
  showProgram?: ProgramProgressRequest | null;
  /** Back to where View Progress or See All Progress was tapped, for that
   *  visit (utils/progressReturn.ts): a back button before the title, held at
   *  the dock's left as the page scrolls. */
  onBack?: () => void;
}

const NO_CUSTOM: CustomExercise[] = [];
const NO_DAYS: ProgramDayRef[] = [];
const NO_ROWS: LoggedExerciseRow[] = [];

/** How long after the scroll to the chart it's measured again, in case it was
 *  still moving: a day panel's open tween (DayExerciseList) is 280ms. */
const CHART_SETTLE_MS = 350;

/**
 * Keyed by whose page it is, so each person's selections (remembered for the
 * app's run, utils/progressSession.ts) are read into a fresh body rather than
 * carried from one client's page into the next.
 */
export default function ProgressView(props: ProgressViewProps) {
  const sessionKey = progressSessionKey(props.clientId);
  return <ProgressBody key={sessionKey} sessionKey={sessionKey} {...props} />;
}

function ProgressBody({
  history,
  programs,
  customExercises = NO_CUSTOM,
  loaded,
  title = "Progress",
  asScreen = true,
  withTopInset = true,
  bottomPadding,
  refreshControl,
  clientId,
  show,
  showProgram,
  onBack,
  sessionKey,
}: ProgressViewProps & { sessionKey: string }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const { isKg } = useUnit();
  const unit = isKg ? "kg" : "lbs";

  // Every selection on the page survives it unmounting (another tab, a pushed
  // screen, a trainer's client page closed and reopened) until the app closes.
  const [scope, setScope] = useProgressSelection(sessionKey, "scope");
  // The range as picked, or null: automatic (`range` below).
  const [rangePick, setRangePick] = useProgressSelection(sessionKey, "range");
  const [metric, setMetric] = useProgressSelection(sessionKey, "metric");
  const [strengthMetric, setStrengthMetric] = useProgressSelection(sessionKey, "strengthMetric");
  // Day-qualified: the same exercise on two days (lateral raises on Push and
  // on Arms) is two separate selections with separate progress data. The day is
  // held as an identified ref, so two days that share a NAME are two selections
  // too.
  const [selectedExercise, setSelectedExercise] = useProgressSelection(sessionKey, "selectedExercise");
  // Under All programs: an exercise from any program or day, and the muscle
  // group open in the list.
  const [allExercise, setAllExercise] = useProgressSelection(sessionKey, "allExercise");
  const [expandedMuscle, setExpandedMuscle] = useProgressSelection(sessionKey, "expandedMuscle");
  const [expandedDay, setExpandedDay] = useProgressSelection(sessionKey, "expandedDay");
  const [exerciseMetric, setExerciseMetric] = useProgressSelection(sessionKey, "exerciseMetric");
  const [compare, setCompare] = useProgressSelection(sessionKey, "compare");
  const [compareSpan, setCompareSpan] = useProgressSelection(sessionKey, "compareSpan");
  const [compareLift, setCompareLift] = useProgressSelection(sessionKey, "compareLift");
  // The comparison's exercise list: the muscle picked, Show all, and which
  // Only in card is open.
  const [compareMuscle, setCompareMuscle] = useProgressSelection(sessionKey, "compareMuscle");
  const [compareShowAll, setCompareShowAll] = useProgressSelection(sessionKey, "compareShowAll");
  const [compareOnlyOpen, setCompareOnlyOpen] = useProgressSelection(sessionKey, "compareOnlyOpen");
  const [allProgressAt, setAllProgressAt] = useProgressSelection(sessionKey, "allProgressAt");
  const [programProgressAt, setProgramProgressAt] = useProgressSelection(sessionKey, "programProgressAt");
  const [scopeFallbackNote, setScopeFallbackNote] = useState<string | null>(null);

  // An animated ref on the page's own (RN Animated) scroll view, so the filter
  // dock reads its scroll on the UI thread (useScrollOffset) and moves exactly
  // with the page. Not a Reanimated.ScrollView: that one doesn't reflow its
  // content as heights animate (a day opening), see docs/ARCHITECTURE.md.
  const scrollRef = useAnimatedRef<any>();
  const dockScroll = useScrollOffset(scrollRef);
  const [scrollY] = useState(() => new Animated.Value(0));
  const exerciseSectionRef = useRef<ViewInstance>(null);
  const exerciseSectionY = useRef(0);
  const exerciseSectionH = useRef(0);
  const viewportH = useRef(0);
  // Bumped by every tap on an exercise, the one already chosen included: what
  // takes the page down to its chart (see the scroll effect below). A
  // selection remembered from the last visit never bumps it, so the page comes
  // back as it was left.
  const [chartScrollRequest, setChartScrollRequest] = useState(0);
  // Bumped by View Progress from My Programs: the page goes back to its top,
  // where the program's charts are, and puts the search away.
  const [topScrollRequest, setTopScrollRequest] = useState(0);

  // What covers the foot of the page: the tab bar, and above it, while a
  // workout's on, the workout bar (taller with a rest inside it). Read as the
  // one number the bar reports, so the page doesn't re-render every second
  // with the workout clock as it did reading the bars themselves.
  const barsReach = useFloatingBarsReach();
  const coveredBottom = Math.max(insets.bottom + 72, barsReach > 0 ? barsReach + SCROLL_CLEAR_GAP : 0);

  // Any session in no program: what offers Custom workouts at the top.
  const hasCustom = useMemo(() => history.some(w => isCustomSession(w, programs)), [history, programs]);

  // Reconcile scope when the upstream programs list changes (e.g. switching
  // client). Only once the data is in: a remembered program scope would
  // otherwise meet the empty list a screen starts with and fall back to "All
  // programs" before that program had a chance to load. Custom workouts go
  // the same way once there are none (an import undone).
  useEffect(() => {
    if (!loaded) return;
    setScope(prev => {
      if (prev.kind === "custom") {
        if (hasCustom) return prev;
        setScopeFallbackNote("No custom workouts left. Showing all programs.");
        return { kind: "all" };
      }
      if (prev.kind !== "program") return prev;
      const stillExists = programs.some(pp => pp.id === prev.programId);
      if (stillExists) return prev;
      setScopeFallbackNote("Selected program was removed. Showing all programs.");
      return { kind: "all" };
    });
  }, [programs, loaded, hasCustom]);

  useEffect(() => {
    if (!scopeFallbackNote) return;
    const id = setTimeout(() => setScopeFallbackNote(null), 4000);
    return () => clearTimeout(id);
  }, [scopeFallbackNote]);

  const activeProgram = useMemo(() => programs.find(p => p.status === "active") ?? null, [programs]);
  // What "Current program" shows: the active program once a workout's logged
  // in it, else the one finished last (utils/progressStats.ts
  // currentScopeProgram).
  const currentProgram = useMemo(() => currentScopeProgram(programs, history), [programs, history]);
  const hasCurrentProgram = currentProgram !== null;
  // Current program is one not under way: the one finished last, while the
  // new one has nothing logged (or there's none). Its charts open on its last
  // workouts (autoRange).
  const currentResting = useMemo(
    () => scope.kind === "current" && currentProgram !== null && !isUnderWay(currentProgram, history),
    [scope.kind, currentProgram, history],
  );

  const scopedWorkouts = useMemo(
    () => filterByProgramScope(history, scope, programs),
    [history, scope, programs],
  );

  /** First day there's a session for, in the CURRENT scope — switching to one
   *  program shortens the year chart to that program's own history, same as
   *  every other number on this page. */
  const earliestWorkoutYMD = useMemo(() => {
    let min: string | null = null;
    // "YYYY-MM-DD" sorts lexicographically as a date, so no parsing needed.
    for (const w of scopedWorkouts) if (min === null || w.date < min) min = w.date;
    return min;
  }, [scopedWorkouts]);

  // Unpicked, the charts show this week once it has a session in it, and last
  // week until then (user request, 2026-11-06: a new week opened on empty
  // charts). From the sessions the charts read, so it moves to this week as
  // soon as a workout's done, the page reloading them on every focus.
  // Current program showing a finished one, they open on its last workouts
  // instead (autoRangeFor).
  const autoRange = useMemo(
    () => autoRangeFor(scopedWorkouts, new Date(), currentResting),
    [scopedWorkouts, currentResting],
  );
  const range: RangeKey = rangePick ?? autoRange;
  // Picking what automatic shows keeps it automatic, so a tap on the week it's
  // already on doesn't pin it there for when the next week comes.
  const pickRange = useCallback((k: RangeKey) => setRangePick(k === autoRange ? null : k), [autoRange, setRangePick]);

  // The page's time range, picked beside the program, sets the window for BOTH
  // charts: the Volume bars and the Strength radar read the same dates, so the
  // two cards always describe the same stretch of training. It reads today's
  // date, so it's recomputed whenever the sessions are (every focus reloads
  // them), not only on a range change: a page left open past midnight would
  // otherwise keep showing yesterday's week.
  const dateWindow = useMemo(
    () => rangeWindow(range, new Date(), earliestWorkoutYMD),
    [range, earliestWorkoutYMD, scopedWorkouts],
  );
  const rangeOpt = getRangeOption(range);

  const buckets = useMemo(() => {
    const aggregate =
      metric === "volume" ? computeWorkoutTonnage :
      metric === "reps" ? computeWorkoutReps :
      computeWorkoutDurationMinutes;
    // chartEndYMD, not endYMD: a week in progress still draws Monday through
    // Sunday. The days ahead bucket to zero and read as rest days, which beats
    // the unlabelled blank slots the chart padded them out to before.
    const { startYMD, chartEndYMD } = dateWindow;
    switch (getRangeOption(range).bucket) {
      case "day":          return bucketMetricByDay(scopedWorkouts, startYMD, chartEndYMD, aggregate);
      case "rollingWeeks": return bucketMetricByRollingWeeks(scopedWorkouts, startYMD, chartEndYMD, aggregate);
      case "month":        return bucketMetricByMonth(scopedWorkouts, startYMD, chartEndYMD, aggregate);
    }
  }, [scopedWorkouts, range, metric, dateWindow]);

  // Strength radar: the range's window against the same-length, weekday-aligned
  // window before it, which feeds the muted polygon + ▲/▼ arrows. endYMD, not
  // chartEndYMD: a week in progress (Mon to Wed) must compare against last Mon
  // to Wed, or every arrow points down until Sunday. A long range doesn't
  // inflate the chart: its full-scale benchmarks are per week, scaled by the
  // window's length (radarWindowDays), so a month expects about 4 weeks' work.
  // A trainer's custom exercise counts toward the muscles the trainer gave it,
  // which the programs carry: it isn't in the client's own list.
  const knownCustoms = useMemo(
    () => knownCustomExercises(customExercises, carriedExercises(programs)),
    [customExercises, programs],
  );

  // Exercise History's "See All Progress" (user request, 2026-10-26): All
  // programs with that exercise charted, its muscle group open, a comparison
  // put away, and the page taken down to the chart. Each request once (a new
  // `at` every tap), and only once the sessions are in, so the chart is there
  // to go to. Adjusted while rendering, as React has state follow a prop,
  // rather than in an effect.
  if (show && loaded && show.at !== allProgressAt) {
    setAllProgressAt(show.at);
    setScope({ kind: "all" });
    setCompare(null);
    setCompareLift(null);
    setAllExercise(show.customId ? { name: show.name, customId: show.customId } : { name: show.name });
    setExpandedMuscle(muscleCardOf(show, knownCustoms));
    setChartScrollRequest(n => n + 1);
  }
  // View Progress on a My Programs card (user request, 2026-11-07): that
  // program at the top, Current program when it's the one running (the picker
  // lists the running one only as that), a comparison put away and the page
  // at its top. A program not running opens on a range that holds its last
  // session (user decision, the same day); the running one keeps the range.
  // Each request once, as See All Progress.
  if (showProgram && loaded && showProgram.at !== programProgressAt) {
    setProgramProgressAt(showProgram.at);
    const target = programs.find(p => p.id === showProgram.programId);
    if (target) {
      // As Current program when it's the one that shows, else as itself: a
      // new program made active with nothing logged opens on its own page,
      // not on Current's, which is still the one finished last.
      setScope(currentProgram?.id === target.id ? { kind: "current" } : { kind: "program", programId: target.id });
      setScopeFallbackNote(null);
      setCompare(null);
      setCompareLift(null);
      if (!isUnderWay(target, history)) {
        setRangePick(rangeHoldingLast(history.filter(w => workoutBelongsToProgram(w, target)), rangePick, new Date()));
      }
      setTopScrollRequest(n => n + 1);
    }
  }
  const { muscleStats, prevMuscleStats, radarWindowDays } = useMemo(() => {
    const { startYMD, endYMD } = dateWindow;
    const prev = previousComparableWindow(startYMD, endYMD);
    return {
      muscleStats: computeMuscleGroupStats(
        filterByDateWindow(scopedWorkouts, startYMD, endYMD), knownCustoms),
      prevMuscleStats: computeMuscleGroupStats(
        filterByDateWindow(scopedWorkouts, prev.startYMD, prev.endYMD), knownCustoms),
      radarWindowDays: windowLengthDays(startYMD, endYMD),
    };
  }, [scopedWorkouts, knownCustoms, dateWindow]);

  // The slot grid the chart lays out against. Fixed for the ranges whose shape
  // is fixed; for the year it's whatever the window produced, because that one
  // grows from 3 bars to 12 as history accumulates. Reserving 12 regardless
  // would put the growth back as empty space.
  const volumeSlotsCount = useMemo(() => {
    switch (range) {
      case "thisWeek":
      case "lastWeek":    return 7;
      case "thisMonth":   return 4;
      case "last3Months": return 3;
      case "year":        return yearBarCount(new Date(), earliestWorkoutYMD);
    }
  }, [range, earliestWorkoutYMD]);

  const volumeRangeText = useMemo(() => {
    switch (range) {
      case "thisWeek":    return "this week";
      case "lastWeek":    return "last week";
      case "thisMonth":   return "in the last month";
      case "last3Months": return "in the last 3 months";
      case "year":        return "in the last year";
    }
  }, [range]);

  // Scoped sessions are passed in so days that have LEFT the program (deleted,
  // or renamed + rebuilt into a new day) still appear, reconstructed from the
  // sessions logged against them. Under All programs the list is every
  // exercise instead (allRows), so there are no days.
  const daysInScope = useMemo(
    () => (scope.kind === "all" ? NO_DAYS : scopedProgramDays(scope, programs, scopedWorkouts, history)),
    [scope, programs, scopedWorkouts, history],
  );

  // The live ref behind the selection. Derived rather than stored, so a scope
  // switch or a program edit can't leave a stale day pinned: a renamed day
  // keeps its chart (the key is the id, not the label) and a day that left the
  // scope resolves to null, which hides the section.
  const selectedDay = useMemo(
    () => (selectedExercise ? daysInScope.find(d => d.key === selectedExercise.dayKey) ?? null : null),
    [daysInScope, selectedExercise],
  );

  const { exerciseHistory, prs } = useMemo(() => {
    if (!selectedExercise || !selectedDay) return { exerciseHistory: [], prs: null };
    // Day-scoped: only sessions of the selected day row feed the chart + PRs.
    // By identity, so a deleted custom exercise and a new one later given its
    // name chart apart.
    const eh = collectExerciseHistory(scopedWorkouts, selectedExercise, selectedDay);
    const p = computePRs(eh, scopedWorkouts, selectedExercise, selectedDay);
    return { exerciseHistory: eh, prs: p };
  }, [scopedWorkouts, selectedExercise, selectedDay]);

  // ── All programs: every exercise logged, each charted across every session
  // of it from any program, day or custom workout, by date (user request,
  // 2026-10-26). ───────────────────────────────────────────────────────────
  const allRows = useMemo(
    () => (scope.kind === "all" ? collectLoggedExercises(scopedWorkouts) : NO_ROWS),
    [scope.kind, scopedWorkouts],
  );
  // The live row behind the pick, as selectedDay is for a day's: once every
  // session of it is deleted, the chart goes.
  const allSelected = useMemo(
    () => (allExercise ? allRows.find(r => sameExercise(r, allExercise)) ?? null : null),
    [allRows, allExercise],
  );
  const allChart = useMemo(() => {
    if (!allSelected) return null;
    const kg = collectExerciseHistory(scopedWorkouts, allSelected);
    const points = displayPoints(kg, isKg);
    return {
      points,
      slots: exerciseDateSlots(points, history, programs),
      prs: displayRecords(computePRs(kg, scopedWorkouts, allSelected), isKg),
    };
  }, [allSelected, scopedWorkouts, history, programs, isKg]);

  // ── kg → display-unit conversion for the charts ──────────────────────────────
  // All stats are computed in canonical kg; convert the weight/volume-valued
  // outputs to the active unit before plotting. Reps/duration/frequency are not
  // weights and pass through. (Muscle stats go through convertMuscleVolumes;
  // the radar's frequency and set-count load metrics never read the converted
  // volume, so converting unconditionally is harmless.)
  const dw = (n: number) => toDisplayWeight(n, isKg);
  const displayBuckets = useMemo(
    () => (metric === "volume" ? buckets.map((b) => ({ ...b, total: dw(b.total) })) : buckets),
    [buckets, metric, isKg],
  );
  const displayMuscleStats = useMemo(
    () => convertMuscleVolumes(muscleStats, isKg),
    [muscleStats, isKg],
  );
  const displayPrevMuscleStats = useMemo(
    () => convertMuscleVolumes(prevMuscleStats, isKg),
    [prevMuscleStats, isKg],
  );
  const displayExerciseHistory = useMemo(() => displayPoints(exerciseHistory, isKg), [exerciseHistory, isKg]);
  const displayPrs = useMemo(() => (prs ? displayRecords(prs, isKg) : null), [prs, isKg]);

  // ── Comparing two programs ───────────────────────────────────────────────
  // A comparison starts in two picks (user request, 2026-10-16): the first is
  // green (the program on the go, or a finished one), the one it's compared
  // with blue (a finished one), either changed since from its row
  // (utils/programCompare.ts). The day things are read up to is the one the
  // Workout tab is on.
  const todayYMD = useMemo(() => getEffectiveToday(activeProgram, history), [activeProgram, history]);

  // The exercise chart's places: every time the selected day came round, a
  // session or a miss, numbered off the workout cards' own tracks.
  const charting = !!selectedExercise && !!selectedDay;
  const sessionTracks = useMemo(
    () => (charting ? buildSessionTracks(history, programs, todayYMD) : null),
    [charting, history, programs, todayYMD],
  );
  const exerciseSlots = useMemo(() => {
    if (!selectedExercise || !selectedDay || !sessionTracks) return [];
    const exercise = { name: selectedExercise.name, customId: selectedExercise.customId };
    const program = programs.find(p => p.id === selectedDay.programId);
    return exerciseDaySlots({
      exercise,
      points: displayExerciseHistory,
      // The program's every session of it: done on the day in another of
      // them, it wasn't missed.
      programPoints: program ? collectExerciseHistory(history.filter(w => workoutBelongsToProgram(w, program)), exercise) : [],
      history,
      tracks: sessionTracks,
      todayYMD,
      // A day skipped after its last session misses it only while the day
      // has it now.
      planNow: planForDay(program, selectedDay.dayId),
    });
  }, [selectedExercise, selectedDay, programs, displayExerciseHistory, history, sessionTracks, todayYMD]);
  const startGreen = useMemo(() => compareStartGreen(scope, programs, history), [scope, programs, history]);
  const firstPicks = useMemo(() => compareFirstPicks(scope, programs, history), [scope, programs, history]);
  const greenView = useMemo(() => (compare ? findRunView(compare.green, programs, history) : null), [compare, programs, history]);
  const blueView = useMemo(() => (compare ? findRunView(compare.blue, programs, history) : null), [compare, programs, history]);
  const comparing = !!(greenView && blueView);

  // ── The search over every exercise, under All programs (user request,
  // 2026-10-26): the round button on the Exercise Progress heading opens it
  // (hooks/useSectionSearch.ts, which keeps it clear of the keyboard). It
  // closes when the list goes: another scope picked, a comparison started. ─
  // ── The filter dock (components/progress/FilterDock.tsx; user request and
  // picks, 2026-11-15) ── The top buttons are drawn over the page, which
  // holds an unseen ghost of each in its place, measured here: where each
  // rests in the scroll content. They merge into a row of small buttons at
  // the top as the page scrolls (utils/filterDock.ts).
  const [scopeOpen, setScopeOpen] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const backRef = useRef<ViewInstance>(null);
  const compareRef = useRef<ViewInstance>(null);
  const scopeRef = useRef<ViewInstance>(null);
  const rangeRef = useRef<ViewInstance>(null);
  const stopRef = useRef<ViewInstance>(null);
  const greenRef = useRef<ViewInstance>(null);
  const blueRef = useRef<ViewInstance>(null);
  const [dockRests, setDockRests] = useState<Partial<Record<DockKey, Box>>>({});
  const measureDock = useCallback(() => {
    const content = scrollRef.current?.getInnerViewRef?.();
    if (!content) return;
    // Compare's and ✕'s boxes are their touch areas: the circle is 2 in.
    const spare = (COMPARE_HIT - COMPARE_SIZE) / 2;
    const targets: [DockKey, { current: ViewInstance | null }, number][] = [
      ["back", backRef, 0], ["compare", compareRef, spare], ["scope", scopeRef, 0], ["range", rangeRef, 0],
      ["stop", stopRef, spare], ["green", greenRef, 0], ["blue", blueRef, 0],
    ];
    for (const [key, ref, inset] of targets) {
      const view = ref.current;
      if (!view || typeof view.measureLayout !== "function") continue;
      view.measureLayout(content, (x, y, w, h) => {
        const box = { x: x + inset, y: y + inset, w: w - 2 * inset, h: h - 2 * inset };
        setDockRests(prev => {
          const was = prev[key];
          return was && was.x === box.x && was.y === box.y && was.w === box.w && was.h === box.h ? prev : { ...prev, [key]: box };
        });
      }, () => {});
    }
  }, [scrollRef]);
  // The row: under the status bar on the Progress tab; on a client's page,
  // where Compare (✕) already rests, at the top under the page's switch.
  const { width: pageW } = useWindowDimensions();
  const dockPin = comparing ? dockRests.stop : dockRests.compare;
  const dockTop = withTopInset ? insets.top + DOCK_TOP_GAP : (dockPin?.y ?? 0);
  const dockRight = dockPin ? dockPin.x + dockPin.w : pageW - 20;
  // What scrolls the page to a spot lands below the row.
  const dockBottom = dockTop + DOCK_ITEM;

  const allList = scope.kind === "all" && !comparing;
  const exerciseHeadingRef = useRef<ViewInstance>(null);
  const {
    open: searchOpen, query, setQuery, toggle: toggleSearch, close: closeSearch, onKeyboardDown, picked: pickedFromSearch,
    inputRef: searchInputRef, extraPadding: searchPadding,
  } = useSectionSearch({ scrollRef, headingRef: exerciseHeadingRef, topInset: dockBottom, shown: allList });
  // View Progress from My Programs: back to the top, the search put away as
  // another scope picked puts it away. Not animated: the page is coming into
  // view on the tab switch.
  useEffect(() => {
    if (!topScrollRequest) return;
    closeSearch();
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [topScrollRequest, closeSearch]);
  const onSelectAllExercise = useCallback((ex: ExerciseRef) => {
    // Picked from the search: the page goes on down to the chart.
    pickedFromSearch();
    setAllExercise(prev =>
      prev && sameExercise(prev, ex) ? prev : { name: ex.name, ...(ex.customId ? { customId: ex.customId } : {}) },
    );
    setChartScrollRequest(n => n + 1);
  }, [pickedFromSearch]);

  // The sheet: up or not, and its step, which outlasts it closing so its list
  // holds still as it slides away. The first pick waits here for the second.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetStep, setSheetStep] = useState<CompareSheetSide>("first");
  const [firstPick, setFirstPick] = useState<RunRef | null>(null);
  const firstPickView = useMemo(() => (firstPick ? findRunView(firstPick, programs, history) : null), [firstPick, programs, history]);
  // What blue is set beside: green while comparing, else the first pick.
  const blueAgainst = comparing ? greenView : firstPickView ?? startGreen;
  const blueCandidates = useMemo(
    () => compareCandidates(programs, history, blueAgainst?.ref ?? null),
    [programs, history, blueAgainst],
  );
  // Green can be the program on the go, or any finished one but blue.
  const greenCandidates = useMemo(() => {
    const out: ProgramRunView[] = [];
    const active = programs.find(p => p.status === "active");
    const current = active ? programRunViews(active, history).find(v => v.ref.run === "latest") : undefined;
    if (current) out.push(current);
    for (const v of compareCandidates(programs, history, blueView?.ref ?? null)) {
      if (!out.some(o => sameRun(o.ref, v.ref))) out.push(v);
    }
    return out;
  }, [programs, history, blueView]);
  // The button is always there; until there's something to compare, it opens
  // the sheet locked, saying what comparing needs (user request, 2026-10-15).
  const canCompare = firstPicks.length > 0;
  const readiness = useMemo(() => compareReadiness(programs, history), [programs, history]);

  // A program in the comparison that's since been deleted ends it.
  useEffect(() => {
    if (loaded && compare && !comparing) setCompare(null);
  }, [loaded, compare, comparing]);

  const cmp = useMemo(() => {
    if (!greenView || !blueView) return null;
    const span = spanDays(greenView, blueView, compareSpan, todayYMD);
    const whole = spanDays(greenView, blueView, "whole", todayYMD);
    const lifts = compareLifts(greenView, blueView);
    // The days each program missed each lift on: each keeps its place in the
    // lift's row (liftSlots).
    const missed: Record<string, { green: string[]; blue: string[] }> = {};
    for (const l of [...lifts.both, ...lifts.onlyGreen, ...lifts.onlyBlue]) {
      missed[l.key] = {
        green: missedDates(greenView, l, l.green, todayYMD),
        blue: missedDates(blueView, l, l.blue, todayYMD),
      };
    }
    return {
      span,
      whole,
      glance: { green: glanceStats(greenView, span.green, history, todayYMD), blue: glanceStats(blueView, span.blue, history, todayYMD) },
      strength: sharedStrength(lifts.both, compareSpan),
      lifts,
      missed,
    };
  }, [greenView, blueView, compareSpan, todayYMD, history]);

  const cmpNames = useMemo(
    () => (greenView && blueView ? { green: runName(greenView), blue: runName(blueView) } : { green: "", blue: "" }),
    [greenView, blueView],
  );

  const cmpWeeks = useMemo(() => {
    if (!cmp || !greenView || !blueView) return null;
    const conv = (n: number) => (metric === "volume" ? toDisplayWeight(n, isKg) : n);
    const avg = (view: ProgramRunView, days: number) =>
      conv(weeklyTotals(view, days, metric).reduce((s, v) => s + v, 0) / Math.max(1, days / 7));
    return {
      green: weeklyTotals(greenView, cmp.whole.green, metric).map(conv),
      blue: weeklyTotals(blueView, cmp.whole.blue, metric).map(conv),
      averages: { green: avg(greenView, cmp.span.green), blue: avg(blueView, cmp.span.blue) },
    };
  }, [cmp, greenView, blueView, metric, isKg]);

  const cmpRadar = useMemo(() => {
    if (!cmp || !greenView || !blueView) return null;
    return {
      green: convertMuscleVolumes(muscleStatsPerWeek(greenView, cmp.span.green, knownCustoms), isKg),
      blue: convertMuscleVolumes(muscleStatsPerWeek(blueView, cmp.span.blue, knownCustoms), isKg),
    };
  }, [cmp, greenView, blueView, knownCustoms, isKg]);

  const cmpGlance = useMemo(() => {
    if (!cmp) return null;
    const conv = (g: typeof cmp.glance.green) => ({ ...g, volumePerWeekKg: toDisplayWeight(g.volumePerWeekKg, isKg) });
    return { green: conv(cmp.glance.green), blue: conv(cmp.glance.blue) };
  }, [cmp, isKg]);

  // What At a glance covers, in words, both programs named.
  const glanceCaption = useMemo(
    () => (greenView && blueView ? spanCaption(greenView, blueView, compareSpan, todayYMD) : ""),
    [greenView, blueView, compareSpan, todayYMD],
  );

  const selectedLift = useMemo(() => {
    if (!cmp || !compareLift) return null;
    return [...cmp.lifts.both, ...cmp.lifts.onlyGreen, ...cmp.lifts.onlyBlue].find(l => l.key === compareLift) ?? null;
  }, [cmp, compareLift]);
  const selectedLiftView = useMemo(() => {
    if (!cmp || !selectedLift || !greenView || !blueView) return null;
    const green = displayPoints(selectedLift.green, isKg);
    const blue = displayPoints(selectedLift.blue, isKg);
    const missed = cmp.missed[selectedLift.key] ?? { green: [], blue: [] };
    return {
      lift: { ...selectedLift, green, blue },
      // Every time it came round in each, its sessions in the unit shown.
      slots: { green: liftSlots(green, missed.green), blue: liftSlots(blue, missed.blue) },
      prs: {
        green: selectedLift.green.length ? displayRecords(computePRs(selectedLift.green, greenView.sessions, selectedLift), isKg) : null,
        blue: selectedLift.blue.length ? displayRecords(computePRs(selectedLift.blue, blueView.sessions, selectedLift), isKg) : null,
      },
    };
  }, [cmp, selectedLift, greenView, blueView, isKg]);

  const openSheet = (step: CompareSheetSide) => {
    setSheetStep(step);
    setSheetOpen(true);
  };
  // The compare button: the first pick, unless only one program can be green,
  // when the sheet opens on the second with that one green already.
  const startComparing = () => {
    closeSearch();
    if (firstPicks.length === 1) {
      setFirstPick(firstPicks[0].ref);
      openSheet("blue");
    } else {
      setFirstPick(null);
      openSheet("first");
    }
  };
  const onPickRun = (ref: RunRef) => {
    if (sheetStep === "first") {
      setFirstPick(ref);
      setSheetStep("blue");
      return;
    }
    if (sheetStep === "green") {
      setCompare(prev => (prev ? { ...prev, green: ref } : prev));
      return;
    }
    const green = firstPick ?? startGreen?.ref ?? null;
    setCompare(prev => (prev ? { ...prev, blue: ref } : green ? { green, blue: ref } : prev));
  };
  const stopComparing = useCallback(() => {
    setCompare(null);
    setCompareLift(null);
  }, []);
  const onSelectLift = useCallback((key: string) => {
    setCompareLift(key);
    setChartScrollRequest(n => n + 1);
  }, []);

  // ── What comes in the first time it's scrolled into sight
  // (revealOnScroll.ts): the comparison's little exercise charts. Each is
  // measured in the page's content once, again when the content changes size,
  // and checked where the page comes to rest (a drag let go, a fling's end),
  // so it draws out where it can be watched rather than flying past. ─────
  const watched = useRef(new Set<Watched>());
  const scrollTop = useRef(0);
  const checkReveals = useCallback(() => {
    const top = scrollTop.current;
    const bottom = top + viewportH.current;
    if (bottom <= top) return;
    for (const w of [...watched.current]) {
      if (w.y === undefined || w.h === undefined) continue;
      if (w.y < bottom - REVEAL_INSET && w.y + w.h > top) {
        watched.current.delete(w);
        w.onReveal();
      }
    }
  }, []);
  const measureWatched = useCallback((w: Watched) => {
    const content = scrollRef.current?.getInnerViewRef?.();
    if (!content || typeof w.view.measureLayout !== "function") return;
    w.view.measureLayout(content, (_x, y, _w, h) => {
      w.y = y;
      w.h = h;
      checkReveals();
    }, () => {});
  }, [checkReveals]);
  const revealWatcher = useMemo<RevealWatcher>(() => ({
    watch: (view, onReveal) => {
      const w: Watched = { view, onReveal };
      watched.current.add(w);
      measureWatched(w);
      return () => {
        watched.current.delete(w);
      };
    },
  }), [measureWatched]);
  const onScrollStop = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollTop.current = e.nativeEvent.contentOffset.y;
    if (watched.current.size > 0) checkReveals();
  }, [checkReveals]);
  // Let go part way through the filter dock's merge, the page glides on to
  // the nearer end, so the buttons are never left half merged (the mockup's
  // "finish the merge when you let go"). The last to merge decides.
  const dockLastSpan = useRef<{ from: number; to: number } | null>(null);
  const settleDock = useCallback((y: number) => {
    const span = dockLastSpan.current;
    const target = span ? settleTarget(y, span.from, span.to) : null;
    if (target !== null) scrollRef.current?.scrollTo?.({ y: target, animated: true });
  }, [scrollRef]);
  // On the Progress tab a scroll down tucks the tab bar away, and the page
  // back at its top brings it back (hooks/useTabBarCollapse.ts); pushed over
  // the tabs, these do nothing.
  const tabBarScroll = useTabBarScroll();
  const onDragEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    tabBarScroll.onScrollEndDrag(e);
    onScrollStop(e);
    // A fling goes on: its end decides.
    if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) settleDock(e.nativeEvent.contentOffset.y);
  }, [onScrollStop, settleDock, tabBarScroll]);
  const onFlingEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    tabBarScroll.onMomentumScrollEnd(e);
    onScrollStop(e);
    settleDock(e.nativeEvent.contentOffset.y);
  }, [onScrollStop, settleDock, tabBarScroll]);

  /** Where the chart's section sits in the page's content, read from the
   *  layout as it stands NOW. Its last onLayout isn't enough: a section that
   *  has just appeared may not have reported one yet, and a day opening above
   *  it (a UI-thread height tween) moves it without ever re-firing it, so the
   *  page used to stay put, or stop short of the chart (user report,
   *  2026-10-12). The last onLayout is only the fallback. */
  const measureChart = useEffectEvent((then: (y: number, h: number) => void) => {
    const section = exerciseSectionRef.current;
    if (!section) return; // no chart showing: nowhere to go
    const fallback = () => then(exerciseSectionY.current, exerciseSectionH.current);
    const content = scrollRef.current?.getInnerViewRef?.();
    if (!content || typeof section.measureLayout !== "function") return fallback();
    section.measureLayout(content, (_x, y, _w, h) => then(y, h), fallback);
  });

  /** Scrolls to the chart's section, at `y` and `h` tall in the content. */
  const frameChart = useEffectEvent((y: number, h: number) => {
    const node: any = scrollRef.current;
    const viewH = viewportH.current;
    if (h > 0 && viewH > 0) {
      // Bottom-anchored: scroll the LEAST amount that still leaves the
      // section's bottom (the "See Exercise History" CTA) clear of what covers
      // the foot of the page (the tab bar, and the workout bar during a
      // workout), plus a breathing gap. This keeps as much of the day list
      // above visible as possible. Capped so the section's top never
      // disappears under the header gradient: on screens too short for both,
      // the top wins (the bars are translucent, so a grazed CTA stays legible).
      const needed = y + h - (viewH - coveredBottom);
      const cap = y - (dockBottom + 16);
      node?.scrollTo?.({ y: Math.max(0, Math.min(needed, cap)), animated: true });
    } else {
      // No size to go by: the section's top just under the filter dock.
      node?.scrollTo?.({ y: Math.max(0, y - (dockBottom + 16)), animated: true });
    }
  });

  // A tap on an exercise takes the page down to its chart, once the chart is
  // in the layout (the frame after the tap's render), and then once more if
  // it has moved since: a day still opening above it, or the chart's own
  // first layout. Only a tap asks, never a remembered selection.
  useEffect(() => {
    if (!chartScrollRequest) return;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      measureChart((y, h) => {
        if (y <= 0) return;
        frameChart(y, h);
        settle = setTimeout(() => {
          measureChart((y2, h2) => {
            if (y2 > 0 && (Math.abs(y2 - y) > 4 || Math.abs(h2 - h) > 4)) frameChart(y2, h2);
          });
        }, CHART_SETTLE_MS);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (settle) clearTimeout(settle);
    };
  }, [chartScrollRequest]);

  const onSelectExercise = useCallback((day: ProgramDayRef, ex: ExerciseRef) => {
    // A same-pair reselect keeps the previous object, so the chart's data
    // isn't worked out again; the page still scrolls down to it, which is what
    // tapping an exercise does whether or not it was chosen already.
    setSelectedExercise(prev =>
      prev && prev.dayKey === day.key && sameExercise(prev, ex)
        ? prev
        : { dayKey: day.key, name: ex.name, ...(ex.customId ? { customId: ex.customId } : {}) },
    );
    setChartScrollRequest(n => n + 1);
  }, []);

  const showNoActiveProgramHint = scope.kind === "current" && !hasCurrentProgram;
  // A client's page starts right under its Progress / Journal / Programs
  // switch, its Compare row the first thing (see below).
  const topPad = withTopInset ? insets.top + 50 : title === "" ? 0 : 16;
  // Clear of the workout bar too while it shows (constants/floatingBars.ts).
  const botPad = scrollEndPadding(bottomPadding ?? (insets.bottom + 140), barsReach);

  // The dock's buttons: the filters and Compare, or comparing, the two
  // programs and ✕. Each big one wears its page button's own face.
  const rangeOption = RANGE_OPTIONS.find(o => o.key === range) ?? RANGE_OPTIONS[0];
  const sizeOf = (b?: Box) => (b ? { width: b.w, height: b.h } : null);
  const round = { w: DOCK_ITEM, h: DOCK_ITEM };
  const pageDockItems: DockItem[] = comparing && greenView && blueView ? (() => {
    const greenRun = { name: cmpNames.green, status: greenView.finished ? runDates(greenView, todayYMD) : runStatus(greenView, todayYMD) };
    const blueRun = { name: cmpNames.blue, status: runDates(blueView, todayYMD) };
    return [
      {
        key: "green", kind: "merge", rest: dockRests.green ?? null, glassOnLeave: true,
        bigFace: <View style={[COMPARE_ROW_FACE, sizeOf(dockRests.green)]}><CompareRowFace side="green" program={greenRun} /></View>,
        smallFace: <><View style={[styles.dockDot, { backgroundColor: ACCT }]} /><Text style={[styles.dockName, { color: t.tp }]}>{greenRun.name}</Text></>,
        onPress: () => openSheet("green"), accessibilityLabel: compareRowA11y("green", greenRun),
      },
      {
        key: "blue", kind: "merge", rest: dockRests.blue ?? null, glassOnLeave: true,
        bigFace: <View style={[COMPARE_ROW_FACE, sizeOf(dockRests.blue)]}><CompareRowFace side="blue" program={blueRun} /></View>,
        smallFace: <><View style={[styles.dockRing, { borderColor: compareBlue(isDark) }]} /><Text style={[styles.dockName, { color: t.tp }]}>{blueRun.name}</Text></>,
        onPress: () => openSheet("blue"), accessibilityLabel: compareRowA11y("blue", blueRun),
      },
      {
        key: "stop", kind: "pin", rest: dockRests.stop ?? null, small: round,
        smallFace: <Ionicons name="close" size={20} color={t.tp} />,
        onPress: stopComparing, accessibilityLabel: "Stop comparing",
      },
    ];
  })() : [
    {
      key: "scope", kind: "merge", rest: dockRests.scope ?? null, small: round,
      bigFace: (
        <View style={[glassContentStyle(true, true, PILL_H_XS), PROGRAM_SCOPE_FACE, sizeOf(dockRests.scope)]}>
          <ProgramScopeFace scope={scope} programs={programs} />
        </View>
      ),
      // The program's layers, its dot as the big button's (green for a program).
      smallFace: (
        <View>
          <Ionicons name="layers-outline" size={20} color={t.ts} />
          <View style={[styles.dockScopeDot, { backgroundColor: scope.kind === "all" || scope.kind === "custom" ? t.ts : ACCT }]} />
        </View>
      ),
      onPress: () => setScopeOpen(true), accessibilityLabel: programScopeA11y(scopeLabel(scope, programs)),
    },
    {
      key: "range", kind: "merge", rest: dockRests.range ?? null, small: round,
      bigFace: (
        <View style={[glassContentStyle(true, false, PILL_H_XS), DROPDOWN_BAR_FACE, sizeOf(dockRests.range)]}>
          <DropdownBarFace label={rangeOption.shortLabel ?? rangeOption.label} leadingIcon="calendar-outline" />
        </View>
      ),
      smallFace: <Ionicons name="calendar-outline" size={19} color={t.ts} />,
      onPress: () => setRangeOpen(true), accessibilityLabel: `Time range: ${rangeOption.label}. Tap to change.`,
    },
    ...(!comparing ? [{
      key: "compare", kind: "pin" as const, rest: dockRests.compare ?? null, small: round,
      smallFace: <CompareMark />,
      onPress: startComparing, accessibilityLabel: "Compare programs",
    }] : []),
  ];
  // The way back, before the title, joins them: held at the row's left as
  // Compare (✕) is at its right, so it's in reach wherever you are.
  const showBack = !!onBack && title !== "";
  const dockItems: DockItem[] = onBack && showBack ? [{
    key: "back", kind: "lead", rest: dockRests.back ?? null, small: round,
    smallFace: <Ionicons name="chevron-back" size={22} color={t.tp} />,
    onPress: onBack, accessibilityLabel: "Go back",
  }, ...pageDockItems] : pageDockItems;
  // The dock draws them once every one's place is measured; the page shows
  // its own till then, so a button is never missing.
  const dockLive = dockItems.length > 0 && dockItems.every(it => it.rest);
  // The merge the page glides to the end of when let go part way: the last's.
  const lastSpan = dockItems.reduce<{ from: number; to: number } | null>((last, it) => {
    if (it.kind !== "merge" || !it.rest) return last;
    const span = mergeSpan(it.rest.y, dockTop);
    return !last || span.to > last.to ? span : last;
  }, null);
  useEffect(() => { dockLastSpan.current = lastSpan; }, [lastSpan?.from, lastSpan?.to]);

  const Wrapper: any = asScreen ? FadeScreen : View;
  const wrapperProps = asScreen ? { style: { backgroundColor: t.bg } } : { style: { flex: 1, backgroundColor: t.bg } };

  return (
    <Wrapper {...wrapperProps}>
      {asScreen && withTopInset && (
        <Animated.View pointerEvents="none" style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}>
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
        </Animated.View>
      )}

      {/* The top buttons, drawn over the page once it has measured where each
          rests; until then (or if it can't) the page shows its own. */}
      {dockLive ? <FilterDock items={dockItems} scroll={dockScroll} top={dockTop} right={dockRight} /> : null}

      <RevealOnScrollContext.Provider value={revealWatcher}>
      <Animated.ScrollView
        ref={scrollRef as any}
        showsVerticalScrollIndicator={false}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        onLayout={e => {
          viewportH.current = e.nativeEvent.layout.height;
          checkReveals();
        }}
        onContentSizeChange={() => watched.current.forEach(measureWatched)}
        // Without it the keyboard takes the first tap on a search match.
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, { paddingTop: topPad, paddingBottom: botPad + searchPadding }]}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true, listener: tabBarScroll.onScroll })}
        onScrollBeginDrag={tabBarScroll.onScrollBeginDrag}
        onScrollToTop={tabBarScroll.onScrollToTop}
        onScrollEndDrag={onDragEnd}
        onMomentumScrollEnd={onFlingEnd}
        scrollEventThrottle={16}
        refreshControl={refreshControl}
      >
        {title !== "" ? (
          <View style={[styles.titleRow, styles.titleRowSplit]}>
            <View style={styles.titleLead}>
              {/* Back to where View Progress was tapped, this visit only
                  (utils/progressReturn.ts). */}
              {showBack ? (
                <View ref={backRef} onLayout={measureDock}>
                  <BackButton inline ghost={dockLive} onPress={onBack} />
                </View>
              ) : null}
              <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
            </View>
            {/* The circle laid out, its touch area's spare taken off every
                side, so it sits where the Trainer tab's buttons sit beside its
                title: 20 in, the row no taller than the circle (user request,
                2026-11-12: going between the two tabs, the header jumped). */}
            {!comparing ? (
              <View ref={compareRef} onLayout={measureDock} style={styles.compareInTitle}>
                <CompareButton ghost={dockLive} onPress={startComparing} />
              </View>
            ) : null}
          </View>
        ) : !comparing ? (
          // A trainer's client page has no title: Compare has the title row's
          // place to itself, at its right, close under the page's switch, and
          // the filters below are the Progress tab's (user requests,
          // 2026-11-06, after trying the program pill on a row of its own and
          // then as wide as its name). Comparing, the header's ✕ takes the
          // same place.
          <View style={styles.compareRow}>
            <View ref={compareRef} onLayout={measureDock}>
              <CompareButton ghost={dockLive} onPress={startComparing} />
            </View>
          </View>
        ) : null}

        {/* Comparing under the page title, the header is pulled up: its label
            row is as tall as the ✕'s 44pt touch area, which left "Comparing"
            well below the title (user report, 2026-10-28). On a client's page
            it starts where the Compare row was, its ✕ where Compare was, and
            the filters sit close under that row. */}
        <View style={{ marginTop: title !== "" ? (comparing ? -4 : 18) : (comparing ? 0 : 10) }} onLayout={measureDock}>
          {comparing && greenView && blueView ? (
            // Comparing: the two programs in place of the filters. Each
            // program is read whole, so there's no time range. A finished
            // program says when it ran, which tells two of one name apart;
            // the one going says where it's up to.
            <CompareHeader
              green={{ name: cmpNames.green, status: greenView.finished ? runDates(greenView, todayYMD) : runStatus(greenView, todayYMD) }}
              blue={{ name: cmpNames.blue, status: runDates(blueView, todayYMD) }}
              onChangeGreen={() => openSheet("green")}
              onChangeBlue={() => openSheet("blue")}
              onStop={stopComparing}
              ghost={dockLive}
              stopRef={stopRef}
              greenRef={greenRef}
              blueRef={blueRef}
              onLayout={measureDock}
            />
          ) : (
            // The page's two filters: which program, and over what dates. Both
            // apply to the Volume and Strength cards alike.
            <View style={styles.filterRow} onLayout={measureDock}>
              {/* Ghosts: the dock draws the buttons, and opens these sheets. */}
              <View ref={scopeRef} onLayout={measureDock} style={styles.scopeSlot}>
                <ProgramScopePicker
                  ghost={dockLive}
                  open={scopeOpen}
                  onOpenChange={setScopeOpen}
                  scope={scope}
                  programs={programs}
                  history={history}
                  onChange={s => { setScope(s); setScopeFallbackNote(null); closeSearch(); }}
                  hasCustom={hasCustom}
                />
              </View>
              <View ref={rangeRef} onLayout={measureDock}>
                <DropdownPicker<RangeKey>
                  ghost={dockLive}
                  open={rangeOpen}
                  onOpenChange={setRangeOpen}
                  value={range}
                  options={RANGE_OPTIONS}
                  onChange={pickRange}
                  sheetTitle="Time range"
                  size="bar"
                  leadingIcon="calendar-outline"
                />
              </View>
            </View>
          )}
          {scopeFallbackNote && !comparing ? (
            <View style={{ marginHorizontal: 20, marginTop: 8 }}>
              <Text style={[styles.note, { color: accentTextColor(isDark) }]}>{scopeFallbackNote}</Text>
            </View>
          ) : null}
        </View>

        {comparing && cmp && cmpGlance && cmpWeeks && cmpRadar && greenView ? (
          <>
            <CompareGlanceCard
              names={cmpNames}
              green={cmpGlance.green}
              blue={cmpGlance.blue}
              strength={cmp.strength}
              span={compareSpan}
              onSpanChange={setCompareSpan}
              caption={glanceCaption}
              unit={unit}
            />
            <CompareWeeksChart
              green={cmpWeeks.green}
              blue={cmpWeeks.blue}
              averages={cmpWeeks.averages}
              greenCurrentWeek={greenView.finished ? null : weekOfDay(cmp.whole.green)}
              names={cmpNames}
              metric={metric}
              onMetricChange={setMetric}
              unit={unit}
            />
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeader, { color: t.tp }]}>Strength</Text>
            </View>
            <StrengthRadarChart
              stats={cmpRadar.green}
              unit={unit}
              windowDays={7}
              rangeLabel=""
              currentLegend=""
              previousLegend=""
              metric={strengthMetric}
              onMetricChange={setStrengthMetric}
              compare={{ stats: cmpRadar.blue, greenName: cmpNames.green, blueName: cmpNames.blue }}
            />
            <CompareLiftList
              // Another pair of programs: its little charts draw out afresh.
              key={`${greenView.ref.programId}|${greenView.ref.run}|${blueView?.ref.programId}|${blueView?.ref.run}`}
              lifts={cmp.lifts}
              missed={cmp.missed}
              names={cmpNames}
              selected={compareLift}
              onSelect={onSelectLift}
              customExercises={knownCustoms}
              muscle={compareMuscle}
              onMuscleChange={setCompareMuscle}
              showAll={compareShowAll}
              onShowAllChange={setCompareShowAll}
              onlyOpen={compareOnlyOpen}
              onOnlyOpenChange={setCompareOnlyOpen}
            />
          </>
        ) : showNoActiveProgramHint && loaded ? (
          <NeuCard dark={isDark} radius={16} style={{ marginHorizontal: 20, marginTop: 16 }}>
            <View style={styles.hintInner}>
              <DumbbellIcon size={26} color={t.ts} />
              <Text style={[styles.hintText, { color: t.ts }]}>
                Set an active program to see this view, or switch to “All programs”.
              </Text>
            </View>
          </NeuCard>
        ) : (
          <>
            <VolumeBarChart
              buckets={displayBuckets}
              unit={unit}
              slotsCount={volumeSlotsCount}
              rangeText={volumeRangeText}
              metric={metric}
              onMetricChange={setMetric}
            />
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeader, { color: t.tp }]}>Strength</Text>
            </View>
            <StrengthRadarChart
              stats={displayMuscleStats}
              prevStats={displayPrevMuscleStats}
              unit={unit}
              windowDays={radarWindowDays}
              rangeLabel={rangeOpt.label}
              currentLegend={rangeOpt.currentLegend}
              previousLegend={rangeOpt.previousLegend}
              metric={strengthMetric}
              onMetricChange={setStrengthMetric}
            />
            {scope.kind === "all" ? (
              <AllExercisesList
                rows={allRows}
                customExercises={knownCustoms}
                selected={allExercise}
                onSelect={onSelectAllExercise}
                expandedMuscle={expandedMuscle}
                onExpandedMuscleChange={setExpandedMuscle}
                searchOpen={searchOpen}
                query={query}
                onQueryChange={setQuery}
                onToggleSearch={toggleSearch}
                searchInputRef={searchInputRef}
                headingRef={exerciseHeadingRef}
              />
            ) : (
              <DayExerciseList
                days={daysInScope}
                workouts={scopedWorkouts}
                selectedExercise={selectedExercise}
                onSelectExercise={onSelectExercise}
                customExercises={knownCustoms}
                expandedDay={expandedDay}
                onExpandedDayChange={setExpandedDay}
              />
            )}
          </>
        )}

        {comparing && cmp && selectedLiftView && compare ? (
          <View
            ref={exerciseSectionRef}
            onLayout={e => {
              exerciseSectionY.current = e.nativeEvent.layout.y;
              exerciseSectionH.current = e.nativeEvent.layout.height;
            }}
          >
            <CompareExerciseCard
              lift={selectedLiftView.lift}
              slots={selectedLiftView.slots}
              names={cmpNames}
              prs={selectedLiftView.prs}
              metric={exerciseMetric}
              onMetricChange={setExerciseMetric}
              unit={unit}
              clientId={clientId}
              seriesKey={`${compare.green.programId}|${compare.green.run}|${compare.blue.programId}|${compare.blue.run}|${selectedLiftView.lift.key}`}
            />
          </View>
        ) : allList && allSelected && allChart ? (
          <View
            ref={exerciseSectionRef}
            onLayout={e => {
              exerciseSectionY.current = e.nativeEvent.layout.y;
              exerciseSectionH.current = e.nativeEvent.layout.height;
            }}
          >
            <ExerciseProgressionChart
              exerciseName={allSelected.name}
              customId={allSelected.customId}
              allPrograms
              history={allChart.points}
              slots={allChart.slots}
              prs={allChart.prs}
              unit={unit}
              clientId={clientId}
              metric={exerciseMetric}
              onMetricChange={setExerciseMetric}
            />
          </View>
        ) : !comparing && selectedExercise && selectedDay && displayPrs ? (
          <View
            ref={exerciseSectionRef}
            onLayout={e => {
              exerciseSectionY.current = e.nativeEvent.layout.y;
              exerciseSectionH.current = e.nativeEvent.layout.height;
            }}
          >
            <ExerciseProgressionChart
              exerciseName={selectedExercise.name}
              customId={selectedExercise.customId}
              dayName={selectedDay.label}
              dayId={selectedDay.dayId}
              programId={selectedDay.programId}
              customDay={selectedDay.custom?.key}
              history={displayExerciseHistory}
              slots={exerciseSlots}
              prs={displayPrs}
              unit={unit}
              clientId={clientId}
              metric={exerciseMetric}
              onMetricChange={setExerciseMetric}
            />
          </View>
        ) : null}
      </Animated.ScrollView>
      </RevealOnScrollContext.Provider>

      <CompareSheet
        side={sheetOpen ? sheetStep : null}
        options={sheetStep === "first" ? firstPicks : sheetStep === "green" ? greenCandidates : blueCandidates}
        selected={
          sheetStep === "first" ? firstPick ?? startGreen?.ref ?? null
            : sheetStep === "green" ? greenView?.ref ?? null
              : blueView?.ref ?? null
        }
        other={sheetStep === "green" ? blueView : sheetStep === "blue" ? blueAgainst : null}
        todayYMD={todayYMD}
        locked={!comparing && !canCompare ? readiness : null}
        forClient={!!clientId}
        onPick={onPickRun}
        onBack={() => setSheetStep("first")}
        onClose={() => setSheetOpen(false)}
      />

      {/* The keyboard's down key, for the exercise search: it closes the
          search too. Renders nothing without a keyboard. */}
      {allList ? <KeyboardDismissButton onPress={onKeyboardDown} /> : null}
    </Wrapper>
  );
}

const styles = StyleSheet.create({
  topGradient: { position: "absolute", left: 0, right: 0, zIndex: 5 },
  scroll: { paddingTop: 0 },
  // The tab title as every tab has it, Home's greeting: 28pt bold, 20pt in,
  // level with the cards (user decision, 2026-10-21; it was 32pt at 24pt).
  titleRow: { paddingHorizontal: 20, marginBottom: 8 },
  titleRowSplit: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  // The back button (when there's a way back) and the title, at the left.
  titleLead: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 },
  // Compare beside the title as a 40pt circle in the layout (components/
  // trainer/HubTitle.tsx's buttons): its 44pt touch area's 2pt spare taken
  // off each side.
  compareInTitle: { margin: -(COMPARE_HIT - COMPARE_SIZE) / 2 },
  filterRow: { flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 20 },
  // The program filter's place: the row's spare width, as its pill took.
  scopeSlot: { flex: 1 },
  // The dock's small faces (components/progress/FilterDock.tsx).
  dockScopeDot: { position: "absolute", top: -1, right: -3, width: 8, height: 8, borderRadius: 4 },
  dockDot: { width: 10, height: 10, borderRadius: 5 },
  dockRing: { width: 10, height: 10, borderRadius: 5, borderWidth: 2.5 },
  // A program's name whole, wrapping in its pill (never cut short).
  dockName: { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 15 },
  // A client's page's Compare, alone at the right: its touch area pulled out
  // by its spare so the circle ends 20 in, over the time range's end (as the
  // Comparing header's ✕ does).
  compareRow: { flexDirection: "row", justifyContent: "flex-end", marginRight: 20 - (COMPARE_HIT - COMPARE_SIZE) / 2 },
  title: { fontFamily: FontFamily.bold, fontSize: 28, marginTop: 2 },
  sectionHeaderRow: { paddingHorizontal: 20, marginTop: 28 },
  sectionHeader: { fontFamily: FontFamily.bold, fontSize: 24 },
  note: { fontFamily: FontFamily.semibold, fontSize: 12 },
  hintInner: { padding: 16, alignItems: "center", gap: 8 },
  hintText: { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center" },
});
