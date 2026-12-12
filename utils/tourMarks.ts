// utils/tourMarks.ts
//
// The things on the pages the app tour lights, and the pages it can scroll to
// reach them: a <TourMark> in each thing and useTourScroll on each page's
// scroll view (components/tour/TourMark.tsx) put them here, and the tour
// (components/tour/useTourLight.ts) measures where they are on the screen.

import type { ViewInstance } from "react-native";

import type { TourMarkId, TourTab } from "../constants/appTour";
import type { TourBox } from "./appTour";

const marks = new Map<TourMarkId, ViewInstance>();

/** What a page scrolls with: a ScrollView's instance, or RN Animated's. */
export type TourScroller = { scrollTo: (to: { y: number; animated?: boolean }) => void };
const scrollers = new Map<TourTab, TourScroller>();

/** A mark drawn (`view`) or gone (null). */
export function setTourMark(id: TourMarkId, view: ViewInstance | null): void {
  if (view) marks.set(id, view);
  else marks.delete(id);
}

export function setTourScroller(tab: TourTab, view: TourScroller | null): void {
  if (view) scrollers.set(tab, view);
  else scrollers.delete(tab);
}

/** How long a measurement may take. One that never comes back (the thing gone
 *  in the meantime) counts as not there. */
const MEASURE_MS = 250;

/** Where a mark is on the screen; null when it isn't on it. */
export function measureTourMark(id: TourMarkId): Promise<TourBox | null> {
  const view = marks.get(id);
  if (!view) return Promise.resolve(null);
  return new Promise(resolve => {
    const giveUp = setTimeout(() => resolve(null), MEASURE_MS);
    view.measureInWindow((x, y, w, h) => {
      clearTimeout(giveUp);
      resolve(w > 0 && h > 0 ? { x, y, w, h } : null);
    });
  });
}

export function scrollTourPage(tab: TourTab, y: number): void {
  scrollers.get(tab)?.scrollTo({ y: Math.max(0, y), animated: true });
}
