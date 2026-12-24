// A round button's place in a row that folds away and comes back: the
// mic's fold (components/MicButton.tsx), for the other buttons beside a chat's
// text box (user ask, 2026-12-02: the + beside the mic, and send only once
// something's typed, Instagram's way). Folding, its slot narrows to nothing,
// the negative margin taking back the row's gap before it, so the box widens
// into the room; the button stays centred in the narrowing slot (the box's
// edge never runs over it) and shrinks and fades. Coming back, it pops a touch
// past its size and settles. Folded, it can't be tapped or found by VoiceOver.
//
// Where the buttons are glass (iOS 26), it never fades, since glass draws
// wrongly under any opacity: it shrinks all the way to nothing instead of to
// half and fading out (user request, 2026-12-23: a chat's buttons glass).

import { type ReactNode, useEffect } from "react";
import { StyleSheet } from "react-native";
import { GLASS } from "./GlassButton";
import Animated, {
  Easing, Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from "react-native-reanimated";

/** Folding away and back: the slot's width, and the box's edge with it. */
export const FOLD = { duration: 280, easing: Easing.out(Easing.cubic) };
/** Coming back, the button pops a touch past its size and settles. */
export const POP = { damping: 13, stiffness: 240, mass: 0.8 };

export default function FoldAway({ shown, size, gap, children }: {
  shown: boolean;
  /** The button's diameter, and its slot's width when open. */
  size: number;
  /** The row's gap, folded away with the button. */
  gap: number;
  children: ReactNode;
}) {
  const open = useSharedValue(shown ? 1 : 0);
  const pop = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    open.set(withTiming(shown ? 1 : 0, FOLD));
    pop.set(shown ? withSpring(1, POP) : withTiming(0, FOLD));
  }, [shown, open, pop]);

  const slotStyle = useAnimatedStyle(() => {
    const o = open.get();
    return { width: size * o, marginLeft: -gap * (1 - o) };
  });
  const foldStyle = useAnimatedStyle(() => {
    const o = open.get();
    const p = pop.get();
    const move = { translateX: (size * o - size) / 2 };
    return GLASS
      ? { transform: [move, { scale: p }] }
      : {
        opacity: interpolate(o, [0.4, 1], [0, 1], Extrapolation.CLAMP),
        transform: [move, { scale: 0.5 + 0.5 * p }],
      };
  });

  return (
    <Animated.View
      style={[{ height: size }, slotStyle]}
      pointerEvents={shown ? "auto" : "none"}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
    >
      <Animated.View style={[styles.layer, { width: size, height: size }, foldStyle]}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Placed in points, never a percentage (CLAUDE.md).
  layer: { position: "absolute", left: 0, top: 0 },
});
