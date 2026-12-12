// What the app tour's step lights, found on the page it's on: the marks the
// pages put in the things themselves (components/tour/TourMark.tsx), measured
// where they are on the screen, and again every so often while the step shows,
// so the light follows a page that's still loading or settling. One that's
// off the screen is scrolled to.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { TOUR_MARK_SHAPES, type TourMarkId, type TourTab } from "../../constants/appTour";
import { boxAround, boxWithin, sameBox, scrollFor, type TourLight } from "../../utils/appTour";
import { measureTourMark, scrollTourPage } from "../../utils/tourMarks";

/** Looked for this often till the page has settled, then this often. */
const LOOK_MS = 90;
const FOLLOW_MS = 500;
const SETTLED_MS = 900;
/** A page has this long to be laid out before it's scrolled. */
const SCROLL_AFTER_MS = 160;
/** Not found by now, the step does without: it has its tab's button, ringed
 *  as on every step. It's still looked for, for a page that's slow to load. */
const GIVE_UP_MS = 480;
/** The same, when its page isn't even the one open (a tab tapped just as the
 *  tour came up, say). The first pop-up waits on this to be put anywhere, and
 *  no tap reaches the app till it is. */
const NO_PAGE_MS = 1500;

const PAGE_TOPS: Partial<Record<TourTab, TourMarkId>> = { home: "home.top", progress: "progress.top", "trainer-hub": "trainer.top" };

/** What a step found: its light, or null when there's nothing to light. */
export type TourFound = { step: string; light: TourLight | null };

/** The first of the marks that's on the page. */
async function findMark(marks: readonly TourMarkId[]): Promise<TourLight | null> {
  for (const id of marks) {
    const box = await measureTourMark(id);
    if (!box) continue;
    const { pad, radius } = TOUR_MARK_SHAPES[id];
    return { ...boxAround(box, pad), r: radius };
  }
  return null;
}

export function useTourLight({ step, marks, open, tab, pane, room, reachTop, reachBottom }: {
  /** The step showing, as anything that tells it from the others. */
  step: string;
  /** What it lights; none, and nothing's looked for. */
  marks: readonly TourMarkId[] | undefined;
  /** Its page is the one open. Nothing's found till it is: a page behind
   *  another is measured where it would be. */
  open: boolean;
  tab: TourTab;
  /** How tall this step's pop-up is; null till that's known, and the page
   *  isn't scrolled till then. */
  pane: number | null;
  /** The part of the screen the page shows in: under its header, over the tab
   *  bar. */
  room: { top: number; bottom: number; width: number };
  /** As far up and down as the pop-up may reach. */
  reachTop: number;
  reachBottom: number;
}): TourFound | null {
  const [found, setFound] = useState<TourFound | null>(null);

  // Its height as the page is scrolled, not as the step began.
  const paneNow = useRef(pane);
  useLayoutEffect(() => {
    paneNow.current = pane;
  }, [pane]);

  const { top, bottom, width } = room;
  useEffect(() => {
    if (!marks) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let scrolled = false;
    const began = Date.now();
    const show = (light: TourLight | null) =>
      setFound(was => (was && was.step === step && sameBox(was.light, light) ? was : { step, light }));

    const look = async () => {
      const lit = open ? await findMark(marks) : null;
      if (!live) return;
      const waited = Date.now() - began;
      const paneH = paneNow.current;
      if (lit && !scrolled && paneH !== null && waited >= SCROLL_AFTER_MS) {
        scrolled = true;
        // Where the page's own top is tells how far down it is.
        const pageTop = PAGE_TOPS[tab];
        const origin = pageTop ? await measureTourMark(pageTop) : null;
        if (!live) return;
        if (origin) {
          const by = scrollFor({
            box: lit, pane: paneH, scrolled: -origin.y,
            seenTop: top, seenBottom: bottom, top: reachTop, bottom: reachBottom,
          });
          if (by !== 0) scrollTourPage(tab, by - origin.y);
        }
      }
      const seen = lit ? boxWithin(lit, { x: 4, y: top, w: width - 8, h: bottom - top }) : null;
      if (lit && seen) show({ ...seen, r: lit.r });
      else if (waited >= (open ? GIVE_UP_MS : NO_PAGE_MS)) show(null);
      timer = setTimeout(() => void look(), waited < SETTLED_MS ? LOOK_MS : FOLLOW_MS);
    };
    void look();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [step, marks, open, tab, top, bottom, width, reachTop, reachBottom]);

  return found;
}
