// components/tour/AppTour.tsx
//
// The app tour (user request, 2026-12-11: "a full app tutorial when you first
// enter the home page", different for a trainer and a gym user; the draft
// canvas approved the same day). A glass pop-up over the real pages, straight
// into its first step (user request, 2026-12-12): it goes from page to page,
// dimming each one, lighting one thing on it and saying what it's for, with
// something to try now and then, and ends on what to do next.
//
// Drawn over the whole app, the tab bar and the workout bar included, by
// components/tour/AppTourHost.tsx in app/_layout.tsx: never a Modal, so the
// pages can be gone between under it and stay live, and nothing under it takes
// a tap. Its steps and words are constants/appTour.ts's, the rules
// utils/appTour.ts's.
//
// A page is opened as a step asks for it (goTo), its own button in the tab bar
// ringed for as long as it's the one the steps are about (user request,
// 2026-12-12). What a step lights on the page is found once the page is there
// (useTourLight). Till then the pop-up stays where it was, and what it lit is
// let go of if it was on another page. A step whose thing isn't on the page
// (no + on a rest day) has the tab's button alone.
//
// Practice is the tour's own state and is never saved (TourPractice).

import { useEffect, useState } from "react";
import { AccessibilityInfo, BackHandler, Keyboard, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Reanimated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useRouter, useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Celebration, { useCelebrationClock } from "../celebrations/Celebration";
import GlassMenu, { type MenuOption } from "../GlassMenu";
import { TOUR_FOOTER_H, TourDone, TourFooter, TourStep } from "./TourCards";
import TourPane, { type PanePlace } from "./TourPane";
import TourSpotlight from "./TourSpotlight";
import { useTourLight } from "./useTourLight";
import {
  TOUR_CHAPTERS, TOUR_DONE_TITLE, TOUR_MARK_SHAPES, TOUR_PLACES, TOUR_PLUS_MENU, TOUR_STEPS, type TourTab,
} from "../../constants/appTour";
import { TOUR_ORBS, iconGradient } from "../../constants/theme";
import { useAccountType } from "../../contexts/AccountTypeContext";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { useCommunityTermsAccepted } from "../../hooks/useCommunityTerms";
import { NATIVE_TAB_BAR, useTabBar } from "../../hooks/useTabBar";
import { setTabBarCollapsed } from "../../hooks/useTabBarCollapse";
import {
  PANE_GAP, boxAround, boxOfBoth, litClearOf, paneTop, practiceFor, sameBox, stepOf, tabLight, tourStage, tourWords, type TourLight,
} from "../../utils/appTour";
import { endTour, hasBegun, noteTourSeen, type TourRequest } from "../../utils/appTourStore";
import { scrollTourPage } from "../../utils/tourMarks";

/** The pop-up's gap to the screen's sides: a step's, and the end's. */
const STEP_SIDE = 14;
const END_SIDE = 22;
/** Its least gap to the status bar and to the screen's foot. */
const EDGE = 8;
/** With less room than this between the status bar and the tab bar (a phone
 *  with a home button), a picture that can go without a part of it does. */
const CRAMPED = 600;

/** What it says goes out, then what it says next comes in. */
const WORDS_IN = FadeIn.duration(240).delay(110);
const WORDS_OUT = FadeOut.duration(120);

const TAB_ROUTES = {
  home: "/(tabs)/home",
  workout: "/(tabs)/workout",
  progress: "/(tabs)/progress",
  "trainer-hub": "/(tabs)/trainer-hub",
} as const satisfies Record<TourTab, string>;

/** Where the last pop-up can send you. */
type Onward = "/programs" | "/connect";

const sameLight = (a: TourLight | null, b: TourLight | null) => sameBox(a, b) && a?.r === b?.r;

// ─── The + menu ──────────────────────────────────────────────────────────────
// The Workout tab's, drawn over the dim above the page's own +, where it opens
// (app/(tabs)/workout.tsx), so the step can show what's in it without opening
// the real one.

const PLUS_PAD = TOUR_MARK_SHAPES["workout.plus"].pad;
const MENU_GAP = 8;
/** Near enough till it's measured. */
const MENU_SIZE = { w: 214, h: 162 };
const MENU_ROWS: MenuOption[] = TOUR_PLUS_MENU.map(label => ({ key: label, label, onPress: () => {} }));

/** The + itself, in what's lit round it: its right and top edges. */
function plusEdges(light: TourLight): { right: number; top: number } {
  return { right: light.x + light.w - PLUS_PAD, top: light.y + PLUS_PAD };
}

/** The + and its menu, lit together. */
function withMenu(light: TourLight, menu: { w: number; h: number }): TourLight {
  const { right, top } = plusEdges(light);
  const box = { x: right - menu.w, y: top - MENU_GAP - menu.h, w: menu.w, h: menu.h };
  return { ...boxOfBoth(light, boxAround(box, PLUS_PAD)), r: 30 };
}

// ─── The confetti ────────────────────────────────────────────────────────────

/** From the two bottom corners, once, over everything (the app's own). */
function TourConfetti() {
  const { width, height } = useWindowDimensions();
  const { clock, done } = useCelebrationClock("cannons");
  if (done) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Celebration kind="cannons" layer="front" clock={clock} top={0} anchor={{ x: width / 2, y: height / 2 }} />
    </View>
  );
}

// ─── The tour ────────────────────────────────────────────────────────────────

export default function AppTour({ request }: { request: TourRequest }) {
  const { isDark } = useTheme();
  const router = useRouter();
  const segments: readonly string[] = useSegments();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const { top: barTop } = useTabBar();
  const { userId } = useAuth();
  const { accountType } = useAccountType();
  const owner = userId ?? "";
  const account = request.account ?? accountType;
  // The Trainer tab is the guidelines to agree to until they are, and they're
  // not for a tour to ask for: its steps ring the tab's button from wherever
  // you are.
  const agreed = useCommunityTermsAccepted(owner) === true;

  // How far in: a step, counted from 0, and after the last the end.
  const [at, setAt] = useState(0);
  const [practice, setPractice] = useState(() => practiceFor(null));
  const [leaving, setLeaving] = useState<{ to?: Onward } | null>(null);

  const step = stepOf(account, at);
  const stage = tourStage(step, practice);
  const spot = step ? TOUR_PLACES[step] : null;
  // Everything that's one pop-up's and not the next one's.
  const key = step ?? "end";

  // ── Going from one to the next ─────────────────────────────────────────────

  const onTabs = segments[0] === "(tabs)";
  const openTab = onTabs ? segments[1] : undefined;
  const shutTab = (tab: TourTab) => tab === "trainer-hub" && !agreed;

  // Gone on with past its first step, or closed, and it's been seen: until
  // then it's offered again.
  const goTo = (to: number) => {
    const toStep = stepOf(account, to);
    const tab = toStep ? TOUR_PLACES[toStep].tab : "home";
    void noteTourSeen(owner);
    setAt(to);
    setPractice(was => practiceFor(toStep, was));
    setTabBarCollapsed(false);
    if (openTab !== tab && !shutTab(tab)) router.navigate(TAB_ROUTES[tab]);
    if (!toStep) scrollTourPage("home", 0);
  };
  // Out of it: its pop-up drops away first (TourPane), then it's gone.
  const leave = (to?: Onward) => {
    void noteTourSeen(owner);
    setLeaving(was => was ?? { to });
  };
  const gone = () => {
    endTour();
    if (leaving?.to) router.push(leaving.to);
  };

  useEffect(() => {
    Keyboard.dismiss();
    setTabBarCollapsed(false);
  }, []);

  // Taken somewhere else in the app (a notification tapped): the tour's over,
  // since there's nothing on that page it has to say.
  useEffect(() => {
    if (!onTabs) endTour();
  }, [onTabs]);

  // Android's back is the step before, and out of the first or the end.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (step && at > 0) goTo(at - 1);
      else leave();
      return true;
    });
    return () => sub.remove();
  });

  // What the last pop-up says next, and what a trainer with no clients yet is
  // shown of them. Read again as each one opens: on a phone just signed in on,
  // a trainer's clients are still loading as the tour begins.
  const [begun, setBegun] = useState(true);
  useEffect(() => {
    let live = true;
    hasBegun(account, owner).then(is => { if (live) setBegun(is); }).catch(() => {});
    return () => { live = false; };
  }, [account, owner, key]);

  // The page's own button in the tab bar, lit for as long as it's the page a
  // step's about.
  const ringed = spot && !spot.anywhere ? tabLight(spot.tab, { apple: NATIVE_TAB_BAR, screenW: W, screenH: H, barTop }) : null;

  // As far up and down as the pop-up may reach, never over that button, and
  // how tall it is: as tall as what it says, once that's been laid out.
  const reachTop = insets.top + EDGE;
  const reachBottom = ringed ? ringed.y - PANE_GAP : H - Math.max(insets.bottom, 12) - EDGE;
  const [content, setContent] = useState<{ key: string; height: number } | null>(null);
  const tall = content?.key === key
    ? Math.min(Math.ceil(content.height) + (step ? TOUR_FOOTER_H : 0), reachBottom - reachTop)
    : null;

  // ── The light ──────────────────────────────────────────────────────────────

  const found = useTourLight({
    step: key,
    marks: spot && !shutTab(spot.tab) ? spot.marks : undefined,
    open: openTab === spot?.tab,
    tab: spot?.tab ?? "home",
    pane: tall,
    room: { top: insets.top - 6, bottom: H - barTop - 4, width: W },
    reachTop,
    reachBottom,
  });
  const onPage = found?.step === key ? found.light : null;

  const [menu, setMenu] = useState(MENU_SIZE);
  // What's lit on the page: null for nothing, undefined while it's being
  // looked for.
  const lit: TourLight | null | undefined =
    !spot?.marks || shutTab(spot.tab) ? null
      : found?.step !== key ? undefined
      : onPage && step === "plus" ? withMenu(onPage, menu)
      : onPage;

  // The menu stands over the + it was drawn for while it shrinks away.
  const plus = step === "plus" && onPage && !leaving ? plusEdges(onPage) : null;
  const [menuAt, setMenuAt] = useState<{ right: number; top: number } | null>(null);
  if (plus && (menuAt?.right !== plus.right || menuAt.top !== plus.top)) setMenuAt(plus);

  // ── The pop-up ─────────────────────────────────────────────────────────────

  // Where it was till it's known how tall it is and what it's beside.
  const [place, setPlace] = useState<PanePlace | null>(null);
  const goes: PanePlace | null = tall === null || lit === undefined ? null : {
    top: Math.round(paneTop({ lit: lit ?? ringed, height: tall, top: reachTop, bottom: reachBottom })),
    height: tall,
    side: step ? STEP_SIDE : END_SIDE,
  };
  if (goes && (place?.top !== goes.top || place.height !== goes.height || place.side !== goes.side)) setPlace(goes);

  // What's ringed on the page. While the next thing's looked for, the last
  // stays if it's on the same page.
  const clear = lit && goes ? litClearOf(lit, goes) : lit;
  const tab = spot?.tab ?? null;
  const [held, setHeld] = useState<{ tab: TourTab | null; light: TourLight | null }>({ tab: null, light: null });
  if (clear !== undefined && (held.tab !== tab || !sameLight(held.light, clear))) setHeld({ tab, light: clear });
  const shown = clear !== undefined ? clear : held.tab === tab ? held.light : null;

  const glow = step ? TOUR_ORBS[TOUR_CHAPTERS[step].tone].glow : iconGradient(isDark).glow;

  // ── Out loud ───────────────────────────────────────────────────────────────

  const words = step ? tourWords(step, account, stage) : null;
  const aloud = words ? `${words.title}. ${words.body}${words.tip ? ` ${words.tip}` : ""}` : TOUR_DONE_TITLE;
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(aloud);
  }, [aloud]);

  const party = !leaving && (step === null || (step === "log" && stage === "done"));

  return (
    // Every tap is the tour's: none reaches the page or the tab bar under it.
    <View
      style={StyleSheet.absoluteFill}
      collapsable={false}
      accessibilityViewIsModal
      onStartShouldSetResponder={() => true}
    >
      <TourSpotlight light={shown} tab={ringed} barTop={barTop} leaving={leaving !== null} />

      {menuAt ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.menu, { left: 0, width: menuAt.right, top: 0, height: menuAt.top - MENU_GAP }]}
        >
          <View
            collapsable={false}
            onLayout={({ nativeEvent: { layout } }) => {
              // Nothing of it's left once it's shrunk away.
              if (layout.width === 0) return;
              setMenu(was => (was.w === layout.width && was.h === layout.height ? was : { w: layout.width, h: layout.height }));
            }}
          >
            <GlassMenu open={plus !== null} options={MENU_ROWS} onClose={() => {}} style={styles.menuPanel} />
          </View>
        </View>
      ) : null}

      <TourPane
        place={place}
        glow={glow}
        leaving={leaving !== null}
        onGone={gone}
        onClose={() => leave()}
        footer={step ? (
          <TourFooter
            index={at}
            count={TOUR_STEPS[account].length}
            onBack={at > 0 ? () => goTo(at - 1) : undefined}
            onNext={() => goTo(at + 1)}
          />
        ) : null}
      >
        <Reanimated.View key={key} entering={WORDS_IN} exiting={WORDS_OUT} style={StyleSheet.absoluteFill}>
          {/* Scrolls only when it's taller than the screen has room for. */}
          <ScrollView
            style={step ? styles.overFooter : StyleSheet.absoluteFill}
            onContentSizeChange={(_, height) => setContent({ key, height })}
            alwaysBounceVertical={false}
            showsVerticalScrollIndicator={false}
          >
            {/* As wide as the pop-up will be, while it's still getting there:
                its words never wrap afresh on the way. */}
            <View style={{ width: W - (step ? STEP_SIDE : END_SIDE) * 2 }}>
              {step ? (
                <TourStep
                  step={step}
                  account={account}
                  practice={practice}
                  setPractice={setPractice}
                  onPage={onPage !== null || lit === undefined}
                  begun={begun}
                  cramped={reachBottom - reachTop < CRAMPED}
                />
              ) : (
                <TourDone account={account} begun={begun} onGo={leave} onDone={() => leave()} />
              )}
            </View>
          </ScrollView>
        </Reanimated.View>
      </TourPane>

      {party ? <TourConfetti key={key} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overFooter: { position: "absolute", top: 0, left: 0, right: 0, bottom: TOUR_FOOTER_H },
  // The screen's corner up to just over the +, the menu in the bottom right
  // of it.
  menu: { position: "absolute", alignItems: "flex-end", justifyContent: "flex-end" },
  menuPanel: { transformOrigin: "right bottom" },
});
