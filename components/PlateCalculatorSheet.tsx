// The Plate Calculator (user request and canvas pick, 2026-11-26, option A):
// what goes on each side of the bar for a weight, drawn as the bar itself.
// Opened from the plates key on the keyboard tools while a plate-loaded lift's
// weight box is typed in, from the line under the set up next
// (components/PlateLine.tsx), and from Settings' Your Plates, which opens on
// its second step alone.
//
// − and + move the weight by a pair of the lightest plate; the bar's chips
// change what the lift's bar weighs, for this lift and every one on that bar
// from now on (Your Plates keeps it). Use writes the weight into the set's
// box. A weight the plates can't make exactly says so and loads the closest
// under it, which is what Use then writes.
//
// Your Plates, its second step (a sheet's interactions are steps of one
// sheet): each bar's weight, and which plates the gym has, in the unit the app
// is in (utils/plates.ts PlateSetup, kept on this phone).

import { memo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import Reanimated, { FadeIn } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

import SimpleSheet from "./trainer/SimpleSheet";
import SheetPill from "./SheetPill";
import BounceButton from "./BounceButton";
import FilterChip from "./FilterChip";
import PlateBar, { plateColor } from "./PlateBar";
import { APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { PILL_SHADOW, setInputSurface } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import {
  ALL_PLATES, PLATE_KINDS, PLATE_KIND_LABEL, loadFor, plateStep, sideCounts,
  type PlateKind, type PlateSetup, type PlateUnit,
} from "../utils/plates";
import { trimNumber, typedNumber } from "../utils/units";

/** The bars the sheet offers as chips, beside the one the lift has. */
const BAR_CHIPS: Record<PlateUnit, number[]> = { kg: [20, 15, 10], lb: [45, 35, 25] };
/** Highest the − and + go. */
const MAX_WEIGHT: Record<PlateUnit, number> = { kg: 500, lb: 1100 };

const fmt = (n: number) => trimNumber(n, 2);

interface Props {
  visible: boolean;
  onClose: () => void;
  /** The lift and set it's for ("Squat", "Set 2"); absent from Settings. */
  name?: string;
  setLabel?: string;
  /** What the lift is loaded on; absent from Settings. */
  kind?: PlateKind;
  unit: PlateUnit;
  /** The weight it opens on, in `unit`: the set's, else the bar. */
  initialWeight?: number | null;
  /** The side already on the bar (the set before's), so the plates shown are
   *  the fewest changes from it (utils/plates.ts loadFor). */
  fromSide?: readonly number[];
  setup: PlateSetup;
  /** A bar's weight or the plates changed: kept for next time. */
  onSetupChange: (next: PlateSetup) => void;
  /** Use: the weight into the set's box, as typed. */
  onUse?: (weight: string) => void;
}

function PlateCalculatorSheet({
  visible, onClose, name, setLabel, kind, unit, initialWeight, fromSide, setup, onSetupChange, onUse,
}: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const mine = setup[unit];
  const bar = kind ? mine.bars[kind] : 0;
  const settingsOnly = !kind;

  // Each opening starts on the set's weight (state following a prop, set in
  // render), and on the calculator unless it's Settings' Your Plates.
  const [shownFor, setShownFor] = useState(visible);
  const [weight, setWeight] = useState(() => initialWeight ?? bar);
  const [step, setStep] = useState<"load" | "plates">(settingsOnly ? "plates" : "load");
  if (visible !== shownFor) {
    setShownFor(visible);
    if (visible) {
      setWeight(initialWeight ?? bar);
      setStep(settingsOnly ? "plates" : "load");
    }
  }

  const load = loadFor(weight, bar, mine.plates, fromSide);
  const step1 = plateStep(mine.plates);
  const unitWord = unit === "kg" ? "kg" : "lbs";
  const nudge = (by: number) => setWeight(w => Math.min(MAX_WEIGHT[unit], Math.max(bar, Math.round((w + by) * 100) / 100)));

  const setBar = (k: PlateKind, kg: number) =>
    onSetupChange({ ...setup, [unit]: { ...mine, bars: { ...mine.bars, [k]: kg } } });
  const togglePlate = (p: number) => {
    const has = mine.plates.includes(p);
    // A gym has at least one plate.
    if (has && mine.plates.length <= 1) return;
    const plates = ALL_PLATES[unit].filter(q => (q === p ? !has : mine.plates.includes(q)));
    onSetupChange({ ...setup, [unit]: { ...mine, plates } });
  };

  return (
    <SimpleSheet visible={visible} onClose={onClose}>
      {close => {
        if (step === "plates") {
          return (
            <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
              <Text style={[styles.title, { color: t.tp }]}>Your Plates</Text>

              <Text style={[styles.section, { color: t.ts }]}>BARS</Text>
              <View>
                {PLATE_KINDS.filter(k => k !== "machine").map((k, i) => (
                  <BarRow
                    key={`${unit}-${k}`}
                    label={PLATE_KIND_LABEL[k]}
                    value={mine.bars[k]}
                    unitWord={unitWord}
                    first={i === 0}
                    onChange={v => setBar(k, v)}
                  />
                ))}
              </View>

              <Text style={[styles.section, styles.sectionAfter, { color: t.ts }]}>PLATES YOU HAVE</Text>
              <View style={styles.chips}>
                {ALL_PLATES[unit].map(p => (
                  <FilterChip
                    key={p}
                    label={fmt(p)}
                    picked={mine.plates.includes(p)}
                    onPress={() => togglePlate(p)}
                    icon={() => <View style={[styles.dot, { backgroundColor: plateColor(p, unit), borderColor: t.sheetLine }]} />}
                    accessibilityLabel={`${fmt(p)} ${unitWord} plates`}
                  />
                ))}
              </View>

              <SheetPill
                label="Done"
                variant="primary"
                onPress={() => (settingsOnly ? close() : setStep("load"))}
                style={styles.done}
              />
            </Reanimated.View>
          );
        }

        const counts = sideCounts(load.side);
        const perSide = load.side.reduce((a, p) => a + p, 0);
        return (
          <View style={styles.body}>
            <View style={styles.head}>
              <Text style={[styles.title, { color: t.tp }]}>Plate Calculator</Text>
              {name ? (
                <Text style={[styles.sub, { color: t.ts }]}>{setLabel ? `${name} · ${setLabel}` : name}</Text>
              ) : null}
            </View>

            <View style={styles.weightRow}>
              <BounceButton
                onPress={() => nudge(-step1)}
                style={[styles.stepper, { backgroundColor: t.ctrl }]}
                accessibilityLabel={`${fmt(step1)} ${unitWord} less`}
              >
                <Ionicons name="remove" size={24} color={t.tp} />
              </BounceButton>
              <View style={styles.weightText} accessible accessibilityLabel={`${fmt(weight)} ${unitWord}`}>
                <Text style={[styles.weight, { color: t.tp }]}>{fmt(weight)}</Text>
                <Text style={[styles.weightUnit, { color: t.ts }]}>{unitWord}</Text>
              </View>
              <BounceButton
                onPress={() => nudge(step1)}
                style={[styles.stepper, { backgroundColor: t.ctrl }]}
                accessibilityLabel={`${fmt(step1)} ${unitWord} more`}
              >
                <Ionicons name="add" size={24} color={t.tp} />
              </BounceButton>
            </View>

            <PlateBar side={load.side} unit={unit} size="large" />

            <View style={styles.sideHead}>
              <Text style={[styles.section, { color: t.ts }]}>EACH SIDE</Text>
              <Text style={[styles.perSide, { color: t.ts }]}>{`${fmt(perSide)} ${unitWord} a side`}</Text>
            </View>
            <View style={styles.counts}>
              {counts.length === 0 ? (
                <Text style={[styles.note, { color: t.ts }]}>{kind === "machine" ? "No plates" : "Just the bar"}</Text>
              ) : counts.map(c => (
                <View key={c.plate} style={[styles.count, { backgroundColor: t.field }]}>
                  <View style={[styles.dot, { backgroundColor: plateColor(c.plate, unit), borderColor: t.sheetLine }]} />
                  <Text style={[styles.countText, { color: t.tp }]}>{c.count > 1 ? `${fmt(c.plate)} × ${c.count}` : fmt(c.plate)}</Text>
                </View>
              ))}
            </View>
            {!load.exact && weight > bar ? (
              <Text style={[styles.note, { color: t.ts }]}>
                {`Your plates can't make ${fmt(weight)} ${unitWord}. Closest: ${fmt(load.achieved)} ${unitWord}.`}
              </Text>
            ) : null}

            {kind && kind !== "machine" ? (
              <View style={styles.barRow}>
                <Text style={[styles.section, { color: t.ts }]}>{PLATE_KIND_LABEL[kind].toUpperCase()}</Text>
                <View style={styles.barChips}>
                  {[...new Set([...BAR_CHIPS[unit], bar])].sort((a, b) => b - a).map(b => (
                    <FilterChip
                      key={b}
                      label={`${fmt(b)} ${unitWord}`}
                      picked={b === bar}
                      onPress={() => setBar(kind, b)}
                      accessibilityLabel={`${PLATE_KIND_LABEL[kind]} weighs ${fmt(b)} ${unitWord}`}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            <View style={styles.foot}>
              <SheetPill label="Your Plates" onPress={() => setStep("plates")} style={styles.footPill} />
              {onUse ? (
                <SheetPill
                  label={`Use ${fmt(load.achieved)} ${unitWord}`}
                  variant="primary"
                  onPress={() => { onUse(fmt(load.achieved)); close(); }}
                  style={styles.footPill}
                />
              ) : null}
            </View>
          </View>
        );
      }}
    </SimpleSheet>
  );
}

export default memo(PlateCalculatorSheet);

/** A bar's weight, typed. Holds its own text while it's typed in, so a "."
 *  isn't eaten; a number 0 or more is kept as it's typed. */
function BarRow({ label, value, unitWord, first, onChange }: {
  label: string;
  value: number;
  unitWord: string;
  first: boolean;
  onChange: (v: number) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const [text, setText] = useState(() => fmt(value));
  return (
    <View style={[styles.row, !first && { borderTopWidth: 1, borderTopColor: t.sheetLine }]}>
      <Text style={[styles.rowLabel, { color: t.tp }]}>{label}</Text>
      <View style={[styles.input, setInputSurface(t, isDark)]}>
        <TextInput
          value={text}
          onChangeText={v => {
            const typed = typedNumber(v);
            setText(typed);
            const n = parseFloat(typed);
            if (Number.isFinite(n) && n >= 0) onChange(n);
          }}
          keyboardType="decimal-pad"
          selectTextOnFocus
          style={[styles.inputText, { color: t.tp }]}
          accessibilityLabel={`${label} weight`}
        />
      </View>
      <Text style={[styles.rowUnit, { color: t.ts }]}>{unitWord}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body:        { paddingHorizontal: 20, paddingTop: 4, gap: 14 },
  head:        { alignItems: "center", gap: 2, paddingBottom: 2 },
  title:       { fontFamily: FontFamily.bold, fontSize: 20, textAlign: "center" },
  sub:         { fontFamily: FontFamily.semibold, fontSize: 14, textAlign: "center" },
  section:     { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1 },
  sectionAfter:{ marginTop: 6 },
  weightRow:   { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 },
  stepper:     { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", ...PILL_SHADOW },
  weightText:  { flexDirection: "row", alignItems: "baseline", gap: 6 },
  weight:      { fontFamily: FontFamily.bold, fontSize: 44, letterSpacing: -1 },
  weightUnit:  { fontFamily: FontFamily.bold, fontSize: 18 },
  sideHead:    { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  perSide:     { fontFamily: FontFamily.semibold, fontSize: 14 },
  counts:      { flexDirection: "row", flexWrap: "wrap", gap: 8, minHeight: 34 },
  count:       { height: 34, borderRadius: 17, paddingLeft: 10, paddingRight: 14, flexDirection: "row", alignItems: "center", gap: 8 },
  countText:   { fontFamily: FontFamily.bold, fontSize: 15 },
  dot:         { width: 12, height: 12, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth },
  note:        { fontFamily: FontFamily.semibold, fontSize: 14, lineHeight: 19 },
  barRow:      { gap: 8 },
  barChips:    { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chips:       { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  foot:        { flexDirection: "row", gap: 10, paddingTop: 4 },
  footPill:    { flex: 1 },
  done:        { marginTop: 8 },
  row:         { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52 },
  rowLabel:    { flex: 1, fontFamily: FontFamily.semibold, fontSize: 16 },
  input:       { width: 76, height: 36, borderRadius: 10, justifyContent: "center" },
  inputText:   { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center", paddingVertical: 0 },
  rowUnit:     { width: 30, fontFamily: FontFamily.semibold, fontSize: 14 },
});
