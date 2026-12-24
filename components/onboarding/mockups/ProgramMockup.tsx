import { useEffect } from "react";
import { View, Text, StyleSheet } from "react-native";
import Reanimated, {
  useSharedValue, useAnimatedStyle, withTiming, withRepeat, interpolate, Extrapolation, Easing,
  type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";

import NeuCard from "../../NeuCard";
import ExerciseImage from "../../ExerciseImage";
import BuilderMark from "../../icons/BuilderMark";
import AiBadge from "../../AiBadge";
import {
  ACCT, APP_DARK, APP_LIGHT, BTN_SLATE, FontFamily, NEU_BG, NEU_BG_DARK, ON_FILL, accentTextColor,
} from "../../../constants/theme";
import { CARD_BUTTON_BORDER, glowOpacity } from "../../../constants/buttons";
import { sentGradient } from "../../../constants/chat";
import { useMockupWidth } from "./mockupWidth";

// A program's week with today lit and today's workout lined up, and the
// Program Builder writing one from a sentence (user picks, 2026-11-27, the
// Onboarding Redesign canvas: "4 days a week, I want to get stronger"). When
// the page comes up the days done tick in, today's ring lights, and the
// Builder's card comes up under it, writing. Non-interactive.
const WEEK = [
  { day: "M", name: "Push", kind: "done", at: 0.1 },
  { day: "T", name: "Pull", kind: "done", at: 0.22 },
  { day: "W", name: "Legs", kind: "today", at: 0.36 },
  { day: "T", name: "Rest", kind: "rest", at: null },
  { day: "F", name: "Push", kind: "ahead", at: null },
  { day: "S", name: "Pull", kind: "ahead", at: null },
  { day: "S", name: "Rest", kind: "rest", at: null },
] as const;
const DAY = 30;
/** The chat bubble's round corners, as components/trainer/ChatBubble.tsx's. */
const BIG = 20;
const SMALL = 6;
/** The Start pill's room at each side of its word. */
const START_PAD = 14;

interface MockupProps {
  dark: boolean;
  active: boolean;
}

/** A day done or today, coming in at `at` of the page's progress. */
function popStyle(p: number, at: number | null) {
  "worklet";
  if (at === null) return {};
  const c = interpolate(p, [at, at + 0.1], [0, 1], Extrapolation.CLAMP);
  return { opacity: c, transform: [{ scale: 0.6 + c * 0.4 }] };
}

function Day({ progress, d, dark }: { progress: SharedValue<number>; d: (typeof WEEK)[number]; dark: boolean }) {
  const t = dark ? APP_DARK : APP_LIGHT;
  const style = useAnimatedStyle(() => popStyle(progress.get(), d.at));
  const today = d.kind === "today";
  return (
    <View style={styles.dayCol}>
      <Text style={[styles.dayLetter, { color: today ? accentTextColor(dark) : t.ts }, today && styles.bold]}>{d.day}</Text>
      <View style={styles.dayBox}>
        {d.kind === "rest" ? (
          <View style={[styles.day, { backgroundColor: t.quietCtrl }]}>
            <View style={[styles.restDash, { backgroundColor: t.ts }]} />
          </View>
        ) : d.kind === "ahead" ? (
          <View style={[styles.day, styles.dayAhead, { borderColor: t.div }]}>
            <Text style={[styles.dayInitial, { color: t.ts }]}>{d.name[0]}</Text>
          </View>
        ) : (
          <>
            {/* Waiting, until it comes in. */}
            <View style={[styles.day, styles.dayAhead, { borderColor: t.div }]} />
            <Reanimated.View
              style={[
                styles.day, styles.dayOver,
                d.kind === "done"
                  ? { backgroundColor: ACCT }
                  : [styles.dayToday, { borderColor: ACCT, backgroundColor: dark ? NEU_BG_DARK : NEU_BG, shadowColor: ACCT, shadowOpacity: glowOpacity(0.45, dark) }],
                style,
              ]}
            >
              {d.kind === "done"
                ? <Ionicons name="checkmark" size={15} color={ON_FILL} />
                : <Text style={[styles.dayInitial, styles.bold, { color: t.tp }]}>{d.name[0]}</Text>}
            </Reanimated.View>
          </>
        )}
      </View>
      <Text style={[styles.dayName, { color: today ? t.tp : t.ts }, today && styles.bold]}>{d.name}</Text>
    </View>
  );
}

function TypingDot({ phase, i, color }: { phase: SharedValue<number>; i: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const p = (phase.get() + 1 - i / 3) % 1;
    return { opacity: interpolate(p, [0, 0.25, 0.6, 1], [0.3, 1, 0.3, 0.3], Extrapolation.CLAMP) };
  });
  return <Reanimated.View style={[styles.typingDot, { backgroundColor: color }, style]} />;
}

export default function ProgramMockup({ dark, active }: MockupProps) {
  const t = dark ? APP_DARK : APP_LIGHT;
  const w = useMockupWidth();
  const progress = useSharedValue(0);
  const phase = useSharedValue(0);

  useEffect(() => {
    progress.set(active ? withTiming(1, { duration: 1600, easing: Easing.linear }) : 0);
    phase.set(active ? withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1, false) : 0);
  }, [active, progress, phase]);

  const builderStyle = useAnimatedStyle(() => {
    const c = interpolate(progress.get(), [0.5, 0.8], [0, 1], Extrapolation.CLAMP);
    return { opacity: c, transform: [{ translateY: (1 - c) * 14 }] };
  });

  const grad = sentGradient("green");

  return (
    <View style={[styles.wrap, { width: w }]}>
      <NeuCard dark={dark} radius={22} style={styles.card}>
        <View style={styles.programInner}>
          <View style={styles.programHead}>
            <Text style={[styles.programName, { color: t.tp }]}>Push Pull Legs</Text>
            <Text style={[styles.programWeek, { color: t.ts }]}>Week 3 of 8</Text>
          </View>
          <View style={styles.week}>
            {WEEK.map((d, i) => <Day key={i} progress={progress} d={d} dark={dark} />)}
          </View>
          <View style={[styles.divider, { backgroundColor: t.div }]} />
          <View style={styles.today}>
            <ExerciseImage
              exerciseId="barbell-back-squat"
              variant="thumb"
              size={40}
              radius={10}
              backgroundColor={t.div}
              fallbackColor={t.icon}
            />
            <View style={styles.todayText}>
              <Text style={[styles.todayTitle, { color: t.tp }]}>Today: Legs</Text>
              <Text style={[styles.todaySub, { color: t.ts }]}>Back Squat, then 4 more</Text>
            </View>
            {/* Home's Start Workout button, small: the slate with white words
                in both themes, and on dark a hairline round it (app/(tabs)/
                home.tsx StartPill), its padding a hairline less there so the
                pill stays its size. */}
            <View style={[styles.start, dark && { borderWidth: CARD_BUTTON_BORDER, borderColor: t.div, paddingHorizontal: START_PAD - CARD_BUTTON_BORDER }]}>
              <Text style={styles.startText}>Start</Text>
            </View>
          </View>
        </View>
      </NeuCard>

      <Reanimated.View style={builderStyle}>
        <NeuCard dark={dark} radius={22} style={styles.card}>
          <View style={styles.builderInner}>
            <View style={styles.builderHead}>
              {/* The Builder's badge, as on My Programs' Build with AI. */}
              <AiBadge Mark={BuilderMark} size={26} radius={9} markSize={15} isDark={dark} flat />
              <Text style={[styles.builderName, { color: t.tp }]}>Program Builder</Text>
            </View>
            {/* The person's message, as the Builder's chat draws it. */}
            <View style={[styles.bubbleGlow, { shadowColor: grad[1], shadowOpacity: glowOpacity(0.35, dark) }]}>
              <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.bubble}>
                <Text style={styles.bubbleText}>4 days a week, I want to get stronger</Text>
              </LinearGradient>
            </View>
            {/* Its reply, plain words as the chat's are, still writing. */}
            <View style={styles.typing}>
              {[0, 1, 2].map(i => <TypingDot key={i} phase={phase} i={i} color={t.ts} />)}
              <Text style={[styles.typingText, { color: t.ts }]}>Writing your program</Text>
            </View>
          </View>
        </NeuCard>
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap:         { gap: 12 },
  card:         { borderRadius: 22 },
  programInner: { paddingVertical: 14, paddingHorizontal: 12, gap: 10 },
  programHead:  { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 4 },
  programName:  { fontFamily: FontFamily.bold, fontSize: 18 },
  programWeek:  { fontFamily: FontFamily.semibold, fontSize: 13 },
  week:         { flexDirection: "row" },
  dayCol:       { flex: 1, alignItems: "center", gap: 4 },
  dayLetter:    { fontFamily: FontFamily.semibold, fontSize: 11 },
  dayBox:       { width: DAY, height: DAY },
  day:          { width: DAY, height: DAY, borderRadius: DAY / 2, alignItems: "center", justifyContent: "center" },
  dayAhead:     { borderWidth: 1.5 },
  // Over the waiting circle, in points.
  dayOver:      { position: "absolute", top: 0, left: 0 },
  dayToday:     { borderWidth: 2, shadowOffset: { width: 0, height: 0 }, shadowRadius: 8 },
  dayInitial:   { fontFamily: FontFamily.semibold, fontSize: 13 },
  dayName:      { fontFamily: FontFamily.semibold, fontSize: 10 },
  bold:         { fontFamily: FontFamily.bold },
  restDash:     { width: 10, height: 2, borderRadius: 1, opacity: 0.6 },
  divider:      { height: 1 },
  today:        { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4 },
  todayText:    { flex: 1 },
  todayTitle:   { fontFamily: FontFamily.bold, fontSize: 15 },
  todaySub:     { fontFamily: FontFamily.semibold, fontSize: 13, marginTop: 1 },
  start:        { height: 34, borderRadius: 17, paddingHorizontal: START_PAD, alignItems: "center", justifyContent: "center", backgroundColor: BTN_SLATE },
  startText:    { fontFamily: FontFamily.bold, fontSize: 14, color: ON_FILL },
  builderInner: { paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  builderHead:  { flexDirection: "row", alignItems: "center", gap: 8 },
  builderName:  { fontFamily: FontFamily.bold, fontSize: 14 },
  bubbleGlow:   {
    alignSelf: "flex-end", maxWidth: "85%",
    borderTopLeftRadius: BIG, borderTopRightRadius: BIG, borderBottomLeftRadius: BIG, borderBottomRightRadius: SMALL,
    shadowOffset: { width: 0, height: 3 }, shadowRadius: 8,
  },
  bubble:       {
    paddingHorizontal: 14, paddingVertical: 9, overflow: "hidden",
    borderTopLeftRadius: BIG, borderTopRightRadius: BIG, borderBottomLeftRadius: BIG, borderBottomRightRadius: SMALL,
  },
  bubbleText:   { color: ON_FILL, fontFamily: FontFamily.semibold, fontSize: 14, lineHeight: 19 },
  typing:       { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 2, paddingVertical: 4 },
  typingDot:    { width: 6, height: 6, borderRadius: 3 },
  typingText:   { fontFamily: FontFamily.semibold, fontSize: 13, marginLeft: 4 },
});
