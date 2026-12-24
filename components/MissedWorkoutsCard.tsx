// components/MissedWorkoutsCard.tsx
//
// The Workout tab's card for workouts missed since the last session
// (utils/missedWorkouts.ts; user request, 2026-12-05): Catch Up or Make Rest
// Day(s), each a button with the one line saying what it does, and an X that
// leaves them missed (asked first by the screen: it can't be undone). Its words are missedCopy's; what its buttons do is the
// screen's (utils/missedWorkoutsStore.ts). The two keep the Change Workout Day
// sheet's marks: a dumbbell for a workout, the moon for rest.
//
// The two are clear glass, in the rows they were, and the X a clear glass
// circle (user requests, 2026-12-23; rows kept over pills, 2026-12-10). Below
// iOS 26 the card's button (cardButton).

import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import NeuCard from "./NeuCard";
import GlassButton from "./GlassButton";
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

  // GlassButton plays the tap's haptic itself.
  const answer = (fn: () => void) => () => { if (!busy) fn(); };

  const option = (label: string, line: string, icon: ReactNode, onPress: () => void) => (
    <GlassButton
      clear
      pill
      grow
      size={OPTION_H}
      radius={OPTION_RADIUS}
      contentStyle={styles.option}
      solidStyle={cardButton(t)}
      onPress={answer(onPress)}
      accessibilityLabel={`${label}. ${line}`}
    >
      <View style={styles.optionIcon}>{icon}</View>
      <View style={styles.words}>
        <Text style={[styles.optionLabel, { color: t.tp }]}>{label}</Text>
        <Text style={[styles.optionLine, { color: t.ts }]}>{line}</Text>
      </View>
    </GlassButton>
  );

  return (
    <NeuCard dark={isDark} radius={20} style={style}>
      <View style={styles.inner}>
        <View style={styles.top}>
          <View style={styles.words}>
            <Text style={[styles.title, { color: t.tp }]}>{copy.title}</Text>
            {copy.body ? <Text style={[styles.body, { color: t.ts }]}>{copy.body}</Text> : null}
          </View>
          <GlassButton
            clear
            size={CLOSE_SIZE}
            style={styles.close}
            solidStyle={cardButton(t)}
            onPress={answer(onClose)}
            accessibilityLabel="Keep them missed and close"
          >
            <Ionicons name="close" size={17} color={t.tp} />
          </GlassButton>
        </View>
        {option("Catch Up", copy.catchUp, <DumbbellIcon size={18} color={ACCT} />, onCatchUp)}
        {option(copy.restLabel, copy.restDays, <Ionicons name="moon-outline" size={18} color={t.ts} />, onRestDays)}
      </View>
    </NeuCard>
  );
}

/** The X's circle. */
const CLOSE_SIZE = 32;
/** An option's row: its two lines and their padding, and its corners. */
const OPTION_H = 62;
const OPTION_RADIUS = 14;

const styles = StyleSheet.create({
  inner: { padding: 18, gap: 12 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 21 },
  body: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 19 },
  // In the corner, its middle on the title's first line (21 high).
  close: { marginTop: (21 - CLOSE_SIZE) / 2, marginRight: -4 },
  // Laid out from the left, as the rows were.
  option: { justifyContent: "flex-start", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  optionIcon: { width: 22, alignItems: "center" },
  optionLabel: { fontFamily: FontFamily.bold, fontSize: 15, lineHeight: 20 },
  optionLine: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
});
