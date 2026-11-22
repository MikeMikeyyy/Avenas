import { useState } from "react";
import { View, Text, StyleSheet, TextInput, Keyboard, TouchableWithoutFeedback, Alert } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFloatingBarsReach } from "../hooks/useFloatingBars";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import NeuCard from "../components/NeuCard";
import BounceButton from "../components/BounceButton";
import KeyboardDismissButton from "../components/KeyboardDismissButton";
import { useTheme } from "../contexts/ThemeContext";
import { APP_LIGHT, APP_DARK, FontFamily, ACCT, ON_FILL } from "../constants/theme";
import { darkGlow, PILL_RADIUS } from "../constants/buttons";
import { ABOVE_KEYBOARD_TOOLS, scrollEndPadding } from "../constants/floatingBars";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";
import { isReportLimitError, sendAppReport } from "../lib/appReports";
import { alertMessage } from "../utils/errors";

/** The most either box takes (the server keeps up to 4000 of the first). */
const MAX_CHARS = 2000;

const TP = APP_LIGHT.tp;

export default function ReportBugScreen() {
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const [description, setDescription] = useState("");
  const [steps, setSteps] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);

  const canSend = description.trim().length > 0;

  // Sent to app_reports (lib/appReports.ts, migration 0065). Until 2026-11-21
  // this said "We've got your report" and sent nothing. A send that fails says
  // so and keeps what was typed.
  const onSend = async () => {
    if (!canSend || sending) return;
    Keyboard.dismiss();
    setSending(true);
    try {
      await sendAppReport("bug", description, steps);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSent(true);
    } catch (e) {
      Alert.alert(
        "Couldn't send your report",
        isReportLimitError(e)
          ? "You've sent a lot today. Try again tomorrow."
          : alertMessage(e, "Check your connection and try again."),
      );
    } finally {
      setSending(false);
    }
  };
  const ready = canSend && !sending;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <BackButton />

      <View pointerEvents="none" style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}>
        <MaskedView style={StyleSheet.absoluteFill} maskElement={
          <LinearGradient
            colors={["black", "rgba(0, 0, 0, 0.8)", "rgba(0, 0, 0, 0.65)", "rgba(0, 0, 0, 0.5)", "rgba(0, 0, 0, 0.4)", "rgba(0, 0, 0, 0.3)", "rgba(0, 0, 0, 0.25)", "rgba(0, 0, 0, 0.1)", "transparent"]}
            locations={[0, 0.5, 0.6, 0.7, 0.75, 0.85, 0.9, 0.95, 1]}
            style={StyleSheet.absoluteFill}
          />
        }>
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>

      {/* The keyboard library's scroll view, as on Profile: the box being typed
          in is scrolled clear of the keyboard and the down key. Inside a
          KeyboardAvoidingView, the second box stayed behind the keyboard. */}
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <KeyboardAwareScrollView
          bottomOffset={ABOVE_KEYBOARD_TOOLS}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 40, barsReach) }]}
        >
          <View style={styles.header}>
            <View style={{ width: 40 }} />
            <Text style={[styles.title, { color: t.tp }]}>Report a Bug</Text>
            <View style={{ width: 40 }} />
          </View>

          {sent ? (
            <View style={styles.successWrap}>
              <NeuCard dark={isDark} radius={40} style={styles.successIconCard}>
                <View style={styles.successIconInner}>
                  <Ionicons name="checkmark" size={40} color={ACCT} />
                </View>
              </NeuCard>
              <Text style={[styles.successTitle, { color: t.tp }]}>Thanks!</Text>
              <Text style={[styles.successBody, { color: t.ts }]}>
                We've got your report. We'll take a look and follow up if we need more info.
              </Text>
              <BounceButton
                onPress={() => router.back()}
                style={[styles.primaryBtn, { backgroundColor: ACCT, shadowColor: ACCT }, darkGlow(styles.primaryBtn, isDark)]}
                accessibilityLabel="Back to settings"
                accessibilityRole="button"
              >
                <Text style={styles.primaryBtnText}>Back to Settings</Text>
              </BounceButton>
            </View>
          ) : (
            <>
              <Text style={[styles.intro, { color: t.ts }]}>
                Tell us what went wrong and we'll look into it.
              </Text>

              <Text style={[styles.fieldLabel, { color: t.ts }]}>WHAT HAPPENED</Text>
              <NeuCard dark={isDark} style={styles.fieldCard}>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  maxLength={MAX_CHARS}
                  placeholder="Describe the bug…"
                  placeholderTextColor={t.ts}
                  multiline
                  style={[styles.multilineInput, { color: t.tp }]}
                  textAlignVertical="top"
                />
              </NeuCard>

              <Text style={[styles.fieldLabel, { color: t.ts }]}>STEPS TO REPRODUCE (OPTIONAL)</Text>
              <NeuCard dark={isDark} style={styles.fieldCard}>
                <TextInput
                  value={steps}
                  onChangeText={setSteps}
                  maxLength={MAX_CHARS}
                  placeholder="e.g. Go to Programs, tap New Program…"
                  placeholderTextColor={t.ts}
                  multiline
                  style={[styles.multilineInputShort, { color: t.tp }]}
                  textAlignVertical="top"
                />
              </NeuCard>

              <BounceButton
                onPress={() => void onSend()}
                needsConnection
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: ready ? ACCT : t.quietCtrl,
                    shadowColor: ready ? ACCT : "transparent",
                  },
                ]}
                accessibilityLabel="Send report"
                accessibilityRole="button"
              >
                <Text style={[styles.primaryBtnText, !ready && { color: t.ts }]}>{sending ? "Sending…" : "Send Report"}</Text>
              </BounceButton>
            </>
          )}
        </KeyboardAwareScrollView>
      </TouchableWithoutFeedback>

      {/* Both fields are multiline, so Return adds a line instead of closing the
          keyboard. This is the same floating down-button the other text-entry
          screens use; it renders nothing while the keyboard is hidden. */}
      <KeyboardDismissButton />
    </View>
  );
}

const styles = StyleSheet.create({
  root:                 { flex: 1 },
  topGradient:          { position: "absolute", left: 0, right: 0, zIndex: 5 },
  scroll:               { paddingHorizontal: 20 },
  header:               { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, height: BACK_SIZE },
  title:                { fontFamily: FontFamily.bold, fontSize: 18, color: TP },
  intro:                { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", marginBottom: 24, paddingHorizontal: 24, lineHeight: 20 },
  fieldLabel:           { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1.2, marginBottom: 8, marginLeft: 4 },
  fieldCard:            { borderRadius: 18, marginBottom: 20 },
  multilineInput:       { fontFamily: FontFamily.regular, fontSize: 15, paddingHorizontal: 16, paddingVertical: 14, minHeight: 140, lineHeight: 21 },
  multilineInputShort:  { fontFamily: FontFamily.regular, fontSize: 15, paddingHorizontal: 16, paddingVertical: 14, minHeight: 80, lineHeight: 21 },
  primaryBtn:           { borderRadius: PILL_RADIUS, paddingVertical: 16, alignItems: "center", justifyContent: "center", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 10, marginTop: 8 },
  primaryBtnText:       { fontFamily: FontFamily.bold, fontSize: 16, color: ON_FILL },
  successWrap:          { alignItems: "center", paddingTop: 24, paddingHorizontal: 8 },
  successIconCard:      { width: 80, height: 80, borderRadius: 40, marginBottom: 16 },
  successIconInner:     { width: 80, height: 80, alignItems: "center", justifyContent: "center" },
  successTitle:         { fontFamily: FontFamily.bold, fontSize: 22, marginBottom: 8 },
  successBody:          { fontFamily: FontFamily.regular, fontSize: 15, textAlign: "center", marginBottom: 28, lineHeight: 22, paddingHorizontal: 16 },
});
