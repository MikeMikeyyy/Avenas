// hooks/useSheetReturn.ts
//
// A pop-up open again when its page is come back to from a page it opened
// (utils/sheetReturn.ts).
//
// useSheetReturn: an exercise's ··· pop-up (components/ExerciseSheet.tsx),
// whose History goes to Exercise History holding the way back. The Workout
// tab, Log Workout and a logged workout's page.
//
// useSheetAway: a send picker (components/trainer/ProgramPickerSheet.tsx, My
// Trainers' menu), whose View goes to View Program and comes back to the
// pop-up as it was, or sends from there.

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { SHEET_RETURN_PARAM, holdSheetReturn, takeSheetReturn, type SheetBack } from "../utils/sheetReturn";

/** A little over iOS's slide of a page going back: the pop-up comes up once
 *  the page is in, never while it's still sliding. */
const AFTER_BACK_MS = 420;

let pages = 0;

/**
 * `open` opens the pop-up on an exercise by the page's key for it, and says
 * whether it could (false: that exercise isn't on the page any more, and
 * nothing opens). Returns what History adds to Exercise History's params.
 *
 * `page` names the page by what it shows, for one the Progress tab's Back
 * opens again as a new page with what it had (Log Workout, by its draft):
 * without it, the page is this one alone, and one opened again isn't it.
 */
export function useSheetReturn(open: (key: string) => boolean, page?: string): (key: string) => Record<string, string> {
  const [own] = useState(() => {
    pages += 1;
    return `sheet-page-${pages}`;
  });
  const owner = page ?? own;
  // The latest `open`, so a focus reads what the page has now.
  const openRef = useRef(open);
  useLayoutEffect(() => {
    openRef.current = open;
  });

  useFocusEffect(useCallback(() => {
    const back = takeSheetReturn(owner);
    if (back === null) return;
    const timer = setTimeout(() => { openRef.current(back.key); }, AFTER_BACK_MS);
    return () => clearTimeout(timer);
  }, [owner]));

  return useCallback((key: string) => ({ [SHEET_RETURN_PARAM]: holdSheetReturn(owner, key) }), [owner]);
}

/**
 * For a pop-up that steps aside for a page it opens and comes back as it was
 * (a send picker's View, View Program: user request, 2026-12-24). Its page
 * keeps it open the while, so what it was open for (whose review, a group's
 * send or its request) is as it was when it comes back; shut and opened again,
 * a page that sends by what's open lost it.
 *
 * `goAway(key)` as it goes, once it has slid away: from then `away` is true,
 * for the pop-up to be drawn shut, and it returns the page's params, the way
 * back held. Back on the pop-up's page `away` is false again and `onBack` is
 * handed what came back: once the page is in, the key and the page's answer
 * (View Program's Send), or null for an answer when it was only gone back
 * from (the pop-up up again as it was); or, at once, null when it came back
 * some other way with nothing held (another pop-up's held since), for the
 * pop-up to be let go rather than drawn shut for good.
 */
export function useSheetAway(onBack: (came: SheetBack | null) => void): { away: boolean; goAway: (key: string) => Record<string, string> } {
  const [owner] = useState(() => {
    pages += 1;
    return `sheet-away-${pages}`;
  });
  const [away, setAway] = useState(false);
  // Away, for a focus to read without running again as it goes.
  const going = useRef(false);
  // The latest `onBack`, so what comes back meets what the page has now.
  const onBackRef = useRef(onBack);
  useLayoutEffect(() => {
    onBackRef.current = onBack;
  });

  useFocusEffect(useCallback(() => {
    if (!going.current) return;
    const came = takeSheetReturn(owner);
    const back = () => {
      going.current = false;
      setAway(false);
      onBackRef.current(came);
    };
    if (came === null) {
      back();
      return;
    }
    const timer = setTimeout(back, AFTER_BACK_MS);
    // A send is made whatever comes next. A pop-up the page is left again
    // before it's up is let go on the page's next visit, nothing held then.
    return came.answer === null ? () => clearTimeout(timer) : undefined;
  }, [owner]));

  const goAway = useCallback((key: string) => {
    going.current = true;
    setAway(true);
    return { [SHEET_RETURN_PARAM]: holdSheetReturn(owner, key) };
  }, [owner]);

  return { away, goAway };
}
