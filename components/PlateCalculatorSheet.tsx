// The Plate Calculator (user request and canvas pick, 2026-11-26, option A):
// what goes on each side of the bar for a weight, drawn as the bar itself.
// Opened from the plates key on the keyboard tools while a plate-loaded lift's
// weight box is typed in, from the line under the set up next
// (components/PlateLine.tsx), and from Settings' Your Plates, which opens on
// its second step alone.
//
// It opens on the set's weight: typed, else last time's, the program's or the
// set above's (utils/plates.ts plateStartWeight; user request, 2026-11-27, so
// 100 kg isn't counted up to from the bar). The big number is typed into as
// well (a tap on it, the same day): the plates follow each key, and a weight
// under the bar goes back to the bar as typing ends. A tap on the sheet away
// from a button puts the keyboard away, as does Use or Your Plates.
//
// − and + move the weight by a pair of the lightest plate, round buttons
// (STEPPER, a circle of its own inside BounceButton: its width and height go
// to the button's outer touchable, so a fill on the button itself was only
// the icon's size, a small blob; user report, 2026-11-27). Under BAR WEIGHT
// and "Pick what the empty barbell you use for Overhead Press weighs.", the
// bar's chips are what the lift's bar weighs (not saved weights: the user read
// "SMITH MACHINE 20 kg 15 kg 10 kg" as those), 0 kg among them, kept for this
// lift alone (user request, 2026-12-02: "barbell shoulder press i use these
// fixed weight barbells ... some might use a bar that is 10 or 20kg"; a pick
// went to every lift on that bar, so 0 on the press made the squat's bar 0).
// Picking Your Plates' weight for the bar puts the lift back on Your Plates
// (utils/plates.ts withLiftBar). With no bar, no plates reads "No plates".
// Use writes the weight into the set's box. A weight the plates can't make
// exactly says so and loads the closest under it, which is what Use then
// writes.
//
// A machine has LOADED ON there instead: One Side or Both Sides
// (components/PlateSidesControl.tsx; user request, 2026-12-11, for the hip
// thrust machine, stacked on one side at a lot of gyms), kept for that machine
// alone. On one side all of the weight is there: the drawing has plates on one
// end, the plates read "60 kg on one side", and − and + move by one plate, not
// a pair.
//
// Your Plates, its second step (a sheet's interactions are steps of one
// sheet): each bar's weight, and which plates the gym has, in the unit the app
// is in (utils/plates.ts PlateSetup, kept on this phone). Its bar boxes
// bring up the number pad with no floating down key and no room left for one
// (SimpleSheet `keyboardKey={false}`; user report, 2026-11-27: the key's gap
// left the sheet squeezed between it and the keyboard), the sheet on the keys.
//
// Each step's buttons are the sheet's footer, pinned under what scrolls, so
// they're in reach however the step runs: Your Plates' Done was the last thing
// in it, under the keyboard's top until scrolled to (user report, the same
// day). Done puts the keyboard away with it, so it's the way out of typing.

import { memo, useState } from "react";
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native";
import Reanimated, { FadeIn } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

import SimpleSheet from "./trainer/SimpleSheet";
import SheetPill from "./SheetPill";
import BounceButton from "./BounceButton";
import FilterChip from "./FilterChip";
import PlateBar, { plateColor } from "./PlateBar";
import PlateSidesControl from "./PlateSidesControl";
import { APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { PILL_SHADOW, setInputSurface } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import {
  ALL_PLATES, PLATE_KINDS, PLATE_KIND_LABEL, barFor, loadFor, plateStep, sideCounts, withLiftBar,
  type PlateKind, type PlateSetup, type PlateSides, type PlateUnit,
} from "../utils/plates";
import { trimNumber, typedNumber } from "../utils/units";

/** The bars the sheet offers as chips, beside the lift's own and Your Plates'
 *  for its bar: 0 for a fixed barbell, its weight counted in what's typed. */
const BAR_CHIPS: Record<PlateUnit, number[]> = { kg: [20, 15, 10, 0], lb: [45, 35, 25, 0] };
/** Each bar in words, for BAR WEIGHT's line: "your empty Smith machine bar". */
const BAR_NOUN: Record<Exclude<PlateKind, "machine">, string> = {
  barbell: "barbell", ez: "EZ bar", smith: "Smith machine bar", trap: "trap bar",
};
/** The − and + buttons' size. */
const STEPPER = 60;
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
  /** The lift's exerciseIdentity, its own bar kept by; absent from Settings. */
  lift?: string;
  unit: PlateUnit;
  /** The weight it opens on, in `unit`: the set's, else the bar. */
  initialWeight?: number | null;
  /** The side already on the bar (the set before's), so the plates shown are
   *  the fewest changes from it (utils/plates.ts loadFor). */
  fromSide?: readonly number[];
  /** How many sides the lift's plates go on (utils/plates.ts plateLiftFor),
   *  and a pick of it; absent where it isn't the lift's own to pick. */
  sides?: PlateSides;
  onSides?: (sides: PlateSides) => void;
  setup: PlateSetup;
  /** A bar's weight or the plates changed: kept for next time. */
  onSetupChange: (next: PlateSetup) => void;
  /** Use: the weight into the set's box, as typed. */
  onUse?: (weight: string) => void;
}

function PlateCalculatorSheet({
  visible, onClose, name, setLabel, kind, lift, unit, initialWeight, fromSide, sides = 2, onSides, setup, onSetupChange, onUse,
}: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const mine = setup[unit];
  const bar = kind ? barFor(mine, kind, lift ?? "") : 0;
  const settingsOnly = !kind;

  // Each opening starts on the set's weight (state following a prop, set in
  // render), and on the calculator unless it's Settings' Your Plates.
  const [shownFor, setShownFor] = useState(visible);
  const [weight, setWeight] = useState(() => initialWeight ?? bar);
  // The big number as it's typed, while its box has the keyboard; null
  // otherwise, when it shows the weight.
  const [typing, setTyping] = useState<string | null>(null);
  const [step, setStep] = useState<"load" | "plates">(settingsOnly ? "plates" : "load");
  if (visible !== shownFor) {
    setShownFor(visible);
    if (visible) {
      setWeight(initialWeight ?? bar);
      setTyping(null);
      setStep(settingsOnly ? "plates" : "load");
    }
  }

  const load = loadFor(weight, bar, mine.plates, fromSide, sides);
  const step1 = plateStep(mine.plates, sides);
  const unitWord = unit === "kg" ? "kg" : "lbs";
  const nudge = (by: number) => {
    const next = Math.min(MAX_WEIGHT[unit], Math.max(bar, Math.round((weight + by) * 100) / 100));
    setWeight(next);
    if (typing !== null) setTyping(fmt(next));
  };
  // Typed into the big number: the weight follows each key; under the bar it
  // goes back to the bar as typing ends.
  const typeWeight = (v: string) => {
    const typed = typedNumber(v);
    setTyping(typed);
    const n = parseFloat(typed);
    if (Number.isFinite(n) && n >= 0) setWeight(Math.min(MAX_WEIGHT[unit], Math.round(n * 100) / 100));
  };
  const endTyping = () => {
    setTyping(null);
    setWeight(w => Math.max(bar, w));
  };
  const shown = typing ?? fmt(weight);

  // Your Plates' BAR WEIGHTS: every lift on that bar without its own.
  const setBar = (k: PlateKind, kg: number) =>
    onSetupChange({ ...setup, [unit]: { ...mine, bars: { ...mine.bars, [k]: kg } } });
  // BAR WEIGHT's chips: this lift's bar alone.
  const setLiftBar = (k: PlateKind, l: string, kg: number) =>
    onSetupChange({ ...setup, [unit]: withLiftBar(mine, k, l, kg) });
  const togglePlate = (p: number) => {
    const has = mine.plates.includes(p);
    // A gym has at least one plate.
    if (has && mine.plates.length <= 1) return;
    const plates = ALL_PLATES[unit].filter(q => (q === p ? !has : mine.plates.includes(q)));
    onSetupChange({ ...setup, [unit]: { ...mine, plates } });
  };

  return (
    <SimpleSheet
      visible={visible}
      onClose={onClose}
      stepKey={step}
      keyboardKey={false}
      footer={close => (step === "plates" ? (
        <View style={styles.footRow}>
          <SheetPill
            label="Done"
            variant="primary"
            onPress={() => {
              Keyboard.dismiss();
              if (settingsOnly) close(); else setStep("load");
            }}
          />
        </View>
      ) : (
        <View style={[styles.footRow, styles.foot]}>
          <SheetPill label="Your Plates" onPress={() => { Keyboard.dismiss(); setStep("plates"); }} style={styles.footPill} />
          {onUse ? (
            <SheetPill
              label={`Use ${fmt(load.achieved)} ${unitWord}`}
              variant="primary"
              onPress={() => { Keyboard.dismiss(); onUse(fmt(load.achieved)); close(); }}
              style={styles.footPill}
            />
          ) : null}
        </View>
      ))}
    >
      {() => {
        if (step === "plates") {
          return (
            <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
              <Text style={[styles.title, { color: t.tp }]}>Your Plates</Text>

              {/* What each bar weighs empty, said in words: a box beside a
                  bar's name read as a weight to save for it (user report,
                  2026-11-27). */}
              <View style={styles.barHead}>
                <Text style={[styles.section, { color: t.ts }]}>BAR WEIGHTS</Text>
                <Text style={[styles.barHint, { color: t.ts }]}>What each bar weighs empty. The calculator adds your plates to it. A lift you picked a bar weight for keeps its own.</Text>
              </View>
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
                  <FilterChip repeat
                    key={p}
                    label={fmt(p)}
                    picked={mine.plates.includes(p)}
                    onPress={() => togglePlate(p)}
                    icon={() => <View style={[styles.dot, { backgroundColor: plateColor(p, unit), borderColor: t.sheetLine }]} />}
                    accessibilityLabel={`${fmt(p)} ${unitWord} plates`}
                  />
                ))}
              </View>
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
              <BounceButton repeat onPress={() => nudge(-step1)} accessibilityLabel={`${fmt(step1)} ${unitWord} less`} accessibilityRole="button">
                <View style={[styles.stepper, { backgroundColor: t.ctrl }]}>
                  <Ionicons name="remove" size={30} color={t.tp} />
                </View>
              </BounceButton>
              {/* The weight, typed into with a tap: a box of its own, as
                  every number you type is. The hidden copy of its text sizes
                  it, the box over it taking its width. */}
              <View style={[styles.weightBox, setInputSurface(t, isDark)]}>
                <View>
                  <Text style={[styles.weight, styles.weightSizer]} accessibilityElementsHidden importantForAccessibility="no">{shown || "0"}</Text>
                  <TextInput
                    value={shown}
                    onChangeText={typeWeight}
                    onFocus={() => setTyping(fmt(weight))}
                    onBlur={endTyping}
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                    style={[StyleSheet.absoluteFill, styles.weight, styles.weightInput, { color: t.tp }]}
                    accessibilityLabel={`Weight in ${unitWord}`}
                  />
                </View>
                <Text style={[styles.weightUnit, { color: t.ts }]}>{unitWord}</Text>
              </View>
              <BounceButton repeat onPress={() => nudge(step1)} accessibilityLabel={`${fmt(step1)} ${unitWord} more`} accessibilityRole="button">
                <View style={[styles.stepper, { backgroundColor: t.ctrl }]}>
                  <Ionicons name="add" size={30} color={t.tp} />
                </View>
              </BounceButton>
            </View>

            <PlateBar side={load.side} unit={unit} size="large" sides={sides} />

            <View style={styles.sideHead}>
              <Text style={[styles.section, { color: t.ts }]}>{sides === 1 ? "PLATES" : "EACH SIDE"}</Text>
              <Text style={[styles.perSide, { color: t.ts }]}>{`${fmt(perSide)} ${unitWord} ${sides === 1 ? "on one side" : "a side"}`}</Text>
            </View>
            <View style={styles.counts}>
              {counts.length === 0 ? (
                <Text style={[styles.note, { color: t.ts }]}>{bar === 0 ? "No plates" : "Just the bar"}</Text>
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

            {kind && kind !== "machine" && lift ? (
              <View style={styles.barRow}>
                {/* What the bar weighs, said in words: under the bar's name
                    alone the chips read as saved weights (user report,
                    2026-11-27). The lift named, as the pick is its own. */}
                <View style={styles.barHead}>
                  <Text style={[styles.section, { color: t.ts }]}>BAR WEIGHT</Text>
                  <Text style={[styles.barHint, { color: t.ts }]}>
                    {name ? `Pick what the empty ${BAR_NOUN[kind]} you use for ${name} weighs.` : `Pick what your empty ${BAR_NOUN[kind]} weighs.`}
                  </Text>
                </View>
                <View style={styles.barChips}>
                  {[...new Set([...BAR_CHIPS[unit], mine.bars[kind], bar])].sort((a, b) => b - a).map(b => (
                    <FilterChip repeat
                      key={b}
                      label={`${fmt(b)} ${unitWord}`}
                      picked={b === bar}
                      onPress={() => setLiftBar(kind, lift, b)}
                      accessibilityLabel={`${PLATE_KIND_LABEL[kind]}${name ? ` for ${name}` : ""} weighs ${fmt(b)} ${unitWord}`}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {onSides ? (
              <View style={styles.barRow}>
                <View style={styles.barHead}>
                  <Text style={[styles.section, { color: t.ts }]}>LOADED ON</Text>
                  <Text style={[styles.barHint, { color: t.ts }]}>
                    {name ? `Pick where the plates go for ${name}.` : "Pick where the plates go."}
                  </Text>
                </View>
                <PlateSidesControl sides={sides} onSides={onSides} />
              </View>
            ) : null}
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
  stepper:     { width: STEPPER, height: STEPPER, borderRadius: STEPPER / 2, alignItems: "center", justifyContent: "center", ...PILL_SHADOW },
  weightBox:   { flexDirection: "row", alignItems: "center", gap: 6, height: 66, borderRadius: 18, paddingHorizontal: 16 },
  weight:      { fontFamily: FontFamily.bold, fontSize: 44, letterSpacing: -1 },
  // Its width only: a little over the text, so the caret has room.
  weightSizer: { opacity: 0, paddingHorizontal: 3, minWidth: 40 },
  weightInput: { textAlign: "center", padding: 0 },
  weightUnit:  { fontFamily: FontFamily.bold, fontSize: 18 },
  sideHead:    { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  perSide:     { fontFamily: FontFamily.semibold, fontSize: 14 },
  counts:      { flexDirection: "row", flexWrap: "wrap", gap: 8, minHeight: 34 },
  count:       { height: 34, borderRadius: 17, paddingLeft: 10, paddingRight: 14, flexDirection: "row", alignItems: "center", gap: 8 },
  countText:   { fontFamily: FontFamily.bold, fontSize: 15 },
  dot:         { width: 12, height: 12, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth },
  note:        { fontFamily: FontFamily.semibold, fontSize: 14, lineHeight: 19 },
  barRow:      { gap: 8 },
  barHead:     { gap: 3 },
  barHint:     { fontFamily: FontFamily.semibold, fontSize: 14, lineHeight: 19 },
  barChips:    { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chips:       { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  footRow:     { paddingHorizontal: 20, paddingTop: 12 },
  foot:        { flexDirection: "row", gap: 10 },
  footPill:    { flex: 1 },
  row:         { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52 },
  rowLabel:    { flex: 1, fontFamily: FontFamily.semibold, fontSize: 16 },
  input:       { width: 76, height: 36, borderRadius: 10, justifyContent: "center" },
  inputText:   { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center", paddingVertical: 0 },
  rowUnit:     { width: 30, fontFamily: FontFamily.semibold, fontSize: 14 },
});
