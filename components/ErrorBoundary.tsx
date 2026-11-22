// components/ErrorBoundary.tsx
//
// A page that fails to draw shows "Something went wrong" in its place, with Try
// Again (and Go Back where there's a way back), instead of the whole app going
// with it; the error is reported (lib/appReports.ts, migration 0065). Before
// 2026-11-21 nothing caught one: a release build closed, and nobody heard
// unless someone said so (the chat pages' crash, build 54's launch crash).
//
// Where they stand, so nothing is drawn outside one:
// - every screen in the root Stack, through its screenLayout (app/_layout.tsx),
//   with Go Back when there's a screen to go back to;
// - each tab page, through tabScreen (components/TabScreen.tsx), so the tab bar
//   stays and another tab still opens;
// - the root layout itself and its providers, through its ErrorBoundary export
//   (expo-router's own boundary, outside the app's theme: AppErrorScreen);
// - the bars drawn over every page (the workout bar, the rest pill), quietly:
//   one failing is hidden and reported, the page under it carries on.
//
// React's componentDidCatch gives the components the error was drawn in, which
// expo-router's own boundary doesn't, hence a class here.

import { Component, useEffect, useLayoutEffect, type ErrorInfo, type ReactNode } from "react";
import { View, Text, StyleSheet, useColorScheme } from "react-native";
import { useRouter, useSegments, type ErrorBoundaryProps } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import BounceButton from "./BounceButton";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { ACCT, APP_DARK, APP_LIGHT, DANGER, FontFamily, ON_FILL, washOver } from "../constants/theme";
import { darkGlow, pill, PILL_SHADOW } from "../constants/buttons";
import { reportCrash, setReportScreen, setReportUser } from "../lib/appReports";
import { screenOf } from "../utils/appReports";

/** What a failed part shows: a page's or a tab's "Something went wrong", or
 *  nothing (a bar over every page). */
type Fallback = "page" | "tab" | "nothing";

export class AppErrorBoundary extends Component<
  {
    children: ReactNode;
    fallback?: Fallback;
    /** The screen, where it's known here (the root Stack's route); otherwise
     *  the one the person is on. */
    where?: string;
  },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    reportCrash(error, this.props.fallback === "nothing" ? "quiet" : "screen", info.componentStack, this.props.where);
  }

  retry = () => this.setState({ failed: false });

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback === "nothing") return null;
    return <PageError tab={this.props.fallback === "tab"} onRetry={this.retry} />;
  }
}

/** A page's or a tab's, inside the app's providers. */
function PageError({ tab, onRetry }: { tab: boolean; onRetry: () => void }) {
  const { isDark } = useTheme();
  const router = useRouter();
  const canGoBack = !tab && router.canGoBack();
  const body = tab
    ? "This tab ran into a problem. Try again, or open another tab."
    : canGoBack
      ? "This page ran into a problem. Try again, or go back."
      : "This page ran into a problem. Try again, and if it keeps happening, close Avenas and open it again.";
  return <ErrorScreen isDark={isDark} body={body} onRetry={onRetry} onBack={canGoBack ? () => router.back() : undefined} />;
}

/** The root layout's: expo-router's boundary, drawn where the app's providers
 *  were, so its colours come from the phone's (which ThemeContext sets to the
 *  app's choice once it's read). */
export function AppErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const isDark = useColorScheme() === "dark";
  useEffect(() => {
    reportCrash(error, "app");
  }, [error]);
  return (
    <ErrorScreen
      isDark={isDark}
      body="Avenas ran into a problem. Try again, and if it keeps happening, close the app and open it again."
      onRetry={() => void retry()}
    />
  );
}

function ErrorScreen({ isDark, body, onRetry, onBack }: {
  isDark: boolean;
  body: string;
  onRetry: () => void;
  onBack?: () => void;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <View style={[styles.icon, { backgroundColor: washOver(t.bg, DANGER, isDark ? 0.16 : 0.12) }]}>
        <Ionicons name="alert-circle" size={40} color={DANGER} />
      </View>
      <Text style={[styles.title, { color: t.tp }]}>Something went wrong</Text>
      <Text style={[styles.body, { color: t.ts }]}>{body}</Text>
      <BounceButton onPress={onRetry} accessibilityLabel="Try again" accessibilityRole="button">
        <View style={[styles.retry, { backgroundColor: ACCT, shadowColor: ACCT }, darkGlow(styles.retry, isDark)]}>
          <Text style={[styles.retryText, { color: ON_FILL }]}>Try Again</Text>
        </View>
      </BounceButton>
      {onBack ? (
        <BounceButton onPress={onBack} accessibilityLabel="Go back" accessibilityRole="button">
          <View style={[pill(), styles.back, { backgroundColor: t.ctrl }, PILL_SHADOW]}>
            <Text style={[styles.backText, { color: t.tp }]}>Go Back</Text>
          </View>
        </BounceButton>
      ) : null}
    </View>
  );
}

/** Keeps lib/appReports.ts told the screen the person is on and who's signed
 *  in, for errors from nowhere in particular. Draws nothing. */
export function ReportContext() {
  const segments = useSegments();
  const screen = screenOf(segments);
  const { userId } = useAuth();
  // A layout effect: it runs in the same commit as a newly opened page, before
  // a boundary below hears of that page's error (componentDidCatch), so a
  // first draw that fails is reported under its own screen, not the last one.
  useLayoutEffect(() => {
    setReportScreen(screen);
  }, [screen]);
  useEffect(() => {
    setReportUser(userId);
  }, [userId]);
  return null;
}

const styles = StyleSheet.create({
  root:      { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 36, gap: 14 },
  icon:      { width: 76, height: 76, borderRadius: 24, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  title:     { fontFamily: FontFamily.bold, fontSize: 22, textAlign: "center" },
  body:      { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, textAlign: "center", marginBottom: 10 },
  retry:     { borderRadius: 50, paddingVertical: 15, paddingHorizontal: 40, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 10 },
  retryText: { fontFamily: FontFamily.bold, fontSize: 16 },
  back:      { paddingHorizontal: 32 },
  backText:  { fontFamily: FontFamily.semibold, fontSize: 15 },
});
