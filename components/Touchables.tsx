// The app's touchables, and its switch: React Native's own, each tap through
// the gate that lets one tap at a time into the app (utils/tapGate.ts). Every
// button is one of these (BounceButton and GlassButton too), and every switch
// (AppSwitch), never React Native's straight from "react-native"
// (scripts/verify-one-tap.ts fails on one), or a quick second tap could open a
// second pop-up, push a page twice or ask two questions at once. So does the
// keyboard's return key, by TextInput below.
//
// Each is React Native's with one more prop, `repeat`, for a tap made several
// times in a row in place: a set's tick, + and −, Focus Mode's ‹ ›, a filter
// chip. It holds every other button but never another repeat one, so a run of
// them all land, and a button's hold still stops it. Only onPress and onLongPress are held back; a press's look
// (onPressIn, onPressOut) is left alone, so a held tap still shows under the
// finger and does nothing else, no haptic either (the button's own, in what's
// held back). A ref passes straight through to React Native's (Reanimated's
// createAnimatedComponent, a measure).

import type { ComponentProps } from "react";
import {
  Pressable as NativePressable,
  Switch as NativeSwitch,
  TextInput as NativeTextInput,
  TouchableOpacity as NativeTouchableOpacity,
  TouchableWithoutFeedback as NativeTouchableWithoutFeedback,
} from "react-native";

import { gated } from "../utils/tapGate";

type Repeat = {
  /** A tap made several times in a row in place (a set's tick, + and −): it
   *  holds every other button but never another repeat one, and a button's
   *  hold still stops it. Never on one that opens, pushes, asks or saves, or
   *  whose tap moves what's under the finger (Add Set, a chip that shuts). */
  repeat?: boolean;
};

export function TouchableOpacity({ onPress, onLongPress, repeat = false, ...rest }: ComponentProps<typeof NativeTouchableOpacity> & Repeat) {
  return <NativeTouchableOpacity {...rest} onPress={gated(onPress, repeat)} onLongPress={gated(onLongPress, repeat)} />;
}

export function Pressable({ onPress, onLongPress, repeat = false, ...rest }: ComponentProps<typeof NativePressable> & Repeat) {
  return <NativePressable {...rest} onPress={gated(onPress, repeat)} onLongPress={gated(onLongPress, repeat)} />;
}

export function TouchableWithoutFeedback({ onPress, onLongPress, repeat = false, ...rest }: ComponentProps<typeof NativeTouchableWithoutFeedback> & Repeat) {
  return <NativeTouchableWithoutFeedback {...rest} onPress={gated(onPress, repeat)} onLongPress={gated(onLongPress, repeat)} />;
}

/** React Native's switch (AppSwitch draws it), its flip through the gate: one
 *  flipped while the hold is on springs back, its value not taken (React
 *  Native puts a switch back to its `value` when the change isn't), so a quick
 *  double flip can't ask a question twice. Its change is `onValueChange`
 *  alone: an `onChange` beside it would take the hold first and leave it
 *  held. */
export function Switch({ onValueChange, repeat = false, ...rest }: Omit<ComponentProps<typeof NativeSwitch>, "onChange"> & Repeat) {
  return <NativeSwitch {...rest} onValueChange={gated(onValueChange, repeat)} />;
}

/** React Native's text box, its return key (onSubmitEditing: sending a code,
 *  saving, going on to the next box) through the gate as a button's tap is, so
 *  return twice, or return and the page's own Send, does it once. Every box
 *  with a return key is this one; any other may be either. */
export function TextInput({ onSubmitEditing, ...rest }: ComponentProps<typeof NativeTextInput>) {
  return <NativeTextInput {...rest} onSubmitEditing={gated(onSubmitEditing, false)} />;
}
