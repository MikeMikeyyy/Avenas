// A small menu that comes up beside the button that opened it: a row per thing
// to do, on glass (user requests, 2026-12-02 for the chat's + and 2026-12-08
// for the Workout tab's). A tap on a row closes it and does that.
//
// The panel alone: whoever opens it places it (`style`, in points) and closes
// it on a tap anywhere else. Drawn over the page inside the screen, never a
// Modal: what a row opens is often one. Glass on iOS 26 (SheetGlass, on its
// backing, so it reads the same over whatever the page has under it), the
// raised solid fill below it.
//
// It grows in, and with `open` it shrinks away again when it's shut (user
// request, 2026-12-08: the Workout tab's vanished the moment it was tapped
// off). It never fades, coming or going: glass draws wrongly under a fading
// parent. So it goes by shrinking to nothing, into the button it stands on
// (`into`), as the Workout tab's session notes card goes back into its +.

import { Fragment, type Dispatch, type ReactNode, type SetStateAction, useEffect, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "./Touchables";
import Reanimated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

import { GLASS } from "./GlassButton";
import { SheetGlass } from "./SheetChrome";
import { APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { PILL_SHADOW } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";

/** One row. */
export type MenuOption = {
  key: string;
  label: string;
  /** Its mark at the row's left; left out, the row is its words alone. */
  icon?: (color: string) => ReactNode;
  /** What VoiceOver says, when the words alone don't ("+ Exercise"). */
  spoken?: string;
  onPress: () => void;
};

type PanelProps = {
  options: MenuOption[];
  /** Runs as a row is tapped, before what the row does. */
  onClose: () => void;
  /** Where it stands, and the corner it grows from (`transformOrigin`). */
  style?: StyleProp<ViewStyle>;
  /** Where it shrinks to as it goes, in points from the corner it grows from:
   *  the middle of the button it stands on. Left out, that corner. */
  into?: { x: number; y: number };
};

const RADIUS = 22;
const ROW_H = 50;

/** It grows in from this much of its size, and shrinks away to none of it,
 *  gathering speed as the session notes card does going into its +. */
const GROW_FROM = 0.85;
const GROW_MS = 200;
const SHRINK_MS = 200;

export default function GlassMenu({ open = true, ...panel }: PanelProps & {
  /** Left out, it's there for as long as it's mounted and gone the moment it
   *  isn't (the chat's). Given, it stays mounted: true grows it in, false
   *  shrinks it away, and nothing is drawn once it has gone. */
  open?: boolean;
}) {
  // Drawn while it's open, and after it's shut for as long as it takes to
  // shrink away (Panel says when). Set as it opens, in render, so it's there
  // in the same frame, and so one opened again just as it goes stays.
  const [drawn, setDrawn] = useState(open);
  if (open && !drawn) setDrawn(true);
  if (!drawn) return null;
  return <Panel {...panel} open={open} setDrawn={setDrawn} />;
}

/** The menu while it's drawn. Mounted afresh each time it opens, so its size
 *  starts where it grows in from every time. */
function Panel({ options, onClose, style, into, open, setDrawn }: PanelProps & {
  open: boolean;
  setDrawn: Dispatch<SetStateAction<boolean>>;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  // How much of its size it is: 1 open, 0 gone. From wherever it is: its
  // start, or part-way gone when it's opened again as it shrinks.
  const size = useSharedValue(GROW_FROM);
  useEffect(() => {
    if (open) {
      size.set(withTiming(1, { duration: GROW_MS, easing: Easing.out(Easing.cubic) }));
    } else {
      size.set(withTiming(0, { duration: SHRINK_MS, easing: Easing.in(Easing.cubic) }, finished => {
        if (finished) runOnJS(setDrawn)(false);
      }));
    }
  }, [open, size, setDrawn]);

  // Smaller, it stays on the point it goes into: its corner moves there as it
  // shrinks (a move listed before a scale is in whole points).
  const intoX = into?.x ?? 0;
  const intoY = into?.y ?? 0;
  const sizeStyle = useAnimatedStyle(() => {
    const s = size.get();
    return { transform: [{ translateX: (1 - s) * intoX }, { translateY: (1 - s) * intoY }, { scale: s }] };
  });

  return (
    <Reanimated.View
      // Shut, it's only on its way out: a tap goes to what's under it.
      pointerEvents={open ? "auto" : "none"}
      style={[styles.menu, style, GLASS ? null : [styles.solid, { backgroundColor: t.nav }], sizeStyle]}
    >
      <SheetGlass radius={RADIUS} />
      {options.map((o, i) => (
        <Fragment key={o.key}>
        {/* A line between the options, a sheet's (user request, 2026-12-23:
            "all our pop ups with options to choose from have lines between
            each option"). */}
        {i > 0 ? <View style={[styles.line, { backgroundColor: t.sheetLine }]} /> : null}
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onClose();
            o.onPress();
          }}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.div }]}
          accessibilityRole="button"
          accessibilityLabel={o.spoken ?? o.label}
        >
          {o.icon ? <View style={styles.icon}>{o.icon(t.tp)}</View> : null}
          <Text style={[styles.label, { color: t.tp }]} numberOfLines={1}>{o.label}</Text>
        </Pressable>
        </Fragment>
      ))}
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  menu:   { paddingVertical: 6, borderRadius: RADIUS },
  // In from the panel's sides as far as a row's words.
  line:   { height: 1, marginHorizontal: 22 },
  // Below iOS 26 (no glass): the raised fill.
  solid:  { ...PILL_SHADOW, shadowOpacity: 0.18, shadowRadius: 12 },
  row:    { flexDirection: "row", alignItems: "center", gap: 14, height: ROW_H, paddingHorizontal: 16, marginHorizontal: 6, borderRadius: 14 },
  icon:   { width: 24, alignItems: "center" },
  label:  { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 16 },
});
