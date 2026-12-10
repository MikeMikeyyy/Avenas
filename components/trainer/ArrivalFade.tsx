// What comes with a message sent from the box (its time, a reply's quote, a
// new day's heading): hidden while the message flies in from the box
// (components/trainer/ChatThreadView.tsx), then faded in as it lands, so only
// the bubble moves. Kept in place while hidden, so the row is laid out as it
// will be and the bubble's spot is where it lands.

import { type ReactNode, useEffect } from "react";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

/** How long it takes to come in once its message has landed. */
const ARRIVAL_FADE_MS = 180;

export default function ArrivalFade({ arriving, children }: {
  /** Its message is still flying in (true), or has just landed (false). */
  arriving: boolean;
  children: ReactNode;
}) {
  const shown = useSharedValue(arriving ? 0 : 1);
  useEffect(() => {
    shown.set(withTiming(arriving ? 0 : 1, { duration: arriving ? 0 : ARRIVAL_FADE_MS }));
  }, [arriving, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
