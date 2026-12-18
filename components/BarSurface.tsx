// What the floating bars are drawn in (the in-progress workout bar, which
// grows to hold a rest, and the rest pill): on iOS 26 and later Liquid Glass,
// as the tab bar under them is (user request and pick, 2026-12-17, after
// trying it against the solid fill on the phone). Below that, and on Android,
// the app's own tab bar's solid fill, hairline edge and shadow.
//
// A bar lays `barSurface(isDark)` over its style and draws <BarGlass /> first,
// outside anything that clips or fades, which glass can't be in. What's on it
// takes its quiet fill from barButtonFill(isDark, GLASS).

import { StyleSheet, View, type ViewStyle } from "react-native";

import { GLASS, GlassSurface } from "./GlassButton";
import { APP_DARK, APP_LIGHT } from "../constants/theme";
import { BAR_SHADOW } from "../constants/floatingBars";

/** The solid bar's fill, edge and shadow. Nothing on glass: iOS draws its own
 *  edge and shadow round it. */
export function barSurface(isDark: boolean): ViewStyle {
  if (GLASS) return {};
  const t = isDark ? APP_DARK : APP_LIGHT;
  return { ...BAR_SHADOW, backgroundColor: t.nav, borderWidth: StyleSheet.hairlineWidth, borderColor: t.navEdge };
}

/** The glass behind what's on a bar, filling it: its first child. */
export function BarGlass({ radius }: { radius: number }) {
  if (!GLASS) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <GlassSurface style={[StyleSheet.absoluteFill, { borderRadius: radius }]}>{null}</GlassSurface>
    </View>
  );
}
