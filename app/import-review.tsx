// An import, looked over before it's saved (from Settings > Import & Export,
// which read the file into utils/importStore.ts's pendingImport). What's in it,
// what each day already logged in Avenas gets (Skip, Replace or Keep Both, day
// by day, Skip unless chosen; user decision 2026-11-25), the unit its weights
// are in when the file doesn't say (Strong's older export), and what each of
// its exercises becomes.
//
// Exercises are matched as utils/exerciseMatch.ts says: sure ones under
// Matched, guesses under To Check, the rest under No Match, which come in under
// their own names: in the Journal and their history, never in the picker (user
// decision, 2026-10-23). A tap on any changes it in the exercise picker
// (changing={its name}), or keeps its own name. A custom exercise made from the
// picker comes back to the same exercise's picker, as the builder's swap does.
//
// Import saves the plan as this page shows it (utils/workoutImport.ts
// planImport) through utils/importStore.ts, which leaves out a day logged on
// since and can undo it. One that replaces any of yours asks first.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Platform } from "react-native";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import NeuCard from "../components/NeuCard";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";
import GlassButton from "../components/GlassButton";
import ExercisePicker from "../components/ExercisePicker";
import SegmentedControl from "../components/SegmentedControl";
import { useTheme } from "../contexts/ThemeContext";
import { useUnit } from "../contexts/UnitContext";
import { APP_LIGHT, APP_DARK, FontFamily, ACCT, ON_FILL, accentTextColor, replacedTextColor } from "../constants/theme";
import { PILL_H, darkGlow, pillGlow } from "../constants/buttons";
import { BAR_STACK_GAP, scrollEndPadding } from "../constants/floatingBars";
import { useFloatingBarsReach } from "../hooks/useFloatingBars";
import { CUSTOM_KEY, type CustomExercise } from "../constants/exercises";
import { PROGRAMS_KEY, WORKOUT_HISTORY_KEY, type CompletedWorkout, type SavedProgram } from "../constants/programs";
import { getJSON } from "../utils/storage";
import { MONTH_NAMES, fromYMD } from "../utils/dates";
import type { WeightUnit } from "../utils/units";
import { displayWorkoutName } from "../utils/programDays";
import {
  clashingDays, exercisesIn, planImport, SOURCE_NAMES, type DayChoice, type DayClash, type ExerciseChoice,
} from "../utils/workoutImport";
import { matchExerciseName, type ExerciseMatch } from "../utils/exerciseMatch";
import { ANDROID_HISTORY_LIMIT_CHARS, ImportTooLargeError, pendingImport, saveImport, setPendingImport } from "../utils/importStore";
import { liveCustoms } from "../utils/customExercises";
import { deleteCustomExercise as deleteCustomEverywhere } from "../utils/customExerciseStore";
import { ALERT_SETTLE_MS } from "../lib/photoPicker";
import { scheduleCloudPush } from "../lib/syncManager";
import { marksLine } from "../utils/setMarks";

/** One exercise of the file: how it was first matched (its group, which it
 *  stays in so the list doesn't move under a finger) and what it becomes now. */
type Row = { name: string; sets: number; found: ExerciseMatch["kind"]; choice: ExerciseChoice };

const UNITS = [{ key: "kg", label: "kg" }, { key: "lb", label: "lbs" }] as const;

const DAY_CHOICE_LABELS: Record<DayChoice, string> = { skip: "Skip", replace: "Replace", both: "Keep Both" };

/** "18 Mar 2023" */
function fmtDay(ymd: string | null): string {
  const d = ymd ? fromYMD(ymd) : null;
  return d ? `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}` : "";
}

export default function ImportReviewScreen() {
  const insets = useSafeAreaInsets();
  const barsReach = useFloatingBarsReach();
  const router = useRouter();
  const { isDark } = useTheme();
  const { isKg } = useUnit();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const [pending] = useState(pendingImport);
  const parsed = pending?.parsed ?? null;
  const [customs, setCustoms] = useState<CustomExercise[] | null>(null);
  const [history, setHistory] = useState<CompletedWorkout[] | null>(null);
  const [programs, setPrograms] = useState<SavedProgram[]>([]);
  // What each day already logged gets; one not in here is skipped.
  const [days, setDays] = useState<Record<string, DayChoice>>({});
  const [rows, setRows] = useState<Row[] | null>(null);
  const [unit, setUnit] = useState<WeightUnit>(parsed?.weightUnit ?? (isKg ? "kg" : "lb"));
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The exercise whose picker was open when a custom exercise was being made
  // from it: its picker opens again on the way back.
  const pendingPick = useRef<string | null>(null);

  // Nothing to look over (the app was reloaded on this page): back to the
  // page that chooses a file.
  useEffect(() => { if (!parsed) router.back(); }, [parsed, router]);
  // Leaving without importing drops the file; choosing it again reads it again.
  useEffect(() => () => setPendingImport(null), []);

  useFocusEffect(useCallback(() => {
    void getJSON<CustomExercise[]>(CUSTOM_KEY, []).then(raw => {
      const list = Array.isArray(raw) ? raw : [];
      setCustoms(list);
      // Matched once, on the first read, against your own exercises as well
      // as the catalogue.
      setRows(prev => prev ?? (parsed ? exercisesIn(parsed).map(({ name, sets }): Row => {
        const m = matchExerciseName(name, list);
        return { name, sets, found: m.kind, choice: m.kind === "none" ? null : { name: m.name, ...(m.customId ? { customId: m.customId } : {}) } };
      }) : null));
    });
    void getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []).then(list => setHistory(Array.isArray(list) ? list : []));
    void getJSON<SavedProgram[]>(PROGRAMS_KEY, []).then(list => setPrograms(Array.isArray(list) ? list : []));
    if (pendingPick.current) {
      setPickingFor(pendingPick.current);
      pendingPick.current = null;
    }
  }, [parsed]));

  /** What each exercise becomes, a custom exercise under its name now (it may
   *  have been renamed from the picker) and one deleted since as its own name. */
  const choices = useMemo(() => {
    const live = liveCustoms(customs ?? []);
    const out: Record<string, ExerciseChoice> = {};
    for (const r of rows ?? []) {
      if (!r.choice?.customId) { out[r.name] = r.choice; continue; }
      const c = live.find(x => x.id === r.choice!.customId);
      out[r.name] = c ? { name: c.name, customId: r.choice.customId } : null;
    }
    return out;
  }, [rows, customs]);

  const clashes = useMemo(() => (parsed && history ? clashingDays(parsed, history) : []), [parsed, history]);

  // What Import saves, as the page shows it.
  const plan = useMemo(
    () => (parsed && history ? planImport(parsed, { weightUnit: unit, choices, history, days }) : null),
    [parsed, history, unit, choices, days],
  );

  const summary = useMemo(() => {
    const dates = (plan?.workouts ?? []).map(w => w.date).sort();
    return {
      adding: plan?.workouts.length ?? 0,
      replacing: plan?.replaced.length ?? 0,
      already: plan?.alreadyThere ?? 0,
      sets: plan?.sets ?? 0,
      // What comes over with the sets (utils/setMarks.ts): it used to be
      // left behind, so it's said.
      marks: plan ? marksLine(plan.marks) : null,
      first: dates[0] ?? null,
      last: dates[dates.length - 1] ?? null,
    };
  }, [plan]);

  const dayChoice = (date: string): DayChoice => days[date] ?? "skip";
  /** The choice every day has, or null when they differ. */
  const allChoice = clashes.length > 0 && clashes.every(c => dayChoice(c.date) === dayChoice(clashes[0].date))
    ? dayChoice(clashes[0].date)
    : null;

  /** A session of yours as the day's row says it: its name, and its program's. */
  const yoursLabel = (w: CompletedWorkout) => {
    const program = w.programId ? (programs.find(p => p.id === w.programId)?.name ?? w.programName) : w.programName;
    return program ? `${displayWorkoutName(w.workoutName)} (${program})` : displayWorkoutName(w.workoutName);
  };
  const theirsLabel = (c: DayClash) => c.theirs.map(w => w.title || "Workout").join(", ");

  const askDay = (title: string, message: string, pick: (choice: DayChoice) => void) => {
    Alert.alert(title, message, [
      ...(["skip", "replace", "both"] as const).map(k => ({ text: DAY_CHOICE_LABELS[k], onPress: () => pick(k) })),
      { text: "Cancel", style: "cancel" as const },
    ]);
  };

  const onDay = (c: DayClash) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const program = c.yours.find(w => w.programId)?.programId;
    const programName = program ? (programs.find(p => p.id === program)?.name ?? null) : null;
    const lines = [
      `In Avenas: ${c.yours.map(yoursLabel).join(", ")}`,
      `From ${SOURCE_NAMES[parsed!.source]}: ${theirsLabel(c)}`,
      programName ? `Replace keeps the day in ${programName}.` : "",
    ].filter(Boolean);
    askDay(fmtDay(c.date), lines.join("\n\n"), choice => setDays(prev => ({ ...prev, [c.date]: choice })));
  };

  const onAllDays = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    askDay(`All ${clashes.length} Days`, "Choose what every day already logged in Avenas gets.", choice =>
      setDays(Object.fromEntries(clashes.map(c => [c.date, choice]))));
  };

  const setChoice = (name: string, choice: ExerciseChoice) =>
    setRows(prev => prev?.map(r => (r.name === name ? { ...r, choice } : r)) ?? prev);

  const onRow = (r: Row) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const now = choices[r.name];
    if (!now) { setPickingFor(r.name); return; }
    Alert.alert(r.name, `Comes in as ${now.name}.`, [
      { text: "Change Exercise", onPress: () => setTimeout(() => setPickingFor(r.name), ALERT_SETTLE_MS) },
      { text: "Keep Its Own Name", onPress: () => setChoice(r.name, null) },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const onImport = () => {
    if (!parsed || !plan || saving || summary.adding === 0) return;
    const n = summary.replacing;
    if (n === 0) { void save(); return; }
    Alert.alert(
      `Replace ${n} ${n === 1 ? "Workout" : "Workouts"}?`,
      `${n} ${n === 1 ? "workout" : "workouts"} you logged in Avenas will be replaced by ${SOURCE_NAMES[parsed.source]}'s. Undo Import on Import & Export puts ${n === 1 ? "it" : "them"} back.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Replace", style: "destructive", onPress: () => void save() },
      ],
    );
  };

  const save = async () => {
    if (!parsed || !plan || saving) return;
    setSaving(true);
    try {
      // As this page shows it: a day logged on since is left out by the save.
      await saveImport(plan, parsed.source, Platform.OS === "android" ? { maxHistoryChars: ANDROID_HISTORY_LIMIT_CHARS } : {});
      scheduleCloudPush();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      if (e instanceof ImportTooLargeError) {
        Alert.alert("Too Much to Import", "That's more workout history than Avenas can keep on an Android phone yet, so nothing was imported.");
      } else {
        if (__DEV__) console.warn("[avenas]", "saveImport", e);
        Alert.alert("Couldn't Import", "Something went wrong saving it, so nothing was changed. Try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  if (!parsed) return <View style={[styles.root, { backgroundColor: t.bg }]} />;

  const groups = [
    { key: "check", label: "To Check", note: "Avenas's closest guess for each. Tap one to change it.", rows: (rows ?? []).filter(r => r.found === "check") },
    { key: "none", label: "No Match", note: "These come in under their own names: in your Journal and their history, but not in the exercise picker. Tap one to choose an Avenas exercise instead.", rows: (rows ?? []).filter(r => r.found === "none") },
    { key: "matched", label: "Matched", note: null, rows: (rows ?? []).filter(r => r.found === "matched") },
  ].filter(g => g.rows.length > 0);

  // The Import button stands over the page, above the workout bar while that shows.
  const buttonBottom = barsReach > 0 ? barsReach + BAR_STACK_GAP : insets.bottom + 16;
  const source = SOURCE_NAMES[parsed.source];
  const ready = rows !== null && history !== null;
  const nothingNew = ready && summary.adding === 0;
  const choiceColor = (c: DayChoice | null) =>
    c === "replace" ? replacedTextColor(isDark) : c === "both" ? accentTextColor(isDark) : t.ts;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <BackButton />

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

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, {
          paddingTop: insets.top + BACK_TOP,
          paddingBottom: scrollEndPadding(buttonBottom + PILL_H + 24, barsReach),
        }]}
      >
        <View style={styles.header}>
          <View style={{ width: 40 }} />
          <Text style={[styles.title, { color: t.tp }]}>Review Import</Text>
          <View style={{ width: 40 }} />
        </View>

        <NeuCard dark={isDark} style={styles.card}>
          <View style={styles.cardInner}>
            <Text style={[styles.from, { color: t.ts }]} numberOfLines={1}>
              FROM {source.toUpperCase()}{pending?.fileName ? `  ·  ${pending.fileName}` : ""}
            </Text>
            {!ready ? (
              <ActivityIndicator color={t.ts} style={styles.loading} />
            ) : (
              <>
                <View style={styles.stats}>
                  <View>
                    <Text style={[styles.statValue, { color: t.tp }]}>{summary.adding.toLocaleString()}</Text>
                    <Text style={[styles.statLabel, { color: t.ts }]}>{summary.adding === 1 ? "workout" : "workouts"}</Text>
                  </View>
                  <View>
                    <Text style={[styles.statValue, { color: t.tp }]}>{summary.sets.toLocaleString()}</Text>
                    <Text style={[styles.statLabel, { color: t.ts }]}>sets</Text>
                  </View>
                </View>
                {summary.adding > 0 && (
                  <Text style={[styles.body, { color: t.tp }]}>
                    {summary.first === summary.last ? fmtDay(summary.first) : `${fmtDay(summary.first)} to ${fmtDay(summary.last)}`}
                  </Text>
                )}
                {summary.adding > 0 && summary.marks ? (
                  <Text style={[styles.body, { color: t.ts }]}>{summary.marks}</Text>
                ) : null}
                {summary.replacing > 0 && (
                  <Text style={[styles.body, { color: replacedTextColor(isDark) }]}>
                    {`Replaces ${summary.replacing} ${summary.replacing === 1 ? "workout" : "workouts"} you logged in Avenas`}
                  </Text>
                )}
                {(summary.already > 0 || (nothingNew && clashes.length > 0)) && (
                  <View style={styles.noteRow}>
                    <Ionicons name="information-circle-outline" size={18} color={t.ts} />
                    <Text style={[styles.body, { color: t.ts, flex: 1 }]}>
                      {nothingNew && clashes.length === 0
                        ? "Everything in this file is already in Avenas, so there's nothing new to import."
                        : [
                            summary.already > 0
                              ? `${summary.already} ${summary.already === 1 ? "workout in this file is" : "workouts in this file are"} already in Avenas, so ${summary.already === 1 ? "it's" : "they're"} left out.`
                              : "",
                            nothingNew ? "Choose Replace or Keep Both on a day below to import it." : "",
                          ].filter(Boolean).join(" ")}
                    </Text>
                  </View>
                )}
                {parsed.futureWorkouts > 0 && (
                  <Text style={[styles.body, { color: t.ts }]}>
                    {parsed.futureWorkouts} dated after today {parsed.futureWorkouts === 1 ? "is" : "are"} left out.
                  </Text>
                )}
              </>
            )}
          </View>
        </NeuCard>

        {ready && clashes.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>Days Already Logged ({clashes.length})</Text>
            <Text style={[styles.groupNote, { color: t.ts }]}>
              {`Skip keeps yours. Replace puts ${source}'s in its place, in its program on a program day. Keep Both keeps the two. Tap a day to choose.`}
            </Text>
            <NeuCard dark={isDark} style={styles.card}>
              {clashes.length > 1 && (
                <>
                  <TouchableOpacity
                    onPress={onAllDays}
                    activeOpacity={0.6}
                    style={styles.row}
                    accessibilityRole="button"
                    accessibilityLabel={`All days, ${allChoice ? DAY_CHOICE_LABELS[allChoice] : "mixed"}`}
                  >
                    <Text style={[styles.rowSource, { color: t.tp, flex: 1 }]}>All Days</Text>
                    <Text style={[styles.rowChoice, { color: choiceColor(allChoice) }]}>
                      {allChoice ? DAY_CHOICE_LABELS[allChoice] : "Mixed"}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color={t.ts} />
                  </TouchableOpacity>
                  <View style={[styles.divider, { backgroundColor: t.div }]} />
                </>
              )}
              {clashes.map((c, i) => {
                const choice = dayChoice(c.date);
                return (
                  <View key={c.date}>
                    {i > 0 && <View style={[styles.divider, { backgroundColor: t.div }]} />}
                    <TouchableOpacity
                      onPress={() => onDay(c)}
                      activeOpacity={0.6}
                      style={styles.row}
                      accessibilityRole="button"
                      accessibilityLabel={`${fmtDay(c.date)}, ${DAY_CHOICE_LABELS[choice]}`}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowSource, { color: t.tp }]}>{fmtDay(c.date)}</Text>
                        <Text style={[styles.rowDetail, { color: t.ts }]}>
                          {`In Avenas: ${c.yours.map(yoursLabel).join(", ")}`}
                        </Text>
                        <Text style={[styles.rowDetail, { color: t.ts }]}>
                          {`From ${source}: ${theirsLabel(c)}`}
                        </Text>
                      </View>
                      <Text style={[styles.rowChoice, { color: choiceColor(choice) }]}>{DAY_CHOICE_LABELS[choice]}</Text>
                      <Ionicons name="chevron-forward" size={16} color={t.ts} />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </NeuCard>
          </>
        )}

        {parsed.weightUnit === null && (
          <>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>Weights</Text>
            <NeuCard dark={isDark} style={styles.card}>
              <View style={styles.cardInner}>
                <Text style={[styles.body, { color: t.ts }]}>
                  {`${source}'s file doesn't say which unit its weights are in. Choose the one ${source} was set to.`}
                </Text>
                <SegmentedControl options={UNITS} value={unit} onChange={setUnit} />
              </View>
            </NeuCard>
          </>
        )}

        {ready && groups.map(g => (
          <View key={g.key}>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>{g.label} ({g.rows.length})</Text>
            {g.note && <Text style={[styles.groupNote, { color: t.ts }]}>{g.note}</Text>}
            <NeuCard dark={isDark} style={styles.card}>
              {g.rows.map((r, i) => {
                const now = choices[r.name];
                return (
                  <View key={r.name}>
                    {i > 0 && <View style={[styles.divider, { backgroundColor: t.div }]} />}
                    <TouchableOpacity
                      onPress={() => onRow(r)}
                      activeOpacity={0.6}
                      style={styles.row}
                      accessibilityRole="button"
                      accessibilityLabel={`${r.name}, ${r.sets} sets, comes in ${now ? `as ${now.name}` : "under its own name"}`}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rowSource, { color: t.tp }]} numberOfLines={2}>{r.name}</Text>
                        <Text style={[styles.rowTarget, { color: now ? accentTextColor(isDark) : t.ts }]} numberOfLines={1}>
                          {now ? `→ ${now.name}` : "Its own name"}
                        </Text>
                      </View>
                      <Text style={[styles.rowSets, { color: t.ts }]}>{r.sets} {r.sets === 1 ? "set" : "sets"}</Text>
                      <Ionicons name="chevron-forward" size={16} color={t.ts} />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </NeuCard>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.importRow, { bottom: buttonBottom }]} pointerEvents="box-none">
        <GlassButton
          pill
          size={PILL_H}
          tint={ACCT}
          onPress={onImport}
          disabled={!ready || saving || nothingNew}
          contentStyle={styles.importContent}
          solidStyle={[styles.importGlow, darkGlow(styles.importGlow, isDark)]}
          accessibilityLabel={`Import ${summary.adding} workouts`}
        >
          {saving
            ? <ActivityIndicator color={ON_FILL} />
            : <>
                <Ionicons name="download-outline" size={18} color={ON_FILL} />
                <Text style={[styles.importText, { color: ON_FILL }]}>
                  {ready ? `Import ${summary.adding.toLocaleString()} ${summary.adding === 1 ? "Workout" : "Workouts"}` : "Import"}
                </Text>
              </>}
        </GlassButton>
      </View>

      {pickingFor !== null && customs && (
        <ExercisePicker
          visible
          subtitle="IMPORT"
          changing={pickingFor}
          customExercises={customs}
          onSelectMultiple={(names, _sets, customIds) => {
            if (names.length > 0) setChoice(pickingFor, { name: names[0], ...(customIds[0] ? { customId: customIds[0] } : {}) });
            setPickingFor(null);
          }}
          onDeleteCustom={name => { void deleteCustomEverywhere(name).then(setCustoms).catch(() => {}); }}
          onCreateCustom={query => {
            pendingPick.current = pickingFor;
            setPickingFor(null);
            router.navigate({ pathname: "/create-custom-exercise", params: { name: query || pickingFor } });
          }}
          onEditCustom={name => {
            pendingPick.current = pickingFor;
            setPickingFor(null);
            router.navigate({ pathname: "/create-custom-exercise", params: { edit: name } });
          }}
          onClose={() => setPickingFor(null)}
          isDark={isDark}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root:          { flex: 1 },
  topGradient:   { position: "absolute", left: 0, right: 0, zIndex: 5 },
  scroll:        { paddingHorizontal: 20 },
  header:        { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16, height: BACK_SIZE },
  title:         { fontFamily: FontFamily.bold, fontSize: 18, textAlign: "center", flex: 1 },
  // Same section label as Settings.
  sectionLabel:  { fontFamily: FontFamily.semibold, fontSize: 13, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10, marginLeft: 4 },
  groupNote:     { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 19, marginTop: -4, marginBottom: 10, marginHorizontal: 4 },
  card:          { borderRadius: 18, marginBottom: 24 },
  cardInner:     { padding: 18, gap: 12 },
  from:          { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1 },
  loading:       { paddingVertical: 18 },
  stats:         { flexDirection: "row", gap: 32 },
  statValue:     { fontFamily: FontFamily.bold, fontSize: 28 },
  statLabel:     { fontFamily: FontFamily.semibold, fontSize: 13 },
  body:          { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 19 },
  noteRow:       { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  divider:       { height: 1, marginHorizontal: 16 },
  row:           { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18, paddingVertical: 13, minHeight: 58 },
  rowSource:     { fontFamily: FontFamily.semibold, fontSize: 15 },
  rowTarget:     { fontFamily: FontFamily.semibold, fontSize: 13, marginTop: 2 },
  rowSets:       { fontFamily: FontFamily.regular, fontSize: 12 },
  rowDetail:     { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, marginTop: 2 },
  rowChoice:     { fontFamily: FontFamily.semibold, fontSize: 13 },
  importRow:     { position: "absolute", left: 20, right: 20, gap: 8 },
  importContent: { gap: 8 },
  importGlow:    pillGlow(ACCT, 0.35),
  importText:    { fontFamily: FontFamily.bold, fontSize: 16, letterSpacing: 0.3 },
});
