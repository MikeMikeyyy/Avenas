// components/summary/SummaryButtons.tsx
//
// The buttons at the foot of the pages after Finish (components/summary/
// WorkoutSummaryPages.tsx; the "Workout Complete Redesign" canvas's first
// row, 2026-12-10), on the app's own page: Done the app's green button, the
// rest (Share to Group, Save Workout) plain glass, all of them GlassButton
// (user request, 2026-12-16: those two were the page's white pill, which they
// still are below iOS 26).
//
// The pages fade in and out, and glass is drawn wrongly under anything that's
// fading, so nothing the glass sits in ever does (components/
// WorkoutSummarySheet.tsx, WorkoutSummaryPages.tsx fade what's round it). Each
// button does its own going instead (`fade`): the words fade, and Done's colours
// behind its glass, while iOS dissolves the glass in the same time.
//
// Every label is one line (user request, 2026-12-10, on the story's: Share
// to Group on two lines was big and chunky beside Done). Beside another
// button, Done is `fit`, its word's width, and the other takes the rest of
// the row; a label that still doesn't fit (a large text size) comes down a
// little in size rather than wrapping.

import type { ReactNode } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

import GlassButton, { GLASS } from "../GlassButton";
import { FontFamily } from "../../constants/theme";
import { PILL_H, PILL_SHADOW } from "../../constants/buttons";

/** The least a `fit` pill is across, so Done is never a sliver. */
const FIT_MIN_W = 104;
const SUMMARY_PILL_H = PILL_H + 4;

/** The pages' own coming and going, which each button follows. */
export type SummaryFade = {
  /** How much of the pages shows: 0 to 1 as they open, back to 0 as they go. */
  opacity: Animated.Value;
  /** Going: how long it takes, ms. Null until then. */
  out: number | null;
};

export function SummaryPill({ label, icon, onPress, fade, done = false, fit = false, needsConnection, disabled = false, accessibilityLabel }: {
  label: string;
  icon?: (color: string) => ReactNode;
  onPress: () => void;
  fade: SummaryFade;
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
  const place = fit ? styles.fit : styles.fill;

  // Below iOS 26 it's solid, and fades whole.
  return (
    <Animated.View style={[place, !GLASS && { opacity: fade.opacity }]}>
      <GlassButton
        brand={done}
        pill
        grow
        size={SUMMARY_PILL_H}
        onPress={onPress}
        inert={disabled}
        needsConnection={needsConnection}
        shown={GLASS ? fade.out === null : undefined}
        dissolve={fade.out ?? true}
        fade={GLASS ? fade.opacity : undefined}
        contentStyle={fit && styles.fitPill}
        solidStyle={done ? undefined : PILL_SHADOW}
        accessibilityLabel={accessibilityLabel ?? label}
      >
        {ink => (
          <Animated.View style={[styles.face, GLASS && { opacity: fade.opacity }]}>
            {icon?.(ink)}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.text, { color: ink }]}>{label}</Text>
          </Animated.View>
        )}
      </GlassButton>
    </Animated.View>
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
  // What's on the glass, fading by itself.
  face: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, flexShrink: 1 },
  fitPill: { minWidth: FIT_MIN_W, paddingHorizontal: 28 },
  text: { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center", flexShrink: 1 },
});
