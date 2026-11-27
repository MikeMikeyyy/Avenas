import { useEffect, useState } from "react";
import { Alert, View, Text, StyleSheet, TextInput, TouchableOpacity } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { useTheme } from "../contexts/ThemeContext";
import NeuCard from "../components/NeuCard";
import BounceButton from "../components/BounceButton";
import GoogleIcon from "../components/icons/GoogleIcon";
import KeyboardDismissButton from "../components/KeyboardDismissButton";
import { ABOVE_KEYBOARD_TOOLS } from "../constants/floatingBars";
import { APP_DARK, APP_LIGHT, BTN_SLATE, BTN_SLATE_DARK, FontFamily, accentTextColor } from "../constants/theme";
import { pill, PILL_H, PILL_SHADOW } from "../constants/buttons";
import { AppleSignInCancelled, isAppleSignInAvailable, oauthOnlyProvidersForEmail, signInWithApple, signInWithEmail, signInWithProvider, signOut } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { pullProfile } from "../lib/cloud";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// "Forgot password?" stays hidden until Supabase sends the reset CODE: that
// needs custom SMTP (a domain + Resend) and the Reset Password template showing
// {{ .Token }}. Without them the email is Supabase's dead link, or never arrives
// (the built-in sender mails only the project's team). User decision, 2026-10-14.
const PASSWORD_RESET_READY = false;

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

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const btnBg = isDark ? BTN_SLATE_DARK : BTN_SLATE;
  const btnContent = isDark ? APP_DARK.bg : "#fff";
  const btnShadow = isDark ? "rgba(0,0,0,0.2)" : "rgba(0,0,0,0.45)";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const canSubmit = EMAIL_RE.test(email.trim()) && password.length > 0;

  // Only offer Apple where the native sheet actually exists (iOS 13+).
  const [appleAvailable, setAppleAvailable] = useState(false);
  useEffect(() => { isAppleSignInAvailable().then(setAppleAvailable); }, []);

  // After auth, the profile step loads this account's saved profile and goes Home.
  // `from` lets that screen's back button return here (this screen was replaced,
  // so it's no longer on the back stack).
  const afterAuth = () => router.replace({ pathname: "/complete-profile", params: { from: "login" } });

  const onSubmit = async () => {
    if (!canSubmit || busy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBusy(true);
    try {
      await signInWithEmail(email.trim(), password);
      afterAuth();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/invalid login/i.test(msg)) {
        // A Google/Apple-created account has no password, and Supabase's
        // invalid-credentials error is identical to "no such account". Ask
        // the server whether this email is an OAuth-only account so we can
        // point at the right button instead of claiming it doesn't exist.
        const providers = await oauthOnlyProvidersForEmail(email);
        if (providers.length > 0) {
          const label = providers.map(p => (p === "google" ? "Google" : "Apple")).join(" or ");
          Alert.alert(
            `Use ${label} to log in`,
            `This account was created with ${label}, so it doesn't have a password. Log in with the "Continue with ${label}" button instead.`,
            providers.includes("google")
              ? [
                  { text: "Cancel", style: "cancel" },
                  { text: "Continue with Google", onPress: () => { void onGoogle(); } },
                ]
              : [{ text: "OK" }],
          );
        } else {
          Alert.alert(
            "Account not found",
            "We couldn't log you in with that email and password. If you're new to Avenas, sign up to create an account.",
            [
              { text: "Try again", style: "cancel" },
              { text: "Sign up", onPress: () => router.replace("/signup") },
            ],
          );
        }
      } else {
        Alert.alert("Couldn't log in", msg);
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
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user.id;
      const profile = uid ? await pullProfile(uid) : null;
      if (profile && !profile.complete) {
        // No finished account exists for this Google account yet — treat as sign-up.
        // Cancelling must sign out the half-created session so the user isn't stuck signed in.
        Alert.alert(
          "New here?",
          "There's no Avenas account for that Google account yet. Let's get you set up.",
          [
            { text: "Cancel", style: "cancel", onPress: () => { void signOut({ force: true }); } },
            { text: "Continue", onPress: afterAuth },
          ],
        );
      } else {
        afterAuth();
      }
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
      <BackButton />

      <KeyboardAwareScrollView
        bottomOffset={ABOVE_KEYBOARD_TOOLS}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP + BACK_SIZE + 38, paddingBottom: insets.bottom + 32 }]}
      >
        <Text style={[styles.title, { color: t.tp }]}>Welcome back</Text>
        <Text style={[styles.subtitle, { color: t.ts }]}>Log in to pick up where you left off.</Text>

        <Text style={[styles.label, { color: t.ts }]}>EMAIL</Text>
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
              placeholder="Your password"
              placeholderTextColor={t.ts}
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!showPassword}
              returnKeyType="done"
              textContentType="password"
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

        {PASSWORD_RESET_READY && (
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push({ pathname: "/forgot-password", params: { email: email.trim() } });
            }}
            style={styles.forgotRow}
            hitSlop={8}
            accessibilityRole="button"
          >
            <Text style={[styles.forgotText, { color: t.ts }]}>Forgot password?</Text>
          </TouchableOpacity>
        )}

        <View style={[styles.ctaSection, !PASSWORD_RESET_READY && styles.ctaSectionNoForgot]}>
          <BounceButton onPress={onSubmit} accessibilityRole="button" accessibilityLabel="Log in">
            <View style={[styles.ctaWrap, { backgroundColor: btnBg, shadowColor: btnShadow }, (!canSubmit || busy) && styles.ctaDisabled]}>
              <View style={[styles.cta, { backgroundColor: btnBg }]}>
                <Text style={[styles.ctaText, { color: btnContent }]}>{busy ? "Please wait…" : "Log in"}</Text>
              </View>
            </View>
          </BounceButton>

          <View style={styles.orRow}>
            <View style={[styles.orLine, { backgroundColor: t.div }]} />
            <Text style={[styles.orText, { color: t.ts }]}>or continue with</Text>
            <View style={[styles.orLine, { backgroundColor: t.div }]} />
          </View>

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

          <TouchableOpacity onPress={() => router.replace("/signup")} style={styles.switchRow} accessibilityRole="button">
            <Text style={[styles.switchText, { color: t.ts }]}>
              Don&apos;t have an account? <Text style={{ color: accentTextColor(isDark), fontFamily: FontFamily.bold }}>Sign up</Text>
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
  title:         { fontFamily: FontFamily.bold, fontSize: 26, textAlign: "center" },
  subtitle:      { fontFamily: FontFamily.regular, fontSize: 15, textAlign: "center", marginTop: 8, marginBottom: 16 },
  label:         { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1.2, marginBottom: 8, marginLeft: 4, marginTop: 18 },
  field:         { borderRadius: 16 },
  input:         { fontFamily: FontFamily.regular, fontSize: 16, paddingVertical: 16, paddingHorizontal: 18 },
  passwordRow:   { flexDirection: "row", alignItems: "center" },
  passwordInput: { flex: 1, paddingRight: 8 },
  eyeBtn:        { paddingHorizontal: 16, paddingVertical: 16, alignItems: "center", justifyContent: "center" },
  forgotRow:     { alignSelf: "flex-end", marginTop: 12, marginRight: 4 },
  forgotText:    { fontFamily: FontFamily.semibold, fontSize: 14 },
  ctaSection:    { marginTop: 20, gap: 16 },
  ctaSectionNoForgot: { marginTop: 28 },
  ctaWrap:       { borderRadius: 28, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 0.5, shadowRadius: 8 },
  ctaDisabled:   { opacity: 0.4 },
  cta:           { ...pill(PILL_H) },
  ctaText:       { fontFamily: FontFamily.bold, fontSize: 17, letterSpacing: 0.3 },
  orRow:         { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 },
  orLine:        { flex: 1, height: 1 },
  orText:        { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 0.3 },
  social:        { ...pill(PILL_H), gap: 10, ...PILL_SHADOW },
  appleIcon:     { transform: [{ translateY: -1 }] },
  socialText:    { fontFamily: FontFamily.bold, fontSize: 16 },
  switchRow:     { alignItems: "center", paddingVertical: 8, marginTop: 4 },
  switchText:    { fontFamily: FontFamily.semibold, fontSize: 14 },
});
