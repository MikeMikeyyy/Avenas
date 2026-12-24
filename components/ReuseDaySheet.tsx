// The builder's From Other Programs and From Saved Workouts (user request,
// 2026-11-22; utils/reuseDays.ts): one sheet in steps. From Other Programs
// opens on your programs, a row each with how many workout days it has and how
// many are on this program, a chevron to that program's days, which have a
// back to the list. From Saved Workouts opens on your saved workouts. A tick
// puts a copy of the day on the next open day of the program being built, a
// ticked one's + puts another on the next, and an untick takes them off (the
// builder asks first when something put in since would go with them).
//
// No deletes in here (user decision, 2026-11-22: a bin beside a ticked row read
// as "take it off this program"): a saved workout is deleted from its own step
// in Custom Workout, or on Make Room.
//
// Its lists sit straight on the sheet, a t.sheetLine between rows, as on the
// program picker and Reorder Exercises (user request, 2026-11-25: they were in
// a white card, unlike every other pop-up).

import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "./Touchables";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated, { FadeIn } from "react-native-reanimated";

import SimpleSheet from "./trainer/SimpleSheet";
import SheetPill from "./SheetPill";
import BounceButton from "./BounceButton";
import { Tick } from "./trainer/PersonRow";
import { DELETE_CIRCLE_SIZE } from "./DeleteCircleButton";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, accentTextColor } from "../constants/theme";
import { PILL_RADIUS, PILL_SHADOW } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import { SAVED_WORKOUTS_MAX } from "../utils/savedWorkouts";
import { daysInWords, type DaySource } from "../utils/reuseDays";

/** Which of Setup's two buttons opened it. */
export type ReuseStep = "programs" | "saved";

/** A program From Other Programs lists, with its days that can be copied. */
export type ReuseProgram = { id: string; name: string; days: readonly DaySource[] };

type Step = { kind: "programs" } | { kind: "program"; id: string } | { kind: "saved" };

const exercisesIn = (s: DaySource) => `${s.exercises.length} exercise${s.exercises.length === 1 ? "" : "s"}`;

export default function ReuseDaySheet({ opensOn, onClose, saved, programs, daysOf, onToggle, onAddAgain }: {
  /** The step it opens on; null while it's shut. */
  opensOn: ReuseStep | null;
  /** Runs once it has slid away. */
  onClose: () => void;
  saved: readonly DaySource[];
  programs: readonly ReuseProgram[];
  /** The days of the program being built each source is on, by its key. */
  daysOf: ReadonlyMap<string, readonly number[]>;
  onToggle: (s: DaySource) => void;
  /** A ticked one's +: another copy on the next open day. */
  onAddAgain: (s: DaySource) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  // Each opening starts on the step it was opened for, set as it opens rather
  // than in an effect after.
  const [step, setStep] = useState<Step>({ kind: "programs" });
  const [wasOpen, setWasOpen] = useState<ReuseStep | null>(opensOn);
  if (opensOn !== wasOpen) {
    setWasOpen(opensOn);
    if (opensOn) setStep(opensOn === "saved" ? { kind: "saved" } : { kind: "programs" });
  }
  // A program gone meanwhile (deleted on the other phone) is back to the list.
  const current = step.kind === "program" ? programs.find(p => p.id === step.id) : undefined;
  const showing: Step["kind"] = step.kind === "program" && !current ? "programs" : step.kind;

  const row = (s: DaySource, sub: string, i: number) => {
    const days = daysOf.get(s.key) ?? [];
    const on = days.length > 0;
    return (
      <View key={s.key} style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: t.sheetLine }]}>
        <Pressable
          onPress={() => onToggle(s)}
          style={styles.tap}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: on }}
          accessibilityLabel={on ? `${s.name}, ${sub}, on ${daysInWords(days)}` : `${s.name}, ${sub}`}
        >
          <Tick on={on} tone="add" />
          <View style={styles.text}>
            {/* A name wraps rather than ending in "…". */}
            <Text style={[styles.name, { color: t.tp }]}>{s.name}</Text>
            <View style={styles.subRow}>
              <Text style={[styles.sub, { color: t.ts }]}>{sub}</Text>
              {on ? (
                <View style={[styles.dayTag, { backgroundColor: `${ACCT}24` }]}>
                  <Text style={[styles.dayTagText, { color: accentTextColor(isDark) }]}>{daysInWords(days)}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </Pressable>
        {on ? (
          <BounceButton
            onPress={() => onAddAgain(s)}
            accessibilityRole="button"
            accessibilityLabel={`Put ${s.name} on another day too`}
          >
            <View style={[styles.again, { backgroundColor: t.ctrl }, PILL_SHADOW]}>
              <Ionicons name="add" size={18} color={t.tp} />
            </View>
          </BounceButton>
        ) : null}
      </View>
    );
  };

  const heading = (title: string, help: string) => (
    <>
      <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
      <Text style={[styles.help, { color: t.ts }]}>{help}</Text>
    </>
  );

  return (
    <SimpleSheet
      visible={opensOn !== null}
      onClose={onClose}
      stepKey={showing}
      footer={close => (showing === "programs" ? null : (
        <View style={styles.doneRow}>
          <SheetPill label="Done" variant="primary" onPress={close} />
        </View>
      ))}
    >
      {showing === "saved" ? (
        <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
          {heading("Saved Workouts", "Tick one to put it on the next open day. Its + puts it on another day too.")}
          <Text style={[styles.section, { color: t.ts }]}>{`${saved.length} OF ${SAVED_WORKOUTS_MAX} SAVED`}</Text>
          <View style={styles.list}>{saved.map((s, i) => row(s, exercisesIn(s), i))}</View>
        </Reanimated.View>
      ) : showing === "program" && current ? (
        <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
          <View style={styles.stepHeader}>
            <Pressable
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setStep({ kind: "programs" }); }}
              style={styles.stepBack}
              accessibilityRole="button"
              accessibilityLabel="Back to Other Programs"
              hitSlop={8}
            >
              <Ionicons name="chevron-back" size={22} color={t.tp} />
            </Pressable>
            {/* A program's name wraps, never cut short. */}
            <Text style={[styles.title, styles.stepTitle, { color: t.tp }]}>{current.name}</Text>
            <View style={styles.stepBack} />
          </View>
          <Text style={[styles.help, { color: t.ts }]}>Tick a day to copy it onto the next open day. Its sets, reps and weights come with it.</Text>
          <Text style={[styles.section, { color: t.ts }]}>ITS WORKOUT DAYS</Text>
          <View style={styles.list}>
            {current.days.map((d, i) => row(d, `Its day ${d.from.kind === "program" ? d.from.index + 1 : i + 1} · ${exercisesIn(d)}`, i))}
          </View>
        </Reanimated.View>
      ) : (
        <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
          {heading("Other Programs", "Pick a program to copy its days from.")}
          <Text style={[styles.section, { color: t.ts }]}>YOUR PROGRAMS</Text>
          <View style={styles.list}>
            {programs.map((p, i) => {
              const here = p.days.filter(d => daysOf.has(d.key)).length;
              const n = p.days.length;
              const line = `${n} workout day${n === 1 ? "" : "s"}${here > 0 ? ` · ${here} on this program` : ""}`;
              return (
                <BounceButton
                  key={p.id}
                  onPress={() => setStep({ kind: "program", id: p.id })}
                  accessibilityRole="button"
                  accessibilityLabel={`${p.name}, ${line}`}
                >
                  <View style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: t.sheetLine }]}>
                    <View style={styles.text}>
                      <Text style={[styles.name, { color: t.tp }]}>{p.name}</Text>
                      <Text style={[styles.sub, { color: t.ts }]}>{line}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={t.ts} />
                  </View>
                </BounceButton>
              );
            })}
          </View>
        </Reanimated.View>
      )}
    </SimpleSheet>
  );
}

const styles = StyleSheet.create({
  body:       { paddingHorizontal: 20, paddingTop: 4, gap: 12 },
  title:      { fontFamily: FontFamily.bold, fontSize: 20, textAlign: "center" },
  help:       { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, textAlign: "center", paddingHorizontal: 12, marginTop: -6 },
  section:    { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1, paddingHorizontal: 4, marginTop: 4, marginBottom: -4 },
  stepHeader: { flexDirection: "row", alignItems: "flex-start" },
  stepBack:   { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  stepTitle:  { flex: 1, paddingTop: 4 },
  list:       {},
  row:        { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 62, paddingVertical: 8, paddingHorizontal: 4 },
  tap:        { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, alignSelf: "stretch" },
  text:       { flex: 1, gap: 1 },
  name:       { fontFamily: FontFamily.bold, fontSize: 16 },
  subRow:     { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 1 },
  sub:        { fontFamily: FontFamily.regular, fontSize: 13 },
  dayTag:     { paddingHorizontal: 10, paddingVertical: 3, borderRadius: PILL_RADIUS },
  dayTagText: { fontFamily: FontFamily.bold, fontSize: 12 },
  again:      { width: DELETE_CIRCLE_SIZE, height: DELETE_CIRCLE_SIZE, borderRadius: DELETE_CIRCLE_SIZE / 2, alignItems: "center", justifyContent: "center" },
  doneRow:    { paddingHorizontal: 20, paddingTop: 12 },
});
