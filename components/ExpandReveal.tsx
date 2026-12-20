// A row of content that reveals and hides itself: height 0 to its natural
// height over 280ms with a 200ms fade, the same motion as the program builder's
// CollapsibleCard, both on the UI thread.
//
// Not CollapsibleCard itself: that animates a row in once and out before
// unmounting it, so tapping again mid-animation would jump. One progress value
// driving both directions lets a second tap reverse from wherever it got to.
//
// `children` stay mounted, absolutely positioned inside a clipping view, so
// their natural height is measured once and the clip animates to it. Keep
// Reanimated layout-animation wrappers (LinearTransition) off every ancestor:
// they freeze UI-thread height tweens. `useChevron` gives the matching
// rotate style for a caller's chevron so the two move together.
//
// `fade` is optional. A reveal holding Liquid Glass (the Journal's session
// chips) leaves it out and opens by its height alone: glass draws wrongly
// under any fading parent (components/GlassButton.tsx).
//
// RevealWhen, at the foot, is for what comes and goes with something other than
// a tap on its own header: a logged workout's notes rows, there as it's edited.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";

export const REVEAL_HEIGHT_MS = 280;
export const REVEAL_FADE_MS = 200;

/** Drives one open/closed reveal. Hold it in the component that owns the tap.
 *
 *  The returned object is stable for the component's life, so a caller that
 *  drives it from an effect (`useEffect(() => reveal.setOpen(open), [open,
 *  reveal])`, where the open state lives in a parent) doesn't restart the
 *  animation on every unrelated re-render.
 *
 *  `initiallyOpen`: it starts open, with nothing to animate (a sheet coming up
 *  on a switch already on). */
export function useReveal(initiallyOpen = false): {
  progress: SharedValue<number>;
  fade: SharedValue<number>;
  setOpen: (open: boolean) => void;
} {
  const progress = useSharedValue(initiallyOpen ? 1 : 0);
  const fade = useSharedValue(initiallyOpen ? 1 : 0);
  return useMemo(
    () => ({
      progress,
      fade,
      setOpen: (open: boolean) => {
        progress.set(withTiming(open ? 1 : 0, { duration: REVEAL_HEIGHT_MS }));
        fade.set(withTiming(open ? 1 : 0, { duration: REVEAL_FADE_MS }));
      },
    }),
    [progress, fade],
  );
}

/** Rotates a chevron from pointing right (closed) to down (open), in step. */
export function useRevealChevron(progress: SharedValue<number>) {
  return useAnimatedStyle(() => ({ transform: [{ rotate: `${-90 + 90 * progress.value}deg` }] }));
}

export default function ExpandReveal({
  progress,
  fade,
  open,
  pullTop = 0,
  bleed = 0,
  contentStyle,
  children,
}: {
  progress: SharedValue<number>;
  /** Fades the content in and out with the height. Never with glass inside. */
  fade?: SharedValue<number>;
  /** Only for accessibility: the animation is driven by `progress`. */
  open: boolean;
  /** Pulls the revealed content this many points closer to the row above it. */
  pullTop?: number;
  /**
   * Room for what the content draws OUTSIDE its own box — a button's shadow or
   * glow — on the sides and bottom.
   *
   * The clip is `overflow: hidden` and sized exactly to the content, so a
   * glowing button at the content's edge has its glow cut off in a straight
   * line where the box ends. With a bleed, the clip grows outward by that many
   * points on those three sides while the content is padded back in by the
   * same amount, so nothing visibly moves: the button sits where it did, and
   * its shadow now has somewhere to go. The extra bottom space is taken back
   * with a matching negative margin, scaled by progress, so the card below
   * doesn't grow either. Keep it within the padding of whatever contains the
   * reveal, or that container clips the glow instead.
   */
  bleed?: number;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const height = useSharedValue(0);

  const clipStyle = useAnimatedStyle(() => {
    const motion = {
      height: height.value * progress.value,
      marginTop: -pullTop * progress.value,
      marginBottom: -bleed * progress.value,
    };
    return fade ? { ...motion, opacity: fade.value } : motion;
  });

  const onLayout = (e: LayoutChangeEvent) => { height.value = e.nativeEvent.layout.height; };

  return (
    // Hidden from VoiceOver while closed: it's mounted, just clipped to 0.
    <Reanimated.View
      style={[styles.clip, bleed ? { marginHorizontal: -bleed } : null, clipStyle]}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
    >
      {/* Buttons inside stay mounted while closed, clipped to no height. A zero
          height leaves nothing to hit, but this makes it explicit. The bleed
          padding comes BEFORE contentStyle, so a caller's own top padding
          still applies alongside it. */}
      <View
        style={[styles.content, bleed ? { paddingHorizontal: bleed, paddingBottom: bleed } : null, contentStyle]}
        onLayout={onLayout}
        pointerEvents={open ? "auto" : "none"}
      >
        {children}
      </View>
    </Reanimated.View>
  );
}

/** RevealWhen's glide: fast at first, so a new line typed in it is never cut
 *  off at its foot. */
const GLIDE = { duration: REVEAL_HEIGHT_MS, easing: Easing.out(Easing.cubic) };

/**
 * A part of a page that's there only while `open`, or that changes size by
 * itself (a row whose button takes a line of its own): it glides to its new
 * height, the page under it moving along, where it used to jump. A logged
 * workout's as Edit is tapped (app/workout-detail.tsx; user request,
 * 2026-12-20): each exercise's notes row, what the session earned and its
 * skipped exercises.
 *
 * Open from the start, it's there at its height from its first frame. It's in
 * the page like anything else till that height is known, and from then on its
 * height is always set and what's in it is laid out on its own (absolute): in a
 * view of a set height it would measure as that height, not its own (CLAUDE.md).
 *
 * What it holds stays while it shuts, so a caller keeps drawing it; with
 * nothing in it, it's 0 high, and what comes later glides in. It fades as it
 * opens and shuts. One with glass in it takes `fade={false}`, and opens by its
 * height alone, what's round the glass fading by itself (a workout's times,
 * components/SessionHeader.tsx). One always open never fades.
 */
export function RevealWhen({ open = true, fade = true, bleed = 0, children }: {
  open?: boolean;
  fade?: boolean;
  /** Room kept round it, all round, for what's drawn outside its own box: a
   *  card's shadow, a button's glass. None of it counts in the page. */
  bleed?: number;
  children: ReactNode;
}) {
  // How tall what's in it is, once it's been laid out.
  const [own, setOwn] = useState<number | null>(null);
  const wanted = open ? own : 0;
  const [placed, setPlaced] = useState(!open);
  if (own !== null && !placed) setPlaced(true);

  const height = useSharedValue(open ? -1 : 0);
  const shown = useSharedValue(open ? 1 : 0);
  // The first height of one open from the start is taken as it is.
  const started = useRef(!open);
  useEffect(() => {
    if (wanted === null) return;
    height.set(started.current ? withTiming(wanted, GLIDE) : wanted);
    started.current = true;
  }, [wanted, height]);
  useEffect(() => {
    shown.set(withTiming(open ? 1 : 0, { duration: REVEAL_FADE_MS }));
  }, [open, shown]);

  const boxStyle = useAnimatedStyle(() => {
    const h = height.get();
    const opacity = fade ? shown.get() : 1;
    if (h < 0) return { opacity };
    const room = Math.min(bleed, h);
    return { height: h + 2 * room, marginVertical: -room, opacity };
  });
  // The room over it closes with it at the end, so what's in it is moved up by
  // as much, and stays where it is: it slid down the page as it went.
  const stayStyle = useAnimatedStyle(() => {
    const h = height.get();
    return { transform: [{ translateY: h < 0 ? 0 : Math.min(bleed, h) - bleed }] };
  });

  // Until the height above is set, by React alone.
  const still = wanted === null ? 0 : wanted;
  const stillRoom = Math.min(bleed, still);
  return (
    <Reanimated.View
      style={[
        styles.clip,
        { marginHorizontal: -bleed },
        placed ? { height: still + 2 * stillRoom, marginVertical: -stillRoom } : { marginVertical: -bleed },
        boxStyle,
      ]}
      pointerEvents={open ? "box-none" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
    >
      <Reanimated.View style={[placed && styles.content, { padding: bleed }, stayStyle]} pointerEvents="box-none">
        <View onLayout={e => setOwn(e.nativeEvent.layout.height)} pointerEvents="box-none">
          {children}
        </View>
      </Reanimated.View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  clip:    { overflow: "hidden" },
  // Absolute so the content's natural height is its own, not the clip's.
  content: { position: "absolute", top: 0, left: 0, right: 0 },
});
