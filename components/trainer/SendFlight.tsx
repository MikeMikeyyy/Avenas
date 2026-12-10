// A message sent from a chat's box flying to its place in the thread (user
// request, 2026-12-10, after Instagram's: it used to show only once the
// server had it, and then at once). ChatThreadView draws this over the page:
// the words stay where they were in the box until the message's row is laid
// out (ChatBubble's `onPlaced`, the row drawn but not shown: `arriving`),
// then they lift off as they were typed and turn into the bubble on the way
// to its row, landing on it. Meanwhile the rows over it move up to make room
// (`glideFor`) and the box folds back to its height, in the same motion, so
// nothing in the thread jumps.
//
// The look is the user's pick (2026-12-10, of four tried on the phone): the
// words turning into the bubble ("Morph"; not "Rise", the bubble in its
// colour lifting off from where the words were), easing to a stop ("Smooth";
// not "Bouncy", a little past and back).
//
// Nothing in a thread's rows may animate its own size on the UI thread: the
// rows carry `glideFor`'s transition, and a view with a layout transition
// doesn't follow a size tween inside it (components/ExpandReveal.tsx).

import { type ReactNode, useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing, Extrapolation, cancelAnimation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming,
  type ILayoutAnimationBuilder, type LayoutAnimationsValues, type SharedValue,
} from "react-native-reanimated";

import { FontFamily } from "../../constants/theme";
import { BUBBLE_PAD_X, BUBBLE_PAD_Y, type BubbleFrame } from "./ChatBubble";

/** A message sent from the box on its way to its row. Frames are in the
 *  thread view's own points. */
export type Flight = {
  /** Its row's key: the message's localId. */
  key: string;
  text: string;
  /** Where its words were in the box (the text field itself). */
  from: BubbleFrame;
  /** What the box held then (its reply bar and field), which it folds back
   *  from as the message flies. */
  boxH: number;
  /** Where its bubble lands, once its row is laid out (the box folded back). */
  to: BubbleFrame | null;
};

/** The flight, the rows making room and the box folding back: one length,
 *  easing to a stop. */
const FLIGHT = { duration: 380, easing: Easing.out(Easing.cubic) };

/** As parts of the way: the words go over its first half as the bubble comes
 *  in, crossing, so the words turn into the bubble. */
const WORDS_OUT = [0, 0.5];
const BUBBLE_IN = [0.1, 0.55];

/** To `to`, in step with a message sent. */
export function moveTo(to: number, done?: (finished?: boolean) => void) {
  "worklet";
  return withTiming(to, FLIGHT, done);
}

/**
 * The thread's rows moving up to make room for a message sent from the box,
 * in step with it, while `on` is 1 (one's on its way). Every other change in
 * the thread (a message of theirs, a reaction, "Seen") is drawn at once, as
 * it always was: Reanimated takes a row's transition from its last render,
 * too late to switch one on for the send's own, so it stays on every row and
 * goes straight to the end unless a send is landing. Every key is given each
 * time, as a change mid-glide merges into the one running.
 */
export function glideFor(on: SharedValue<number>): ILayoutAnimationBuilder {
  const glide = (values: LayoutAnimationsValues) => {
    "worklet";
    const x = values.targetOriginX;
    const y = values.targetOriginY;
    const w = values.targetWidth;
    const h = values.targetHeight;
    const now = { duration: 0 };
    const gliding = on.get() === 1;
    return {
      // The list is inverted: a row's top on screen is its far end in the
      // list. Kept where it was as the row changes height (its time moving
      // on to the new message), so its words never jump.
      initialValues: { originX: x, originY: gliding ? values.currentOriginY + values.currentHeight - h : y, width: w, height: h },
      animations: {
        originX: withTiming(x, now),
        originY: gliding ? moveTo(y) : withTiming(y, now),
        width: withTiming(w, now),
        height: withTiming(h, now),
      },
    };
  };
  return { build: () => glide };
}

type Props = {
  flight: Flight;
  /** Its bubble as it'll be in its row (ChatBubble's lifted copy at its
   *  width there); null until the row is laid out. */
  bubble: ReactNode;
  /** The box's words' colour. */
  color: string;
  /** It's off: the box folds back with it. */
  onTakeOff: (key: string) => void;
  /** It's there: the row shows and this goes. */
  onLanded: (key: string) => void;
};

export default function SendFlight(props: Props) {
  const { flight, color } = props;
  const { to } = flight;
  if (!to) {
    // Its row isn't laid out yet (a frame or two): the words stay put.
    return (
      <View pointerEvents="none" style={[styles.at, { left: flight.from.x, top: flight.from.y }]}>
        <BoxWords text={flight.text} from={flight.from} color={color} />
      </View>
    );
  }
  // Mounted only once its row is laid out: an animated style's first frame is
  // worked out on its first render, and one made before `to` was known drew
  // the bubble on its row for a frame, the words gone, before it took off.
  return <Flying {...props} to={to} />;
}

/** The box's words as they were: the field's size, its last lines showing (a
 *  long message scrolls in the box), in its font and colour. */
function BoxWords({ text, from, color }: { text: string; from: BubbleFrame; color: string }) {
  return (
    <View style={[styles.words, { width: from.width, height: from.height }]}>
      <Text style={[styles.wordsText, { color }]}>{text}</Text>
    </View>
  );
}

function Flying({ flight, to, bubble, color, onTakeOff, onLanded }: Props & { to: BubbleFrame }) {
  const { key, text, from } = flight;
  // Where the bubble starts: its words' last line on the box's last line (the
  // line just typed, where the eye is), starting where the box's words did.
  const start = { x: from.x - BUBBLE_PAD_X, y: from.y + from.height - (to.height - BUBBLE_PAD_Y) };
  const dx = start.x - to.x;
  const dy = start.y - to.y;
  /** How far along it is, 0 to 1. */
  const way = useSharedValue(0);

  useEffect(() => {
    if (Math.hypot(dx, dy) < 1) {
      onLanded(key);
      return;
    }
    onTakeOff(key);
    way.set(moveTo(1, finished => {
      "worklet";
      if (finished) runOnJS(onLanded)(key);
    }));
    return () => cancelAnimation(way);
  }, [dx, dy, key, way, onLanded, onTakeOff]);

  const flyStyle = useAnimatedStyle(() => {
    const left = 1 - way.get();
    return { transform: [{ translateX: dx * left }, { translateY: dy * left }] };
  });
  const wordsStyle = useAnimatedStyle(() => ({ opacity: interpolate(way.get(), WORDS_OUT, [1, 0], Extrapolation.CLAMP) }));
  const bubbleStyle = useAnimatedStyle(() => ({ opacity: interpolate(way.get(), BUBBLE_IN, [0, 1], Extrapolation.CLAMP) }));

  return (
    <Animated.View pointerEvents="none" style={[styles.at, { left: to.x, top: to.y, width: to.width }, flyStyle]}>
      <Animated.View style={bubbleStyle}>{bubble}</Animated.View>
      <Animated.View style={[styles.at, { left: from.x - start.x, top: from.y - start.y }, wordsStyle]}>
        <BoxWords text={text} from={from} color={color} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  at:        { position: "absolute" },
  // ChatThreadView's text field: its font and size, no line height of its own.
  words:     { overflow: "hidden", justifyContent: "flex-end" },
  wordsText: { fontFamily: FontFamily.regular, fontSize: 15 },
});
