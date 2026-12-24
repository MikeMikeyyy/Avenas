// The saved workouts in one card, a line each (user request, 2026-11-21;
// utils/savedWorkouts.ts): its name, then how many exercises and when it was
// last done. Two ways:
//
//   - `onOpen`: the Custom Workout sheet's list. A row opens the saved
//     workout's own step (its exercises, Start, Rename, Delete), an arrow at
//     its end saying so. No delete here (user decision, 2026-11-21: deleting
//     lives on that step, and on Make Room).
//   - `onDelete`: Make Room, a sixth waiting to be saved. Each row's red
//     delete (DeleteCircleButton); the caller asks first.

import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import NeuCard from "./NeuCard";
import BounceButton from "./BounceButton";
import DeleteCircleButton from "./DeleteCircleButton";
import DumbbellIcon from "./DumbbellIcon";
import GlassOrb from "./GlassOrb";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, accentTextColor } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import type { CompletedWorkout, SavedWorkout } from "../constants/programs";
import { savedSummary } from "../utils/savedWorkouts";

export default function SavedWorkoutList({ saved, history, today, onOpen, onDelete }: {
  saved: SavedWorkout[];
  /** The sessions logged, for when each was last done. */
  history: readonly CompletedWorkout[];
  /** The training day the app is on (YYYY-MM-DD). */
  today: string;
  onOpen?: (s: SavedWorkout) => void;
  onDelete?: (s: SavedWorkout) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  return (
    <NeuCard dark={isDark} radius={20}>
      <View style={styles.list}>
        {saved.map((s, i) => {
          const line = savedSummary(s, history, today);
          const body = (
            <View style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: t.div }]}>
              {onOpen ? (
                // Glass on iOS 26, the green behind it (components/GlassOrb.tsx).
                <GlassOrb size={36} color={ACCT} fill={`${ACCT}24`}>
                  <DumbbellIcon size={18} color={accentTextColor(isDark)} />
                </GlassOrb>
              ) : null}
              <View style={styles.text}>
                {/* A name wraps rather than ending in "…". */}
                <Text style={[styles.name, { color: t.tp }]}>{s.name}</Text>
                <Text style={[styles.line, { color: t.ts }]}>{line}</Text>
              </View>
              {onDelete ? (
                <DeleteCircleButton onPress={() => onDelete(s)} accessibilityLabel={`Delete saved workout ${s.name}`} />
              ) : (
                <Ionicons name="chevron-forward" size={18} color={t.ts} />
              )}
            </View>
          );
          return onOpen ? (
            <BounceButton
              key={s.id}
              onPress={() => onOpen(s)}
              accessibilityRole="button"
              accessibilityLabel={`${s.name}, ${line}`}
            >
              {body}
            </BounceButton>
          ) : (
            <View key={s.id}>{body}</View>
          );
        })}
      </View>
    </NeuCard>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16 },
  row:  { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 10 },
  text: { flex: 1, gap: 1 },
  name: { fontFamily: FontFamily.bold, fontSize: 16 },
  line: { fontFamily: FontFamily.regular, fontSize: 13 },
});
