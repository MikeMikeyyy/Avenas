// utils/tabBarCollapse.ts
//
// When the tab bar is tucked away and when it comes back (the test of
// 2026-12-07; hooks/useTabBarCollapse.ts holds the one state and moves the
// bar). Plain rules with no React Native in them, so
// scripts/verify-tab-bar-collapse.ts runs them.

/** How far a finger's scroll goes down before the bar follows it. Short of
 *  it, a page nudged up and down leaves the bar alone. */
export const COLLAPSE_AFTER = 24;

/** How far back up a finger's scroll goes before what it tucked away returns,
 *  where a scroll back up returns it at all (`backOnScrollUp`: the program
 *  builder's Summary button). Never the tab bar, which waits for the page's
 *  top. */
export const EXPAND_AFTER = 24;

/** How near its top a page counts as back at it. A scroll that comes to rest
 *  a few points short of the top looks like the top, so it is one. Well under
 *  COLLAPSE_AFTER, so a page at its top can still tuck the bar away. */
export const TOP_REACH = 8;

/** The longest wait between two moves of the glide after a finger lets go.
 *  Past it the page had stopped, and what moves it next isn't the finger's. */
export const GLIDE_GAP_MS = 250;

// ─── Whether it's away ───────────────────────────────────────────────────────

export type TabBarCollapseStore = {
  isCollapsed: () => boolean;
  /** Tucks the bar away or brings it back. It goes only on a tab page with
   *  the keyboard down; it always comes back. */
  set: (next: boolean) => void;
  /** The page changed: whether a tab is the one open now. The bar's back. */
  pageChanged: (onTab: boolean) => void;
  /** The keyboard rose or went. Rising, the bar's back. */
  keyboardMoved: (up: boolean) => void;
};

/**
 * The bar's state: away or there. It never goes while the keyboard is up or a
 * screen is pushed over the tabs, since everything placed above an open
 * keyboard, and every bar on a pushed screen, is placed from where things
 * stand with the bar there; and it comes back by itself when the page changes
 * and when the keyboard rises. `enabled` false, it never goes at all.
 * `onChange` hears each change, once.
 */
export function tabBarCollapseStore(enabled: boolean, onChange: (collapsed: boolean) => void): TabBarCollapseStore {
  let collapsed = false;
  let tabOpen = false;
  let keyboardUp = false;
  const set = (next: boolean) => {
    if (next === collapsed) return;
    if (next && (!enabled || !tabOpen || keyboardUp)) return;
    collapsed = next;
    onChange(next);
  };
  return {
    isCollapsed: () => collapsed,
    set,
    pageChanged: (onTab) => {
      tabOpen = onTab;
      set(false);
    },
    keyboardMoved: (up) => {
      keyboardUp = up;
      if (up) set(false);
    },
  };
}

// ─── A tab page's scrolling ──────────────────────────────────────────────────

/** What's read of a scroll event (React Native's has it). */
export type ScrollPlace = {
  nativeEvent: {
    contentOffset: { y: number };
    contentSize: { height: number };
    layoutMeasurement: { height: number };
  };
};

/** A scroll view's handlers, each taking its event. */
export type TabBarScrollRules = {
  onScroll: (e: ScrollPlace) => void;
  onScrollBeginDrag: (e: ScrollPlace) => void;
  onScrollEndDrag: (e: ScrollPlace) => void;
  onMomentumScrollEnd: (e: ScrollPlace) => void;
  onScrollToTop: (e: ScrollPlace) => void;
};

/** How far down a page is, held to what it can scroll: past either end is a
 *  bounce, which goes back by itself and is no scroll up or down. */
function placeOf(e: ScrollPlace): number {
  const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
  const end = Math.max(0, contentSize.height - layoutMeasurement.height);
  return Math.min(Math.max(contentOffset.y, 0), end);
}

/** How one scroll view's rules are set. */
export type TabBarScrollOptions = {
  /** A scroll back up brings it back too, once past EXPAND_AFTER. The tab
   *  bar's is false. The program builder's Summary button's is true: it has
   *  no tap that brings it back, since a tap on it opens the summary. */
  backOnScrollUp?: boolean;
  /** The clock, for the verify script. */
  now?: () => number;
};

/**
 * One scroll view's rules: a scroll down tucks the bar away (`setCollapsed`),
 * and the page back at its top brings it back.
 *
 * A scroll back up doesn't (user request, 2026-12-08: "every time I scroll up
 * even a little bit, it shows the whole thing again and then when i scroll
 * down it hides again"; it was back after EXPAND_AFTER up): the bar comes
 * back only at the page's top, or by a tap on the button it left
 * (components/TabBarStandIn.tsx), as Apple's own bar is brought back.
 *
 * Only a finger's scroll moves the bar, and the glide after it lets go. A page
 * scrolls itself too (the Workout page to the set that's next, to a field as
 * the keyboard rises, back to its top for focus mode's next exercise), and
 * that isn't someone looking up or down the page. Focus mode's › is why even
 * reaching the top that way doesn't count: it sits where the bar comes back,
 * so a second tap on it would land on a tab.
 *
 * The program builder's Summary button goes small and comes back by the same
 * rules, with a setter of its own (app/new-program.tsx) and `backOnScrollUp`:
 * one scroll down a page means the same thing wherever it tucks something
 * away, and the Summary is whole again on a scroll back up as it was.
 */
export function tabBarScrollRules(
  setCollapsed: (next: boolean) => void,
  { backOnScrollUp = false, now = Date.now }: TabBarScrollOptions = {},
): TabBarScrollRules {
  let held = false;
  /** When the glide last moved, 0 once it's over. */
  let glideAt = 0;
  let lastY = 0;
  /** How far the scroll has gone since it last turned round, down positive. */
  let travel = 0;
  return {
    onScrollBeginDrag: (e) => {
      held = true;
      glideAt = 0;
      lastY = placeOf(e);
      travel = 0;
    },
    onScrollEndDrag: () => {
      held = false;
      glideAt = now();
    },
    onMomentumScrollEnd: () => {
      glideAt = 0;
    },
    // A tap on the status bar, which takes the page to its top.
    onScrollToTop: () => {
      setCollapsed(false);
    },
    onScroll: (e) => {
      if (!held) {
        const at = now();
        if (glideAt === 0 || at - glideAt > GLIDE_GAP_MS) {
          glideAt = 0;
          return;
        }
        glideAt = at;
      }
      const y = placeOf(e);
      const moved = y - lastY;
      lastY = y;
      // Turned round: count again from here.
      if (moved !== 0) travel = (moved > 0) === (travel > 0) ? travel + moved : moved;
      // Scrolled back up to its top, or pulled down past it, a page shows the
      // whole bar. Only on the way up: a scroll down that begins there is on
      // its way to tucking the bar away, and a bar brought back for its first
      // few points would flash (the Workout page takes itself to its top for
      // focus mode's next exercise, the bar still away).
      if (e.nativeEvent.contentOffset.y <= 0 || (moved < 0 && y <= TOP_REACH)) {
        setCollapsed(false);
        return;
      }
      if (moved === 0) return;
      if (travel > COLLAPSE_AFTER) setCollapsed(true);
      else if (backOnScrollUp && travel < -EXPAND_AFTER) setCollapsed(false);
    },
  };
}
