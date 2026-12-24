import { useState } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { TouchableOpacity } from "../components/Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { useTheme } from "../contexts/ThemeContext";
import { useAuth } from "../contexts/AuthContext";
import { useUserProfile } from "../contexts/UserProfileContext";
import { Image } from "expo-image";

import NeuCard from "../components/NeuCard";
import AuroraBackdrop from "../components/AuroraBackdrop";
import PrimaryButton from "../components/PrimaryButton";
import StepProgress from "../components/onboarding/StepProgress";
import { acceptTerms } from "../utils/agreements";
import {
  APP_DARK, APP_LIGHT, ACCT, FontFamily, GOLD, ON_FILL, ROLE_MEMBER, ROLE_TRAINER, accentTextColor, roleTextColor,
} from "../constants/theme";
import { TROPHY_ICON } from "../constants/icons";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";

// A summary of the Terms of Service and Privacy Policy, so it must never promise
// something they don't. It used to say workout data stays on the device (it backs
// up to the account) and mention an optional Pro plan that doesn't exist. Since
// Recent Wins (0070) a group's members see your wins, so it says so (the
// Privacy Policy's section 6; found on the Onboarding Redesign canvas,
// 2026-11-27): "only you and trainers" was no longer the whole story. Since
// Group Activity (0079) they also see a workout you share with them, since 0080
// the group's totals for the week, every workout logged counted, and since its
// Board (0081) the programs you join and the polls you answer there.
type PointMark = "free" | "backup" | "wins" | "respect" | "edit";
const POINTS: { mark: PointMark; text: string }[] = [
  { mark: "free",    text: "Avenas is free to use." },
  { mark: "backup",  text: "Your training is backed up while you're signed in. Only you and trainers you connect with can see it." },
  { mark: "wins",    text: "Members of groups you join see the workouts you share with them, and the programs you join and polls you answer there. Your wins, like a new PR, show there too and your workouts count toward the group's totals, unless you turn off Share My Wins." },
  { mark: "respect", text: "Be respectful when using community and trainer features." },
  { mark: "edit",    text: "You can edit or delete your details anytime in Settings." },
];

/** A point's mark in its circle. */
function PointIcon({ mark, isDark }: { mark: PointMark; isDark: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const [wash, icon] = (() => {
    switch (mark) {
      case "free":    return [`${ACCT}29`, <Ionicons key="i" name="pricetag-outline" size={16} color={accentTextColor(isDark)} />];
      case "backup":  return [`${ROLE_MEMBER}2E`, <Ionicons key="i" name="cloud-outline" size={16} color={roleTextColor("member", isDark)} />];
      case "wins":    return [`${GOLD}33`, <Image key="i" source={TROPHY_ICON} style={styles.trophy} contentFit="contain" />];
      case "respect": return [`${ROLE_TRAINER}2E`, <Ionicons key="i" name="people-outline" size={16} color={roleTextColor("trainer", isDark)} />];
      case "edit":    return [t.quietCtrl, <Ionicons key="i" name="create-outline" size={16} color={t.icon} />];
    }
  })();
  return <View style={[styles.pointIcon, { backgroundColor: wash }]}>{icon}</View>;
}

export default function AcceptTermsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { completeOnboarding } = useUserProfile();
  const { userId } = useAuth();
  const params = useLocalSearchParams<{ name?: string; email?: string }>();

  const [agreed, setAgreed] = useState(false);

  const onAgree = () => {
    if (!agreed) return;
    // Kept for this account on the phone and recorded on the server, so
    // there's a showing it agreed (utils/agreements.ts). Never waited on: with
    // no signal it goes at the next launch.
    void acceptTerms(userId ?? "");
    const name = (params.name ?? "").trim();
    const email = (params.email ?? "").trim();
    completeOnboarding(name && email ? { name, email } : undefined);
    router.navigate("/account-created");
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <AuroraBackdrop dark={isDark} tint="home" height={460} />
      <BackButton />
      <StepProgress step={2} of={2} isDark={isDark} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP + BACK_SIZE + 20, paddingBottom: 24 }]}
      >
        <Text style={[styles.title, { color: t.tp }]}>Terms & Privacy</Text>
        <Text style={[styles.subtitle, { color: t.ts }]}>The short version, then the full ones.</Text>

        <NeuCard dark={isDark} style={styles.card}>
          <View style={styles.cardInner}>
            {POINTS.map((point, i) => (
              <View key={point.mark} style={[styles.point, i > 0 && styles.pointGap]}>
                <PointIcon mark={point.mark} isDark={isDark} />
                <Text style={[styles.pointText, { color: t.tp }]}>{point.text}</Text>
              </View>
            ))}
          </View>
        </NeuCard>

        <NeuCard dark={isDark} style={styles.card}>
          <View>
            <TouchableOpacity
              style={styles.linkRow}
              activeOpacity={0.7}
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.navigate("/terms-of-service"); }}
              accessibilityRole="button"
              accessibilityLabel="Read the Terms of Service"
            >
              <Ionicons name="document-text-outline" size={20} color={t.icon} />
              <Text style={[styles.linkText, { color: t.tp }]}>Terms of Service</Text>
              <Ionicons name="chevron-forward" size={18} color={t.ts} />
            </TouchableOpacity>
            <View style={[styles.divider, { backgroundColor: t.div }]} />
            <TouchableOpacity
              style={styles.linkRow}
              activeOpacity={0.7}
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.navigate("/privacy-policy"); }}
              accessibilityRole="button"
              accessibilityLabel="Read the Privacy Policy"
            >
              <Ionicons name="shield-outline" size={20} color={t.icon} />
              <Text style={[styles.linkText, { color: t.tp }]}>Privacy Policy</Text>
              <Ionicons name="chevron-forward" size={18} color={t.ts} />
            </TouchableOpacity>
          </View>
        </NeuCard>

        <TouchableOpacity
          style={styles.agreeRow}
          activeOpacity={0.8}
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setAgreed((v) => !v); }}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: agreed }}
          accessibilityLabel="I agree to the Terms of Service and Privacy Policy"
        >
          <View style={[styles.box, { borderColor: agreed ? ACCT : t.div }, agreed && { backgroundColor: ACCT }]}>
            {agreed && <Ionicons name="checkmark" size={15} color={ON_FILL} />}
          </View>
          <Text style={[styles.agreeText, { color: t.tp }]}>
            I have read and agree to the Terms of Service and Privacy Policy.
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <PrimaryButton label="Agree & Continue" dark={isDark} disabled={!agreed} onPress={onAgree} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root:      { flex: 1 },
  scroll:    { paddingHorizontal: 28 },
  title:     { fontFamily: FontFamily.bold, fontSize: 28, textAlign: "center" },
  subtitle:  { fontFamily: FontFamily.regular, fontSize: 15, textAlign: "center", marginTop: 8, marginBottom: 18, lineHeight: 21 },
  card:      { borderRadius: 18, marginBottom: 14 },
  cardInner: { padding: 14 },
  point:     { flexDirection: "row", alignItems: "flex-start" },
  pointGap:  { marginTop: 12 },
  pointIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  trophy:    { width: 17, height: 17 },
  // Its first line level with the icon's middle.
  pointText: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, flex: 1, marginLeft: 12, paddingTop: 5 },
  linkRow:   { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 15 },
  linkText:  { fontFamily: FontFamily.semibold, fontSize: 15, flex: 1 },
  divider:   { height: 1, marginHorizontal: 16 },
  agreeRow:  { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4, marginTop: 8 },
  box:       { width: 24, height: 24, borderRadius: 7, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  agreeText: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, flex: 1 },
  footer:    { paddingHorizontal: 28, paddingTop: 12 },
});
