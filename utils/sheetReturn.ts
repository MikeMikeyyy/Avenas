// utils/sheetReturn.ts
//
// A pop-up, open again when its page is come back to from a page it opened.
//
// The exercise's ··· pop-up from Exercise History (user request, 2026-12-23:
// "If i click history I also want to have the pop up come back if i go back
// from the history/progress page"). History in the pop-up
// (components/ExerciseSheet.tsx) holds here which page it was on and which
// exercise, and gives Exercise History the visit's `at` as a param
// (SHEET_RETURN_PARAM). While that page is in view the way back is armed; the
// page the pop-up was on, coming into view, takes it and opens the pop-up
// again (hooks/useSheetReturn.ts, useSheetReturn).
//
// A send picker from View Program (user request, 2026-12-24: "when we click
// view on the program take us to the proper view program page and if i click
// back take us back to the pop up"). A row's View holds the way back by the
// program's id and steps the pop-up aside, its page keeping it open as it was
// (useSheetAway). The page's own Send answers for the pop-up
// (answerSheetReturn): back on the pop-up's page, the program is sent and the
// pop-up stays shut.
//
// The longer way round keeps it: See All Progress disarms it as it closes
// Exercise History for the Progress tab, whose Back opens Exercise History
// again with its params as they were, `at` and all (utils/progressReturn.ts),
// which arms it again. Any other way back to the page (the nav bar from
// Progress, which lets the Progress tab's way back go) finds it disarmed, and
// it's let go without opening anything.
//
// One at a time: a new visit takes the place of one held before. Pure, so
// it's checked without the app (scripts/verify-sheet-return.ts).

/** The opened page's param: the visit's `at`, carried back by the Progress
 *  tab's Back with the rest of its params. */
export const SHEET_RETURN_PARAM = "sheetReturn";

/** What the opened page did in the pop-up's place: View Program's Send. */
export type SheetAnswer = "send";

type Held = {
  /** The visit. */
  at: string;
  /** The page the pop-up was on: its own id, for as long as it's mounted. */
  owner: string;
  /** What the pop-up was open on: the page's own key for it (an exercise,
   *  a program). */
  key: string;
  /** The opened page is in view with this `at`: back from it opens the pop-up. */
  armed: boolean;
  /** What that page did in the pop-up's place, if it did. */
  answer: SheetAnswer | null;
};

/** What came back: the pop-up's key, and the page's answer (null: it was
 *  only gone back from). */
export type SheetBack = { key: string; answer: SheetAnswer | null };

let held: Held | null = null;
let visits = 0;

/** As the page is opened from the pop-up: holds the way back and returns the
 *  visit's `at`. */
export function holdSheetReturn(owner: string, key: string): string {
  visits += 1;
  const at = `${Date.now().toString(36)}-${visits}`;
  held = { at, owner, key, armed: false, answer: null };
  return at;
}

/** The opened page in view for this visit. */
export function armSheetReturn(at: string | undefined): void {
  if (held && at && held.at === at) held = { ...held, armed: true };
}

/** Exercise History closed for the Progress tab (See All Progress): back to
 *  the page now only by the Progress tab's Back, which opens it again. */
export function disarmSheetReturn(at: string | undefined): void {
  if (held && at && held.at === at) held = { ...held, armed: false };
}

/** The opened page did what the pop-up was for (View Program's Send), as it
 *  goes back: the pop-up's page does it, and the pop-up stays shut. */
export function answerSheetReturn(at: string | undefined, answer: SheetAnswer): void {
  if (held && at && held.at === at) held = { ...held, answer };
}

/** The page the pop-up was on, come into view: what came back, or null.
 *  Either way what it held is let go: came back some other way, it never
 *  opens later. */
export function takeSheetReturn(owner: string): SheetBack | null {
  if (!held || held.owner !== owner) return null;
  const { key, armed, answer } = held;
  held = null;
  return armed ? { key, answer } : null;
}

/** For the checks: what's held, if anything. */
export function heldSheetReturn(): Readonly<Held> | null {
  return held;
}
