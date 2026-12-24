// The green section a logged session's times stand in, with their tick: the
// Workout tab's once today's is done ("Logged · 6:02 pm – 7:15 pm"), and on a
// workout's page in the Journal, as it's put in and after, with how long it took
// beside them (under them where there's no room) and Edit Time at its right (components/SessionHeader.tsx; user
// request, 2026-12-20: "I want the journal logged time to look like the workout
// day which is a green section").
//
// As it comes and goes its colour and its words fade each by itself, never the
// section as a whole: the button in it is glass (components/GlassButton.tsx).

import { useEffect, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "./Touchables";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { REVEAL_FADE_MS } from "./ExpandReveal";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, loggedColors } from "../constants/theme";

export default function LoggedSection({ title, sub, shown = true, onPress, children, isDark }: {
  title: string;
  /** After it on its line, quieter (how long the session took); under it
   *  where the two don't fit. */
  sub?: string | null;
  /** False while what it's in shuts. */
  shown?: boolean;
  /** A tap anywhere on it. Left out, it takes none. */
  onPress?: () => void;
  /** Its button, at the right. */
  children?: ReactNode;
  isDark: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { fill, edge } = loggedColors(isDark);

  const there = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    there.set(withTiming(shown ? 1 : 0, { duration: REVEAL_FADE_MS }));
  }, [shown, there]);
  const fillStyle = useAnimatedStyle(() => ({ opacity: there.get() }));
  const wordsStyle = useAnimatedStyle(() => ({ opacity: there.get() }));

  return (
    // Not a button to VoiceOver, which has the one in it.
    <Pressable
      style={styles.section}
      accessible={false}
      disabled={!onPress}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress?.();
      }}
    >
      <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fill, { backgroundColor: fill, borderColor: edge }, fillStyle]} />
      <Reanimated.View style={[styles.words, wordsStyle]}>
        <Ionicons name="checkmark-circle" size={16} color={ACCT} />
        <View style={styles.lines}>
          <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
          {sub ? <Text style={[styles.sub, { color: t.ts }]}>{sub}</Text> : null}
        </View>
      </Reanimated.View>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 14 and 10 in from its 1pt edge, which is drawn behind it.
  section: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 15, paddingVertical: 11 },
  fill: { borderRadius: 14, borderWidth: 1 },
  words: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  // How long it took on the times' line, after them (user request, 2026-12-23:
  // the section was a line taller than it needed); on a second line under them
  // only where the two don't fit beside its button. Its width is what the
  // button leaves, so the wrap is decided by that room alone.
  lines: { flexShrink: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 10, rowGap: 2 },
  title: { fontFamily: FontFamily.semibold, fontSize: 14 },
  sub: { fontFamily: FontFamily.regular, fontSize: 13 },
});
