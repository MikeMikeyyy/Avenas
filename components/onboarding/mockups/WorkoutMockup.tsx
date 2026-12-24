import { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import Reanimated, {
  useSharedValue, useAnimatedStyle, withTiming, interpolate, Extrapolation, Easing,
  type SharedValue,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

import NeuCard from "../../NeuCard";
import { GreenFill } from "../../GlassButton";
import NumberBadge from "../../NumberBadge";
import PrTrophy from "../../PrTrophy";
import { RestRing, RestTime } from "../../RestControls";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL, greenButton } from "../../../constants/theme";
import { glowOpacity, pillGlow, PILL_RADIUS, setInputSurface } from "../../../constants/buttons";
import { BAR_SHADOW, REST_PILL_H, barButtonFill } from "../../../constants/floatingBars";
import { useMockupWidth } from "./mockupWidth";

// The Workout tab's exercise card, drawn as the tab draws it (app/(tabs)/
// workout.tsx: SET / PREV / WEIGHT / REPS, round ticks, the set up next lit):
// when the page comes up the first two sets tick off, the first takes the PR
// trophy off its number's left (the real PrTrophy), the light moves down to the
// set up next, and the rest comes up under the card. Non-interactive; the
// numbers are an example, not anyone's. (User picks, 2026-11-27, the
// Onboarding Redesign canvas.)
//
// The rest is the Workout page's own pop-up (components/RestTimerBanner.tsx):
// its real ring round the dumbbell, draining in the timer's colours, and its
// real time beside REST, with −15s, +15s and Skip drawn as it draws them (just
// a picture here: they'd act on a real rest). It counts down from 2:00 for
// real, from when it comes up, and starts again from 2:00 each time the page
// comes back (user request, the same day).
const ROWS = [
  { set: "1", prev: "95×8", weight: "100", reps: "8", tickAt: 0.18 },
  { set: "2", prev: "95×8", weight: "100", reps: "7", tickAt: 0.48 },
  { set: "3", prev: "95×7", weight: "", reps: "", tickAt: null },
] as const;
/** A set row's height, as the Workout tab's. */
const ROW_H = 56;
/** The rest's buttons, as tall as RestControls' are. */
const REST_CHIP_H = 36;
/** When the first set's trophy pops, as its tick lands (ms after the page). */
const TROPHY_AT_MS = 420;
const DURATION = 1800;
/** The rest: 2:00, coming up as the second set's tick lands. */
const REST_SECS = 120;
const REST_AT = 0.6;
const REST_AT_MS = DURATION * REST_AT;

interface MockupProps {
  dark: boolean;
  active: boolean;
}

function Tick({ progress, at, dark }: { progress: SharedValue<number>; at: number | null; dark: boolean }) {
  const t = dark ? APP_DARK : APP_LIGHT;
  const fillStyle = useAnimatedStyle(() => {
    if (at === null) return { opacity: 0 };
    const c = interpolate(progress.get(), [at, at + 0.08], [0, 1], Extrapolation.CLAMP);
    return { opacity: c, transform: [{ scale: 0.6 + c * 0.4 }] };
  });
  return (
    <View style={[styles.tick, styles.tickEmpty, { borderColor: t.ts }]}>
      <Reanimated.View
        style={[
          styles.tick,
          styles.tickFill,
          { backgroundColor: ACCT, shadowColor: ACCT, shadowOpacity: glowOpacity(0.5, dark) },
          styles.tickGlow,
          fillStyle,
        ]}
      >
        <Ionicons name="checkmark" size={14} color={ON_FILL} />
      </Reanimated.View>
    </View>
  );
}

export default function WorkoutMockup({ dark, active }: MockupProps) {
  const t = dark ? APP_DARK : APP_LIGHT;
  const w = useMockupWidth();
  const progress = useSharedValue(0);
  const [trophy, setTrophy] = useState(false);

  useEffect(() => {
    progress.set(active ? withTiming(1, { duration: DURATION, easing: Easing.linear }) : 0);
  }, [active, progress]);
  // The trophy is the real PrTrophy, which pops by its `mark`: shown as the
  // first tick lands, taken away when the page goes.
  useEffect(() => {
    const id = setTimeout(() => setTrophy(active), active ? TROPHY_AT_MS : 0);
    return () => clearTimeout(id);
  }, [active]);

  // The set up next: the first, then each next as a set ticks off.
  const nextStyle = useAnimatedStyle(() => {
    const p = progress.get();
    const [a, b] = [ROWS[0].tickAt, ROWS[1].tickAt];
    return { transform: [{ translateY: interpolate(p, [a, a + 0.08, b, b + 0.08], [0, ROW_H, ROW_H, ROW_H * 2], Extrapolation.CLAMP) }] };
  });
  const restStyle = useAnimatedStyle(() => {
    const c = interpolate(progress.get(), [REST_AT, REST_AT + 0.15], [0, 1], Extrapolation.CLAMP);
    return { opacity: c, transform: [{ translateY: (1 - c) * 10 }] };
  });

  // The rest's clock: when it began and the time now, set by its timers only,
  // so nothing is set while rendering. Off the page it's gone, and the page
  // reads a full 2:00 until the rest comes up again.
  const [clock, setClock] = useState<{ start: number; now: number } | null>(null);
  useEffect(() => {
    if (!active) return;
    let tick: ReturnType<typeof setInterval> | undefined;
    const begin = setTimeout(() => {
      const start = Date.now();
      setClock({ start, now: start });
      tick = setInterval(() => setClock(c => (c ? { start: c.start, now: Date.now() } : c)), 1000);
    }, REST_AT_MS);
    return () => {
      clearTimeout(begin);
      if (tick) clearInterval(tick);
      setClock(null);
    };
  }, [active]);
  const restLeft = active && clock ? Math.max(0, REST_SECS - Math.floor((clock.now - clock.start) / 1000)) : REST_SECS;

  // The ring drains with it, gliding between the seconds as the real one does
  // (RestControls' useRestProgress), and is full again off the page.
  const restProgress = useSharedValue(1);
  useEffect(() => {
    restProgress.set(active ? withTiming(restLeft / REST_SECS, { duration: 950, easing: Easing.linear }) : 1);
  }, [active, restLeft, restProgress]);

  const inputSurface = setInputSurface(t, dark);
  const faint = `${t.tp}66`;

  return (
    <View style={[styles.wrap, { width: w }]}>
      <NeuCard dark={dark} radius={22} style={styles.card}>
        <View style={styles.inner}>
          <View style={styles.header}>
            <NumberBadge n={1} isDark={dark} flat />
            <Text style={[styles.exName, { color: t.tp }]} numberOfLines={1}>Barbell Bench Press</Text>
            <Ionicons name="ellipsis-horizontal" size={20} color={t.ts} />
          </View>

          <View style={styles.colRow}>
            <Text style={[styles.colText, styles.setColText, { color: t.ts }]}>SET</Text>
            <Text style={[styles.colText, styles.prevCol, { color: t.ts }]}>PREV</Text>
            <Text style={[styles.colText, styles.inputCol, { color: t.ts }]}>WEIGHT</Text>
            <Text style={[styles.colText, styles.inputCol, { color: t.ts }]}>REPS</Text>
            <View style={styles.checkCol} />
          </View>
          <View style={[styles.divider, { backgroundColor: t.div }]} />

          <View>
            {/* The set up next's light, moving down as sets tick off. */}
            <Reanimated.View pointerEvents="none" style={[styles.next, { backgroundColor: `${ACCT}33`, borderColor: ACCT }, nextStyle]} />
            {ROWS.map((r, i) => (
              <View key={r.set} style={styles.row}>
                <View style={styles.setCol}>
                  {/* The trophy hangs off the number's own left edge. */}
                  <View>
                    <Text style={[styles.setText, { color: t.tp }]}>{r.set}</Text>
                    <PrTrophy mark={i === 0 && trophy ? "weight" : null} />
                  </View>
                </View>
                <Text style={[styles.prevText, styles.prevCol, { color: faint }]}>{r.prev}</Text>
                <View style={[styles.input, styles.inputCol, inputSurface]}>
                  <Text style={[styles.inputText, { color: r.weight ? t.tp : faint }]}>{r.weight || "—"}</Text>
                </View>
                <View style={[styles.input, styles.inputCol, inputSurface]}>
                  <Text style={[styles.inputText, { color: r.reps ? t.tp : faint }]}>{r.reps || "—"}</Text>
                </View>
                <View style={styles.checkCol}>
                  <Tick progress={progress} at={r.tickAt} dark={dark} />
                </View>
              </View>
            ))}
          </View>
        </View>
      </NeuCard>

      {/* The rest, the Workout page's pop-up: its shape, surface and size
          (RestTimerBanner), its real ring and time. */}
      <Reanimated.View style={[styles.rest, BAR_SHADOW, { backgroundColor: t.nav, borderColor: t.navEdge }, restStyle]}>
        <View style={styles.restOpen}>
          <RestRing progress={restProgress} isDark={dark} />
          <RestTime seconds={restLeft} size={18} isDark={dark} />
        </View>
        <View style={styles.restActions} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.restChip, { backgroundColor: barButtonFill(dark) }]}>
            <Text style={[styles.restChipText, { color: t.tp }]}>−15s</Text>
          </View>
          <View style={[styles.restChip, { backgroundColor: barButtonFill(dark) }]}>
            <Text style={[styles.restChipText, { color: t.tp }]}>+15s</Text>
          </View>
          <View style={[styles.restSkip, pillGlow(greenButton(dark).glow, 0.4, dark), styles.restSkipGlow]}>
            <GreenFill radius={REST_CHIP_H / 2} />
            <Text style={styles.restSkipText}>Skip</Text>
          </View>
        </View>
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap:      { gap: 14 },
  card:      { borderRadius: 22 },
  inner:     { paddingTop: 14, paddingHorizontal: 12, paddingBottom: 8 },
  header:    { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4, paddingBottom: 10 },
  exName:    { flex: 1, fontFamily: FontFamily.bold, fontSize: 20 },
  colRow:    { flexDirection: "row", alignItems: "flex-end", paddingHorizontal: 4, paddingBottom: 4 },
  colText:   { fontFamily: FontFamily.semibold, fontSize: 13, textAlign: "center" },
  divider:   { height: 1, marginBottom: 4, opacity: 0.6 },
  setCol:    { width: 36, alignItems: "center", justifyContent: "center" },
  setColText:{ width: 36 },
  prevCol:   { width: 72, textAlign: "center" },
  inputCol:  { flex: 1, marginHorizontal: 4 },
  checkCol:  { width: 32, alignItems: "center", justifyContent: "center" },
  row:       { flexDirection: "row", alignItems: "center", height: ROW_H, paddingHorizontal: 4 },
  next:      { position: "absolute", left: 0, right: 0, top: 0, height: ROW_H, borderRadius: 14, borderWidth: 1 },
  setText:   { fontFamily: FontFamily.semibold, fontSize: 15, textAlign: "center" },
  prevText:  { fontFamily: FontFamily.regular, fontSize: 13 },
  input:     { height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  inputText: { fontFamily: FontFamily.bold, fontSize: 15 },
  tick:      { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  tickEmpty: { borderWidth: 1 },
  // Over the empty ring exactly, its 1pt border included, in points.
  tickFill:  { position: "absolute", top: -1, left: -1 },
  tickGlow:  { shadowOffset: { width: 0, height: 0 }, shadowRadius: 6 },
  // RestTimerBanner's pill and RestControls' buttons, as they are there.
  rest:      {
    height: REST_PILL_H, borderRadius: REST_PILL_H / 2, borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 9, paddingRight: 10,
  },
  restOpen:     { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  restActions:  { flexDirection: "row", alignItems: "center", gap: 6 },
  restChip:     { borderRadius: PILL_RADIUS, paddingHorizontal: 11, paddingVertical: 9 },
  restChipText: { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18 },
  restSkip:     { height: REST_CHIP_H, paddingHorizontal: 15, justifyContent: "center" },
  restSkipGlow: { shadowOffset: { width: 0, height: 2 }, shadowRadius: 6 },
  restSkipText: { fontFamily: FontFamily.bold, fontSize: 13, lineHeight: 18, color: ON_FILL },
});
