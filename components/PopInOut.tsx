// Something small that comes and goes where it stands: it grows in from
// nothing with a little pop (FoldAway's) and shrinks away. Reuse and Undo on
// last time's note (components/ExerciseNotesField.tsx), and a logged workout's
// session notes, whose edit button turns into the tick in the same place
// (components/SessionNotesCard.tsx).
//
// Never faded with glass on it, only shrunk, as GlassMenu goes: the button's
// glass dissolves as it goes (GlassButton's `shown`, given by the caller, over
// GLASS_OUT_MS). Below iOS 26 the solid button fades too.

import { type ReactNode, useEffect, useState } from "react";
import Reanimated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { GLASS } from "./GlassButton";
import { POP } from "./FoldAway";

/** Shrinking away (it grows in with FoldAway's pop). */
const POP_OUT = { duration: 180, easing: Easing.in(Easing.cubic) };
/** How long a button's glass takes to dissolve as it shrinks away, or as what
 *  it's on goes (the Session Notes card closing, its own fade a little
 *  longer). */
export const GLASS_OUT_MS = 150;

/** With `leave` it's drawn only while it's shown and as it goes, so the room
 *  it held in its row closes once it has gone (Undo, beside the box); without,
 *  it keeps its place (Reuse, in the card's top row). */
export default function PopInOut({ shown, leave = false, children }: { shown: boolean; leave?: boolean; children: ReactNode }) {
  // Set as it's shown, in render, so it's there in the same frame, and one
  // shown again just as it goes stays.
  const [drawn, setDrawn] = useState(shown);
  if (shown && !drawn) setDrawn(true);
  // How much of its size it is: 1 shown, 0 gone. Kept while it isn't drawn,
  // so it grows in from nothing each time.
  const size = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    if (shown) {
      size.set(withSpring(1, POP));
      return;
    }
    size.set(withTiming(0, POP_OUT, finished => {
      if (finished && leave) runOnJS(setDrawn)(false);
    }));
  }, [shown, leave, size]);
  const popStyle = useAnimatedStyle(() => {
    const s = size.get();
    return GLASS ? { transform: [{ scale: s }] } : { opacity: Math.min(s, 1), transform: [{ scale: s }] };
  });

  if (leave && !drawn) return null;
  return (
    <Reanimated.View
      style={popStyle}
      // Going, or gone: a tap goes to what's under it.
      pointerEvents={shown ? "auto" : "none"}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
    >
      {children}
    </Reanimated.View>
  );
}
