// Beginning a custom workout (user request, 2026-11-21; utils/savedWorkouts.ts):
// the saved workouts to start from, a row each (SavedWorkoutList), then a new
// one by its name. A saved one opens on its own step first: its exercises,
// Start, Rename, and Delete, which asks as a step of its own. With none saved,
// it's the name alone, as it always was. Also the Workout tab's Rename
// Workout, the name alone (`RenameWorkoutStep`).
//
// They're steps of the Workout Options pop-up (components/WorkoutOptionsSheet.tsx),
// which glides from its options to them (user request, 2026-12-17). The
// Workout tab's pages with no Workout Options, with no program active or one
// on hold, have them in a pop-up of their own: the default export here.
//
// A name field opens EMPTY with "Custom Workout" as its placeholder (user
// report, 2026-10-22: it opened holding the words, and typing added to them,
// saving "Custom WorkoutLegs"); a rename opens on the name it has, all of it
// selected, so typing replaces it.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View, type TextInputInstance } from "react-native";
import { Pressable, TextInput } from "./Touchables";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated from "react-native-reanimated";

import SimpleSheet from "./trainer/SimpleSheet";
import SheetPill from "./SheetPill";
import NumberBadge from "./NumberBadge";
import AppSwitch from "./AppSwitch";
import SavedWorkoutList from "./SavedWorkoutList";
import SquarePenIcon from "./SquarePenIcon";
import TrashIcon from "./TrashIcon";
import { AFTER_GLIDE_MS, useSheetStep } from "./SheetSteps";
import { APP_DARK, APP_LIGHT, FontFamily, accentTextColor, dangerTextColor } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import type { CompletedWorkout, SavedProgram, SavedWorkout } from "../constants/programs";
import { CUSTOM_WORKOUT_NAME } from "../utils/customWorkout";
import { displayWorkoutName, readsAsRest, REST_NAME_TAKEN } from "../utils/programDays";
import { SAVED_WORKOUTS_MAX, savedNamed, savedSummary, setsInWords } from "../utils/savedWorkouts";
import { deleteSavedWorkout, updateSavedWorkout } from "../utils/savedWorkoutStore";
import { sayNotSaved } from "../utils/saveFailed";
import { supersetLines } from "../utils/supersets";
import { useSavedWorkouts } from "../hooks/useSavedWorkouts";

/** How a custom workout is begun: a new one by its name, or a saved one. */
export type CustomStart = { name: string; addToProgram: boolean; saved?: SavedWorkout };

/** Beginning one, step by step: the saved ones and a new one's name, then a
 *  saved one's own, its rename and its delete. */
export type CustomStep =
  | { kind: "start" }
  | { kind: "saved"; id: string }
  | { kind: "rename"; id: string }
  | { kind: "delete"; id: string };
export const FIRST_CUSTOM_STEP: CustomStep = { kind: "start" };

/** What a step's view comes in with (components/SheetSteps.tsx useSheetStep). */
type Entering = ReturnType<typeof useSheetStep>["entering"];

interface Begins {
  /** The program a custom workout can be added to today, or null. */
  program: SavedProgram | null;
  /** The sessions logged, for when each saved one was last done. */
  history: readonly CompletedWorkout[];
  /** The training day the app is on (YYYY-MM-DD). */
  today: string;
  /** Runs once the sheet has slid away. */
  onStart: (start: CustomStart) => void;
}

/** A workout's name, its box taking the keyboard once its step is there
 *  (`focused`). */
function NameField({ value, onChange, onSubmit, focused, selectAll }: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  focused: boolean;
  selectAll?: boolean;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ref = useRef<TextInputInstance>(null);
  useEffect(() => {
    if (!focused) return;
    const timer = setTimeout(() => ref.current?.focus(), AFTER_GLIDE_MS);
    return () => clearTimeout(timer);
  }, [focused]);
  return (
    <View style={[styles.field, { backgroundColor: t.field, borderColor: t.div }]}>
      <TextInput
        ref={ref}
        style={[styles.fieldInput, { color: t.tp }]}
        value={value}
        onChangeText={onChange}
        placeholder={CUSTOM_WORKOUT_NAME}
        placeholderTextColor={t.ts}
        autoCapitalize="words"
        returnKeyType="done"
        selectTextOnFocus={selectAll}
        onSubmitEditing={onSubmit}
        accessibilityLabel="Workout name"
      />
    </View>
  );
}

/** What's wrong with a name, under its field: one already saved, or Rest. No
 *  workout may be called that: the word marks a rest day, and a custom workout
 *  named it made today one (utils/programDays.ts readsAsRest), so its button is
 *  dim till it changes. */
function NameNote({ children }: { children: ReactNode }) {
  const { isDark } = useTheme();
  return <Text style={[styles.message, { color: dangerTextColor(isDark) }]}>{children}</Text>;
}

/** Rename Workout: the custom workout under way, the name alone, with no Add
 *  to the program (only the name changes). */
export function RenameWorkoutStep({ name, onSave, entering }: { name: string; onSave: (name: string) => void; entering: Entering }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const [typed, setTyped] = useState(() => (name === CUSTOM_WORKOUT_NAME ? "" : displayWorkoutName(name)));
  const next = typed.trim() || CUSTOM_WORKOUT_NAME;
  const isRest = readsAsRest(next);
  const save = () => {
    if (isRest) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSave(next);
  };
  return (
    <Reanimated.View entering={entering} style={styles.body}>
      <Text style={[styles.title, { color: t.tp }]}>Rename Workout</Text>
      <NameField value={typed} onChange={setTyped} onSubmit={save} focused selectAll />
      {isRest ? <NameNote>{REST_NAME_TAKEN}</NameNote> : null}
      <SheetPill label="Save Name" variant="primary" onPress={save} disabled={isRest} />
    </Reanimated.View>
  );
}

/** Beginning a custom workout, on a sheet that holds which step it's on
 *  (`step`, so the sheet glides to it): here from its first step each time
 *  it's mounted, its name empty. */
export function CustomWorkoutSteps({ step, onStep, entering, saved, onSavedChanged, program, history, today, onStart }: Begins & {
  step: CustomStep;
  onStep: (step: CustomStep) => void;
  entering: Entering;
  /** The saved workouts, newest first, and what reads them again once one's
   *  renamed or deleted (hooks/useSavedWorkouts.ts). */
  saved: SavedWorkout[];
  onSavedChanged: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const [name, setName] = useState("");
  const [addToProgram, setAddToProgram] = useState(false);
  const [newName, setNewName] = useState("");
  const [nameTaken, setNameTaken] = useState(false);

  const open = (s: SavedWorkout) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onStep({ kind: "saved", id: s.id });
  };
  const current = step.kind === "start" ? undefined : saved.find(s => s.id === step.id);

  const addRow = program ? (
    <View style={styles.addWrap}>
      <Pressable
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setAddToProgram(v => !v); }}
        style={[styles.addRow, { borderColor: t.sheetLine }]}
        accessibilityRole="switch"
        accessibilityState={{ checked: addToProgram }}
        accessibilityLabel={`Add to ${program.name}`}
      >
        <View style={styles.addText}>
          {/* A program's name wraps, never cut short. */}
          <Text style={[styles.addTitle, { color: t.tp }]}>Add to {program.name}</Text>
          <Text style={[styles.addSub, { color: t.ts }]}>Saves its stats under this program in your Journal</Text>
        </View>
        <AppSwitch value={addToProgram} onValueChange={setAddToProgram} />
      </Pressable>
    </View>
  ) : null;

  const stepHeader = (title: string, back: () => void, sub?: string) => (
    <View style={styles.stepHeader}>
      <Pressable onPress={back} style={styles.stepBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}>
        <Ionicons name="chevron-back" size={22} color={t.tp} />
      </Pressable>
      <View style={styles.stepTitles}>
        <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
        {sub ? <Text style={[styles.sub, { color: t.ts }]}>{sub}</Text> : null}
      </View>
      <View style={styles.stepBack} />
    </View>
  );

  // ── A saved workout's own step ──
  if (step.kind === "saved" && current) {
    const lines = supersetLines(current.exercises, e => e.id);
    const start = () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onStart({ name: current.name, addToProgram, saved: current });
    };
    return (
      <Reanimated.View key="saved" entering={entering} style={styles.body}>
        {stepHeader(current.name, () => onStep(FIRST_CUSTOM_STEP), savedSummary(current, history, today))}
        {current.exercises.length > 0 ? (
          <View style={styles.exList}>
            {current.exercises.map((ex, i) => (
              <View key={ex.id} style={[styles.exRow, i > 0 && { borderTopWidth: 1, borderTopColor: t.sheetLine }]}>
                <NumberBadge n={i + 1} isDark={isDark} size={28} wash />
                <View style={styles.exText}>
                  <Text style={[styles.exName, { color: t.tp }]}>{ex.name}</Text>
                  {lines.get(ex.id) ? (
                    <Text style={[styles.exSuperset, { color: accentTextColor(isDark) }]}>{lines.get(ex.id)}</Text>
                  ) : null}
                </View>
                <Text style={[styles.exSets, { color: t.ts }]}>{setsInWords(ex)}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[styles.message, { color: t.ts }]}>No exercises in it yet: add them as you go.</Text>
        )}
        {addRow}
        <SheetPill label={`Start ${current.name}`} variant="primary" onPress={start} />
        <SheetPill
          label="Rename"
          icon={c => <SquarePenIcon size={18} color={c} />}
          onPress={() => { setNewName(current.name); setNameTaken(false); onStep({ kind: "rename", id: current.id }); }}
        />
        <SheetPill
          label="Delete Saved Workout"
          variant="danger"
          icon={c => <TrashIcon size={17} color={c} />}
          onPress={() => onStep({ kind: "delete", id: current.id })}
        />
      </Reanimated.View>
    );
  }

  // ── Renaming a saved workout ──
  if (step.kind === "rename" && current) {
    const next = displayWorkoutName(newName).trim() || CUSTOM_WORKOUT_NAME;
    const isRest = readsAsRest(next);
    const save = () => {
      if (isRest) return;
      // One of each name (utils/savedWorkouts.ts).
      if (savedNamed(saved, next, current.id)) { setNameTaken(true); return; }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      void updateSavedWorkout(current.id, { name: next }).then(() => {
        onSavedChanged();
        onStep({ kind: "saved", id: current.id });
      }, e => {
        // The name stays typed in its box, to try again.
        if (__DEV__) console.warn("[avenas]", "rename a saved workout", e);
        sayNotSaved("the new name");
      });
    };
    return (
      <Reanimated.View key="rename" entering={entering} style={styles.body}>
        {stepHeader("Rename Workout", () => onStep({ kind: "saved", id: current.id }))}
        <NameField value={newName} onChange={v => { setNewName(v); setNameTaken(false); }} onSubmit={save} focused selectAll />
        {nameTaken
          ? <NameNote>{`You already have a saved workout called ${displayWorkoutName(newName).trim()}.`}</NameNote>
          : isRest ? <NameNote>{REST_NAME_TAKEN}</NameNote> : null}
        <SheetPill label="Save Name" variant="primary" onPress={save} disabled={isRest} />
      </Reanimated.View>
    );
  }

  // ── Deleting a saved workout: asked as a step ──
  if (step.kind === "delete" && current) {
    return (
      <Reanimated.View key="delete" entering={entering} style={styles.body}>
        <Text style={[styles.title, { color: t.tp }]}>Delete {current.name}?</Text>
        <Text style={[styles.message, { color: t.ts }]}>
          {`It comes off your saved workouts. The ${current.name} sessions you've logged stay in your Journal.`}
        </Text>
        <SheetPill
          label="Delete"
          variant="danger"
          icon={c => <TrashIcon size={17} color={c} />}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            void deleteSavedWorkout(current.id).then(() => {
              onSavedChanged();
              onStep(FIRST_CUSTOM_STEP);
            }, e => {
              if (__DEV__) console.warn("[avenas]", "delete a saved workout", e);
              sayNotSaved("that change");
            });
          }}
        />
        <SheetPill label="Cancel" variant="cancel" onPress={() => onStep({ kind: "saved", id: current.id })} />
      </Reanimated.View>
    );
  }

  // ── The first step: the saved ones, then a new one ──
  const typed = name.trim() || CUSTOM_WORKOUT_NAME;
  const typedRest = readsAsRest(typed);
  const startNew = () => {
    if (typedRest) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onStart({ name: typed, addToProgram });
  };
  return (
    <Reanimated.View key="start" entering={entering} style={styles.body}>
      <Text style={[styles.title, { color: t.tp }]}>Custom Workout</Text>
      {saved.length > 0 ? (
        <>
          <View style={styles.sectionRow}>
            <Text style={[styles.section, { color: t.ts }]}>YOUR SAVED WORKOUTS</Text>
            <Text style={[styles.count, { color: t.ts }]}>{`${saved.length} of ${SAVED_WORKOUTS_MAX}`}</Text>
          </View>
          <SavedWorkoutList saved={saved} history={history} today={today} onOpen={open} />
          <Text style={[styles.section, styles.sectionAfter, { color: t.ts }]}>OR START A NEW ONE</Text>
        </>
      ) : null}
      {/* The keyboard up by itself only when the name is all there is: over a
          list of saved workouts it would hide them. */}
      <NameField value={name} onChange={setName} onSubmit={startNew} focused={saved.length === 0} />
      {typedRest ? <NameNote>{REST_NAME_TAKEN}</NameNote> : null}
      {addRow}
      <SheetPill label={saved.length > 0 ? "Start New Workout" : "Start Workout"} variant="primary" onPress={startNew} disabled={typedRest} />
    </Reanimated.View>
  );
}

export default function CustomWorkoutSheet({ visible, onClose, program, history, today, onStart }: Begins & {
  visible: boolean;
  onClose: () => void;
}) {
  const { step, goTo, entering } = useSheetStep(visible, FIRST_CUSTOM_STEP);

  // The saved workouts, read as it opens (another phone's merged in since, or
  // one deleted on the builder's page).
  const { saved, reload } = useSavedWorkouts(visible);

  // What runs once the sheet has slid away (`leave` below): after its close.
  const after = useRef<(() => void) | null>(null);
  const handleClose = useCallback(() => {
    const next = after.current;
    after.current = null;
    onClose();
    next?.();
  }, [onClose]);

  return (
    <SimpleSheet visible={visible} onClose={handleClose} stepKey={step.kind}>
      {close => {
        const leave = (then: () => void) => { after.current = then; close(); };
        return (
          <CustomWorkoutSteps
            step={step}
            onStep={goTo}
            entering={entering}
            saved={saved}
            onSavedChanged={() => void reload()}
            program={program}
            history={history}
            today={today}
            onStart={start => leave(() => onStart(start))}
          />
        );
      }}
    </SimpleSheet>
  );
}

const styles = StyleSheet.create({
  body:         { paddingHorizontal: 20, paddingTop: 4, gap: 12 },
  title:        { fontFamily: FontFamily.bold, fontSize: 20, textAlign: "center" },
  sub:          { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", marginTop: 2 },
  message:      { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21, textAlign: "center", paddingHorizontal: 8 },
  sectionRow:   { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4, marginTop: 4, marginBottom: -4 },
  section:      { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1, paddingHorizontal: 4, marginBottom: -4 },
  sectionAfter: { marginTop: 8 },
  count:        { fontFamily: FontFamily.semibold, fontSize: 12 },
  field:        { borderRadius: 14, borderWidth: 1 },
  fieldInput:   { fontFamily: FontFamily.semibold, fontSize: 17, paddingHorizontal: 16, height: 50 },
  addWrap:      { marginHorizontal: -20 },
  addRow:       { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1 },
  addText:      { flex: 1, gap: 2 },
  addTitle:     { fontFamily: FontFamily.bold, fontSize: 15 },
  addSub:       { fontFamily: FontFamily.regular, fontSize: 12 },
  stepHeader:   { flexDirection: "row", alignItems: "flex-start" },
  stepBack:     { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  stepTitles:   { flex: 1, alignItems: "center", paddingTop: 4 },
  // Straight on the sheet, a t.sheetLine between rows, as every pop-up's
  // (user request, 2026-11-25: they were in a white card).
  exList:       { paddingHorizontal: 4 },
  exRow:        { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 10 },
  exText:       { flex: 1 },
  exName:       { fontFamily: FontFamily.semibold, fontSize: 15 },
  exSuperset:   { fontFamily: FontFamily.semibold, fontSize: 12, marginTop: 1 },
  exSets:       { fontFamily: FontFamily.regular, fontSize: 13 },
});
