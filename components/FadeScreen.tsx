import { useRef, useCallback, useContext, useState } from "react";
import { Animated, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
// From expo-router, not @react-navigation/native: as of SDK 56 expo-router no
// longer runs on react-navigation and importing it fails the bundle.
import { useFocusEffect } from "expo-router";
import { APP_DARK, APP_LIGHT } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { NATIVE_TAB_BAR, TabPageContext } from "../hooks/useTabBar";

interface FadeScreenProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  duration?: number;
}

/**
 * A screen that fades in when it first appears.
 *
 * ONCE PER MOUNT, deliberately. It used to re-run on every focus, dropping an
 * already-visible screen to opacity 0 and revealing whatever sat behind it: the
 * white root view, which is a flashbang in dark mode. Every tab switch and every
 * back-navigation did it, since both re-focus a screen that is already mounted
 * and painted. Home had opted out through a prop; that is now how all of them
 * behave, and the entrance fade still plays the first time a screen mounts.
 *
 * The root view is themed too (contexts/ThemeContext.tsx), so a frame that this
 * can't cover (a screen the OS reclaimed and is rebuilding) lands on the app's
 * own background rather than white.
 *
 * It fades by a COVER in the page colour going clear over the screen, not by
 * the screen's own opacity: Liquid Glass (components/GlassButton.tsx) draws
 * wrongly under any opacity below 1 on anything above it. What's behind every
 * screen is that same page colour (the Stack's contentStyle), so the two look
 * the same frame for frame.
 *
 * A tab page under Apple's bar (TabPageContext) keeps its scroll view where
 * iOS finds it: a second tap on a tab scrolls its page to the top, and iOS
 * looks for the page's scroll view only down the first view at each level.
 * React Native draws a view that has just a background but mounts its
 * children beside it rather than inside (view flattening), so the search ended
 * at the page's own view, empty, and nothing scrolled (found 2026-12-07, when
 * Apple's own shrink of the bar on a scroll, the same search, did nothing
 * either). Kept whole there (`collapsable={false}`), its children are inside
 * it, so the page's scroll view has to be the first of them: what's drawn over
 * the page (the blur header, Progress's top buttons) carries a zIndex, which
 * mounts it after.
 */
export default function FadeScreen({ children, style, duration = 180 }: FadeScreenProps) {
  const { isDark } = useTheme();
  const scrollFindable = useContext(TabPageContext) && NATIVE_TAB_BAR;
  const [cover] = useState(() => new Animated.Value(1));
  const hasFaded = useRef(false);
  const [covered, setCovered] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (hasFaded.current) return;   // already visible: never cover it again
      hasFaded.current = true;
      Animated.timing(cover, {
        toValue: 0,
        duration,
        useNativeDriver: true,
      }).start(() => setCovered(false));
    }, [duration, cover])
  );

  return (
    <View style={styles.fill}>
      <View style={[styles.fill, style]} collapsable={scrollFindable ? false : undefined}>
        {children}
      </View>
      {covered && (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? APP_DARK.bg : APP_LIGHT.bg, opacity: cover }]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
