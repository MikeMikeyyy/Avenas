// "Remove a Trainer" on the My Trainers pages (trainer and gym-user sides).
//
// It used to open an alert listing every trainer as a button, which stops
// working past a few trainers: the list outgrows the alert and the names read
// as one undifferentiated column. Instead the page goes into a remove mode: a
// red minus on each trainer's own card, and this bar above the list saying so,
// with Done to leave it. A minus still asks "are you sure" before anything
// happens (the page's own remove confirm).

import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, ZoomIn, ZoomOut } from "react-native-reanimated";
import BounceButton from "../BounceButton";
import GlassButton from "../GlassButton";
import { APP_DARK, APP_LIGHT, DANGER_BRIGHT, FontFamily } from "../../constants/theme";
import { haloGlow, PILL_H_XS } from "../../constants/buttons";
import { useTheme } from "../../contexts/ThemeContext";

/** "Remove a trainer" at the foot of the list, which starts remove mode: red
 *  glass with white words, as every labelled delete button is (user request,
 *  2026-12-23; it was grey, quiet since it only shows the minuses, and before
 *  that bare grey words that didn't read as a button, 2026-11-06). It needs a
 *  connection, as each minus does: offline its red fades and its words stay
 *  whole (the ink GlassButton hands it). */
export function RemoveModeButton({ onPress }: { onPress: () => void }) {
  return (
    <GlassButton tint={DANGER_BRIGHT} pill size={PILL_H_XS} style={styles.startWrap} contentStyle={styles.pillContent} onPress={onPress} needsConnection accessibilityLabel="Remove a trainer">
      {ink => <Text style={[styles.startText, { color: ink }]}>Remove a trainer</Text>}
    </GlassButton>
  );
}

/** Above the list while removing: what to do, and Done to stop. The words
 *  fade in and out; Done, in the same clear glass as the button that started
 *  it, grows in and shrinks away as the minuses do, since glass can't be in
 *  anything fading. */
export function RemoveModeBar({ isDark, onDone }: { isDark: boolean; onDone: () => void }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={styles.bar}>
      <Animated.Text entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={[styles.hint, { color: t.ts }]}>
        Tap the red button on a trainer to remove them.
      </Animated.Text>
      <Animated.View entering={ZoomIn.duration(180)} exiting={ZoomOut.duration(140)}>
        <GlassButton clear pill size={PILL_H_XS} contentStyle={styles.pillContent} onPress={onDone} accessibilityLabel="Done removing trainers">
          <Text style={[styles.doneText, { color: t.tp }]}>Done</Text>
        </GlassButton>
      </Animated.View>
    </View>
  );
}

/** The red minus on a trainer's card while removing. It disconnects on the
 *  server, so it needs a connection (dims offline and says why). */
export function RemoveCircleButton({ onPress, accessibilityLabel }: { onPress: () => void; accessibilityLabel: string }) {
  const { isDark } = useTheme();
  return (
    <Animated.View entering={ZoomIn.duration(180)} exiting={ZoomOut.duration(140)}>
      <BounceButton onPress={onPress} needsConnection accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
        <View style={[styles.circle, { backgroundColor: DANGER_BRIGHT, ...haloGlow(DANGER_BRIGHT, 0.5, 6, isDark) }]}>
          <View style={styles.minus} />
        </View>
      </BounceButton>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar:      { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 },
  hint:     { flex: 1, fontFamily: FontFamily.semibold, fontSize: 13 },
  doneText: { fontFamily: FontFamily.bold, fontSize: 14 },
  // Done's size, centred under the list.
  pillContent: { paddingHorizontal: 18 },
  startWrap: { alignSelf: "center", marginTop: 16 },
  startText: { fontFamily: FontFamily.bold, fontSize: 14 },
  circle:   { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  minus:    { width: 13, height: 2.5, borderRadius: 1.25, backgroundColor: "#fff" },
});
