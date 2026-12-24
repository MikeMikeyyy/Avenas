// Focus mode's parts (Workout Options' Focus Mode: one exercise at a time, a
// superset's together, utils/supersets.ts blocksOf): the line and bar under
// the workout's name saying where in it you are, and the ‹ › that step
// through it, with what ends the workout in the place of › on its last step.
// The Workout tab's, ending with Complete Workout, and Log Workout's, ending
// with Save Workout (user request, 2026-12-20: "the same where we can ...
// change between focus mode"), shared so the two can't drift. Where each page
// pins the row is its own: the Workout tab's over the tab bar and on a rest
// timer, Log Workout's in Save Workout's place.

import { type ReactNode, useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

import GlassButton from "./GlassButton";
import { NEU_BG_DARK } from "./NeuCard";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL } from "../constants/theme";
import { PILL_SHADOW } from "../constants/buttons";
import { FOCUS_NAV_BTN } from "../constants/floatingBars";

/** The gap between the round ‹ › (FOCUS_NAV_BTN), or ‹ and what ends the
 *  workout. */
export const FOCUS_NAV_GAP = 16;

/** The spacing under focus mode's one card: card to the +, and that to the
 *  ‹ › row once the page is scrolled to its end. The end used to leave 22
 *  there, under 24 between card and buttons, so the page scrolled on well past
 *  the card. */
export const FOCUS_STACK_GAP = 12;

/** The bar filling to `pct`, gliding as it changes. */
function ProgressBar({ pct, trackColor }: { pct: number; trackColor: string }) {
  const progress = useSharedValue(pct);
  useEffect(() => {
    progress.set(withTiming(pct, { duration: 450, easing: Easing.out(Easing.cubic) }));
  }, [pct, progress]);
  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.get()}%` }));
  return (
    <View style={[styles.track, { backgroundColor: trackColor }]}>
      <Reanimated.View style={[styles.fill, fillStyle]} />
    </View>
  );
}

/** "Exercise 2 of 5", or a superset's "Superset, exercises 2 to 3 of 5", over
 *  the bar, filled to the end of the step shown. `block`: the indexes of the
 *  exercises shown. */
export function FocusProgress({ block, total, isDark }: { block: readonly number[]; total: number; isDark: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const first = block[0] ?? 0;
  const last = block[block.length - 1] ?? 0;
  const pct = total > 0 ? ((last + 1) / total) * 100 : 0;
  return (
    <View style={styles.progress}>
      <Text style={[styles.progressText, { color: t.tp }]}>
        {block.length > 1
          ? `Superset, exercises ${first + 1} to ${last + 1} of ${total}`
          : `Exercise ${first + 1} of ${total}`}
      </Text>
      <ProgressBar pct={pct} trackColor={t.div} />
    </View>
  );
}

/** ‹ and ›, or ‹ and `end` (what ends the workout) on its last step, laid in
 *  the page's row. ‹ is the app's white control button (the pills' surface
 *  and soft shadow below iOS 26, not the grey neumorphic circle it was), dark
 *  staying opaque: it floats over the exercise cards, and the translucent
 *  `ctrl` would let them show through. › is the app's green. */
export function FocusNavButtons({ isFirst, isLast, onPrev, onNext, end, isDark }: {
  isFirst: boolean;
  isLast: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** In the place of ›, on the last step: Complete Workout, Save Workout. */
  end: ReactNode;
  isDark: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <>
      <GlassButton repeat
        onPress={onPrev}
        disabled={isFirst}
        size={FOCUS_NAV_BTN}
        solidStyle={[PILL_SHADOW, isDark && { backgroundColor: NEU_BG_DARK }]}
        accessibilityLabel="Previous exercise"
      >
        <Ionicons name="chevron-back" size={22} color={t.tp} />
      </GlassButton>
      {isLast ? end : (
        <GlassButton repeat brand onPress={onNext} size={FOCUS_NAV_BTN} accessibilityLabel="Next exercise">
          <Ionicons name="chevron-forward" size={22} color={ON_FILL} />
        </GlassButton>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  progress:     { marginBottom: 16 },
  progressText: { fontFamily: FontFamily.semibold, fontSize: 13, marginBottom: 8 },
  track:        { height: 4, borderRadius: 2 },
  fill:         { height: "100%", borderRadius: 2, backgroundColor: ACCT, shadowColor: ACCT, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.4, shadowRadius: 3, elevation: 2 },
});
