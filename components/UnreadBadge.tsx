// Small red pill showing a count of unread items (messages). Renders nothing at
// 0 so callers can drop it in unconditionally. Caps the display at "9+" so a big
// backlog never blows out the layout. Pass `style` to position it (e.g. absolute
// over a button corner).

import { View, Text, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { DANGER_BRIGHT, FontFamily } from "../constants/theme";
import { haloGlow } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";

/** `row`: standing in a list's row (a group's, on both Trainer tabs), not on a
 *  button's corner: bigger, so a "9+" reads at a glance, and a softer glow, so
 *  it doesn't bleed over the row (user request, 2026-12-23). */
export default function UnreadBadge({ count, size = "corner", style }: {
  count: number;
  size?: "corner" | "row";
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark } = useTheme();
  if (count <= 0) return null;
  const label = count > 9 ? "9+" : String(count);
  const row = size === "row";
  return (
    <View
      style={[styles.badge, row && [styles.rowBadge, haloGlow(DANGER_BRIGHT, 0.3, 3, isDark)], style]}
      accessibilityRole="text"
      accessibilityLabel={`${count} unread`}
    >
      <Text style={row ? styles.rowText : styles.text} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // The app's red, glowing: the same DANGER_BRIGHT fill and centred halo the
  // red buttons wear (Remove, Delete), so an unread count reads as part of that
  // family instead of a flat dot pasted on. A halo rather than pillGlow's
  // downward drop — on something this small a drop shadow looks like it's
  // floating off the button it belongs to; an even glow keeps it pinned there.
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: DANGER_BRIGHT,
    ...haloGlow(DANGER_BRIGHT),
    alignItems: "center",
    justifyContent: "center",
  },
  text: { color: "#fff", fontFamily: FontFamily.bold, fontSize: 11, lineHeight: 14 },
  rowBadge: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7 },
  // Its own line, no lineHeight: one under the font's own (13pt Nunito's is
  // 17.7) has iOS cut the line and the number sat off the middle (user
  // report, 2026-12-23). Flexbox centres the whole line; Nunito's digits sit
  // 0.3pt above its middle (ascender 1011, descender 353, cap height 705 per
  // 1000: (1011 - 705 / 2 - (1011 + 353) / 2) * 13 / 1000), so they come down
  // that much.
  rowText: { color: "#fff", fontFamily: FontFamily.bold, fontSize: 13, textAlign: "center", includeFontPadding: false, transform: [{ translateY: 0.3 }] },
});
