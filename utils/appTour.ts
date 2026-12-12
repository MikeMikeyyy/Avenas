// utils/appTour.ts
//
// The app tour's rules: what each step says, how far into its practice you
// are, where the light and the pop-up stand on the screen, and who's still to
// be offered it. Plain values with no React Native in them, so
// scripts/verify-app-tour.ts runs them; components/tour draws them.

import {
  APP_TOUR_VERSION, TOUR_COPY, TOUR_EXERCISES, TOUR_STEPS,
  type TourAccount, type TourCopy, type TourStage, type TourStepId, type TourTab,
} from "../constants/appTour";
import type { ProgramSet } from "../constants/programs";
import { TAB_NAMES } from "../constants/tabIcons";
import { isFailureSet, kindOf, setLabels, withBadgeTapped, type BadgeKind } from "./setMarks";
import { barLayout } from "./tabBarMorph";

// ─── Who's still to see it ───────────────────────────────────────────────────

/** APP_TOUR_SEEN_KEY's map: account id to the version it has seen. */
export type TourSeen = Record<string, number>;

/** Whether an account hasn't been offered this tour yet on this phone. */
export function tourIsDueFor(seen: TourSeen | null | undefined, owner: string): boolean {
  if (!owner) return false;
  const version = seen?.[owner];
  return !(typeof version === "number" && version >= APP_TOUR_VERSION);
}

export function withTourSeen(seen: TourSeen | null | undefined, owner: string): TourSeen {
  return { ...(seen ?? {}), [owner]: APP_TOUR_VERSION };
}

// ─── Where you are in it ─────────────────────────────────────────────────────

/** The step this far into the tour, counted from 0: null past the last, which
 *  is its end. */
export function stepOf(account: TourAccount, at: number): TourStepId | null {
  return TOUR_STEPS[account][at] ?? null;
}

// ─── The practice ────────────────────────────────────────────────────────────

/** What's been tried. It's the tour's own and nothing else's: none of it is
 *  ever saved, so a practice program, workout or send is gone with the tour. */
export type TourPractice = {
  /** The practice workout's sets, ticked or not. */
  ticks: readonly boolean[];
  /** Complete Workout tapped. */
  finished: boolean;
  /** The practice program's days, training or rest. */
  days: readonly boolean[];
  /** Its exercises, by their place in TOUR_EXERCISES, in the order picked. */
  picked: readonly number[];
  /** Add Exercises tapped. */
  added: boolean;
  /** Its first exercise's sets. */
  sets: readonly ProgramSet[];
  /** Its superset: none yet, ··· tapped for one, made. */
  pairing: "none" | "asked" | "paired";
  /** Create Program tapped. */
  made: boolean;
  /** The practice send's people, ticked or not. */
  picks: readonly boolean[];
  /** Sent. */
  sent: boolean;
};

/** Nothing tried yet. An exercise is picked already, and the sets are one of
 *  each kind. */
const UNTRIED: TourPractice = {
  ticks: [false, false, false],
  finished: false,
  days: [true, true, false, true],
  picked: [0],
  added: false,
  sets: [{ type: "warmup" }, { type: "working" }, { type: "working", failure: true }, { type: "working", drop: true }],
  pairing: "none",
  made: false,
  picks: [true, false],
  sent: false,
};

/** As a step's opened: what it has to finish is there to be done again, and
 *  the rest is kept, so the program's made of the days and exercises picked
 *  for it in the steps before. */
export function practiceFor(step: TourStepId | null, was: TourPractice = UNTRIED): TourPractice {
  switch (step) {
    case "log": return { ...was, ticks: UNTRIED.ticks, finished: false };
    case "exercises": return { ...was, added: false };
    case "superset": return { ...was, pairing: "none", made: false };
    case "send": return { ...was, sent: false };
    default: return was;
  }
}

export function flipped(list: readonly boolean[], index: number): boolean[] {
  return list.map((on, i) => (i === index ? !on : on));
}

/** How far into its practice a step is: its words and its drawing follow it. */
export function tourStage(step: TourStepId | null, p: TourPractice): TourStage {
  switch (step) {
    case "log": return p.finished ? "done" : p.ticks.every(Boolean) ? "nearly" : "start";
    case "exercises": return p.added ? "done" : "start";
    case "superset": return p.made ? "done" : p.pairing === "paired" ? "nearly" : "start";
    case "send": return p.sent ? "done" : "start";
    default: return "start";
  }
}

/** The set up next in the practice workout, or none. */
export function nextTick(ticks: readonly boolean[]): number {
  return ticks.indexOf(false);
}

/** An exercise tapped: picked, or not any more. They're numbered in the order
 *  they're picked, as the app's own list does it. */
export function pickedAfter(picked: readonly number[], exercise: number): number[] {
  return picked.includes(exercise) ? picked.filter(e => e !== exercise) : [...picked, exercise];
}

/** The two exercises the superset's made of: the first two picked, or the
 *  next there are for any that weren't. */
export function practicePair(picked: readonly number[]): [number, number] {
  const [first, second] = [...picked, ...TOUR_EXERCISES.keys()].filter((e, i, all) => all.indexOf(e) === i);
  return [first, second];
}

/** Each set's number, as the builder reads it (W, 1, D), and what it is. */
export function practiceSets(sets: readonly ProgramSet[]): { label: string; kind: BadgeKind }[] {
  const labels = setLabels(sets);
  return sets.map((s, i) => ({ label: labels[i], kind: isFailureSet(s) ? "failure" : kindOf(s) }));
}

/** Whether a set's number has been tapped: till one is, one asks to be. */
export function setsTried(p: TourPractice): boolean {
  return p.sets !== UNTRIED.sets;
}

/** A set's number tapped: what it is next, by the builder's own rule (1, W, F,
 *  D). */
export function setTapped(sets: readonly ProgramSet[], at: number): ProgramSet[] {
  return withBadgeTapped(sets, at, { drops: true, hold: false });
}

/** What a step says. */
export function tourWords(step: TourStepId, account: TourAccount, stage: TourStage): TourCopy {
  const copy = TOUR_COPY[step];
  const own = account === "pt" ? copy.pt : undefined;
  return own?.[stage] ?? copy[stage] ?? own?.start ?? copy.start;
}

/** The practice workout's numbers, in the unit you train in: each set's last
 *  time and what's logged now, and the weight lifted in all. */
export function practiceWorkout(isKg: boolean): { sets: { prev: string; weight: string; reps: string }[]; volume: string; unit: string } {
  const last = isKg ? 60 : 135;
  const weights = isKg ? [60, 60, 65] : [135, 135, 145];
  const reps = 8;
  const volume = weights.reduce((sum, w) => sum + w * reps, 0);
  return {
    sets: weights.map(w => ({ prev: `${last}×${reps}`, weight: String(w), reps: String(reps) })),
    volume: `${Math.floor(volume / 1000)},${String(volume % 1000).padStart(3, "0")}`,
    unit: isKg ? "kg" : "lbs",
  };
}

/** The example lift: where it was and where it is, in the unit you train in,
 *  and how far up that is. */
export function exampleLift(isKg: boolean): { from: string; to: string; gain: string } {
  const [from, to] = isKg ? [60, 75] : [140, 175];
  const unit = isKg ? "kg" : "lbs";
  return { from: `${from} ${unit}`, to: `${to} ${unit}`, gain: `+${Math.round((to / from - 1) * 100)}%` };
}

/** The example group's week, as its recap says the weight its members lifted
 *  (utils/groupWins.ts weekRecapStats). */
export function groupLifted(isKg: boolean): { value: string; label: string } {
  return isKg ? { value: "18.4k", label: "kg lifted" } : { value: "40.6k", label: "lbs lifted" };
}

/** The practice send's people, as its button and its done line name them. */
export function sendNames(picks: readonly boolean[], names: readonly string[]): string {
  return names.filter((_, i) => picks[i]).join(" and ");
}

// ─── The light ───────────────────────────────────────────────────────────────

/** A rectangle on the screen, in points. */
export type TourBox = { x: number; y: number; w: number; h: number };
/** One with round corners: what a step lights. */
export type TourLight = TourBox & { r: number };

export function boxAround(box: TourBox, pad: number): TourBox {
  return { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 };
}

/** The box holding both. */
export function boxOfBoth(a: TourBox, b: TourBox): TourBox {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** The least of a thing that's worth lighting, either way. */
const LEAST_LIT = 24;

/** The part of a box inside `room`; null when next to none of it is. */
export function boxWithin(box: TourBox, room: TourBox): TourBox | null {
  const x = Math.max(box.x, room.x);
  const y = Math.max(box.y, room.y);
  const w = Math.min(box.x + box.w, room.x + room.w) - x;
  const h = Math.min(box.y + box.h, room.y + room.h) - y;
  return w >= LEAST_LIT && h >= LEAST_LIT ? { x, y, w, h } : null;
}

/** Round the highlight behind the open tab, this far out from it. */
const TAB_PAD = 3;

/** A tab's own button in the tab bar (`apple`: Apple's, or the app's own),
 *  whose top edge is `barTop` up from the foot of the screen. The same size
 *  for every tab. */
export function tabLight(tab: TourTab, { apple, screenW, screenH, barTop }: {
  apple: boolean;
  screenW: number;
  screenH: number;
  barTop: number;
}): TourLight {
  const bar = barLayout(apple, screenW, barTop, TAB_NAMES.length);
  const middle = { x: bar.left + bar.tabs[TAB_NAMES.indexOf(tab)], y: screenH - bar.bottom - bar.h / 2 };
  const pill = { x: middle.x - bar.pillW / 2, y: middle.y - bar.pillH / 2, w: bar.pillW, h: bar.pillH };
  return { ...boxAround(pill, TAB_PAD), r: bar.pillH / 2 + TAB_PAD };
}

/** Measured again, it's where it was (to half a point). */
export function sameBox(a: TourBox | null, b: TourBox | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;
}

// ─── The pop-up ──────────────────────────────────────────────────────────────

/** Between the pop-up and what's lit, and between it and the tab's button
 *  under it: this much, and where there isn't the room, no less than this. */
export const PANE_GAP = 16;
export const LEAST_GAP = 6;
const GIVE = PANE_GAP - LEAST_GAP;

/** How far down the screen the pop-up's top goes. Under what's lit when it
 *  fits there, else over it, nearer than usual when that's what it takes;
 *  with neither, on the side with more room, against the edge and over part
 *  of it (litClearOf). Nothing lit: in the middle. `top` and `bottom` are as
 *  far up and down as it may reach, `bottom` PANE_GAP over the tab's button. */
export function paneTop({ lit, height, top, bottom }: {
  lit: TourBox | null;
  height: number;
  top: number;
  bottom: number;
}): number {
  if (!lit) return Math.max(top, top + (bottom - top - height) / 2);
  const foot = lit.y + lit.h;
  if (foot + PANE_GAP + height <= bottom) return Math.max(top, foot + PANE_GAP);
  const over = lit.y - PANE_GAP - height;
  if (over >= top) return over;
  // As near to the one as to the other.
  const gap = (bottom + PANE_GAP - foot - height) / 2;
  if (gap >= LEAST_GAP) return Math.max(top, foot + gap);
  if (over + GIVE >= top) return top;
  return Math.max(top, lit.y - top >= bottom - foot ? top : bottom + GIVE - height);
}

/** What's lit, as it's ringed beside the pop-up: cut short where the pop-up
 *  has to stand over some of it, so the ring's whole. With next to none of it
 *  clear, it's left as it is. */
export function litClearOf(lit: TourLight, pane: { top: number; height: number }): TourLight {
  const foot = lit.y + lit.h;
  const paneFoot = pane.top + pane.height;
  if (pane.top >= foot || paneFoot <= lit.y) return lit;
  const over = pane.top - LEAST_GAP - lit.y;
  const under = foot - paneFoot - LEAST_GAP;
  const h = Math.max(over, under);
  if (h < LEAST_LIT) return lit;
  return { ...lit, y: over >= under ? lit.y : foot - h, h, r: Math.min(lit.r, h / 2) };
}

/** The least of a tall thing (a trainer's whole client list) that's shown. */
const LEAST_SHOWN = 84;
/** Above something the page is scrolled to the top of its view: clear of the
 *  blur a page has there, under the status bar. */
export const TOP_ROOM = 20;

/** How far down the page has to scroll (up, under 0) to bring what's lit into
 *  view with room left for the pop-up: 0 when it is, or is with the gaps at
 *  their least, since a point short of room isn't worth half a page.
 *  `seenTop` and `seenBottom` are where the page shows between its header and
 *  the tab bar; `top` and `bottom` the pop-up's reach, as paneTop's. */
export function scrollFor({ box, pane, scrolled, seenTop, seenBottom, top, bottom }: {
  box: TourBox;
  /** The pop-up's height. */
  pane: number;
  /** How far down the page is: all the further up it can go. */
  scrolled: number;
  seenTop: number;
  seenBottom: number;
  top: number;
  bottom: number;
}): number {
  const need = Math.min(box.h, LEAST_SHOWN);
  const shown = box.y >= seenTop && box.y + need <= seenBottom;
  const foot = box.y + box.h;
  // As far down as its foot can be with the pop-up still fitting under it.
  const lowest = bottom + GIVE - pane - LEAST_GAP;
  const fits = Math.min(foot, seenBottom) <= lowest || box.y - LEAST_GAP - pane >= top;
  if (shown && fits) return 0;
  // With no room there for all of it (the smallest phones), its foot alone.
  const toTop = Math.round(foot - Math.max(Math.min(seenTop + TOP_ROOM + box.h, lowest), seenTop + need));
  // Too far up: back to the top of the page's view, the pop-up under it.
  if (box.y < seenTop) return toTop;
  // Too low, or no room either side: its foot on the tab bar, or lower on the
  // screen when that leaves no room for the pop-up over it.
  const onBar = seenBottom - box.h;
  const underPane = top + pane + PANE_GAP;
  const y = Math.min(Math.max(onBar, underPane, seenTop), seenBottom - need);
  const by = Math.round(box.y - y);
  // The page can't go that far up (a small phone, something near its top):
  // the top of the view again.
  return by >= -scrolled ? by : toTop;
}
