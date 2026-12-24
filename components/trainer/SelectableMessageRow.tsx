// A message's row in a chat thread, which can be ticked to delete for me
// (user request, 2026-12-06, after Instagram's). Delete for you on a held
// message starts the ticking (components/trainer/ChatThreadView.tsx): a circle
// comes in at the left of every message of theirs that can go (never mine:
// utils/chatMessages.ts canDeleteForMe), and the received ones move right to
// make room for it, mine staying put. Every row moves on the thread's one
// shared value, so they all go
// together on the UI thread. While ticking, a tap anywhere on the row ticks or
// unticks it, and nothing in it takes a touch of its own (no hold, no play, no
// photo opening).
//
// The circle is the app's own tick, red as a remove's (PersonRow's Tick; user
// pick), at the middle of the bubble rather than of the row, which the bubble
// reports as it's laid out (ChatBubble's onBubbleCenter): a name over it, or
// its time under it, would pull a tick centred on the row off the bubble.

import { type ReactNode, useCallback } from "react";
import { StyleSheet } from "react-native";
import { Pressable } from "../Touchables";
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";

import { Tick } from "./PersonRow";

/** The tick's size (PersonRow's Tick). */
const TICK = 26;
/** How far a received message moves right to make room: the tick and a gap. */
const TICK_SHIFT = TICK + 12;
/** Where a one-line bubble's middle is, until the bubble says. */
const CENTER_GUESS = 26;

export default function SelectableMessageRow({
  progress, selecting, selectable, selected, mine, onToggle, accessibilityLabel, children,
}: {
  /** 0 not ticking, 1 ticking: the circles come in, the received rows move over. */
  progress: SharedValue<number>;
  selecting: boolean;
  /** It can be ticked (canDeleteForMe): mine, one deleted (for everyone or
   *  for me), or one still sending can't, and has no circle. */
  selectable: boolean;
  selected: boolean;
  mine: boolean;
  onToggle: () => void;
  /** What the message says, for VoiceOver while ticking. */
  accessibilityLabel: string;
  /** The row, given where its bubble reports its middle. */
  children: (onBubbleCenter: (y: number) => void) => ReactNode;
}) {
  const center = useSharedValue(CENTER_GUESS);
  const onBubbleCenter = useCallback((y: number) => center.set(y), [center]);
  const shiftStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: mine ? 0 : progress.get() * TICK_SHIFT }],
  }));
  const tickStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p,
      transform: [{ translateY: center.get() - TICK / 2 }, { scale: 0.5 + 0.5 * p }],
    };
  });
  const ticking = selecting && selectable;

  return (
    <Pressable repeat
      onPress={onToggle}
      disabled={!ticking}
      // Not ticking, the row isn't a control: what's in it is, as ever.
      accessible={ticking}
      accessibilityRole={ticking ? "checkbox" : undefined}
      accessibilityState={ticking ? { checked: selected } : undefined}
      accessibilityLabel={ticking ? accessibilityLabel : undefined}
    >
      {selectable ? (
        <Animated.View pointerEvents="none" style={[styles.tick, tickStyle]}>
          <Tick on={selected} tone="remove" />
        </Animated.View>
      ) : null}
      <Animated.View style={shiftStyle} pointerEvents={selecting ? "none" : "auto"}>
        {children(onBubbleCenter)}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Moved down to the bubble's middle by its transform.
  tick: { position: "absolute", left: 0, top: 0 },
});
