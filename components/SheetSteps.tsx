// What a pop-up holds (its top, what scrolls and its foot), and its glide from
// one step's height to the next's (user request, 2026-12-17: a tap that took a
// pop-up on to another step snapped it higher or lower at once, and it should
// go "smoothly up or down similar to when we open or close it").
// components/trainer/SimpleSheet.tsx draws it, so every sheet built on that
// glides as its `stepKey` changes; a step inside something the sheet holds (a
// start date's calendar) glides through `useSheetGlide`.
//
// A sheet is as tall as what's on it, the layout working its height out, so
// something opening in place (a row's chips, a line of help) takes it along by
// itself. Only a step has its height held:
//
//  1. The new step is drawn at the height the last one had, in the same render
//     (`held`). Held any later, the new height could show for a frame first.
//  2. How tall the step would be by itself is measured, no taller than there's
//     room for, and the height goes to it on the UI thread.
//  3. There, the held height comes off and then the moving one, which are the
//     step's own height by then: nothing is left to step.
//
// The UI thread moves `minHeight` and `maxHeight` as one, which win over the
// `height` React holds; moving `height` itself, React's and Reanimated's would
// each write over the other's. The foot of the sheet stays where it is, the
// buttons pinned there with it, and the top edge moves, with the grabber, the X
// and the back button that stand on it.

import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject,
} from "react";
import {
  Keyboard, Platform, ScrollView, StyleSheet, View, useWindowDimensions,
  type LayoutChangeEvent, type ScrollViewInstance, type ScrollViewProps, type ViewInstance,
} from "react-native";
import Reanimated, { Easing, FadeIn, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassWaits } from "./GlassButton";
import { SHEET_TOP_GAP } from "./SheetChrome";

/** How long a pop-up takes to its next step's height, slowing to a stop: the
 *  pace of My Programs' (app/programs.tsx StepBody), and near the 340 a sheet
 *  slides up in. */
export const STEP_GLIDE_MS = 320;
export const STEP_GLIDE_EASING = Easing.out(Easing.cubic);

/** When a step's own text box takes the keyboard, after the step comes up: the
 *  glide done first, or the keyboard's lift of the sheet and the glide fight
 *  over its height. */
export const AFTER_GLIDE_MS = STEP_GLIDE_MS + 100;

/** What a step comes in with, for a sheet whose page says which it's on (the
 *  rest get it from `useSheetStep`). */
const STEP_FADE_MS = 160;
export const STEP_FADE = FadeIn.duration(STEP_FADE_MS);

/** When the glass of a pop-up's green buttons comes on, after they're mounted:
 *  their step's fade done, with room for it to have started late. Every green
 *  button in a pop-up waits it out, whichever step it's on and whether or not
 *  that one fades: its colours are there from the start, so nothing's missed. */
export const GLASS_AFTER_FADE_MS = STEP_FADE_MS + 100;

/**
 * Which step a sheet is on. Each opening starts on `first`: set as the sheet
 * renders open, rather than in an effect after, which drew the last one's step
 * for a frame. `on` is what opens it, the same thing until it shuts: true, or
 * who it's open on.
 *
 * `entering` goes on the view each step is in, keyed by the step: it fades in,
 * except the one the sheet opened on, which is there as the sheet slides up.
 * Glass draws wrongly under a fade, so a step's green button holds its own back
 * till this is over (GLASS_AFTER_FADE_MS). Never on a step with any other glass
 * on it.
 */
export function useSheetStep<S>(on: unknown, first: S) {
  const [at, setAt] = useState({ step: first, moved: false });
  const [wasOn, setWasOn] = useState(on);
  if (on !== wasOn) {
    setWasOn(on);
    if (on) setAt({ step: first, moved: false });
  }
  const goTo = useCallback((step: S) => setAt({ step, moved: true }), []);
  return { step: at.step, goTo, entering: at.moved ? STEP_FADE : undefined };
}

/** How long a new step waits for a keyboard that's up to start going. The box
 *  that was typed in goes with its step, so it nearly always does. */
const KEYBOARD_GOES_MS = 160;

/** Not moving: as tall as what's in it, up to any height. */
const OWN = 0;
const ANY_HEIGHT = 100000;

interface Flow {
  /** The step it's on. */
  step: string | null | undefined;
  /** Its height as last laid out by itself; null until it has been. */
  own: number | null;
  /** The height it's kept at while it goes to a new step's. */
  held: number | null;
  /** Counts the glides, so one's end can't be taken for the next's. */
  glide: number;
}

/** Kept at the height it has, for a new step. Nothing to keep before its first
 *  layout: the first height of an open is taken as it is. */
const keep = (f: Flow): Flow => (f.own === null ? f : { ...f, held: f.held ?? f.own, glide: f.glide + 1 });

/** After the next frames' layout. What a step holds can be a frame or two late
 *  in saying how tall it is (iOS's calendar lays out flat first), and its
 *  mounting is behind it too, so the glide's first frames aren't dropped. */
function onceLaidOut(then: () => void): () => void {
  let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(then); });
  return () => cancelAnimationFrame(frame);
}

const GlideContext = createContext<() => void>(() => {});

/**
 * For a step inside something a sheet holds, which the sheet's own `stepKey`
 * doesn't know of: call what this returns in the same tap that changes the
 * step, and the sheet glides to its height. Outside a SimpleSheet it does
 * nothing (My Programs' pop-up moves by itself, app/programs.tsx StepBody).
 */
export function useSheetGlide(): () => void {
  return useContext(GlideContext);
}

interface Props extends Omit<ScrollViewProps, "style" | "children"> {
  /** Which step it's on, for a sheet of several. */
  stepKey?: string | null;
  /** The space the sheet stands at the foot of. */
  boxRef: RefObject<ViewInstance | null>;
  scrollRef: RefObject<ScrollViewInstance | null>;
  /** How far off the foot of that space the sheet stands. */
  off: number;
  /** The same with the keyboard down. */
  restingOff: number;
  /** Over what scrolls: the handle, and a title that stays put. */
  top: ReactNode;
  footer: ReactNode;
  /** The room under the footer. In here, not the sheet's own padding: a step
   *  with a footer and one without would be that much different at once. */
  gap: number;
  children: ReactNode;
}

export default function SheetSteps({
  stepKey, boxRef, scrollRef, off, restingOff, top, footer, gap, children, onContentSizeChange, ...scroll
}: Props) {
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const [flow, setFlow] = useState<Flow>({ step: stepKey, own: null, held: null, glide: 0 });
  // Set as the new step renders, so its first frame is at the old height.
  if (stepKey !== flow.step) setFlow({ ...keep(flow), step: stepKey });
  const glide = useCallback(() => setFlow(keep), []);

  const endRef = useRef<ViewInstance>(null);
  const height = useSharedValue(OWN);
  const heightStyle = useAnimatedStyle(() => {
    const h = height.value;
    return h === OWN ? { minHeight: 0, maxHeight: ANY_HEIGHT } : { minHeight: h, maxHeight: h };
  });

  // What the handlers below go by, as of the last render.
  const now = useRef({ flow, off, restingOff, screenH, least: 0 });
  useLayoutEffect(() => {
    now.current = { flow, off, restingOff, screenH, least: insets.top + SHEET_TOP_GAP };
  });

  /** Where it's on its way to, and for which glide; null while it's still. */
  const going = useRef<{ to: number; glide: number } | null>(null);
  const arrived = useCallback((id: number, at: number) => {
    if (going.current?.to !== at) return;
    setFlow(f => (f.glide === id ? { ...f, held: null, own: at } : f));
  }, []);

  /** Off to the height of the step that's on it, or on to it if that has
   *  changed on the way. */
  const go = useCallback(() => {
    const { flow: { held, glide: id }, off: under, least } = now.current;
    if (held === null) return;
    const letGo = () => setFlow(f => (f.glide === id ? { ...f, held: null } : f));
    const end = endRef.current;
    const frame = scrollRef.current;
    const inner = frame?.getInnerViewRef();
    const box = boxRef.current;
    if (!end || !frame || !inner || !box) { letGo(); return; }
    // By itself it would reach to where its last thing ends, with the
    // scrolling part as tall as what's in it.
    end.measure((_ex, endY, _ew, endH) => frame.measure((_fx, _fy, _fw, frameH) => inner.measure((_ix, _iy, _iw, innerH) => box.measure((_bx, _by, _bw, boxH) => {
      const to = Math.min(endY + endH + innerH - frameH, boxH - least - under);
      // Nothing to measure (the sheet's on its way out), or it's that tall
      // already: its own height from here, with nowhere to go.
      if (!(to > 0) || (going.current === null && Math.abs(to - held) < 1)) { letGo(); return; }
      if (going.current === null) height.set(held);
      else if (going.current.glide === id && Math.abs(to - going.current.to) < 0.5) return;
      going.current = { to, glide: id };
      height.set(withTiming(to, { duration: STEP_GLIDE_MS, easing: STEP_GLIDE_EASING }, done => {
        "worklet";
        if (done) runOnJS(arrived)(id, to);
      }));
    }))));
  }, [arrived, boxRef, height, scrollRef]);

  // Each new step starts at its top, and goes to its height: once a keyboard
  // that's up has started to go, if one is (below).
  const keysUp = useRef(false);
  useLayoutEffect(() => {
    if (flow.glide === 0) return;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    if (!keysUp.current) return onceLaidOut(go);
    const timer = setTimeout(go, KEYBOARD_GOES_MS);
    return () => clearTimeout(timer);
  }, [flow.glide, go, scrollRef]);

  // There: React's height has come off in the render before this, so the
  // moving one can.
  useLayoutEffect(() => {
    if (flow.held !== null || going.current === null) return;
    going.current = null;
    height.set(OWN);
  }, [flow.held, height]);

  // A keyboard going as the step changes takes the sheet down with it at once
  // (React Native's KeyboardAvoidingView doesn't animate that), so the sheet is
  // held taller by as much, its top edge where it was and its foot behind the
  // keys, and glides from there. One event, so it's all one render. Any other
  // time the keyboard moves during a glide, the glide goes on to what there's
  // room for then.
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    keysUp.current = Keyboard.isVisible();
    let cancel = () => {};
    const on = () => {
      if (now.current.flow.held === null) return;
      cancel();
      cancel = onceLaidOut(go);
    };
    const up = Keyboard.addListener("keyboardWillShow", () => { keysUp.current = true; on(); });
    const down = Keyboard.addListener("keyboardWillHide", () => {
      keysUp.current = false;
      if (going.current !== null) { on(); return; }
      boxRef.current?.measure((_x, _y, _w, boxH) => {
        const { off: under, restingOff: resting, screenH: whole } = now.current;
        const taller = whole - boxH + under - resting;
        setFlow(f => (f.held === null ? f : { ...f, held: f.held + taller, glide: f.glide + 1 }));
      });
    });
    return () => { up.remove(); down.remove(); cancel(); };
  }, [boxRef, go]);

  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    setFlow(f => (f.held !== null || f.own === h ? f : { ...f, own: h }));
  };

  return (
    <GlideContext.Provider value={glide}>
      <GlassWaits.Provider value={GLASS_AFTER_FADE_MS}>
        <Reanimated.View onLayout={onLayout} style={[styles.flow, heightStyle, flow.held === null ? null : { height: flow.held }]}>
          {top}
          <ScrollView
            {...scroll}
            ref={scrollRef}
            // As tall as its content, until the sheet reaches the top and it
            // shrinks and scrolls; on the way to a step, whatever's left between
            // the top and the foot.
            style={flow.held === null ? styles.own : styles.held}
            onContentSizeChange={(w, h) => {
              onContentSizeChange?.(w, h);
              if (going.current !== null) go();
            }}
          >
            {children}
          </ScrollView>
          {footer}
          {/* The room at the foot, and where it all ends: how tall it would be
              by itself. */}
          <View ref={endRef} collapsable={false} style={{ height: gap }} />
        </Reanimated.View>
      </GlassWaits.Provider>
    </GlideContext.Provider>
  );
}

const styles = StyleSheet.create({
  flow: { flexShrink: 1 },
  own:  { flexGrow: 0 },
  held: { flexGrow: 1 },
});
