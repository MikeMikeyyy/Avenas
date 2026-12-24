// components/DayTypeToggle.tsx
//
// A cycle day's Training / Rest pill in the builder (app/new-program.tsx's
// Cycle Pattern): a tap switches the day. On iOS 26 it's glass (user request
// and pick B, "mint glass", of three tried on the phone, 2026-12-23: "the
// training to rest day, make that glass"): Training a soft mint behind clear
// glass, as Home's orbs lay their pastel, its icon and words green; Rest the
// grey it always was, behind the same glass. It glides from one to the other,
// and it's one width, Training's, so nothing beside it moves as it's tapped.
// Not picked: the green buttons' green to light blue with white words (A), and
// both grey with only Training's ink green (C). Below iOS 26 it's the solid
// pill it was.
//
// Its row comes and goes by fading (components/CollapsibleCard.tsx), which
// glass can't be under: the glass dissolves as the row is taken away, and on
// the day just added it waits till the row is open. A picture of it, in
// something that fades (the builder's first-time tip, the tour), is
// `DayTypePicture`, or `DayMint` under a pill of its own.

import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

import { CARD_FADE_MS, CARD_GROW_MS } from "./CollapsibleCard";
import DumbbellIcon from "./DumbbellIcon";
import GlassButton, { GLASS, GlassWaits } from "./GlassButton";
import { TouchableOpacity } from "./Touchables";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL, accentTextColor } from "../constants/theme";
import { glowOpacity } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";

/** Its height: as tall as the solid pill, 6pt above and below its words. */
const H = 28;
/** The solid pill's corners. */
const SOLID_RADIUS = 20;
/** How long it takes to go from Training to Rest or back. */
const GLIDE_MS = 200;
/** Training's mint, light to deeper (hex alpha of the app's green, over the
 *  grey under it). */
const MINT = { light: ["4D", "85"], dark: ["40", "73"] } as const;

function mintColors(isDark: boolean): readonly [string, string] {
  const m = MINT[isDark ? "dark" : "light"];
  return [`${ACCT}${m[0]}`, `${ACCT}${m[1]}`];
}

/** The solid pill's fill, below iOS 26. */
function solidFill(training: boolean, restFill: string, isDark: boolean): ViewStyle {
  return training ? {
    backgroundColor: ACCT,
    shadowColor: ACCT,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: glowOpacity(0.5, isDark),
    shadowRadius: 8,
  } : { backgroundColor: restFill };
}

export default function DayTypeToggle({ training, onPress, restFill, gone, arriving }: {
  training: boolean;
  onPress: () => void;
  /** Rest's fill: the cycle card's line colour, as it always was. */
  restFill: string;
  /** Its row is being taken away. */
  gone: boolean;
  /** Its row is the day just added, opening. */
  arriving: boolean;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const [glide] = useState(() => new Animated.Value(training ? 1 : 0));
  const [restShows] = useState(() => glide.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }));
  useEffect(() => {
    Animated.timing(glide, { toValue: training ? 1 : 0, duration: GLIDE_MS, useNativeDriver: true }).start();
  }, [training, glide]);
  const label = training ? "Training day, tap for a rest day" : "Rest day, tap for a training day";

  if (!GLASS) {
    return (
      <TouchableOpacity repeat
        onPress={onPress}
        style={[styles.solid, solidFill(training, restFill, isDark)]}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        {training
          ? <DumbbellIcon size={13} color={ON_FILL} />
          : <Ionicons name="moon-outline" size={13} color={t.ts} />}
        <Text style={[styles.label, { color: training ? ON_FILL : t.ts }]}>{training ? "Training" : "Rest"}</Text>
      </TouchableOpacity>
    );
  }

  const green = accentTextColor(isDark);
  return (
    <GlassWaits.Provider value={arriving ? CARD_GROW_MS : 0}>
      {/* Rest's grey, under the glass and under Training's mint. */}
      <View style={[styles.base, { backgroundColor: restFill }]}>
        <GlassButton
          repeat
          pill
          size={H}
          onPress={onPress}
          colors={mintColors(isDark)}
          fade={glide}
          shown={!gone}
          dissolve={CARD_FADE_MS}
          contentStyle={styles.content}
          accessibilityLabel={label}
        >
          <View>
            <Animated.View style={[styles.face, { opacity: glide }]}>
              <DumbbellIcon size={13} color={green} />
              <Text style={[styles.label, { color: green }]}>Training</Text>
            </Animated.View>
            <Animated.View style={[styles.face, styles.over, { opacity: restShows }]}>
              <Ionicons name="moon-outline" size={13} color={t.ts} />
              <Text style={[styles.label, { color: t.ts }]}>Rest</Text>
            </Animated.View>
          </View>
        </GlassButton>
      </View>
    </GlassWaits.Provider>
  );
}

/** Training's mint filling a pill, under what's on it: the glass's colours, in
 *  a picture of the pill that can't hold glass (the tour's). */
export function DayMint({ radius, style }: { radius: number; style?: StyleProp<ViewStyle> }) {
  const { isDark } = useTheme();
  return (
    <LinearGradient
      pointerEvents="none"
      colors={mintColors(isDark)}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }, style]}
    />
  );
}

/** A picture of the pill, untappable, for something that fades (the
 *  builder's first-time tip): its colours without the glass on iOS 26, the
 *  solid pill below. */
export function DayTypePicture({ training, restFill }: { training: boolean; restFill: string }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = !training ? t.ts : GLASS ? accentTextColor(isDark) : ON_FILL;
  return (
    <View style={[styles.solid, GLASS ? { backgroundColor: restFill } : solidFill(training, restFill, isDark)]}>
      {GLASS && training ? <DayMint radius={SOLID_RADIUS} /> : null}
      {training
        ? <DumbbellIcon size={13} color={ink} />
        : <Ionicons name="moon-outline" size={13} color={ink} />}
      <Text style={[styles.label, { color: ink }]}>{training ? "Training" : "Rest"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  solid: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: SOLID_RADIUS, paddingHorizontal: 10, paddingVertical: 6 },
  base: { borderRadius: H / 2 },
  content: { paddingHorizontal: 10 },
  face: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  // Rest over Training's place, centred in it.
  over: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  label: { fontFamily: FontFamily.semibold, fontSize: 12 },
});
