import { useEffect } from "react";
import { View, Text, StyleSheet } from "react-native";
import Reanimated, {
  useSharedValue, useAnimatedStyle, withTiming, interpolate, Extrapolation, Easing,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop, Text as SvgText } from "react-native-svg";
import { Image } from "expo-image";

import NeuCard from "../../NeuCard";
import FlameIcon from "../../FlameIcon";
import SegmentedControl from "../../SegmentedControl";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, NEU_BG, NEU_BG_DARK, accentTextColor } from "../../../constants/theme";
import { STREAK_TIERS } from "../../../constants/streakTiers";
import { TROPHY_ICON } from "../../../constants/icons";
import { useMockupWidth } from "./mockupWidth";

// A lift's chart as Progress draws it (the Strength tab: a line with a dot a
// session), its newest record called out with the trophy, and the streak card
// under it: the streak had a page of its own before (user picks, 2026-11-27,
// the Onboarding Redesign canvas). When the page comes up the line draws
// across, the record pops, and the week's days come in. Non-interactive; the
// numbers are an example.
const VALUES = [80, 82.5, 85, 85, 90, 92.5, 95, 100];
const LOW = 75;
const HIGH = 105;
const GRID = [80, 90, 100];
const PLOT_H = 152;
/** The plot's room: the y labels on the left, the dots' top and bottom. */
const LEFT = 30;
const RIGHT = 10;
const TOP = 10;
const BOTTOM = 130;
const WEEK = ["M", "T", "W", "T", "F", "S", "S"];
const DAYS_DONE = 5;
const FLAME = STREAK_TIERS[0].color;
const NOOP = () => {};

interface MockupProps {
  dark: boolean;
  active: boolean;
}

function WeekDot({ progress, i, label, dark }: { progress: SharedValue<number>; i: number; label: string; dark: boolean }) {
  const t = dark ? APP_DARK : APP_LIGHT;
  const done = i < DAYS_DONE;
  const at = 0.45 + i * 0.07;
  const style = useAnimatedStyle(() => {
    if (!done) return {};
    const c = interpolate(progress.get(), [at, at + 0.12], [0, 1], Extrapolation.CLAMP);
    return { opacity: 0.4 + c * 0.6, transform: [{ scale: 0.5 + c * 0.5 }] };
  });
  return (
    <View style={styles.weekCol}>
      <Reanimated.View style={[styles.weekDot, { backgroundColor: done ? FLAME : t.div }, style]} />
      <Text style={[styles.weekLabel, { color: t.ts }]}>{label}</Text>
    </View>
  );
}

export default function ProgressMockup({ dark, active }: MockupProps) {
  const t = dark ? APP_DARK : APP_LIGHT;
  const w = useMockupWidth();
  const plotW = w - 24;
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(active ? withTiming(1, { duration: 1400, easing: Easing.out(Easing.cubic) }) : 0);
  }, [active, progress]);

  const x = (i: number) => LEFT + (i * (plotW - LEFT - RIGHT)) / (VALUES.length - 1);
  const y = (v: number) => BOTTOM - ((v - LOW) / (HIGH - LOW)) * (BOTTOM - TOP);
  const line = VALUES.map((v, i) => `${i === 0 ? "M" : "L"}${x(i)} ${y(v)}`).join(" ");
  const area = `${line} L${x(VALUES.length - 1)} ${BOTTOM + 4} L${x(0)} ${BOTTOM + 4} Z`;
  const last = VALUES.length - 1;

  // The line draws across: what's drawn is uncovered left to right.
  const revealStyle = useAnimatedStyle(() => ({
    width: interpolate(progress.get(), [0, 0.75], [0, plotW], Extrapolation.CLAMP),
  }));
  const recordStyle = useAnimatedStyle(() => {
    const c = interpolate(progress.get(), [0.75, 0.95], [0, 1], Extrapolation.CLAMP);
    return { opacity: c, transform: [{ scale: 0.8 + c * 0.2 }] };
  });

  const card = dark ? NEU_BG_DARK : NEU_BG;

  return (
    <View style={[styles.wrap, { width: w }]}>
      <NeuCard dark={dark} radius={22} style={styles.card}>
        <View style={styles.chartInner}>
          <View style={styles.chartHead}>
            <Text style={[styles.exName, { color: t.tp }]} numberOfLines={1}>Barbell Bench Press</Text>
            <View style={styles.best}>
              <Image source={TROPHY_ICON} style={styles.bestTrophy} contentFit="contain" />
              <Text style={[styles.bestText, { color: accentTextColor(dark) }]}>Best 100 kg</Text>
            </View>
          </View>
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <SegmentedControl
              options={[{ key: "strength", label: "Strength" }, { key: "sets", label: "Sets" }, { key: "volume", label: "Volume" }]}
              value="strength"
              onChange={NOOP}
            />
          </View>

          <View style={{ width: plotW, height: PLOT_H }} accessible accessibilityLabel="Bench Press, up from 80 kg to 100 kg over eight sessions">
            {/* The grid and its numbers, still. */}
            <Svg width={plotW} height={PLOT_H} style={StyleSheet.absoluteFill}>
              {GRID.map(v => (
                <Path key={v} d={`M${LEFT} ${y(v)} H${plotW - 4}`} stroke={t.div} strokeWidth={1} strokeDasharray="3 4" />
              ))}
              {GRID.map(v => (
                <SvgText key={`l${v}`} x={0} y={y(v) + 4} fontSize={10} fontFamily={FontFamily.semibold} fill={t.ts}>{v}</SvgText>
              ))}
              {VALUES.map((_, i) => (
                <SvgText key={`s${i}`} x={x(i)} y={PLOT_H - 2} fontSize={10} fontFamily={FontFamily.semibold} fill={t.ts} textAnchor="middle">{i + 1}</SvgText>
              ))}
            </Svg>
            {/* The line, uncovered as it draws. */}
            <Reanimated.View style={[styles.reveal, revealStyle]}>
              <Svg width={plotW} height={PLOT_H}>
                <Defs>
                  <SvgGradient id="onboarding-progress-area" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={ACCT} stopOpacity={0.22} />
                    <Stop offset="1" stopColor={ACCT} stopOpacity={0} />
                  </SvgGradient>
                </Defs>
                <Path d={area} fill="url(#onboarding-progress-area)" />
                <Path d={line} fill="none" stroke={ACCT} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
                {VALUES.slice(0, last).map((v, i) => (
                  <Circle key={i} cx={x(i)} cy={y(v)} r={4.5} fill={card} stroke={ACCT} strokeWidth={2.5} />
                ))}
                <Circle cx={x(last)} cy={y(VALUES[last])} r={6} fill={ACCT} />
              </Svg>
            </Reanimated.View>
            {/* The record, called out over its dot. */}
            <Reanimated.View style={[styles.record, { backgroundColor: t.tp }, recordStyle]}>
              <Image source={TROPHY_ICON} style={styles.recordTrophy} contentFit="contain" />
              <Text style={[styles.recordText, { color: t.bg }]}>100 kg × 8</Text>
            </Reanimated.View>
          </View>
        </View>
      </NeuCard>

      <NeuCard dark={dark} radius={22} style={styles.card}>
        <View style={styles.streakInner}>
          <FlameIcon size={44} color={FLAME} animated={active} />
          <View style={styles.streakText}>
            <Text style={[styles.streakCount, { color: t.tp }]}>12</Text>
            <Text style={[styles.streakLabel, { color: t.ts }]}>day streak</Text>
          </View>
          <View style={styles.week}>
            {WEEK.map((label, i) => <WeekDot key={i} progress={progress} i={i} label={label} dark={dark} />)}
          </View>
        </View>
      </NeuCard>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap:         { gap: 12 },
  card:         { borderRadius: 22 },
  chartInner:   { paddingVertical: 14, paddingHorizontal: 12, gap: 12 },
  chartHead:    { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 },
  exName:       { flex: 1, fontFamily: FontFamily.bold, fontSize: 17 },
  best:         { flexDirection: "row", alignItems: "center", gap: 4 },
  bestTrophy:   { width: 15, height: 15 },
  bestText:     { fontFamily: FontFamily.bold, fontSize: 13 },
  reveal:       { position: "absolute", left: 0, top: 0, height: PLOT_H, overflow: "hidden" },
  // Over the newest dot: its right edge on the plot's, above the dot.
  record:       { position: "absolute", right: 0, top: 0, height: 24, borderRadius: 12, paddingLeft: 6, paddingRight: 8, flexDirection: "row", alignItems: "center", gap: 4 },
  recordTrophy: { width: 14, height: 14 },
  recordText:   { fontFamily: FontFamily.bold, fontSize: 12 },
  streakInner:  { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  streakText:   { flex: 1 },
  streakCount:  { fontFamily: FontFamily.bold, fontSize: 20, lineHeight: 22 },
  streakLabel:  { fontFamily: FontFamily.semibold, fontSize: 13 },
  // The days a little apart, so the week fills more of the row and leaves
  // less of a gap after "day streak" (user requests, 2026-11-27: 6 left too
  // wide a gap; spread right across, they sat too far apart).
  week:         { flexDirection: "row", gap: 12 },
  weekCol:      { alignItems: "center", gap: 3 },
  weekDot:      { width: 14, height: 14, borderRadius: 7 },
  weekLabel:    { fontFamily: FontFamily.semibold, fontSize: 10 },
});
