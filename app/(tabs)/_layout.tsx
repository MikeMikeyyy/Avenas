import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import {
  View,
  Text,
  StyleSheet,
  Animated,
  PlatformColor,
  useWindowDimensions,
  type ImageSourcePropType,
} from "react-native";
import { TouchableOpacity } from "../../components/Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRef, useEffect, useState } from "react";
import * as Haptics from "expo-haptics";
import DrawnIcon from "../../components/DrawnIcon";
import { AppErrorBoundary } from "../../components/ErrorBoundary";
import TabBarStandIn from "../../components/TabBarStandIn";
import { WindowInsetsContext } from "../../components/TabScreen";
import { APP_DARK, APP_LIGHT, FontFamily, tabHighlight, tabInk } from "../../constants/theme";
import { BAR_INSET_X, NAV_BAR_BOTTOM, NAV_BAR_H } from "../../constants/floatingBars";
import { TAB_ICONS, TAB_ICON_SIZE, TAB_LABELS } from "../../constants/tabIcons";
import { useTheme } from "../../contexts/ThemeContext";
import { NATIVE_TAB_BAR, TabPageContext } from "../../hooks/useTabBar";
import { useTabBarComesBack, useTabBarStandsIn } from "../../hooks/useTabBarCollapse";
import { useTrainerHubPrefetch } from "../../hooks/useTrainerHubPrefetch";
import { OWN_ICON_GAP, OWN_LABEL_LINE, OWN_PILL_INSET, TAB_LABEL_SIZE } from "../../utils/tabBarMorph";

// Two tab bars, one per launch (NATIVE_TAB_BAR): on iOS 26 and later Apple's
// own, Liquid Glass, which a finger can press, hold and slide across between
// tabs (user request, 2026-10-16); below that and on Android, the app's own.
// Both show the same four icons and labels (constants/tabIcons.ts).
//
// Either one is tucked away on a scroll down a tab page and comes back at the
// page's top or on a tap of what it leaves (hooks/useTabBarCollapse.ts): it
// narrows into a round button with the open tab's icon at the bottom left,
// where Apple's own shrink leaves its, and grows back out of it. What
// narrows is a copy of the bar drawn over it (components/TabBarStandIn.tsx),
// the bar itself switched off while the copy stands in (`away` below), so
// what the app's bar is drawn with here is what the copy is drawn with
// (utils/tabBarMorph.ts).

// ─── Tab Item ─────────────────────────────────────────────────────────────────

const PILL_INSET = OWN_PILL_INSET;

function TabItem({ route, focused, onPress, color }: { route: any; focused: boolean; onPress: () => void; color: string }) {
  const [scale] = useState(() => new Animated.Value(1));
  const label = TAB_LABELS[route.name] || route.name;
  const icon = TAB_ICONS[route.name];

  const handlePressIn = () =>
    Animated.spring(scale, { toValue: 0.88, useNativeDriver: true, speed: 50, bounciness: 4 }).start();
  const handlePressOut = () =>
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 16 }).start();

  return (
    <TouchableOpacity
      activeOpacity={1}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={styles.tabItem}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
    >
      <Animated.View style={[styles.iconContent, { transform: [{ scale }] }]}>
        {icon && <DrawnIcon drawing={icon} size={TAB_ICON_SIZE} color={color} />}
        <Text style={[styles.label, { color }, focused && styles.labelActive]} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

// ─── Animated Tab Bar ─────────────────────────────────────────────────────────

/** The app's own bar, below iOS 26 and on Android. A tab goes by its route's
 *  key (`navigateToTab`, what expo-router 58 hands a tab bar). `away`: its
 *  copy is standing in for it (components/TabBarStandIn.tsx), so it's unseen
 *  and takes no taps. */
function AnimatedTabBar({ state, navigateToTab, away }: { state: any; navigateToTab: (routeKey: string) => void; away: boolean }) {
  // In state, not a ref's `.current`: read during render, a ref keeps the
  // React Compiler off the bar.
  const [translateX] = useState(() => new Animated.Value(0));
  const [pillScale]  = useState(() => new Animated.Value(1));
  const [tabWidth, setTabWidth] = useState(0);
  const { width: screenWidth } = useWindowDimensions();
  const { isDark } = useTheme();
  const barWidth = screenWidth - BAR_INSET_X * 2;
  const computedTabWidth = barWidth / state.routes.length;
  const isFirstRender = useRef(true);

  // The last real width, kept through a moment the window measures 0 (a
  // modal presenting); set as it renders rather than in an effect after.
  if (computedTabWidth > 0 && computedTabWidth !== tabWidth) setTabWidth(computedTabWidth);

  const prevIndexRef = useRef(state.index);
  useEffect(() => {
    if (tabWidth === 0) return;
    const toValue = state.index * tabWidth + PILL_INSET;
    const indexChanged = prevIndexRef.current !== state.index;
    prevIndexRef.current = state.index;
    // Only animate when the selected tab actually changed. When tabWidth changes
    // on its own (e.g. a transient window-metric re-measure while a modal presents
    // /dismisses), snap instead of springing so the pill never stutters.
    if (isFirstRender.current || !indexChanged) {
      translateX.setValue(toValue);
      isFirstRender.current = false;
      return;
    }
    Animated.sequence([
      Animated.timing(pillScale, { toValue: 0.88, duration: 80, useNativeDriver: true }),
      Animated.spring(pillScale, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 16 }),
    ]).start();
    Animated.spring(translateX, { toValue, useNativeDriver: true, tension: 68, friction: 12 }).start();
  }, [state.index, tabWidth, translateX, pillScale]);

  const pillWidth  = tabWidth - PILL_INSET * 2;
  const pillHeight = NAV_BAR_H - PILL_INSET * 2;


  const tabItems = state.routes.map((route: any, index: number) => (
    <TabItem
      key={route.key}
      route={route}
      focused={state.index === index}
      color={tabInk(isDark)}
      onPress={() => navigateToTab(route.key)}
    />
  ));

  // The bar has to read as a surface floating ABOVE the page: t.nav is a rung
  // lighter than the cards, the hairline defines its edge (carrying dark mode,
  // where a shadow barely registers), and the shadow lifts it in light mode.
  const t       = isDark ? APP_DARK : APP_LIGHT;
  const pillBg  = tabHighlight(isDark);
  return (
    <View style={[styles.tabBarWrapper, away && styles.unseen]} pointerEvents={away ? "none" : "auto"}>
      {/* Two views on purpose: the shadow can't live on the same node as
          overflow:"hidden" (iOS clips it), and the bar needs that overflow to
          clip the sliding pill to its rounded ends. Outer casts, inner clips. */}
      <View style={[styles.barShadow, { width: barWidth, height: NAV_BAR_H, backgroundColor: t.nav }]}>
        <View
          style={[
            styles.bar,
            { width: barWidth, height: NAV_BAR_H, backgroundColor: t.nav, borderColor: t.navEdge },
          ]}
        >
          <Animated.View style={[styles.pill, { width: pillWidth, height: pillHeight, backgroundColor: pillBg, transform: [{ translateX }, { scale: pillScale }] }]} />
          {tabItems}
        </View>
      </View>
    </View>
  );
}

// ─── Apple's Tab Bar ──────────────────────────────────────────────────────────

/** The tabs in order, with the images Apple's bar shows: it can't draw an
 *  SVG, so scripts/build-tab-icons.ts renders the app's own drawings into them. */
const NATIVE_TABS: { name: string; image: ImageSourcePropType }[] = [
  { name: "home",        image: require("../../assets/images/tab-icons/home.png") },
  { name: "workout",     image: require("../../assets/images/tab-icons/workout.png") },
  { name: "progress",    image: require("../../assets/images/tab-icons/progress.png") },
  { name: "trainer-hub", image: require("../../assets/images/tab-icons/trainer-hub.png") },
];

// Icons and labels in the label colour, black or white as on the app's bar,
// the selected tab marked by Apple's highlight and a heavier label rather than
// iOS blue. The glass turns light or dark over what's behind it, and a system
// colour turns with it, where a fixed one wouldn't.
const NATIVE_INK = PlatformColor("label");
const NATIVE_LABEL = { fontFamily: FontFamily.regular, fontSize: TAB_LABEL_SIZE, color: NATIVE_INK };
const NATIVE_LABEL_SELECTED = { ...NATIVE_LABEL, fontFamily: FontFamily.semibold };

/** Apple's own bar, iOS 26 and later. Each page inside it keeps the window's
 *  safe area (tabScreen, components/TabScreen.tsx), read here, outside the
 *  tabs, before they give each page one that takes the bar in. */
function NativeTabLayout({ bg, away }: { bg: string; away: boolean }) {
  const windowInsets = useSafeAreaInsets();
  return (
    <WindowInsetsContext.Provider value={windowInsets}>
      <NativeTabs
        // Its copy is standing in for it (components/TabBarStandIn.tsx): off
        // and on at once, never iOS's own dissolve, since the copy is there
        // in its place the same frame.
        hidden={away}
        disableHiddenAnimation
        // Never iOS's own shrink on a scroll: it comes back on any scroll up
        // and never says it has shrunk, so the bar couldn't wait for the
        // page's top and nothing standing on it could come down with it
        // (hooks/useTabBarCollapse.ts).
        minimizeBehavior="never"
        tintColor={NATIVE_INK}
        iconColor={NATIVE_INK}
        labelStyle={{ default: NATIVE_LABEL, selected: NATIVE_LABEL_SELECTED }}
        screenListeners={{
          tabPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          },
        }}
      >
        {NATIVE_TABS.map(({ name, image }) => (
          <NativeTabs.Trigger
            key={name}
            name={name}
            // The pages leave room for the bar themselves, so iOS mustn't
            // add its own on top.
            disableAutomaticContentInsets
            // A second tap on Workout would scroll the session away from the
            // set it's up to.
            disableScrollToTop={name === "workout"}
            contentStyle={{ backgroundColor: bg }}
          >
            <NativeTabs.Trigger.Icon src={image} renderingMode="template" />
            <NativeTabs.Trigger.Label>{TAB_LABELS[name]}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
    </WindowInsetsContext.Provider>
  );
}

// ─── Root Layout ──────────────────────────────────────────────────────────────

function AppTabLayout({ bg, away }: { bg: string; away: boolean }) {
  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: "none", lazy: false, sceneStyle: { backgroundColor: bg } }}
      tabBar={(props) => (
        <AnimatedTabBar state={props.state} navigateToTab={props.navigateToTab} away={away} />
      )}
    >
      <Tabs.Screen name="home" />
      <Tabs.Screen name="workout" />
      <Tabs.Screen name="progress" />
      <Tabs.Screen name="trainer-hub" />
    </Tabs>
  );
}

export default function TabLayout() {
  const { isDark } = useTheme();
  // The Trainer tab's data, loaded in the background a couple of seconds after
  // the tabs appear, so it's current when opened. Never delays Home.
  useTrainerHubPrefetch();
  // A bar tucked away comes back when the page changes or the keyboard rises.
  useTabBarComesBack();
  // The bar's copy standing in for it, from when it's tucked away until the
  // copy has grown back to its size: read here once, so the bar goes and the
  // copy comes in one go.
  const standsIn = useTabBarStandsIn();
  // The tab scenes sit on this. Without a colour here the tab area is
  // transparent, so a scene being re-created (or fading in) shows the window
  // behind it rather than the app's own background.
  const bg = isDark ? APP_DARK.bg : APP_LIGHT.bg;

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      {/* The pages are told they're tabs: their scrolling tucks the bar away,
          and under Apple's bar they keep their scroll view where iOS finds it
          (components/FadeScreen.tsx). */}
      <TabPageContext.Provider value>
        {NATIVE_TAB_BAR ? <NativeTabLayout bg={bg} away={standsIn} /> : <AppTabLayout bg={bg} away={standsIn} />}
      </TabPageContext.Provider>
      {/* The bar's copy, which narrows into the button left while it's tucked
          away: over the tabs and under any screen pushed over them. */}
      <AppErrorBoundary fallback="nothing" where="tab bar copy"><TabBarStandIn standsIn={standsIn} /></AppErrorBoundary>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  tabBarWrapper: {
    position: "absolute",
    bottom: NAV_BAR_BOTTOM,
    left: BAR_INSET_X,
    right: BAR_INSET_X,
  },
  unseen: { opacity: 0 },
  bar: {
    borderRadius: NAV_BAR_H / 2,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  barShadow: {
    borderRadius: NAV_BAR_H / 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  pill: {
    position: "absolute",
    top: PILL_INSET,
    left: 0,
    borderRadius: (NAV_BAR_H - PILL_INSET * 2) / 2,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    height: NAV_BAR_H,
    zIndex: 2,
  },
  iconContent: {
    alignItems: "center",
    justifyContent: "center",
    gap: OWN_ICON_GAP,
  },
  label: {
    fontSize: TAB_LABEL_SIZE,
    fontFamily: FontFamily.regular,
    lineHeight: OWN_LABEL_LINE,
  },
  labelActive: {
    fontFamily: FontFamily.semibold,
  },
});
