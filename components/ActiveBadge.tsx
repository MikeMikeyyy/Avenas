// The pulsing green "Active" pill beside the active program's name, in the
// program bars' lighter green (ACCT; user request, 2026-12-23).
//
// One component because the Journal and My Programs both show it on the same
// program, side by side in a user's head, and the two local copies had drifted:
// the Journal's was a full pill, My Programs' a rounded rectangle with 10pt
// corners and a little less padding.
//
// `paused`: the same pill in the paused bars' orange (PAUSED_ORANGE), "Paused",
// holding still (user request, 2026-12-23: "the same type of icon ... dont
// animate it just leave it there"; it was a quiet orange tag). Its glow is
// softer than Active's (user, 2026-12-23: at Active's strength the orange read
// as a yellow stain on the page behind it).

import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

import { FontFamily, ACCT, PAUSED_ORANGE } from "../constants/theme";
import { PILL_RADIUS, glowOpacity } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";

/** The paused pill's glow, under Active's 0.5 over 8. */
const PAUSED_GLOW = 0.22;

/** Every program status tag's height, this pill's and the quiet ones beside
 *  it (Paused, Inactive, Completed), so a card keeps its size as its program
 *  changes between them (user report, 2026-12-23: Active stood 2pt taller than
 *  Paused, and My Programs' card grew and shrank). */
export const STATUS_BADGE_H = 26;

export default function ActiveBadge({ paused = false }: { paused?: boolean }) {
  const { isDark } = useTheme();
  if (paused) {
    return (
      <View style={[styles.badge, styles.paused, { shadowOpacity: glowOpacity(PAUSED_GLOW, isDark) }]}>
        <View style={styles.dot} />
        <Text style={styles.text}>Paused</Text>
      </View>
    );
  }
  return <PulsingActive />;
}

function PulsingActive() {
  // Lazy state rather than `useRef(...).current`: same one-time value, without
  // reading a ref during render.
  const [scale]    = useState(() => new Animated.Value(1));
  const [dotPulse] = useState(() => new Animated.Value(0.25));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(scale,    { toValue: 1.08, duration: 900, useNativeDriver: true, easing: Easing.inOut(Easing.sin) }),
          Animated.timing(dotPulse, { toValue: 1,    duration: 900, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(scale,    { toValue: 1,    duration: 900, useNativeDriver: true, easing: Easing.inOut(Easing.sin) }),
          Animated.timing(dotPulse, { toValue: 0.25, duration: 900, useNativeDriver: true }),
        ]),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [scale, dotPulse]);

  return (
    <Animated.View style={[styles.badge, { transform: [{ scale }] }]}>
      <Animated.View style={[styles.dot, { opacity: dotPulse }]} />
      <Text style={styles.text}>Active</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: ACCT, borderRadius: PILL_RADIUS, paddingHorizontal: 12, height: STATUS_BADGE_H, shadowColor: ACCT, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.5, shadowRadius: 8 },
  dot:   { width: 6, height: 6, borderRadius: 3, backgroundColor: "#fff" },
  // The bars' orange, a softer, tighter glow in it, the dot at full.
  paused: { backgroundColor: PAUSED_ORANGE, shadowColor: PAUSED_ORANGE, shadowOffset: { width: 0, height: 2 }, shadowRadius: 5 },
  text:  { fontFamily: FontFamily.bold, fontSize: 12, color: "#fff", letterSpacing: 0.3 },
});
