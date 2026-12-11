// components/progress/revealOnScroll.ts
//
// Something on the Progress page that comes in the first time it's scrolled
// into sight (user request, 2026-10-14: the comparison's exercise list draws
// all its little charts out once the first of them is seen). The page (ProgressView)
// watches its own scroll and calls a watched view's onReveal once it's on
// screen; with no page watching, a view comes in as soon as it's laid out.

import { createContext, useContext, useEffect, useRef } from "react";
import type { ViewInstance } from "react-native";

export type RevealWatcher = {
  /** Watches `view` until it's on screen, then calls `onReveal`, once.
   *  Returns a function that stops watching it. */
  watch: (view: ViewInstance, onReveal: () => void) => () => void;
};

/** A view waiting to be scrolled into sight, and where it sits in the page's
 *  content once measured. */
type Watched = { view: ViewInstance; onReveal: () => void; y?: number; h?: number };
/** How far into the screen a view comes before it counts as seen. */
const REVEAL_INSET = 24;

/**
 * The page's side of it: what's waiting to be seen, and where the page is
 * scrolled to. Each view is measured in the page's content once, again when
 * the content changes size (`remeasure`), and checked as the page scrolls, so
 * it comes in the moment it's seen (user report, 2026-12-11: checked only once
 * the page had stopped, its place was blank the whole way there). Made once by
 * the page and kept in state, so its scroll handler, built while rendering,
 * reads no ref.
 */
export function createRevealTracker() {
  const watched = new Set<Watched>();
  let top = 0;
  let height = 0;
  const check = () => {
    if (height <= 0) return;
    for (const w of [...watched]) {
      if (w.y === undefined || w.h === undefined) continue;
      if (w.y < top + height - REVEAL_INSET && w.y + w.h > top) {
        watched.delete(w);
        w.onReveal();
      }
    }
  };
  const measure = (w: Watched, content: ViewInstance | null | undefined) => {
    if (!content || typeof w.view.measureLayout !== "function") return;
    w.view.measureLayout(content, (_x, y, _w, h) => {
      w.y = y;
      w.h = h;
      check();
    }, () => {});
  };
  return {
    watch(view: ViewInstance, onReveal: () => void, content: ViewInstance | null | undefined): () => void {
      const w: Watched = { view, onReveal };
      watched.add(w);
      measure(w, content);
      return () => {
        watched.delete(w);
      };
    },
    remeasure(content: ViewInstance | null | undefined): void {
      watched.forEach(w => measure(w, content));
    },
    scrolledTo(y: number): void {
      top = y;
      check();
    },
    sized(h: number): void {
      height = h;
      check();
    },
  };
}

export const RevealOnScrollContext = createContext<RevealWatcher | null>(null);

/** The ref and onLayout to put on a view that comes in when it's first seen:
 *  `onReveal` runs once, then never again for that view. */
export function useRevealOnScroll(onReveal: () => void) {
  const watcher = useContext(RevealOnScrollContext);
  const ref = useRef<ViewInstance>(null);
  const state = useRef<{ done: boolean; stop: (() => void) | null }>({ done: false, stop: null });
  useEffect(() => () => state.current.stop?.(), []);
  const onLayout = () => {
    const s = state.current;
    if (s.done || s.stop) return;
    const reveal = () => {
      s.done = true;
      s.stop = null;
      onReveal();
    };
    if (!watcher || !ref.current) {
      reveal();
      return;
    }
    s.stop = watcher.watch(ref.current, reveal);
  };
  return { ref, onLayout };
}
