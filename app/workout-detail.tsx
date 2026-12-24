import { Fragment, type ReactNode, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  type ScrollViewInstance,
  type TextInputInstance,
} from "react-native";
import { TouchableOpacity } from "../components/Touchables";
import Reanimated from "react-native-reanimated";
import { Svg, Path } from "react-native-svg";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFloatingBarsReach, usePinnedLift } from "../hooks/useFloatingBars";
import { useRouter, useLocalSearchParams, usePreventRemove } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NeuCard from "../components/NeuCard";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";
import GlassButton from "../components/GlassButton";
import CollapsibleCard from "../components/CollapsibleCard";
import ExercisePicker from "../components/ExercisePicker";
import ExerciseSheet, { type SheetSet } from "../components/ExerciseSheet";
import { RevealWhen } from "../components/ExpandReveal";
import NumberBadge, { EXERCISE_HEADER, EXERCISE_NAME_LINE, ON_FIRST_LINE } from "../components/NumberBadge";
import PopInOut from "../components/PopInOut";
import PrTrophy from "../components/PrTrophy";
import ReorderExercisesSheet from "../components/ReorderExercisesSheet";
import SessionHeader from "../components/SessionHeader";
import SessionNotesCard from "../components/SessionNotesCard";
import SquarePenIcon from "../components/SquarePenIcon";
import ExerciseNotesField from "../components/ExerciseNotesField";
import SupersetLink from "../components/SupersetLink";
import FadeScreen from "../components/FadeScreen";
import AuroraBackdrop from "../components/AuroraBackdrop";
import TrashIcon from "../components/TrashIcon";
import TimeEditSheet from "../components/TimeEditSheet";
import WorkoutAchievements from "../components/WorkoutAchievements";
import { stampSession } from "../components/TimeWheelPicker";
import { APP_LIGHT, APP_DARK, FontFamily, DANGER_BRIGHT, ON_FILL, accentTextColor, dangerTextColor, dropTextColor } from "../constants/theme";
import { setInputSurface } from "../constants/buttons";
import { ABOVE_KEYBOARD_TOOLS, BAR_INSET_X, scrollEndPadding } from "../constants/floatingBars";
import { SessionCueLine, SkippedRow } from "../components/ChangeCue";
import { sessionChanges } from "../utils/exerciseChanges";
import { useFieldAboveKeyboard } from "../hooks/useFieldAboveKeyboard";
import { useKeyboardFirst } from "../hooks/useKeyboardFirst";
import { useSheetReturn } from "../hooks/useSheetReturn";
import {
  PROGRAMS_KEY,
  WORKOUT_HISTORY_KEY,
  WORKOUT_DATES_KEY,
  type CompletedWorkout,
  type SavedProgram,
} from "../constants/programs";
import { CUSTOM_KEY, type CustomExercise } from "../constants/exercises";
import { scheduleCloudPush } from "../lib/syncManager";
import { inTurn, readList, writeList } from "../utils/storage";
import { sayNotSaved } from "../utils/saveFailed";
import { noteDeleted } from "../utils/syncLocal";
import { reopenIfUnfinished } from "../utils/programFinish";
import { useUnit } from "../contexts/UnitContext";
import { useClientUnit } from "../hooks/useClientUnit";
import { unitLabel, unitOf, typedNumber } from "../utils/units";
import { dropSetFits, effortMark, isDropSet, kindInWords, kindTapsOf, marksInWords, setLabels, tapKindAt, withEffort, type KindTap } from "../utils/setMarks";
import {
  addedExercise, editChanged, forHistory, inUnit, makeRowId, openExercises, savedEdit, withHoldSwitched, withoutSetId, withSetAdded,
  withSetTapped, type OpenExercise,
} from "../utils/loggedEdit";
import type { RowKind } from "../utils/setRows";
import { useSetLogging } from "../hooks/useSetLogging";
import { useTheme } from "../contexts/ThemeContext";
import { loadCachedClientData } from "../utils/trainerStore";
import { finishedSessionPrevNotes, prevFromName, swapOrigin } from "../utils/workout";
import { customIdForName } from "../utils/customExercises";
import { exercisePageParams } from "../utils/customExerciseDetails";
import { fromYMD, sessionTimes, todayYMD, toYMD } from "../utils/dates";
import { displayWorkoutName } from "../utils/programDays";
import { achievementsForWorkout, prSetsOfWorkout, repPrRowsOfWorkout } from "../utils/achievements";
import { repPrSetsOfWorkout } from "../utils/repPrs";
import {
  joinSuperset, leaveSuperset, moveKeepingSupersets, supersetChoicesFor, supersetLines, supersetPlaces,
} from "../utils/supersets";

/** Where the line joining a superset's cards runs (components/SupersetLink.tsx):
 *  through the centre of each card's number circle, the card's 18pt padding
 *  plus half the 32pt NumberBadge. The gap is the card's 20pt bottom margin. */
const SUPERSET_LINE_X = 34;
const EX_CARD_GAP = 20;
/** A set's row, which a set just added opens to. */
const SET_ROW_H = 56;
/** The room a card's shadow has as it glides shut: the page's side padding. */
const CARD_ROOM = 20;

/** A card the saved session never did: shut (its Skipped row in its place)
 *  but while the workout's edited. Any other card as it is. */
function ShutWhenLeft({ left, open, children }: { left: boolean; open: boolean; children: ReactNode }) {
  return left ? <RevealWhen open={open} bleed={CARD_ROOM}>{children}</RevealWhen> : <>{children}</>;
}
/** The exercise sheet's sets while it's open on nothing. */
const NO_SETS: readonly SheetSet[] = [];
const NO_TAPS: readonly (KindTap | null)[] = [];
// A set's row never closes itself: sets go from the exercise sheet.
const NOOP = () => {};

const WARMUP_ORANGE = "#ffbf0f";
/** The floating + while editing, a size up from the buttons at the top. */
const ADD_SIZE = 44;

// ─── KeyboardDismissIcon ──────────────────────────────────────────────────────

function KeyboardDismissIcon({ color }: { color: string }) {
  return (
    <Svg width={34} height={29} viewBox="0 0 26 22" fill="none">
      <Path d="M2 2.5C2 1.67 2.67 1 3.5 1h19c.83 0 1.5.67 1.5 1.5v10c0 .83-.67 1.5-1.5 1.5h-19C2.67 14 2 13.33 2 12.5v-10z" stroke={color} strokeWidth="1.4"/>
      <Path d="M6 5.5h1.2M10 5.5h1.2M14 5.5h1.2M18 5.5h1.2M6 8.5h1.2M10 8.5h1.2M14 8.5h1.2M18 8.5h1.2M8 11.5h10" stroke={color} strokeWidth="1.5" strokeLinecap="round"/>
      <Path d="M13 16v4M10.5 18.5l2.5 2.5 2.5-2.5" stroke={color} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
    </Svg>
  );
}

// ─── Writes ────────────────────────────────────────────────────────────────────

// This page's writes to the history (a save, the session notes, the notes
// saved as the page goes, a delete) each take their turn with every other
// change to the lists (utils/storage.ts inTurn): two at once, the second
// landed over the first and took its change away. A write as the page goes
// still waits its turn.

/** One session of the history changed as it's stored now, so a change made
 *  to it elsewhere since the page read it stays (its saved workout, another
 *  phone's edit). Nothing written when it's gone or unchanged. Throws if
 *  storage does. */
function changeSavedSession(id: string, change: (w: CompletedWorkout) => CompletedWorkout): Promise<void> {
  return inTurn(async () => {
    const history = await readList<CompletedWorkout>(WORKOUT_HISTORY_KEY);
    let changed = false;
    const next = history.map(w => {
      if (w.id !== id) return w;
      const c = change(w);
      if (c !== w) changed = true;
      return c;
    });
    if (!changed) return;
    await writeList(WORKOUT_HISTORY_KEY, next);
    scheduleCloudPush();
  });
}

/** Session notes as they're saved: none when only spaces. */
const notesToSave = (typed: string): string | undefined => (typed.trim() ? typed : undefined);

// ─── WorkoutDetailScreen ───────────────────────────────────────────────────────

export default function WorkoutDetailScreen() {
  /**
   * `edit=1` opens straight into edit mode.
   *
   * Set by the Workout tab's "Edit Workout" button, which is a request to edit,
   * not to look: landing read-only meant finishing a session, tapping Edit
   * Workout, and then having to find a second Edit in the top right before a
   * single number could be changed. Every other route here — a card on Home, a
   * day in the journal calendar, a PR tile — is a view, and stays one.
   *
   * `clientId` makes it a TRAINER reading a client's session, opened from the
   * client page's Journal tab. Same screen on purpose, so a trainer sees the
   * workout exactly as the client does (weights in the viewer's unit), but
   * read-only: nothing here may write it, since it isn't this account's
   * history. The workout comes from the copy the client page just loaded.
   */
  const { id, edit, clientId } = useLocalSearchParams<{ id: string; edit?: string; clientId?: string }>();
  const readOnly = !!clientId;
  const router = useRouter();
  const { isDark } = useTheme();
  // Which way a set's effort reads (Settings' Effort As).
  const setLogging = useSetLogging();
  const { isKg: ownIsKg } = useUnit();
  // A client's workout reads in the unit THEY log in (0036), exactly as on
  // their phone, rather than converted into the trainer's.
  const clientIsKg = useClientUnit(clientId);
  const isKg = clientIsKg ?? ownIsKg;

  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  // The + pinned while editing stands on the workout bar while it shows.
  const { lift: pinnedLift, liftStyle: pinnedStyle } = usePinnedLift(insets.bottom + 24);
  const t = isDark ? APP_DARK : APP_LIGHT;

  const [workout, setWorkout]               = useState<CompletedWorkout | null>(null);
  // The whole history this workout was read from: what it earned is measured
  // against the sessions completed before it.
  const [history, setHistory]               = useState<CompletedWorkout[]>([]);
  const [isEditing, setIsEditing]           = useState(false);
  // Its exercises as the page draws them (utils/loggedEdit.ts): `opened` as
  // they're saved, in kg, and `edited` the ones being changed, in the unit
  // they're read in, taken from them as an edit starts. Each exercise has a key
  // and each set an id of its own, kept through an edit and its save, so a
  // card, a row and the box typed in are always the same exercise's, whatever's
  // moved, added or taken out round them. Cards were keyed by position, so a
  // reorder handed the first card's notes box, still sized for a five-line
  // note, an empty one: a multiline TextInput doesn't shrink when its text is
  // replaced rather than typed.
  const [opened, setOpened]                 = useState<OpenExercise[]>([]);
  const [edited, setEdited]                 = useState<OpenExercise[]>([]);
  // Editable session time (start = completedAt - duration; end = completedAt).
  const [editedCompletedAt, setEditedCompletedAt] = useState("");
  const [editedDurationSeconds, setEditedDurationSeconds] = useState(0);
  const [timeSheetOpen, setTimeSheetOpen]   = useState(false);
  const [reorderOpen, setReorderOpen]       = useState(false);
  // Each by its key: the exercise ···'s sheet is open on, and the one Change is
  // replacing.
  const [sheetKey, setSheetKey]             = useState<string | null>(null);
  const [changingKey, setChangingKey]       = useState<string | null>(null);
  // Add-exercise flow (edit mode): shares the ExercisePicker with change-exercise;
  // this flag switches it to multi-select append.
  const [addingExercise, setAddingExercise] = useState(false);
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  // Your programs: which day this workout was, so its exercises' notes from
  // the session before it are that day's, and what to call another's.
  const [programs, setPrograms] = useState<SavedProgram[]>([]);
  // The set just added, whose row opens.
  const [addedSet, setAddedSet]             = useState<string | null>(null);
  // Workout-level session notes. Edited + persisted independently of the exercise
  // edit/save flow, as their card shuts (components/SessionNotesCard.tsx).
  const [editedSessionNotes, setEditedSessionNotes] = useState("");
  // The exercises removed, closing before they go.
  const [collapsing, setCollapsing] = useState<ReadonlySet<string>>(new Set());
  const startCollapse = (key: string) => setCollapsing(prev => new Set(prev).add(key));
  const [kbHeight, setKbHeight] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const nextFnRef = useRef<(() => void) | null>(null);
  const prevFnRef = useRef<(() => void) | null>(null);
  const inputRefs = useRef<Record<string, TextInputInstance | null>>({});

  // Every field on this page is in the list (session notes, names, sets,
  // exercise notes), so each one that focuses is scrolled clear of the keyboard
  // and its tools (hooks/useFieldAboveKeyboard.ts), as on the Workout tab.
  // Editing notes low on the page left them behind the keyboard (user report,
  // 2026-10-13).
  const scrollRef = useRef<ScrollViewInstance>(null);
  const fieldFocused = useFieldAboveKeyboard(scrollRef, kbHeight, ABOVE_KEYBOARD_TOOLS);
  const handleInputFocus = useCallback((nextFn: (() => void) | null, prevFn: (() => void) | null = null) => {
    setHasNext(nextFn !== null);
    setHasPrev(prevFn !== null);
    nextFnRef.current = nextFn;
    prevFnRef.current = prevFn;
    fieldFocused();
  }, [fieldFocused]);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", e => setKbHeight(e.endCoordinates.height));
    const hide  = Keyboard.addListener("keyboardWillHide", () => { setKbHeight(0); setHasNext(false); setHasPrev(false); nextFnRef.current = null; prevFnRef.current = null; });
    return () => { show.remove(); hide.remove(); };
  }, []);

  const divider = isDark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.08)";
  // A set's boxes, as the Workout tab draws them (setInputSurface).
  const inputSurface = setInputSurface(t, isDark);

  // Its PRs and any milestone, as they were when it was saved: measured against
  // the sessions before it, so a heavier one since doesn't take them away. The
  // saved copy, not the edit buffer, so it follows a save and not a keystroke.
  const earned = useMemo(
    () => (workout ? achievementsForWorkout(workout, history) : []),
    [workout, history],
  );
  // Every rep PR it set, each saying when the best it beat was last done
  // (utils/achievements.ts repPrRowsOfWorkout): the rows its medals stand for.
  const repPrRows = useMemo(
    () => (workout ? repPrRowsOfWorkout(workout, history) : []),
    [workout, history],
  );
  // Which sets wear the PR trophy by their number, read the same way from the
  // saved copy (utils/achievements.ts). Index-aligned with the saved sets, so
  // drawn only while not editing, where the rows are the saved ones in order.
  const prSets = useMemo(
    () => (workout ? prSetsOfWorkout(workout, history) : null),
    [workout, history],
  );
  // And which wear the rep PR medal (utils/repPrs.ts), the same way.
  const repSets = useMemo(
    () => (workout ? repPrSetsOfWorkout(workout, history) : null),
    [workout, history],
  );
  // Each exercise's note from the time before this workout, offered while
  // it's edited as the Workout tab offers last time's: the Previous Note card
  // over its notes box, with Reuse (utils/workout.ts finishedSessionPrevNotes;
  // user request, 2026-12-23). By the exercise, so one added or changed in the
  // edit reads its own. None on a client's: a trainer only reads it.
  const prevNoteOf = useMemo(() => {
    if (!workout || readOnly) return null;
    const program = workout.programId ? programs.find(p => p.id === workout.programId) ?? null : null;
    return finishedSessionPrevNotes(workout, history, program);
  }, [workout, history, programs, readOnly]);

  /** Edits `from`, as they're saved: what's changed is always the workout as
   *  it stands, its weights in the unit it's read in. */
  const startEditing = (from: OpenExercise[]) => {
    setEdited(inUnit(from, isKg));
    setIsEditing(true);
  };
  const stopEditing = () => {
    setIsEditing(false);
    setAddedSet(null);
    setCollapsing(new Set());
  };

  useEffect(() => {
    const loadHistory: Promise<CompletedWorkout[]> = clientId
      ? loadCachedClientData(clientId).then(d => d.workoutHistory)
      : AsyncStorage.getItem(WORKOUT_HISTORY_KEY).then(raw => (raw ? JSON.parse(raw) : []));
    loadHistory.then(history => {
      const found = history.find(w => w.id === id) ?? null;
      setHistory(history);
      setWorkout(found);
      if (found) {
        const open = openExercises(found.exercises);
        setOpened(open);
        setEditedCompletedAt(found.completedAt);
        setEditedDurationSeconds(found.durationSeconds);
        setEditedSessionNotes(found.sessionNotes ?? "");
        // Here, not on mount: edit mode renders from what's set above, so
        // flipping it before that exists would show one empty frame. This
        // effect runs once per workout (its deps are route params), so saving and
        // leaving edit mode afterwards can't be undone by a re-run.
        if (edit === "1" && !clientId) startEditing(open);
      }
    }).catch(() => {});
    // Only the edit mode uses these: its exercise picker, and last time's notes.
    if (clientId) return;
    AsyncStorage.getItem(PROGRAMS_KEY).then(v => {
      if (!v) return;
      const parsed: unknown = JSON.parse(v);
      if (Array.isArray(parsed)) setPrograms(parsed as SavedProgram[]);
    }).catch(() => {});
    AsyncStorage.getItem(CUSTOM_KEY).then(v => {
      if (!v) return;
      const parsed: unknown = JSON.parse(v);
      if (Array.isArray(parsed)) setCustomExercises(parsed as CustomExercise[]);
    }).catch(() => {});
  }, [id, edit, clientId]);

  /** One exercise of the edit changed, by its key. */
  const editExercise = (key: string | null, change: (ex: OpenExercise) => OpenExercise) => {
    setEdited(prev => prev.map(ex => (ex.key === key ? change(ex) : ex)));
  };

  // Correcting which exercise was done. It keeps its place in the program
  // (programExerciseId) and records what the program had there, exactly like a
  // swap on the Workout screen. The note is kept, unlike a swap's
  // (utils/exerciseSwap.ts): this is an edit of a record, the note was written
  // about the exercise that was done, and it's that one's last time from here
  // on (utils/workout.ts buildPrevNoteLookup).
  const changeExercise = (key: string, newName: string, customId?: string) => {
    editExercise(key, ex => ({ ...ex, name: newName, customId, ...swapOrigin(ex, { name: newName, customId }) }));
  };

  // Append exercises picked from the ExercisePicker, each starting with one
  // empty working set (same default as log-workout).
  const addExercises = (names: string[], customIds: (string | undefined)[] = []) => {
    const added = names.map((name, i) => addedExercise(name, customIds[i]));
    setEdited(prev => [...prev, ...added]);
  };

  // The three writers below all target THIS account's history, so each refuses
  // a client's workout outright rather than relying on its button being hidden.
  // True once it's saved. One that fails leaves the page editing, everything
  // typed still there, and leaving asks first (the guard below).
  const handleSave = async (): Promise<boolean> => {
    if (!workout || readOnly) return false;
    // One removed and still closing is out of it already.
    const saved = savedEdit(edited.filter(ex => !collapsing.has(ex.key)), opened, isKg);
    const updated: CompletedWorkout = {
      ...workout,
      // The notes as they're typed, the box still open or not: a save
      // carried the ones saved before, and a blur's save of them racing it
      // could be written away.
      sessionNotes: notesToSave(editedSessionNotes),
      exercises: forHistory(saved),
      completedAt: editedCompletedAt || workout.completedAt,
      durationSeconds: editedDurationSeconds,
    };
    const { exercises, sessionNotes, completedAt, durationSeconds } = updated;
    try {
      await changeSavedSession(updated.id, w => ({ ...w, exercises, sessionNotes, completedAt, durationSeconds }));
    } catch (e) {
      // Still editing, every change on the page, to save again.
      if (__DEV__) console.warn("[avenas]", "handleSave", WORKOUT_HISTORY_KEY, e);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      sayNotSaved("your changes", { kept: true });
      return false;
    }
    setWorkout(updated);
    setOpened(saved);
    stopEditing();
    return true;
  };
  // The tick takes the keyboard down first and saves once it's gone
  // (hooks/useKeyboardFirst.ts), and Unsaved Changes puts it down as it
  // asks: iOS puts a note's last word right only as the keyboard leaves its
  // box, and read at the tap, the word as typed was saved while the box went
  // on to say it put right. Both save the page as it is by then, handleSave's
  // latest through its ref.
  const keyboardFirst = useKeyboardFirst();
  const handleSaveRef = useRef(handleSave);
  useLayoutEffect(() => { handleSaveRef.current = handleSave; });

  const handleCancel = () => {
    if (workout) {
      setEditedCompletedAt(workout.completedAt);
      setEditedDurationSeconds(workout.durationSeconds);
      // An exercise removed and still closing comes back as a new card: the one
      // closing would end up shut.
      if (collapsing.size > 0) setOpened(openExercises(workout.exercises));
    }
    stopEditing();
  };

  const handleDelete = () => {
    if (!workout || readOnly) return;
    Alert.alert(
      "Delete Workout?",
      `"${displayWorkoutName(workout.workoutName)}" will be permanently removed.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            // Recorded first, so the delete reaches the account's other phone
            // and no merge brings the session back (utils/syncLocal.ts).
            await noteDeleted("workouts", [workout]);
            await inTurn(async () => {
              const history = await readList<CompletedWorkout>(WORKOUT_HISTORY_KEY);
              const updated = history.filter(w => w.id !== workout.id);
              await writeList(WORKOUT_HISTORY_KEY, updated);
              if (!updated.some(w => w.date === workout.date)) {
                const dates = await readList<string>(WORKOUT_DATES_KEY);
                await writeList(WORKOUT_DATES_KEY, dates.filter(d => d !== workout.date));
              }
            });
            scheduleCloudPush();
            // The program's last session, which ended it: picked back up while
            // its last day hasn't gone by (utils/programFinish.ts).
            await reopenIfUnfinished(workout);
            router.back();
          },
        },
      ]
    );
  };

  // Persist just the session notes back to history (independent of the exercise
  // save flow). Reads the latest history so it never clobbers other edits, and
  // mirrors the change into local `workout` state. No-ops when nothing changed
  // to avoid spurious sync pushes. Saved too as the page goes (below).
  const persistSessionNotes = async (value: string) => {
    if (!workout || readOnly) return;
    const next = notesToSave(value);
    if ((workout.sessionNotes ?? "") === (next ?? "")) return;
    try {
      await changeSavedSession(workout.id, w => ((w.sessionNotes ?? "") === (next ?? "") ? w : { ...w, sessionNotes: next }));
    } catch (e) {
      // Still in the box, and tried again as the page goes.
      if (__DEV__) console.warn("[avenas]", "persistSessionNotes", WORKOUT_HISTORY_KEY, e);
      sayNotSaved("your notes", { kept: true });
      return;
    }
    setWorkout(prev => (prev ? { ...prev, sessionNotes: next } : prev));
  };

  // Session notes typed and not yet saved as the page goes (Back with the box
  // still open, whose blur never came): saved then, as its tick or a blur
  // would have. They were lost.
  const notesAsLeft = useRef<{ id: string; notes: string | undefined } | null>(null);
  useLayoutEffect(() => {
    notesAsLeft.current = workout && !readOnly ? { id: workout.id, notes: notesToSave(editedSessionNotes) } : null;
  });
  useEffect(() => () => {
    const left = notesAsLeft.current;
    if (!left) return;
    changeSavedSession(left.id, w => ((w.sessionNotes ?? "") === (left.notes ?? "") ? w : { ...w, sessionNotes: left.notes }))
      .catch(e => {
        if (__DEV__) console.warn("[avenas]", "notesAsLeft", WORKOUT_HISTORY_KEY, e);
        sayNotSaved("your notes");
      });
  }, []);

  const updateNote = (key: string, value: string) => {
    editExercise(key, ex => ({ ...ex, notes: value }));
  };

  // Its decimal mark a point, whatever the phone's region types
  // (utils/units.ts typedNumber).
  const updateSet = (key: string, setId: string, field: "weight" | "reps", typed: string) => {
    const value = typedNumber(typed);
    editExercise(key, ex => ({ ...ex, sets: ex.sets.map(s => (s.id === setId ? { ...s, [field]: value } : s)) }));
  };

  // Typing a different name is the same correction as Change above. Safe per
  // keystroke: swapOrigin keeps the FIRST name typed over, and typing it back
  // records nothing, since it's that exercise again (its custom id and all). A
  // name that's one of your live custom exercises is that one.
  const updateExName = (key: string, name: string) => {
    editExercise(key, ex => {
      const was = ex.swappedFrom ?? ex.name;
      const wasId = ex.swappedFrom ? ex.swappedFromId : ex.customId;
      const customId = was.trim().toLowerCase() === name.trim().toLowerCase()
        ? wasId
        : customIdForName(name, customExercises);
      return { ...ex, name, customId, ...swapOrigin(ex, { name, customId }) };
    });
  };

  // A tap on a set's number while editing, on its card or in its sheet: 1 → W
  // → D → 1 where it stands, the D with Settings' Drop Sets on, never on a
  // hold, and only after a straight set, as in the builder; the exercise's
  // last straight set keeps its number (utils/setMarks.ts tapKindAt; user
  // requests, 2026-11-27 and 2026-12-23). A warm-up is never a drop set, nor
  // rated (withKind).
  const toggleSetType = (key: string | null, setId: string) => {
    editExercise(key, ex => ({ ...ex, sets: withSetTapped(ex.sets, setId, { drops: setLogging.drops, hold: !!ex.isIsometric }) }));
  };

  // The exercise sheet, from ··· on a card while editing, as on the Workout tab
  // (components/ExerciseSheet.tsx; user request, 2026-12-20: "make it have the 3
  // buttons and do what we have on the workout page"). It took the place of a
  // panel of chips under each card's sets (Move exercise, Add Set, Reps, Change,
  // Remove), where only the last set could go, and of a gauge beside every set:
  // a set is rated from the sheet, as there's no tick here to rate it at. What
  // it changes is saved with the rest of the edit. The keyboard goes down first,
  // or it would sit over the sheet.
  const openSheet = (key: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Keyboard.dismiss();
    setSheetKey(key);
  };
  // The pop-up Change or Re-order was picked in, whose back (the picker's,
  // the reorder sheet's) opens it again, as the Workout tab's (user request,
  // 2026-12-23); null when they were opened some other way.
  const [backToSheet, setBackToSheet] = useState<string | null>(null);
  // Opens the pop-up again on an exercise still in the edit; false for one
  // gone since.
  const reopenSheet = (key: string) => {
    if (!edited.some(ex => ex.key === key)) return false;
    Keyboard.dismiss();
    setSheetKey(key);
    return true;
  };
  // History holds the way back, and the pop-up opens again as the page is
  // come back to (hooks/useSheetReturn.ts).
  const sheetReturnParams = useSheetReturn(reopenSheet);
  const sheetAt = edited.findIndex(ex => ex.key === sheetKey);
  const sheetEx = sheetAt < 0 ? null : edited[sheetAt];
  const sheetSupersets = supersetChoicesFor(edited, sheetAt, ex => ex.key);
  const addSet = (kind: RowKind) => {
    const id = makeRowId();
    setAddedSet(id);
    editExercise(sheetKey, ex => ({ ...ex, sets: withSetAdded(ex.sets, kind, id) }));
  };
  const joinTo = (key: string) => {
    setEdited(prev => {
      const at = prev.findIndex(ex => ex.key === sheetKey);
      const pick = prev.findIndex(ex => ex.key === key);
      return at < 0 || pick < 0 ? prev : joinSuperset(prev, at, pick);
    });
  };
  const leaveIts = () => {
    setEdited(prev => {
      const at = prev.findIndex(ex => ex.key === sheetKey);
      return at < 0 ? prev : leaveSuperset(prev, at);
    });
  };

  // Leaving with edits not saved (Back, a swipe back) asks first, as the
  // program builder does: every number changed went without a word.
  // usePreventRemove holds the page while it would ask; Discard, or a Save
  // that lands, lets it go.
  const [leaving, setLeaving] = useState(false);
  const editsUnsaved = isEditing && !!workout && !readOnly && (
    editChanged(edited, opened, isKg)
    || (editedCompletedAt || workout.completedAt) !== workout.completedAt
    || editedDurationSeconds !== workout.durationSeconds
  );
  usePreventRemove(!leaving && editsUnsaved, ({ repeat }) => {
    Keyboard.dismiss();
    Alert.alert(
      "Unsaved Changes",
      "Would you like to save your changes or discard them?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: () => { setLeaving(true); repeat(); } },
        { text: "Save", onPress: () => { void handleSaveRef.current().then(saved => { if (saved) { setLeaving(true); repeat(); } }); } },
      ],
    );
  });

  const exercises = isEditing ? edited : inUnit(opened, isKg);
  // Each card's place in its superset (the line joining them), and each
  // member's line in the reorder sheet.
  const supersetPlaceAt = supersetPlaces(exercises);
  const reorderLines = supersetLines(edited, ex => ex.key);
  // What the session did with its program day, read against the plan it saved
  // (utils/exerciseChanges.ts): a line under each exercise it moved, swapped or
  // added, and a Skipped slot where it left one out, or kept one and never did
  // it. Off the list as shown, so an edit reads straight away; the skipped rows
  // are shut until the edit is done, since the list itself is what's being
  // changed then.
  const changes = workout ? sessionChanges({ dayId: workout.dayId, plan: workout.plan, exercises }, { finished: true }) : null;
  // The cards of exercises the session as saved never did: shut but for an
  // edit, their Skipped row in their place. Off the saved list, so a card being
  // filled in stays where it is till it's saved.
  // An exercise's page, from its name or its number (a client's own, on a
  // trainer's view of their session).
  const openExercisePage = (ex: Parameters<typeof exercisePageParams>[0]) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.navigate({ pathname: "/exercise-summary", params: exercisePageParams({ name: ex.name, customId: ex.customId }, clientId) });
  };
  const leftKeys = useMemo(() => {
    const saved = workout ? sessionChanges({ dayId: workout.dayId, plan: workout.plan, exercises: opened }, { finished: true }) : null;
    return new Set(opened.filter((_, i) => saved?.left[i]).map(ex => ex.key));
  }, [workout, opened]);
  // Each card's number: out of editing, counting only the cards drawn.
  let shownCount = 0;
  const cardNumbers = exercises.map(ex => (isEditing || !leftKeys.has(ex.key) ? ++shownCount : 0));
  const skippedRows = (i: number) => (changes?.skipped ?? []).filter(s => s.before === i).map(s => (
    <RevealWhen key={s.id} open={!isEditing}>
      <SkippedRow name={s.name} isDark={isDark} style={styles.skippedGap} />
    </RevealWhen>
  ));

  return (
    <FadeScreen style={{ backgroundColor: t.bg }}>
      {/* Blush glow — carries the Journal flow's tint into this detail screen */}
      <AuroraBackdrop dark={isDark} tint="blush" />
      {/* Top gradient blur */}
      <View pointerEvents="none" style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}>
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <LinearGradient
              colors={["black", "rgba(0,0,0,0.8)", "rgba(0,0,0,0.6)", "rgba(0,0,0,0.4)", "rgba(0,0,0,0.2)", "transparent"]}
              locations={[0, 0.45, 0.65, 0.8, 0.9, 1]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>

      {/* Back button */}
      <BackButton />

      {/* Action buttons (none on a client's workout: a trainer only reads it) */}
      <View style={{ position: "absolute", top: insets.top + BACK_TOP, right: 20, zIndex: 10, flexDirection: "row", alignItems: "center", gap: 10 }}>
        {readOnly ? null : isEditing ? (
          <>
            <GlassButton onPress={handleCancel} size={BACK_SIZE} accessibilityLabel="Cancel editing">
              <Ionicons name="close" size={22} color={t.tp} />
            </GlassButton>
            <GlassButton brand onPress={() => keyboardFirst(() => { void handleSaveRef.current(); })} size={BACK_SIZE} accessibilityLabel="Save changes">
              <Ionicons name="checkmark" size={22} color={ON_FILL} />
            </GlassButton>
          </>
        ) : (
          <>
            <GlassButton onPress={() => startEditing(opened)} size={BACK_SIZE} accessibilityLabel="Edit workout">
              <SquarePenIcon size={20} color={t.tp} />
            </GlassButton>
            <GlassButton onPress={handleDelete} size={BACK_SIZE} accessibilityLabel="Delete workout">
              <TrashIcon size={18} color={DANGER_BRIGHT} />
            </GlassButton>
          </>
        )}
      </View>

      {/* The list shrinks above the keyboard (so a field low on the page has
          room to scroll up to), and the field itself is scrolled clear by
          handleInputFocus, as on the Workout tab and the Journal's log. */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + (isEditing ? 100 + pinnedLift : 40), barsReach), paddingHorizontal: 20 }}
      >
        {/* Nav title — scrolls with content */}
        <View style={styles.scrollTitleRow}>
          <View style={{ width: 66 }} />
          <Text style={[styles.navTitle, { color: t.tp }]}>JOURNAL</Text>
          <View style={{ width: 66 }} />
        </View>

        {workout && (
          <>
            {/* Its name, its day and when it ran, as Log Workout had them
                (components/SessionHeader.tsx), with Edit Time in the times'
                green section while it's edited. The day is its TRAINING day
                (`date`), never completedAt's: a session finished after
                midnight is the day before's, and completedAt is the real
                finish (utils/sessionTime.ts). */}
            <SessionHeader
              name={displayWorkoutName(workout.workoutName)}
              date={fromYMD(workout.date) ? workout.date : toYMD(new Date(workout.completedAt))}
              when={sessionTimes(editedCompletedAt || workout.completedAt, editedDurationSeconds)}
              editable={isEditing}
              onEditTime={() => { Keyboard.dismiss(); setTimeSheetOpen(true); }}
              isDark={isDark}
            >
              {clientIsKg !== undefined && clientIsKg !== ownIsKg && (
                <Text style={[styles.unitNote, { color: t.ts }]}>
                  Weights in {unitLabel(unitOf(clientIsKg))}, the unit this client logs in
                </Text>
              )}
            </SessionHeader>

            {/* What this session earned, first thing under its name. Not while
                editing: the numbers it's about are the ones being changed. */}
            <RevealWhen open={!isEditing} bleed={CARD_ROOM}>
              <WorkoutAchievements
                achievements={earned}
                repPrs={repPrRows}
                on={fromYMD(workout.date) ? workout.date : toYMD(new Date(workout.completedAt))}
                today={todayYMD()}
                isDark={isDark}
                isKg={isKg}
              />
            </RevealWhen>

            {/* Session Notes, workout-level: the card they're read and written in,
                or the row that adds them (components/SessionNotesCard.tsx). On a
                client's workout: their notes if they wrote any, to read alone. */}
            {!(readOnly && !editedSessionNotes.trim()) && (
              <View style={{ marginBottom: 20 }}>
                <SessionNotesCard
                  value={editedSessionNotes}
                  onChange={setEditedSessionNotes}
                  onDone={notes => void persistSessionNotes(notes)}
                  onFocus={() => handleInputFocus(null, null)}
                  readOnly={readOnly}
                  isDark={isDark}
                />
              </View>
            )}

            {/* Exercises */}
            {exercises.map((ex, ei) => {
              const isIsometric = !!ex.isIsometric;
              const cue = changes?.cues[ei] ?? null;
              const labels = setLabels(ex.sets);
              // What a tap on each set's number makes it while editing, null
              // where it can't change (utils/setMarks.ts tapKindAt).
              const tapsTo = isEditing ? ex.sets.map((_, j) => tapKindAt(ex.sets, j, { drops: setLogging.drops, hold: isIsometric })) : [];
              const note = ex.notes?.trim() ?? "";
              const prevNote = prevNoteOf?.(ex);
              return (
                <Fragment key={ex.key}>
                {skippedRows(ei)}
                <ShutWhenLeft left={leftKeys.has(ex.key)} open={isEditing}>
                <CollapsibleCard
                  isCollapsing={collapsing.has(ex.key)}
                  onCollapsed={() => {
                    setEdited(prev => prev.filter(x => x.key !== ex.key));
                    setCollapsing(prev => { const n = new Set(prev); n.delete(ex.key); return n; });
                  }}
                >
                <NeuCard dark={isDark} style={{ borderRadius: 20, marginBottom: EX_CARD_GAP }}>
                  <View style={{ paddingHorizontal: 18, paddingTop: 16, paddingBottom: 14 }}>

                    {/* Exercise name */}
                    <View style={styles.exHeader}>
                      {/* A card left out comes and goes by fading (RevealWhen): no glass. */}
                      {/* Out of editing its number opens the exercise's page too, as the name does. */}
                      <NumberBadge
                        n={cardNumbers[ei]}
                        isDark={isDark}
                        flat={leftKeys.has(ex.key)}
                        gone={collapsing.has(ex.key)}
                        onPress={isEditing ? undefined : () => openExercisePage(ex)}
                        accessibilityLabel={`View ${ex.name} summary`}
                        firstLine
                      />
                      {isEditing ? (
                        <TextInput
                          style={[styles.exName, { color: t.tp, flex: 1, padding: 0 }]}
                          value={ex.name}
                          onChangeText={name => updateExName(ex.key, name.replace(/\n/g, ""))}
                          onFocus={() => handleInputFocus(null, null)}
                          returnKeyType="default"
                          multiline
                          scrollEnabled={false}
                        />
                      ) : (
                        // Out of editing, the name opens the exercise's page,
                        // as on the Workout tab (user request, 2026-10-30): a
                        // client's own, on a trainer's view of their session.
                        <TouchableOpacity
                          style={{ flex: 1 }}
                          onPress={() => openExercisePage(ex)}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                          accessibilityLabel={`View ${ex.name} summary`}
                        >
                          <Text style={[styles.exName, { color: t.tp }]}>{ex.name}</Text>
                        </TouchableOpacity>
                      )}
                      {/* Its sheet, while it's edited. Its place is kept while
                          it's read, so a long name never wraps again as Edit
                          is tapped. */}
                      {readOnly ? null : (
                        <View style={ON_FIRST_LINE}>
                        <PopInOut shown={isEditing}>
                          <TouchableOpacity
                            onPress={() => openSheet(ex.key)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            accessibilityRole="button"
                            accessibilityLabel={`${ex.name} options`}
                          >
                            <Ionicons name="ellipsis-horizontal" size={22} color={t.ts} />
                          </TouchableOpacity>
                        </PopInOut>
                        </View>
                      )}
                    </View>
                    {cue ? <SessionCueLine cue={cue} isDark={isDark} style={styles.changeCue} /> : null}

                    {/* Column headers */}
                    <View style={[styles.colHeaderRow, { borderBottomColor: divider }]}>
                      <View style={styles.setCol}>
                        <Text style={[styles.colText, { color: t.ts }]}>SET</Text>
                      </View>
                      <View style={styles.gapCol} />
                      <View style={styles.kgCol}>
                        <Text style={[styles.colText, { color: t.ts }]}>WEIGHT</Text>
                      </View>
                      <View style={[styles.repsCol, { paddingRight: 20 }]}>
                        <Text style={[styles.colText, { color: t.ts }]}>{isIsometric ? "HOLD" : "REPS"}</Text>
                      </View>
                    </View>

                    {/* Set rows. W, D and the working sets numbered among
                        themselves, as every screen labels them
                        (utils/setMarks.ts setLabels). */}
                    <View style={{ paddingTop: 0, paddingBottom: 0 }}>
                      {ex.sets.map((set, j) => {
                        const isWU = set.type === "warmup";
                        const label = labels[j];
                        const spokenSet = isWU ? "Warm-up set" : isDropSet(set) ? "Drop set" : `Set ${label}`;
                        const tapTo = tapsTo[j] ?? null;
                        // A drop set's D in violet; a set's effort, "@8" or
                        // "F", at its reps box's edge (utils/setMarks.ts).
                        const labelColor = isWU ? WARMUP_ORANGE : isDropSet(set) ? dropTextColor(isDark) : t.tp;
                        const effort = effortMark(set, setLogging.scale);
                        return (
                          <CollapsibleCard
                            key={set.id}
                            isCollapsing={false}
                            onCollapsed={NOOP}
                            expanding={set.id === addedSet}
                            naturalHeight={SET_ROW_H}
                          >
                          <View style={styles.setRow}>
                            <View style={[styles.setCol, { alignItems: "center", justifyContent: "center" }]}>
                              {isEditing ? (
                                <TouchableOpacity repeat
                                  onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); toggleSetType(ex.key, set.id); }}
                                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                  activeOpacity={0.6}
                                  accessibilityRole="button"
                                  disabled={!tapTo}
                                  accessibilityLabel={tapTo ? `${spokenSet}, make it ${kindInWords(tapTo)}` : spokenSet}
                                >
                                  <View style={[styles.setBadge, { borderColor: isWU ? WARMUP_ORANGE : isDropSet(set) ? labelColor : divider }]}>
                                    <Text style={[styles.setBadgeText, { color: labelColor }]}>{label}</Text>
                                  </View>
                                </TouchableOpacity>
                              ) : (
                                // The trophy hangs off the number's own left
                                // edge (components/PrTrophy.tsx).
                                <View>
                                  <Text style={[styles.setText, { color: labelColor }]}>{label}</Text>
                                  <PrTrophy
                                    mark={prSets?.[ei]?.[j] ? "weight" : repSets?.[ei]?.[j] ? (workout?.exercises[ei]?.isIsometric ? "hold" : "reps") : null}
                                  />
                                </View>
                              )}
                            </View>
                            <View style={styles.gapCol} />
                            <View style={styles.inputCell}>
                              <View style={[styles.inputBox, inputSurface]}>
                                <TextInput
                                  ref={r => { inputRefs.current[`${set.id}-w`] = r; }}
                                  style={[styles.inputText, { color: isDark ? "#fff" : t.tp }]}
                                  value={set.weight}
                                  onChangeText={v => updateSet(ex.key, set.id, "weight", v)}
                                  keyboardType="decimal-pad"
                                  placeholder="—"
                                  placeholderTextColor={t.ts}
                                  editable={isEditing}
                                  onFocus={() => {
                                    const next = inputRefs.current[`${set.id}-r`];
                                    const before = j > 0 ? ex.sets[j - 1] : exercises[ei - 1]?.sets.at(-1);
                                    const prev = before ? inputRefs.current[`${before.id}-r`] : null;
                                    handleInputFocus(next ? () => next.focus() : null, prev ? () => prev.focus() : null);
                                  }}
                                />
                              </View>
                            </View>
                            <View style={[styles.inputCell, { paddingRight: 20 }]}>
                              <View style={[styles.inputBox, inputSurface]}>
                                <TextInput
                                  ref={r => { inputRefs.current[`${set.id}-r`] = r; }}
                                  style={[styles.inputText, { color: isDark ? "#fff" : t.tp }]}
                                  value={set.reps}
                                  onChangeText={v => updateSet(ex.key, set.id, "reps", v)}
                                  // Half reps are logged (8.5), as on the
                                  // Workout tab and Log Workout: a whole-number
                                  // pad couldn't type one back.
                                  keyboardType="decimal-pad"
                                  placeholder="—"
                                  placeholderTextColor={t.ts}
                                  editable={isEditing}
                                  onFocus={() => {
                                    const after = ex.sets[j + 1] ?? exercises[ei + 1]?.sets[0];
                                    const next = after ? inputRefs.current[`${after.id}-w`] : null;
                                    const prev = inputRefs.current[`${set.id}-w`];
                                    handleInputFocus(next ? () => next.focus() : null, prev ? () => prev.focus() : null);
                                  }}
                                />
                                {effort ? (
                                  <Text
                                    style={[styles.effortMark, { color: effort.failure ? dangerTextColor(isDark) : accentTextColor(isDark) }]}
                                    accessibilityLabel={marksInWords(set, setLogging.scale)}
                                  >
                                    {effort.text}
                                  </Text>
                                ) : null}
                              </View>
                            </View>
                          </View>
                          </CollapsibleCard>
                        );
                      })}
                    </View>

                    {/* Its notes in the Workout tab's notes box
                        (components/ExerciseNotesField.tsx; user request,
                        2026-12-23: it was a box of its own with a pen beside
                        it): to read, and to write while it's edited, with the
                        note from the time before over it, its Reuse and Undo.
                        With none, the box stays in it as it shuts. */}
                    {readOnly && !note ? null : (
                      <RevealWhen open={isEditing || note !== ""}>
                        <View style={[styles.notesEditRow, { borderTopColor: divider }]}>
                          <ExerciseNotesField
                            value={ex.notes ?? ""}
                            onChange={v => updateNote(ex.key, v)}
                            prevNote={prevNote?.text}
                            prevFrom={prevNote?.from && workout ? prevFromName(prevNote.from, programs, { programId: workout.programId, name: workout.workoutName }) : undefined}
                            editable={isEditing && !readOnly}
                            onFocus={() => handleInputFocus(null, null)}
                            isDark={isDark}
                          />
                        </View>
                      </RevealWhen>
                    )}

                  </View>
                </NeuCard>
                {supersetPlaceAt[ei] === "first" || supersetPlaceAt[ei] === "middle" ? (
                  <SupersetLink gap={EX_CARD_GAP} x={SUPERSET_LINE_X} isDark={isDark} />
                ) : null}
                </CollapsibleCard>
                </ShutWhenLeft>
                </Fragment>
              );
            })}
            {skippedRows(exercises.length)}

          </>
        )}
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Add an exercise to this logged workout: a floating round green +, pinned
          bottom-right while editing, where Log Workout's and the Workout tab's
          + are (user request, 2026-12-23: it was bottom-left). History edits
          never touch the program, only this CompletedWorkout. */}
      {isEditing && (
        <Reanimated.View style={[{ position: "absolute", right: BAR_INSET_X, bottom: insets.bottom + 24, zIndex: 6 }, pinnedStyle]}>
          <GlassButton
            brand
            onPress={() => setAddingExercise(true)}
            size={ADD_SIZE}
            accessibilityLabel="Add exercise"
          >
            <Ionicons name="add" size={24} color={ON_FILL} />
          </GlassButton>
        </Reanimated.View>
      )}
      {/* The exercise sheet, from ··· on a card. Its Move and Change open the
          reorder sheet and the picker below once it has closed, and those wait
          on it besides, so two sheets are never up at once. */}
      <ExerciseSheet
        visible={sheetEx !== null}
        onClose={() => setSheetKey(null)}
        name={sheetEx?.name ?? ""}
        position={sheetEx ? `EXERCISE ${sheetAt + 1} OF ${edited.length}` : undefined}
        sets={sheetEx?.sets ?? NO_SETS}
        isHold={!!sheetEx?.isIsometric}
        onAddSet={addSet}
        // As the Workout tab's: Settings' Drop Sets on, never on a hold.
        canAddDrop={setLogging.drops && dropSetFits({ hold: !!sheetEx?.isIsometric })}
        effortScale={setLogging.scale}
        onRateSet={(setId, pick) => editExercise(sheetKey, ex => ({ ...ex, sets: ex.sets.map(s => (s.id === setId ? withEffort(s, pick) : s)) }))}
        onRemoveSet={setId => editExercise(sheetKey, ex => ({ ...ex, sets: withoutSetId(ex.sets, setId) }))}
        // A tap on a set's number, as on its card (toggleSetType).
        kindTaps={sheetEx ? kindTapsOf(sheetEx.sets, { drops: setLogging.drops, hold: !!sheetEx.isIsometric }) : NO_TAPS}
        onKindTap={setId => toggleSetType(sheetKey, setId)}
        onToggleHold={() => editExercise(sheetKey, withHoldSwitched)}
        supersetChoices={sheetSupersets.choices}
        supersetWith={sheetSupersets.partners}
        onSuperset={joinTo}
        onLeaveSuperset={leaveIts}
        onMove={() => { setBackToSheet(sheetKey); setReorderOpen(true); }}
        onChange={() => { setChangingKey(sheetKey); setBackToSheet(sheetKey); }}
        onHistory={() => {
          if (sheetEx) router.navigate({ pathname: "/exercise-history", params: { ...exercisePageParams({ name: sheetEx.name, customId: sheetEx.customId }), ...sheetReturnParams(sheetEx.key) } });
        }}
        onRemove={() => { if (sheetKey !== null) startCollapse(sheetKey); }}
        removeNote="It comes out of this workout, with everything logged on it."
      />
      <ExercisePicker
        visible={(changingKey !== null || addingExercise) && sheetKey === null}
        subtitle={addingExercise ? "ADD EXERCISES" : "CHANGE EXERCISE"}
        changing={addingExercise ? undefined : edited.find(ex => ex.key === changingKey)?.name ?? ""}
        customExercises={customExercises}
        onSelectMultiple={(names, _sets, customIds) => {
          if (addingExercise) {
            addExercises(names, customIds);
            setAddingExercise(false);
          } else {
            if (names.length > 0 && changingKey !== null) changeExercise(changingKey, names[0], customIds[0]);
            setChangingKey(null);
            setBackToSheet(null);
          }
        }}
        // Deleted everywhere it's used, its logged sessions kept
        // (utils/customExerciseStore.ts).
        onCreateCustom={() => {}}
        onBack={!addingExercise && backToSheet !== null && backToSheet === changingKey ? () => {
          setChangingKey(null);
          setBackToSheet(null);
          reopenSheet(backToSheet);
        } : undefined}
        onClose={() => { setChangingKey(null); setAddingExercise(false); setBackToSheet(null); }}
        isDark={isDark}
      />
      {/* A move is one change of the edit, saved with the rest by the tick. It
          used to save everything and end the edit as this sheet closed, as a move
          on the Workout tab closed its card's edit panel; neither page has that
          panel now, and ··· is for making several changes at once. */}
      <ReorderExercisesSheet
        visible={reorderOpen && sheetKey === null}
        subtitle={workout ? displayWorkoutName(workout.workoutName) : undefined}
        items={edited}
        keyOf={ex => ex.key}
        nameOf={ex => ex.name}
        metaOf={ex => reorderLines.get(ex.key) ?? ""}
        move={moveKeepingSupersets}
        onReorder={setEdited}
        onChange={ex => { setBackToSheet(null); setChangingKey(ex.key); }}
        onRemove={ex => startCollapse(ex.key)}
        closeOnRemove
        onBack={backToSheet !== null ? () => { setBackToSheet(null); reopenSheet(backToSheet); } : undefined}
        onClose={() => { setReorderOpen(false); setBackToSheet(null); }}
      />
      {workout && editedCompletedAt !== "" && (
        <TimeEditSheet
          visible={timeSheetOpen}
          isDark={isDark}
          title={displayWorkoutName(workout.workoutName)}
          subtitle="Start & End Time"
          confirmLabel="Save Time"
          startDate={new Date(new Date(editedCompletedAt).getTime() - editedDurationSeconds * 1000)}
          endDate={new Date(editedCompletedAt)}
          onConfirm={(start, end) => {
            // Read against the start as it stands (utils/sessionTime.ts).
            const stamped = new Date(new Date(editedCompletedAt).getTime() - editedDurationSeconds * 1000);
            const times = stampSession(workout.date, start, end, stamped);
            setEditedCompletedAt(times.completedAt);
            setEditedDurationSeconds(times.durationSeconds);
            setTimeSheetOpen(false);
          }}
          onClose={() => setTimeSheetOpen(false)}
        />
      )}
      {kbHeight > 0 && Platform.OS === "ios" && (
        <View style={{ position: "absolute", right: 10, bottom: kbHeight + 8, flexDirection: "row", gap: 8, zIndex: 999 }}>
          {/* Arrows only where there's a set input to step to, as on the
              Workout tab: notes and the exercise name get the dismiss key alone. */}
          {(hasPrev || hasNext) && (
            <>
              <TouchableOpacity repeat onPress={() => prevFnRef.current?.()} activeOpacity={hasPrev ? 0.75 : 1} disabled={!hasPrev} style={[styles.kbDismissBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff", opacity: hasPrev ? 1 : 0.35 }]}>
                <Ionicons name="chevron-back" size={24} color={isDark ? "#fff" : "#333"} />
              </TouchableOpacity>
              <TouchableOpacity repeat onPress={() => nextFnRef.current?.()} activeOpacity={hasNext ? 0.75 : 1} disabled={!hasNext} style={[styles.kbDismissBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff", opacity: hasNext ? 1 : 0.35 }]}>
                <Ionicons name="chevron-forward" size={24} color={isDark ? "#fff" : "#333"} />
              </TouchableOpacity>
            </>
          )}
          {/* Typing session notes, this is their card's tick (as on the Workout
              tab): losing the keyboard saves them and shuts the card. */}
          <TouchableOpacity repeat onPress={() => Keyboard.dismiss()} activeOpacity={0.75} style={[styles.kbDismissBtn, { backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff" }]}>
            <KeyboardDismissIcon color={isDark ? "#fff" : "#333"} />
          </TouchableOpacity>
        </View>
      )}
    </FadeScreen>
  );
}

const styles = StyleSheet.create({
  topGradient: { position: "absolute", left: 0, right: 0, zIndex: 5 },
  // The solid tick's and +'s glows: the glass ones are lit by the glass.

  unitNote: { fontFamily: FontFamily.regular, fontSize: 12, marginTop: 6 },

  // Its number and ··· centred on the name's first line (components/NumberBadge.tsx).
  exHeader:    { ...EXERCISE_HEADER, gap: 10, marginBottom: 12 },
  exName:{ fontFamily: FontFamily.bold, fontSize: 22, lineHeight: EXERCISE_NAME_LINE },
  // Under the name, past the number badge (32 + the header's gap of 10), 4
  // below it: the header's margin is 12.
  changeCue:   { marginTop: -8, marginBottom: 12, paddingLeft: 42 },
  // A Skipped row keeps the gap the exercise cards keep.
  skippedGap:  { marginBottom: 20 },

  colHeaderRow: { flexDirection: "row", alignItems: "center", paddingBottom: 6, paddingHorizontal: 4, borderBottomWidth: 1 },
  colText:      { fontFamily: FontFamily.semibold, fontSize: 11, textAlign: "center", letterSpacing: 0.4 },
  setCol:       { width: 36, alignItems: "center" },
  kgCol:        { flex: 1, alignItems: "center" },
  repsCol:      { flex: 1, alignItems: "center" },

  setRow:       { flexDirection: "row", alignItems: "center", height: SET_ROW_H, paddingHorizontal: 4 },
  // Between a set's number and its boxes.
  gapCol:       { width: 32 },
  setBadge:     { width: 28, height: 28, borderRadius: 6, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  setBadgeText: { fontFamily: FontFamily.semibold, fontSize: 15 },
  setText:      { fontFamily: FontFamily.semibold, fontSize: 15, textAlign: "center" },
  dataText:     { fontFamily: FontFamily.regular, fontSize: 15, textAlign: "center" },
  inputCell:    { flex: 1, alignItems: "center", justifyContent: "center" },
  checkCol:     { width: 32, alignItems: "center", justifyContent: "center" },

  inputBox:  { width: 80, height: 40, borderRadius: 10, justifyContent: "center" },
  // A set's effort at its reps box's right edge, in points (CLAUDE.md).
  effortMark: { position: "absolute", right: 6, top: 3, fontFamily: FontFamily.bold, fontSize: 10 },
  inputText: { fontFamily: FontFamily.bold, fontSize: 15, textAlign: "center", flex: 1, paddingVertical: 0 },

  // The notes box (components/ExerciseNotesField.tsx) under the sets, as on
  // the Workout tab's card.
  notesEditRow: { borderTopWidth: 1, marginTop: 8, paddingTop: 10 },

  scrollTitleRow: { flexDirection: "row", alignItems: "center", height: BACK_SIZE, marginBottom: 16 },
  navTitle:       { flex: 1, textAlign: "center", fontFamily: FontFamily.bold, fontSize: 17, letterSpacing: 1.5, textTransform: "uppercase" },

  kbDismissBtn:  { minWidth: 52, height: 42, borderRadius: 12, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.15, shadowRadius: 4 },
});
