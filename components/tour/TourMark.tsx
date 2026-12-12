// What a page gives the app tour (components/tour/AppTour.tsx): a mark in
// each thing a step lights, and its scroll view, so the tour can bring one
// into view. Neither draws anything.

import { useCallback, useEffect } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";

import type { TourMarkId, TourTab } from "../../constants/appTour";
import { setTourMark, setTourScroller, type TourScroller } from "../../utils/tourMarks";

/** Filling whatever it's put in, which is what the step lights. `corner`: a
 *  point in its top left corner instead, for the top of a page's scrolling
 *  content (its "top" mark says how far the page is scrolled). */
export default function TourMark({ id, corner = false }: { id: TourMarkId; corner?: boolean }) {
  const mark = useCallback((view: ViewInstance | null) => setTourMark(id, view), [id]);
  // A view of its own always (collapsable), or there'd be nothing to measure.
  return <View ref={mark} collapsable={false} pointerEvents="none" style={corner ? styles.corner : StyleSheet.absoluteFill} />;
}

/** A tab page's scroll view's `ref`. */
export function useTourScroll(tab: TourTab): (view: TourScroller | null) => void {
  return useCallback((view: TourScroller | null) => setTourScroller(tab, view), [tab]);
}

/** The same, for a page that has a ref on its scroll view already (Progress's,
 *  which its filters move with). No tab: it isn't one the tour goes to. */
export function useTourScrollOf(tab: TourTab | null, view: { current: TourScroller | null }): void {
  useEffect(() => {
    if (!tab) return;
    setTourScroller(tab, { scrollTo: to => view.current?.scrollTo(to) });
    return () => setTourScroller(tab, null);
  }, [tab, view]);
}

const styles = StyleSheet.create({
  corner: { position: "absolute", top: 0, left: 0, width: 1, height: 1 },
});
