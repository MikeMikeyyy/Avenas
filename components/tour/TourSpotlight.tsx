// The app tour's dim, and what's lit in it: the one thing on the page a step's
// about, with a green ring breathing round it, and the page's own button in
// the tab bar, with a line round it in the app's green to its blue. Green is
// "this thing", the two colours "this page". The tour goes to the page it's
// on about, but which one that was is hard to tell with the tab bar dimmed
// along with everything else (user request, 2026-12-12: "a green and blue
// gradient outline around that page on the nav bar so people know what area
// they can find that in").
//
// Each is a window in the dim. It glides from one thing to the next (the tab's
// along the bar), opens out of the middle of the first, and shuts when a step
// has none.
//
// A window is a hole, not a shape cut in a picture of the screen. The dim is
// a view the window's size with a border wide enough to reach every corner of
// the screen from anywhere on it, and round as far out as it's wide, so its
// inside edge is the window, corners and all. iOS draws a border like that
// itself, on the graphics chip, as long as the view clips (overflow hidden);
// without it React Native would draw it into a picture several screens across.
// A shadow spread that wide, or a drawing of the whole screen, would be drawn
// afresh for every frame of a glide. A border has only the one inside edge, so
// each window has a dim of its own, and the two meet at the tab bar's top: the
// page's above it, the bar's below.

import { useEffect, useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Reanimated, {
  Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { glowBands } from "../../constants/buttons";
import { ACCT, ICON_GRADIENT, tourInk } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import type { TourLight } from "../../utils/appTour";

/** A window's way from one thing to the next. */
const GLIDE = { duration: 450, easing: Easing.bezier(0.3, 0.9, 0.3, 1) };
const FADE_MS = 240;
/** The ring's line, and the faint one round it. */
const RING_W = 2;
const HALO_W = 5;
/** One breath of the rings. */
const BREATH_MS = 1100;

/** A band of the tab's ring: from and to this far outside its window's edge. */
type Band = { from: number; to: number; opacity: number };
/** Its line, a little of it over the window's edge so none of the dim shows
 *  between the two. */
const TAB_LINE: readonly Band[] = [{ from: -2, to: 1, opacity: 1 }];
/** Its glow, from the line outwards: the button it's round stays clear. */
const GLOW_REACH = 14;
const TAB_GLOW: readonly Band[] = glowBands(GLOW_REACH, 0.6).map(({ width, opacity }) => ({ from: -0.5, to: 1 + width, opacity }));
/** The room it's drawn in round the window. */
const TAB_ROOM = GLOW_REACH + 2;

const SHUT: TourLight = { x: 0, y: 0, w: 0, h: 0, r: 0 };

/** A window as it moves. */
type LitWindow = {
  x: SharedValue<number>;
  y: SharedValue<number>;
  w: SharedValue<number>;
  h: SharedValue<number>;
  r: SharedValue<number>;
  /** How much of its ring shows, 0 to 1. */
  ring: SharedValue<number>;
};

function useWindowOn(light: TourLight | null, leaving: boolean): LitWindow {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const w = useSharedValue(0);
  const h = useSharedValue(0);
  const r = useSharedValue(0);
  const ring = useSharedValue(0);

  const on = light !== null && !leaving;
  const { x: toX, y: toY, w: toW, h: toH, r: toR } = light ?? SHUT;
  // What it last lit, for where to shut and whether it's opening afresh.
  const last = useRef<TourLight | null>(null);
  useEffect(() => {
    const was = last.current;
    last.current = on ? { x: toX, y: toY, w: toW, h: toH, r: toR } : null;
    ring.set(withTiming(on ? 1 : 0, { duration: FADE_MS }));
    if (!on) {
      // Left open on the way out: it's the dim round it that goes.
      if (leaving || !was) return;
      x.set(withTiming(was.x + was.w / 2, GLIDE));
      y.set(withTiming(was.y + was.h / 2, GLIDE));
      w.set(withTiming(0, GLIDE));
      h.set(withTiming(0, GLIDE));
      r.set(withTiming(0, GLIDE));
      return;
    }
    if (!was) {
      x.set(toX + toW / 2);
      y.set(toY + toH / 2);
      w.set(0);
      h.set(0);
      r.set(0);
    }
    x.set(withTiming(toX, GLIDE));
    y.set(withTiming(toY, GLIDE));
    w.set(withTiming(toW, GLIDE));
    h.set(withTiming(toH, GLIDE));
    r.set(withTiming(toR, GLIDE));
  }, [on, leaving, toX, toY, toW, toH, toR, x, y, w, h, r, ring]);

  return { x, y, w, h, r, ring };
}

/** The dim over one part of the screen, all the way across it from `top`,
 *  with its window in it. */
function Dim({ on, top, height, shade }: {
  on: LitWindow;
  top: number;
  height: number;
  /** How far in the dim is, 0 to 1. */
  shade: SharedValue<number>;
}) {
  const { isDark } = useTheme();
  const { width: screenW, height: screenH } = useWindowDimensions();
  // Past the screen's farthest corner from anywhere on it.
  const reach = Math.ceil(Math.hypot(screenW, screenH)) + 20;
  const { x, y, w, h, r } = on;
  const style = useAnimatedStyle(() => ({
    left: x.get() - reach,
    top: y.get() - top - reach,
    width: w.get() + reach * 2,
    height: h.get() + reach * 2,
    borderRadius: r.get() + reach,
    opacity: shade.get(),
  }));
  return (
    <View style={[styles.part, { top, height }]}>
      <Reanimated.View style={[styles.dim, { borderWidth: reach, borderColor: tourInk(isDark).dim }, style]} />
    </View>
  );
}

/** Bands round the tab's button, in the app's two colours. */
function TabBands({ id, w, h, bands }: { id: string; w: number; h: number; bands: readonly Band[] }) {
  const [green, blue] = ICON_GRADIENT.line;
  return (
    <Svg width={w + TAB_ROOM * 2} height={h + TAB_ROOM * 2} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id} x1={TAB_ROOM} y1={TAB_ROOM} x2={TAB_ROOM + w} y2={TAB_ROOM + h} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={green} />
          <Stop offset="1" stopColor={blue} />
        </LinearGradient>
      </Defs>
      {bands.map(({ from, to, opacity }) => {
        // A stroke is drawn either side of its middle.
        const out = (from + to) / 2;
        return (
          <Rect
            key={to}
            x={TAB_ROOM - out}
            y={TAB_ROOM - out}
            width={w + out * 2}
            height={h + out * 2}
            rx={h / 2 + out}
            fill="none"
            stroke={`url(#${id})`}
            strokeWidth={to - from}
            strokeOpacity={opacity}
          />
        );
      })}
    </Svg>
  );
}

/** The ring round the tab's window: drawn once at its size, which every tab's
 *  is, and only ever moved. */
function TabRing({ on, size, breath }: { on: LitWindow; size: { w: number; h: number }; breath: SharedValue<number> }) {
  const { x, y, w, h, ring } = on;
  const fullW = size.w + TAB_ROOM * 2;
  const fullH = size.h + TAB_ROOM * 2;
  const style = useAnimatedStyle(() => ({
    opacity: ring.get(),
    transform: [
      { translateX: x.get() + w.get() / 2 - fullW / 2 },
      { translateY: y.get() + h.get() / 2 - fullH / 2 },
      { scale: w.get() / size.w },
    ],
  }));
  const glow = useAnimatedStyle(() => ({ opacity: 0.55 + 0.45 * breath.get() }));
  return (
    <Reanimated.View style={[styles.tabRing, { width: fullW, height: fullH }, style]}>
      <Reanimated.View style={[StyleSheet.absoluteFill, glow]}>
        <TabBands id="tourTabGlow" w={size.w} h={size.h} bands={TAB_GLOW} />
      </Reanimated.View>
      <TabBands id="tourTabLine" w={size.w} h={size.h} bands={TAB_LINE} />
    </Reanimated.View>
  );
}

export default function TourSpotlight({ light, tab, barTop, leaving }: {
  /** What's lit on the page; null for nothing. Never lower than the tab bar's
   *  top. */
  light: TourLight | null;
  /** The page's own button in the tab bar; null on a step that's about no one
   *  page. */
  tab: TourLight | null;
  /** The tab bar's top edge, up from the foot of the screen. */
  barTop: number;
  /** The tour's on its way out: the dim and the rings fade. */
  leaving: boolean;
}) {
  const { height } = useWindowDimensions();
  const onPage = useWindowOn(light, leaving);
  const onTab = useWindowOn(tab, leaving);

  const shade = useSharedValue(0);
  const breath = useSharedValue(0);
  useEffect(() => {
    breath.set(withRepeat(withTiming(1, { duration: BREATH_MS, easing: Easing.inOut(Easing.ease) }), -1, true));
  }, [breath]);
  useEffect(() => {
    shade.set(withTiming(leaving ? 0 : 1, { duration: FADE_MS }));
  }, [leaving, shade]);

  // The size its ring's drawn at, kept while it goes.
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  if (tab && (size?.w !== tab.w || size.h !== tab.h)) setSize({ w: tab.w, h: tab.h });

  const { x, y, w, h, r, ring } = onPage;
  const ringStyle = useAnimatedStyle(() => ({
    left: x.get(),
    top: y.get(),
    width: w.get(),
    height: h.get(),
    borderRadius: r.get(),
    opacity: ring.get(),
    shadowOpacity: 0.35 + 0.45 * breath.get(),
  }));
  const haloStyle = useAnimatedStyle(() => ({
    left: x.get() - HALO_W,
    top: y.get() - HALO_W,
    width: w.get() + HALO_W * 2,
    height: h.get() + HALO_W * 2,
    borderRadius: r.get() + HALO_W,
    opacity: ring.get() * (0.12 + 0.16 * breath.get()),
  }));

  // Where the page's dim ends and the bar's begins.
  const edge = Math.round(height - barTop);
  return (
    <View pointerEvents="none" style={styles.fill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Dim on={onPage} top={0} height={edge} shade={shade} />
      <Dim on={onTab} top={edge} height={height - edge} shade={shade} />
      <Reanimated.View style={[styles.halo, haloStyle]} />
      <Reanimated.View style={[styles.ring, ringStyle]} />
      {size ? <TabRing on={onTab} size={size} breath={breath} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  part: { position: "absolute", left: 0, right: 0, overflow: "hidden" },
  // Clipped, so iOS draws the border itself (see the top of this file).
  dim:  { position: "absolute", overflow: "hidden" },
  halo: { position: "absolute", overflow: "hidden", borderWidth: HALO_W, borderColor: ACCT },
  ring: { position: "absolute", borderWidth: RING_W, borderColor: ACCT, shadowColor: ACCT, shadowOffset: { width: 0, height: 0 }, shadowRadius: 12 },
  tabRing: { position: "absolute", left: 0, top: 0 },
});
