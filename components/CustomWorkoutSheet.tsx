// Beginning a custom workout (user request, 2026-11-21; utils/savedWorkouts.ts):
// the saved workouts to start from, a row each (SavedWorkoutList), then a new
// one by its name. A saved one opens on its own step first: its exercises,
// Start, Rename, and Delete, which asks as a step of its own. With none saved,
// it's the name alone, as it always was. Also the Workout tab's Rename
// Workout, the name alone (`renaming`).
//
// A name field opens EMPTY with "Custom Workout" as its placeholder (user
// report, 2026-10-22: it opened holding the words, and typing added to them,
// saving "Custom WorkoutLegs"); a rename opens on the name it has, all of it
// selected, so typing replaces it.

import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated, { FadeIn } from "react-native-reanimated";

import SimpleSheet from "./trainer/SimpleSheet";
import SheetPill from "./SheetPill";
import NumberBadge from "./NumberBadge";
import AppSwitch from "./AppSwitch";
import SavedWorkoutList from "./SavedWorkoutList";
import SquarePenIcon from "./SquarePenIcon";
import TrashIcon from "./TrashIcon";
import { APP_DARK, APP_LIGHT, DANGER_BRIGHT, FontFamily, accentTextColor, dangerTextColor } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import type { CompletedWorkout, SavedProgram, SavedWorkout } from "../constants/programs";
import { CUSTOM_WORKOUT_NAME } from "../utils/customWorkout";
import { displayWorkoutName, readsAsRest, REST_NAME_TAKEN } from "../utils/programDays";
import { SAVED_WORKOUTS_MAX, savedNamed, savedSummary, setsInWords } from "../utils/savedWorkouts";
import { deleteSavedWorkout, updateSavedWorkout } from "../utils/savedWorkoutStore";
import { supersetLines } from "../utils/supersets";
import { useSavedWorkouts } from "../hooks/useSavedWorkouts";

type Step =
  | { kind: "start" }
  | { kind: "saved"; id: string }
  | { kind: "rename"; id: string }
  | { kind: "delete"; id: string };

/** How a custom workout is begun: a new one by its name, or a saved one. */
export type CustomStart = { name: string; addToProgram: boolean; saved?: SavedWorkout };

export default function CustomWorkoutSheet({
  visible, onClose, onBack, program, history, today, onStart, renaming, onRename,
}: {
  visible: boolean;
  onClose: () => void;
  /** Opened from Workout Options: its glass back chevron, on the first step. */
  onBack?: () => void;
  /** The program a custom workout can be added to today, or null. */
  program: SavedProgram | null;
  /** The sessions logged, for when each saved one was last done. */
  history: readonly CompletedWorkout[];
  /** The training day the app is on (YYYY-MM-DD). */
  today: string;
  /** Runs once the sheet has slid away. */
  onStart: (start: CustomStart) => void;
  /** Renaming the custom workout under way: its name now. The sheet is the
   *  name alone, with no Add to the program (the name alone changes). */
  renaming?: string;
  onRename?: (name: string) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const [step, setStep] = useState<Step>({ kind: "start" });
  const [name, setName] = useState("");
  const [addToProgram, setAddToProgram] = useState(false);
  const [newName, setNewName] = useState("");
  const [nameTaken, setNameTaken] = useState(false);
  const nameRef = useRef<TextInputInstance>(null);
  const renameRef = useRef<TextInputInstance>(null);
  const isRename = renaming !== undefined && !!onRename;

  // Each opening starts on the first step, empty (a rename on its name), set
  // as it opens rather than in an effect after.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setStep({ kind: "start" });
      setName(isRename && renaming !== CUSTOM_WORKOUT_NAME ? displayWorkoutName(renaming) : "");
      setAddToProgram(false);
      setNameTaken(false);
    }
  }

  // The saved workouts, read as it opens (another phone's merged in since, or
  // one deleted on the builder's page).
  const { saved, reload } = useSavedWorkouts(visible && !isRename);

  // The name field takes the keyboard once the sheet is up, when it's all
  // there is: over a list of saved workouts, the keyboard would hide them.
  useEffect(() => {
    if (!visible || (!isRename && saved.length > 0)) return;
    const timer = setTimeout(() => nameRef.current?.focus(), 380);
    return () => clearTimeout(timer);
  }, [visible, isRename, saved.length]);
  // A saved workout's Rename takes the keyboard as its step comes up.
  useEffect(() => {
    if (step.kind !== "rename") return;
    const timer = setTimeout(() => renameRef.current?.focus(), 200);
    return () => clearTimeout(timer);
  }, [step.kind]);

  // What runs once the sheet has slid away (`leave` below): after its close.
  const after = useRef<(() => void) | null>(null);
  const handleClose = useCallback(() => {
    const next = after.current;
    after.current = null;
    onClose();
    next?.();
  }, [onClose]);

  const open = (s: SavedWorkout) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setStep({ kind: "saved", id: s.id });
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

  const nameField = (value: string, onChange: (v: string) => void, onSubmit: () => void, ref: typeof nameRef, selectAll: boolean) => (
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

  return (
    <SimpleSheet visible={visible} onClose={handleClose} onBack={step.kind === "start" ? onBack : undefined}>
      {close => {
        const leave = (then: () => void) => { after.current = then; close(); };
        const typed = name.trim() || CUSTOM_WORKOUT_NAME;
        // No workout may be called Rest: the word marks a rest day, and a
        // custom workout named it made today one (utils/programDays.ts
        // readsAsRest). Said under the field, its button dim till it changes.
        const typedRest = readsAsRest(typed);
        const restNote = (
          <Text style={[styles.message, { color: dangerTextColor(isDark) }]}>{REST_NAME_TAKEN}</Text>
        );

        // ── Rename Workout: the custom workout under way ──
        if (isRename) {
          const save = () => {
            if (typedRest) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            leave(() => onRename!(typed));
          };
          return (
            <View style={styles.body}>
              <Text style={[styles.title, { color: t.tp }]}>Rename Workout</Text>
              {nameField(name, setName, save, nameRef, true)}
              {typedRest ? restNote : null}
              <SheetPill label="Save Name" variant="primary" onPress={save} disabled={typedRest} />
            </View>
          );
        }

        // ── A saved workout's own step ──
        if (step.kind === "saved" && current) {
          const lines = supersetLines(current.exercises, e => e.id);
          const start = () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            leave(() => onStart({ name: current.name, addToProgram, saved: current }));
          };
          return (
            <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
              {stepHeader(current.name, () => setStep({ kind: "start" }), savedSummary(current, history, today))}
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
                onPress={() => { setNewName(current.name); setNameTaken(false); setStep({ kind: "rename", id: current.id }); }}
              />
              <SheetPill
                label="Delete Saved Workout"
                tint={DANGER_BRIGHT}
                icon={c => <TrashIcon size={17} color={c} />}
                onPress={() => setStep({ kind: "delete", id: current.id })}
              />
            </Reanimated.View>
          );
        }

        // ── Renaming a saved workout ──
        if (step.kind === "rename" && current) {
          const next = displayWorkoutName(newName).trim() || CUSTOM_WORKOUT_NAME;
          const nextRest = readsAsRest(next);
          const save = () => {
            if (nextRest) return;
            // One of each name (utils/savedWorkouts.ts).
            if (savedNamed(saved, next, current.id)) { setNameTaken(true); return; }
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            void updateSavedWorkout(current.id, { name: next }).then(() => {
              void reload();
              setStep({ kind: "saved", id: current.id });
            });
          };
          return (
            <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
              {stepHeader("Rename Workout", () => setStep({ kind: "saved", id: current.id }))}
              {nameField(newName, v => { setNewName(v); setNameTaken(false); }, save, renameRef, true)}
              {nameTaken ? (
                <Text style={[styles.message, { color: dangerTextColor(isDark) }]}>
                  {`You already have a saved workout called ${displayWorkoutName(newName).trim()}.`}
                </Text>
              ) : nextRest ? restNote : null}
              <SheetPill label="Save Name" variant="primary" onPress={save} disabled={nextRest} />
            </Reanimated.View>
          );
        }

        // ── Deleting a saved workout: asked as a step ──
        if (step.kind === "delete" && current) {
          return (
            <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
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
                    void reload();
                    setStep({ kind: "start" });
                  });
                }}
              />
              <SheetPill label="Cancel" variant="cancel" onPress={() => setStep({ kind: "saved", id: current.id })} />
            </Reanimated.View>
          );
        }

        // ── The first step: the saved ones, then a new one ──
        const startNew = () => {
          if (typedRest) return;
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          leave(() => onStart({ name: typed, addToProgram }));
        };
        return (
          <View style={styles.body}>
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
            {nameField(name, setName, startNew, nameRef, false)}
            {typedRest ? restNote : null}
            {addRow}
            <SheetPill label={saved.length > 0 ? "Start New Workout" : "Start Workout"} variant="primary" onPress={startNew} disabled={typedRest} />
          </View>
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
