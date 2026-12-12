// The round mark at the start of a tour pop-up: one of Home's pastel bubbles
// (constants/theme.ts TOUR_ORBS) with the app's own icon for the part of the
// app it's about.

import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";

import DrawnIcon from "../DrawnIcon";
import DumbbellIcon from "../DumbbellIcon";
import ChatIcon from "../icons/ChatIcon";
import InsightsMark from "../icons/InsightsMark";
import ProgramsIcon from "../icons/ProgramsIcon";
import SendIcon from "../icons/SendIcon";
import { CompareMark } from "../progress/CompareButton";
import type { TourIcon, TourTone } from "../../constants/appTour";
import { HOME_ICON, PROGRESS_ICON, USERS_ICON } from "../../constants/tabIcons";
import { ORB_PASTEL_EDGE, ORB_PASTEL_GLOW, TOUR_ORBS } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";

/** The Journal's book, as Home's View Journal button draws it. */
export function BookIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M9 7h6M9 11h4" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}

const ICONS: Record<TourIcon, (color: string) => ReactNode> = {
  home: c => <DrawnIcon drawing={HOME_ICON} size={22} color={c} />,
  list: c => <ProgramsIcon size={24} color={c} />,
  insights: c => <InsightsMark size={24} color={c} />,
  dumbbell: c => <DumbbellIcon size={25} color={c} />,
  chart: c => <DrawnIcon drawing={PROGRESS_ICON} size={22} color={c} />,
  compare: c => <CompareMark ink={c} />,
  book: c => <BookIcon size={22} color={c} />,
  users: c => <DrawnIcon drawing={USERS_ICON} size={22} color={c} />,
  bulb: c => <Ionicons name="bulb" size={22} color={c} />,
  send: c => <SendIcon size={22} color={c} />,
  chat: c => <ChatIcon size={22} color={c} />,
};

export default function TourOrb({ tone, icon }: { tone: TourTone; icon: TourIcon }) {
  const { isDark } = useTheme();
  const mode = isDark ? "dark" : "light";
  const orb = TOUR_ORBS[tone];
  return (
    // Filled with the bubble's own light end, so its glow is drawn from the
    // circle's outline (as Home's orbs are, app/(tabs)/home.tsx).
    <View style={[styles.round, styles.glow, { backgroundColor: orb[mode].colors[0], shadowColor: orb.glow, shadowOpacity: ORB_PASTEL_GLOW[mode] }]}>
      <LinearGradient
        colors={orb[mode].colors}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[styles.round, styles.orb, { borderColor: ORB_PASTEL_EDGE[mode] }]}
      >
        {ICONS[icon](orb[mode].ink)}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  round: { width: 44, height: 44, borderRadius: 22 },
  glow: { shadowOffset: { width: 0, height: 3 }, shadowRadius: 6 },
  orb:  { alignItems: "center", justifyContent: "center", borderWidth: 1 },
});
