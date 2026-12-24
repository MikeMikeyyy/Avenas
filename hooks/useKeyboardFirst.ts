import { useCallback, useEffect, useRef } from "react";
import { Keyboard } from "react-native";

/** The longest the keyboard is waited on: its slide down takes about 250ms. */
const KEYBOARD_GONE_MS = 600;

/**
 * For a tap that saves what's typed on a page (Log Workout's Save, a logged
 * workout's tick): the keyboard goes first, and `then` runs once it's down.
 * iOS puts a box's last word right (its autocorrect) only as the keyboard
 * leaves the box, and a tap on a button goes straight through with it up
 * (keyboardShouldPersistTaps): read at the tap, the word as typed was saved
 * ("elbiws in" for "elbows in", found tapping the real pages, 2026-12-23).
 * `then` reads the page as it is by then, so it's a latest-value ref's
 * function, never the tap's own closure, which has the word as typed.
 *
 * With the keyboard down already, `then` runs at once. A second tap while it
 * goes does nothing, and nothing runs once the page has gone.
 */
export function useKeyboardFirst(): (then: () => void) => void {
  const waiting = useRef<(() => void) | null>(null);
  useEffect(() => {
    const held = waiting;
    return () => held.current?.();
  }, []);
  return useCallback((then: () => void) => {
    if (waiting.current) return;
    if (!Keyboard.isVisible()) { then(); return; }
    let sub: ReturnType<typeof Keyboard.addListener> | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { sub?.remove(); clearTimeout(timer); waiting.current = null; };
    const go = () => { stop(); then(); };
    sub = Keyboard.addListener("keyboardDidHide", go);
    timer = setTimeout(go, KEYBOARD_GONE_MS);
    waiting.current = stop;
    Keyboard.dismiss();
  }, []);
}
