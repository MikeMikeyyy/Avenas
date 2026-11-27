import { View, Text, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { APP_DARK, APP_LIGHT, BTN_SLATE, BTN_SLATE_DARK, FontFamily } from "../../constants/theme";
import { BACK_SIZE, BACK_TOP } from "../BackButton";

// Where a new account is in the steps after signing up: the profile, then the
// Terms (user pick, 2026-11-27, the Onboarding Redesign canvas). A bar a step,
// the ones done and this one in the slate of the app's main button, over the
// page in the back button's row, its centre on the button's.
export default function StepProgress({ step, of, isDark }: { step: number; of: number; isDark: boolean }) {
  const insets = useSafeAreaInsets();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const done = isDark ? BTN_SLATE_DARK : BTN_SLATE;
  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { top: insets.top + BACK_TOP }]}
      accessible
      accessibilityLabel={`Step ${step} of ${of}`}
    >
      <View style={styles.bars}>
        {Array.from({ length: of }, (_, i) => (
          <View key={i} style={[styles.bar, { backgroundColor: i < step ? done : t.quietCtrl }]} />
        ))}
      </View>
      <Text style={[styles.label, { color: t.ts }]}>{`Step ${step} of ${of}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap:  { position: "absolute", left: 0, right: 0, height: BACK_SIZE, alignItems: "center", justifyContent: "center", gap: 5 },
  bars:  { flexDirection: "row", gap: 4 },
  bar:   { width: 28, height: 4, borderRadius: 2 },
  label: { fontFamily: FontFamily.semibold, fontSize: 12 },
});
