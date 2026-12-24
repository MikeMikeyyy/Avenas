// The glass pill at Home's top right: your streak, and you. Two buttons in one
// glass, as Bevel's is (user request, 2026-12-08: "Make our profile icon on
// the home page a glass button instead of white circle ... There should be 2
// buttons in the 1 glass icon as bevel do"): the flame and its count on the
// left open the streak page, the circle on the right opens Settings. It took
// the place of a white circle for the profile, with the flame and count
// standing bare on the page beside it.
//
// The circle is your photo, or your initials on a very faint grey
// (constants/theme.ts selfCircle; the user's pick of three tried on the pill
// on the phone, in each theme), where Bevel's is a
// pastel blue. It's what's on the glass, as an icon is, never a layer of the
// glass's own: the rule against painting over glass
// (components/GlassButton.tsx) is about a rim, a shade or a shadow drawn to
// change how the glass itself looks.
//
// One glass with a Pressable each inside it, rather than a GlassButton each
// (two glasses side by side) or one GlassButton (one button). The glass is
// interactive, so iOS swells and lights it under a finger on either half, as
// it does a GlassButton. Below iOS 26 it's the solid control, and the half
// pressed fades what's on it instead. Each half is the pill's full height and
// at least 44 wide.
//
// It has no width of its own: a longer streak widens it. Place it by its top
// and right, never a `left` or a width, so it grows to the left and the circle
// stays where it is.

import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "./Touchables";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import FlameIcon from "./FlameIcon";
import { GLASS, GlassSurface } from "./GlassButton";
import { PILL_SHADOW } from "../constants/buttons";
import { APP_DARK, APP_LIGHT, FontFamily, selfCircle } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";

/** The pill's height: the user's pick, of 46, 44, 42 and 40 tried on it on the
 *  phone ("size 42 is great"). It began at 48, the height of the white circle
 *  it took the place of (user request the same day: "make this glass button
 *  card a little thinner in height", then "just make the button smaller").
 *  Home centres it on its logo. */
export const STREAK_PROFILE_PILL_H = 42;
/** The glass showing round your circle, the same above, below and to its
 *  right. What the pill lost in height it lost here (it was 5) and from the
 *  circle (it was 38); the flame and the count are as they were. */
const EDGE = 4;
/** Your circle on it. */
const SELF_CIRCLE_SIZE = STREAK_PROFILE_PILL_H - EDGE * 2;
/** The right half's padding on the circle's left: with the circle and `EDGE`
 *  it makes that half 44 wide. */
const PROFILE_LEAD = 6;
/** FlameIcon's `size`: a flame about 28 tall and 18 wide. It was 36 standing
 *  bare on the page, and is a little smaller for being inside something. */
const FLAME = 32;

export default function StreakProfilePill({
  streakDays, flameColor, initials, photoUri, onStreak, onProfile, style,
}: {
  streakDays: number;
  /** The flame's colour: the streak's tier, or the one picked at the top tier. */
  flameColor: string;
  /** Your initials, "" before there's a name (a person's outline then). */
  initials: string;
  /** Your photo, in the grey circle's place. */
  photoUri?: string;
  onStreak: () => void;
  onProfile: () => void;
  /** Where it sits: absolute, by its top and right. */
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const tap = (go: () => void) => () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    go();
  };

  return (
    <View style={style}>
      <GlassSurface interactive style={styles.pill} solidStyle={PILL_SHADOW}>
        <Pressable
          onPress={tap(onStreak)}
          style={({ pressed }) => [styles.streak, !GLASS && pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Streak, ${streakDays} ${streakDays === 1 ? "day" : "days"}`}
        >
          <View style={styles.flame}>
            <FlameIcon size={FLAME} color={flameColor} />
          </View>
          {/* Held to the pill's height at the largest text sizes. */}
          <Text style={[styles.count, { color: t.tp }]} maxFontSizeMultiplier={1.3}>{streakDays}</Text>
        </Pressable>
        <Pressable
          onPress={tap(onProfile)}
          style={({ pressed }) => [styles.profile, !GLASS && pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Settings"
        >
          <View style={[styles.circle, { backgroundColor: selfCircle(isDark) }]}>
            {photoUri ? (
              <ExpoImage source={{ uri: photoUri }} style={styles.photo} contentFit="cover" transition={150} />
            ) : initials ? (
              // The circle doesn't grow, so nor do the letters in it.
              <Text style={[styles.initials, { color: t.ts }]} allowFontScaling={false}>{initials}</Text>
            ) : (
              <Ionicons name="person" size={16} color={t.ts} />
            )}
          </View>
        </Pressable>
      </GlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  // Shape and the row inside only: the surface (glass, or the solid control)
  // is GlassSurface's. Never a clip, so iOS's swell under a finger shows whole.
  pill: { flexDirection: "row", alignItems: "center", height: STREAK_PROFILE_PILL_H, borderRadius: STREAK_PROFILE_PILL_H / 2 },
  // The left half, to the pill's edge, top and bottom.
  streak: { height: STREAK_PROFILE_PILL_H, flexDirection: "row", alignItems: "center", gap: 7, paddingLeft: 15, paddingRight: 6 },
  // 2 up, as it stood beside the count on the page before the pill: a flame's
  // weight is in its round foot, so centred by its box it reads low beside
  // digits. Kept as it was set there, by eye, and it stays: the user asked for
  // it "a tiny tiny bit" lower on the pill and took that back in the next
  // message ("actually no it doesnt need to move the flame icon"). A
  // transform, so the row's height doesn't change with it.
  flame: { transform: [{ translateY: -2 }] },
  // Needs no nudge: Nunito's digits are centred to within half a point of
  // their text box at this size (its capitals too, for the initials), measured
  // from the font file.
  count: { fontFamily: FontFamily.semibold, fontSize: 17 },
  // The right half, the circle `EDGE` in from the pill's end.
  profile: { height: STREAK_PROFILE_PILL_H, justifyContent: "center", paddingLeft: PROFILE_LEAD, paddingRight: EDGE },
  // Clipped round for the photo. It's on the glass, not the glass.
  circle: { width: SELF_CIRCLE_SIZE, height: SELF_CIRCLE_SIZE, borderRadius: SELF_CIRCLE_SIZE / 2, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  photo: { width: SELF_CIRCLE_SIZE, height: SELF_CIRCLE_SIZE, borderRadius: SELF_CIRCLE_SIZE / 2 },
  // Two wide capitals (WW) still fit across the circle at this size.
  initials: { fontFamily: FontFamily.bold, fontSize: 12 },
  // Below iOS 26: what's on the half pressed fades, never the surface.
  pressed: { opacity: 0.55 },
});
