// A number in a small circle: an exercise's place in its workout (on its card)
// or how many exercises a program's day holds (the builder's day headings),
// raised; or, `wash`, flat in a faded green, in the pop-ups.
//
// Raised, it's a NeuCard, whose edge on light mode is a white highlight. On the
// white cards these sit on that edge vanished, and only a faint shadow was left
// of the circle (user report, 2026-10-29). So on light it takes the app's
// hairline instead: a soft outline, as dark mode's faint white edge already
// gives it (user pick: keep the raised white circle, outline it; dark mode
// unchanged).
//
// `wash` is the pop-ups' (user request, 2026-11-12: the reorder sheet's white
// circles to match the Workout Summary's faded green ones): a Workout
// Summary's days, every reorder sheet's rows, and a custom exercise's steps.
// The number is in the accent's words' ink (accentTextColor): plain ACCT on
// the faded green was about 1.5:1 in light mode, hard to make out, the deeper
// green about 5:1. `muted` is a rest day's: a grey circle, the secondary ink.
//
// Raised, on iOS 26 it's glass on the card's pale fill, the number in the
// page's own ink (user request and pick D of four tried on the phone,
// 2026-12-23: "our number order of exercises we make that glass, not sure what
// colour, or what colour text either"; not picked: the same with a green
// number, mint glass with a green number, the green buttons' glass with a
// white one). Below iOS 26 it's the raised circle, its number green. `flat`
// keeps the raised one in something that fades; `gone` dissolves the glass as
// its card is taken away. With `onPress` it's a button, as the exercise's name
// beside it is (the same user request: "if we click on it it is the same as
// clicking the text").

import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import BounceButton from "./BounceButton";
import GlassOrb from "./GlassOrb";
import { GLASS } from "./GlassButton";
import NeuCard from "./NeuCard";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, accentTextColor } from "../constants/theme";

/** An exercise's name on its card: 22pt Nunito Bold, its own line (the font's
 *  ascent and descent, 1.364 em) 30pt. A badge beside it stands in a box this
 *  high, centred in it, so it's centred on the name's first line however many
 *  the name takes (user request, 2026-12-23). */
export const EXERCISE_NAME_LINE = 30;
/** The card header that holds them: the badge's height, the name's first line
 *  centred in it, as it was when the row centred everything. */
export const EXERCISE_HEADER: ViewStyle = {
  flexDirection: "row",
  alignItems: "flex-start",
  minHeight: 32,
  paddingTop: (32 - EXERCISE_NAME_LINE) / 2,
};
/** Something else in that header (its ···), centred on the name's first line. */
export const ON_FIRST_LINE: ViewStyle = { height: EXERCISE_NAME_LINE, justifyContent: "center" };

/** Nunito Bold's digits sit 0.024 em above the middle of their line (measured
 *  off the font: 715 high, 10 below the baseline, in an ascent of 1011 and a
 *  descent of 353): dropped by that, they're centred in the circle. */
const DIGIT_DROP = 0.024;

/** A `wash` badge's faded green: see-through, so it sits on a glass sheet as it
 *  does on a card. */
const WASH = `${ACCT}24`;

export default function NumberBadge({ n, isDark, size = 32, wash = false, muted = false, flat = false, gone, onPress, accessibilityLabel, firstLine }: {
  n: number;
  isDark: boolean;
  /** Its diameter: 32 beside an exercise's name, 28 in a day's heading, 26 on
   *  a Workout Summary's days, 24 on a custom exercise's steps. */
  size?: number;
  /** Flat, in a faded green: the pop-ups' (see the top of this file). */
  wash?: boolean;
  /** With `wash`, a rest day's: grey, the number in the secondary ink. */
  muted?: boolean;
  /** Raised, no glass: in something that fades by its opacity (a guide's
   *  picture, the tour, onboarding, a card that comes and goes in a reveal). */
  flat?: boolean;
  /** Its card is being taken away (CollapsibleCard): the glass dissolves. */
  gone?: boolean;
  /** A tap on it: what a tap on the name beside it does. */
  onPress?: () => void;
  accessibilityLabel?: string;
  /** Beside an exercise's name in an EXERCISE_HEADER: centred on its first line. */
  firstLine?: boolean;
}) {
  const badge = drawBadge(n, isDark, size, wash, muted, flat, gone);
  const tappable = onPress ? (
    <BounceButton onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      {badge}
    </BounceButton>
  ) : badge;
  return firstLine ? <View style={ON_FIRST_LINE}>{tappable}</View> : tappable;
}

function drawBadge(n: number, isDark: boolean, size: number, wash: boolean, muted: boolean, flat: boolean, gone: boolean | undefined) {
  const box = { width: size, height: size };
  const numberSize = size <= 24 ? styles.small : null;
  const drop = { transform: [{ translateY: (size <= 24 ? 12 : 13) * DIGIT_DROP }] };
  if (wash) {
    const t = isDark ? APP_DARK : APP_LIGHT;
    return (
      <View style={[styles.inner, box, { borderRadius: size / 2, backgroundColor: muted ? t.field : WASH }]}>
        <Text style={[styles.text, numberSize, drop, { color: muted ? t.ts : accentTextColor(isDark) }]}>{n}</Text>
      </View>
    );
  }
  if (GLASS && !flat) {
    const t = isDark ? APP_DARK : APP_LIGHT;
    return (
      <GlassOrb size={size} color={ACCT} fill={t.cardCtrl} colors={[t.cardCtrl, t.cardCtrl]} glow={null} gone={gone}>
        <Text style={[styles.text, numberSize, drop, { color: t.tp }]}>{n}</Text>
      </GlassOrb>
    );
  }
  return (
    <NeuCard dark={isDark} radius={size / 2} style={box} innerStyle={[styles.inner, box, !isDark && styles.outline]}>
      <Text style={[styles.text, numberSize, drop, { color: ACCT }]}>{n}</Text>
    </NeuCard>
  );
}

const styles = StyleSheet.create({
  inner:   { alignItems: "center", justifyContent: "center" },
  // In place of NeuCard's white edge (its clip layer's 1pt border).
  outline: { borderColor: APP_LIGHT.div },
  text:    { fontFamily: FontFamily.bold, fontSize: 13 },
  small:   { fontSize: 12 },
});
