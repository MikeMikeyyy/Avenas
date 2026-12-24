// The Workout tab's Workout Options (the first line of the menu its + opens,
// or a rest day's + itself) and everything it goes on to, as steps of one
// pop-up: Change Workout Day with its other programs, Custom Workout with the
// saved ones (components/CustomWorkoutSheet.tsx), and on a custom workout its
// Rename and its Make Room. They were three pop-ups, one going as the next came
// up in its place at another height; as steps the one pop-up glides from each
// to the next (user request, 2026-12-17; components/SheetSteps.tsx).
//
// What leaves it (a day picked, a custom workout begun or renamed, Reset,
// Delete, Choose a Program, a save) runs once it has slid away, for the prompt
// or the page it opens (`leave`).
//
// Log Workout's too, the Journal's page for a workout done on an earlier day
// (user request, 2026-12-20: "the workout options should also be the same"):
// Change Workout Day with that date's days (ChangeDay `on`) and no Rest Day,
// Custom Workout, Focus Mode. It has no custom workout's own options (`custom`
// null): what it enters is saved by its Save Workout, nothing in between.

import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { TouchableOpacity } from "./Touchables";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated from "react-native-reanimated";

import SimpleSheet from "./trainer/SimpleSheet";
import SheetPill, { SheetToggle } from "./SheetPill";
import SavedWorkoutList from "./SavedWorkoutList";
import DumbbellIcon from "./DumbbellIcon";
import SquarePenIcon from "./SquarePenIcon";
import TrashIcon from "./TrashIcon";
import { useSheetStep } from "./SheetSteps";
import { CustomWorkoutSteps, FIRST_CUSTOM_STEP, RenameWorkoutStep, type CustomStart, type CustomStep } from "./CustomWorkoutSheet";
import { APP_DARK, APP_LIGHT, FontFamily, dangerTextColor } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import type { CompletedWorkout, Exercise, ProgramDayRef, SavedProgram, SavedWorkout } from "../constants/programs";
import { programDays } from "../utils/programDays";
import { takesSessionOn } from "../utils/programRuns";
import { SAVED_WORKOUTS_MAX, isSavedAsIs, roomNeeded } from "../utils/savedWorkouts";
import { confirmDeleteSaved, saveAfterRoom, saveCustomWorkout, sayWorkoutSaved, type SaveDone, type SaveRequest } from "../utils/savedWorkoutPrompts";
import { useSavedWorkouts } from "../hooks/useSavedWorkouts";

/** The custom workout on the tab: its own options in place of Custom Workout
 *  (user request, 2026-11-21; utils/customWorkout.ts). Save Workout asks its
 *  questions over the sheet (utils/savedWorkoutPrompts.ts), and with five kept
 *  the sheet's next step is Make Room. */
export interface CustomWorkoutOptions {
  /** Its name now. */
  name: string;
  /** Under way: its clock, a set ticked or typed, a session note. */
  started: boolean;
  /** Anything in it to reset: an exercise, or it's started. */
  hasContent: boolean;
  /** An exercise in it: something to save. */
  hasExercises: boolean;
  onRename: (name: string) => void;
  onReset: () => void;
  onDelete: () => void;
  /** With no program active: My Programs, to make one active in its place. */
  onChooseProgram?: () => void;
  /** Save Workout: what's kept of it (utils/savedWorkouts.ts savedExercises),
   *  made as it's tapped; null with no exercise in it to keep. */
  saveRequest: () => SaveRequest | null;
  /** Saved: the saved workout it now is, which the next Save asks about. */
  onSaved: (saved: SavedWorkout) => void;
}

/** Change Workout Day, with a program active. */
export interface ChangeDay {
  program: SavedProgram;
  /** Every program, the active one among them. */
  programs: SavedProgram[];
  /** The day loaded now, "Rest" on a rest day. */
  name: string;
  /** Its id, so the tick lands on the right row when the cycle schedules the
   *  same name twice. */
  dayId?: string;
  onPick: (day: ProgramDayRef | "Rest", from?: SavedProgram) => void;
  /** The date the day is picked for, when it isn't the training day (`today`):
   *  Log Workout's, the day it's logging (user request, 2026-12-20). Only the
   *  programs that take a session then are offered. */
  on?: string;
  /** Rest Day among the days (the Workout tab's). Log Workout's has none: it's
   *  for entering a workout, and the Journal's Log a Workout offers a date's
   *  Rest Day itself. */
  restDay?: boolean;
}

/** The date a ChangeDay's days are for. */
const dayOf = (changeDay: ChangeDay, today: string) => changeDay.on ?? today;

type Step =
  | { kind: "options" }
  /** A sixth waiting to be saved. */
  | { kind: "room"; name: string; exercises: Exercise[] }
  /** The active program's days, the other programs, one of those's days. */
  | { kind: "days" }
  | { kind: "others" }
  | { kind: "program"; program: SavedProgram }
  | { kind: "custom"; on: CustomStep }
  | { kind: "rename" };
const OPTIONS: Step = { kind: "options" };

/** Slides the sheet away, then runs this. */
type Leave = (then: () => void) => void;

/** A step's name, pinned over what scrolls, between its back chevron and as
 *  much room on the other side. Change Workout Day's are the smaller ones, a
 *  program's name having to fit there; `large` is Workout Options' own size. */
function StepTitle({ title, sub, large, onBack }: { title: string; sub?: string; large?: boolean; onBack: () => void }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={[styles.stepTitle, large && styles.stepTitleLarge]}>
      <TouchableOpacity
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onBack(); }}
        style={styles.back}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Ionicons name="chevron-back" size={20} color={t.tp} />
      </TouchableOpacity>
      <View style={[styles.stepWords, large && styles.stepWordsLarge]}>
        {/* A program's name wraps, never cut short. */}
        <Text style={[large ? styles.stepNameLarge : styles.stepName, { color: t.tp }]}>{title}</Text>
        {sub ? <Text style={[large ? styles.stepSubLarge : styles.stepSub, { color: t.ts }]}>{sub}</Text> : null}
      </View>
      <View style={styles.back} />
    </View>
  );
}

/** One day to pick. Its place is said only when its program has another of its
 *  name, so the common case stays a plain "Push". The day loaded now is
 *  `selected`: accent ring and a tick, the same pill. */
function DayPill({ day, selected, onPress }: { day: ProgramDayRef; selected?: boolean; onPress: () => void }) {
  return (
    <SheetPill
      label={day.duplicateLabel ? `${day.label} · day ${day.index + 1}` : day.label}
      icon={c => <DumbbellIcon size={18} color={c} />}
      selected={selected}
      onPress={onPress}
    />
  );
}

/** The programs Change Workout Day offers besides the active one. Archived
 *  ones stay out of the way here as on My Programs (utils/programArchive.ts). */
const otherPrograms = (changeDay: ChangeDay, today: string) => {
  const { program, programs } = changeDay;
  const on = dayOf(changeDay, today);
  return programs.filter(p => p.id !== program.id && !p.archivedAt && takesSessionOn(p, on));
};

/** The active program's days, Rest, and the way to the other programs. */
function DaysStep({ changeDay, today, onPick, onOthers }: {
  changeDay: ChangeDay;
  today: string;
  onPick: (day: ProgramDayRef | "Rest") => void;
  onOthers: () => void;
}) {
  const { program, name, dayId } = changeDay;
  // Every training slot, NOT deduped by name: a cycle that schedules "Upper"
  // twice has two distinct days with their own exercises, and collapsing them
  // made the second one unreachable (and resolved a tap onto the first).
  // Only days of programs that take a session on the day (utils/programRuns.ts
  // takesSessionOn): before the active program starts its days aren't offered
  // ("Until then, your days are rest days"), since a session from before its
  // start read as a finished run of it on Compare.
  const days = takesSessionOn(program, dayOf(changeDay, today)) ? programDays(program) : [];
  return (
    <>
      {days.map(day => (
        // By its id when it's known: two days can read "Upper", and only one
        // of them is the one loaded. By name for a session started before ids
        // existed.
        <DayPill
          key={day.key}
          day={day}
          selected={dayId ? day.dayId === dayId : day.label === name}
          onPress={() => onPick(day)}
        />
      ))}
      {/* Rest is no program's: one option that puts recovery on today. */}
      {changeDay.restDay !== false ? (
        <SheetPill
          label="Rest Day"
          icon={c => <Ionicons name="moon-outline" size={18} color={c} />}
          selected={name === "Rest"}
          onPress={() => onPick("Rest")}
        />
      ) : null}
      {otherPrograms(changeDay, today).length > 0 ? (
        <SheetPill
          label="Other Programs"
          icon={c => <Ionicons name="albums-outline" size={18} color={c} />}
          onPress={onOthers}
        />
      ) : null}
    </>
  );
}

export default function WorkoutOptionsSheet({
  open, onClose, changeDay, custom, program, onStart, focusMode, onToggleFocusMode, history, today,
}: {
  /** What it opens on: its options, or Custom Workout straight away (a new
   *  account's first, app/account-created.tsx), whose back is the options.
   *  Null: shut. */
  open: "options" | "custom" | null;
  onClose: () => void;
  /** With a program active. */
  changeDay: ChangeDay | null;
  /** With a custom workout on the tab, not yet finished. */
  custom: CustomWorkoutOptions | null;
  /** The program a custom workout can be added to today, or null. */
  program: SavedProgram | null;
  /** A custom workout begun, new or a saved one. */
  onStart: (start: CustomStart) => void;
  focusMode: boolean;
  onToggleFocusMode: (next: boolean) => void;
  /** The sessions logged and the training day, for when each saved workout was
   *  last done. */
  history: readonly CompletedWorkout[];
  today: string;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const { step, goTo, entering } = useSheetStep<Step>(open, open === "custom" ? { kind: "custom", on: FIRST_CUSTOM_STEP } : OPTIONS);
  const [saving, setSaving] = useState(false);

  // The saved workouts, read as it opens: for Custom Workout's list, for Make
  // Room, and for whether Save Workout is offered. It isn't while the workout
  // is its saved one as saved (isSavedAsIs), only once something's changed
  // (user request, 2026-11-21).
  const { saved, loaded: savedRead, reload } = useSavedWorkouts(open !== null);
  const need = roomNeeded(saved.length);

  // What runs once the sheet has slid away (`leave`, made from the sheet's own
  // close): after its close.
  const after = useRef<(() => void) | null>(null);
  const handleClose = useCallback(() => {
    const next = after.current;
    after.current = null;
    onClose();
    next?.();
  }, [onClose]);
  const leaveBy = (close: () => void): Leave => then => { after.current = then; close(); };

  // Saved: the sheet slides away, then says so.
  const savedAndGone = (outcome: SaveDone, leave: Leave) => {
    custom?.onSaved(outcome.saved);
    leave(() => sayWorkoutSaved(outcome));
  };
  const saveWorkout = async (leave: Leave) => {
    const req = custom?.saveRequest();
    if (!req || saving) return;
    setSaving(true);
    const outcome = await saveCustomWorkout(req).finally(() => setSaving(false));
    if (outcome.kind === "room") {
      await reload();
      goTo({ kind: "room", name: outcome.name, exercises: outcome.exercises });
    } else if (outcome.kind === "saved" || outcome.kind === "unchanged") {
      savedAndGone(outcome, leave);
    }
  };
  const saveIntoRoom = async (name: string, exercises: Exercise[], leave: Leave) => {
    if (saving) return;
    setSaving(true);
    const made = await saveAfterRoom(name, exercises).finally(() => setSaving(false));
    // Another phone's merged in meanwhile: still no room.
    if (!made) { void reload(); return; }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    savedAndGone({ kind: "saved", saved: made, updated: false, first: false }, leave);
  };

  const options = (close: () => void, leave: Leave) => {
    const request = custom?.saveRequest() ?? null;
    const offersSave = savedRead && !!request && !isSavedAsIs(request, saved);
    return (
      <>
        {/* Not on a custom workout under way: Delete Workout, below, is how
            one is left, and asks. A program's workout under way keeps this,
            asked about as a day is picked (the Workout tab's
            handleSelectDay). */}
        {changeDay && !custom?.started ? (
          <SheetPill
            label="Change Workout Day"
            icon={c => <Ionicons name="swap-horizontal-outline" size={18} color={c} />}
            onPress={() => goTo({ kind: "days" })}
          />
        ) : null}
        {custom ? (
          <>
            <SheetPill
              label="Rename Workout"
              icon={c => <SquarePenIcon size={18} color={c} />}
              onPress={() => goTo({ kind: "rename" })}
            />
            {/* Gone while it's its saved workout as saved; with no exercise
                yet, there but dimmed. */}
            {offersSave || (savedRead && !custom.hasExercises) ? (
              <SheetPill
                label="Save Workout"
                icon={c => <Ionicons name="bookmark-outline" size={18} color={c} />}
                sub="Do it again, or build a program from it"
                disabled={!custom.hasExercises || saving}
                onPress={() => void saveWorkout(leave)}
              />
            ) : null}
            <SheetPill
              label="Reset Workout"
              icon={c => <Ionicons name="refresh-outline" size={18} color={c} />}
              disabled={!custom.hasContent}
              onPress={() => leave(custom.onReset)}
            />
            {custom.onChooseProgram ? (
              <SheetPill
                label="Choose a Program"
                icon={c => <Ionicons name="albums-outline" size={18} color={c} />}
                sub={custom.started ? "Making one active deletes this workout" : "Making one active replaces this workout"}
                subTint={custom.started ? dangerTextColor(isDark) : undefined}
                onPress={() => leave(custom.onChooseProgram!)}
              />
            ) : null}
          </>
        ) : (
          <SheetPill
            label="Custom Workout"
            icon={c => <SquarePenIcon size={18} color={c} />}
            onPress={() => goTo({ kind: "custom", on: FIRST_CUSTOM_STEP })}
          />
        )}
        <SheetToggle
          label="Focus Mode"
          icon={c => <Ionicons name="eye-outline" size={18} color={c} />}
          value={focusMode}
          onChange={onToggleFocusMode}
        />
        {custom ? (
          <SheetPill
            label="Delete Workout"
            variant="danger"
            icon={c => <TrashIcon size={17} color={c} />}
            onPress={() => leave(custom.onDelete)}
          />
        ) : null}
        <SheetPill label="Cancel" variant="cancel" onPress={close} />
      </>
    );
  };

  // The title pinned over each step's pills. Custom Workout's and Rename
  // Workout's are on the step itself, the back chevron glass, facing the X.
  const title =
    step.kind === "options" ? <Text style={[styles.optionsTitle, { color: t.tp }]}>Workout Options</Text>
    : step.kind === "days" ? <StepTitle title="Change Workout Day" sub={changeDay?.program.name} onBack={() => goTo(OPTIONS)} />
    : step.kind === "others" ? <StepTitle title="Other Programs" onBack={() => goTo({ kind: "days" })} />
    : step.kind === "program" ? <StepTitle title={step.program.name} onBack={() => goTo({ kind: "others" })} />
    : step.kind === "room" ? (
      <StepTitle
        large
        title="Make Room"
        sub={need === 0
          ? `There's room to save ${step.name} now.`
          : `You can keep ${SAVED_WORKOUTS_MAX} saved workouts. Delete ${need === 1 ? "one" : need} to save ${step.name}.`}
        onBack={() => goTo(OPTIONS)}
      />
    ) : null;
  const backOnGlass = step.kind === "rename" || (step.kind === "custom" && step.on.kind === "start");

  return (
    <SimpleSheet
      visible={open !== null}
      onClose={handleClose}
      onStepBack={backOnGlass ? () => goTo(OPTIONS) : undefined}
      stepKey={step.kind === "custom" ? `custom ${step.on.kind}` : step.kind}
      header={title ? <Reanimated.View key={step.kind} entering={entering}>{title}</Reanimated.View> : null}
      footer={step.kind === "room" ? close => (
        <View style={styles.roomFoot}>
          <SheetPill
            label={`Save ${step.name}`}
            variant="primary"
            disabled={need > 0 || saving}
            onPress={() => void saveIntoRoom(step.name, step.exercises, leaveBy(close))}
          />
          <SheetPill label="Cancel" variant="cancel" onPress={close} />
        </View>
      ) : undefined}
    >
      {close => {
        const leave = leaveBy(close);
        if (step.kind === "custom") {
          return (
            <CustomWorkoutSteps
              step={step.on}
              onStep={on => goTo({ kind: "custom", on })}
              entering={entering}
              saved={saved}
              onSavedChanged={() => void reload()}
              program={program}
              history={history}
              today={today}
              onStart={start => leave(() => onStart(start))}
            />
          );
        }
        if (step.kind === "rename") {
          return custom ? <RenameWorkoutStep name={custom.name} onSave={name => leave(() => custom.onRename(name))} entering={entering} /> : null;
        }
        return (
          <Reanimated.View key={step.kind} entering={entering} style={[styles.body, step.kind === "room" && styles.room]}>
            {step.kind === "options" ? options(close, leave) : null}
            {step.kind === "days" && changeDay ? (
              <DaysStep
                changeDay={changeDay}
                today={today}
                onPick={day => leave(() => changeDay.onPick(day))}
                onOthers={() => goTo({ kind: "others" })}
              />
            ) : null}
            {step.kind === "others" && changeDay ? otherPrograms(changeDay, today).map(p => (
              <SheetPill
                key={p.id}
                label={p.name}
                // Its days in a line, deduped so a cycle that repeats a day
                // doesn't read "Push · Pull · Push · Pull".
                sub={[...new Set(p.cyclePattern.filter(n => n && n !== "Rest"))].join(" · ")}
                onPress={() => goTo({ kind: "program", program: p })}
              />
            )) : null}
            {step.kind === "program" && changeDay ? programDays(step.program).map(day => (
              <DayPill key={day.key} day={day} onPress={() => leave(() => changeDay.onPick(day, step.program))} />
            )) : null}
            {step.kind === "room" ? (
              <SavedWorkoutList
                saved={saved}
                history={history}
                today={today}
                onDelete={s => { void confirmDeleteSaved(s).then(gone => { if (gone) void reload(); }); }}
              />
            ) : null}
          </Reanimated.View>
        );
      }}
    </SimpleSheet>
  );
}

const styles = StyleSheet.create({
  optionsTitle:   { fontFamily: FontFamily.bold, fontSize: 20, textAlign: "center", paddingHorizontal: 24, paddingTop: 4, paddingBottom: 16 },
  stepTitle:      { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 10 },
  stepTitleLarge: { alignItems: "flex-start" },
  back:           { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18 },
  stepWords:      { flex: 1, alignItems: "center" },
  stepWordsLarge: { paddingTop: 4 },
  stepName:       { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center" },
  stepNameLarge:  { fontFamily: FontFamily.bold, fontSize: 20, textAlign: "center" },
  stepSub:        { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", marginTop: 2 },
  stepSubLarge:   { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, textAlign: "center", marginTop: 4 },
  body:           { paddingHorizontal: 20, paddingTop: 14, gap: 12 },
  // Make Room's list, with room under the card for its shadow.
  room:           { paddingTop: 6, paddingBottom: 14 },
  roomFoot:       { paddingHorizontal: 20, paddingTop: 4, gap: 12 },
});
