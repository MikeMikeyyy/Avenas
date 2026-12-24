import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import Reanimated, { useSharedValue, useAnimatedStyle, useAnimatedReaction, withTiming, runOnJS } from "react-native-reanimated";

/** How long a card takes to fade as it comes and goes. */
export const CARD_FADE_MS = 200;
/** How long it takes to open or shut. */
export const CARD_GROW_MS = 280;

interface CollapsibleCardProps {
  isCollapsing: boolean;
  onCollapsed: () => void;
  expanding?: boolean;
  naturalHeight?: number;
  /** The card's frame in its parent (the scroll content, where cards are listed). */
  onLayout?: (e: LayoutChangeEvent) => void;
  children: React.ReactNode;
}

// height.value >= 0  → constrained to that height (animating or collapsing)
// height.value  < 0  → unconstrained, view sizes to content
export default function CollapsibleCard({ isCollapsing, onCollapsed, expanding = false, naturalHeight, onLayout, children }: CollapsibleCardProps) {
  const height = useSharedValue(expanding ? 0 : -1);
  const opacity = useSharedValue(expanding ? 0 : 1);
  const savedHeight = useRef(0);
  const started = useRef(false);
  const expandDone = useRef(false);
  const onCollapsedRef = useRef(onCollapsed);
  // Kept up after each commit, never written during render (which kept the
  // React Compiler off the card).
  useLayoutEffect(() => { onCollapsedRef.current = onCollapsed; });

  // On New Architecture, Reanimated claims ownership of height/opacity/overflow so a
  // plain-style fallback on Reanimated.View is stripped before the worklet binds.
  // Wrapping in a plain View means React applies height:0 before Reanimated exists.
  // We only flip to "live" once the worklet has actually started driving the inner
  // height — otherwise lifting the outer height:0 before Reanimated has bound causes
  // a 1-frame flash of the children at full natural height.
  const [phase, setPhase] = useState<"hidden" | "live">(expanding ? "hidden" : "live");

  const animatedStyle = useAnimatedStyle(() => {
    if (height.value < 0) return {};
    return { height: height.value, opacity: opacity.value, overflow: "hidden" };
  });

  useAnimatedReaction(
    () => height.value > 0,
    (animating, prev) => {
      if (animating && !prev) runOnJS(setPhase)("live");
    },
  );

  useEffect(() => {
    if (expanding && naturalHeight != null && naturalHeight > 0 && !expandDone.current) {
      expandDone.current = true;
      savedHeight.current = naturalHeight;
      // get() / set() in effects: the React Compiler reads a `.value =` here as
      // changing something React holds.
      opacity.set(withTiming(1, { duration: CARD_FADE_MS }));
      height.set(withTiming(naturalHeight, { duration: CARD_GROW_MS }, finished => {
        if (finished) height.value = -1;
      }));
    }
  }, [naturalHeight]);

  useEffect(() => {
    if (isCollapsing && !started.current) {
      started.current = true;
      const h = savedHeight.current;
      if (h > 0) {
        height.set(h);
        opacity.set(withTiming(0, { duration: CARD_FADE_MS }));
        height.set(withTiming(0, { duration: CARD_GROW_MS }, finished => {
          if (finished) runOnJS(onCollapsedRef.current)();
        }));
      } else {
        runOnJS(onCollapsedRef.current)();
      }
    }
  }, [isCollapsing]);

  return (
    <View style={phase === "hidden" ? { height: 0, overflow: "hidden" } : undefined} onLayout={onLayout}>
      <Reanimated.View
        style={animatedStyle}
        onLayout={e => {
          const h = e.nativeEvent?.layout?.height;
          if (h != null && h > 0 && height.value < 0) savedHeight.current = h;
        }}
      >
        {children}
      </Reanimated.View>
    </View>
  );
}
