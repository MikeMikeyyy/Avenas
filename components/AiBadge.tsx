import React, { type ComponentType } from "react";
import { View, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ICON_GRADIENT, ON_FILL } from "../constants/theme";
import { haloGlow } from "../constants/buttons";
import { useBadgeLook } from "./AiBadgeTrial";

/** TRIAL (components/AiBadgeTrial): a soft white shine from the top. */
const SHEEN = ["rgba(255, 255, 255, 0.45)", "rgba(255, 255, 255, 0)"] as const;
const SHEEN_ALONG = { start: { x: 0.5, y: 0 }, end: { x: 0.5, y: 0.65 } };

// ─── The AI's badge ───────────────────────────────────────────────────────────
// One of the AI's marks (Insights' logo A, the Program Builder's logo B) on a
// small one of the app's icon: the icon's own green into blue, corner to
// corner, the mark white on it (user request, 2026-12-08, in place of the flat
// green). On the cards that open the AI's chats (AiEntryCard), at the top of a
// chat (ai/AiChatScreen) and in onboarding's picture of the Builder.
//
// The gradient is the badge. The view round it is only what glows, in the
// colour halfway along the gradient, which is all that shows of it. Light has
// brighter colours and a lighter glow than dark (iconGradient, constants/
// theme.ts): the icon's own numbers looked dark and dull on a white card.

interface Props {
  Mark: ComponentType<{ size?: number; color?: string }>;
  /** The badge's side, in points. */
  size: number;
  /** Its corners. */
  radius: number;
  /** The mark's side. */
  markSize: number;
  isDark: boolean;
  /** The glow round it at full strength (each theme takes its own share of it), and how far it spreads. */
  glow?: number;
  glowRadius?: number;
}

export default function AiBadge({ Mark, size, radius, markSize, isDark, glow = 0.7, glowRadius = 6 }: Props) {
  const gradient = useBadgeLook(isDark);
  return (
    <View
      style={[
        { borderRadius: radius, backgroundColor: gradient.glow },
        haloGlow(gradient.glow, glow * gradient.glowShare, glowRadius, isDark),
      ]}
    >
      <LinearGradient
        colors={gradient.colors}
        start={ICON_GRADIENT.start}
        end={ICON_GRADIENT.end}
        style={[styles.badge, { width: size, height: size, borderRadius: radius }]}
      >
        {gradient.sheen ? <LinearGradient pointerEvents="none" colors={SHEEN} start={SHEEN_ALONG.start} end={SHEEN_ALONG.end} style={[StyleSheet.absoluteFill, { borderRadius: radius }]} /> : null}
        <Mark size={markSize} color={ON_FILL} />
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: "center", justifyContent: "center" },
});
