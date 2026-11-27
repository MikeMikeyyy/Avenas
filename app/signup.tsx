import { useEffect, useState } from "react";
import { Alert, View, Text, StyleSheet, TextInput, TouchableOpacity } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { useTheme } from "../contexts/ThemeContext";
import NeuCard from "../components/NeuCard";
import AuroraBackdrop from "../components/AuroraBackdrop";
import BounceButton from "../components/BounceButton";
import GoogleIcon from "../components/icons/GoogleIcon";
import KeyboardDismissButton from "../components/KeyboardDismissButton";
import { ABOVE_KEYBOARD_TOOLS } from "../constants/floatingBars";
import { APP_DARK, APP_LIGHT, ACCT, BTN_SLATE, BTN_SLATE_DARK, FontFamily, ON_FILL, accentTextColor } from "../constants/theme";
import { pill, PILL_H, PILL_SHADOW } from "../constants/buttons";
import { AppleSignInCancelled, isAppleSignInAvailable, oauthOnlyProvidersForEmail, signInWithApple, signInWithEmail, signInWithProvider, signUpWithEmail } from "../lib/auth";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Social / OAuth sign-in button.
function SocialButton({
  icon, label, dark, onPress,
}: { icon: React.ReactNode; label: string; dark: boolean; onPress: () => void }) {
  const t = dark ? APP_DARK : APP_LIGHT;
  return (
    <BounceButton onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {/* The app's white pill (a sheet's default button), not a NeuCard. */}
      <View style={[styles.social, { backgroundColor: t.ctrl }]}>
        {icon}
        <Text style={[styles.socialText, { color: t.tp }]}>{label}</Text>
      </View>
    </BounceButton>
  );
}

export default function SignupScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const btnBg = isDark ? BTN_SLATE_DARK : BTN_SLATE;
  const btnContent = isDark ? APP_DARK.bg : ON_FILL;
  const btnShadow = isDark ? "rgba(0,0,0,0.2)" : "rgba(0,0,0,0.45)";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const emailOk = EMAIL_RE.test(email.trim());
  const canSubmit = emailOk && password.length >= 6;

  // Only offer Apple where the native sheet actually exists (iOS 13+). Showing a
  // button that can't work is what got the app rejected the first time.
  const [appleAvailable, setAppleAvailable] = useState(false);
  useEffect(() => { isAppleSignInAvailable().then(setAppleAvailable); }, []);

  // After auth, the per-account profile step (name + role) takes over; a
  // returning account skips it automatically and lands on Home. `from` lets that
  // screen's back button return here (this screen was replaced off the stack).
  const afterAuth = () => router.replace({ pathname: "/complete-profile", params: { from: "signup" } });

  const onSubmit = async () => {
    if (!canSubmit || busy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBusy(true);
    try {
      try {
        await signUpWithEmail(email.trim(), password);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/already registered|already exists|user already/i.test(msg)) {
          await signInWithEmail(email.trim(), password); // returning user logging back in
        } else {
          throw e;
        }
      }
      afterAuth();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/invalid login/i.test(msg)) {
        // We only reach here when signUp said the email is already registered
        // but the password sign-in failed. If it's a Google/Apple-created
        // account there IS no password: point at the social button instead
        // of surfacing "Invalid login credentials".
        const providers = await oauthOnlyProvidersForEmail(email);
        if (providers.length > 0) {
          const label = providers.map(p => (p === "google" ? "Google" : "Apple")).join(" or ");
          Alert.alert(
            `Use ${label} to log in`,
            `This email already has an Avenas account through ${label}, so it doesn't have a password. Log in with the "Continue with ${label}" button instead.`,
            providers.includes("google")
              ? [
                  { text: "Cancel", style: "cancel" },
                  { text: "Continue with Google", onPress: () => { void onGoogle(); } },
                ]
              : [{ text: "OK" }],
          );
        } else {
          Alert.alert(
            "Couldn't sign up",
            "That email already has an account, but the password doesn't match. Try logging in instead.",
            [
              { text: "Try again", style: "cancel" },
              { text: "Log in", onPress: () => router.replace("/login") },
            ],
          );
        }
      } else {
        Alert.alert("Couldn't sign up", e instanceof Error ? e.message : "Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async () => {
    if (busy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBusy(true);
    try {
      await signInWithProvider("google");
      afterAuth();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/cancel/i.test(msg)) Alert.alert("Google sign-in failed", msg);
    } finally {
      setBusy(false);
    }
  };

  const onApple = async () => {
    if (busy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBusy(true);
    try {
      await signInWithApple();
      afterAuth();
    } catch (e) {
      // Dismissing Apple's sheet isn't an error worth surfacing.
      if (e instanceof AppleSignInCancelled) return;
      Alert.alert("Apple sign-in failed", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <AuroraBackdrop dark={isDark} tint="home" height={460} />
      <BackButton />

      <KeyboardAwareScrollView
        bottomOffset={ABOVE_KEYBOARD_TOOLS}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP + BACK_SIZE + 24, paddingBottom: insets.bottom + 32 }]}
      >
        <Text style={[styles.title, { color: t.tp }]}>Create your account</Text>
        <Text style={[styles.subtitle, { color: t.ts }]}>Your training, backed up and on any phone you sign in on.</Text>

        <View style={[styles.freeBadge, { backgroundColor: ACCT + "1A" }]}>
          <Ionicons name="sparkles" size={14} color={ACCT} />
          <Text style={[styles.freeBadgeText, { color: t.tp }]}>Free to use. No paywall after sign up.</Text>
        </View>

        {/* One tap first, no password to make up (user pick, 2026-11-27, the
            Onboarding Redesign canvas); email under them. */}
        <View style={styles.socialSection}>
          {appleAvailable && (
            <SocialButton
              icon={<Ionicons name="logo-apple" size={20} color={t.tp} style={styles.appleIcon} />}
              label="Continue with Apple"
              dark={isDark}
              onPress={onApple}
            />
          )}
          <SocialButton
            icon={<GoogleIcon size={18} />}
            label="Continue with Google"
            dark={isDark}
            onPress={onGoogle}
          />
        </View>

        <View style={styles.orRow}>
          <View style={[styles.orLine, { backgroundColor: t.div }]} />
          <Text style={[styles.orText, { color: t.ts }]}>or with email</Text>
          <View style={[styles.orLine, { backgroundColor: t.div }]} />
        </View>

        <Text style={[styles.label, styles.firstLabel, { color: t.ts }]}>EMAIL</Text>
        <NeuCard dark={isDark} radius={16} style={styles.field}>
          <TextInput
            style={[styles.input, { color: t.tp }]}
            placeholder="you@email.com"
            placeholderTextColor={t.ts}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            returnKeyType="next"
            textContentType="emailAddress"
          />
        </NeuCard>

        <Text style={[styles.label, { color: t.ts }]}>PASSWORD</Text>
        <NeuCard dark={isDark} radius={16} style={styles.field}>
          <View style={styles.passwordRow}>
            <TextInput
              style={[styles.input, styles.passwordInput, { color: t.tp }]}
              placeholder="At least 6 characters"
              placeholderTextColor={t.ts}
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!showPassword}
              returnKeyType="done"
              textContentType="newPassword"
            />
            <TouchableOpacity
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setShowPassword(v => !v); }}
              style={styles.eyeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? "Hide password" : "Show password"}
            >
              <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={t.ts} />
            </TouchableOpacity>
          </View>
        </NeuCard>

        <View style={styles.ctaSection}>
          <BounceButton onPress={onSubmit} accessibilityRole="button" accessibilityLabel="Create account">
            <View style={[styles.ctaWrap, { backgroundColor: btnBg, shadowColor: btnShadow }, (!canSubmit || busy) && styles.ctaDisabled]}>
              <View style={[styles.cta, { backgroundColor: btnBg }]}>
                <Text style={[styles.ctaText, { color: btnContent }]}>{busy ? "Please wait…" : "Continue with email"}</Text>
              </View>
            </View>
          </BounceButton>

          <TouchableOpacity onPress={() => router.navigate("/login")} style={styles.switchRow} accessibilityRole="button">
            <Text style={[styles.switchText, { color: t.ts }]}>
              Already have an account? <Text style={{ color: accentTextColor(isDark), fontFamily: FontFamily.bold }}>Log in</Text>
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAwareScrollView>

      <KeyboardDismissButton />
    </View>
  );
}

const styles = StyleSheet.create({
  root:          { flex: 1 },
  scroll:        { paddingHorizontal: 28 },
  title:         { fontFamily: FontFamily.bold, fontSize: 28, textAlign: "center" },
  subtitle:      { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21, textAlign: "center", marginTop: 8, marginBottom: 14 },
  freeBadge:     { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 7, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  freeBadgeText: { fontFamily: FontFamily.semibold, fontSize: 13 },
  socialSection: { marginTop: 26, gap: 12 },
  label:         { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1.2, marginBottom: 8, marginLeft: 4, marginTop: 18 },
  firstLabel:    { marginTop: 16 },
  field:         { borderRadius: 16 },
  input:         { fontFamily: FontFamily.regular, fontSize: 16, paddingVertical: 16, paddingHorizontal: 18 },
  passwordRow:   { flexDirection: "row", alignItems: "center" },
  passwordInput: { flex: 1, paddingRight: 8 },
  eyeBtn:        { paddingHorizontal: 16, paddingVertical: 16, alignItems: "center", justifyContent: "center" },
  ctaSection:    { marginTop: 22, gap: 16 },
  ctaWrap:       { borderRadius: 28, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 0.5, shadowRadius: 8 },
  ctaDisabled:   { opacity: 0.4 },
  cta:           { ...pill(PILL_H) },
  ctaText:       { fontFamily: FontFamily.bold, fontSize: 17, letterSpacing: 0.3 },
  orRow:         { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 22 },
  orLine:        { flex: 1, height: 1 },
  orText:        { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 0.3 },
  social:        { ...pill(PILL_H), gap: 10, ...PILL_SHADOW },
  appleIcon:     { transform: [{ translateY: -1 }] },
  socialText:    { fontFamily: FontFamily.bold, fontSize: 16 },
  switchRow:     { alignItems: "center", paddingVertical: 8, marginTop: 4 },
  switchText:    { fontFamily: FontFamily.semibold, fontSize: 14 },
});
