// A circular avatar that shows a profile photo when one is set, falling back to
// initials (or a person glyph) on a pale circle in the person's own colour:
// picked from their id (`colorKey`, constants/theme.ts avatarColors), so they
// look the same on every page and a list of people isn't all green (user
// request, 2026-10-28). Used across the trainer hub roster. Your own photo is
// drawn where it's shown: the neumorphic avatars on profile and settings keep
// their bespoke shadow wrappers, and Home's is the circle on its glass pill
// (components/StreakProfilePill.tsx). This is for the simpler tinted-circle
// case. A page of its own colours, where the person's pale tint is lost (a
// shared workout's story, always dark), hands it the circle's own (`colors`).

import { View, Text, StyleSheet, type StyleProp, type ViewStyle, type TextStyle } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { avatarColors } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { SUPABASE_URL } from "../lib/supabase";
import { isShowablePhoto } from "../utils/photoLinks";

export default function Avatar({
  uri,
  initials,
  size,
  colorKey,
  colors,
  textStyle,
  style,
}: {
  uri?: string | null;
  initials?: string;
  size: number;
  /** Whose circle it is, their user id: it picks their colour. */
  colorKey?: string;
  /** Without a photo, the circle's fill, its initials' colour and a hairline
   *  round it, in place of the person's own: for a page of its own colours. */
  colors?: { bg: string; ink: string; edge?: string };
  /** The initials' font and size. Their colour is the person's own. */
  textStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark } = useTheme();
  const own = avatarColors(colorKey, isDark);
  const { bg, ink } = colors ?? own;
  const photo = isShowablePhoto(uri, SUPABASE_URL);
  const radius = size / 2;
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: radius, backgroundColor: bg },
        !photo && colors?.edge ? { borderWidth: 1, borderColor: colors.edge } : null,
        styles.center,
        style,
      ]}
    >
      {/* Only from this project's storage or this phone (utils/photoLinks.ts). */}
      {photo ? (
        <ExpoImage
          source={{ uri }}
          style={{ width: size, height: size, borderRadius: radius }}
          contentFit="cover"
          transition={150}
        />
      ) : initials ? (
        <Text style={[textStyle, { color: ink }]}>{initials}</Text>
      ) : (
        <Ionicons name="person" size={size * 0.5} color={ink} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
