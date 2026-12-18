// The tab bar tucked away on a scroll (utils/tabBarCollapse.ts): a finger's
// scroll down a tab page tucks it away, only past its mark, and the page back
// at its top brings it back, never a scroll back up short of it, however far;
// the glide after a finger counts and a bounce past either end doesn't; a
// page's own scrolling never moves the bar, not even to its top (focus mode's
// › sits where the bar comes back, so a second tap on it would land on a tab),
// and a scroll down that begins there with the bar away doesn't flash it back;
// a pull down at the top and a tap on the status bar bring it back; the
// program builder's Summary button, on the same rules, is back on a scroll up
// too (backOnScrollUp); and the bar comes back by itself when the page changes
// and when the keyboard rises, and never goes while the keyboard is up or a
// screen is pushed over the tabs.
//
// And the bar narrowing into its button at the bottom left
// (utils/tabBarMorph.ts): the copy that narrows starts as the bar to the point
// (Apple's as measured off a screenshot, the app's own as its styles) and ends
// as the button, nothing in it ever outside it on the way, the open tab's icon
// ending in the button's middle; and a tap on it as it grows back finds the
// tab it's on.
//
// Run:  npx tsx scripts/verify-tab-bar-collapse.ts
// Exits non-zero if any assertion fails.

import {
  COLLAPSE_AFTER, EXPAND_AFTER, GLIDE_GAP_MS, TOP_REACH, tabBarCollapseStore, tabBarScrollRules, type ScrollPlace,
} from "../utils/tabBarCollapse";
import {
  BAR_INSET_X, BAR_STACK_GAP, COLLAPSED_BAR_DROP, COLLAPSED_ROW_END, COLLAPSED_ROW_MID, COLLAPSED_TAB_BTN, FOCUS_NAV_BTN, NAV_BAR_BOTTOM,
  NAV_BAR_H, NAV_BAR_TOP, REST_PILL_H, TAB_BAR_GAP, WORKOUT_PLUS_BTN, aboveRestOnTab, collapsedRowBottom, dropToCollapsedRow, restAboveCollapsedRow,
  tabBarClearance,
} from "../constants/floatingBars";
import { TAB_ICON_SIZE } from "../constants/tabIcons";
import {
  BACK_AT, BUTTON_PILL, FADED_BY, OWN_PILL_INSET, TAPS_FROM, barIsBack, barLayout, between, fading, morphBox, narrowed, tabNearest,
  towardsButton,
} from "../utils/tabBarMorph";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}
function ok(cond: boolean, label: string) {
  if (cond) passed += 1;
  else failures.push(`✗ ${label}`);
}

// A page 2000 tall in a view 800 tall: it scrolls from 0 to 1200.
const VIEW = 800;
const CONTENT = 2000;
const END = CONTENT - VIEW;
const at = (y: number, content = CONTENT): ScrollPlace => ({
  nativeEvent: { contentOffset: { y }, contentSize: { height: content }, layoutMeasurement: { height: VIEW } },
});

/** A tab's scroll view, its bar, and a clock the test moves. `backOnScrollUp`:
 *  the program builder's Summary button's rules, not the tab bar's. */
function page(enabled = true, backOnScrollUp = false) {
  let now = 1000;
  const changes: boolean[] = [];
  const store = tabBarCollapseStore(enabled, (collapsed) => changes.push(collapsed));
  const rules = tabBarScrollRules(store.set, { backOnScrollUp, now: () => now });
  const steps = (from: number, to: number, step: number, content: number) => {
    const dir = to > from ? 1 : -1;
    for (let y = from + dir * step; dir > 0 ? y < to : y > to; y += dir * step) { now += 16; rules.onScroll(at(y, content)); }
    now += 16;
    rules.onScroll(at(to, content));
  };
  return {
    store,
    rules,
    changes,
    away: () => store.isCollapsed(),
    wait: (ms = 1000) => { now += ms; },
    /** A finger's drag from `from` to `to`, a move every 16ms. */
    drag: (from: number, to: number, content = CONTENT) => {
      rules.onScrollBeginDrag(at(from, content));
      steps(from, to, 6, content);
      rules.onScrollEndDrag(at(to, content));
    },
    /** The glide after a finger lets go, to `to`, then its end. */
    glide: (from: number, to: number, content = CONTENT) => {
      steps(from, to, 10, content);
      rules.onMomentumScrollEnd(at(to, content));
    },
    /** The page scrolling itself: no finger, no glide. */
    self: (from: number, to: number, content = CONTENT) => steps(from, to, 20, content),
  };
}

// ─── A finger's scroll down past its mark, and back to the page's top ───────
{
  const p = page();
  p.store.pageChanged(true);
  p.drag(100, 100 + COLLAPSE_AFTER - 6);
  ok(!p.away(), "down: short of the mark, the bar stays");
  p.wait();
  p.drag(118, 118 + COLLAPSE_AFTER + 6);
  ok(p.away(), "down: past the mark, the bar goes");
  p.glide(148, 900);
  ok(p.away(), "down: still away through the glide after");
  p.wait();
  p.drag(900, 900 - EXPAND_AFTER - 6);
  ok(p.away(), "up: a scroll back up leaves it away");
  p.glide(870, 300);
  ok(p.away(), "up: however far, short of the top");
  p.wait();
  p.drag(300, 360);
  p.wait();
  p.drag(360, 200);
  ok(p.away(), "down again and up again, well down the page: away throughout");
  p.wait();
  p.drag(200, TOP_REACH + 6);
  ok(p.away(), "up: to a few points short of the top's reach, still away");
  p.wait();
  p.drag(TOP_REACH + 6, TOP_REACH);
  ok(!p.away(), "up: within reach of the top, the bar's back");
  eq(p.changes, [true, false], "each change is heard once, however long the scroll goes on");
  // And from there it goes again as from anywhere: the top's reach is well
  // short of the mark.
  ok(TOP_REACH < COLLAPSE_AFTER, "the top's reach is short of the way down that tucks the bar away");
  p.wait();
  p.drag(TOP_REACH, TOP_REACH + COLLAPSE_AFTER - 6);
  ok(!p.away(), "down from the top's reach: short of the mark, the bar stays");
  p.wait();
  p.drag(TOP_REACH + COLLAPSE_AFTER - 6, TOP_REACH + COLLAPSE_AFTER * 2);
  ok(p.away(), "and past it, the bar goes");
}
{
  // One drag down and back: the count starts again where it turns round.
  const p = page();
  p.store.pageChanged(true);
  p.rules.onScrollBeginDrag(at(300));
  for (const y of [306, 312, 318, 312, 306, 300]) { p.wait(16); p.rules.onScroll(at(y)); }
  p.rules.onScrollEndDrag(at(300));
  ok(!p.away(), "nudged 18 down and 18 back in one drag: the bar stays");
  p.wait();
  p.rules.onScrollBeginDrag(at(300));
  for (const y of [320, 314, 334]) { p.wait(16); p.rules.onScroll(at(y)); }
  ok(!p.away(), "20 down, 6 back, 20 down in one drag: counted from the turn, the bar stays");
  for (const y of [340, 350]) { p.wait(16); p.rules.onScroll(at(y)); }
  ok(p.away(), "and on past the mark from the turn: the bar goes");
  for (const y of [332, 316, 310, 200, 60]) { p.wait(16); p.rules.onScroll(at(y)); }
  ok(p.away(), "turned round in the same drag, a long way back up: still away");
  eq(p.changes, [true], "nothing else heard");
}
// The program builder's Summary button (app/new-program.tsx), on the same
// rules with `backOnScrollUp`: whole again on a scroll back up past its mark.
{
  const p = page(true, true);
  p.store.pageChanged(true);
  p.drag(100, 100 + COLLAPSE_AFTER + 6);
  ok(p.away(), "(set up) the Summary small");
  p.glide(130, 400);
  p.wait();
  p.drag(400, 400 - EXPAND_AFTER + 6);
  ok(p.away(), "the Summary, up: short of the mark, still small");
  p.wait();
  p.drag(382, 382 - EXPAND_AFTER - 6);
  ok(!p.away(), "the Summary, up: past the mark, whole again");
  eq(p.changes, [true, false], "the Summary: each change is heard once");
  p.wait();
  p.rules.onScrollBeginDrag(at(300));
  for (const y of [310, 320, 330, 340]) { p.wait(16); p.rules.onScroll(at(y)); }
  ok(p.away(), "(set up) small again");
  for (const y of [332, 324, 316]) { p.wait(16); p.rules.onScroll(at(y)); }
  ok(p.away(), "the Summary: turned round in the same drag, 24 back, still small at the mark itself");
  p.wait(16);
  p.rules.onScroll(at(310));
  ok(!p.away(), "the Summary: and whole once past it, the finger still down");
}
{
  // A slow flick: little under the finger, the rest in the glide.
  const p = page();
  p.store.pageChanged(true);
  p.drag(200, 212);
  ok(!p.away(), "a short drag: the bar stays");
  p.glide(212, 500);
  ok(p.away(), "its glide carries on past the mark: the bar goes");
}

// ─── The page's own scrolling ────────────────────────────────────────────────
{
  const p = page();
  p.store.pageChanged(true);
  p.self(350, 900);
  ok(!p.away(), "the page's own scroll down: the bar stays");
  p.drag(900, 960);
  p.wait();
  ok(p.away(), "(set up) away");
  p.self(960, 400);
  ok(p.away(), "the page's own scroll up: still away");
  p.self(400, 0);
  ok(p.away(), "the page's own scroll to its top (focus mode's ›): still away");
  eq(p.changes, [true], "nothing else heard");
}
{
  // Let go without a glide (no end of one ever comes), then the page scrolls
  // itself: within the wait it still reads as the finger's, past it it doesn't.
  const p = page();
  p.store.pageChanged(true);
  p.drag(300, 310);
  p.wait(GLIDE_GAP_MS + 1);
  p.self(310, 700);
  ok(!p.away(), "its own scroll after a finger let go and it stopped: the bar stays");
  p.wait();
  p.drag(700, 706);
  p.wait(16);
  p.self(706, 900);
  ok(p.away(), "moving on within the wait is the glide: the bar goes");
}

// ─── The ends ────────────────────────────────────────────────────────────────
{
  const p = page();
  p.store.pageChanged(true);
  p.drag(END - 100, END);
  ok(p.away(), "(set up) away at the end");
  p.wait();
  p.rules.onScrollBeginDrag(at(END));
  for (const y of [END + 15, END + 40, END + 60]) { p.wait(16); p.rules.onScroll(at(y)); }
  p.rules.onScrollEndDrag(at(END + 60));
  for (const y of [END + 40, END + 15, END]) { p.wait(16); p.rules.onScroll(at(y)); }
  p.rules.onMomentumScrollEnd(at(END));
  ok(p.away(), "pulled past the end and sprung back: no scroll up, still away");
  p.wait();

  p.self(END, 0);
  ok(p.away(), "(set up) at the top, away");
  p.rules.onScrollBeginDrag(at(0));
  p.wait(16);
  p.rules.onScroll(at(-20));
  ok(!p.away(), "a pull down at the top: the bar's back");
  p.rules.onScrollEndDrag(at(-20));
  for (const y of [-8, 0]) { p.wait(16); p.rules.onScroll(at(y)); }
  p.rules.onMomentumScrollEnd(at(0));
  ok(!p.away(), "and stays as it springs back");
}
{
  const p = page();
  p.store.pageChanged(true);
  p.drag(0, 60);
  ok(p.away(), "(set up) away");
  p.wait();
  p.self(60, 30);
  ok(p.away(), "(set up) near the top, away");
  p.rules.onScrollBeginDrag(at(30));
  p.wait(16);
  p.rules.onScroll(at(26));
  p.rules.onScrollEndDrag(at(26));
  ok(p.away(), "a flick up of 4: still away under the finger");
  p.glide(26, 0);
  ok(!p.away(), "its glide reaches the top: the bar's back");
}
{
  // A glide that comes to rest a few points short of the top is at it.
  const p = page();
  p.store.pageChanged(true);
  p.drag(0, 200);
  ok(p.away(), "(set up) away");
  p.glide(200, 400);
  p.wait();
  p.drag(400, 380);
  p.glide(380, TOP_REACH - 3);
  ok(!p.away(), "a glide up that rests a few points short of the top: the bar's back");
}
{
  // At its top with the bar still away (the page took itself there, focus
  // mode's ›): a scroll down from there is on its way to tucking the bar
  // away, so the bar isn't brought back for its first few points.
  const p = page();
  p.store.pageChanged(true);
  p.drag(100, 200);
  p.wait();
  p.self(200, 0);
  ok(p.away(), "(set up) at the top, away");
  p.drag(0, 60);
  ok(p.away(), "a scroll down from the top: still away");
  eq(p.changes, [true], "and the bar never flashed back on the way");
  // Turned back to the top in the same drag, it's back.
  p.wait();
  p.rules.onScrollBeginDrag(at(60));
  for (const y of [40, 20, TOP_REACH - 2]) { p.wait(16); p.rules.onScroll(at(y)); }
  ok(!p.away(), "and scrolled back up to the top: the bar's back");
}
{
  const p = page();
  p.store.pageChanged(true);
  p.drag(200, 300);
  ok(p.away(), "(set up) away");
  p.wait();
  p.rules.onScrollToTop(at(0));
  ok(!p.away(), "a tap on the status bar: the bar's back");
}
{
  // A page with less to scroll than the mark never tucks the bar away.
  const p = page();
  p.store.pageChanged(true);
  const short = VIEW + COLLAPSE_AFTER - 4;
  p.rules.onScrollBeginDrag(at(0, short));
  for (const y of [8, 16, 20, 40, 70]) { p.wait(16); p.rules.onScroll(at(y, short)); }
  p.rules.onScrollEndDrag(at(70, short));
  ok(!p.away(), "a page that scrolls 20: the bar stays, however far it's pulled");
  // And one that doesn't scroll at all.
  p.wait();
  p.rules.onScrollBeginDrag(at(0, VIEW - 100));
  for (const y of [10, 30, 60]) { p.wait(16); p.rules.onScroll(at(y, VIEW - 100)); }
  ok(!p.away(), "a page shorter than the screen: the bar stays");
}

// ─── What brings it back, and when it can't go ───────────────────────────────
{
  const p = page();
  p.drag(100, 200);
  ok(!p.away(), "before the tabs say one is open: the bar stays");
  p.wait();
  p.store.pageChanged(true);
  p.drag(200, 300);
  ok(p.away(), "(set up) away");
  p.wait();

  p.store.keyboardMoved(true);
  ok(!p.away(), "the keyboard rises: the bar's back");
  p.drag(300, 400);
  ok(!p.away(), "a scroll down with the keyboard up: the bar stays");
  p.store.keyboardMoved(false);
  ok(!p.away(), "the keyboard goes: nothing moves by itself");
  p.wait();
  p.drag(400, 500);
  ok(p.away(), "then a scroll down: the bar goes");
  p.wait();

  p.store.pageChanged(false);
  ok(!p.away(), "a screen pushed over the tabs: the bar's back");
  p.drag(500, 600);
  ok(!p.away(), "the tab under it scrolling on: the bar stays");
  p.store.pageChanged(true);
  ok(!p.away(), "back on the tab: still there");
  p.wait();
  p.drag(600, 700);
  ok(p.away(), "(set up) away");
  p.store.pageChanged(true);
  ok(!p.away(), "another tab opened: the bar's back");

  p.wait();
  p.drag(700, 800);
  p.store.set(false);
  ok(!p.away(), "a tap on the button: the bar's back");
  eq(p.changes, [true, false, true, false, true, false, true, false], "each change heard once");
}
{
  const p = page(false);
  p.store.pageChanged(true);
  p.drag(100, 400);
  ok(!p.away(), "switched off: the bar never goes");
  eq(p.changes, [], "and nothing is heard");
}

// ─── Where things sit with the bar away (constants/floatingBars.ts) ──────────
{
  // The bar's top edge: the app's own, and Apple's on a Face ID iPhone.
  for (const top of [NAV_BAR_TOP, 83]) {
    const mid = top - COLLAPSED_ROW_MID;
    eq(collapsedRowBottom(top, COLLAPSED_TAB_BTN) + COLLAPSED_TAB_BTN / 2, mid, `top ${top}: the button is centred on the row`);
    // List mode's + (WORKOUT_PLUS_BTN, 8 above the bar) and focus mode's ‹ ›
    // (FOCUS_NAV_BTN, in the lowest bar's place) come down to the same row.
    // The + is the round button's size (user request, 2026-12-08), so in the
    // row the two stand level, top and foot.
    const plus = WORKOUT_PLUS_BTN;
    const plusFoot = top + 8 - dropToCollapsedRow(8, plus);
    eq(plusFoot + plus / 2, mid, `top ${top}: the + comes down onto the row`);
    eq(
      [plusFoot, plusFoot + plus],
      [collapsedRowBottom(top, COLLAPSED_TAB_BTN), collapsedRowBottom(top, COLLAPSED_TAB_BTN) + COLLAPSED_TAB_BTN],
      `top ${top}: the + stands level with the tab's button, top and foot`,
    );
    eq(tabBarClearance(top) - dropToCollapsedRow(TAB_BAR_GAP, FOCUS_NAV_BTN) + FOCUS_NAV_BTN / 2, mid, `top ${top}: ‹ › come down onto the row`);
    // The lowest bar ends BAR_STACK_GAP above the row's tallest buttons, so
    // above all of them.
    const barBottom = tabBarClearance(top) - COLLAPSED_BAR_DROP;
    eq(barBottom - (mid + FOCUS_NAV_BTN / 2), BAR_STACK_GAP, `top ${top}: a rest sits a gap above ‹ ›`);
    ok(barBottom > mid + COLLAPSED_TAB_BTN / 2 && barBottom > mid + plus / 2, `top ${top}: and above the button and the +`);
    // The +'s menu opens upward from it (app/(tabs)/workout.tsx). A rest is
    // then right over the +, so the menu rises to stand on the rest's top
    // edge instead (restAboveCollapsedRow), and all the way between the bar
    // tucked away (1) and back (0, the + on the rest pill) stays above it.
    eq(mid + plus / 2 + restAboveCollapsedRow(plus), barBottom + REST_PILL_H, `top ${top}: the +'s menu rises to the top of a rest over the row`);
    for (const away of [0, 0.25, 0.5, 0.75, 1]) {
      const lift = aboveRestOnTab(top) - (top + 8);
      const plusTop = top + 8 + plus + lift * (1 - away) - dropToCollapsedRow(8, plus) * away;
      const menuFoot = plusTop + restAboveCollapsedRow(plus) * away;
      const restTop = tabBarClearance(top) - COLLAPSED_BAR_DROP * away + REST_PILL_H;
      ok(menuFoot >= restTop, `top ${top}, bar ${away} away: the +'s menu is never under a rest`);
    }
    ok(collapsedRowBottom(top, FOCUS_NAV_BTN) > 0, `top ${top}: the tallest buttons stay on the screen`);
  }
  eq(NAV_BAR_TOP - COLLAPSED_ROW_MID, NAV_BAR_BOTTOM + NAV_BAR_H / 2, "the row's middle is the middle of the app's bar");
  ok(COLLAPSED_BAR_DROP > 0, "the lowest bar comes down, never up");
  ok(COLLAPSED_ROW_END > COLLAPSED_TAB_BTN, "‹ and Complete Workout start a gap clear of the button");
  // The row's two ends: the tab's button at its left, the Workout page's own
  // buttons at its right (app/(tabs)/workout.tsx: list mode's +, the tab
  // button's size; focus mode's ‹ ›, FOCUS_NAV_BTN each with 16 between), each
  // BAR_INSET_X in. On the narrowest phone they're still that gap apart and
  // more.
  eq(WORKOUT_PLUS_BTN, COLLAPSED_TAB_BTN, "the Workout page's + is the size of the button the tab bar leaves");
  const NARROW = 320;
  const gap = COLLAPSED_ROW_END - COLLAPSED_TAB_BTN;
  const buttonEnds = BAR_INSET_X + COLLAPSED_TAB_BTN;
  ok(NARROW - BAR_INSET_X - WORKOUT_PLUS_BTN - buttonEnds > gap, "320 wide: the + sits clear of the tab's button");
  ok(NARROW - BAR_INSET_X - (FOCUS_NAV_BTN * 2 + 16) - buttonEnds > gap, "320 wide: and so do ‹ ›");
}

// ─── The bar narrowing into its button (utils/tabBarMorph.ts) ────────────────
const near = (a: number, b: number, by = 0.01) => Math.abs(a - b) <= by;
{
  // Apple's bar as measured: a screenshot of it on an iPhone 402 points wide
  // (874 tall), its top edge 83 up. Each number here is one read off the
  // picture, in points from the screen's left edge or its foot.
  const SCREEN = 402;
  const bar = barLayout(true, SCREEN, 83, 4);
  eq([bar.w, bar.h, bar.left, bar.bottom], [360, 62, 21, 21], "Apple's bar: 21 in from the sides and the foot, 62 tall");
  eq(SCREEN - bar.left - bar.w, bar.left, "Apple's bar: as far in from the right as from the left");
  const middles = bar.tabs.map(from => bar.left + from);
  [74, 158.67, 243.33, 328].forEach((x, i) => ok(near(middles[i], x), `Apple's bar: tab ${i + 1}'s middle is ${x} from the left`));
  ok(near(bar.pillW, 98) && near(bar.pillH, 53.33), "Apple's bar: the highlight is 98 by 53⅓");
  ok(near(bar.tabs[0] - bar.pillW / 2, 4), "Apple's bar: the first tab's highlight is 4 in from the bar's end");
  ok(near(bar.w - bar.tabs[3] - bar.pillW / 2, 4), "Apple's bar: and the last tab's, from the other");
  ok(near(bar.bottom + bar.iconUp, 59), "Apple's bar: an icon's middle is 59 above the screen's foot");
  // A label's letters stand 47⅓ below the bar's top edge: its line starts the
  // font's ascent (10.11 at its size) above that.
  ok(near(bar.labelTop + 10.11, 47.33), "Apple's bar: a label's baseline is 47⅓ below the bar's top");
  eq(bar.labelLine, undefined, "Apple's bar: a label is set on the font's own line");
}
{
  // The app's own bar as its styles draw it (app/(tabs)/_layout.tsx).
  const SCREEN = 402;
  const bar = barLayout(false, SCREEN, NAV_BAR_TOP, 4);
  eq([bar.w, bar.h, bar.left, bar.bottom], [SCREEN - 40, NAV_BAR_H, 20, NAV_BAR_BOTTOM], "the app's bar: where its wrapper puts it");
  const slot = bar.w / 4;
  bar.tabs.forEach((from, i) => ok(near(from, slot * (i + 0.5)), `the app's bar: tab ${i + 1} is the middle of its quarter`));
  ok(near(bar.pillW, slot - OWN_PILL_INSET * 2) && near(bar.pillH, NAV_BAR_H - OWN_PILL_INSET * 2), "the app's bar: the highlight is its tab less the inset");
  // An icon (24) over a label's line (12), 4 between, in the bar's middle.
  ok(near(bar.h - bar.iconUp, 12 + TAB_ICON_SIZE / 2), "the app's bar: an icon's middle is 24 below the bar's top");
  eq([bar.labelTop, bar.labelLine], [40, 12], "the app's bar: a label's line starts 40 below it");
}
{
  eq([narrowed(0), narrowed(1), narrowed(-0.2), narrowed(1.3)], [0, 1, 0, 1], "narrowing: none with the bar there, all with it away, never past either");
  let rising = true;
  for (let p = 0.01; p <= 1; p += 0.01) if (narrowed(p) <= narrowed(p - 0.01)) rising = false;
  ok(rising, "narrowing: more the further away, all the way");
  ok(narrowed(0.1) < 0.1 && narrowed(0.9) < 0.9, "narrowing: behind the spring, so gentle out of the bar's place and early back to it");
  ok(barIsBack(0) && barIsBack(0.02) && !barIsBack(0.05) && !barIsBack(1), "the bar takes over only once the copy is its size again");
  eq([fading(0), fading(FADED_BY), fading(1)], [1, 0, 0], "what the button doesn't keep is whole at the bar and gone by FADED_BY");
  ok(near(fading(TAPS_FROM), 0.5), "the copy's tabs take taps from half shown");
}
// Either bar, on a small and a large phone, top edge where each has it.
for (const [apple, screen, top] of [[true, 402, 83], [true, 375, 83], [true, 440, 83], [false, 402, NAV_BAR_TOP], [false, 360, NAV_BAR_TOP]] as const) {
  const who = `${apple ? "Apple's" : "the app's"} bar, ${screen} wide`;
  const bar = barLayout(apple, screen, top, 4);
  const buttonBottom = collapsedRowBottom(top, COLLAPSED_TAB_BTN);

  // Anchored at the button's place by its left and bottom edges: where its
  // edges are on the screen.
  const edges = (n: number) => {
    const box = morphBox(bar, buttonBottom, n);
    const left = BAR_INSET_X + box.dx;
    const bottom = buttonBottom - box.dy;
    return { left, right: screen - left - box.w, bottom, top: bottom + box.h, w: box.w, h: box.h };
  };
  const whole = edges(0);
  ok(
    near(whole.left, bar.left) && near(whole.right, bar.left) && near(whole.bottom, bar.bottom) && near(whole.top, top),
    `${who}: the copy starts as the bar, edge for edge`,
  );
  const button = edges(1);
  ok(
    near(button.w, COLLAPSED_TAB_BTN) && near(button.h, COLLAPSED_TAB_BTN) && near(button.left, BAR_INSET_X) && near(button.bottom, buttonBottom),
    `${who}: and ends as the button, in its place at the bottom left`,
  );
  // Its left edge never leaves the bar's side of the screen, and its right
  // edge only ever comes in: it closes up on the left corner.
  let closing = true;
  for (let step = 1; step <= 100; step++) {
    const now = edges(step / 100);
    const before = edges((step - 1) / 100);
    if (now.right < before.right - 0.001 || Math.abs(now.left - before.left) > 0.02) closing = false;
  }
  ok(closing, `${who}: it narrows from its right end, its left end staying put`);
  ok(near(BACK_AT * (bar.w - COLLAPSED_TAB_BTN), 1.3, 0.4), `${who}: the bar takes over with the copy a point or so short of its width`);

  let inside = true;
  let ordered = true;
  let pillInside = true;
  for (let step = 0; step <= 100; step++) {
    const n = step / 100;
    const box = morphBox(bar, buttonBottom, n);
    const at = bar.tabs.map(from => from - towardsButton(from, n));
    const iconUp = bar.iconUp - towardsButton(bar.iconUp, n);
    at.forEach((fromLeft, i) => {
      // An icon whole inside the box, side to side and top to bottom.
      if (fromLeft < TAB_ICON_SIZE / 2 - 0.01 || fromLeft > box.w - TAB_ICON_SIZE / 2 + 0.01) inside = false;
      if (iconUp < TAB_ICON_SIZE / 2 - 0.01 || iconUp > box.h - TAB_ICON_SIZE / 2 + 0.01) inside = false;
      if (i > 0 && fromLeft < at[i - 1] - 0.01) ordered = false;
      // The highlight behind it, were it the open tab: inside the bar's ends
      // and its top and bottom, by about its inset, all the way.
      const halfW = (bar.pillW * between(1, BUTTON_PILL / bar.pillW, n)) / 2;
      const halfH = (bar.pillH * between(1, BUTTON_PILL / bar.pillH, n)) / 2;
      const midUp = bar.h / 2 - towardsButton(bar.h / 2, n);
      if (fromLeft - halfW < 3.9 || box.w - fromLeft - halfW < 3.9) pillInside = false;
      if (midUp - halfH < 3.9 || box.h - midUp - halfH < 3.9) pillInside = false;
    });
  }
  ok(inside, `${who}: every icon stays inside the bar as it narrows`);
  ok(ordered, `${who}: the tabs keep their order`);
  ok(pillInside, `${who}: the highlight stays inside the bar's ends, whichever tab is open`);
  bar.tabs.forEach((from, i) => {
    ok(
      near(from - towardsButton(from, 1), COLLAPSED_TAB_BTN / 2) && near(bar.iconUp - towardsButton(bar.iconUp, 1), COLLAPSED_TAB_BTN / 2),
      `${who}: tab ${i + 1}'s icon ends in the button's middle`,
    );
  });

  // A tap on the copy as it grows back.
  bar.tabs.forEach((from, i) => {
    eq(tabNearest(bar.tabs, from, 0), i, `${who}: a tap on tab ${i + 1} at the bar's size finds it`);
    eq(tabNearest(bar.tabs, from - towardsButton(from, TAPS_FROM), TAPS_FROM), i, `${who}: and where it is when taps start to count`);
  });
  eq(tabNearest(bar.tabs, 2, 0), 0, `${who}: a tap at the bar's left end is the first tab`);
  eq(tabNearest(bar.tabs, bar.w - 2, 0), 3, `${who}: and at its right end the last`);
}

// ─── The copy takes no press effect ──────────────────────────────────────────
// (user report, 2026-12-08: opened by a tap, the bar grew to under its size
// and then jumped out to it when the real bar took its place. iOS swells a
// glass button under a finger and eases that off after it lifts, a scale of
// its own that was still on the copy as it reached the bar's size; the solid
// button's bounce is the same below iOS 26. A scale on a phone can't be read
// here, so what's checked is that the copy asks for no press effect, and that
// the button gives a `still` one none on either surface. A button that fills
// its box stays out of BounceButton too, which drew it 0 high.)
/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
const { readFileSync } = require("node:fs") as { readFileSync(file: string, enc: "utf8"): string };
const nodePath = require("node:path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */
declare const __dirname: string;
{
  const read = (file: string) => readFileSync(nodePath.join(__dirname, "..", file), "utf8");
  const standIn = read("components/TabBarStandIn.tsx");
  const from = standIn.indexOf("<GlassButton");
  const button = standIn.slice(from, standIn.indexOf("accessibilityLabel=", from));
  ok(from >= 0 && /^\s*still\s*$/m.test(button), "the copy's button is `still`: no press effect as it changes size");
  const glassButton = read("components/GlassButton.tsx");
  // The green button's surface and every other's, on glass and off it.
  const presses = [...glassButton.matchAll(/\sinteractive=\{([^}]*)\}/g)].map(m => m[1]).filter(when => when !== "false" && when !== "interactive");
  ok(presses.length === 2 && presses.every(when => when.endsWith("&& !still")), "a `still` button's glass isn't interactive, so iOS never swells it");
  ok(glassButton.includes("const glass = GLASS && !(brand && flat);") && glassButton.includes("if (!glass && !fill && !still)"), "a `still` or filling button isn't a BounceButton below iOS 26: no bounce, and its own size");
}

// ─── The rest day's + is a view of its own ───────────────────────────────────
// (user report, 2026-12-17: a workout turned into a rest day had no +. It has
// the place in its page the keyboard's tools have in the workout's, so React
// handed it their view, and Reanimated leaves on a view what its last animated
// style set: see-through, with the keyboard down. A key on each keeps them
// two views.)
{
  const workout = readFileSync(nodePath.join(__dirname, "..", "app/(tabs)/workout.tsx"), "utf8");
  /** The key on the animated view that takes `style` last, for each there is. */
  const keysOn = (style: string) => workout.split("<Reanimated.View").slice(1)
    .filter(view => view.slice(0, view.indexOf("]}")).endsWith(`, ${style}`))
    .map(view => /^\s*key="([^"]+)"/.exec(view)?.[1] ?? null);
  const tools = keysOn("kbToolsStyle");
  const pluses = keysOn("clusterStyle");
  ok(tools.length === 1 && tools[0] !== null, "the keyboard's tools have a key, so their view is never handed on");
  ok(pluses.length === 2 && pluses.filter(key => key !== null).length === 1 && !pluses.includes(tools[0] ?? ""), "the rest day's + has a key of its own, so it's never drawn in their view");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\nverify-tab-bar-collapse: ${failures.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`verify-tab-bar-collapse: all ${passed} checks passed`);
