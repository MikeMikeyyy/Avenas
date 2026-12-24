import { createContext, useContext, useState, useEffect, useMemo, useCallback } from "react";
import { Appearance, AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SystemUI from "expo-system-ui";

import { APP_DARK, APP_LIGHT } from "../constants/theme";
import { canAskPhone, phoneIsDark, saveLaunchTheme, type ThemeChoice } from "../modules/avenas-appearance";

export type { ThemeChoice };

/** "light", "dark" or "system" (Automatic). Builds before Automatic (2.14.5)
 *  wrote only the first two, and read anything else as light. */
const THEME_KEY = "@avenas/theme";

/** What's saved, as a choice: nothing saved is the app's default, light. */
function choiceFrom(saved: string | null): ThemeChoice {
  return saved === "dark" || saved === "system" ? saved : "light";
}

interface ThemeContextValue {
  isDark: boolean;
  /** The saved choice has been read. Until then isDark is the light default. */
  loaded: boolean;
  /** Settings' Appearance: Light, Dark, or Automatic ("system"): the phone's
   *  own, followed as it changes (user request, 2026-12-09, after Bevel's). */
  choice: ThemeChoice;
  setChoice: (choice: ThemeChoice) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  isDark: false,
  loaded: false,
  choice: "light",
  setChoice: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Default to LIGHT. A fresh install starts light and goes dark, or follows
  // the phone, only once that's picked in Settings' Appearance (persisted at
  // THEME_KEY).
  const [choice, setChoiceState] = useState<ThemeChoice>("light");
  // The phone's own light or dark, for Automatic. React Native can't see it in
  // a build (Info.plist pins the app's windows light), so the app's module
  // asks the phone (modules/avenas-appearance). Expo Go hasn't the module:
  // there React Native's own scheme is the phone's, while Automatic leaves it
  // unset (below).
  const [phoneDark, setPhoneDark] = useState(() => !canAskPhone && Appearance.getColorScheme() === "dark");
  const [loaded, setLoaded] = useState(false);
  const isDark = choice === "dark" || (choice === "system" && phoneDark);

  // Apply the saved preference on mount; stay light when none is saved. For
  // Automatic the phone is asked first, so a dark phone never opens on a
  // light app (the splash waits on `loaded`).
  useEffect(() => {
    (async () => {
      try {
        const saved = choiceFrom(await AsyncStorage.getItem(THEME_KEY));
        if (saved === "system") {
          const dark = await phoneIsDark();
          if (dark !== null) setPhoneDark(dark);
        }
        setChoiceState(saved);
      } catch {
        // keep light on read failure
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  // Automatic follows the phone as it changes. In a build it's asked again
  // each time the app comes back to the front: a switch in Control Center, or
  // the phone's own change at sunset while the app was away. In Expo Go React
  // Native says when it changes, as the app leaves its scheme unset there.
  // Listening before the scheme is set (the next effect), so Expo Go's change
  // as Automatic is picked is heard.
  useEffect(() => {
    if (choice !== "system") return;
    if (canAskPhone) {
      const sub = AppState.addEventListener("change", state => {
        if (state !== "active") return;
        void phoneIsDark().then(dark => { if (dark !== null) setPhoneDark(dark); });
      });
      return () => sub.remove();
    }
    const sub = Appearance.addChangeListener(({ colorScheme }) => setPhoneDark(colorScheme === "dark"));
    return () => sub.remove();
  }, [choice]);

  // Native UI in the app's theme too, never the phone's unless it's on
  // Automatic: alerts, the keyboard, menus, and the next launch's splash
  // (modules/avenas-appearance). Following the phone, a phone in dark mode
  // opened a light app on a dark splash; and as iOS now starts light for
  // everyone, without this a dark app would get light alerts. Only once the
  // saved choice is read: "light" before it would turn a dark user's splash
  // light. Automatic in Expo Go unsets it ("auto"), so React Native follows
  // the phone and says when it changes. (react-native-web has no
  // setColorScheme.)
  useEffect(() => {
    if (!loaded) return;
    if (Platform.OS !== "web") {
      Appearance.setColorScheme(choice === "system" && !canAskPhone ? "auto" : isDark ? "dark" : "light");
    }
    saveLaunchTheme(choice);
  }, [choice, isDark, loaded]);

  // Paint the NATIVE root view behind every screen. Left alone it stays the
  // platform default (white), and any frame where a screen isn't painted yet
  // shows it: a stack push before the incoming screen's first paint, a tab
  // scene the OS reclaimed and is rebuilding, a screen fading in from
  // transparent. In dark mode that reads as a white flash between screens, and
  // it only starts once the app has been used long enough for screens to be
  // torn down and re-created. The JS-side backgrounds (the Stack's
  // contentStyle, each screen's own bg) can't cover those frames, because
  // there's nothing rendered yet to carry them.
  //
  // Fire and forget: a failure here is cosmetic and must never block the theme.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(isDark ? APP_DARK.bg : APP_LIGHT.bg).catch(() => {});
  }, [isDark]);

  // Saved at once. Automatic asks the phone before it's shown, so the page
  // doesn't flash the wrong way first.
  const setChoice = useCallback((next: ThemeChoice) => {
    AsyncStorage.setItem(THEME_KEY, next).catch(() => {});
    if (next !== "system" || !canAskPhone) {
      setChoiceState(next);
      return;
    }
    void phoneIsDark()
      .then(dark => { if (dark !== null) setPhoneDark(dark); })
      .finally(() => setChoiceState(next));
  }, []);

  const value = useMemo(() => ({ isDark, loaded, choice, setChoice }), [isDark, loaded, choice, setChoice]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

/** What's inside draws as the app does in dark mode, whatever its Appearance:
 *  for a page dark in both themes (a shared workout's story, app/trainer/
 *  group/[id]/workout.tsx), so its glass buttons are the dark ones, never light
 *  glass with dark words on it. Only what reads useTheme(): alerts, menus and
 *  the keyboard keep the app's own. */
export function DarkHere({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const value = useMemo(() => ({ ...theme, isDark: true }), [theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
