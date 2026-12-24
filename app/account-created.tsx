import { useEffect } from "react";
import { View, Text, StyleSheet } from "react-native";
import { TouchableOpacity } from "../components/Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated, {
  useSharedValue, useAnimatedStyle, withTiming, withSpring, withDelay, withRepeat, Easing,
  interpolate,
} from "react-native-reanimated";

import { useTheme } from "../contexts/ThemeContext";
import { useUserProfile } from "../contexts/UserProfileContext";
import AuroraBackdrop from "../components/AuroraBackdrop";
import Confetti from "../components/onboarding/Confetti";
import DumbbellIcon from "../components/DumbbellIcon";
import NeuCard from "../components/NeuCard";
import PrimaryButton from "../components/PrimaryButton";
import {
  APP_DARK, APP_LIGHT, ACCT, CHAT_ORCHID, FontFamily, ON_FILL, ROLE_MEMBER,
  accentTextColor, chatOrchidText, roleTextColor,
} from "../constants/theme";

// The last of the sign-up steps: "You're in", and three ways to begin, so a new
// account doesn't land on an empty Home with no idea where to start (user
// pick, 2026-11-27, the Onboarding Redesign canvas; it was "All done!" and one
// Continue). Each opens over Home, so its back button lands there; Start a
// Workout is a tab, so it opens the Workout tab with its custom workout's sheet
// up. Go to Home is still the main button.

type Begin = "program" | "history" | "workout";

const BEGINS: { key: Begin; title: string; detail: string }[] = [
  { key: "program", title: "Build a Program", detail: "Make your own, or let the Program Builder write one." },
  { key: "history", title: "Bring Your History", detail: "Import your workouts from Hevy or Strong." },
  { key: "workout", title: "Start a Workout", detail: "Pick your exercises and go. No program needed." },
];

/** How far the confetti falls: over the top of the page, never the rows. */
const CONFETTI_H = 340;

/** A fresh param for the Workout tab to act on once (as the workout bar's
 *  `upTo` and the rest's `timer` are). */
const freshStamp = () => String(Date.now());

function BeginIcon({ kind, isDark }: { kind: Begin; isDark: boolean }) {
  switch (kind) {
    case "program":
      return (
        <View style={[styles.beginIcon, { backgroundColor: `${ACCT}29` }]}>
          <Ionicons name="clipboard-outline" size={21} color={accentTextColor(isDark)} />
        </View>
      );
    case "history":
      return (
        <View style={[styles.beginIcon, { backgroundColor: `${ROLE_MEMBER}2E` }]}>
          <Ionicons name="download-outline" size={21} color={roleTextColor("member", isDark)} />
        </View>
      );
    case "workout":
      return (
        <View style={[styles.beginIcon, { backgroundColor: `${CHAT_ORCHID}24` }]}>
          <DumbbellIcon size={21} color={chatOrchidText(isDark)} />
        </View>
      );
  }
}

export default function AccountCreatedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { profile } = useUserProfile();
  const firstName = profile.name.trim().split(/\s+/)[0] ?? "";

  const scale = useSharedValue(0);
  const ring = useSharedValue(0);
  const textIn = useSharedValue(0);

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    scale.set(withDelay(120, withSpring(1, { damping: 11, stiffness: 170 })));
    ring.set(withRepeat(withTiming(1, { duration: 1700, easing: Easing.out(Easing.ease) }), -1, false));
    textIn.set(withDelay(320, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) })));
  }, [scale, ring, textIn]);

  const circleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ring.get(), [0, 1], [0.45, 0]),
    transform: [{ scale: 0.85 + ring.get() * 0.9 }],
  }));
  const textStyle = useAnimatedStyle(() => ({
    opacity: textIn.get(),
    transform: [{ translateY: (1 - textIn.get()) * 12 }],
  }));

  // The deck, sign-up and the steps are still beneath this screen; clear them
  // so Home can't be back-swiped into the flow. Onboarding was completed on
  // accept.
  const leaveSignUp = () => {
    if (router.canDismiss()) router.dismissAll();
  };

  const finish = () => {
    leaveSignUp();
    router.replace("/home");
  };

  const begin = (kind: Begin) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    leaveSignUp();
    if (kind === "workout") {
      // A new `custom` opens the tab's custom workout sheet (its No Active
      // Program page's one action, a new account having no program).
      router.replace({ pathname: "/(tabs)/workout", params: { custom: freshStamp() } });
      return;
    }
    // Home first, then the page over it: its back button goes Home.
    router.replace("/home");
    router.push(kind === "program" ? "/programs" : "/import-export");
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <AuroraBackdrop dark={isDark} tint="home" height={560} />
      <Confetti height={CONFETTI_H} />

      <View style={styles.center}>
        <View style={styles.badge}>
          <Reanimated.View style={[styles.ring, ringStyle]} />
          <Reanimated.View style={[styles.circle, circleStyle]}>
            <Ionicons name="checkmark" size={40} color={ON_FILL} />
          </Reanimated.View>
        </View>

        <Reanimated.View style={textStyle}>
          <Text style={[styles.title, { color: t.tp }]}>{firstName ? `You're in, ${firstName}` : "You're in"}</Text>
          <Text style={[styles.subtitle, { color: t.ts }]}>Your account is ready. Where would you like to start?</Text>

          <NeuCard dark={isDark} radius={22} style={styles.card}>
            <View>
              {BEGINS.map((b, i) => (
                <View key={b.key}>
                  {i > 0 && <View style={[styles.line, { backgroundColor: t.div }]} />}
                  <TouchableOpacity
                    style={styles.beginRow}
                    activeOpacity={0.7}
                    onPress={() => begin(b.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`${b.title}. ${b.detail}`}
                  >
                    <BeginIcon kind={b.key} isDark={isDark} />
                    <View style={styles.beginText}>
                      <Text style={[styles.beginTitle, { color: t.tp }]}>{b.title}</Text>
                      <Text style={[styles.beginDetail, { color: t.ts }]}>{b.detail}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={t.ts} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </NeuCard>
        </Reanimated.View>
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <PrimaryButton label="Go to Home" dark={isDark} onPress={finish} />
      </View>
    </View>
  );
}

/** The begin rows' icon circle, and the line between them starting past it. */
const ICON = 44;
const ROW_PAD = 16;
const ROW_GAP = 14;

const styles = StyleSheet.create({
  root:        { flex: 1 },
  center:      { flex: 1, justifyContent: "center", paddingHorizontal: 24 },
  badge:       { alignSelf: "center", width: 76, height: 76, alignItems: "center", justifyContent: "center" },
  ring:        { position: "absolute", width: 76, height: 76, borderRadius: 38, borderWidth: 3, borderColor: ACCT },
  circle:      {
    width: 76, height: 76, borderRadius: 38, backgroundColor: ACCT, alignItems: "center", justifyContent: "center",
    shadowColor: ACCT, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.55, shadowRadius: 14, elevation: 8,
  },
  title:       { fontFamily: FontFamily.bold, fontSize: 30, textAlign: "center", marginTop: 22 },
  subtitle:    { fontFamily: FontFamily.regular, fontSize: 16, lineHeight: 23, textAlign: "center", marginTop: 8 },
  card:        { borderRadius: 22, marginTop: 24 },
  beginRow:    { flexDirection: "row", alignItems: "center", gap: ROW_GAP, paddingVertical: 14, paddingHorizontal: ROW_PAD },
  beginIcon:   { width: ICON, height: ICON, borderRadius: ICON / 2, alignItems: "center", justifyContent: "center" },
  beginText:   { flex: 1, gap: 1 },
  beginTitle:  { fontFamily: FontFamily.bold, fontSize: 16 },
  beginDetail: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  line:        { height: 1, marginLeft: ROW_PAD + ICON + ROW_GAP },
  footer:      { paddingHorizontal: 28, paddingTop: 12 },
});
