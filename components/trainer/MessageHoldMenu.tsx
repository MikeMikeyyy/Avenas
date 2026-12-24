// What holding a chat message opens (user request, 2026-12-02, after
// Instagram's), in a chat with one person and a group's alike
// (components/trainer/ChatThreadView.tsx draws it over the thread):
//
//   - the page blurred, and the message lifted out of it where it was, its
//     sender's face beside it in a group (ChatBubble's `lifted` copy), moved
//     up or down only as far as the rest needs room;
//   - over it, the reactions: six to tap, and a + that opens the phone's own
//     emoji keyboard for any other (modules/avenas-emoji-keyboard; not offered
//     where the build has no such module). Mine is marked, and a tap on it
//     takes it off;
//   - under it, a menu: when it was sent, then the thread's rows for it
//     (Reply, Copy, Delete for you, then Delete for everyone on my own or
//     Report on someone else's).
//
// A context menu over the page, not a sheet: no X and no drag, a tap anywhere
// off it closes it. Not a Modal either: each chat screen already has its one
// (SimpleSheet), so this is drawn over the thread inside the screen. The bar
// and the menu are glass on iOS 26 (SheetGlass, which keeps the blurred page
// from showing through), the raised solid fill below it; neither ever fades
// (glass draws wrongly under a fading parent): they grow in and shrink away,
// while the blur fades on a layer of its own.

import { Fragment, type ReactNode, useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Keyboard } from "react-native";
import { Pressable } from "../Touchables";
import Reanimated, {
  Easing, FadeIn, Keyframe, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from "react-native-reanimated";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { GLASS } from "../GlassButton";
import { SHEET_DIM, SheetGlass } from "../SheetChrome";
import { APP_DARK, APP_LIGHT, DANGER_BRIGHT, FontFamily, dangerTextColor } from "../../constants/theme";
import { PILL_SHADOW } from "../../constants/buttons";
import { QUICK_REACTIONS } from "../../constants/chat";
import { useTheme } from "../../contexts/ThemeContext";
import { alertOffline, useOffline } from "../../contexts/ConnectivityContext";
import { closeEmojiKeyboard, emojiKeyboardAvailable, pickEmoji } from "../../modules/avenas-emoji-keyboard";
import { BUBBLE_FACE, BUBBLE_FACE_GAP, type BubbleFrame } from "./ChatBubble";

/** One of the menu's rows. */
export type HoldMenuItem = {
  key: string;
  label: string;
  icon: (color: string) => ReactNode;
  /** Red words: Delete for everyone (DANGER_BRIGHT), Report (the warning red). */
  tone?: "delete" | "report";
  /** Needs the server: faded offline, and says so when tapped. */
  needsConnection?: boolean;
  onPress: () => void;
};

/** The reactions bar: its height, and each emoji's cell in it. */
const BAR_H = 54;
const CELL = 44;
const BAR_PAD = 7;
/** Between the bar, the message and the menu. */
const GAP = 10;
/** The least room left at the screen's sides, top and foot. */
const EDGE = 12;
/** The menu: its width, its rows, the time line over them. */
const MENU_W = 240;
const ROW_H = 48;
const TIME_H = 34;
const MENU_PAD = 8;
/** The line between two rows. */
const LINE_H = 1;
const MENU_RADIUS = 26;
/** The least of a long message left showing, cut at its foot, when the rest
 *  takes the screen. */
const MIN_BUBBLE = 48;
/** How fast it goes away. */
const OUT_MS = 170;

const SPRING = { damping: 20, stiffness: 260, mass: 0.9 };

const GROW_BAR = new Keyframe({
  0: { transform: [{ scale: 0.5 }] },
  100: { transform: [{ scale: 1 }], easing: Easing.out(Easing.back(1.4)) },
}).duration(260);

const GROW_MENU = new Keyframe({
  0: { transform: [{ scale: 0.88 }] },
  100: { transform: [{ scale: 1 }], easing: Easing.out(Easing.cubic) },
}).duration(220);

interface Props {
  /** The bubble held, in the thread's own points (this fills the thread). */
  frame: BubbleFrame;
  /** The thread's size. */
  area: { width: number; height: number };
  mine: boolean;
  /** A group's received message: its sender's face is drawn beside it. */
  face: boolean;
  /** The lifted copy of the bubble (ChatBubble `lifted`). */
  bubble: ReactNode;
  /** When it was sent, the menu's first line. */
  sentAt: string;
  /** Reactions are offered (a real conversation's message). */
  canReact: boolean;
  myReaction: string | null;
  items: HoldMenuItem[];
  /** A reaction picked, or mine taken off (null). It closes first. */
  onReact: (emoji: string | null) => void;
  /** Gone: the thread draws its bubble again. */
  onClose: () => void;
}

export default function MessageHoldMenu({
  frame, area, mine, face, bubble, sentAt, canReact, myReaction, items, onReact, onClose,
}: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const offline = useOffline();

  // The emoji keyboard is up (the +): the menu steps aside and the message
  // and its reactions stand above the keys.
  const [picking, setPicking] = useState(false);
  const [keyboard, setKeyboard] = useState(0);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", e => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardWillHide", () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
      // Whatever closed it, the emoji keyboard goes with it.
      closeEmojiKeyboard();
    };
  }, []);

  // Where everything goes. The message stays where it was unless the bar over
  // it or the menu under it would leave the screen (or run under the keys);
  // one too long for both keeps its top and is cut at its foot.
  const above = canReact ? BAR_H + GAP : 0;
  const menuH = MENU_PAD * 2 + TIME_H + items.length * ROW_H + Math.max(0, items.length - 1) * LINE_H;
  const below = picking ? 0 : GAP + menuH;
  const top = insets.top + EDGE;
  const bottom = area.height - Math.max(keyboard, insets.bottom) - EDGE;
  const bubbleH = Math.min(frame.height, Math.max(bottom - top - above - below, MIN_BUBBLE));
  let y = frame.y;
  if (y + bubbleH + below > bottom) y = bottom - below - bubbleH;
  if (y - above < top) y = top + above;
  const shift = y - frame.y;

  // Its own left edge: the bubble's, or its face's in a group.
  const rowLeft = frame.x - (face ? BUBBLE_FACE + BUBBLE_FACE_GAP : 0);
  const clampX = (x: number, w: number) => Math.min(Math.max(x, EDGE), Math.max(area.width - EDGE - w, EDGE));

  const extra = myReaction && !(QUICK_REACTIONS as readonly string[]).includes(myReaction) ? myReaction : null;
  const cells = QUICK_REACTIONS.length + (extra ? 1 : 0) + (emojiKeyboardAvailable ? 1 : 0);
  const barW = cells * CELL + BAR_PAD * 2;
  const barLeft = clampX(mine ? frame.x + frame.width - barW : rowLeft, barW);
  const menuLeft = clampX(mine ? frame.x + frame.width - MENU_W : rowLeft, MENU_W);

  // The lift, sprung to where it's needed (again as the keys come and go),
  // and back to the thread as it closes.
  const lift = useSharedValue(0);
  const out = useSharedValue(0);
  useEffect(() => {
    if (!closing) lift.set(withSpring(shift, SPRING));
  }, [closing, lift, shift]);
  const liftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: 1 - out.get() }));
  const shrinkStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - out.get() * 0.6 }] }));

  /** Away, then `then`: an Alert, the report sheet or the composer opens on a
   *  clear page. Once. */
  const close = useCallback((then?: () => void) => {
    if (closing) return;
    setClosing(true);
    closeEmojiKeyboard();
    const done = () => {
      onClose();
      then?.();
    };
    lift.set(withTiming(0, { duration: OUT_MS }));
    out.set(withTiming(1, { duration: OUT_MS }, finished => {
      if (finished) runOnJS(done)();
    }));
  }, [closing, lift, onClose, out]);

  const react = (emoji: string) => {
    if (offline) return alertOffline();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    close(() => onReact(emoji === myReaction ? null : emoji));
  };

  const more = async () => {
    if (offline) return alertOffline();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPicking(true);
    const emoji = await pickEmoji();
    if (emoji) close(() => onReact(emoji));
    // The keys went without one: back to the menu.
    else setPicking(false);
  };

  const press = (item: HoldMenuItem) => {
    if (item.needsConnection && offline) return alertOffline();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    close(item.onPress);
  };

  const emojiCell = (emoji: string) => {
    const isMine = emoji === myReaction;
    return (
      <Pressable
        key={emoji}
        onPress={() => react(emoji)}
        style={({ pressed }) => [
          styles.cell,
          isMine && { backgroundColor: t.div },
          pressed && styles.cellPressed,
          offline && styles.faded,
        ]}
        accessibilityRole="button"
        accessibilityLabel={isMine ? `Take off your ${emoji} reaction` : `React with ${emoji}`}
        accessibilityState={{ selected: isMine }}
      >
        <Text style={styles.emoji}>{emoji}</Text>
      </Pressable>
    );
  };

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      {/* The page, blurred and dimmed, on a layer of its own: a tap on it
          closes. */}
      <Reanimated.View entering={FadeIn.duration(180)} style={[StyleSheet.absoluteFill, backdropStyle]}>
        <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: SHEET_DIM }]} />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => close()}
          accessibilityRole="button"
          accessibilityLabel="Close message options"
        />
      </Reanimated.View>

      <Reanimated.View
        pointerEvents="box-none"
        style={[styles.group, { top: frame.y - above, height: above + bubbleH + below }, liftStyle]}
      >
        <View
          pointerEvents="none"
          style={[styles.lifted, { top: above, left: rowLeft, height: bubbleH }, bubbleH < frame.height && styles.cut]}
        >
          {bubble}
        </View>

        {canReact ? (
          <Reanimated.View style={[styles.barAt, { left: barLeft, width: barW }, shrinkStyle]}>
            <Reanimated.View entering={GROW_BAR} style={[styles.bar, GLASS ? null : [styles.solid, { backgroundColor: t.nav }]]}>
              <SheetGlass radius={BAR_H / 2} />
              {QUICK_REACTIONS.map(emojiCell)}
              {extra ? emojiCell(extra) : null}
              {emojiKeyboardAvailable ? (
                <Pressable
                  onPress={() => { void more(); }}
                  style={({ pressed }) => [styles.cell, pressed && styles.cellPressed, offline && styles.faded]}
                  accessibilityRole="button"
                  accessibilityLabel="More reactions"
                  accessibilityHint="Opens the emoji keyboard"
                >
                  <Ionicons name="add" size={28} color={t.tp} />
                </Pressable>
              ) : null}
            </Reanimated.View>
          </Reanimated.View>
        ) : null}

        {!picking ? (
          <Reanimated.View style={[styles.menuAt, { top: above + bubbleH + GAP, left: menuLeft }, shrinkStyle]}>
            <Reanimated.View entering={GROW_MENU} style={[styles.menu, GLASS ? null : [styles.solid, { backgroundColor: t.nav }]]}>
              <SheetGlass radius={MENU_RADIUS} />
              <Text style={[styles.time, { color: t.ts }]} numberOfLines={1}>{sentAt}</Text>
              {items.map((item, i) => {
                const color = item.tone === "delete" ? DANGER_BRIGHT : item.tone === "report" ? dangerTextColor(isDark) : t.tp;
                const faded = item.needsConnection && offline;
                return (
                  <Fragment key={item.key}>
                  {/* A line between the options, a sheet's (user request,
                      2026-12-23). */}
                  {i > 0 ? <View style={[styles.line, { backgroundColor: t.sheetLine }]} /> : null}
                  <Pressable
                    onPress={() => press(item)}
                    style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.div }]}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                  >
                    <View style={[styles.rowInner, faded && styles.faded]}>
                      <View style={styles.icon}>{item.icon(color)}</View>
                      <Text style={[styles.label, { color }]} numberOfLines={1}>{item.label}</Text>
                    </View>
                  </Pressable>
                  </Fragment>
                );
              })}
            </Reanimated.View>
          </Reanimated.View>
        ) : null}
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  group:      { position: "absolute", left: 0, right: 0 },
  lifted:     { position: "absolute" },
  // A message too long for the room left: its top, cut at its foot.
  cut:        { overflow: "hidden" },

  barAt:      { position: "absolute", top: 0, height: BAR_H },
  bar:        { flexDirection: "row", alignItems: "center", height: BAR_H, paddingHorizontal: BAR_PAD, borderRadius: BAR_H / 2 },
  cell:       { width: CELL, height: CELL, borderRadius: CELL / 2, alignItems: "center", justifyContent: "center" },
  cellPressed: { transform: [{ scale: 1.25 }] },
  emoji:      { fontSize: 28, lineHeight: 34 },

  menuAt:     { position: "absolute", width: MENU_W },
  menu:       { paddingVertical: MENU_PAD, borderRadius: MENU_RADIUS },
  line:       { height: LINE_H, marginHorizontal: 20 },
  // Below iOS 26 (no glass): the raised fill, lifted off the blur.
  solid:      { ...PILL_SHADOW, shadowOpacity: 0.18, shadowRadius: 12 },
  time:       { height: TIME_H, paddingHorizontal: 20, paddingTop: 8, fontFamily: FontFamily.semibold, fontSize: 13 },
  row:        { height: ROW_H, marginHorizontal: 6, borderRadius: 14, justifyContent: "center" },
  rowInner:   { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 14 },
  icon:       { width: 24, alignItems: "center" },
  label:      { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 16 },
  // Needs the server, which isn't there.
  faded:      { opacity: 0.4 },
});
