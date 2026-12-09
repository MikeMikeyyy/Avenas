// The floating pair at the bottom of a program view: the builder on the left,
// Summary on the right.
//
// Same geometry, colours and positions as the program builder's own pair (the
// slate Create pill and the Summary pill, which is this file's SummaryPill),
// because they do the same two jobs — take me to the editor, show me the whole
// thing at a glance — and a person moving between "my programs" and a program
// someone sent shouldn't have to look for them twice. The builder button is
// slate, the primary; Summary is clear (user request, 2026-11-12: it was
// green everywhere, review included, which read as the thing to press). On
// iOS 26 both are glass (components/GlassButton.tsx), the builder's tinted.
//
// Left side is omitted when there's nothing to edit: a program someone sent you
// isn't yours to open in the builder until you've accepted it.
//
// The builder's own Summary goes small while its page is scrolled down
// (ShrinkingSummaryPill, below): the same pill at rest, a round button with
// the icon alone on the way down a long Step 2.

import { useEffect, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import Reanimated, { useAnimatedStyle, useSharedValue, withSpring, type AnimatedStyle } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

import GlassButton, { glassContentStyle } from "./GlassButton";
import SquarePenIcon from "./SquarePenIcon";
import { APP_DARK, APP_LIGHT, FontFamily, BTN_SLATE, BTN_SLATE_DARK } from "../constants/theme";
import { PILL_H_SM, PILL_SHADOW } from "../constants/buttons";
import { BAR_RISE } from "../constants/floatingBars";
import { fading } from "../utils/tabBarMorph";

/** A pill's icon, and how far its ends are from what's on it. */
const FAB_ICON = 16;
const FAB_PAD = 18;

/** How far left of its place in the pill the Summary icon ends, the pill gone
 *  round: in the round button's middle. */
const ICON_TO_MIDDLE = FAB_PAD + FAB_ICON / 2 - PILL_H_SM / 2;

/** Held between the pill (0) and the round button (1). */
function shrunkBy(n: number): number {
  "worklet";
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

/** The floating Summary pill: clear glass with the page's ink (below iOS 26,
 *  the white control with its soft shadow, as the New pill on My Programs),
 *  never a colour (user request, 2026-11-12). The program views' pair draws
 *  this one; the builder's Step 2 draws the one that shrinks, below. */
export function SummaryPill({ isDark, onPress }: { isDark: boolean; onPress: () => void }) {
  const ink = (isDark ? APP_DARK : APP_LIGHT).tp;
  return (
    <GlassButton
      pill
      size={PILL_H_SM}
      onPress={onPress}
      contentStyle={styles.fab}
      solidStyle={PILL_SHADOW}
      accessibilityLabel="Workout summary"
    >
      <Ionicons name="list" size={FAB_ICON} color={ink} />
      <Text style={[styles.fabText, { color: ink }]}>Summary</Text>
    </GlassButton>
  );
}

/**
 * The builder's Summary (Step 2, where the page runs long): the pill above
 * with the page at rest, and a round button with its icon alone while the page
 * is scrolled down (`small`), so it's out of the way of the sets being read;
 * the word is back on a scroll up (user request, 2026-12-08, after the tab bar
 * going into its button the same way: the same spring, and the word fading as
 * the bar's labels do).
 *
 * It closes up on its right end, where it's pinned: the left end comes in, the
 * icon riding with it into the round button's middle, the word fading and
 * tucked under the right end. The glass is iOS's own at every width, a button
 * filling a box that changes size (as the Progress page's top buttons,
 * components/progress/FilterDock.tsx), never faded or scaled.
 *
 * No width is measured. An unseen copy of the pill holds its place, so the
 * page lays it out as it always did at any text size; the button stands over
 * it in a row with an empty stretch before it, the two sharing the pill's
 * width (the stretch none of it to all but a round button's). What's on the
 * button is laid out in a room as wide as the screen, since a view narrower
 * than its words would squeeze them onto a second line.
 *
 * Its place stays the pill's size, so whatever holds it lets taps through
 * (`pointerEvents="box-none"`): with the button small, the room the word took
 * is the page's.
 */
export function ShrinkingSummaryPill({ isDark, onPress, small }: {
  isDark: boolean;
  onPress: () => void;
  /** The round button with the icon alone, not the pill. */
  small: boolean;
}) {
  const ink = (isDark ? APP_DARK : APP_LIGHT).tp;

  // 0 the pill, 1 the round button.
  const shrunk = useSharedValue(small ? 1 : 0);
  useEffect(() => {
    shrunk.set(withSpring(small ? 1 : 0, BAR_RISE));
  }, [small, shrunk]);

  // The last real width, kept through a moment the window measures 0 (a sheet
  // presenting, which a tap on this button does).
  const { width: windowW } = useWindowDimensions();
  const [roomW, setRoomW] = useState(windowW);
  if (windowW > 0 && windowW !== roomW) setRoomW(windowW);

  const stretchStyle = useAnimatedStyle(() => ({ flexGrow: shrunkBy(shrunk.get()) }));
  const boxStyle = useAnimatedStyle(() => ({ flexGrow: 1 - shrunkBy(shrunk.get()) }));
  const faceStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -ICON_TO_MIDDLE * shrunkBy(shrunk.get()) }] }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: fading(shrunkBy(shrunk.get())) }));

  return (
    <View pointerEvents="box-none">
      <GlassButton ghost pill size={PILL_H_SM} onPress={onPress} contentStyle={styles.fab}>
        <Ionicons name="list" size={FAB_ICON} color={ink} />
        <Text style={[styles.fabText, { color: ink }]}>Summary</Text>
      </GlassButton>
      <View style={styles.shrinkRow} pointerEvents="box-none">
        <Reanimated.View style={[styles.stretch, stretchStyle]} pointerEvents="none" />
        <Reanimated.View style={[styles.shrinkBox, boxStyle]}>
          <GlassButton
            fill
            size={PILL_H_SM}
            onPress={onPress}
            style={StyleSheet.absoluteFill}
            solidStyle={PILL_SHADOW}
            accessibilityLabel="Workout summary"
          >
            {/* Clipped inside the glass, never the glass itself (its swell). */}
            <View style={styles.shrinkClip}>
              <Reanimated.View style={[styles.faceRoom, { width: roomW }, faceStyle]}>
                <View style={[glassContentStyle(true, false, PILL_H_SM), styles.fab, styles.faceOwnWidth]}>
                  <Ionicons name="list" size={FAB_ICON} color={ink} />
                  <Reanimated.Text style={[styles.fabText, { color: ink }, wordStyle]}>Summary</Reanimated.Text>
                </View>
              </Reanimated.View>
            </View>
          </GlassButton>
        </Reanimated.View>
      </View>
    </View>
  );
}

/** The slate "Open in Builder" pill on its own, for a place that shows the
 *  same program read-only (My Programs' Program Summary, at the foot of a
 *  program's ··· sheet; user request, 2026-11-12). */
export function OpenInBuilderPill({ isDark, onPress }: { isDark: boolean; onPress: () => void }) {
  const slate = isDark ? BTN_SLATE_DARK : BTN_SLATE;
  const slateContent = isDark ? APP_DARK.bg : "#fff";
  return (
    <GlassButton
      pill
      size={PILL_H_SM}
      tint={slate}
      onPress={onPress}
      contentStyle={styles.fab}
      solidStyle={styles.slateLift}
      accessibilityLabel="Open in program builder"
    >
      <SquarePenIcon size={FAB_ICON} color={slateContent} />
      <Text style={[styles.fabText, { color: slateContent }]}>Open in Builder</Text>
    </GlassButton>
  );
}

export default function ProgramActionFabs({ bottom, isDark, onOpenBuilder, onOpenSummary, liftStyle }: {
  /** Distance from the bottom of the screen, safe-area already included. */
  bottom: number;
  isDark: boolean;
  /** Omit for a program the viewer can't edit — the left pill isn't rendered. */
  onOpenBuilder?: () => void;
  onOpenSummary: () => void;
  /** Stands the pair on the workout bar while it shows, with the page's other
   *  pinned buttons (usePinnedLift, hooks/useFloatingBars.ts). */
  liftStyle?: StyleProp<AnimatedStyle<ViewStyle>>;
}) {
  return (
    <>
      {onOpenBuilder && (
        <Reanimated.View style={[styles.left, { bottom }, liftStyle]}>
          <OpenInBuilderPill isDark={isDark} onPress={onOpenBuilder} />
        </Reanimated.View>
      )}

      <Reanimated.View style={[styles.right, { bottom }, liftStyle]}>
        <SummaryPill isDark={isDark} onPress={onOpenSummary} />
      </Reanimated.View>
    </>
  );
}

const styles = StyleSheet.create({
  left:  { position: "absolute", left: 20, zIndex: 8 },
  right: { position: "absolute", right: 20, zIndex: 8 },
  fab:        { paddingHorizontal: FAB_PAD, gap: 6 },
  fabText:    { fontFamily: FontFamily.semibold, fontSize: 14 },
  // The shrinking Summary. Over its unseen copy, the pill's width shared
  // between an empty stretch and the button, which keeps a round button's.
  shrinkRow:  { ...StyleSheet.absoluteFill, flexDirection: "row" },
  stretch:    { flexBasis: 0 },
  shrinkBox:  { flexBasis: PILL_H_SM },
  shrinkClip: { ...StyleSheet.absoluteFill, borderRadius: PILL_H_SM / 2, overflow: "hidden" },
  // Placed in points (CLAUDE.md), its width the screen's.
  faceRoom:   { position: "absolute", left: 0, top: 0, bottom: 0 },
  // The pill's own content at its own width, from the room's left.
  faceOwnWidth: { alignSelf: "flex-start" },
  // The solid slate pill's shadow; the glass one is lit by the glass.
  slateLift:   { shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10 },
});
