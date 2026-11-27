// components/HomeWidgetWatcher.tsx
//
// Keeps the home and lock screen widgets in step with the app (utils/
// widgetStore.ts): their snapshot written as the app opens, once the streak
// has counted the open, and each time the app is left (inactive covers
// pulling down to the widgets over the app). Draws nothing.

import { useEffect } from "react";
import { AppState } from "react-native";

import { useStreak } from "../contexts/StreakContext";
import { useTheme } from "../contexts/ThemeContext";
import { refreshHomeWidget } from "../utils/widgetStore";

export default function HomeWidgetWatcher() {
  const { isDark, loaded } = useTheme();
  // The open counted (StreakContext), so the widget's flame has it.
  const { streakDays, isLoaded } = useStreak();

  useEffect(() => {
    if (!loaded) return;
    void refreshHomeWidget(isDark);
    const sub = AppState.addEventListener("change", s => {
      if (s !== "active") void refreshHomeWidget(isDark);
    });
    return () => sub.remove();
  }, [isDark, loaded, streakDays, isLoaded]);

  return null;
}
