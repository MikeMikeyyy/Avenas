// A line round a button in the app's green and its blue, the two flowing along
// it from one side to the other and back, with a soft glow of them round it.
// Complete Workout's (user request, 2026-12-12: "a nice green and blue gradient
// outline on the button, but i want it to be animated and smoothly flow across
// and back"), in the colours the app tour rings a page's tab with
// (ICON_GRADIENT.line, constants/theme.ts).
//
// What flows is a strip of the two colours, a few buttons long, sliding behind
// a mask the shape of the line and its glow. iOS draws each of them once, and
// from then on only moves the strip. The mask is plain views with borders, so
// it takes the button's size by itself, and keeps to it while that's changing
// (focus mode's narrows as the tab bar tucks away).
//
// It goes last inside the view the button's drawn in, and lies on its edge.
// `apart`, it stands a little off it: for a green button, which the green end
// is lost against, and for glass, which nothing's ever drawn on
// (components/GlassButton.tsx).
//
// It flows only while it's on the screen. A workout is an hour with this at
// the foot of the page, and whatever moves keeps the phone drawing.

import { useEffect, useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions, type ViewInstance } from "react-native";
import Reanimated, {
  Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";

import MaskedView from "./MaskedView";
import { PILL_RADIUS, glowBands, glowOpacity } from "../constants/buttons";
import { ICON_GRADIENT } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";

/** The line, and how much of it is over the button, so none of the page shows
 *  between the two. */
const LINE = 2.5;
const OVER = 1;
/** How far off the button it stands when it's apart from it. */
const APART = 3;
/** How far its glow reaches, how strong it is beside the line, and how fast it
 *  falls away: strong close in and fading as it goes out (user request,
 *  2026-12-12). With a slower fall it read as one even haze. Light has less
 *  of it, and closer in: on the pale page it's far more noticeable (the same
 *  day, asked for twice). */
const GLOW_REACH = 11;
const GLOW_LIGHT = { strength: 0.52, falloff: 3.5 };
const GLOW_DARK = { strength: glowOpacity(0.8, true), falloff: 3 };

/** From the one colour to the other along the strip: about three quarters of
 *  a button, so there's always some of both. */
const STRIDE = 280;
/** How far they flow before they turn back: the one colour to the next of the
 *  same, so a button that's held still (Reduce Motion) looks no different. */
const TRAVEL = STRIDE * 2;
const CROSS_MS = 4200;
const FLOW = { duration: CROSS_MS, easing: Easing.inOut(Easing.sin) };

/** How often it looks whether it's on the screen. */
const LOOK_MS = 500;

/** Left to right along the strip. */
const ALONG = { start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 } };

export default function FlowOutline({ apart = false, flowing = true }: {
  /** Stands off the button, rather than on its edge. */
  apart?: boolean;
  /** False holds it where it is: its page isn't the one open. */
  flowing?: boolean;
}) {
  const { isDark } = useTheme();
  const { width: screenW, height: screenH } = useWindowDimensions();

  // ── Whether it's seen ──────────────────────────────────────────────────────

  const box = useRef<ViewInstance>(null);
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    if (!flowing) return;
    const look = () => box.current?.measureInWindow((_x, y, _w, h) => setOnScreen(h > 0 && y < screenH && y + h > 0));
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [flowing, screenH]);

  // ── The flow ───────────────────────────────────────────────────────────────

  const at = useSharedValue(0);
  const moves = flowing && onScreen;
  useEffect(() => {
    if (!moves) return;
    // From wherever it was held, back to the start first, so it never jumps.
    at.set(withSequence(
      withTiming(0, { ...FLOW, duration: CROSS_MS * at.get() }),
      withRepeat(withTiming(1, FLOW), -1, true),
    ));
    return () => cancelAnimation(at);
  }, [moves, at]);
  const flow = useAnimatedStyle(() => ({ transform: [{ translateX: TRAVEL * (at.get() - 1) }] }));

  // The strip: long enough to reach across any button from either end of its
  // way.
  const [green, blue] = ICON_GRADIENT.line;
  const strides = Math.ceil((screenW + TRAVEL) / STRIDE);
  const more = Array.from({ length: strides - 1 }, (_, i) => (i % 2 === 0 ? green : blue));

  // ── Its shape ──────────────────────────────────────────────────────────────

  // How far out from the button's edge the line reaches, and everything does.
  const line = (apart ? APART : -OVER) + LINE;
  const room = line + GLOW_REACH;
  const glow = isDark ? GLOW_DARK : GLOW_LIGHT;
  const bands = [
    ...glowBands(GLOW_REACH, glow.strength, glow.falloff).map(({ width, opacity }) => ({ out: line + width, width, opacity })),
    { out: line, width: LINE, opacity: 1 },
  ];

  return (
    <View ref={box} pointerEvents="none" style={[styles.place, { top: -room, left: -room, right: -room, bottom: -room }]}>
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={
          <View style={StyleSheet.absoluteFill}>
            {bands.map(({ out, width, opacity }) => {
              const inset = room - out;
              return (
                <View
                  key={out}
                  style={[styles.band, { top: inset, left: inset, right: inset, bottom: inset, borderWidth: width, opacity }]}
                />
              );
            })}
          </View>
        }
      >
        <Reanimated.View style={[styles.strip, { width: strides * STRIDE }, flow]}>
          <LinearGradient colors={[green, blue, ...more]} start={ALONG.start} end={ALONG.end} style={StyleSheet.absoluteFill} />
        </Reanimated.View>
      </MaskedView>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: "absolute" },
  // Clipped, so iOS draws the border itself and redraws nothing as the button
  // changes size. Its colour's never seen: in a mask only how solid it is
  // counts.
  band:  { position: "absolute", overflow: "hidden", borderRadius: PILL_RADIUS, borderColor: "black" },
  strip: { position: "absolute", top: 0, left: 0, bottom: 0 },
});
