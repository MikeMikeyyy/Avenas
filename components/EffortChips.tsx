// The effort chips (user pick, 2026-11-26: the "Drop Sets, Failure and
// Effort" canvas, option 5B): the row of a set just ticked, with Settings' Log
// Effort on, turns into a sliding row of how hard it was, in the row's own
// height. So nothing on the card moves when they open or close, and the
// plates line under the set up next stays where it is (components/PlateLine).
// The row's ends fade rather than cut a chip off beside the tick (user pick,
// 2026-12-18, C of five tried on the phone: a sliced chip there read as messy).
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
// again it should log that"; it read as Skip). Done keeps it as well.
// Changing one is an untick and a tick, which opens them again. The exercise's
// ··· sheet only shows it there (user request, 2026-12-17); on a logged workout
// being edited the same sheet rates a set and clears it, since nothing is
// ticked on that page (user request, 2026-12-20; components/ExerciseSheet.tsx).

import { memo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { TouchableOpacity } from "./Touchables";
import Reanimated, { FadeIn } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";

import MaskedView from "./MaskedView";

import { ACCT, APP_DARK, APP_LIGHT, DANGER, FontFamily, ON_FILL, dangerTextColor } from "../constants/theme";
import { cardButton } from "../constants/buttons";
import { EFFORT_RPES, effortValueText, type EffortPick, type EffortScale } from "../utils/setMarks";

/** A chip's height: under the row's 56, its boxes' 40 less a little. */
const CHIP_H = 34;
/** The space between chips. */
const GAP = 6;
/** How far a chip fades as it goes under the row's edge. */
const FADE_W = 22;
const ALONG = { start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 } };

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

  // The chips fade as they go under either edge of the row, never cut off
  // beside the tick (user pick, 2026-12-18, of five tried on the phone): an
  // edge fades only while there's more past it, so the first chip shows
  // whole at the start and Skip whole at the end.
  const [viewW, setViewW] = useState(0);
  const [contentW, setContentW] = useState(0);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const noteScroll = (x: number) => {
    const start = x <= 1;
    const end = contentW > 0 && viewW > 0 && x + viewW >= contentW - 1;
    if (start !== atStart) setAtStart(start);
    if (end !== atEnd) setAtEnd(end);
  };

  return (
    <Reanimated.View entering={FadeIn.duration(160)} style={styles.wrap}>
      <Text style={[styles.word, { color: t.ts }]} accessibilityElementsHidden importantForAccessibility="no">{word}</Text>
      <MaskedView
        style={styles.masked}
        maskElement={
          <View style={styles.mask}>
            {atStart ? null : <LinearGradient colors={["transparent", "black"]} start={ALONG.start} end={ALONG.end} style={styles.fade} />}
            <View style={styles.maskShown} />
            {atEnd ? null : <LinearGradient colors={["black", "transparent"]} start={ALONG.start} end={ALONG.end} style={styles.fade} />}
          </View>
        }
      >
        <ScrollView
          ref={rowRef}
          onLayout={e => { const w = e.nativeEvent.layout.width; if (Math.abs(w - viewW) > 0.5) setViewW(w); }}
          onContentSizeChange={w => {
            if (Math.abs(w - contentW) > 0.5) setContentW(w);
            if (failurePlanned) {
              rowRef.current?.scrollToEnd({ animated: false });
              setAtStart(viewW > 0 ? w <= viewW + 1 : false);
              setAtEnd(true);
            }
          }}
          onScroll={e => noteScroll(e.nativeEvent.contentOffset.x)}
          scrollEventThrottle={16}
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
      </MaskedView>
    </Reanimated.View>
  );
}

export default memo(EffortChips);

const styles = StyleSheet.create({
  // Clear of the tick by the same gap as between chips (its circle sits 4
  // inside its column).
  wrap:     { flex: 1, flexDirection: "row", alignItems: "center", gap: GAP, height: CHIP_H, marginLeft: 4, marginRight: GAP - 4 },
  word:     { fontFamily: FontFamily.semibold, fontSize: 11, letterSpacing: 0.4 },
  row:      { alignItems: "center", gap: GAP },
  masked:   { flex: 1, height: CHIP_H },
  mask:     { ...StyleSheet.absoluteFill, flexDirection: "row" },
  maskShown: { flex: 1, backgroundColor: "black" },
  fade:     { width: FADE_W, height: "100%" },
  chip:     { minWidth: 38, height: CHIP_H, borderRadius: CHIP_H / 2, paddingHorizontal: 10, alignItems: "center", justifyContent: "center" },
  wide:     { paddingHorizontal: 12 },
  chipText: { fontFamily: FontFamily.bold, fontSize: 14 },
});
