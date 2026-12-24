// components/GlassOrb.tsx
//
// A coloured icon's circle in Liquid Glass, as Home's quick actions are
// (components/QuickActionOrb.tsx; user request, 2026-12-23: "these glassy
// buttons for all these icons we have around the app that are buttons", "even
// group icons that are pastel with no picture added"): its colour, faint to a
// little more, laid behind clear glass, iOS drawing its own edge and shine,
// with a soft glow of the colour round it (ORB_GLASS_GLOW, Home's). For the
// circle on a Trainer page's tiles (HubTile), its Programs card, a group with
// no photo (GroupAvatar), a saved workout and the builder's From Other
// Programs and From Saved Workouts.
//
// Below iOS 26 it's the circle it was, `fill` alone: glass is only for phones
// that have it, every other keeping what they have (the user's rule for
// Home's). So is one that's `flat`: in something that fades by its opacity,
// which glass can't be in (the onboarding's and the tour's pictures). In a
// pop-up's step, which fades in once, its glass waits till that's done
// (GlassWaits, set by components/SheetSteps.tsx), as a green button's does.
//
// `brand` lays the green buttons' green to light blue in place of its own
// colour, at full strength (the builder's From Other Programs; user request,
// 2026-12-23: "our blue/green glass"), its icon white on it.
//
// It takes no taps of its own: what it sits in is the button, and that never
// fades it by its opacity as it's pressed (a row's words fade, the circle
// stays). Can't be picked just now (`dimmed`): its icon fades, never its
// glass, as a GlassButton's `disabled` does.

import { useContext, useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { GlassView } from "expo-glass-effect";
import { LinearGradient } from "expo-linear-gradient";

import { CARD_FADE_MS } from "./CollapsibleCard";
import { GLASS, GlassWaits } from "./GlassButton";
import { ORB_GLASS_GLOW, greenButton } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";

/** How much of the colour the circle's two ends take (hex alpha): its old
 *  faint fill (18% on light, 16% on dark) running a little lighter to a
 *  little deeper, so the glass has a colour to catch. */
const WASH = { light: ["1F", "4D"], dark: ["1F", "47"] } as const;

export default function GlassOrb({ size, color, fill, colors: ownColors, glow: ownGlow, brand = false, strength = 1, flat = false, dimmed = false, gone, style, children }: {
  size: number;
  /** Its colour, a six-digit hex: what's behind the glass, and its glow. */
  color: string;
  /** The circle without glass, as it always was. */
  fill: string;
  /** The green buttons' green to light blue behind the glass, not `color`. */
  brand?: boolean;
  /** Two colours of the caller's behind the glass, as they are, in place of
   *  `color`'s wash (the builder's step dots). */
  colors?: readonly [string, string];
  /** The glow's colour in place of `color`; null for none. */
  glow?: string | null;
  /** How much of `brand`'s green shows behind the glass, 0 to 1: less, and
   *  the glass reads clearer. */
  strength?: number;
  /** No glass: for one in something that fades by its opacity. */
  flat?: boolean;
  /** Can't be picked just now: the icon faded (the whole circle, without glass). */
  dimmed?: boolean;
  /** What it's in is being taken away, fading (components/CollapsibleCard.tsx):
   *  its glass dissolves as that goes. Left out, it's always there. */
  gone?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { isDark } = useTheme();
  // Held back while the pop-up step it's in fades in. Fixed as it's mounted.
  const wait = useContext(GlassWaits);
  const [waits] = useState(wait);
  const [waiting, setWaiting] = useState(wait > 0);
  useEffect(() => {
    if (waits === 0) return;
    const timer = setTimeout(() => setWaiting(false), waits);
    return () => clearTimeout(timer);
  }, [waits]);

  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (!GLASS || flat) {
    return <View style={[circle, styles.centre, { backgroundColor: fill }, dimmed && styles.dimmed, style]}>{children}</View>;
  }

  const mode = isDark ? "dark" : "light";
  const green = greenButton(isDark);
  const alpha = strength >= 1 ? "" : Math.round(Math.max(0, strength) * 255).toString(16).padStart(2, "0").toUpperCase();
  const colors = ownColors ?? (brand
    ? [`${green.colors[0]}${alpha}`, `${green.colors[1]}${alpha}`] as const
    : [`${color}${WASH[mode][0]}`, `${color}${WASH[mode][1]}`] as const);
  const glow = ownGlow === undefined ? (brand ? green.glow : color) : ownGlow;
  // Home's glow is 6pt round a 56pt circle, 3pt down: the same share of this one.
  const reach = Math.max(3, Math.round(size * 6 / 56));
  return (
    <View style={[circle, style]}>
      <LinearGradient
        pointerEvents="none"
        colors={colors}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[StyleSheet.absoluteFill, {
          borderRadius: size / 2,
          shadowColor: glow ?? undefined,
          shadowOpacity: glow ? ORB_GLASS_GLOW[mode] : 0,
          shadowRadius: reach,
          shadowOffset: { width: 0, height: reach / 2 },
        }]}
      />
      <GlassView
        glassEffectStyle={waits === 0 && gone === undefined ? "clear" : {
          style: waiting || gone ? "none" : "clear",
          animate: true,
          ...(gone ? { animationDuration: CARD_FADE_MS / 1000 } : null),
        }}
        isInteractive={false}
        colorScheme={isDark ? "dark" : "light"}
        style={[circle, styles.centre]}
      >
        {dimmed ? <View style={styles.dimmed}>{children}</View> : children}
      </GlassView>
    </View>
  );
}

const styles = StyleSheet.create({
  centre: { alignItems: "center", justifyContent: "center" },
  dimmed: { opacity: 0.45 },
});
