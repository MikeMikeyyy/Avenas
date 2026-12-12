// A button that stays put over a page (back, close, a page's corner actions,
// the Workout page's top bar and its + at the bottom right, the pills floating at a
// page's foot), drawn in Apple's Liquid Glass on iOS 26 and later, the same
// glass as the tab bar there (user request, 2026-10-22, after Bevel's buttons).
// Below 26 and on Android it's the solid control it always was: `t.ctrl`, or
// its tint, bouncing under a press.
//
// The glass is interactive: iOS swells and lights it under a finger, as it
// does the tab bar, so it takes no bounce of its own. `tint` is coloured glass,
// Apple's own treatment for a primary button (the tick in its sheets): the
// accent green for an add or a save, the slate for the app's other primary,
// the words on it as before. It follows the app's Appearance (Settings: Light,
// Dark, or Automatic, the phone's own).
//
// iOS draws glass from whatever is behind it, and draws it wrongly under any
// opacity below 1 on the glass or on anything above it. So a glass button
// never dims as a whole: no activeOpacity, and `disabled` and
// `needsConnection` (BounceButton's, which fades the button) fade what's on
// it instead. FadeScreen fades a page in under a cover rather than by the
// page's own opacity for the same reason. Nor does the glass take a background
// or a shadow, which would sit under it and show through: `solidStyle` (a
// shadow, a glow) styles the solid button only.
//
// The glass is iOS's alone, as the tab bar's is (user request, 2026-10-30:
// ours didn't look like the tab bar or Apple's own buttons). Its shape is the
// style's borderRadius, which expo-glass-effect hands to the glass itself
// (UIKit's cornerConfiguration), so iOS draws its own edge highlight and
// shadow round that shape. Never paint over it: a rim, inner shading and a
// drop shadow of our own (added 2026-10-23 for more depth) read as a plastic
// outline on top of the real edge. Never clip it either (`overflow: hidden`):
// under a finger the interactive glass swells past its edge and lights where
// it's touched, and a clip cut both off at the button's own outline.
//
// That swell is iOS's own, a scale it puts on the glass and whatever is on it
// and bounces back off once the finger lifts (interactive glass scales and
// bounces under a touch, as Apple describes it), with nothing to stop or
// follow it. So a button that changes size as it's tapped is `still`, with no
// press effect at all: the tab bar's copy (components/TabBarStandIn.tsx) grew
// from a tap to under the bar's size, iOS's scale not yet back off it, and
// jumped out to it when the real bar took its place (user report,
// 2026-12-08). Taken to be the cause from the report, not seen: the tap is
// the one way back that puts a finger on the glass.
//
// Chrome buttons were glass once before and went solid on 2026-09-02: they drew
// as almost nothing over a flat page (expo-glass-effect 0.1 on SDK 54, before
// the app's own light/dark could be passed in).

import type { ReactNode } from "react";
import {
  Pressable, StyleSheet, View,
  type AccessibilityRole, type AccessibilityState, type StyleProp, type ViewStyle,
} from "react-native";
import { GlassView, isGlassEffectAPIAvailable } from "expo-glass-effect";
import * as Haptics from "expo-haptics";

import BounceButton from "./BounceButton";
import { APP_DARK, APP_LIGHT } from "../constants/theme";
import { PILL_H_XS } from "../constants/buttons";
import { alertOffline, useOffline } from "../contexts/ConnectivityContext";
import { useTheme } from "../contexts/ThemeContext";

/** Whether this phone draws Liquid Glass: iOS 26 and later, with the API there
 *  (some iOS 26 betas shipped without it). Fixed for the life of the app. */
export const GLASS = isGlassEffectAPIAvailable();

/** How far what's on a button fades while it can't be used, as BounceButton's
 *  offline fade. */
const DIM_OPACITY = 0.4;

/** The surface alone: inside GlassButton, and for a control that only shows
 *  something (the Workout page's running clock, the timer's mode switch). */
export function GlassSurface({ tint, interactive = false, shown, dissolve = true, style, solidStyle, children }: {
  /** Coloured glass, and the solid surface's fill. */
  tint?: string;
  /** Swells and lights under a finger. Only a button's. */
  interactive?: boolean;
  /** For glass that comes and goes (the builder's pinned day name): false
   *  takes the glass away and true brings it back, iOS dissolving it out and
   *  in as it does its own bars, since glass can't be faded. The solid
   *  surface isn't drawn while false. Left out, it's always there. */
  shown?: boolean;
  /** False: `shown` takes the glass away and brings it back at once, with no
   *  dissolve (the tab bar's copy, components/TabBarStandIn.tsx, which takes
   *  the real bar's place in the same frame the bar goes). */
  dissolve?: boolean;
  /** Shape and layout (size, radius, padding, the row inside), never a fill. */
  style?: StyleProp<ViewStyle>;
  /** The solid surface's extras: a shadow, a glow, another fill. */
  solidStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { isDark } = useTheme();
  if (GLASS) {
    // iOS's glass and nothing else: its shape is the style's borderRadius,
    // which the glass takes natively (cornerConfiguration), not a clip.
    return (
      <GlassView
        glassEffectStyle={shown === undefined ? "regular" : { style: shown ? "regular" : "none", animate: dissolve }}
        isInteractive={interactive}
        tintColor={tint}
        colorScheme={isDark ? "dark" : "light"}
        style={style}
      >
        {children}
      </GlassView>
    );
  }
  if (shown === false) return <View style={style}>{children}</View>;
  const fill = tint ?? (isDark ? APP_DARK : APP_LIGHT).ctrl;
  return <View style={[style, { backgroundColor: fill }, solidStyle]}>{children}</View>;
}

export default function GlassButton({
  onPress, tint, pill = false, grow = false, size = PILL_H_XS, disabled = false, needsConnection = false,
  fill = false, still = false, ghost = false, shown, dissolve,
  style, contentStyle, solidStyle, badge, children,
  accessibilityLabel, accessibilityRole = "button", accessibilityState,
}: {
  onPress: () => void;
  tint?: string;
  /** Sizes to what's inside, `size` tall (Start), rather than a `size` circle. */
  pill?: boolean;
  /** A pill whose words may wrap: `size` tall at least, taller for a second
   *  line, its ends keeping their round (a program's name, never cut short
   *  with "…": user request, 2026-11-06). */
  grow?: boolean;
  size?: number;
  /** Faded and inert (the builder's Next before the program has a name). */
  disabled?: boolean;
  /** The action needs the server: offline, it fades and a tap says so (as
   *  BounceButton's). */
  needsConnection?: boolean;
  /** The button takes its parent's size, its ends `size` round: a box whose
   *  size moves (the Progress page's filter dock, components/progress/
   *  FilterDock.tsx, where a pill shrinks to a circle as the page scrolls).
   *  What's on it lays itself out. */
  fill?: boolean;
  /** No press effect, iOS's or the app's own: the glass doesn't swell and
   *  light under a finger, the solid button doesn't bounce. For a button that
   *  changes size as it's tapped (the tab bar's copy): either one is a scale
   *  still easing off as the button reaches its new size, so it ends short of
   *  it. The tap's haptic is its answer. */
  still?: boolean;
  /** Its place and size alone, unseen and untouchable, for a button drawn
   *  somewhere else to hold its place in a layout (the filter dock's buttons
   *  in the Progress page's rows). Plain views, so no glass is faded. */
  ghost?: boolean;
  /** Glass that comes and goes (GlassSurface's): false takes it away, iOS
   *  dissolving it out. Left out, it's always there. */
  shown?: boolean;
  /** False: it comes and goes at once, with no dissolve (GlassSurface's). */
  dissolve?: boolean;
  /** Where the button sits: absolute placement, margins, a flex share. */
  style?: StyleProp<ViewStyle>;
  /** Lays out what's on it: a pill's padding, the row's gap, a minimum width. */
  contentStyle?: StyleProp<ViewStyle>;
  /** The solid button's extras: a shadow, a glow. */
  solidStyle?: StyleProp<ViewStyle>;
  /** Drawn over the button, outside the glass: a mark on its corner (Log
   *  Workout's notes button's +, a count waiting), a line round it (focus
   *  mode's Complete Workout, components/FlowOutline.tsx). */
  badge?: ReactNode;
  children: ReactNode;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
}) {
  const offline = useOffline();
  const blocked = needsConnection && offline;
  const shape = fill
    ? [StyleSheet.absoluteFill, { borderRadius: size / 2 }]
    : pill
      ? (grow ? { minHeight: size, borderRadius: size / 2 } : { height: size, borderRadius: size / 2 })
      : { width: size, height: size, borderRadius: size / 2 };
  const content = fill ? styles.fillContent : glassContentStyle(pill, grow, size);

  if (ghost) {
    return (
      <View style={style} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[shape, styles.ghost]}>
          <View style={[content, contentStyle]}>{children}</View>
        </View>
      </View>
    );
  }

  // The solid button bounces under a press (BounceButton). Not one that fills
  // its parent, which BounceButton can't hold: the view it bounces sizes to
  // what's inside it, and a surface that only fills gives it no height, so the
  // button drew 0 high, its taps still landing (below iOS 26, the Progress
  // page's top buttons since they were made and the tab bar's copy; found
  // 2026-12-08 by running the layout, never seen on a phone). Nor one that's
  // `still`. Those are the plain button below, glass or solid.
  if (!GLASS && !fill && !still) {
    return (
      <BounceButton
        onPress={disabled ? undefined : onPress}
        style={style}
        needsConnection={needsConnection}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={accessibilityRole}
        accessibilityState={disabled ? { ...accessibilityState, disabled: true } : accessibilityState}
      >
        <GlassSurface tint={tint} shown={shown} dissolve={dissolve} style={shape} solidStyle={[solidStyle, disabled && styles.dim]}>
          <View style={[content, contentStyle]}>{children}</View>
        </GlassSurface>
        {badge}
      </BounceButton>
    );
  }

  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (blocked) { alertOffline(); return; }
        onPress();
      }}
      disabled={disabled}
      style={style}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={disabled || blocked ? { ...accessibilityState, disabled: true } : accessibilityState}
      accessibilityHint={blocked ? "Needs a connection" : undefined}
    >
      <GlassSurface tint={tint} shown={shown} dissolve={dissolve} interactive={!disabled && !still} style={shape} solidStyle={solidStyle}>
        <View style={[content, contentStyle, (disabled || blocked) && styles.dim]}>{children}</View>
      </GlassSurface>
      {badge}
    </Pressable>
  );
}

/** How a button lays out what's on it, for a face drawn the same somewhere
 *  else (the filter dock's big buttons, the page's own faces). */
export function glassContentStyle(pill: boolean, grow: boolean, size: number = PILL_H_XS): StyleProp<ViewStyle> {
  return pill ? (grow ? [styles.pillGrowContent, { minHeight: size }] : styles.pillContent) : styles.circleContent;
}

const styles = StyleSheet.create({
  circleContent: { flex: 1, alignItems: "center", justifyContent: "center" },
  fillContent: { flex: 1 },
  ghost: { opacity: 0 },
  pillContent: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  // Its height from what's on it, so a second line makes the pill taller.
  pillGrowContent: { flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 6 },
  dim: { opacity: DIM_OPACITY },
});
