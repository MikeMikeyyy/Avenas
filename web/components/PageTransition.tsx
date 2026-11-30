import { ViewTransition, type ReactNode } from "react";

/** A page's content, which fades and rises in as you arrive from another page
 *  (globals.css, .page-in). In each page, never the layout: a layout stays put
 *  across a navigation, so it never enters. The nav and the background aren't
 *  in it, so they hold still. Browsers without view transitions just change
 *  the page.
 *
 *  The leaving page goes at once (exit "none"), never faded: the browser
 *  fades a flat snapshot of it, and in a snapshot the glass loses its blur, so
 *  the hero's cards showed the phones' edges sharp through them. */
export default function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page-in" exit="none" default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
