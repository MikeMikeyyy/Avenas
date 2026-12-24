// components/story/StoryButtons.tsx
//
// The buttons at a workout story's foot (components/story/WorkoutStoryView.tsx),
// drawn as the pages after Finish draw theirs (components/summary/
// SummaryButtons.tsx): GlassButton pills of the one height, Done the app's
// green button, Remove from Group red glass with white words, as every
// labelled delete is (user request, 2026-12-23: "a remove from group button
// which is not glass as it is when it says share to group after completing a
// workout. Please make it glass and consistent"). They were the story's own
// pale pills with a hairline, Done a white one (canvas pick B, 2026-12-10).
//
// The story is dark whatever the app's Appearance, so its buttons are the
// app's dark ones (DarkHere, contexts/ThemeContext.tsx): light glass with dark
// words would be a pale patch on it.
//
// Every label is one line (user request, 2026-12-10: Share to Group on two
// lines made it big and chunky beside Done). Beside another button, Done is
// `fit`, its word's width, and the other takes the rest of the row; a label
// that still doesn't fit (a large text size) comes down a little in size
// rather than wrapping.

import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import GlassButton from "../GlassButton";
import { DANGER_BRIGHT, FontFamily } from "../../constants/theme";
import { PILL_H, PILL_SHADOW, haloGlow } from "../../constants/buttons";
import { DarkHere } from "../../contexts/ThemeContext";

/** The least a `fit` pill is across, so Done is never a sliver. */
const FIT_MIN_W = 104;
/** As tall as the summary's (SummaryButtons' SUMMARY_PILL_H). */
const STORY_PILL_H = PILL_H + 4;

export function StoryPill({ label, icon, onPress, done = false, danger = false, fit = false, needsConnection, disabled = false, accessibilityLabel }: {
  label: string;
  /** Drawn in the colour of its words. */
  icon?: (ink: string) => ReactNode;
  onPress: () => void;
  /** Done: the green one. */
  done?: boolean;
  /** A delete's red (Remove from Group). */
  danger?: boolean;
  /** Its words' width, the row's other button taking the rest (Done beside
   *  Remove from Group). Otherwise it shares the row with the others. */
  fit?: boolean;
  needsConnection?: boolean;
  /** Off: no taps, its colour faded and its words whole (Remove from Group
   *  while it goes). */
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <View style={fit ? styles.fit : styles.fill}>
      <GlassButton
        brand={done}
        tint={danger ? DANGER_BRIGHT : undefined}
        pill
        grow
        size={STORY_PILL_H}
        onPress={onPress}
        disabled={disabled}
        needsConnection={needsConnection}
        contentStyle={fit && styles.fitPill}
        // Below iOS 26: the green one's own glow, the red one's, a plain one's shadow.
        solidStyle={done ? undefined : danger ? haloGlow(DANGER_BRIGHT, 0.5, 6, true) : PILL_SHADOW}
        accessibilityLabel={accessibilityLabel ?? label}
      >
        {ink => (
          <View style={styles.face}>
            {icon?.(ink)}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.text, { color: ink }]}>{label}</Text>
          </View>
        )}
      </GlassButton>
    </View>
  );
}

/** Side by side, or one the row's width; the app's dark buttons whatever its
 *  Appearance. */
export function StoryButtonRow({ children }: { children: ReactNode }) {
  return (
    <DarkHere>
      <View style={styles.row}>{children}</View>
    </DarkHere>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12 },
  fill: { flex: 1 },
  fit: { flexGrow: 0, flexShrink: 0 },
  face: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, flexShrink: 1 },
  fitPill: { minWidth: FIT_MIN_W, paddingHorizontal: 28 },
  text: { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center", flexShrink: 1 },
});
