// The red F on a set's number when its program says to take it to failure
// (ProgramSet.failure, utils/setMarks.ts isFailureSet; user pick, 2026-12-09,
// the Failure Sets canvas, B): the number stays, so set 4 is still "set 4" in a
// coach's note, and the F hangs off its top right, the way the PR trophy hangs
// off its left. On the Workout tab, an exercise's ··· sheet, the builder and a
// program's page.
//
// Put it inside the View that holds just the number: its Text (`on="number"`,
// the Workout tab's bare number), or the badge round it (`on="badge"`, sitting
// on the badge's corner). It's placed from that box's right edge in points,
// never by a percentage (CLAUDE.md: Yoga measures an absolute child's
// percentage against the room its parent was given), so it sits the same off
// "4" as off "10", and the number never moves.

import { StyleSheet, Text, View } from "react-native";

import { DANGER, FontFamily, ON_FILL } from "../constants/theme";

/** Its size: a size under the PR trophy's 16, a mark and not the number. */
const TAG = 14;

export default function FailureTag({ show, on, spoken = true }: {
  show: boolean;
  /** Off a bare number's top right, a point clear of it, or on a badge's top
   *  right corner. */
  on: "number" | "badge";
  /** Read out as "To failure"; off where the words beside it say so already. */
  spoken?: boolean;
}) {
  if (!show) return null;
  return (
    <View
      pointerEvents="none"
      style={[styles.tag, on === "number" ? styles.offNumber : styles.onBadge]}
      accessible={spoken}
      accessibilityLabel={spoken ? "To failure" : undefined}
      accessibilityElementsHidden={!spoken}
      importantForAccessibility={spoken ? "yes" : "no-hide-descendants"}
    >
      <Text style={styles.text} allowFontScaling={false}>F</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    position: "absolute",
    width: TAG,
    height: TAG,
    borderRadius: TAG / 2,
    backgroundColor: DANGER,
    alignItems: "center",
    justifyContent: "center",
  },
  // Its left edge a point past the number's right, raised to the top of the
  // line, like a mark written over its corner.
  offNumber: { right: -(TAG + 1), top: -6 },
  // Over the badge's corner, as far out as in.
  onBadge: { right: -TAG / 2 + 2, top: -TAG / 2 + 2 },
  text: { fontFamily: FontFamily.bold, fontSize: 9.5, lineHeight: TAG, color: ON_FILL, textAlign: "center", includeFontPadding: false },
});
