// The + at the bottom right of a workout being entered, and the menu it opens:
// Workout Options, Add Session Notes, Add Exercise. One button for the three
// that were there (user request, 2026-12-08, the Workout tab's, where they
// were the top bar's + beside Start, the session notes button and the green +
// for an exercise; 2026-12-20, Log Workout's, the Journal's page for a workout
// done earlier, where a + for an exercise alone stood with the notes button at
// the bottom left). A tap brings a small glass panel up over it
// (components/GlassMenu.tsx), a row each, which opens what that row says; a
// tap anywhere else, or on the + again, shuts it. The two pages share it so
// they can't drift.
//
// The menu and the layer that shuts it are the +'s own children, hung off its
// box in points, so they're wherever it is with nothing measured: pinned at
// the bottom right, on a rest timer, down in the row with the tab bar tucked
// away, or part-way down the page in focus mode, where it's in the page under
// the card. The layer reaches a screen out every way, so it covers the page
// from anywhere the + can be, and the menu's room is the page's width, since a
// child placed by its edges alone is laid out no wider than its parent, the
// button. While it's open, the page holding it doesn't scroll, and what's
// pinned over the page lets taps through to that layer.
//
// The + is the size of the round button the tab bar leaves at the bottom left
// (WORKOUT_PLUS_BTN; user request, 2026-12-08: at 40 it was a size under it),
// so with the bar tucked away the row's two ends match. Shut, the menu shrinks
// away into the + (GlassMenu `open`; same request: it vanished at once): the
// layer goes with the tap, so the page is live again straight away, and the
// menu's room stays, empty, for it to go in.

import { type ComponentProps, type ReactNode, useEffect } from "react";
import { Keyboard, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Pressable } from "./Touchables";
import Reanimated, {
  Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSpring, withTiming,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

import GlassButton from "./GlassButton";
import GlassMenu, { type MenuOption } from "./GlassMenu";
import { ACCT, FontFamily, ON_FILL } from "../constants/theme";
import { BAR_INSET_X, WORKOUT_PLUS_BTN } from "../constants/floatingBars";

/** The gap between the + and the menu it opens, which stands on it. */
const MENU_GAP = 8;

/** Where that menu shrinks to as it's shut, from its bottom right corner: the
 *  middle of the +, under it. */
const MENU_INTO = { x: -WORKOUT_PLUS_BTN / 2, y: MENU_GAP + WORKOUT_PLUS_BTN / 2 };

/** The + on its button (WORKOUT_PLUS_BTN): the 22 it had on a 40pt button,
 *  grown with it. A rest day's + on the Workout tab is the same. */
export const PLUS_ICON = 26;

/** Speech-bubble hint that floats above the + while a workout has no
 *  exercises yet (Add Exercise is in the menu it opens). Animates up and fades
 *  in as it mounts, then bobs gently to draw the eye. Only to look at
 *  (pointerEvents none): the + under it stays tappable. Its right edge is the
 *  button's, the page's edge being right beside it, and its tail is over the
 *  button's middle. */
function AddExerciseHint() {
  const rise = useSharedValue(10);
  const op = useSharedValue(0);
  const bob = useSharedValue(0);

  useEffect(() => {
    op.set(withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) }));
    rise.set(withSpring(0, { damping: 12, stiffness: 150 }));
    // A bob that never jumps: `reverse` plays the timing forward then back, so
    // it eases up and down for ever with no reset at the loop, and the sine
    // easing makes it a natural, continuous hover.
    bob.set(withDelay(
      360,
      withRepeat(
        withTiming(-5, { duration: 1100, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      ),
    ));
  }, [op, rise, bob]);

  const style = useAnimatedStyle(() => ({
    opacity: op.get(),
    transform: [{ translateY: rise.get() + bob.get() }],
  }));

  return (
    <Reanimated.View style={[styles.hintWrap, style]} pointerEvents="none">
      <View style={styles.hintBubble}>
        <Text style={styles.hintText} numberOfLines={1}>Add Exercises</Text>
      </View>
      <View style={styles.hintTail} />
    </Reanimated.View>
  );
}

export default function WorkoutPlusMenu({ open, onOpenChange, options, hint, roomStyle, children }: {
  open: boolean;
  /** The + tapped (or the page round it, shut): whether the menu's to be open. */
  onOpenChange: (open: boolean) => void;
  /** Its rows, top to bottom. */
  options: MenuOption[];
  /** The Add Exercises bubble over it: while the workout has no exercises.
   *  Never while the menu stands in its place. */
  hint: boolean;
  /** The menu's room, moved: the Workout tab's stands on a rest timer in the
   *  row with the tab bar tucked away. */
  roomStyle?: ComponentProps<typeof Reanimated.View>["style"];
  /** Drawn first in its box: the app tour's mark on it (the Workout tab's). */
  children?: ReactNode;
}) {
  const { width: winW, height: winH } = useWindowDimensions();
  const shut = () => onOpenChange(false);
  return (
    // A view of its own always (collapsable), so the button isn't moved to
    // another parent as the menu comes and goes.
    <View style={styles.anchor} collapsable={false} accessibilityViewIsModal={open}>
      {children}
      {open && (
        <Pressable
          style={[styles.backdrop, { top: -winH, bottom: -winH, left: -winW, right: -winW }]}
          onPress={shut}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
        />
      )}
      {/* Always here, empty till the menu's opened: shut, the menu is still
          drawn in it while it shrinks away. */}
      <Reanimated.View pointerEvents="box-none" style={[styles.room, { width: winW - BAR_INSET_X * 2 }, roomStyle]}>
        <GlassMenu open={open} options={options} onClose={shut} style={styles.panel} into={MENU_INTO} />
      </Reanimated.View>
      {!open && hint && <AddExerciseHint />}
      {/* The app's green button, green to light blue behind clear glass (user
          request, 2026-12-18; it was plain glass, as the + beside Start had
          been). Last, so it's over the layer and a tap on it shuts the menu,
          and over the menu, which goes in under it. The keyboard goes as it
          opens: its tools float where the menu does. */}
      <GlassButton
        brand
        onPress={() => {
          if (!open) Keyboard.dismiss();
          onOpenChange(!open);
        }}
        size={WORKOUT_PLUS_BTN}
        accessibilityLabel="Workout menu"
        accessibilityState={{ expanded: open }}
      >
        <Ionicons name="add" size={PLUS_ICON} color={ON_FILL} />
      </GlassButton>
    </View>
  );
}

const styles = StyleSheet.create({
  // The button's own box; the menu's room and the layer that shuts it hang
  // off it, each placed in points.
  anchor:     { width: WORKOUT_PLUS_BTN, height: WORKOUT_PLUS_BTN },
  backdrop:   { position: "absolute" },
  // Its right edge the button's, MENU_GAP above it, the panel as wide as its
  // words at the room's right end.
  room:       { position: "absolute", right: 0, bottom: WORKOUT_PLUS_BTN + MENU_GAP, alignItems: "flex-end" },
  // It grows from the corner the + is under, and shrinks back through it into
  // the + (MENU_INTO).
  panel:      { transformOrigin: "right bottom" },
  // The Add Exercises bubble over the +, its right edge the button's (the
  // page's edge is right beside it) and 200 wide, room for its words on one
  // line: placed by its edges alone it would be laid out the button's width.
  // The tail is 12 wide with its point over the button's middle. bottom
  // clears the button by 12.
  hintWrap:   { position: "absolute", bottom: WORKOUT_PLUS_BTN + 12, right: 0, width: 200, alignItems: "flex-end" },
  hintBubble: { backgroundColor: ACCT, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, shadowColor: ACCT, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.45, shadowRadius: 8 },
  hintText:   { color: ON_FILL, fontFamily: FontFamily.semibold, fontSize: 13 },
  hintTail:   { width: 0, height: 0, marginTop: -0.5, marginRight: WORKOUT_PLUS_BTN / 2 - 6, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 7, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: ACCT },
});
