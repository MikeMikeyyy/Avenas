// The plates line (user request, 2026-11-26: option B): under the set a
// plate-loaded lift is up to, warm-up, working or drop set, what goes on each
// side for it and what changes from the bar as it stands ("+2.5 a side").
// From the first set on (user request, 2026-11-27: it waited for a set to be
// ticked, so a lift's first set had none), that one with no change; back on a
// set unticked (2026-12-02); and on a set with no weight to go on, as "Plate
// Calculator" (the same day: it hid, so some warm-ups had it and some not). A
// tap opens the Plate Calculator on that set
// (components/PlateCalculatorSheet.tsx). The screen works out which set and
// what's on it (utils/plates.ts plateLineFor); this only draws it. A lift
// loaded on one side has its plates with no "a side" (2026-12-11).

import { memo, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity } from "react-native";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import PlateBar from "./PlateBar";
import ExpandReveal, { useReveal } from "./ExpandReveal";
import { accentTextColor, APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { sideLabel, type PlateLineInfo, type PlateUnit } from "../utils/plates";

/** The line's height, for the room the card leaves under its row. */
export const PLATE_LINE_H = 30;

function PlateLine({ info, unit, onPress }: { info: PlateLineInfo; unit: PlateUnit; onPress: () => void }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  // No weight to go on (none typed, last time's, the program's or above):
  // the line still shows, offering the calculator, which opens on the bar.
  const plates = info.weight === null ? "Plate Calculator"
    : info.side.length > 0 ? sideLabel(info.side) : info.noBar ? "No plates" : "Just the bar";
  const oneSide = info.sides === 1;
  const spoken = info.weight === null
    ? "Opens the plate calculator for this set."
    : `Plates for this set: ${info.side.length > 0 ? `${plates} ${oneSide ? "on one side" : "a side"}` : plates}${info.change ? `, ${info.change}` : ""}. Opens the plate calculator.`;
  return (
    <TouchableOpacity
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}
      activeOpacity={0.7}
      style={[styles.line, { backgroundColor: t.field }]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      {info.side.length > 0 ? <PlateBar side={info.side} unit={unit} size="mini" /> : null}
      <Text style={[styles.plates, { color: t.tp }]} numberOfLines={1}>{plates}</Text>
      {info.side.length > 0 && !oneSide ? <Text style={[styles.aSide, { color: t.ts }]}>a side</Text> : null}
      {info.change ? (
        <Text style={[styles.change, { color: accentTextColor(isDark) }]} numberOfLines={1}>{info.change}</Text>
      ) : null}
      <Ionicons name="chevron-forward" size={13} color={t.ts} />
    </TouchableOpacity>
  );
}

export default memo(PlateLine);

/**
 * The line under one set's row, opening as that set becomes the one up next
 * and closing as it stops being it (ExpandReveal), so the rows below glide
 * rather than jump. It keeps the last plates it showed while it closes.
 */
function PlateLineRevealInner({ info, unit, onPress }: { info: PlateLineInfo | null; unit: PlateUnit; onPress: () => void }) {
  const reveal = useReveal();
  const [shown, setShown] = useState(info);
  if (info && info !== shown) setShown(info);
  const open = !!info;
  useEffect(() => { reveal.setOpen(open); }, [open, reveal]);
  return (
    <ExpandReveal progress={reveal.progress} fade={reveal.fade} open={open} contentStyle={styles.reveal}>
      {shown ? <PlateLine info={shown} unit={unit} onPress={onPress} /> : null}
    </ExpandReveal>
  );
}

export const PlateLineReveal = memo(PlateLineRevealInner);

const styles = StyleSheet.create({
  // Under the PREVIOUS column: the row's 4pt padding and 36pt SET column.
  reveal: { paddingLeft: 40, paddingRight: 8, paddingBottom: 8 },
  line:   { alignSelf: "flex-start", height: PLATE_LINE_H, borderRadius: PLATE_LINE_H / 2, paddingLeft: 9, paddingRight: 8, flexDirection: "row", alignItems: "center", gap: 7, maxWidth: "100%" },
  plates: { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 13 },
  aSide:  { fontFamily: FontFamily.semibold, fontSize: 13, marginLeft: -3 },
  change: { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 13 },
});
