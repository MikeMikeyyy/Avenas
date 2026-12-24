import { useState } from "react";
import { Animated, StyleSheet, StyleProp, ViewStyle, AccessibilityRole, AccessibilityState } from "react-native";
import * as Haptics from "expo-haptics";
import { alertOffline, useOffline } from "../contexts/ConnectivityContext";
import { TouchableOpacity } from "./Touchables";

interface BounceButtonProps {
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** What's on it. A filled button (white words on red or slate) is a function,
   *  told whether it's off (offline, with `needsConnection`), and draws that
   *  itself, so nothing's faded here: its colour fades and its words don't
   *  (`filledSurface`, `fillInk`), or they can't be read. */
  children: React.ReactNode | ((off: boolean) => React.ReactNode);
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  /** The action needs the server (send, accept, a trainer's archive / delete).
   *  While the phone is offline the button dims, and a tap says so instead of
   *  starting something that can't finish. Never on a button that only
   *  touches this phone, and never around glass (it dims by opacity):
   *  GlassButton has its own, which never fades the glass. */
  needsConnection?: boolean;
  /** A tap made several times in a row in place (+ and −, a set's tick): a run
   *  of them all land, where every other tap holds every button for a moment
   *  (one tap at a time, utils/tapGate.ts). Never on one that opens, pushes,
   *  asks or saves, or whose tap moves what's under the finger. */
  repeat?: boolean;
}

/** How far a button that can't work offline fades while offline. */
const OFFLINE_OPACITY = 0.4;

// These props control how the button sits in its parent's layout.
// They belong on TouchableOpacity so flex distribution and margins work correctly.
const OUTER_KEYS = new Set([
  "flex", "flexGrow", "flexShrink", "flexBasis", "alignSelf",
  "position", "top", "right", "bottom", "left", "zIndex",
  "margin", "marginTop", "marginBottom", "marginLeft", "marginRight",
  "marginHorizontal", "marginVertical",
  "width", "height", "minWidth", "maxWidth", "minHeight", "maxHeight",
]);

export default function BounceButton({
  onPress, style, children, accessibilityLabel, accessibilityRole, accessibilityState, needsConnection, repeat = false,
}: BounceButtonProps) {
  // In state, not a ref read during render: that kept the React Compiler off
  // every button in the app.
  const [scale] = useState(() => new Animated.Value(1));
  const offline = useOffline();
  const blocked = !!needsConnection && offline;
  const drawsOff = typeof children === "function";

  const onIn = () =>
    Animated.spring(scale, { toValue: 0.95, useNativeDriver: true, speed: 50, bounciness: 2 }).start();

  const onOut = () =>
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 10 }).start();

  // Split the flattened style into outer (sizing/positioning) and inner (visual/layout)
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outerStyle: Record<string, unknown> = {};
  const innerStyle: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(flat)) {
    if (OUTER_KEYS.has(key)) outerStyle[key] = val;
    else innerStyle[key] = val;
  }

  return (
    <TouchableOpacity
      activeOpacity={1}
      onPressIn={onIn}
      onPressOut={onOut}
      // One tap at a time (utils/tapGate.ts), so a quick second tap here or on
      // any other button does nothing, no haptic either. With nothing to do (no
      // onPress: GlassButton's and SheetPill's while they're off) it takes no
      // tap, as the glass button doesn't, so it holds nothing.
      repeat={repeat}
      onPress={onPress || blocked ? () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (blocked) { alertOffline(); return; }
        onPress?.();
      } : undefined}
      style={outerStyle as StyleProp<ViewStyle>}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      // Never `disabled` here for being offline: TouchableOpacity takes that as
      // its own and drops the tap, so "You're offline" never came up.
      accessibilityState={accessibilityState}
      accessibilityHint={blocked ? "Needs a connection" : undefined}
    >
      <Animated.View style={[innerStyle as StyleProp<ViewStyle>, { transform: [{ scale }] }, blocked && !drawsOff && { opacity: OFFLINE_OPACITY }]}>
        {drawsOff ? children(blocked) : children}
      </Animated.View>
    </TouchableOpacity>
  );
}
