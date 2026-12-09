// The effort chips (user pick, 2026-11-26: the "Drop Sets, Failure and
// Effort" canvas, option 5B): the row of a set just ticked, with Settings' Log
// Effort on, turns into a sliding row of how hard it was, in the row's own
// height. So nothing on the card moves when they open or close, and the
// plates line under the set up next stays where it is (components/PlateLine).
//
// They stay on a set till it's rated or Skip puts them away, whatever's ticked
// after it, so a set ticked on the lock screen is rated in the app (user
// request, 2026-11-27; always, since Settings' Rate Every Set went on
// 2026-12-08). A pick is the set's RPE (or, as RIR, the reps left:
// utils/setMarks.ts keeps RPE either way), or Failure. The screen draws them
// in place of the row's PREVIOUS, KG and REPS; the set's label and its tick
// stay beside them, so the tick still unticks it.
//
// A tap on a chip always logs it, never takes it away: a pick closes the
// chips, so the only time one shows chosen is a set ticked again after its
// rating (an untick keeps it), and a tap on that same 8 is the set rated 8
// again (user report, 2026-12-09: "if i click 8 or any of the same number
// again it should log that"; it read as Skip). Done keeps it as well;
// clearing one is the exercise's ··· sheet (Effort, Clear Rating,
// components/ExerciseSheet), or the Journal's workout page (SetMarksSheet).

import { memo, useRef } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, type ScrollViewInstance } from "react-native";
import Reanimated, { FadeIn } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

import { ACCT, APP_DARK, APP_LIGHT, DANGER, FontFamily, ON_FILL, dangerTextColor } from "../constants/theme";
import { cardButton } from "../constants/buttons";
import { EFFORT_RPES, effortValueText, type EffortPick, type EffortScale } from "../utils/setMarks";

/** A chip's height: under the row's 56, its boxes' 40 less a little. */
const CHIP_H = 34;

function EffortChips({ scale, target, targetFailure = false, picked, isDark, onPick, onSkip }: {
  scale: EffortScale;
  /** The program's target for the set (ProgramSet.rpe), ringed while
   *  nothing's picked: a tap on it is "as planned". */
  target?: number;
  /** The program says to take the set to failure (ProgramSet.failure): the
   *  Failure chip ringed as its target, in red, while nothing's picked (user
   *  pick, 2026-12-09, the Failure Sets canvas, E). */
  targetFailure?: boolean;
  /** What the set has now, chosen among the chips. */
  picked: EffortPick;
  isDark: boolean;
  onPick: (pick: EffortPick) => void;
  onSkip: () => void;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const plain = cardButton(t);
  const tap = (then: () => void) => () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); then(); };
  const word = scale === "rir" ? "RIR" : "RPE";
  const failed = !!picked && "failure" in picked;
  const failurePlanned = !picked && targetFailure;
  // A set to failure opens at the row's end, its Failure chip in sight beside
  // 9.5 and 10 (the RPEs come first, so it was past the row's edge).
  const rowRef = useRef<ScrollViewInstance>(null);
  return (
    <Reanimated.View entering={FadeIn.duration(160)} style={styles.wrap}>
      <Text style={[styles.word, { color: t.ts }]} accessibilityElementsHidden importantForAccessibility="no">{word}</Text>
      <ScrollView
        ref={rowRef}
        onContentSizeChange={failurePlanned ? () => rowRef.current?.scrollToEnd({ animated: false }) : undefined}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.row}
      >
        {EFFORT_RPES.map(rpe => {
          const on = !!picked && "rpe" in picked && picked.rpe === rpe;
          const planned = !picked && target === rpe;
          const label = effortValueText(rpe, scale);
          return (
            <TouchableOpacity
              key={rpe}
              onPress={tap(() => onPick({ rpe }))}
              activeOpacity={0.7}
              style={[styles.chip, on ? { backgroundColor: ACCT, borderColor: ACCT, borderWidth: plain.borderWidth } : planned ? [plain, { borderColor: ACCT, borderWidth: 1.5 }] : plain]}
              accessibilityRole="button"
              accessibilityLabel={`${word} ${label}${planned ? ", the target" : ""}`}
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.chipText, { color: on ? ON_FILL : t.tp }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          onPress={tap(() => onPick({ failure: true }))}
          activeOpacity={0.7}
          style={[styles.chip, styles.wide, failed ? { backgroundColor: DANGER, borderColor: DANGER, borderWidth: plain.borderWidth } : failurePlanned ? [plain, { borderColor: DANGER, borderWidth: 1.5 }] : plain]}
          accessibilityRole="button"
          accessibilityLabel={`To failure${failurePlanned ? ", the target" : ""}`}
          accessibilityState={{ selected: failed }}
        >
          <Text style={[styles.chipText, { color: failed ? ON_FILL : dangerTextColor(isDark) }]}>Failure</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={tap(onSkip)}
          activeOpacity={0.7}
          style={[styles.chip, styles.wide]}
          accessibilityRole="button"
          accessibilityLabel={picked ? "Done rating" : "Skip rating"}
          hitSlop={{ top: 6, bottom: 6 }}
        >
          <Text style={[styles.chipText, { color: t.ts }]}>{picked ? "Done" : "Skip"}</Text>
        </TouchableOpacity>
      </ScrollView>
    </Reanimated.View>
  );
}

export default memo(EffortChips);

const styles = StyleSheet.create({
  wrap:     { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, height: CHIP_H, marginLeft: 4 },
  word:     { fontFamily: FontFamily.semibold, fontSize: 11, letterSpacing: 0.4 },
  row:      { alignItems: "center", gap: 6, paddingRight: 8 },
  chip:     { minWidth: 38, height: CHIP_H, borderRadius: CHIP_H / 2, paddingHorizontal: 10, alignItems: "center", justifyContent: "center" },
  wide:     { paddingHorizontal: 12 },
  chipText: { fontFamily: FontFamily.bold, fontSize: 14 },
});
