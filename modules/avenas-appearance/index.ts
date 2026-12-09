// avenas-appearance — the app's own appearance (Settings' Appearance: Light,
// Dark or Automatic), kept where the next launch's splash can use it before
// any JavaScript has run, and the phone's own light or dark, for Automatic.
//
// The app follows its Appearance setting (ThemeContext), never the phone's
// unless it's set to Automatic, but the splash is drawn natively, and left
// alone it followed the phone: a phone in dark mode opened a light app on a
// dark splash.
//
//  - iOS: saved in UserDefaults. The launch screen iOS draws before the app
//    runs is light for everyone (app.plugin.js), and once the app's first
//    frame is up a saved Dark (or Automatic on a dark phone) fades the window,
//    splash and all, to dark (ios/AvenasAppearanceAppDelegateSubscriber.swift).
//    That pin is also why React Native can't see the phone's own light or
//    dark: the app's windows are always light underneath. The phone's is read
//    off the screen instead (phoneIsDark).
//  - Android 12+: becomes this app's own night mode, which Android keeps and
//    draws the splash in (Automatic: the phone's). Before 12 the splash can
//    only follow the phone.
//
// Safe to import everywhere: in Expo Go the module isn't linked, the save does
// nothing and the phone can't be asked (ThemeContext lets React Native follow
// the phone there instead).

import { requireOptionalNativeModule } from "expo";

/** Settings' Appearance: Light, Dark, or Automatic ("system", the phone's own). */
export type ThemeChoice = "light" | "dark" | "system";

type NativeModule = {
  saveTheme(theme: ThemeChoice): Promise<void>;
  phoneIsDark(): Promise<boolean>;
};

const native = requireOptionalNativeModule<NativeModule>("AvenasAppearance");

/** Saves the appearance for the next launch's splash. */
export function saveLaunchTheme(theme: ThemeChoice): void {
  native?.saveTheme(theme).catch((e: unknown) => {
    if (__DEV__) console.warn("[avenas] appearance", "saveTheme", e);
  });
}

/** This build can ask the phone (not Expo Go, which hasn't the module). */
export const canAskPhone = typeof native?.phoneIsDark === "function";

/** Whether the phone itself is in dark mode, whatever the app shows; null
 *  when it can't be asked. */
export async function phoneIsDark(): Promise<boolean | null> {
  if (!native || !canAskPhone) return null;
  try {
    return await native.phoneIsDark();
  } catch (e) {
    if (__DEV__) console.warn("[avenas] appearance", "phoneIsDark", e);
    return null;
  }
}
