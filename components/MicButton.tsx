// The mic beside a chat's send button: voice typing (hooks/useDictation.ts;
// user ask, 2026-11-14: in every chat, with animation as it's tapped and as
// you speak). Idle, a quiet mic in a circle like the text box's; tapped, it
// bounces (BounceButton, with its light haptic); listening, it fills green,
// a ring pulses out from it and a halo swells with your voice. Reanimated on
// the UI thread; with Reduce Motion on, the ring holds still. Not drawn where
// voice typing can't work (`available`).
//
// Only there while the box is empty (user ask, 2026-11-20): typing folds it
// away, its slot and the row's gap before it narrowing to nothing so the box
// widens to send, the mic shrinking and fading as the box's edge sweeps over;
// emptying the box brings it back the same way, the mic popping up as it
// comes. While it listens it stays (it's the stop), and when listening ends
// with words in the box it settles back to idle before it folds.
//
// On iOS 26 it's glass (user request, 2026-12-23: the chat's white buttons
// glassy): plain glass idle, green glass while it listens (Apple's tinted
// glass), the ring and halo still pulsing out behind it. Glass can't fade, so
// there it folds by shrinking to nothing, never fading, as FoldAway does.

import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import Animated, {
  Easing, Extrapolation, cancelAnimation, interpolate, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSpring, withTiming,
} from "react-native-reanimated";

import BounceButton from "./BounceButton";
import { FOLD, POP } from "./FoldAway";
import { GLASS, GlassSurface } from "./GlassButton";
import { Pressable } from "./Touchables";
import MicIcon from "./icons/MicIcon";
import { ACCT, APP_DARK, APP_LIGHT, ON_FILL } from "../constants/theme";
import { glowOpacity } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import type { Dictation } from "../hooks/useDictation";

// Its fold is FoldAway's (FOLD, POP), the + and send beside it folding the
// same way; it keeps its own slot for the wait after listening.
/** Listening ended with words in the box: its fill back to idle (180ms) first. */
const FOLD_AFTER_LISTENING_MS = 220;

export default function MicButton({ dictation, size, gap }: {
  dictation: Dictation;
  /** Its diameter: the send button's beside it. */
  size: number;
  /** The row's gap, folded away with the mic so the box ends one gap from send. */
  gap: number;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const reduceMotion = useReducedMotion();
  const { listening, level, hasText } = dictation;
  const on = useSharedValue(0);
  const pulse = useSharedValue(0);

  // There while the box is empty, and while it listens whatever's in the box.
  const shown = listening || !hasText;
  const open = useSharedValue(shown ? 1 : 0);
  const pop = useSharedValue(shown ? 1 : 0);
  // Listening at the last change: then it waits before folding (above).
  const wasListening = useRef(listening);
  useEffect(() => {
    const wait = wasListening.current && !shown ? FOLD_AFTER_LISTENING_MS : 0;
    open.value = withDelay(wait, withTiming(shown ? 1 : 0, FOLD));
    pop.value = withDelay(wait, shown ? withSpring(1, POP) : withTiming(0, FOLD));
  }, [shown, open, pop]);
  useEffect(() => { wasListening.current = listening; }, [listening]);

  useEffect(() => {
    on.value = withTiming(listening ? 1 : 0, { duration: 180 });
    if (listening && !reduceMotion) {
      pulse.value = 0;
      pulse.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) }), -1, false);
    } else {
      cancelAnimation(pulse);
      pulse.value = withTiming(0, { duration: 150 });
    }
  }, [listening, reduceMotion, on, pulse]);

  // The colours and glow strength, worked out here for the worklets below
  // (a coloured glow is softer on dark, DARK_GLOW_SCALE).
  const idleFill = t.ctrl;
  const idleEdge = t.div;
  const ringPeak = glowOpacity(0.5, isDark);
  const haloPeak = glowOpacity(0.32, isDark);

  // The glass one swells with your voice as the filled one does; its colour is
  // the glass's tint.
  const swellStyle = useAnimatedStyle(() => {
    const o = on.value;
    const l = level.value;
    return { transform: [{ scale: 1 + 0.06 * l * o }] };
  });
  const fillStyle = useAnimatedStyle(() => {
    const o = on.value;
    const l = level.value;
    return {
      backgroundColor: interpolateColor(o, [0, 1], [idleFill, ACCT]),
      borderColor: interpolateColor(o, [0, 1], [idleEdge, ACCT]),
      transform: [{ scale: 1 + 0.06 * l * o }],
    };
  });
  // A ring that keeps pulsing out while it listens, stronger as you speak.
  const ringStyle = useAnimatedStyle(() => {
    const o = on.value;
    const p = pulse.value;
    const l = level.value;
    return {
      opacity: o * ringPeak * (1 - p) * (0.45 + 0.55 * l),
      transform: [{ scale: 1 + 0.55 * p + 0.2 * l }],
    };
  });
  // A soft halo that swells with your voice.
  const haloStyle = useAnimatedStyle(() => {
    const o = on.value;
    const l = level.value;
    return { opacity: o * haloPeak * (0.35 + 0.65 * l), transform: [{ scale: 1.05 + 0.45 * l }] };
  });
  const idleIcon = useAnimatedStyle(() => ({ opacity: 1 - on.value }));
  const liveIcon = useAnimatedStyle(() => ({ opacity: on.value }));

  // Its slot in the row narrows to nothing, the negative margin taking back
  // the row's gap before it, so the box ends one gap from send.
  const slotStyle = useAnimatedStyle(() => {
    const o = open.value;
    return { width: size * o, marginLeft: -gap * (1 - o) };
  });
  // The mic stays centred in the narrowing slot, so the box's edge never runs
  // over it, and shrinks and fades on its way.
  const foldStyle = useAnimatedStyle(() => {
    const o = open.value;
    const p = pop.value;
    const move = { translateX: (size * o - size) / 2 };
    return GLASS
      ? { transform: [move, { scale: p }] }
      : {
        opacity: interpolate(o, [0.4, 1], [0, 1], Extrapolation.CLAMP),
        transform: [move, { scale: 0.5 + 0.5 * p }],
      };
  });

  if (!dictation.available) return null;

  const round = { width: size, height: size, borderRadius: size / 2 };
  const glyph = Math.round(size * 0.48);
  // From the circle's edge to the glyph's. A child placed absolutely is placed
  // inside its parent's border, so on the bordered circle it's the border
  // less: placed from the edge itself, the mic sat a point right of and below
  // the middle (user report, 2026-12-23).
  const inset = (size - glyph) / 2;
  const insideBorder = inset - FILL_BORDER;
  const icons = (at: number) => (
    <>
      <Animated.View style={[styles.layer, { left: at, top: at }, idleIcon]}>
        <MicIcon size={glyph} color={t.ts} />
      </Animated.View>
      <Animated.View style={[styles.layer, { left: at, top: at }, liveIcon]}>
        <MicIcon size={glyph} color={ON_FILL} />
      </Animated.View>
    </>
  );
  const behind = (
    <>
      <Animated.View pointerEvents="none" style={[styles.layer, round, { backgroundColor: ACCT }, haloStyle]} />
      <Animated.View pointerEvents="none" style={[styles.layer, round, styles.ring, { borderColor: ACCT }, ringStyle]} />
    </>
  );
  return (
    // Folded, it can't be tapped or found by VoiceOver.
    <Animated.View
      style={[{ height: size }, slotStyle]}
      pointerEvents={shown ? "auto" : "none"}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
    >
      <Animated.View style={[styles.layer, { width: size, height: size }, foldStyle]}>
        {GLASS ? (
          // The glass swells and lights under a finger itself, so no bounce.
          <Pressable
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); dictation.toggle(); }}
            accessibilityRole="button"
            accessibilityLabel={listening ? "Stop voice typing" : "Voice typing"}
            accessibilityState={{ selected: listening }}
          >
            <View style={{ width: size, height: size }}>
              {behind}
              <Animated.View style={[styles.layer, round, swellStyle]}>
                <GlassSurface interactive tint={listening ? ACCT : undefined} style={round}>
                  {icons(inset)}
                </GlassSurface>
              </Animated.View>
            </View>
          </Pressable>
        ) : (
          <BounceButton
            onPress={dictation.toggle}
            accessibilityRole="button"
            accessibilityLabel={listening ? "Stop voice typing" : "Voice typing"}
            accessibilityState={{ selected: listening }}
          >
            <View style={{ width: size, height: size }}>
              {behind}
              <Animated.View style={[styles.layer, round, styles.fill, fillStyle]}>
                {icons(insideBorder)}
              </Animated.View>
            </View>
          </BounceButton>
        )}
      </Animated.View>
    </Animated.View>
  );
}

/** The filled circle's edge (below iOS 26). */
const FILL_BORDER = 1;

const styles = StyleSheet.create({
  // Placed in points, never a percentage (CLAUDE.md).
  layer: { position: "absolute", left: 0, top: 0 },
  ring:  { borderWidth: 2 },
  fill:  { borderWidth: FILL_BORDER },
});
