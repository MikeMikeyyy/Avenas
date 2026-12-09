// utils/tabBarMorph.ts
//
// The tab bar narrowing into the round button it leaves at the bottom left
// while it's tucked away (hooks/useTabBarCollapse.ts; user request,
// 2026-12-08: the bar itself going into the corner, in place of the bar and
// the button dissolving out and in). The left corner, where Apple's own
// shrink leaves its button (the right one for a day, then "have it go to the
// bottom left", so the Workout page's + has the right). It still
// isn't Apple's shrink, which comes back on any scroll up and never says it
// has shrunk (hooks/useTabBarCollapse.ts), so it's a copy of the bar that
// narrows (components/TabBarStandIn.tsx): drawn exactly over the real bar,
// taking its place the moment it's tucked away and handing it back once it
// has grown to the bar's size again. Seen at both ends beside the real bar,
// the copy has to be the bar to the point: one that ends a little under the
// bar's size grows back short of it, and the real bar then jumps out to its
// own (what the user saw of it, 2026-12-08, before Apple's bar was measured,
// and not since). So this is where the bar is and where its highlight, icons
// and labels sit in it (barLayout), and how each moves as the bar narrows.
//
// The app's own bar is its styles (app/(tabs)/_layout.tsx, which takes the
// numbers below). Apple's is measured off a screenshot of it (iOS 26, an
// iPhone 402 points wide, 2026-12-08), to a third of a point:
//  - 21 in from the screen's sides and 62 tall, so with its top edge where
//    the page's safe area puts it (83 up, hooks/useTabBar.ts) it ends 21
//    above the screen's foot;
//  - the highlight behind the open tab 98 wide and 53⅓ tall, in the bar's
//    middle, 4 in from the bar's end on the first and the last tab, the tabs
//    between spaced evenly (84⅔ apart there, so the highlights would overlap);
//  - an icon's middle 24 below the bar's top edge, a label's baseline 47⅓
//    below it.
// Other widths are taken to follow the same rule (the same insets and
// highlight, the tabs spread evenly between): only the one was measured.
//
// Plain numbers with no React Native in them, so
// scripts/verify-tab-bar-collapse.ts runs them. What the UI thread calls are
// worklets.

import { BAR_INSET_X, COLLAPSED_TAB_BTN, NAV_BAR_H } from "../constants/floatingBars";
import { TAB_ICON_SIZE } from "../constants/tabIcons";

// ─── The two bars ────────────────────────────────────────────────────────────

/** A tab's label in either bar, and the line the app's own bar sets it on. */
export const TAB_LABEL_SIZE = 10;
export const OWN_LABEL_LINE = 12;

/** The app's own bar: its highlight this far inside its tab on every side, and
 *  the gap between a tab's icon and its label. */
export const OWN_PILL_INSET = 4;
export const OWN_ICON_GAP = 4;

/** How far the top of a line of Nunito is above its baseline, per point of
 *  its size: the font's own ascent (1011 of 1000 in both weights). A label
 *  with no line height set starts that far above where its letters stand. */
const NUNITO_ASCENT = 1.011;

/** Apple's bar, as measured (above). */
const APPLE = {
  inset: 21,
  height: 62,
  pillW: 98,
  pillH: 160 / 3,
  pillInset: 4,
  iconMid: 24,
  labelBaseline: 142 / 3,
};

/** A bar, and where things sit in it. */
export type BarLayout = {
  /** Its size. */
  w: number;
  h: number;
  /** Its left edge in from the screen's, its bottom edge up from the screen's. */
  left: number;
  bottom: number;
  /** Each tab's middle, in from the bar's left edge, in the tabs' order. */
  tabs: number[];
  /** The highlight behind the open tab, on its tab's middle and the bar's. */
  pillW: number;
  pillH: number;
  /** An icon's middle, up from the bar's bottom edge. */
  iconUp: number;
  /** A label's top, down from the bar's top edge, and the line it's set on
   *  (the app's bar) or none (Apple's, the font's own). */
  labelTop: number;
  labelLine: number | undefined;
};

/** The bar that's drawn (Apple's, or the app's own) on a screen `screenW`
 *  wide, its top edge `top` up from the screen's foot, with `count` tabs. */
export function barLayout(apple: boolean, screenW: number, top: number, count: number): BarLayout {
  if (apple) {
    const w = screenW - APPLE.inset * 2;
    const first = APPLE.pillInset + APPLE.pillW / 2;
    const step = count > 1 ? (w - first * 2) / (count - 1) : 0;
    return {
      w,
      h: APPLE.height,
      left: APPLE.inset,
      bottom: top - APPLE.height,
      tabs: Array.from({ length: count }, (_, i) => (count > 1 ? first + step * i : w / 2)),
      pillW: APPLE.pillW,
      pillH: APPLE.pillH,
      iconUp: APPLE.height - APPLE.iconMid,
      labelTop: APPLE.labelBaseline - TAB_LABEL_SIZE * NUNITO_ASCENT,
      labelLine: undefined,
    };
  }
  // The app's own: equal tabs across it, each an icon over its label, the two
  // in the bar's middle.
  const w = screenW - BAR_INSET_X * 2;
  const slot = w / count;
  const iconTop = (NAV_BAR_H - (TAB_ICON_SIZE + OWN_ICON_GAP + OWN_LABEL_LINE)) / 2;
  return {
    w,
    h: NAV_BAR_H,
    left: BAR_INSET_X,
    bottom: top - NAV_BAR_H,
    tabs: Array.from({ length: count }, (_, i) => slot * (i + 0.5)),
    pillW: slot - OWN_PILL_INSET * 2,
    pillH: NAV_BAR_H - OWN_PILL_INSET * 2,
    iconUp: NAV_BAR_H - iconTop - TAB_ICON_SIZE / 2,
    labelTop: iconTop + TAB_ICON_SIZE + OWN_ICON_GAP,
    labelLine: OWN_LABEL_LINE,
  };
}

// ─── Narrowing ───────────────────────────────────────────────────────────────

/** How far the bar has narrowed, 0 the whole bar to 1 the button, with the
 *  bar `away` (tabBarCollapse: 0 there to 1 tucked away, on its spring). Not
 *  the spring itself: it moves less near the bar's end, so the copy starts
 *  out of the real bar's place gently, and is back at the bar's size while
 *  the spring is still settling, when the real bar can take over (barIsBack)
 *  and its tabs take taps again a tenth of a second sooner. */
export function narrowed(away: number): number {
  "worklet";
  const p = away < 0 ? 0 : away > 1 ? 1 : away;
  return p * Math.sqrt(p);
}

/** The copy is the bar's size again to within this much of the way (a point
 *  and a bit of its width), which is when the real bar takes its place back:
 *  near enough that the change isn't seen. */
export const BACK_AT = 0.004;

/** Whether the copy has grown back to the bar's size. */
export function barIsBack(away: number): boolean {
  "worklet";
  return narrowed(away) <= BACK_AT;
}

/** A length `n` of the way from the bar's to the button's. */
export function between(atBar: number, atButton: number, n: number): number {
  "worklet";
  return atBar + (atButton - atBar) * n;
}

/** The copy's box `n` of the way from the bar to the button: its size, and
 *  how far it is from the button's own place, where it's anchored by its
 *  left and bottom edges (dx to the right, dy down). */
export function morphBox(
  bar: { w: number; h: number; left: number; bottom: number },
  buttonBottom: number,
  n: number,
): { w: number; h: number; dx: number; dy: number } {
  "worklet";
  return {
    w: bar.w + (COLLAPSED_TAB_BTN - bar.w) * n,
    h: bar.h + (COLLAPSED_TAB_BTN - bar.h) * n,
    dx: (bar.left - BAR_INSET_X) * (1 - n),
    dy: (buttonBottom - bar.bottom) * (1 - n),
  };
}

/** How far something has moved towards the button's middle, `n` of the way
 *  there: `from` is its middle in from the bar's left edge (it moves left)
 *  or up from the bar's bottom edge (it moves down). Everything in the bar
 *  goes this way, so the tabs close up on the corner in their order as the
 *  bar narrows, none ever outside it, and the open tab's icon ends in the
 *  button's middle. */
export function towardsButton(from: number, n: number): number {
  "worklet";
  return (from - COLLAPSED_TAB_BTN / 2) * n;
}

/** What the button doesn't keep (the other tabs, every label, the highlight)
 *  is gone by this much of the way. */
export const FADED_BY = 0.4;

/** How much of it still shows, `n` of the way. */
export function fading(n: number): number {
  "worklet";
  const shown = 1 - n / FADED_BY;
  return shown < 0 ? 0 : shown;
}

/** The highlight closes to a circle this wide, inside the button, as it
 *  fades: it stays inside the bar's end all the way. */
export const BUTTON_PILL = COLLAPSED_TAB_BTN - 8;

// ─── A tap on the copy as it grows back ──────────────────────────────────────

/** The copy's tabs take a tap once it's this near the bar's size: they're
 *  half shown by then, and all but in their places. Before that a tap on it
 *  does nothing. */
export const TAPS_FROM = FADED_BY / 2;

/** The tab whose middle is nearest a point `fromLeft` in from the bar's
 *  left edge, the bar `n` of the way narrowed. */
export function tabNearest(tabs: readonly number[], fromLeft: number, n: number): number {
  let nearest = 0;
  let gap = Infinity;
  tabs.forEach((from, i) => {
    const off = Math.abs(from - towardsButton(from, n) - fromLeft);
    if (off < gap) {
      gap = off;
      nearest = i;
    }
  });
  return nearest;
}
