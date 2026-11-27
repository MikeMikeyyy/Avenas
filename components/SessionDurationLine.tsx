// components/SessionDurationLine.tsx
//
// "Duration: 1h 5m" under a session's start and end wheels, and beneath it,
// when the two look like a slip, what's wrong (utils/sessionTime.ts
// sessionTimesWarning): an end before the start made a 23-hour workout with
// nothing said. Both time sheets draw it: the Workout tab's and Journal
// workout page's TimeEditSheet, and Log Workout's Workout Time.

import { StyleSheet, Text, View } from "react-native";
import { APP_DARK, APP_LIGHT, FontFamily, dangerTextColor } from "../constants/theme";
import { computeDurationMins, fmtDurationMins, sessionTimesWarning, type TimeVal } from "../utils/sessionTime";

export default function SessionDurationLine({ start, end, isDark }: { start: TimeVal; end: TimeVal; isDark: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const warning = sessionTimesWarning(start, end);
  const color = warning ? dangerTextColor(isDark) : t.ts;
  return (
    <View style={styles.wrap} accessibilityLiveRegion="polite">
      <Text style={[styles.duration, { color }]}>Duration: {fmtDurationMins(computeDurationMins(start, end))}</Text>
      {warning ? <Text style={[styles.warning, { color }]}>{warning}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap:     { paddingVertical: 14, paddingHorizontal: 24, gap: 4 },
  duration: { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center" },
  warning:  { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18, textAlign: "center" },
});
