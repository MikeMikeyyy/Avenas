// The plates line (user request, 2026-11-26: option B): under the set a
// plate-loaded lift is up to, warm-up, working or drop set, its side of plates
// drawn and, in words, what changes from the bar as it stands ("−10 +25 a
// side") or, with nothing to change, the plates ("25×3 · 10 a side"). One or
// the other, never both, and never cut short with "…" (user report,
// 2026-12-16: a heavy side and its change were too much for one line, and both
// lost their ends): words too long for it all the same go onto a second line.
// From the first set on (user request, 2026-11-27: it waited for a set to be
// ticked, so a lift's first set had none), that one with no change; back on a
// set unticked (2026-12-02); and on a set with no weight to go on, as "Plate
// Calculator" (the same day: it hid, so some warm-ups had it and some not). A
// tap opens the Plate Calculator on that set
// (components/PlateCalculatorSheet.tsx). The screen works out which set and
// what's on it (utils/plates.ts plateLineFor); this only draws it. A lift
// loaded on one side has its plates with no "a side" (2026-12-11).

import { memo, useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { TouchableOpacity } from "./Touchables";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import PlateBar from "./PlateBar";
import ExpandReveal, { useReveal } from "./ExpandReveal";
import { accentTextColor, APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { plateChange, plateLineWords, type PlateLineInfo, type PlateUnit } from "../utils/plates";
import { trimNumber } from "../utils/units";

/** The line's height, its words on one line. */
const PLATE_LINE_H = 30;

/** The line as VoiceOver says it: the whole side and the change, each plate
 *  said on its own. */
function spokenLine(info: PlateLineInfo): string {
  if (info.weight === null) return "Opens the plate calculator for this set.";
  const said = (ps: readonly number[]) => ps.map(p => trimNumber(p, 2)).join(", ");
  const where = info.sides === 1 ? "on one side" : "a side";
  const plates = info.side.length > 0 ? `${said(info.side)} ${where}` : info.noBar ? "No plates" : "Just the bar";
  const { off, on } = plateChange(info.fromSide, info.side);
  const change = !info.change ? ""
    : [off.length > 0 && `Take off ${said(off)}`, on.length > 0 && `Put on ${said(on)}`].filter(Boolean).join(". ") + ` ${where}. `;
  return `Plates for this set: ${plates}. ${change}Opens the plate calculator.`;
}

function PlateLine({ info, unit, onPress }: { info: PlateLineInfo; unit: PlateUnit; onPress: () => void }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const words = plateLineWords(info);
  return (
    <TouchableOpacity
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}
      activeOpacity={0.7}
      style={[styles.line, { backgroundColor: t.field }]}
      accessibilityRole="button"
      accessibilityLabel={spokenLine(info)}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      {info.side.length > 0 ? <PlateBar side={info.side} unit={unit} size="mini" /> : null}
      {/* One run of words, so a long one wraps as a sentence does ("a side"
          kept together). */}
      <Text style={[styles.words, { color: t.tp }]}>
        {words.plates || words.off}
        {words.on ? <Text style={{ color: accentTextColor(isDark) }}>{words.off ? ` ${words.on}` : words.on}</Text> : null}
        {words.aSide ? <Text style={[styles.aSide, { color: t.ts }]}>{" a\u00A0side"}</Text> : null}
      </Text>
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
  line:   { alignSelf: "flex-start", minHeight: PLATE_LINE_H, borderRadius: PLATE_LINE_H / 2, paddingLeft: 9, paddingRight: 8, paddingVertical: 5, flexDirection: "row", alignItems: "center", gap: 7, maxWidth: "100%" },
  words:  { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 13 },
  aSide:  { fontFamily: FontFamily.semibold },
});
