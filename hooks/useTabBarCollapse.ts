// hooks/useTabBarCollapse.ts
//
// The tab bar tucked away (user request, 2026-12-07): on a scroll down a tab
// page's bar narrows into a round button with the open tab's icon at the
// bottom left, so the page has the room. The page back at its top, or a tap
// on the button, brings the whole bar back. A scroll back up doesn't (user
// request, 2026-12-08: the bar came back on every scroll up, however short,
// and went again on the next one down).
//
// It's the app's own, on both bars (app/(tabs)/_layout.tsx), in the corner
// Apple's own shrink on a scroll (minimizeBehavior) leaves its button. That
// was tried first, and asked for again once the corner was the same (user,
// 2026-12-08: "I think I want to go with Apple's design"), and can't do
// either thing asked of it: iOS brings its bar back on any scroll up, with
// nothing to make it wait for the page's top, and never says when its bar has
// shrunk, so what stands on the bar (the workout bar and a rest inside it, the
// rest pill, the Workout page's pinned buttons) couldn't come down with it and
// hung over the gap it left (user pick, 2026-12-08: the app's own, made like
// Apple's). So what narrows is a copy of the bar
// (components/TabBarStandIn.tsx, utils/tabBarMorph.ts): the real bar is
// switched off the moment it's tucked away, the copy standing exactly in its
// place, and switched back on once the copy has grown to its size again
// (useTabBarStandsIn).
//
// One state for the whole app, kept twice:
//  - useTabBarCollapsed(), for what's there or not: the button, its taps.
//  - tabBarCollapse, 0 with the bar there to 1 with it away, moving on the
//    workout bar's spring on the UI thread, for the copy to narrow by and for
//    what stands on the bar to come down with it (constants/floatingBars.ts).
//
// When it goes and when it comes back are utils/tabBarCollapse.ts's rules
// (scripts/verify-tab-bar-collapse.ts): a finger's scroll down a tab page, and
// back to its top; back by itself when the page changes and when the keyboard
// rises;
// never away while the keyboard is up or a screen is pushed over the tabs.

import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { Keyboard, Platform } from "react-native";
import { makeMutable, runOnJS, useAnimatedReaction, withSpring } from "react-native-reanimated";
import { useSegments } from "expo-router";

import { BAR_RISE } from "../constants/floatingBars";
import { tabBarCollapseStore, tabBarScrollRules, type TabBarScrollRules } from "../utils/tabBarCollapse";
import { barIsBack } from "../utils/tabBarMorph";
import { TabPageContext } from "./useTabBar";

/** The one switch: false, and the bar never goes, as it was. */
export const TAB_BAR_COLLAPSES = true;

// ─── The state ───────────────────────────────────────────────────────────────

/** 0 with the bar there, 1 with it tucked away, on the UI thread. Made here,
 *  not in a component: the bars it moves are drawn at the root, outside the
 *  tabs. */
export const tabBarCollapse = makeMutable(0);

const listeners = new Set<() => void>();

const store = tabBarCollapseStore(TAB_BAR_COLLAPSES, (collapsed) => {
  tabBarCollapse.value = withSpring(collapsed ? 1 : 0, BAR_RISE);
  listeners.forEach((listener) => listener());
});

/** Whether the bar is tucked away right now. */
export const tabBarIsCollapsed = store.isCollapsed;

/** Tucks the bar away or brings it back. It goes only on a tab page with the
 *  keyboard down; it always comes back. */
export const setTabBarCollapsed = store.set;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the bar is tucked away, for what's there or not with it. */
export function useTabBarCollapsed(): boolean {
  return useSyncExternalStore(subscribe, tabBarIsCollapsed);
}

/**
 * Whether the bar's copy is standing in for it (components/TabBarStandIn.tsx):
 * from the moment the bar is tucked away until the copy has grown back to the
 * bar's size, a little after it's asked back. The tabs layout reads it once
 * and hands it to the bar and to the copy, so the one goes and the other comes
 * in the same frame.
 */
export function useTabBarStandsIn(): boolean {
  const collapsed = useTabBarCollapsed();
  const [back, setBack] = useState(true);
  useAnimatedReaction(
    () => barIsBack(tabBarCollapse.value),
    (is, was) => {
      if (is !== was) runOnJS(setBack)(is);
    },
  );
  return collapsed || !back;
}

// ─── What brings it back ─────────────────────────────────────────────────────

/** The tabs layout's: the bar comes back whenever the page changes (another
 *  tab, a screen pushed over them, the way back) and whenever the keyboard
 *  rises. */
export function useTabBarComesBack(): void {
  const segments = useSegments();
  const page = segments.join("/");
  const onTab = segments.includes("(tabs)" as never);
  useEffect(() => {
    store.pageChanged(onTab);
    return () => store.pageChanged(false);
  }, [page, onTab]);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    store.keyboardMoved(Keyboard.isVisible());
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => store.keyboardMoved(true));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => store.keyboardMoved(false));
    return () => {
      show.remove();
      hide.remove();
      store.keyboardMoved(false);
    };
  }, []);
}

/** Rendered beside a tab page's scroll view where the page can show something
 *  else in its place (the Workout tab's rest day): the bar comes back as the
 *  scroll view goes, since nothing's left to scroll it back with. */
export function TabBarBackOnLeave(): null {
  useEffect(() => () => setTabBarCollapsed(false), []);
  return null;
}

// ─── A tab page's scrolling ──────────────────────────────────────────────────

/** What a tab page's scroll view takes for its scrolling to move the bar. */
export type TabBarScroll = TabBarScrollRules & { scrollEventThrottle: number };

function ignore(): void {}

/** Off the tabs, or with the switch off: a page's scrolling moves nothing. */
const NO_SCROLL: TabBarScroll = {
  onScroll: ignore,
  onScrollBeginDrag: ignore,
  onScrollEndDrag: ignore,
  onMomentumScrollEnd: ignore,
  onScrollToTop: ignore,
  scrollEventThrottle: 16,
};

/**
 * A tab page's scroll view takes these (spread on it, or called from the
 * page's own handlers where it has them) for a scroll down to tuck the tab bar
 * away and a scroll back to the page's top to bring it back. The same every
 * render. Outside
 * the tabs (a page that's also shown pushed over them) they do nothing. The
 * bar comes back when the page itself goes.
 */
export function useTabBarScroll(): TabBarScroll {
  const onTab = useContext(TabPageContext);
  const [scroll] = useState<TabBarScroll>(() =>
    TAB_BAR_COLLAPSES && onTab ? { ...tabBarScrollRules(setTabBarCollapsed), scrollEventThrottle: 16 } : NO_SCROLL,
  );
  useEffect(() => () => setTabBarCollapsed(false), []);
  return scroll;
}
