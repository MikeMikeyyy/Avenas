// hooks/usePageStatusBar.ts
//
// The time, signal and battery at the top of the phone: white on dark, black
// on light. On iOS the page on top decides it, not <StatusBar>: the native
// stack's screens are asked first, and one given no style of its own takes
// "auto", which goes by the app's own light or dark as iOS sees it. Info.plist
// pins that light (modules/avenas-appearance), so a dark app kept black ones
// (user report, 2026-12-11). So every page is told, by the root Stack's
// screenOptions, and a page dark in both themes says so itself.

import { useLayoutEffect } from "react";
import { Platform } from "react-native";
import { isRunningInExpoGo } from "expo";
import { useNavigation } from "expo-router";

import { useTheme } from "../contexts/ThemeContext";

/** Pages decide it on iOS alone (Android's follows <StatusBar>), and never in
 *  Expo Go: its own Info.plist doesn't let a page, and being told raises a red
 *  error there. */
const PAGES_DECIDE = Platform.OS === "ios" && !isRunningInExpoGo();

/** The root Stack's option for every page: white in dark mode, black in light. */
export function pageStatusBar(isDark: boolean): { statusBarStyle?: "light" | "dark" } {
  return PAGES_DECIDE ? { statusBarStyle: isDark ? "light" : "dark" } : {};
}

/** For a page with something dark over it in either theme (a photo full
 *  screen, a story): white while `dark`, else the app's own. Beside its
 *  <StatusBar>, which Android and Expo Go go by. */
export function usePageStatusBar(dark: boolean): void {
  const { isDark } = useTheme();
  const navigation = useNavigation();
  const white = dark || isDark;
  useLayoutEffect(() => {
    if (PAGES_DECIDE) navigation.setOptions(pageStatusBar(white));
  }, [navigation, white]);
}
