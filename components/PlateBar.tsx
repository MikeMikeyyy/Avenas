// The bar as the plate calculator draws it (canvas pick, 2026-11-26, option A):
// side on, the plates in their competition colours (PLATE_COLORS), heaviest
// innermost. `large`: the whole bar, both sides, on the Plate Calculator sheet,
// or for a lift loaded on one side (user request, 2026-12-11) the machine's
// post with the one sleeve out of it, nearly as long as the bar, since it
// takes twice the plates. `mini`: one side from the collar out, in the line
// under the set up next (components/PlateLine.tsx).
//
// A plate's size goes by its place among the unit's plates (utils/plates.ts
// ALL_PLATES), so the 20 kg and the 45 lb draw alike. A side too wide for its
// sleeve draws its plates thinner, never off the sleeve.

import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

import { APP_DARK, APP_LIGHT, PLATE_BAR_STEEL, PLATE_COLLAR, PLATE_COLORS } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { ALL_PLATES, type PlateSides, type PlateUnit } from "../utils/plates";
import { trimNumber } from "../utils/units";

const HEIGHTS = [1, 1, 0.9, 0.81, 0.61, 0.47, 0.38, 0.3];
const LARGE = { width: 320, height: 132, sleeve: 112, collar: 8, shaft: 12, gap: 2, widths: [20, 18, 16, 14, 12, 9, 7, 6] };
/** The large bar loaded on one side, in the same box: its post, the collar
 *  out from it, and the sleeve from there. */
const ONE_SIDE = { post: 30, postWidth: 18, postHeight: 96, collar: 54, sleeve: 220 };
const MINI = { height: 20, gap: 1, widths: [5, 5, 4, 4, 3, 3, 2, 2] };

/** A plate's colour, by its weight in its unit. */
export function plateColor(plate: number, unit: PlateUnit): string {
  return PLATE_COLORS[unit][trimNumber(plate, 2)] ?? PLATE_COLLAR;
}

function rankOf(plate: number, unit: PlateUnit): number {
  const i = ALL_PLATES[unit].indexOf(plate);
  return i < 0 ? ALL_PLATES[unit].length - 1 : i;
}

function PlateBar({ side, unit, size, sides = 2 }: {
  side: readonly number[];
  unit: PlateUnit;
  size: "large" | "mini";
  /** How many sides have those plates; the large bar draws them. */
  sides?: PlateSides;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  if (size === "mini") {
    return (
      <View style={styles.miniRow} accessible={false}>
        <View style={[styles.miniCollar, { backgroundColor: PLATE_COLLAR }]} />
        {side.map((p, i) => {
          const r = rankOf(p, unit);
          return (
            <View
              key={i}
              style={{
                width: MINI.widths[r], height: Math.max(6, Math.round(MINI.height * HEIGHTS[r])), marginLeft: MINI.gap,
                borderRadius: 1, backgroundColor: plateColor(p, unit), borderWidth: StyleSheet.hairlineWidth, borderColor: t.sheetLine,
              }}
            />
          );
        })}
        <View style={[styles.miniSleeve, { backgroundColor: PLATE_COLLAR }]} />
      </View>
    );
  }

  // Thinner plates when a side is wider than its sleeve, the gap before each
  // taken out of it first.
  const natural = side.reduce((w, p) => w + LARGE.widths[rankOf(p, unit)], 0);
  const room = (sides === 1 ? ONE_SIDE.sleeve : LARGE.sleeve) - LARGE.gap * side.length;
  const squeeze = natural > room ? Math.max(0, room) / natural : 1;
  const plates = side.map((p, i) => {
    const r = rankOf(p, unit);
    return (
      <View
        key={i}
        style={{
          width: Math.max(3, LARGE.widths[r] * squeeze), height: Math.round(LARGE.height * HEIGHTS[r]),
          borderRadius: 3, backgroundColor: plateColor(p, unit), borderWidth: StyleSheet.hairlineWidth, borderColor: t.sheetLine,
        }}
      />
    );
  });

  if (sides === 1) {
    return (
      <View style={styles.large} accessible={false}>
        <LinearGradient colors={PLATE_BAR_STEEL} style={[styles.shaft, styles.oneShaft]} />
        <View style={[styles.post, { backgroundColor: PLATE_COLLAR }]} />
        <View style={[styles.collar, { left: ONE_SIDE.collar, backgroundColor: PLATE_COLLAR }]} />
        <View style={[styles.sleeve, styles.oneSleeve]}>{plates}</View>
      </View>
    );
  }

  return (
    <View style={styles.large} accessible={false}>
      <LinearGradient colors={PLATE_BAR_STEEL} style={styles.shaft} />
      <View style={[styles.sleeve, styles.leftSleeve]}>{[...plates].reverse()}</View>
      <View style={[styles.collar, { left: LARGE.sleeve, backgroundColor: PLATE_COLLAR }]} />
      <View style={[styles.collar, { right: LARGE.sleeve, backgroundColor: PLATE_COLLAR }]} />
      <View style={[styles.sleeve, styles.rightSleeve]}>{plates}</View>
    </View>
  );
}

export default memo(PlateBar);

const styles = StyleSheet.create({
  large:      { width: LARGE.width, height: LARGE.height, alignSelf: "center" },
  shaft:      { position: "absolute", left: 0, right: 0, top: (LARGE.height - LARGE.shaft) / 2, height: LARGE.shaft, borderRadius: LARGE.shaft / 2 },
  sleeve:     { position: "absolute", top: 0, width: LARGE.sleeve, height: LARGE.height, flexDirection: "row", alignItems: "center", gap: LARGE.gap },
  leftSleeve: { left: 0, justifyContent: "flex-end", paddingRight: LARGE.gap },
  rightSleeve:{ right: 0, justifyContent: "flex-start", paddingLeft: LARGE.gap },
  collar:     { position: "absolute", top: (LARGE.height - 36) / 2, width: LARGE.collar, height: 36, borderRadius: 2 },
  // One side: the shaft from inside the post to a little past the sleeve.
  post:       { position: "absolute", left: ONE_SIDE.post, top: (LARGE.height - ONE_SIDE.postHeight) / 2, width: ONE_SIDE.postWidth, height: ONE_SIDE.postHeight, borderRadius: 5 },
  oneShaft:   { left: ONE_SIDE.post + 10, right: LARGE.width - (ONE_SIDE.collar + LARGE.collar + ONE_SIDE.sleeve + 8) },
  oneSleeve:  { left: ONE_SIDE.collar + LARGE.collar, width: ONE_SIDE.sleeve, justifyContent: "flex-start", paddingLeft: LARGE.gap },
  miniRow:    { flexDirection: "row", alignItems: "center" },
  miniCollar: { width: 3, height: 8, borderRadius: 1 },
  miniSleeve: { width: 6, height: 3, borderRadius: 1, marginLeft: MINI.gap },
});
