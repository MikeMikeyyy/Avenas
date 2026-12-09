// The session notes card's Save: a round glass button standing on the keyboard
// under the card's right corner, where the keyboard's down key is for every
// other field (user requests, 2026-12-08). The Workout tab's card and Log
// Workout's share it; each mounts it while its card is there.
//
// A tap does what the down key did there: the keyboard away and the card
// closed (the screen's `closeNotes`). Nothing more is saved by it: the note is
// kept as it's typed, and a tap off the card keeps it just the same. It says
// so ("i want users to know they are saving the session notes").
//
// It began as the keyboard tools' own key in the app's green with white words,
// which was hard to read, and square under the card ("the save button is hard
// to read, can we change it? possibly a glass button", "and round it more").
// Glass can't go in the tools' row: the row fades in and out with the
// keyboard, and glass draws wrongly under a fading parent. So it's a view of
// its own. It rides the keyboard by a transform, as the tools do, and comes
// and goes by growing from nothing and shrinking back, as the menu on the + of
// the same page does (components/GlassMenu.tsx), on a clock of its own so it
// has gone before its card is unmounted however long the keyboard takes. With
// no keyboard up it's no size at all. A glass button that changes size as
// it's tapped takes no press effect (`still`, components/GlassButton.tsx): the
// tap's haptic is its answer.
//
// Its glass stands on the page's own colour under a pop-up's dim, as a
// sheet's and that menu's do (SheetBacking), so the dimmed page it floats over
// doesn't show through it (user pick, 2026-12-08, "yea do B": of three round
// glass looks tapped onto the real button on the phone, plain glass, this one
// and Save Workout's slate glass, since how glass reads over the dimmed page
// couldn't be seen from the machine it was written on). One letter was given,
// so it's the same on dark as on light.

import { useEffect } from "react";
import { Platform, StyleSheet, Text } from "react-native";
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";

import GlassButton from "./GlassButton";
import { SheetBacking } from "./SheetChrome";
import { APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { PILL_SHADOW } from "../constants/buttons";
import { BAR_INSET_X, KEYBOARD_TOOLS_GAP, NOTES_SAVE_H } from "../constants/floatingBars";
import { useTheme } from "../contexts/ThemeContext";

/** It grows in slowing down and shrinks away gathering speed, as the card it
 *  belongs to does. */
const COME = { duration: 220, easing: Easing.out(Easing.cubic) };
const GO = { duration: 200, easing: Easing.in(Easing.cubic) };
/** Rising with the keyboard, it's full size by this much of the keyboard's way
 *  up (and starts to go at the same point on its way down). */
const FULL_BY = 1 / 3;

export default function NotesSaveKey({ open, onPress }: {
  /** The card is open. False while it closes: the button shrinks away. */
  open: boolean;
  /** Puts the keyboard away and closes the card. */
  onPress: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { height: keyboardY, progress: keyboardUp } = useReanimatedKeyboardAnimation();

  // How much of its size it is on its own clock: 1 with the card open, 0 as it
  // closes. What's drawn is the lesser of that and how far up the keyboard is.
  const present = useSharedValue(0);
  useEffect(() => {
    present.set(withTiming(open ? 1 : 0, open ? COME : GO));
  }, [open, present]);

  // On the keyboard, where the tools ride (a move listed before a scale is in
  // whole points).
  const rideStyle = useAnimatedStyle(() => {
    const size = Math.min(present.get(), Math.min(1, keyboardUp.get() / FULL_BY));
    return { transform: [{ translateY: keyboardY.get() }, { scale: size }] };
  });

  // The keyboard's tools are iOS's alone.
  if (Platform.OS !== "ios") return null;

  return (
    <Reanimated.View pointerEvents={open ? "box-none" : "none"} style={[styles.ride, rideStyle]}>
      {/* Behind the glass, never on it. */}
      <SheetBacking radius={NOTES_SAVE_H / 2} />
      <GlassButton
        pill
        still
        size={NOTES_SAVE_H}
        onPress={onPress}
        contentStyle={styles.content}
        solidStyle={PILL_SHADOW}
        accessibilityLabel="Save session notes"
      >
        <Text style={[styles.words, { color: t.tp }]}>Save</Text>
      </GlassButton>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  // Its right edge the card's (and a rest timer's above it), on the tools'
  // line over the keyboard.
  ride:    { position: "absolute", right: BAR_INSET_X, bottom: KEYBOARD_TOOLS_GAP, zIndex: 999 },
  // A little more room at its ends than a pill's own 16, for one short word.
  content: { paddingHorizontal: 22 },
  words:   { fontFamily: FontFamily.bold, fontSize: 16, letterSpacing: 0.3 },
});
