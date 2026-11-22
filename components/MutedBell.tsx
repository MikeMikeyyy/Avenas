// The muted bell: beside the name of a person or group whose notifications are
// muted (user request, 2026-11-22; utils/notificationMutes.ts), where a
// favourite's star shows. Display only: muting is in their page's ⋯ menu, a
// group member's sheet, or the bell on your trainer's card.

import { Ionicons } from "@expo/vector-icons";
import type { StyleProp, TextStyle } from "react-native";

import { APP_DARK, APP_LIGHT } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";

type Props = {
  /** Glyph size: the star's beside it (15 in rows, 16 to 18 in headers). */
  size?: number;
  style?: StyleProp<TextStyle>;
};

export default function MutedBell({ size = 16, style }: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <Ionicons
      name="notifications-off"
      size={size}
      color={t.ts}
      style={style}
      accessible
      accessibilityLabel="Notifications muted"
    />
  );
}
