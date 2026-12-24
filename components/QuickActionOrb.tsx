// components/QuickActionOrb.tsx
//
// The round button on each of Home's three quick actions (New Program, My
// Programs, View Journal; app/(tabs)/home.tsx), in the action's pastel
// (constants/theme.ts ORB_PASTELS), the icon in its deep tone.
//
// On iOS 26 and later it's Liquid Glass, as the app's other coloured buttons
// are: the pastel laid behind clear glass, as a chat's send button lays its
// colours, iOS drawing its own edge and shine, with the bubble's glow round it
// at two thirds of its strength (ORB_GLASS_GLOW; user pick B1, 2026-12-23,
// from glass with no glow, the bubble's own glow and three softer ones tried
// on the phone). Below iOS 26 it's the bubble it always was, its white rim on
// light and its glow (user request: "i want the glass version to be only for
// iphones that have the update for glass. others will use what we currently
// have").

import type { ReactElement } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

import BounceButton from "./BounceButton";
import GlassButton, { GLASS } from "./GlassButton";
import { ORB_GLASS_GLOW, ORB_PASTELS, ORB_PASTEL_EDGE, ORB_PASTEL_GLOW } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";

/** Across, pt. */
const ORB = 56;

export default function QuickActionOrb({ grad, onPress, renderIcon, accessibilityLabel }: {
  grad: keyof typeof ORB_PASTELS;
  onPress: () => void;
  /** The icon, drawn in the colour it's handed. */
  renderIcon: (color: string) => ReactElement;
  accessibilityLabel: string;
}) {
  const { isDark } = useTheme();
  // Dark's bubbles have more of the colour in them than light's, no rim and a
  // fainter glow (constants/theme.ts ORB_PASTELS).
  const mode = isDark ? "dark" : "light";
  const pastel = ORB_PASTELS[grad];
  const bubble = pastel[mode];
  // The glow's View is filled solid with the bubble's own light end, so iOS
  // draws the glow from the circle's outline at full strength; only its edge
  // shows past the colours over it.
  const glow = [styles.glow, {
    backgroundColor: bubble.colors[0],
    shadowColor: pastel.glow,
    shadowOpacity: (GLASS ? ORB_GLASS_GLOW : ORB_PASTEL_GLOW)[mode],
  }];

  if (GLASS) {
    return (
      <View style={glow}>
        <GlassButton colors={bubble.colors} size={ORB} onPress={onPress} accessibilityLabel={accessibilityLabel}>
          {renderIcon(bubble.ink)}
        </GlassButton>
      </View>
    );
  }

  return (
    <BounceButton onPress={onPress} accessibilityLabel={accessibilityLabel} accessibilityRole="button">
      <View style={glow}>
        <LinearGradient
          colors={bubble.colors}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={[styles.bubble, { borderColor: ORB_PASTEL_EDGE[mode] }]}
        >
          {renderIcon(bubble.ink)}
        </LinearGradient>
      </View>
    </BounceButton>
  );
}

const styles = StyleSheet.create({
  // The glow is small and soft (user request, 2026-11-05: round the pastel
  // orbs the usual one read too big), the same size in both themes and on
  // glass; how strong it is, is the theme's (ORB_PASTEL_GLOW, ORB_GLASS_GLOW;
  // dark had a bigger one, 10pt and 5pt down, till 2026-12-08).
  glow: { width: ORB, height: ORB, borderRadius: ORB / 2, shadowOffset: { width: 0, height: 3 }, shadowRadius: 6 },
  bubble: { width: ORB, height: ORB, borderRadius: ORB / 2, alignItems: "center", justifyContent: "center", borderWidth: 1 },
});
