// components/TabBarStandIn.tsx
//
// The tab bar's copy, which narrows into the round button left at the bottom
// left while the bar is tucked away (hooks/useTabBarCollapse.ts), and grows
// back into the bar (user request, 2026-12-08: the bar itself going into the
// corner, in place of the bar and the button dissolving out and in; the left
// corner, where Apple's own shrink leaves its button, so the Workout page's
// + has the right).
//
// Neither bar can do it itself: the app's own has no shrink, and Apple's is
// iOS's, which comes back on any scroll up and never says it has shrunk
// (hooks/useTabBarCollapse.ts). So this is drawn exactly over whichever bar
// the phone shows, the same surface, highlight, icons and labels in the same
// places (utils/tabBarMorph.ts, Apple's measured off a screenshot), unseen
// while the bar is there. The moment the bar is tucked away the tabs layout
// switches the real one off and this on in one go (`standsIn`,
// app/(tabs)/_layout.tsx), and it narrows from the right into the button:
// everything in it closes up on the corner, the other tabs, the labels and
// the highlight fading on the way, the open tab's icon ending in the button's
// middle. Asked back, it grows the same way, and the real bar takes over once
// it's the bar's size again.
//
// Its glass is iOS's own (GlassButton, filling a box that changes size, as the
// Progress page's top buttons do): it comes and goes at once rather than
// dissolving, since the real bar's glass goes and comes in the same frame. The
// highlight is the one thing drawn on it, Apple's own mark copied for the
// moment the two swap, gone a moment into the narrowing.
//
// The glass takes no press effect (`still`): iOS swells a glass button under
// a finger and eases the swell off after it lifts, a scale of its own on the
// glass and what's on it. The tap that brings the bar back starts it growing
// with that scale still easing off, so the copy reached the bar's place
// smaller than the bar and the real bar then jumped out to its size (user
// report, 2026-12-08: "when it opens, it doesnt open fully to its size when
// animating, so when the animation is complete it snaps to its correct
// size"). The tap's haptic and the bar growing are its answer.
//
// A tap on the button brings the bar back: that and the page back at its top
// are the two things that do (utils/tabBarCollapse.ts). While it grows back a
// tap on one of its tabs opens that tab, once they're near enough their places
// to be aimed at, so a tab tapped just as the bar returns isn't lost; nothing
// under it is ever tapped through it.
//
// Drawn over the tabs by their layout, so a screen pushed over them covers it,
// as it does the bar.

import { useEffect, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { Pressable } from "./Touchables";
import Reanimated, { useAnimatedStyle } from "react-native-reanimated";
import { useRouter, useSegments } from "expo-router";
import * as Haptics from "expo-haptics";

import DrawnIcon from "./DrawnIcon";
import GlassButton from "./GlassButton";
import { BAR_INSET_X, BAR_SHADOW, COLLAPSED_TAB_BTN, collapsedRowBottom } from "../constants/floatingBars";
import { TAB_ICONS, TAB_ICON_SIZE, TAB_LABELS, TAB_NAMES, type TabName } from "../constants/tabIcons";
import { APP_DARK, APP_LIGHT, FontFamily, tabHighlight, tabInk } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { NATIVE_TAB_BAR, useTabBar } from "../hooks/useTabBar";
import { setTabBarCollapsed, tabBarCollapse, useTabBarCollapsed } from "../hooks/useTabBarCollapse";
import {
  BUTTON_PILL, TAB_LABEL_SIZE, TAPS_FROM, barLayout, between, fading, morphBox, narrowed, tabNearest, towardsButton, type BarLayout,
} from "../utils/tabBarMorph";

/** How long the button's place still takes taps after one brings the bar
 *  back. The bar comes back under the finger, so the second tap of a double
 *  tap would land on the tab there and open it. */
const DOUBLE_TAP_MS = 400;

/** The room a tab's icon and label are laid out in, on the tab's middle:
 *  wider than any label. */
const TAB_ROOM = 96;

const TAB_HREFS = {
  home: "/(tabs)/home",
  workout: "/(tabs)/workout",
  progress: "/(tabs)/progress",
  "trainer-hub": "/(tabs)/trainer-hub",
} as const;

function isTab(name: string): name is TabName {
  return (TAB_NAMES as readonly string[]).includes(name);
}

/** One tab of the copy: its icon and label where the bar has them, closing up
 *  on the button with the rest. The open one's icon is what the button keeps. */
function StandInTab({ name, from, bar, open, ink }: {
  name: TabName;
  /** Its middle, in from the bar's left edge. */
  from: number;
  bar: BarLayout;
  open: boolean;
  ink: string;
}) {
  const tabStyle = useAnimatedStyle(() => {
    const n = narrowed(tabBarCollapse.value);
    return {
      opacity: open ? 1 : fading(n),
      transform: [{ translateX: -towardsButton(from, n) }, { translateY: towardsButton(bar.iconUp, n) }],
    };
  });
  const labelStyle = useAnimatedStyle(() => ({ opacity: fading(narrowed(tabBarCollapse.value)) }));
  return (
    <Reanimated.View style={[styles.tab, { left: from - TAB_ROOM / 2, height: bar.h }, tabStyle]}>
      <View style={[styles.icon, { bottom: bar.iconUp - TAB_ICON_SIZE / 2 }]}>
        <DrawnIcon drawing={TAB_ICONS[name]} size={TAB_ICON_SIZE} color={ink} />
      </View>
      <Reanimated.View style={[styles.label, { top: bar.labelTop }, labelStyle]}>
        <Text
          style={[
            styles.labelText,
            bar.labelLine !== undefined && { lineHeight: bar.labelLine },
            { color: ink },
            open && styles.labelOpen,
          ]}
          numberOfLines={1}
          // Apple's bar keeps its labels one size; the app's own grow with the
          // phone's text size, as its Text does.
          allowFontScaling={!NATIVE_TAB_BAR}
        >
          {TAB_LABELS[name]}
        </Text>
      </Reanimated.View>
    </Reanimated.View>
  );
}

export default function TabBarStandIn({ standsIn }: {
  /** Standing in for the bar (useTabBarStandsIn), which is switched off
   *  meanwhile; unseen otherwise. */
  standsIn: boolean;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = tabInk(isDark);
  const collapsed = useTabBarCollapsed();
  const { top } = useTabBar();
  const router = useRouter();

  const [justTapped, setJustTapped] = useState(false);
  useEffect(() => {
    if (!justTapped) return;
    const id = setTimeout(() => setJustTapped(false), DOUBLE_TAP_MS);
    return () => clearTimeout(id);
  }, [justTapped]);

  // The open tab. A screen pushed over the tabs isn't one, and the copy keeps
  // the tab under it while it goes.
  const segments = useSegments();
  const last: string = segments[segments.length - 1] ?? "";
  const [tab, setTab] = useState<TabName>("home");
  if (last !== tab && isTab(last)) setTab(last);

  // The last real width, kept through a moment the window measures 0 (a modal
  // presenting), as the app's bar keeps its own.
  const { width: windowW } = useWindowDimensions();
  const [screenW, setScreenW] = useState(windowW);
  if (windowW > 0 && windowW !== screenW) setScreenW(windowW);

  const bar = barLayout(NATIVE_TAB_BAR, screenW, top, TAB_NAMES.length);
  const buttonBottom = collapsedRowBottom(top, COLLAPSED_TAB_BTN);
  const openFrom = bar.tabs[TAB_NAMES.indexOf(tab)];

  const boxStyle = useAnimatedStyle(() => {
    const box = morphBox(bar, buttonBottom, narrowed(tabBarCollapse.value));
    return { width: box.w, height: box.h, transform: [{ translateX: box.dx }, { translateY: box.dy }] };
  });
  const pillStyle = useAnimatedStyle(() => {
    const n = narrowed(tabBarCollapse.value);
    return {
      opacity: fading(n),
      transform: [
        { translateX: -towardsButton(openFrom, n) },
        { translateY: towardsButton(bar.h / 2, n) },
        { scaleX: between(1, BUTTON_PILL / bar.pillW, n) },
        { scaleY: between(1, BUTTON_PILL / bar.pillH, n) },
      ],
    };
  });

  // A tap on the copy as it grows back: the tab it's on, once the tabs are
  // near their places. Never straight after a tap on the button.
  const onTabTap = (e: GestureResponderEvent) => {
    if (justTapped) return;
    const n = narrowed(tabBarCollapse.get());
    if (n > TAPS_FROM) return;
    const to = TAB_NAMES[tabNearest(bar.tabs, e.nativeEvent.pageX - bar.left, n)];
    if (to === tab) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.navigate(TAB_HREFS[to]);
  };

  const takesTaps = standsIn || justTapped;
  return (
    <Reanimated.View
      style={[styles.box, { bottom: buttonBottom }, boxStyle]}
      pointerEvents={takesTaps ? "auto" : "none"}
      accessibilityElementsHidden={!collapsed}
      importantForAccessibility={collapsed ? "auto" : "no-hide-descendants"}
    >
      <GlassButton
        fill
        // Its ends half the bar's height round, so the bar's own at its size;
        // narrower than that they're as round as its height allows, a circle
        // at the button's.
        size={bar.h}
        shown={standsIn}
        dissolve={false}
        // No press effect: a scale of iOS's own, or the solid button's bounce,
        // would still be easing off as the copy reaches the bar's size.
        still
        onPress={() => {
          setJustTapped(true);
          setTabBarCollapsed(false);
        }}
        style={StyleSheet.absoluteFill}
        contentStyle={standsIn ? undefined : styles.unseen}
        solidStyle={[styles.solid, { backgroundColor: t.nav, borderColor: t.navEdge }]}
        accessibilityLabel="Show the tab bar"
      >
        <Reanimated.View
          style={[
            styles.pill,
            {
              left: openFrom - bar.pillW / 2,
              bottom: (bar.h - bar.pillH) / 2,
              width: bar.pillW,
              height: bar.pillH,
              borderRadius: bar.pillH / 2,
              backgroundColor: tabHighlight(isDark),
            },
            pillStyle,
          ]}
        />
        {TAB_NAMES.map((name, i) => (
          <StandInTab key={name} name={name} from={bar.tabs[i]} bar={bar} open={name === tab} ink={ink} />
        ))}
      </GlassButton>
      {takesTaps && !collapsed && (
        <Pressable style={StyleSheet.absoluteFill} onPress={onTabTap} accessible={false} />
      )}
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  // Anchored by its left and bottom edges at the button's place: it grows
  // right and up from there into the bar.
  box: { position: "absolute", left: BAR_INSET_X },
  unseen: { opacity: 0 },
  // Below iOS 26 and on Android: the app's bar's own surface, edge and shadow.
  solid: { borderWidth: StyleSheet.hairlineWidth, ...BAR_SHADOW, elevation: 8 },
  pill: { position: "absolute" },
  tab: { position: "absolute", bottom: 0, width: TAB_ROOM },
  icon: { position: "absolute", left: (TAB_ROOM - TAB_ICON_SIZE) / 2, width: TAB_ICON_SIZE, height: TAB_ICON_SIZE },
  label: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  labelText: { fontSize: TAB_LABEL_SIZE, fontFamily: FontFamily.regular },
  labelOpen: { fontFamily: FontFamily.semibold },
});
