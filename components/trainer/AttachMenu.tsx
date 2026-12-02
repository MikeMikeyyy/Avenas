// What the + beside a chat's text box opens (user request, 2026-12-02): a
// small menu over the composer's right end, one row per thing to send (Send a
// Program or Send for Review, as the chat allows: the screen's to offer), the
// keyboard put away first. A tap on a row closes it and does that; a tap
// anywhere off it just closes it.
//
// Drawn over the thread inside the screen, never a Modal: each chat already
// has its one (SimpleSheet), where what a row opens then happens. Glass on
// iOS 26 (SheetGlass), the raised solid fill below it, growing in from the +
// and never fading (glass draws wrongly under a fading parent).

import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Reanimated, { Easing, Keyframe } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

import { GLASS } from "../GlassButton";
import { SheetGlass } from "../SheetChrome";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { PILL_SHADOW } from "../../constants/buttons";
import { useTheme } from "../../contexts/ThemeContext";

/** One thing the + offers. */
export type AttachOption = {
  key: string;
  label: string;
  icon: (color: string) => ReactNode;
  onPress: () => void;
};

const RADIUS = 22;
const ROW_H = 50;

const GROW = new Keyframe({
  0: { transform: [{ scale: 0.85 }] },
  100: { transform: [{ scale: 1 }], easing: Easing.out(Easing.cubic) },
}).duration(200);

export default function AttachMenu({ options, bottom, right, onClose }: {
  options: AttachOption[];
  /** Its foot's distance from the foot of the view it's drawn in: just over
   *  the composer. */
  bottom: number;
  /** Its right edge's: the composer's. */
  right: number;
  onClose: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <Reanimated.View entering={GROW} style={[styles.menu, { bottom, right }, GLASS ? null : [styles.solid, { backgroundColor: t.nav }]]}>
        <SheetGlass radius={RADIUS} />
        {options.map(o => (
          <Pressable
            key={o.key}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onClose();
              o.onPress();
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.div }]}
            accessibilityRole="button"
            accessibilityLabel={o.label}
          >
            <View style={styles.icon}>{o.icon(t.tp)}</View>
            <Text style={[styles.label, { color: t.tp }]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        ))}
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  menu:   { position: "absolute", minWidth: 230, paddingVertical: 6, borderRadius: RADIUS },
  // Below iOS 26 (no glass): the raised fill.
  solid:  { ...PILL_SHADOW, shadowOpacity: 0.18, shadowRadius: 12 },
  row:    { flexDirection: "row", alignItems: "center", gap: 14, height: ROW_H, paddingHorizontal: 16, marginHorizontal: 6, borderRadius: 14 },
  icon:   { width: 24, alignItems: "center" },
  label:  { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 16 },
});
