// components/MissedWorkoutsCard.tsx
//
// The Workout tab's card for workouts missed since the last session
// (utils/missedWorkouts.ts; user request, 2026-12-05): Catch Up or Make Rest
// Day(s), each a button with the one line saying what it does, and an X that
// leaves them missed. Its words are missedCopy's; what its buttons do is the
// screen's (utils/missedWorkoutsStore.ts). The two keep the Change Workout Day
// sheet's marks: a dumbbell for a workout, the moon for rest.

import type { ReactNode } from "react";
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import NeuCard from "./NeuCard";
import BounceButton from "./BounceButton";
import DumbbellIcon from "./DumbbellIcon";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { cardButton } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import type { MissedCopy } from "../utils/missedWorkouts";

export default function MissedWorkoutsCard({ copy, busy, onCatchUp, onRestDays, onClose, style }: {
  copy: MissedCopy;
  /** An answer is being written: the buttons wait for it. */
  busy: boolean;
  onCatchUp: () => void;
  onRestDays: () => void;
  onClose: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const tap = (fn: () => void) => () => {
    if (busy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    fn();
  };

  const option = (label: string, line: string, icon: ReactNode, onPress: () => void) => (
    <BounceButton onPress={tap(onPress)} accessibilityRole="button" accessibilityLabel={`${label}. ${line}`}>
      <View style={[styles.option, cardButton(t)]}>
        <View style={styles.optionIcon}>{icon}</View>
        <View style={styles.words}>
          <Text style={[styles.optionLabel, { color: t.tp }]}>{label}</Text>
          <Text style={[styles.optionLine, { color: t.ts }]}>{line}</Text>
        </View>
      </View>
    </BounceButton>
  );

  return (
    <NeuCard dark={isDark} radius={20} style={style}>
      <View style={styles.inner}>
        <View style={styles.top}>
          <View style={styles.words}>
            <Text style={[styles.title, { color: t.tp }]}>{copy.title}</Text>
            {copy.body ? <Text style={[styles.body, { color: t.ts }]}>{copy.body}</Text> : null}
          </View>
          <TouchableOpacity
            onPress={tap(onClose)}
            hitSlop={12}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Keep them missed and close"
          >
            <Ionicons name="close" size={18} color={t.ts} />
          </TouchableOpacity>
        </View>
        {option("Catch Up", copy.catchUp, <DumbbellIcon size={18} color={ACCT} />, onCatchUp)}
        {option(copy.restLabel, copy.restDays, <Ionicons name="moon-outline" size={18} color={t.ts} />, onRestDays)}
      </View>
    </NeuCard>
  );
}

const styles = StyleSheet.create({
  inner: { padding: 18, gap: 12 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 21 },
  body: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 19 },
  // In the corner: the glyph's own box tucked into the card's padding.
  close: { marginTop: -2, marginRight: -4 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14 },
  optionIcon: { width: 22, alignItems: "center" },
  optionLabel: { fontFamily: FontFamily.bold, fontSize: 15, lineHeight: 20 },
  optionLine: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
});
