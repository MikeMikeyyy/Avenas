// The app tour's one pop-up, from its first step to its end: glass on iOS 26,
// as every pop-up is (components/SheetChrome.tsx), with a soft glow of the
// step's own colour behind the glass, and the glass X in its corner.
//
// It's the same pop-up all the way through: between steps it glides to the
// next thing lit and grows or shrinks to what it says there, on one spring,
// while what's in it fades over. So nothing here is ever faded but the words:
// glass draws wrongly under any opacity. It comes in by growing a little (as
// GuideOverlay's card does), from wherever it's first placed, and goes by
// dropping off the foot of the screen, as a sheet does.
//
// Behind the glass, never on it: the page's colour under a dim (SheetBacking,
// so a busy page doesn't show through) and the glow, which is two washes of
// colour at opposite corners.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Reanimated, {
  Easing, FadeIn, FadeOut, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { GLASS, GlassSurface } from "../GlassButton";
import { SheetBacking, SheetCloseButton } from "../SheetChrome";
import { NEU_BG, NEU_BG_DARK, tourInk } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";

/** Its corners: between a step's and a sheet's, the same for every step. */
export const PANE_RADIUS = 34;

/** It grows in from this much of its size. */
const GROW_FROM = 0.92;
const GROW_MS = 240;
/** Its glide from step to step: a soft spring with the least overshoot. */
const GLIDE = { damping: 26, stiffness: 240, mass: 1 };
const DROP_MS = 300;

/** A wash of the step's colour, and how far off its corner it's centred. */
const WASH_W = 300;
const WASH_H = 260;

/** Where it stands: its top edge down the screen, its height, and its gap to
 *  the screen's sides. */
export type PanePlace = { top: number; height: number; side: number };

function Wash({ id, color, opacity }: { id: string; color: string; opacity: number }) {
  return (
    <Svg width={WASH_W} height={WASH_H}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={WASH_W} height={WASH_H} fill={`url(#${id})`} />
    </Svg>
  );
}

/** The step's colour behind the glass, fading from one step's to the next's. */
function PaneGlow({ color }: { color: string }) {
  const { isDark } = useTheme();
  const { glow } = tourInk(isDark);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      <Reanimated.View key={color} entering={FadeIn.duration(420)} exiting={FadeOut.duration(420)} style={StyleSheet.absoluteFill}>
        <View style={styles.washTop}><Wash id="tourWashTop" color={color} opacity={glow} /></View>
        <View style={styles.washFoot}><Wash id="tourWashFoot" color={color} opacity={glow * 0.6} /></View>
      </Reanimated.View>
    </View>
  );
}

export default function TourPane({ place, glow, leaving, onGone, onClose, footer, children }: {
  /** Null till what's in it has been measured: it waits off the screen. */
  place: PanePlace | null;
  /** The step's colour. */
  glow: string;
  /** On its way out; `onGone` once it's off the screen. */
  leaving: boolean;
  onGone: () => void;
  /** Its X. */
  onClose: () => void;
  /** A step's Back and Next, along its foot: glass, so it's never faded. */
  footer: ReactNode;
  /** What it says. */
  children: ReactNode;
}) {
  const { isDark } = useTheme();
  const { width: screenW, height: screenH } = useWindowDimensions();

  const top = useSharedValue(screenH);
  const height = useSharedValue(Math.round(screenH / 2));
  const side = useSharedValue(22);
  const grow = useSharedValue(GROW_FROM);
  const drop = useSharedValue(0);

  // Placed at once the first time, then from place to place on the spring.
  const placed = useRef(false);
  const there = place !== null;
  const toTop = place?.top ?? 0;
  const toHeight = place?.height ?? 0;
  const toSide = place?.side ?? 0;
  useEffect(() => {
    if (!there) return;
    if (!placed.current) {
      placed.current = true;
      top.set(toTop);
      height.set(toHeight);
      side.set(toSide);
      grow.set(withTiming(1, { duration: GROW_MS, easing: Easing.out(Easing.cubic) }));
      return;
    }
    top.set(withSpring(toTop, GLIDE));
    height.set(withSpring(toHeight, GLIDE));
    side.set(withSpring(toSide, GLIDE));
  }, [there, toTop, toHeight, toSide, top, height, side, grow]);

  // Told once, when it's off the screen.
  const [gone, setGone] = useState(false);
  const told = useRef(false);
  useEffect(() => {
    if (!leaving) return;
    drop.set(withTiming(1, { duration: DROP_MS, easing: Easing.in(Easing.cubic) }, finished => {
      if (finished) runOnJS(setGone)(true);
    }));
  }, [leaving, drop]);
  useEffect(() => {
    if (!gone || told.current) return;
    told.current = true;
    onGone();
  }, [gone, onGone]);

  const box = useAnimatedStyle(() => ({
    top: top.get(),
    height: height.get(),
    width: screenW - side.get() * 2,
    left: side.get(),
    transform: [{ translateY: drop.get() * (screenH - top.get() + 40) }, { scale: grow.get() }],
  }));

  return (
    <Reanimated.View style={[styles.pane, box]} pointerEvents={leaving ? "none" : "auto"}>
      {GLASS
        ? <SheetBacking radius={PANE_RADIUS} />
        : <View style={[StyleSheet.absoluteFill, styles.solid, { backgroundColor: isDark ? NEU_BG_DARK : NEU_BG }]} />}
      <PaneGlow color={glow} />
      {GLASS ? <GlassSurface style={[StyleSheet.absoluteFill, styles.glass]}>{null}</GlassSurface> : null}
      {/* What it says is cut off at the pop-up's edges as they move. The glass
          never is (components/GlassButton.tsx). */}
      <View style={[StyleSheet.absoluteFill, styles.clip]}>{children}</View>
      {footer}
      <SheetCloseButton onPress={onClose} />
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  pane:  { position: "absolute" },
  glass: { borderRadius: PANE_RADIUS },
  clip:  { borderRadius: PANE_RADIUS, overflow: "hidden" },
  // Below iOS 26: a solid card, lifted off the dim.
  solid: { borderRadius: PANE_RADIUS, shadowColor: "#000", shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.3, shadowRadius: 24 },
  // Off two opposite corners, so the middle, where the words are, stays plain.
  washTop:  { position: "absolute", top: -110, right: -90 },
  washFoot: { position: "absolute", bottom: -130, left: -110 },
});
