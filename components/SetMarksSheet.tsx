// One logged set's marks, changed after the workout (user request,
// 2026-11-26: "make sure we can edit these after doing a workout on the
// journal"): from the button beside a working set's number on the Journal's
// workout page while it's being edited (app/workout-detail.tsx). Whether it
// was a drop set, and how hard it was: the same RPE (or RIR) and Failure the
// Workout tab's chips give as a set is ticked (components/EffortChips), or
// cleared. utils/setMarks.ts keeps them; the page saves them with the rest.

import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import SimpleSheet from "./trainer/SimpleSheet";
import SheetPill, { SheetToggle } from "./SheetPill";
import FilterChip from "./FilterChip";
import { APP_DARK, APP_LIGHT, DANGER, FontFamily } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { EFFORT_RPES, effortValueText, type EffortPick, type EffortScale } from "../utils/setMarks";

function SetMarksSheet({ visible, onClose, title, subtitle, drop, dropAllowed = true, onToggleDrop, picked, scale, onPick }: {
  visible: boolean;
  onClose: () => void;
  /** "Set 2", "Drop set". */
  title: string;
  /** The exercise and what was logged: "Barbell Bench Press · 100 kg × 8". */
  subtitle?: string;
  drop: boolean;
  /** False for an exercise's only straight set: it keeps one. */
  dropAllowed?: boolean;
  onToggleDrop: () => void;
  picked: EffortPick;
  scale: EffortScale;
  /** A rating picked, or null: cleared. */
  onPick: (pick: EffortPick) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const word = scale === "rir" ? "RIR" : "RPE";
  const failed = !!picked && "failure" in picked;
  return (
    <SimpleSheet
      visible={visible}
      onClose={onClose}
      footer={close => <SheetPill label="Done" variant="primary" onPress={close} />}
    >
      <View style={styles.body}>
        <View style={styles.head}>
          <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
          {subtitle ? <Text style={[styles.sub, { color: t.ts }]} numberOfLines={2}>{subtitle}</Text> : null}
        </View>

        {drop || dropAllowed ? (
        <SheetToggle
          label="Drop Set"
          icon={c => <Ionicons name="trending-down-outline" size={18} color={c} />}
          value={drop}
          onChange={onToggleDrop}
          outline={false}
        />
        ) : null}

        <Text style={[styles.section, { color: t.ts }]}>{scale === "rir" ? "REPS LEFT IN THE TANK (RIR)" : "HOW HARD IT WAS (RPE)"}</Text>
        <View style={styles.chips}>
          {EFFORT_RPES.map(rpe => (
            <FilterChip
              key={rpe}
              label={effortValueText(rpe, scale)}
              picked={!!picked && "rpe" in picked && picked.rpe === rpe}
              onPress={() => onPick(!!picked && "rpe" in picked && picked.rpe === rpe ? null : { rpe })}
              accessibilityLabel={`${word} ${effortValueText(rpe, scale)}`}
            />
          ))}
          <FilterChip label="Failure" color={DANGER} picked={failed} onPress={() => onPick(failed ? null : { failure: true })} accessibilityLabel="To failure" />
        </View>
        {picked ? <SheetPill label="Clear Rating" onPress={() => onPick(null)} /> : null}
      </View>
    </SimpleSheet>
  );
}

export default memo(SetMarksSheet);

const styles = StyleSheet.create({
  body:    { paddingHorizontal: 20, paddingTop: 4, gap: 12 },
  head:    { alignItems: "center", gap: 2, paddingBottom: 4 },
  title:   { fontFamily: FontFamily.bold, fontSize: 20, textAlign: "center" },
  sub:     { fontFamily: FontFamily.semibold, fontSize: 14, textAlign: "center" },
  section: { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1, paddingHorizontal: 4, marginTop: 4, marginBottom: -4 },
  chips:   { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center", paddingVertical: 4 },
});
