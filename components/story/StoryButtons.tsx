// components/story/StoryButtons.tsx
//
// The buttons at a workout story's foot (components/story/WorkoutStoryView.tsx;
// canvas pick B, 2026-12-10): on its dark page in both themes, a plain one is
// a pale pill with a hairline round it (Share to Group, Save Workout, Remove
// from Group) and Done is the one white pill, dark words on it. The page is
// the story's own and dark whatever the app's Appearance, so these are drawn
// for it, never the app's glass (which takes the app's light or dark).
//
// Every label is one line (user request, 2026-12-10: Share to Group on two
// lines made it big and chunky beside Done). Beside another button, Done is
// `fit`, its word's width, and the other takes the rest of the row; a label
// that still doesn't fit (a large text size) comes down a little in size
// rather than wrapping.

import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import BounceButton from "../BounceButton";
import { FontFamily, STORY } from "../../constants/theme";
import { PILL_H, pill } from "../../constants/buttons";

/** The least a `fit` pill is across, so Done is never a sliver. */
const FIT_MIN_W = 104;

export function StoryPill({ label, icon, onPress, done = false, fit = false, needsConnection, disabled = false, accessibilityLabel }: {
  label: string;
  icon?: ReactNode;
  onPress: () => void;
  /** Done: the white one. */
  done?: boolean;
  /** Its words' width, the row's other button taking the rest (Done beside
   *  Share to Group). Otherwise it shares the row with the others. */
  fit?: boolean;
  needsConnection?: boolean;
  /** Faded and inert (Shared, Saved: what it did is said on it). */
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <BounceButton
      onPress={disabled ? undefined : onPress}
      style={fit ? styles.fit : styles.fill}
      needsConnection={needsConnection}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
    >
      <View style={[styles.pill, fit && styles.fitPill, done ? styles.done : styles.plain]}>
        {icon}
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={[styles.text, { color: done ? STORY.doneInk : STORY.ink }]}
        >
          {label}
        </Text>
      </View>
    </BounceButton>
  );
}

/** Side by side, or one the row's width. */
export function StoryButtonRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12 },
  fill: { flex: 1 },
  fit: { flexGrow: 0, flexShrink: 0 },
  pill: { ...pill(PILL_H + 4), paddingVertical: 10, gap: 8 },
  fitPill: { minWidth: FIT_MIN_W, paddingHorizontal: 28 },
  plain: { backgroundColor: STORY.pill, borderWidth: 1, borderColor: STORY.pillEdge },
  done: { backgroundColor: STORY.done },
  text: { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center", flexShrink: 1 },
});
