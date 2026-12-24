// components/RestControls.tsx
//
// A rest's countdown and buttons, shared by its two homes
// (constants/floatingBars.ts): the pill on the Workout page
// (components/RestTimerBanner.tsx), and the section the workout bar grows to
// hold it everywhere else (components/WorkoutActiveBar.tsx). One countdown and
// one row of buttons, so the two can't drift apart.
//
// The rest drains in the timer's aurora gradient (sky into mint, the Workout
// tab's timer ring; user decisions, 2026-10-15, the Workout Timer canvas): on
// the pill a small ring in its rounded left end (`RestRing`), on the workout
// bar a line where the rest meets the workout's row (`RestDrainLine`). It was a
// green line round the pill's edge, through the rounded ends, which the user
// went off once the timer had its ring.

import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import Reanimated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";

import GlassButton, { GLASS } from "./GlassButton";
import DumbbellIcon from "./DumbbellIcon";
import { useRestTimer } from "../contexts/RestTimerContext";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, TIMER_GRADIENT, ON_FILL } from "../constants/theme";
import { BAR_BTN, barButtonFill } from "../constants/floatingBars";

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

/** The pill's ring: in its rounded left end, centred on the end's own curve. */
export const REST_RING = 38;
const RING_W = 4;
const RING_R = REST_RING / 2 - RING_W / 2 - 1;

/** "01:12", minutes and seconds. */
export function formatRestTime(secs: number): string {
  return `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
}

/** How much of the rest is left, from 1 down to 0, gliding between the
 *  seconds rather than stepping. */
export function useRestProgress(): SharedValue<number> {
  const { restDisplay, restTotal, restBannerActive } = useRestTimer();
  const progress = useSharedValue(1);
  // A new rest starts full.
  useEffect(() => {
    if (restBannerActive) progress.set(1);
  }, [restBannerActive, progress]);
  useEffect(() => {
    if (restTotal > 0) {
      progress.set(withTiming(Math.min(1, Math.max(0, restDisplay / restTotal)), { duration: 950, easing: Easing.linear }));
    }
  }, [restDisplay, restTotal, progress]);
  return progress;
}

/** The pill's countdown: a gradient ring round a small dumbbell, draining
 *  anticlockwise back to the top, the timer's dial in miniature. */
export function RestRing({ progress, isDark, glass = false }: { progress: SharedValue<number>; isDark: boolean; /** On a glass bar: its track is see-through. */ glass?: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const c = REST_RING / 2;
  const circ = 2 * Math.PI * RING_R;
  const drain = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - progress.value) }));
  return (
    <View style={styles.ring} pointerEvents="none">
      <Svg width={REST_RING} height={REST_RING} style={StyleSheet.absoluteFill}>
        <Circle cx={c} cy={c} r={RING_R} stroke={glass ? t.quietCtrl : barButtonFill(isDark)} strokeWidth={RING_W} fill="none" />
      </Svg>
      {/* Its own layer for the glow: a shadow on a view with no fill follows
          what it draws, so only the gradient glows, not the track. */}
      <View style={[StyleSheet.absoluteFill, styles.glow, { shadowOpacity: isDark ? 0.4 : 0.5 }]}>
        <Svg width={REST_RING} height={REST_RING}>
          <Defs>
            <SvgGradient id="restRing" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={TIMER_GRADIENT[0]} />
              <Stop offset="1" stopColor={TIMER_GRADIENT[1]} />
            </SvgGradient>
          </Defs>
          <AnimatedCircle
            cx={c}
            cy={c}
            r={RING_R}
            stroke="url(#restRing)"
            strokeWidth={RING_W}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={[circ, circ]}
            rotation={-90}
            origin={`${c}, ${c}`}
            animatedProps={drain}
          />
        </Svg>
      </View>
      <DumbbellIcon size={15} color={t.ts} />
    </View>
  );
}

/** The workout bar's countdown: a gradient line over the hairline between the
 *  rest and the workout's row, draining from its right-hand end. Its holder
 *  places it; the hairline under it is the bar's own. */
export function RestDrainLine({ progress }: { progress: SharedValue<number> }) {
  const drain = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));
  return (
    <Reanimated.View style={[styles.drain, drain]} pointerEvents="none">
      <LinearGradient colors={TIMER_GRADIENT} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.drainFill} />
    </Reanimated.View>
  );
}

/** Nunito's own line height, a hair over 1.364 of its size (its ascender and
 *  descender, 1011 and 353 a thousandth). React Native centres a line's glyphs
 *  in its line height only when that's at least the font's own: under it (the
 *  time's was 1.22 of its size) iOS draws them off the middle of their box, so
 *  centring the box doesn't centre the digits. */
const FONT_LINE = 1.37;

/** The time left with REST beside it, the two centred on one line: the line
 *  the −15s, +15s and Skip beside them are centred on (user request,
 *  2026-11-06: REST sat on the time's baseline, off the buttons' line, and
 *  looked untidy beside them). Before that REST sat over the time in the
 *  bar's top left, where it looked squeezed into the corner. The time's digits
 *  and REST are both capital height, so centred they read as level. */
export function RestTime({ seconds, size, isDark }: { seconds: number; size: number; isDark: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const label = formatRestTime(seconds);
  return (
    <View style={styles.time} accessible accessibilityLabel={`Rest, ${label} left`}>
      <Text style={[styles.timeText, { color: t.tp, fontSize: size, lineHeight: Math.ceil(size * FONT_LINE) }]}>{label}</Text>
      <Text style={[styles.timeLabel, { color: t.ts }]}>REST</Text>
    </View>
  );
}

/** One of them: the app's green button, or a grey one, its glass and all (user
 *  requests, 2026-12-17: Skip with its colours alone read "very dark", then
 *  −15s and +15s "glassy too like the skip button but still grey"). Glass is
 *  drawn wrongly in anything fading, so nothing round it may fade: it comes and
 *  goes by itself, its word and its colour fading while iOS dissolves its glass
 *  in the same time. `open` left out, it's always there. */
function RestButton({ label, green = false, open, fade, isDark, onPress, repeat = false, accessibilityLabel }: {
  label: string;
  green?: boolean;
  /** −15s and +15s, tapped several in a row (GlassButton's `repeat`). */
  repeat?: boolean;
  open?: boolean;
  fade: Animated.Value;
  isDark: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const ink = isDark ? APP_DARK.tp : APP_LIGHT.tp;
  // Below iOS 26 it's solid, and fades whole.
  return (
    <Animated.View style={!GLASS && { opacity: fade }}>
      <GlassButton
        brand={green}
        under={green ? undefined : barButtonFill(isDark, GLASS)}
        pill
        size={BAR_BTN}
        onPress={onPress}
        repeat={repeat}
        shown={GLASS ? open : undefined}
        dissolve={open ? ACTIONS_WAIT_MS + ACTIONS_IN_MS : ACTIONS_OUT_MS}
        fade={GLASS ? fade : undefined}
        contentStyle={green ? styles.skipContent : styles.chipContent}
        solidStyle={green && styles.skipGlow}
        accessibilityLabel={accessibilityLabel}
      >
        <Animated.Text style={[green ? styles.skipText : styles.chipText, !green && { color: ink }, GLASS && { opacity: fade }]}>{label}</Animated.Text>
      </GlassButton>
    </Animated.View>
  );
}

/** −15s, +15s and Skip. Plain touchables outside any scroll view, so they work
 *  with the keyboard up and leave it there. GlassButton gives the haptic.
 *  `open` is the workout bar's, which opens and shuts round a rest; left out,
 *  they're always there (the pill, which slides). */
export function RestActions({ isDark, open }: { isDark: boolean; open?: boolean }) {
  const { adjustRestTimer, dismissRestTimer } = useRestTimer();
  const [fade] = useState(() => new Animated.Value(open === false ? 0 : 1));
  useEffect(() => {
    if (open === undefined) return;
    const going = Animated.timing(fade, {
      toValue: open ? 1 : 0,
      delay: open ? ACTIONS_WAIT_MS : 0,
      duration: open ? ACTIONS_IN_MS : ACTIONS_OUT_MS,
      useNativeDriver: true,
    });
    going.start();
    return () => going.stop();
  }, [open, fade]);
  const shared = { open, fade, isDark };
  return (
    <View style={styles.actions}>
      <RestButton {...shared} repeat label="−15s" onPress={() => adjustRestTimer(-15)} accessibilityLabel="15 seconds less rest" />
      <RestButton {...shared} repeat label="+15s" onPress={() => adjustRestTimer(15)} accessibilityLabel="15 seconds more rest" />
      <RestButton {...shared} green label="Skip" onPress={dismissRestTimer} accessibilityLabel="Skip the rest" />
    </View>
  );
}

// How the buttons come and go on the workout bar, in step with the rest of the
// countdown (its restFade): in once the bar has grown enough to hold them, out
// before its edge is back down to them (BAR_SETTLE_MS for the whole way).
const ACTIONS_WAIT_MS = 80;
const ACTIONS_IN_MS = 200;
const ACTIONS_OUT_MS = 130;
const styles = StyleSheet.create({
  ring:      { width: REST_RING, height: REST_RING, alignItems: "center", justifyContent: "center" },
  glow:      { shadowColor: ACCT, shadowOffset: { width: 0, height: 0 }, shadowRadius: 3 },
  drain:     {
    height: 3, transformOrigin: "left",
    shadowColor: ACCT, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 4,
  },
  drainFill: { flex: 1, borderRadius: 1.5 },
  time:      { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  timeText:  { fontFamily: FontFamily.bold, letterSpacing: 0.5, fontVariant: ["tabular-nums"] },
  timeLabel: { fontFamily: FontFamily.bold, fontSize: 11, letterSpacing: 1.2 },
  actions:   { flexDirection: "row", alignItems: "center", gap: 6 },
  chipContent: { paddingHorizontal: 11 },
  chipText:  { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18 },
  skipContent: { paddingHorizontal: 15 },
  // Closer in than a full-size button's glow, beside two small ones.
  skipGlow:  { shadowOffset: { width: 0, height: 2 }, shadowRadius: 6 },
  skipText:  { fontFamily: FontFamily.bold, fontSize: 13, lineHeight: 18, color: ON_FILL },
});
