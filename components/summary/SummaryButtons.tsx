// components/summary/SummaryButtons.tsx
//
// The buttons at the foot of the pages after Finish (components/summary/
// WorkoutSummaryPages.tsx; the "Workout Complete Redesign" canvas's first
// row, 2026-12-10), on the app's own page: Done the green one with its glow,
// the rest the page's white pill (t.ctrl with PILL_SHADOW, the page's pale
// one on dark): Share to Group, Save Workout.
//
// Every label is one line (user request, 2026-12-10, on the story's: Share
// to Group on two lines was big and chunky beside Done). Beside another
// button, Done is `fit`, its word's width, and the other takes the rest of
// the row; a label that still doesn't fit (a large text size) comes down a
// little in size rather than wrapping.

import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import BounceButton from "../BounceButton";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL } from "../../constants/theme";
import { PILL_H, PILL_SHADOW, darkGlow, haloGlow, pill } from "../../constants/buttons";
import { useTheme } from "../../contexts/ThemeContext";

/** The least a `fit` pill is across, so Done is never a sliver. */
const FIT_MIN_W = 104;

export function SummaryPill({ label, icon, onPress, done = false, fit = false, needsConnection, disabled = false, accessibilityLabel }: {
  label: string;
  icon?: ReactNode;
  onPress: () => void;
  /** Done: the green one. */
  done?: boolean;
  /** Its words' width, the row's other button taking the rest (Done beside
   *  Share to Group). Otherwise it shares the row with the others. */
  fit?: boolean;
  needsConnection?: boolean;
  /** Inert (Shared, Saved: what it did is said on it). */
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <BounceButton
      onPress={disabled ? undefined : onPress}
      style={fit ? styles.fit : styles.fill}
      needsConnection={needsConnection}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
    >
      <View
        style={[
          styles.pill,
          fit && styles.fitPill,
          done ? [styles.done, darkGlow(styles.done, isDark)] : [{ backgroundColor: t.ctrl }, PILL_SHADOW],
        ]}
      >
        {icon}
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={[styles.text, { color: done ? ON_FILL : t.tp }]}
        >
          {label}
        </Text>
      </View>
    </BounceButton>
  );
}

/** Side by side, or one the row's width. */
export function SummaryButtonRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12 },
  fill: { flex: 1 },
  fit: { flexGrow: 0, flexShrink: 0 },
  pill: { ...pill(PILL_H + 4), paddingVertical: 10, gap: 8 },
  fitPill: { minWidth: FIT_MIN_W, paddingHorizontal: 28 },
  done: { backgroundColor: ACCT, ...haloGlow(ACCT, 0.55, 8) },
  text: { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center", flexShrink: 1 },
});
