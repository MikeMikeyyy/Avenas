// components/trainer/WeekRecap.tsx
//
// A group's week at the top of its Group Activity, three numbers: the
// workouts its members logged, the PRs, and the weight lifted (utils/groupWins.ts
// GroupWeek / weekRecapStats, the server's sum: 0080; user pick C, 2026-12-10, after asking for
// "less info and more of the key words", and Lifted of five tried beside the
// first two). The latest few wins follow it, one line each.
//
// THIS WEEK centred over them, each number centred in its third with a line
// between them (user pick Dividers, of Centred, Dividers and Spread tried on
// the phone, 2026-12-10: at the left they left a lot of space on the right;
// THIS WEEK tried back at the left, then centred again). A number too wide
// for its third shrinks to fit rather than wrapping.

import { Fragment } from "react";
import { StyleSheet, Text, View } from "react-native";

import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import type { RecapStat } from "../../utils/groupWins";

export default function WeekRecap({ stats, isDark }: { stats: RecapStat[]; isDark: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={`This week: ${stats.map(s => `${s.value} ${s.label}`).join(", ")}`}
    >
      <Text style={[styles.eyebrow, { color: t.ts }]}>THIS WEEK</Text>
      <View style={styles.stats}>
        {stats.map((s, i) => (
          <Fragment key={s.label}>
            {i > 0 ? <View style={[styles.divider, { backgroundColor: t.div }]} /> : null}
            <View style={styles.stat}>
              <Text style={[styles.number, { color: t.tp }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                {s.value}
              </Text>
              <Text style={[styles.label, { color: t.ts }]}>{s.label}</Text>
            </View>
          </Fragment>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14, gap: 8 },
  eyebrow: { fontFamily: FontFamily.bold, fontSize: 11, letterSpacing: 0.6, textAlign: "center" },
  stats: { flexDirection: "row", gap: 10 },
  stat: { flex: 1, minWidth: 0, gap: 1, alignItems: "center" },
  divider: { width: 1, alignSelf: "stretch", marginVertical: 4 },
  number: { fontFamily: FontFamily.bold, fontSize: 26, lineHeight: 30, textAlign: "center" },
  label: { fontFamily: FontFamily.semibold, fontSize: 12, textAlign: "center" },
});
