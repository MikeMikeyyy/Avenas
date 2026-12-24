// Per-account profile step, shown right after sign-in (any method). A brand-new
// account fills in name + role + units here; a returning account already has a
// profile in Supabase, so this screen loads it and continues straight to Home.

import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from "react-native";
import { TouchableOpacity } from "../components/Touchables";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { useTheme } from "../contexts/ThemeContext";
import { useUnit } from "../contexts/UnitContext";
import { useAccountType, type AccountType } from "../contexts/AccountTypeContext";
import { useUserProfile, initialsFromName } from "../contexts/UserProfileContext";
import { useAuth } from "../contexts/AuthContext";
import NeuCard from "../components/NeuCard";
import AuroraBackdrop from "../components/AuroraBackdrop";
import DumbbellIcon from "../components/DumbbellIcon";
import PrimaryButton from "../components/PrimaryButton";
import SegmentedControl from "../components/SegmentedControl";
import StepProgress from "../components/onboarding/StepProgress";
import { Tick } from "../components/trainer/PersonRow";
import KeyboardDismissButton from "../components/KeyboardDismissButton";
import { ABOVE_KEYBOARD_TOOLS } from "../constants/floatingBars";
import { APP_DARK, APP_LIGHT, ACCT, FontFamily, ROLE_TRAINER, accentTextColor, roleTextColor } from "../constants/theme";
import { pullProfile, pushProfile } from "../lib/cloud";
import { signOut } from "../lib/auth";
import { alertMessage } from "../utils/errors";
import { defaultIsKg } from "../utils/units";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";

const UNIT_OPTIONS = [
  { key: "kg", label: "Kilograms (kg)" },
  { key: "lb", label: "Pounds (lbs)" },
] as const;

/** One way to use the app, as a card saying what it gets you (user pick,
 *  2026-11-27, the Onboarding Redesign canvas): "Gym User or Trainer?" used to
 *  be asked cold, two chips, with nothing before it saying what a trainer was. */
function RoleCard({ title, detail, icon, wash, selected, onPress, dark }: {
  title: string;
  detail: string;
  icon: React.ReactNode;
  /** The icon's circle. */
  wash: string;
  selected: boolean;
  onPress: () => void;
  dark: boolean;
}) {
  const t = dark ? APP_DARK : APP_LIGHT;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${detail}`}
    >
      <NeuCard dark={dark} radius={18} style={styles.roleCard}>
        <View style={styles.roleInner}>
          <View style={[styles.roleIcon, { backgroundColor: wash }]}>{icon}</View>
          <View style={styles.roleText}>
            <Text style={[styles.roleTitle, { color: t.tp }]}>{title}</Text>
            <Text style={[styles.roleDetail, { color: t.ts }]}>{detail}</Text>
          </View>
          <Tick on={selected} tone="add" />
        </View>
      </NeuCard>
      {selected && <View pointerEvents="none" style={[styles.roleRing, { borderColor: ACCT }]} />}
    </TouchableOpacity>
  );
}

export default function CompleteProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const { session } = useAuth();
  const { setProfile, completeOnboarding } = useUserProfile();
  const { setAccountType } = useAccountType();
  const { setIsKg } = useUnit();

  const userId = session?.user.id;
  const email = session?.user.email ?? "";

  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [role, setRole] = useState<AccountType>("gym_user");
  // Pounds where the phone's region weighs in them, kilos anywhere else.
  const [kg, setKg] = useState(defaultIsKg);
  const [busy, setBusy] = useState(false);

  // On mount: returning account → load profile + go straight to Home.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const profile = await pullProfile(userId);
        if (cancelled) return;
        if (profile?.complete) {
          const photoUri = profile.avatarUrl ?? undefined;
          const contactEmail = profile.contactEmail ?? undefined;
          setProfile({ name: profile.name, email, photoUri, contactEmail });
          setAccountType(profile.accountType);
          setIsKg(profile.unit === "kg");
          completeOnboarding({ name: profile.name, email, photoUri, contactEmail });
          // The deck and login/signup are still beneath this screen. Clear them,
          // as account-created does, so Home can't go back into them (Android's
          // Back button took a signed-in user to "Create your account").
          if (router.canDismiss()) router.dismissAll();
          router.replace("/home");
          return;
        }
        // New account: leave the name blank for the user to enter their own.
      } catch {
        /* fall through to the form */
      }
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [userId]);

  // The back button's escape hatch to the login/signup screen the user came from
  // (before they picked an email). It sat top-right; it's now in the same spot as
  // every other back button. Picking an account already created a Supabase
  // session, so sign out first — otherwise re-picking wouldn't re-prompt and this
  // half-set-up account would be sent straight to Home (no profile) on next launch.
  // No haptic here: BackButton fires it.
  const onBack = async () => {
    // force: abandoning a half-created account; there's no data of its own to
    // back up, and being stuck on this screen would be worse than a stale push.
    try { await signOut({ force: true }); } catch { /* navigate back regardless */ }
    if (from === "signup") { router.replace("/signup"); return; }
    if (from === "login") { router.replace("/login"); return; }
    // No recorded origin (e.g. deep link): fall back to the start page.
    if (router.canDismiss()) router.dismissAll();
    router.replace("/onboarding");
  };

  const onContinue = async () => {
    const trimmed = name.trim();
    if (!trimmed || !userId || busy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBusy(true);
    try {
      setProfile({ name: trimmed, email });
      setAccountType(role);
      setIsKg(kg);
      await pushProfile(userId, { name: trimmed, email, accountType: role, unit: kg ? "kg" : "lb" });
      router.navigate({ pathname: "/accept-terms", params: { name: trimmed, email } });
    } catch (e) {
      Alert.alert("Couldn't save profile", alertMessage(e, "Please try again."));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.root, styles.center, { backgroundColor: t.bg }]}>
        <ActivityIndicator color={ACCT} />
      </View>
    );
  }

  const initials = initialsFromName(name);

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <AuroraBackdrop dark={isDark} tint="home" height={460} />
      <BackButton onPress={onBack} />
      <StepProgress step={1} of={2} isDark={isDark} />

      <KeyboardAwareScrollView
        bottomOffset={ABOVE_KEYBOARD_TOOLS}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP + BACK_SIZE + 20, paddingBottom: insets.bottom + 32 }]}
      >
        <View style={styles.avatarSection}>
          <NeuCard dark={isDark} radius={32} style={styles.avatar}>
            <View style={styles.avatarInner}>
              {initials
                ? <Text style={[styles.avatarText, { color: t.icon }]}>{initials}</Text>
                : <Ionicons name="person-outline" size={26} color={t.ts} />}
            </View>
          </NeuCard>
        </View>

        <Text style={[styles.title, { color: t.tp }]}>Set up your profile</Text>
        <Text style={[styles.subtitle, { color: t.ts }]}>A couple of details to get you training.</Text>

        <Text style={[styles.label, { color: t.ts }]}>NAME</Text>
        <NeuCard dark={isDark} radius={16} style={styles.field}>
          <TextInput
            style={[styles.input, { color: t.tp }]}
            placeholder="Your name"
            placeholderTextColor={t.ts}
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="done"
            textContentType="name"
          />
        </NeuCard>

        <Text style={[styles.label, { color: t.ts }]}>{"HOW YOU'LL USE AVENAS"}</Text>
        <View style={styles.roles}>
          <RoleCard
            title="Gym User"
            detail="Log your training and follow programs. Connect with a trainer any time."
            icon={<DumbbellIcon size={20} color={accentTextColor(isDark)} />}
            wash={`${ACCT}29`}
            selected={role === "gym_user"}
            onPress={() => setRole("gym_user")}
            dark={isDark}
          />
          <RoleCard
            title="Trainer"
            detail="Coach clients and groups. Send programs, review theirs and chat."
            icon={<Ionicons name="people-outline" size={20} color={roleTextColor("trainer", isDark)} />}
            wash={`${ROLE_TRAINER}2E`}
            selected={role === "pt"}
            onPress={() => setRole("pt")}
            dark={isDark}
          />
        </View>
        {/* True: Profile's account type switch (change_account_type). */}
        <Text style={[styles.hint, { color: t.ts }]}>You can switch this later in Profile.</Text>

        <Text style={[styles.label, { color: t.ts }]}>UNITS</Text>
        <SegmentedControl
          options={UNIT_OPTIONS}
          value={kg ? "kg" : "lb"}
          onChange={k => setKg(k === "kg")}
          segmentLabel={label => `Use ${label}`}
        />

        <View style={styles.cta}>
          <PrimaryButton label={busy ? "Saving…" : "Continue"} dark={isDark} disabled={!name.trim() || busy} onPress={onContinue} />
        </View>
      </KeyboardAwareScrollView>

      <KeyboardDismissButton />
    </View>
  );
}

const styles = StyleSheet.create({
  root:          { flex: 1 },
  center:        { alignItems: "center", justifyContent: "center" },
  scroll:        { paddingHorizontal: 28 },
  avatarSection: { alignItems: "center", marginBottom: 14 },
  avatar:        { width: 64, height: 64, borderRadius: 32 },
  avatarInner:   { width: 64, height: 64, alignItems: "center", justifyContent: "center" },
  avatarText:    { fontFamily: FontFamily.bold, fontSize: 22 },
  title:         { fontFamily: FontFamily.bold, fontSize: 28, textAlign: "center" },
  subtitle:      { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21, textAlign: "center", marginTop: 8 },
  label:         { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1.2, marginBottom: 8, marginLeft: 4, marginTop: 16 },
  field:         { borderRadius: 16 },
  input:         { fontFamily: FontFamily.regular, fontSize: 16, paddingVertical: 15, paddingHorizontal: 18 },
  roles:         { gap: 10 },
  roleCard:      { borderRadius: 18 },
  roleInner:     { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  roleIcon:      { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  roleText:      { flex: 1, gap: 1 },
  roleTitle:     { fontFamily: FontFamily.bold, fontSize: 16 },
  roleDetail:    { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  // The picked card's green edge, over it in points.
  roleRing:      { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 18, borderWidth: 2 },
  hint:          { fontFamily: FontFamily.semibold, fontSize: 13, marginTop: 8, marginLeft: 4 },
  cta:           { marginTop: 32 },
});
