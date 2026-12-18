// constants/floatingBars.ts
//
// The bars that float at the foot of the screen during a workout, and how they
// stack. They're one family, the nav bar's: its surface (Liquid Glass on iOS
// 26 and later, else its solid fill, hairline edge and shadow:
// components/BarSurface.tsx), its side insets (BAR_INSET_X), pills of one
// height.
//
//  - The in-progress workout bar (components/WorkoutActiveBar.tsx) sits above
//    the tab bar on the other tabs (above the home indicator on a pushed
//    screen), never on the Workout tab.
//  - A rest between sets shows INSIDE it there: the bar grows upward by the
//    rest's section (REST_SECTION_H) to hold the countdown and its buttons and
//    the set that's next, the workout's row staying where it was, and shrinks
//    back when the rest ends.
//    It was a second bar stacked on top, a card with a progress strip across its
//    top edge, which matched neither the pill under it nor the card's own
//    rounded corners, which cut the strip's ends to points.
//  - On the Workout tab, where there's no workout bar, a rest is a pill of its
//    own (components/RestTimerBanner.tsx), the workout bar's size, straight
//    above the tab bar, and the page's own pinned buttons stand on it.
//  - With the keyboard up, the rest pill rides above the keyboard's own tools:
//    the down key every text screen floats there (and the Workout page's ‹ ›
//    beside it for stepping between sets). On another page the workout bar
//    hands its rest to the pill while the keyboard is up, so Skip and ±15s stay
//    in reach above it.
//  - What stands on the tab bar is placed from the bar's top edge
//    (hooks/useTabBar.ts), never a fixed height: the tabs are Apple's own bar
//    on iOS 26 and later, which sits lower than the app's.
//  - A scrolling page under the workout bar scrolls its last row clear of it
//    while it shows, taller with a rest inside it (scrollEndPadding, with
//    useFloatingBarsReach): the bar covered the foot of every page, buttons
//    included, for as long as a workout ran (user report, 2026-10-22).
//  - Buttons pinned to a page's foot stand on the workout bar while it shows,
//    rising and settling with it (usePinnedLift): under it they couldn't be
//    pressed (user pick, 2026-10-30).

import type { ViewStyle } from "react-native";

import { APP_DARK, APP_LIGHT } from "./theme";

/** The app's own tab bar (app/(tabs)/_layout.tsx, below iOS 26 and on
 *  Android): this far above the screen's bottom edge and this tall, so its top
 *  edge is NAV_BAR_TOP up on every phone. Apple's bar, on iOS 26 and later, is
 *  measured instead (hooks/useTabBar.ts). */
export const NAV_BAR_BOTTOM = 28;
export const NAV_BAR_H = 64;
export const NAV_BAR_TOP = NAV_BAR_BOTTOM + NAV_BAR_H;

/** How far above the tab bar's top edge the lowest bar sits. */
export const TAB_BAR_GAP = 20;

/** How far above the screen's bottom edge a bar clears the tab bar, whose top
 *  edge is `tabBarTop` up. Screens read it through useTabBar. */
export function tabBarClearance(tabBarTop: number): number {
  return tabBarTop + TAB_BAR_GAP;
}

/** How far above the home indicator a bar sits on a screen with no tab bar. */
export const NO_TAB_BAR_GAP = 16;

/** Every bar's side inset: the nav bar's own. */
export const BAR_INSET_X = 20;

/** The workout bar's height (its 36pt buttons and 10pt padding), and so the
 *  rest pill's: the two are the same pill. */
export const WORKOUT_BAR_H = 56;
export const REST_PILL_H = WORKOUT_BAR_H;

/** What a rest adds to the top of the workout bar: its countdown row and the
 *  "Up next" line under it, and the hairline between that and the workout's
 *  row (the countdown drains along it). */
export const REST_SECTION_H = 72;
export const REST_DIVIDER_H = 1;

/** The gap between two stacked bars. */
export const BAR_STACK_GAP = 8;

// ─── The tab bar tucked away ─────────────────────────────────────────────────
// On a scroll down the tab bar goes and a round button with the open tab's
// icon stays at the bottom left (hooks/useTabBarCollapse.ts), and what stood
// on the bar comes down with it: the Workout page's pinned buttons into a row
// with that button, at its right, the lowest floating bar to just above the
// row. Each keeps
// the place it has with the bar there and is moved down by a transform, so
// these are distances, the same above either bar.

/** The round button left in the bar's place, which the bar narrows into (components/TabBarStandIn.tsx). */
export const COLLAPSED_TAB_BTN = 48;

/** The row's middle, this far below the bar's top edge: about the middle of
 *  either bar, so the button sits where the bar was. */
export const COLLAPSED_ROW_MID = 32;

/** The Workout page's focus mode ‹ › buttons, which set the height of their
 *  row (the Complete Workout pill beside ‹ on the last exercise is shorter):
 *  the tallest buttons that come down to the row. */
export const FOCUS_NAV_BTN = 56;

/** The Workout page's + at the bottom right (list mode's and a rest day's,
 *  which come down to the row, and focus mode's in the page): the size of the
 *  round button at the row's other end, so the two match (user request,
 *  2026-12-08: it was 40, a size under the button it shares the row with). */
export const WORKOUT_PLUS_BTN = COLLAPSED_TAB_BTN;

/** How far above the screen's bottom edge something `height` tall sits in the
 *  row, the bar's top edge `tabBarTop` up. */
export function collapsedRowBottom(tabBarTop: number, height: number): number {
  return tabBarTop - COLLAPSED_ROW_MID - height / 2;
}

/** How far something `height` tall, standing `gap` above the bar's top edge,
 *  comes down to sit in the row. */
export function dropToCollapsedRow(gap: number, height: number): number {
  return gap + COLLAPSED_ROW_MID + height / 2;
}

/** How far the lowest floating bar (the workout bar, the Workout page's rest
 *  pill) comes down: from TAB_BAR_GAP above the bar's top edge to
 *  BAR_STACK_GAP above the top of the row's tallest buttons, so a rest sits
 *  above the whole row (user pick, 2026-12-07: between the two there's room
 *  for the time alone, not Skip and ±15s). */
export const COLLAPSED_BAR_DROP = TAB_BAR_GAP - (BAR_STACK_GAP + FOCUS_NAV_BTN / 2 - COLLAPSED_ROW_MID);

/** The room the row's own buttons leave at its left end for the tab's
 *  button: focus mode's ‹ and Complete Workout start this far in. */
export const COLLAPSED_ROW_END = COLLAPSED_TAB_BTN + 12;

/** With the tab bar tucked away, how far the top edge of the lowest floating
 *  bar (a rest pill, on the Workout page) is above the top of something
 *  `height` tall in the row. What opens upward from a button there (the
 *  Workout page's menu, on its +) rises this much further while a rest shows,
 *  to stand on the rest and not open under it. */
export function restAboveCollapsedRow(height: number): number {
  return TAB_BAR_GAP - COLLAPSED_BAR_DROP + REST_PILL_H + COLLAPSED_ROW_MID - height / 2;
}

/** The workout bar's moves: the spring it rises and grows on, and how long it
 *  takes to give a rest's room back. Whatever stands on it moves the same way
 *  (usePinnedLift, hooks/useFloatingBars.ts). */
export const BAR_RISE = { damping: 32, stiffness: 280, overshootClamping: true };
export const BAR_SETTLE_MS = 250;

/** How far the workout bar drops to hide: clear of the screen at its tallest,
 *  a rest inside it. A shorter drop left it half on screen. */
export function barHideY(tabBarTop: number): number {
  return tabBarClearance(tabBarTop) + WORKOUT_BAR_H + REST_SECTION_H + REST_DIVIDER_H + 24;
}

/** How far above the screen's bottom edge the workout bar reaches while it
 *  shows: its top edge, with a rest inside it or not. 0 while it's hidden. */
export function workoutBarReach(shown: boolean, bottom: number, resting: boolean): number {
  if (!shown) return 0;
  return bottom + WORKOUT_BAR_H + (resting ? REST_SECTION_H + REST_DIVIDER_H : 0);
}

/** How far a page's last row scrolls clear above the floating bars. */
export const SCROLL_CLEAR_GAP = 12;

/** A scrolling page's end padding: its own, or, while the floating bars show
 *  (`barsReach`, from useFloatingBarsReach), enough for its last row to scroll
 *  SCROLL_CLEAR_GAP clear above them, whichever is more. With no workout on,
 *  every page keeps its own. */
export function scrollEndPadding(own: number, barsReach: number): number {
  return barsReach > 0 ? Math.max(own, barsReach + SCROLL_CLEAR_GAP) : own;
}

/** The nav bar's shadow, which every solid bar shares. */
export const BAR_SHADOW: ViewStyle = {
  shadowColor: "#000",
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.12,
  shadowRadius: 16,
};

/** A button on a bar: pause and discard across, −15s, +15s and Skip tall. */
export const BAR_BTN = 36;

/** The quiet fill of a button on a bar (pause, discard, ±15s): on a glass
 *  one, the grey behind the button's own glass. */
export function barButtonFill(isDark: boolean, glass = false): string {
  if (glass) return (isDark ? APP_DARK : APP_LIGHT).glassCtrl;
  return isDark ? APP_DARK.ctrl : APP_LIGHT.bg;
}

/** How far above the keyboard its tools float, and how tall they are. */
export const KEYBOARD_TOOLS_GAP = 8;
export const KEYBOARD_TOOLS_H = 47;

/** The session notes card's Save (components/NotesSaveKey.tsx), a round glass
 *  button standing in the tools' down key's place while the card is typed in:
 *  no taller than the tools, so whatever clears them clears it. */
export const NOTES_SAVE_H = 44;

/** Where a bar sits above an open keyboard: clear of its tools. The session
 *  notes card too (the Workout page's and Log Workout's), over its Save. */
export const ABOVE_KEYBOARD_TOOLS = KEYBOARD_TOOLS_GAP + KEYBOARD_TOOLS_H + BAR_STACK_GAP;

/** How far above the screen's bottom edge something stands on the rest pill
 *  on the Workout page, where the pill sits straight above the tab bar: the
 *  page's pinned buttons (focus mode's ‹ › and Complete Workout, list mode's
 *  +) move up to here while a rest runs. */
export function aboveRestOnTab(tabBarTop: number): number {
  return tabBarClearance(tabBarTop) + REST_PILL_H + BAR_STACK_GAP;
}

/** The same with the keyboard up, measured from the keyboard's top: where the
 *  field being typed into and the session notes card end, clear of a rest
 *  pill riding there. */
export const ABOVE_REST_ON_KEYBOARD = ABOVE_KEYBOARD_TOOLS + REST_PILL_H + BAR_STACK_GAP;
