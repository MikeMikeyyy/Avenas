// A banner at the top of a page saying what just happened, with Undo at its
// right (user request, 2026-12-06, after Instagram's "1 message deleted for
// you." and Undo): it slides down from under the status bar, stays a few
// seconds and slides back up, and a swipe up sends it away sooner. Glass on
// iOS 26, as chrome standing over a page is (GlassSurface, the page showing
// through it as through a GlassButton), the raised solid fill below that. It
// never fades: glass draws wrongly under any opacity, so it comes and goes by
// moving.
//
// The page draws it over everything it has (never a Modal: a page's one Modal
// is its sheet), keyed, so a new one starts afresh. The drag reads the view's
// own responder props, as hooks/useSheetDrag.ts does.

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { AccessibilityInfo, StyleSheet, Text, type GestureResponderEvent } from "react-native";
import { Pressable } from "./Touchables";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { GlassSurface } from "./GlassButton";
import { APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { PILL_SHADOW } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import { alertOffline, useOffline } from "../contexts/ConnectivityContext";

/** How long it stays, unless it's swiped away or Undo is tapped. */
const STAY_MS = 4000;
/** Its height on one line, and its gap under the status bar. */
const HEIGHT = 56;
const TOP_GAP = 8;
/** How fast it goes back up. */
const OUT_MS = 220;
/** A drag up this far, or a flick up this fast (points per millisecond),
 *  sends it away; short of that it springs back. */
const AWAY_DRAG = 24;
const AWAY_FLICK = 0.4;
/** How far a finger goes, more up or down than across, before it's a drag. */
const TAKE_OVER = 4;
/** How much of a drag down it follows: a little, then no further. */
const DOWN_GIVE = 0.2;

const SPRING = { damping: 18, stiffness: 220, mass: 0.9 };

export default function UndoToast({ message, onUndo, onHidden, needsConnection = false }: {
  /** What happened: "3 messages deleted for you." */
  message: string;
  /** Undo, tapped. The banner goes. */
  onUndo: () => void;
  /** It's gone (its time ran out, it was swiped away, or after Undo): the
   *  page lets it go. */
  onHidden: () => void;
  /** Undo needs the server: faded offline, and it says so when tapped. */
  needsConnection?: boolean;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const offline = useOffline();
  const blocked = needsConnection && offline;

  /** Above the screen's top edge: where it slides from and back to. */
  const away = -(insets.top + TOP_GAP + HEIGHT + 24);
  const slide = useSharedValue(away);
  const drag = useSharedValue(0);
  const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateY: slide.get() + drag.get() }] }));

  // The latest onHidden, for the slide's end.
  const hiddenRef = useRef(onHidden);
  useLayoutEffect(() => {
    hiddenRef.current = onHidden;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const going = useRef(false);
  // Where the finger came down and where the drag began, its latest place
  // and its speed.
  const touch = useRef({ x0: 0, y0: 0, from: 0, y: 0, t: 0, vy: 0 });

  const gone = useCallback(() => hiddenRef.current(), []);

  /** Back up and away, once. */
  const hide = useCallback(() => {
    if (going.current) return;
    going.current = true;
    if (timer.current) clearTimeout(timer.current);
    slide.set(withTiming(away, { duration: OUT_MS }, finished => {
      if (finished) runOnJS(gone)();
    }));
  }, [away, gone, slide]);

  /** Its few seconds, from now. */
  const stay = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(hide, STAY_MS);
  }, [hide]);

  // Said once, for VoiceOver.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  // In, and its few seconds. Run again only by a change of the top inset (a
  // call's bar): on its way out by then, it carries on out rather than coming
  // back in to stay.
  useEffect(() => {
    if (going.current) return;
    slide.set(withSpring(0, SPRING));
    stay();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [slide, stay]);

  const undo = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (blocked) {
      alertOffline();
      return;
    }
    onUndo();
    hide();
  };

  const springBack = () => {
    drag.set(withSpring(0, SPRING));
    stay();
  };

  return (
    <Animated.View
      style={[styles.at, { top: insets.top + TOP_GAP }, slideStyle]}
      onTouchStart={(e: GestureResponderEvent) => {
        touch.current.x0 = e.nativeEvent.pageX;
        touch.current.y0 = e.nativeEvent.pageY;
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={(e: GestureResponderEvent) => {
        const dy = Math.abs(e.nativeEvent.pageY - touch.current.y0);
        return dy > TAKE_OVER && dy > Math.abs(e.nativeEvent.pageX - touch.current.x0);
      }}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e: GestureResponderEvent) => {
        // Held: it waits while a finger's on it.
        if (timer.current) clearTimeout(timer.current);
        const { pageY, timestamp } = e.nativeEvent;
        touch.current = { ...touch.current, from: pageY, y: pageY, t: timestamp, vy: 0 };
      }}
      onResponderMove={(e: GestureResponderEvent) => {
        const { pageY, timestamp } = e.nativeEvent;
        const d = touch.current;
        const dt = timestamp - d.t;
        if (dt > 0) d.vy = 0.8 * ((pageY - d.y) / dt) + 0.2 * d.vy;
        d.y = pageY;
        d.t = timestamp;
        const dy = pageY - d.from;
        drag.set(dy < 0 ? dy : dy * DOWN_GIVE);
      }}
      onResponderRelease={() => {
        const d = touch.current;
        if (d.y - d.from < -AWAY_DRAG || d.vy < -AWAY_FLICK) hide();
        else springBack();
      }}
      onResponderTerminate={springBack}
    >
      <GlassSurface style={styles.capsule} solidStyle={styles.solid}>
        <Text style={[styles.message, { color: t.tp }]} numberOfLines={2} accessibilityRole="alert">{message}</Text>
        <Pressable
          onPress={undo}
          hitSlop={10}
          style={({ pressed }) => [styles.undoHit, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Undo"
          accessibilityState={blocked ? { disabled: true } : undefined}
          accessibilityHint={blocked ? "Needs a connection" : undefined}
        >
          <Text style={[styles.undo, { color: t.tp }, blocked && styles.dim]}>Undo</Text>
        </Pressable>
      </GlassSurface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  at:      { position: "absolute", left: 12, right: 12 },
  // A capsule: round ends at one line's height, taller if the words wrap.
  capsule: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: HEIGHT, borderRadius: HEIGHT / 2, paddingLeft: 22, paddingRight: 8 },
  // Below iOS 26 (no glass): the raised fill, lifted off the page.
  solid:   { ...PILL_SHADOW, shadowOpacity: 0.18, shadowRadius: 12 },
  message: { flex: 1, fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 20 },
  undoHit: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  // What's on the glass fades under a press, never the glass.
  pressed: { opacity: 0.55 },
  undo:    { fontFamily: FontFamily.bold, fontSize: 15, lineHeight: 20 },
  // Needs the server, which isn't there.
  dim:     { opacity: 0.4 },
});
