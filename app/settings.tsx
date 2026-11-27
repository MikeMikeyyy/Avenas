import { Alert, Linking, Platform, View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Reanimated, { useSharedValue, useAnimatedStyle, withSpring, interpolateColor } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { useTheme } from "../contexts/ThemeContext";
import { useUnit } from "../contexts/UnitContext";
import { useUserProfile, initialsFromName } from "../contexts/UserProfileContext";
import { removeKey } from "../utils/storage";
import { isApplePrivateEmail, signOut } from "../lib/auth";
import { deleteAccount } from "../lib/cloud";
import { appStoreReviewUrl, appStoreReviewWebUrl } from "../lib/appConfig";
import { TERMS_BY_ACCOUNT_KEY } from "../constants/onboarding";
import { WORKOUT_VIEW_MODE_KEY, WORKOUT_AUTOFILL_KEY, LIVE_ACTIVITY_KEY } from "../constants/programs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scrollEndPadding } from "../constants/floatingBars";
import { useFloatingBarsReach } from "../hooks/useFloatingBars";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import NeuCard from "../components/NeuCard";
import TrashIcon from "../components/TrashIcon";
import { APP_LIGHT, APP_DARK, FontFamily, Colors, BUBBLE_LIGHT } from "../constants/theme";
import AppSwitch from "../components/AppSwitch";
import { alertMessage } from "../utils/errors";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";
import PlateCalculatorSheet from "../components/PlateCalculatorSheet";
import PlatesIcon from "../components/icons/PlatesIcon";
import SegmentedControl, { type SegmentOption } from "../components/SegmentedControl";
import { DEFAULT_SET_LOGGING, loadSetLogging, saveSetLogging, type SetLogging } from "../utils/setLoggingStore";
import type { EffortScale } from "../utils/setMarks";
import { DEFAULT_PLATE_SETUP, type PlateSetup } from "../utils/plates";
import { loadPlateCalcOn, loadPlateSetup, savePlateCalcOn, savePlateSetup } from "../utils/plateStore";
import { loadWidgetNudge, saveWidgetNudge } from "../utils/widgetStore";

// ─── Settings item types ──────────────────────────────────────────────────────
type BaseItem     = { icon: string; label: string; renderIcon?: (c: string) => React.ReactNode };
type NavigateItem = BaseItem & { route?: string; onPress?: () => void };
type ToggleItem   = BaseItem & { toggle: true };
type UnitItem     = BaseItem & { unitToggle: true };
type ViewModeItem = BaseItem & { viewToggle: true };
type AutofillItem = BaseItem & { autofillToggle: true };
type LiveActivityItem = BaseItem & { liveActivityToggle: true };
/** The widgets' line asking for an open on the last day to keep the streak
 *  (utils/widgetSnapshot.ts). iOS only. */
type WidgetNudgeItem = BaseItem & { widgetNudgeToggle: true };
type PlateCalcItem = BaseItem & { plateCalcToggle: true };
/** Your Plates: the Plate Calculator sheet on its second step alone. */
type YourPlatesItem = BaseItem & { yourPlates: true };
/** Set logging (utils/setLoggingStore.ts): Log Effort, which way it reads,
 *  Rate Every Set, and Drop Sets. */
type EffortItem = BaseItem & { effortToggle: true };
type EffortScaleItem = BaseItem & { effortScale: true };
type RateEveryItem = BaseItem & { rateEveryToggle: true };
type DropsItem = BaseItem & { dropsToggle: true };
type SettingsItem = NavigateItem | ToggleItem | UnitItem | ViewModeItem | AutofillItem | LiveActivityItem | WidgetNudgeItem | PlateCalcItem | YourPlatesItem
  | EffortItem | EffortScaleItem | RateEveryItem | DropsItem;

/** Effort As: RPE as kept, or RIR (utils/setMarks.ts). */
const SCALE_OPTIONS: readonly SegmentOption<EffortScale>[] = [
  { key: "rpe", label: "RPE" },
  { key: "rir", label: "RIR" },
];

// "Rate Avenas" opens the App Store on Avenas' Write a Review sheet. It used to
// call StoreReview.requestReview(), but that prompt is iOS's to show or not:
// capped at three a year, never shown in TestFlight, and silent when skipped,
// so tapping the row usually did nothing. Apple reserves that prompt for asking
// unprompted and says a button the user taps should deep-link here instead.
// Same itms-apps → https fallback as the force-update gate.
const openAppStoreReview = async () => {
  try {
    await Linking.openURL(appStoreReviewUrl());
  } catch {
    try { await Linking.openURL(appStoreReviewWebUrl()); } catch { /* nothing more to try */ }
  }
};

// ─── Static values for StyleSheet (dark overrides applied inline) ─────────────
const TP   = APP_LIGHT.tp;
const TS   = APP_LIGHT.ts;
const ICON = APP_LIGHT.icon;
const DIV  = APP_LIGHT.div;

const SECTIONS: { title: string; items: SettingsItem[] }[] = [
  {
    title: "Account",
    items: [
      { icon: "person-outline",        label: "Profile",          route: "/profile" },
      { icon: "notifications-outline", label: "Notifications",     route: "/notifications" },
      { icon: "", label: "Privacy & Security", route: "/privacy-security", renderIcon: (c: string) => (
        <View style={{ transform: [{ scaleY: 0.9 }] }}>
          <Ionicons name="lock-closed-outline" size={20} color={c} />
        </View>
      ) },
    ],
  },
  {
    title: "App",
    items: [
      { icon: "moon-outline",           label: "Dark Mode", toggle: true },
      { icon: "eye-outline",            label: "Workout Focus Mode", viewToggle: true },
      { icon: "arrow-down-circle-outline", label: "Auto-Fill Sets", autofillToggle: true },
      // The plates key on the keyboard tools and the plates line under the set
      // up next (utils/plates.ts; user request, 2026-11-26). On by default.
      { icon: "", label: "Plate Calculator", plateCalcToggle: true, renderIcon: (c: string) => <PlatesIcon size={21} color={c} /> },
      { icon: "options-outline", label: "Your Plates", yourPlates: true },
      // Logging a set's marks (utils/setMarks.ts; user decisions, 2026-11-26):
      // the effort chips as a set is ticked, off by default, and drop sets
      // (Add Drop Set in an exercise's ··· sheet, the D a set's number taps
      // to), on by default (user decision, 2026-11-27).
      { icon: "speedometer-outline", label: "Log Effort", effortToggle: true },
      { icon: "", label: "Effort As", effortScale: true, renderIcon: () => <View style={{ width: 20 }} /> },
      // Every ticked set waits for its rating, the lock screen's too (user
      // request, 2026-11-27). On by default.
      { icon: "", label: "Rate Every Set", rateEveryToggle: true, renderIcon: () => <View style={{ width: 20 }} /> },
      { icon: "trending-down-outline", label: "Drop Sets", dropsToggle: true },
      // iOS-only: the lock-screen / Dynamic Island workout card (Live Activity).
      ...(Platform.OS === "ios"
        ? [{ icon: "phone-portrait-outline", label: "Lock Screen Workout", liveActivityToggle: true } as SettingsItem]
        : []),
      // iOS-only: the home and lock screen widgets' "Open Avenas today to keep
      // your streak" (user decision, 2026-11-26). On by default.
      ...(Platform.OS === "ios"
        ? [{ icon: "flame-outline", label: "Widget Streak Reminder", widgetNudgeToggle: true } as SettingsItem]
        : []),
      { icon: "", label: "Units", unitToggle: true, renderIcon: (c: string) => (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Path d="M15.5 9L15.5 15C15.5 15.465 15.5 15.6975 15.5511 15.8882C15.6898 16.4059 16.0941 16.8102 16.6118 16.9489C16.8025 17 17.035 17 17.5 17C17.965 17 18.1975 17 18.3882 16.9489C18.9059 16.8102 19.3102 16.4059 19.4489 15.8882C19.5 15.6975 19.5 15.465 19.5 15V9C19.5 8.535 19.5 8.3025 19.4489 8.1118C19.3102 7.5941 18.9059 7.1898 18.3882 7.0511C18.1975 7 17.965 7 17.5 7C17.035 7 16.8025 7 16.6118 7.0511C16.0941 7.1898 15.6898 7.5941 15.5511 8.1118C15.5 8.3025 15.5 8.535 15.5 9Z" stroke={c} strokeWidth="1.5" />
          <Path d="M4.5 9L4.5 15C4.5 15.465 4.5 15.6975 4.55111 15.8882C4.68981 16.4059 5.09413 16.8102 5.61177 16.9489C5.80252 17 6.03501 17 6.5 17C6.96499 17 7.19748 17 7.38823 16.9489C7.90587 16.8102 8.31019 16.4059 8.44889 15.8882C8.5 15.6975 8.5 15.465 8.5 15V9C8.5 8.535 8.5 8.3025 8.44889 8.1118C8.31019 7.5941 7.90587 7.1898 7.38823 7.0511C7.19748 7 6.96499 7 6.5 7C6.03501 7 5.80252 7 5.61177 7.0511C5.09413 7.1898 4.68981 7.5941 4.55111 8.1118C4.5 8.3025 4.5 8.535 4.5 9Z" stroke={c} strokeWidth="1.5" />
          <Path d="M5 10H4C2.89543 10 2 10.8954 2 12C2 13.1046 2.89543 14 4 14H5M9 12H15M19 14H20C21.1046 14 22 13.1046 22 12C22 10.8954 21.1046 10 20 10H19" stroke={c} strokeWidth="1.5" />
        </Svg>
      ) },
      { icon: "cloud-outline", label: "Data & Sync", route: "/data-sync" },
      { icon: "swap-vertical-outline", label: "Import & Export", route: "/import-export" },
    ],
  },
  {
    title: "Safety",
    items: [
      { icon: "people-outline", label: "Community Guidelines", route: "/community-guidelines" },
      { icon: "ban-outline",    label: "Blocked Accounts",     route: "/blocked-accounts"     },
    ],
  },
  {
    title: "Support",
    items: [
      { icon: "document-text-outline", label: "Terms of Service",  route: "/terms-of-service" },
      { icon: "shield-outline",        label: "Privacy Policy",    route: "/privacy-policy"   },
      { icon: "help-circle-outline",   label: "Help & FAQ",        route: "/help-faq"         },
      { icon: "warning-outline",       label: "Report a Bug",      route: "/report-bug"       },
      { icon: "bulb-outline",          label: "Request a Feature", route: "/request-feature"  },
      // Dev-only backend test harness — must never ship to users.
      // App Store only: Android copies are sent by hand, with no store listing to rate.
      ...(Platform.OS === "ios"
        ? [{ icon: "star-outline", label: "Rate Avenas", onPress: openAppStoreReview } as SettingsItem]
        : []),
    ],
  },
];

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const router = useRouter();
  const { isDark, toggleDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { isKg, setIsKg } = useUnit();
  const { profile, resetOnboarding } = useUserProfile();
  const initials = initialsFromName(profile.name);
  const displayName = profile.name.trim() || "Your Profile";
  // An Apple "Hide My Email" login has a relay address for an email, which means
  // nothing to the user. Prefer whatever contact address they set, and otherwise
  // name the sign-in method rather than printing the relay.
  const displayEmail =
    profile.contactEmail?.trim() ||
    (isApplePrivateEmail(profile.email) ? "Signed in with Apple" : profile.email.trim()) ||
    "Set up your profile";

  // Workout view-mode preference ("focus" | "list"), shared with the Workout
  // screen via WORKOUT_VIEW_MODE_KEY. The Workout screen re-reads this on focus.
  const [focusView, setFocusView] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(WORKOUT_VIEW_MODE_KEY)
      .then(v => setFocusView(v === "focus"))
      .catch(() => {});
  }, []);
  const toggleFocusView = (next: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFocusView(next);
    AsyncStorage.setItem(WORKOUT_VIEW_MODE_KEY, next ? "focus" : "list").catch(() => {});
  };

  // Auto-fill sets preference: typing a value in a set on the Workout screen
  // fills the not-yet-done sets below it. The Workout screen re-reads this on
  // focus (same pattern as the view mode above). Off by default.
  const [autofillSets, setAutofillSets] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(WORKOUT_AUTOFILL_KEY)
      .then(v => setAutofillSets(v === "1"))
      .catch(() => {});
  }, []);
  const toggleAutofillSets = (next: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setAutofillSets(next);
    AsyncStorage.setItem(WORKOUT_AUTOFILL_KEY, next ? "1" : "0").catch(() => {});
  };

  // Lock-screen workout (iOS Live Activity) preference. ON by default — any
  // stored value other than "0" counts as enabled. The Workout screen re-reads
  // this on focus (same pattern as the toggles above). Only takes effect in a
  // dev/production build; Expo Go has no Live Activity support.
  const [liveActivity, setLiveActivity] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem(LIVE_ACTIVITY_KEY)
      .then(v => setLiveActivity(v !== "0"))
      .catch(() => {});
  }, []);
  const toggleLiveActivity = (next: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setLiveActivity(next);
    AsyncStorage.setItem(LIVE_ACTIVITY_KEY, next ? "1" : "0").catch(() => {});
  };

  // The widgets' streak reminder (utils/widgetStore.ts), on by default. The
  // widget takes it the next time the app is left.
  const [widgetNudge, setWidgetNudge] = useState(true);
  useEffect(() => {
    loadWidgetNudge().then(setWidgetNudge).catch(() => {});
  }, []);
  const toggleWidgetNudge = (next: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setWidgetNudge(next);
    void saveWidgetNudge(next);
  };

  // Set logging (utils/setLoggingStore.ts): Log Effort, which way it reads,
  // Rate Every Set, and Drop Sets. Read here as the page opens; the Workout tab reads it as it
  // comes into view.
  const [setLogging, setSetLogging] = useState<SetLogging>(DEFAULT_SET_LOGGING);
  useEffect(() => {
    loadSetLogging().then(setSetLogging).catch(() => {});
  }, []);
  const changeSetLogging = (patch: Partial<SetLogging>) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = { ...setLogging, ...patch };
    setSetLogging(next);
    saveSetLogging(next).catch(() => {});
  };

  // The plate calculator (utils/plateStore.ts): its switch, and Your Plates,
  // the sheet on its second step. Your Plates shows only while it's on.
  const [plateCalcOn, setPlateCalcOn] = useState(true);
  const [plateSetup, setPlateSetup] = useState<PlateSetup>(DEFAULT_PLATE_SETUP);
  const [platesOpen, setPlatesOpen] = useState(false);
  useEffect(() => {
    loadPlateCalcOn().then(setPlateCalcOn).catch(() => {});
    loadPlateSetup().then(setPlateSetup).catch(() => {});
  }, []);
  const togglePlateCalc = (next: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPlateCalcOn(next);
    savePlateCalcOn(next).catch(() => {});
  };
  const changePlateSetup = (next: PlateSetup) => {
    setPlateSetup(next);
    savePlateSetup(next).catch(() => {});
  };

  // Dev-only: wipe the local profile + onboarding/terms flags and replay the
  // intro deck. Hidden in production via the __DEV__ guard at the render site.
  const handleResetOnboarding = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    resetOnboarding();
    removeKey(TERMS_BY_ACCOUNT_KEY);
    router.replace("/onboarding");
  };

  const handleSignOut = () => {
    Alert.alert("Sign Out", "You can sign back in anytime. Your data stays in your account.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: async () => {
          try {
            await signOut();
            router.replace("/onboarding");
          } catch {
            // The pre-sign-out backup failed with local data at stake, so the
            // sign-out was stopped. Signing out anyway risks losing whatever
            // hasn't reached the cloud if another account signs in next.
            Alert.alert(
              "Backup didn't finish",
              "We couldn't save your latest data to your account, so you're still signed in. Check your connection and try again, or sign out anyway and risk losing recent changes.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Sign Out Anyway",
                  style: "destructive",
                  onPress: async () => {
                    await signOut({ force: true });
                    router.replace("/onboarding");
                  },
                },
              ],
            );
          }
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account",
      "This permanently deletes your account and all your data. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteAccount();
              resetOnboarding();
              router.replace("/onboarding");
            } catch (e) {
              Alert.alert("Couldn't delete account", alertMessage(e, "Please try again."));
            }
          },
        },
      ],
    );
  };
  const unitOffset        = useSharedValue(isKg ? 0 : 1); // 0 = kg, 1 = lbs
  const userTriggeredRef  = useRef(false);
  useEffect(() => {
    if (!userTriggeredRef.current) unitOffset.value = isKg ? 0 : 1; // snap on external change (AsyncStorage load)
    userTriggeredRef.current = false;
  }, [isKg]);
  const unitTrackWidth = useSharedValue(0);
  const unitPillStyle  = useAnimatedStyle(() => ({
    width: unitTrackWidth.value / 2,
    transform: [{ translateX: unitOffset.value * (unitTrackWidth.value / 2) }],
  }));
  // The sliding pill is white in BOTH modes now (matching the Apple Switch's
  // white thumb), so the active label is always dark (APP_LIGHT.tp) and the
  // inactive one is the theme's secondary grey.
  const kgLabelColor  = useAnimatedStyle(() => ({
    color: interpolateColor(unitOffset.value, [0, 1], [APP_LIGHT.tp, t.ts]),
  }));
  const lbsLabelColor = useAnimatedStyle(() => ({
    color: interpolateColor(unitOffset.value, [0, 1], [t.ts, APP_LIGHT.tp]),
  }));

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

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 40, barsReach) }]}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{ width: 40 }} />
          <Text style={[styles.title, { color: t.tp }]}>Settings</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Avatar */}
        <View style={styles.avatarSection}>
          <NeuCard dark={isDark} radius={40} style={styles.avatar}>
            <View style={styles.avatarInner}>
              {profile.photoUri ? (
                <ExpoImage source={{ uri: profile.photoUri }} style={styles.avatarImage} contentFit="cover" transition={150} />
              ) : initials ? (
                <Text style={[styles.avatarText, { color: t.icon }]}>{initials}</Text>
              ) : (
                <Ionicons name="person-outline" size={30} color={t.ts} />
              )}
            </View>
          </NeuCard>
          <Text style={[styles.userName, { color: t.tp }]}>{displayName}</Text>
          <Text style={[styles.userEmail, { color: t.ts }]}>{displayEmail}</Text>
        </View>

        {/* Sections */}
        {SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>{section.title}</Text>
            <NeuCard dark={isDark} style={styles.sectionCard}>
              {/* Effort As and Rate Every Set stay with Log Effort off: a
                  program's targets read in it too and open the chips
                  (utils/setMarks.ts effortTargetText, prescribesEffort). */}
              {section.items.filter(item => plateCalcOn || !("yourPlates" in item)).map((item, i) => (
                <View key={item.label}>
                  {i > 0 && <View style={[styles.divider, { backgroundColor: t.div }]} />}
                  {"unitToggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        {item.renderIcon?.(t.icon)}
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <View
                        style={[styles.unitToggle, { backgroundColor: isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)" }]}
                        onLayout={e => { unitTrackWidth.value = e.nativeEvent.layout.width - 6; }}
                      >
                        {/* White pill in both modes, echoing the Apple Switch's white
                            thumb (dark mode uses the dark navy t.div track behind it). */}
                        <Reanimated.View style={[styles.unitPill, { backgroundColor: BUBBLE_LIGHT, shadowOpacity: isDark ? 0.3 : 0.12 }, unitPillStyle]} />
                        <TouchableOpacity
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            userTriggeredRef.current = true;
                            setIsKg(true);
                            unitOffset.value = withSpring(0, { damping: 22, stiffness: 300, mass: 0.9 });
                          }}
                          style={styles.unitBtn}
                          accessibilityLabel="Kilograms"
                          accessibilityRole="button"
                        >
                          <Reanimated.Text style={[styles.unitBtnText, kgLabelColor]}>kg</Reanimated.Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            userTriggeredRef.current = true;
                            setIsKg(false);
                            unitOffset.value = withSpring(1, { damping: 22, stiffness: 300, mass: 0.9 });
                          }}
                          style={styles.unitBtn}
                          accessibilityLabel="Pounds"
                          accessibilityRole="button"
                        >
                          <Reanimated.Text style={[styles.unitBtnText, lbsLabelColor]}>lbs</Reanimated.Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : "viewToggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        {item.renderIcon
                          ? item.renderIcon(t.icon)
                          : <Ionicons name={item.icon as any} size={20} color={t.icon} />}
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <AppSwitch
                        value={focusView}
                        onValueChange={toggleFocusView}
                      />
                    </View>
                  ) : "autofillToggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        {item.renderIcon
                          ? item.renderIcon(t.icon)
                          : <Ionicons name={item.icon as any} size={20} color={t.icon} />}
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <AppSwitch
                        value={autofillSets}
                        onValueChange={toggleAutofillSets}
                      />
                    </View>
                  ) : "effortToggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        <Ionicons name={item.icon as any} size={20} color={t.icon} />
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <AppSwitch
                        value={setLogging.effort}
                        onValueChange={v => changeSetLogging({ effort: v })}
                      />
                    </View>
                  ) : "effortScale" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        {item.renderIcon?.(t.icon)}
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <SegmentedControl
                        options={SCALE_OPTIONS}
                        value={setLogging.scale}
                        onChange={k => changeSetLogging({ scale: k })}
                        segmentLabel={label => `Effort as ${label}`}
                        style={styles.scaleSwitch}
                      />
                    </View>
                  ) : "rateEveryToggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        {item.renderIcon?.(t.icon)}
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <AppSwitch
                        value={setLogging.every}
                        onValueChange={v => changeSetLogging({ every: v })}
                      />
                    </View>
                  ) : "dropsToggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        <Ionicons name={item.icon as any} size={20} color={t.icon} />
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <AppSwitch
                        value={setLogging.drops}
                        onValueChange={v => changeSetLogging({ drops: v })}
                      />
                    </View>
                  ) : "plateCalcToggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        {item.renderIcon
                          ? item.renderIcon(t.icon)
                          : <Ionicons name={item.icon as any} size={20} color={t.icon} />}
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <AppSwitch
                        value={plateCalcOn}
                        onValueChange={togglePlateCalc}
                      />
                    </View>
                  ) : "liveActivityToggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        {item.renderIcon
                          ? item.renderIcon(t.icon)
                          : <Ionicons name={item.icon as any} size={20} color={t.icon} />}
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <AppSwitch
                        value={liveActivity}
                        onValueChange={toggleLiveActivity}
                      />
                    </View>
                  ) : "widgetNudgeToggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        <Ionicons name={item.icon as any} size={20} color={t.icon} />
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <AppSwitch
                        value={widgetNudge}
                        onValueChange={toggleWidgetNudge}
                      />
                    </View>
                  ) : "toggle" in item ? (
                    <View style={styles.row}>
                      <View style={styles.rowLeft}>
                        {item.renderIcon
                          ? item.renderIcon(t.icon)
                          : <Ionicons name={item.icon as any} size={20} color={t.icon} />}
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <AppSwitch
                        value={isDark}
                        onValueChange={toggleDark}
                      />
                    </View>
                  ) : (
                    <TouchableOpacity
                      activeOpacity={0.7}
                      style={styles.row}
                      onPress={() => {
                        const route = "route" in item ? item.route : undefined;
                        const onPress = "onPress" in item ? item.onPress : undefined;
                        if (route) {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          // navigate (not push): a double tap fires this twice
                          // before the first transition commits, and push would
                          // stack the page twice. navigate no-ops on the repeat.
                          router.navigate(route as any);
                        } else if (onPress) {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          onPress();
                        } else if ("yourPlates" in item) {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setPlatesOpen(true);
                        }
                      }}
                    >
                      <View style={styles.rowLeft}>
                        {item.renderIcon
                          ? item.renderIcon(t.icon)
                          : <Ionicons name={item.icon as any} size={20} color={t.icon} />}
                        <Text style={[styles.rowLabel, { color: t.tp }]}>{item.label}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={t.ts} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </NeuCard>
          </View>
        ))}

        {/* Sign out */}
        <NeuCard dark={isDark} style={styles.signOutCard}>
          <TouchableOpacity activeOpacity={0.7} style={styles.row} onPress={handleSignOut}>
            <View style={styles.rowLeft}>
              <Ionicons name="log-out-outline" size={20} color={Colors.error} />
              <Text style={[styles.rowLabel, { color: Colors.error }]}>Sign Out</Text>
            </View>
          </TouchableOpacity>
        </NeuCard>

        {/* Delete account */}
        <NeuCard dark={isDark} style={styles.signOutCard}>
          <TouchableOpacity activeOpacity={0.7} style={styles.row} onPress={handleDeleteAccount}>
            <View style={styles.rowLeft}>
              <TrashIcon size={20} color={Colors.error} />
              <Text style={[styles.rowLabel, { color: Colors.error }]}>Delete Account</Text>
            </View>
          </TouchableOpacity>
        </NeuCard>

        {/* Dev-only: replay the onboarding/signup flow */}
        {__DEV__ && (
          <NeuCard dark={isDark} style={styles.signOutCard}>
            <TouchableOpacity activeOpacity={0.7} style={styles.row} onPress={handleResetOnboarding}>
              <View style={styles.rowLeft}>
                <Ionicons name="refresh-outline" size={20} color={t.ts} />
                <Text style={[styles.rowLabel, { color: t.ts }]}>Reset Onboarding (dev)</Text>
              </View>
            </TouchableOpacity>
          </NeuCard>
        )}
      </ScrollView>

      {/* Your Plates: the Plate Calculator's second step alone. */}
      <PlateCalculatorSheet
        visible={platesOpen}
        onClose={() => setPlatesOpen(false)}
        unit={isKg ? "kg" : "lb"}
        setup={plateSetup}
        onSetupChange={changePlateSetup}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root:              { flex: 1 },
  topGradient:       { position: "absolute", left: 0, right: 0, zIndex: 5 },
  scroll:            { paddingHorizontal: 20 },
  header:            { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 32, height: BACK_SIZE },
  title:             { fontFamily: FontFamily.bold, fontSize: 18, color: TP },
  avatarSection:     { alignItems: "center", marginBottom: 36, gap: 8 },
  avatar:            { width: 80, height: 80, borderRadius: 40 },
  avatarInner:       { width: 80, height: 80, alignItems: "center", justifyContent: "center", borderRadius: 40, overflow: "hidden" },
  avatarImage:       { width: 80, height: 80, borderRadius: 40 },
  avatarText:        { fontFamily: FontFamily.bold, fontSize: 26, color: ICON },
  userName:          { fontFamily: FontFamily.bold, fontSize: 20, color: TP },
  userEmail:         { fontFamily: FontFamily.regular, fontSize: 14, color: TS },
  section:           { marginBottom: 24 },
  sectionLabel:      { fontFamily: FontFamily.semibold, fontSize: 13, color: TS, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10, marginLeft: 4 },
  sectionCard:       { borderRadius: 18 },
  divider:           { height: 1, backgroundColor: DIV, marginHorizontal: 16 },
  row:               { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 16 },
  rowLeft:           { flexDirection: "row", alignItems: "center", gap: 12 },
  rowLabel:          { fontFamily: FontFamily.regular, fontSize: 16, color: TP },
  // Effort As: RPE or RIR, the width of the unit switch beside it.
  scaleSwitch:       { width: 132 },
  signOutCard:       { borderRadius: 18, marginBottom: 12 },
  unitToggle: { flexDirection: "row", borderRadius: 20, padding: 3 },
  unitPill:   { position: "absolute", top: 3, left: 3, bottom: 3, borderRadius: 17, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowRadius: 4, elevation: 3 },
  unitBtn:    { paddingHorizontal: 12, paddingVertical: 5, alignItems: "center" },
  unitBtnText:{ fontFamily: FontFamily.semibold, fontSize: 13 },
});
