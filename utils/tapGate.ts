// One tap at a time, across the app (user request, 2026-12-23: "the whole app
// should have this where you cant double press buttons or two different
// buttons"). A tap on a button holds every button in the app for TAP_HOLD_MS,
// so a second tap in that moment, on the same button or any other, does
// nothing: two pop-ups can't open at once, a page can't be pushed twice, a
// question can't come up over another. A double-tap tester on the Workout tab
// found all three before it: in 867 pairs of taps, two sheets open at once 3
// times, a page pushed twice 29 times, two questions at once 11 times.
//
// Every button goes through it by components/Touchables.tsx, the app's own
// TouchableOpacity, Pressable and TouchableWithoutFeedback (BounceButton and
// GlassButton are made of them); scripts/verify-one-tap.ts holds every file to
// them. A tap made several times in a row in place (a set's tick, + and −,
// Focus Mode's ‹ ›) is `repeat`: it holds every other button but never another
// repeat one, so a quick run of them all land, while what came up or moved in
// under the finger (a ticked set's effort chips) waits till the run is over;
// and a button's hold stops it, so nothing is ticked under a pop-up as it
// comes up. Nothing whose tap moves what's under it is `repeat` (Add Set, a
// chip that shuts): a second tap would land on what came there.
//
// Let go by a timer, never by reading the clock: a clock put back while the
// app is open would have held every button till it caught up.

/** How long a tap holds every button, ms: past a quick double tap, short of a
 *  second tap meant for something new. */
export const TAP_HOLD_MS = 400;

/** A button's tap is being answered: every button waits. */
let held = false;
/** A run of repeat taps is going: every other button waits till it's over. */
let running = false;
let runEnds: ReturnType<typeof setTimeout> | undefined;

/** A tap that does something: false while another tap, or a run of repeat
 *  ones, is being answered, otherwise true, holding every button for
 *  TAP_HOLD_MS. */
export function takeTap(): boolean {
  if (held || running) return false;
  held = true;
  setTimeout(() => { held = false; }, TAP_HOLD_MS);
  return true;
}

/** A `repeat` tap (a set's tick, + and −): false while a button's tap is being
 *  answered, otherwise true, holding every other button till TAP_HOLD_MS after
 *  the last of a run. */
export function takeRepeatTap(): boolean {
  if (held) return false;
  running = true;
  clearTimeout(runEnds);
  runEnds = setTimeout(() => { running = false; }, TAP_HOLD_MS);
  return true;
}

/** A button's handler, through the gate: called only if its tap is let
 *  through. Only components/Touchables.tsx calls it, once for each button.
 *  Never round a handler given to one of the app's buttons: its own tap holds
 *  the gate, so the handler would never run. */
export function gated<A extends unknown[]>(
  handler: ((...args: A) => unknown) | null | undefined,
  repeat: boolean,
): ((...args: A) => void) | undefined {
  if (!handler) return undefined;
  return (...args: A) => {
    if (repeat ? takeRepeatTap() : takeTap()) handler(...args);
  };
}
