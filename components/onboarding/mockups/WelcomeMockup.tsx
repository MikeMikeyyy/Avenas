import { View, StyleSheet } from "react-native";
import { useEffect } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Reanimated, {
  useSharedValue, useAnimatedStyle, useReducedMotion, withTiming, withSequence, cancelAnimation, Easing,
} from "react-native-reanimated";

import MaskedView from "../../MaskedView";
import { LOGO_SHINE } from "../../../constants/theme";

// The new mint AV mark. Home's top-left logo is still assets/images/logo.png.
const logo = require("../../../assets/images/av-clear-transparent.png");

// Welcome hero visual: the logo on its own (user pick, 2026-11-27, option B of
// the Onboarding Redesign canvas's first-page row). It sat on a white disc,
// which squeezed the wide mark into a 92pt square (92 × 49 on screen); alone
// it's drawn at its own shape. A soft green light behind it (option D) was
// tried and taken off the same day: the user wanted the logo alone.
//
// It holds still, and every few seconds a white shimmer passes through it, seen
// only through the letters (user request, the same day: in place of the gentle
// bob up and down it had). A timer starts each pass, so nothing runs in
// between, and only while the page is on show; never under Reduce Motion, as
// the exercise chart's gold glint.
interface MockupProps {
  /** Unused since the disc went: the mark is the same in both themes. */
  dark: boolean;
  active: boolean;
}

/** The mark's own shape: 986 × 526. */
const LOGO_W = 180;
const LOGO_H = Math.round((LOGO_W * 526) / 986);
/** How far below the middle of its room it sits, nearer the words (user
 *  request, 2026-11-27): still inside its box, so the page's fit is unchanged. */
const LOWER = 28;
/** The shimmer: how often it comes round, how soon after the page comes up it
 *  first does, and how long a pass takes. */
const SHINE_EVERY_MS = 8000;
const SHINE_FIRST_MS = 900;
const SHINE_MS = 1100;
/** The band of light: its width, and how far past the mark it reaches above
 *  and below, so its slant covers the letters' full height. */
const BAND_W = 56;
const BAND_REACH = 40;
/** Its slant, the light falling as a glint does. */
const BAND_SLANT = "20deg";

export default function WelcomeMockup({ active }: MockupProps) {
  const enter = useSharedValue(0);
  const shine = useSharedValue(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    enter.set(active ? withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) }) : 0);
  }, [active, enter]);

  useEffect(() => {
    if (!active || reduceMotion) return;
    let timer = setTimeout(function next() {
      shine.set(withSequence(
        withTiming(0, { duration: 0 }),
        withTiming(1, { duration: SHINE_MS, easing: Easing.inOut(Easing.sin) }),
      ));
      timer = setTimeout(next, SHINE_EVERY_MS);
    }, SHINE_FIRST_MS);
    return () => {
      clearTimeout(timer);
      cancelAnimation(shine);
      shine.set(0);
    };
  }, [active, reduceMotion, shine]);

  const logoStyle = useAnimatedStyle(() => ({
    opacity: enter.get(),
    transform: [{ translateY: LOWER }, { scale: 0.86 + enter.get() * 0.14 }],
  }));
  // From clear of the mark's left to clear of its right: at rest (0) it waits
  // off to the left, unseen through the mask.
  const bandStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -BAND_W * 1.5 + shine.get() * (LOGO_W + BAND_W * 3) },
      { rotate: BAND_SLANT },
    ],
  }));

  return (
    <View style={styles.wrap}>
      <Reanimated.View style={logoStyle}>
        <View style={styles.logoBox}>
          <Image source={logo} style={styles.logo} contentFit="contain" accessibilityLabel="Avenas" />
          {/* The shimmer, seen only through the mark's own shape. */}
          <MaskedView
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            maskElement={<Image source={logo} style={styles.logo} contentFit="contain" />}
          >
            <Reanimated.View style={[styles.band, bandStyle]}>
              <LinearGradient
                colors={[`${LOGO_SHINE}00`, `${LOGO_SHINE}B3`, `${LOGO_SHINE}00`]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Reanimated.View>
          </MaskedView>
        </View>
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap:    { width: 280, height: 220, alignItems: "center", justifyContent: "center" },
  logoBox: { width: LOGO_W, height: LOGO_H },
  logo:    { width: LOGO_W, height: LOGO_H },
  // In points, reaching past the mark above and below (never a percentage).
  band:    { position: "absolute", left: 0, top: -BAND_REACH, width: BAND_W, height: LOGO_H + BAND_REACH * 2 },
});
