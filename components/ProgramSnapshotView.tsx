// The read-only rendering of a program snapshot: the cycle strip, then one card
// per day with its exercises, their sets, rest and notes.
//
// One component because two screens show the SAME program and a reader can't
// tell which one they're on: /program-view (a program someone sent) and the
// trainer's review screen (a program someone asked them to look at). The review
// screen used to list bare exercise names, so a trainer deciding whether a
// program needed changing couldn't see the sets, reps, weights or rest they
// were being asked to judge — the detail lived one screen away, on the other
// direction of the same flow.
//
// Weights are stored in kg and expressed in the viewer's unit here, so the same
// snapshot reads correctly for a lb user without anything being converted on
// disk.

import { Fragment, useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { TouchableOpacity, Pressable } from "./Touchables";
import Animated, { LinearTransition } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";

import NeuCard from "./NeuCard";
import FailureTag from "./FailureTag";
import { accentTextColor, APP_DARK, APP_LIGHT, FontFamily, ACCT, DROP_VIOLET, WARMUP_ORANGE, dropTextColor } from "../constants/theme";
import { isDropSet, isFailureSet, setLabels, setTargetText, type EffortScale } from "../utils/setMarks";
import { useSetLogging } from "../hooks/useSetLogging";
import { useUnit } from "../contexts/UnitContext";
import { prescribedWeight, unitLabel } from "../utils/units";
import { workoutKey } from "../utils/programDays";
import { supersetPlaces } from "../utils/supersets";
import { normaliseSets, type Exercise, type ProgramSet, type SavedProgram } from "../constants/programs";
import { exerciseSummaryParams } from "../utils/customExerciseDetails";

function fmtRest(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

// A hold's target is in seconds.
function repsText(set: ProgramSet, isHold: boolean): string | null {
  const unit = isHold ? "s" : "reps";
  if (set.repMode === "range") {
    const lo = set.repsMin?.trim();
    const hi = set.repsMax?.trim();
    if (lo && hi) return `${lo}–${hi} ${unit}`;
    if (lo) return `${lo}+ ${unit}`;
    if (hi) return `up to ${hi} ${unit}`;
    return null;
  }
  const reps = set.reps?.trim();
  if (!reps) return null;
  return `${reps} ${reps === "1" && !isHold ? "rep" : unit}`;
}

/** A set's target in words ("60 kg · 8 reps · RPE 8", "8–12 reps", "30 s",
 *  "100 kg · 8 reps · to failure"), or null when the builder left its weight,
 *  reps and effort blank. Its effort in the reader's RPE or RIR, or to failure
 *  (utils/setMarks.ts setTargetText). */
function targetText(set: ProgramSet, isHold: boolean, isKg: boolean, scale: EffortScale): string | null {
  const weight = set.weightKg?.trim();
  // In the unit it was written in, for everyone.
  const shown = weight ? prescribedWeight(weight, set.weightUnit, isKg) : null;
  const parts = [shown && `${shown.text} ${unitLabel(shown.unit)}`, repsText(set, isHold), setTargetText(set, scale)].filter(Boolean);
  if (parts.length === 0) return null;
  const line = parts.join(" · ");
  // A set with nothing but its failure says so as a line of its own.
  return line === "to failure" ? "To failure" : line;
}

/** How many sets of each kind, the kinds there are: "2 warm-up", "3 working". */
const setKinds = (warmups: number, working: number, drops: number) => [
  { n: warmups, kind: "warm-up", dot: WARMUP_ORANGE },
  { n: working, kind: "working", dot: ACCT },
  { n: drops, kind: "drop", dot: DROP_VIOLET },
].filter(p => p.n > 0);
const setWord = (n: number) => (n === 1 ? "set" : "sets");

/** "2 warm-up · 3 working sets" as one pill, each count after its own dot:
 *  warm-ups in their orange, working sets in the accent, the marks the
 *  timer's up-next card gives them. */
function SetCountPill({ parts, fill, ink }: { parts: ReturnType<typeof setKinds>; fill: string; ink: string }) {
  return (
    <View style={[styles.metaPill, { backgroundColor: fill }]}>
      {parts.length === 0 ? (
        <Text style={[styles.metaPillText, { color: ink }]}>No sets</Text>
      ) : parts.map((p, i) => (
        <Fragment key={p.kind}>
          <View style={[styles.countDot, { backgroundColor: p.dot }, i > 0 && { marginLeft: 4 }]} />
          <Text style={[styles.metaPillText, { color: ink }]}>
            {p.n} {p.kind}{i === parts.length - 1 ? ` ${setWord(p.n)}` : ""}
          </Text>
        </Fragment>
      ))}
    </View>
  );
}

export default function ProgramSnapshotView({ snapshot, isDark, afterCycle }: {
  snapshot: SavedProgram;
  isDark: boolean;
  /** Rendered between the cycle strip and the day cards — where a screen puts
   *  something about this program that isn't part of the program, such as the
   *  trainer's comments on a returned review. */
  afterCycle?: React.ReactNode;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const router = useRouter();
  const { isKg } = useUnit();
  // Which way an effort target reads (Settings' Effort As).
  const { scale } = useSetLogging();
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(new Set());

  const toggleNote = useCallback((key: string) => {
    Haptics.selectionAsync();
    setExpandedNotes(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, []);

  return (
    <>
      {/* Cycle preview — at-a-glance row of every day in the rotation so the
          reader can scan the week before drilling into a specific day. */}
      {snapshot.cyclePattern.length > 0 && (
        <View style={styles.cycleGrid}>
          {snapshot.cyclePattern.map((day, i) => {
            const isTraining = day !== "Rest" && day !== "";
            return (
              <View
                key={i}
                style={[
                  styles.cycleChip,
                  isTraining
                    ? { backgroundColor: `${ACCT}22`, borderColor: ACCT, borderWidth: 1 }
                    : { backgroundColor: t.div },
                ]}
              >
                <Text style={[styles.cycleChipText, { color: isTraining ? t.tp : t.ts }]} numberOfLines={1}>
                  {day || "Rest"}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      {afterCycle}

      {snapshot.cyclePattern.map((dayName, idx) => {
        const isRest = !dayName || dayName.toLowerCase() === "rest";
        if (isRest) {
          return (
            <View key={idx} style={styles.daySection}>
              <NeuCard dark={isDark} radius={16}>
                <View style={styles.restCard}>
                  <Ionicons name="moon-outline" size={18} color={t.ts} />
                  <Text style={[styles.restText, { color: t.ts }]}>Day {idx + 1} · Rest</Text>
                </View>
              </NeuCard>
            </View>
          );
        }
        const exercises: Exercise[] = snapshot.workouts[workoutKey(idx, dayName)] ?? [];
        return (
          <View key={idx} style={styles.daySection}>
            <NeuCard dark={isDark} radius={16}>
              <View style={[styles.dayCard, exercises.length > 0 && styles.dayCardFull]}>
                <View style={styles.dayHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.dayLabel, { color: t.ts }]}>DAY {idx + 1}</Text>
                    <Text style={[styles.dayName, { color: t.tp }]} numberOfLines={1}>{dayName}</Text>
                  </View>
                  <Text style={[styles.dayCount, { color: t.ts }]}>
                    {exercises.length} {exercises.length === 1 ? "exercise" : "exercises"}
                  </Text>
                </View>
                {exercises.length === 0 ? (
                  <Text style={[styles.bodyText, { color: t.ts, marginTop: 8 }]}>
                    No exercises added.
                  </Text>
                ) : (
                  exercises.map((ex, ei, all) => {
                    // A superset (utils/supersets.ts): its rows tagged and
                    // kept together, no line between them, and its rest after
                    // the round, on its last.
                    const place = supersetPlaces(all)[ei];
                    const restShown = !!ex.restSeconds && (place === null || place === "last");
                    const noteKey = `${idx}|${ei}`;
                    const noteExpanded = expandedNotes.has(noteKey);
                    const note = ex.programNotes?.trim();
                    // Legacy exercises may have `sets` undefined and rely on
                    // warmupSets/workingSets — use normaliseSets so the renderer
                    // never crashes on stale data.
                    const sets = normaliseSets(ex);
                    const targets = sets.map(s => targetText(s, !!ex.isIsometric, isKg, scale));
                    const warmupCount = sets.filter(s => s.type === "warmup").length;
                    const dropCount = sets.filter(s => isDropSet(s)).length;
                    // W, the straight sets numbered, D for a drop set.
                    const labels = setLabels(sets);
                    // A kind of set gets rows only when one of them has a target:
                    // the count pill already says how many there are, and a set
                    // with nothing typed in it was a row of the badge and the
                    // bare word "reps". Decided per kind, because warm-ups are
                    // often left blank while the working sets carry the numbers.
                    const listed = (type: ProgramSet["type"]) => sets.some((s, i) => s.type === type && targets[i]);
                    const listWarmups = listed("warmup");
                    const listWorking = listed("working");
                    const rows = sets.flatMap((set, i) => {
                      const isWarmup = set.type === "warmup";
                      const isDrop = isDropSet(set);
                      // A drop set is always listed: it's the shape of the
                      // exercise, not a number on it.
                      if (!isDrop && (isWarmup ? !listWarmups : !listWorking)) return [];
                      return [{ key: i, isWarmup, isDrop, toFailure: isFailureSet(set), label: labels[i], target: targets[i] }];
                    });
                    const kinds = setKinds(warmupCount, sets.length - warmupCount - dropCount, dropCount);
                    const rest = restShown && ex.restSeconds ? `${fmtRest(ex.restSeconds)} rest${place === "last" ? " after round" : ""}` : null;
                    // The row reads as one button, so it says all that's on it.
                    const spoken = [
                      ex.name,
                      ex.isIsometric ? "Hold" : null,
                      place ? "Superset" : null,
                      kinds.map(p => `${p.n} ${p.kind} ${setWord(p.n)}`).join(", ") || "No sets",
                      rest,
                      note ? `Note: ${note}` : null,
                      ...rows.map(row => `${row.isWarmup ? "Warm-up" : row.isDrop ? "Drop set" : `Set ${row.label}`}, ${row.target ?? "no target"}`),
                    ].filter(Boolean).join(". ");
                    return (
                      <Animated.View
                        key={ex.id ?? `${ei}-${ex.name}`}
                        layout={LinearTransition.duration(220)}
                        style={[styles.exerciseRow, ei === 0 && styles.exerciseFirst]}
                      >
                        {ei > 0 && place !== "middle" && place !== "last" ? (
                          <View style={[styles.exerciseLine, { backgroundColor: t.div }]} />
                        ) : null}
                        {/* All of it opens the exercise's page, out to the
                            card's edges (user request, 2026-12-17: only its
                            name did), with its custom details carried, so a
                            program you don't own still opens its author's
                            exercise. Its note is its own tap. */}
                        <TouchableOpacity
                          style={styles.exerciseTap}
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            router.navigate({ pathname: "/exercise-summary", params: exerciseSummaryParams(ex) });
                          }}
                          activeOpacity={0.6}
                          accessibilityRole="button"
                          accessibilityLabel={spoken}
                          accessibilityHint="Opens the exercise"
                        >
                          <View style={styles.exerciseTop}>
                            <Text style={[styles.exerciseName, { color: t.tp }]} numberOfLines={2}>{ex.name}</Text>
                            {ex.isIsometric && (
                              <View style={[styles.tag, { backgroundColor: `${ACCT}22` }]}>
                                <Text style={[styles.tagText, { color: ACCT }]}>HOLD</Text>
                              </View>
                            )}
                            {place ? (
                              <View style={[styles.tag, { backgroundColor: `${ACCT}22` }]}>
                                <Text style={[styles.tagText, { color: accentTextColor(isDark) }]}>SUPERSET</Text>
                              </View>
                            ) : null}
                          </View>
                          <View style={styles.exerciseBody}>
                            <View style={styles.metaPills}>
                              <SetCountPill parts={kinds} fill={t.field} ink={t.ts} />
                              {rest ? (
                                <View style={[styles.metaPill, { backgroundColor: t.field }]}>
                                  <Ionicons name="time-outline" size={11} color={t.ts} />
                                  <Text style={[styles.metaPillText, { color: t.ts }]}>{rest}</Text>
                                </View>
                              ) : null}
                            </View>
                            {note ? (
                              <Pressable
                                onPress={() => toggleNote(noteKey)}
                                style={({ pressed }) => [
                                  styles.exerciseNotesPress,
                                  { backgroundColor: pressed ? t.div : t.field },
                                ]}
                                accessibilityRole="button"
                                accessibilityLabel={noteExpanded ? "Collapse note" : "Expand note"}
                              >
                                <Ionicons name="document-text-outline" size={12} color={t.ts} style={{ marginTop: 1 }} />
                                <Text style={[styles.exerciseNotes, { color: t.ts }]} numberOfLines={noteExpanded ? undefined : 2}>
                                  {note}
                                </Text>
                                <Ionicons
                                  name={noteExpanded ? "chevron-up" : "chevron-down"}
                                  size={12}
                                  color={t.ts}
                                  style={{ marginTop: 2 }}
                                />
                              </Pressable>
                            ) : null}
                            {rows.length > 0 && (
                              <View style={styles.setsList}>
                                {rows.map(row => (
                                  <View key={row.key} style={styles.setRow}>
                                    <View style={[styles.setBadge, { backgroundColor: row.isWarmup ? `${WARMUP_ORANGE}2E` : row.isDrop ? `${DROP_VIOLET}2E` : t.field }]}>
                                      <Text style={[styles.setBadgeText, { color: row.isWarmup ? WARMUP_ORANGE : row.isDrop ? dropTextColor(isDark) : t.tp }]}>
                                        {row.label}
                                      </Text>
                                      {/* A set to failure: its F, the line saying so too. */}
                                      <FailureTag show={row.toFailure} on="badge" spoken={false} />
                                    </View>
                                    <Text style={[styles.setText, { color: row.target ? t.tp : t.ts }]} numberOfLines={1}>
                                      {row.isDrop ? (row.target ? `Drop set · ${row.target}` : "Drop set") : (row.target ?? "No target")}
                                    </Text>
                                  </View>
                                ))}
                              </View>
                            )}
                          </View>
                        </TouchableOpacity>
                      </Animated.View>
                    );
                  })
                )}
              </View>
            </NeuCard>
          </View>
        );
      })}
    </>
  );
}

/** A day's card round what's in it, and the room under each exercise. */
const DAY_PAD = 14;
const ROW_FOOT = 8;

const styles = StyleSheet.create({
  cycleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginBottom: 18 },
  cycleChip: { alignItems: "center", paddingVertical: 5, paddingHorizontal: 8, borderRadius: 8, minWidth: 56 },
  cycleChipText: { fontFamily: FontFamily.bold, fontSize: 9, textAlign: "center" },

  daySection: { marginBottom: 14 },
  dayLabel: { fontFamily: FontFamily.semibold, fontSize: 10, letterSpacing: 1, marginBottom: 2 },
  dayCard: { padding: DAY_PAD },
  // The last exercise has the rest of it under its sets.
  dayCardFull: { paddingBottom: DAY_PAD - ROW_FOOT },
  dayHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 6, gap: 8 },
  dayName: { fontFamily: FontFamily.bold, fontSize: 16 },
  dayCount: { fontFamily: FontFamily.regular, fontSize: 12, marginTop: 2 },
  restCard: { padding: 14, flexDirection: "row", alignItems: "center", gap: 8 },
  restText: { fontFamily: FontFamily.semibold, fontSize: 14 },

  // Out over the card's own padding, so a tap at its edge counts too.
  exerciseRow: { marginHorizontal: -DAY_PAD },
  exerciseFirst: { marginTop: 8 },
  exerciseLine: { height: 1, marginHorizontal: DAY_PAD },
  exerciseTap: { paddingHorizontal: DAY_PAD, paddingTop: 12, paddingBottom: ROW_FOOT },
  exerciseTop: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  exerciseName: { flex: 1, fontFamily: FontFamily.semibold, fontSize: 14 },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  tagText: { fontFamily: FontFamily.bold, fontSize: 9, letterSpacing: 0.5 },
  exerciseBody: { gap: 8 },
  metaPills: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  metaPill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  metaPillText: { fontFamily: FontFamily.semibold, fontSize: 11 },
  countDot: { width: 6, height: 6, borderRadius: 3 },
  exerciseNotesPress: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8 },
  exerciseNotes: { fontFamily: FontFamily.regular, fontSize: 12, flex: 1 },
  setsList: { gap: 6 },
  setRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  setBadge: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  setBadgeText: { fontFamily: FontFamily.bold, fontSize: 11 },
  setText: { fontFamily: FontFamily.regular, fontSize: 13, flex: 1 },

  bodyText: { fontFamily: FontFamily.regular, fontSize: 13 },
});
