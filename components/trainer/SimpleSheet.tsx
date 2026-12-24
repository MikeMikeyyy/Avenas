// Shared bottom-sheet shell used by trainer flows. Swipe-to-dismiss,
// fade backdrop, standard drag handle (36×4, rgba 0.4) per the app standard.
//
// Uses KeyboardAvoidingView + flex-end layout (matching the journal
// WorkoutPickerSheet pattern) so the sheet lifts above the keyboard when
// a child TextInput grabs focus.
//
// A sheet never rises past the status bar (user report, 2026-10-29: Send a
// Program's recipient picker grew taller than the screen, its top out of
// reach with nothing to scroll, so Cancel was the only way out). The page
// above it never shows less than the top inset plus SHEET_TOP_GAP; a taller
// sheet shrinks into what's left and its content scrolls. Whatever must stay
// in reach however long the content runs (a picker's Send and Cancel, a
// message box) goes in `footer`, pinned under the scrolling part.
//
// On iOS 26 it's a floating glass sheet with a glass X in its top right
// corner, as every pop-up is (components/SheetChrome.tsx; user request,
// 2026-10-30).
//
// With the keyboard up it has the keyboard's down key every text screen
// floats (user report, 2026-11-05: typing why a review was removed, nothing
// put the keyboard away, a many-line box's return key being a new line). The
// page's own key can't show over the sheet's Modal, so the sheet draws one,
// and stands clear of it as any field does (ABOVE_KEYBOARD_TOOLS). A sheet
// with a button of its own in its footer that puts the keyboard away (Your
// Plates' Done) passes `keyboardKey={false}`: no key, no room for it, the
// sheet on the keys (user report, 2026-11-27: the room squeezed it).
//
// A sheet with several boxes to type in (a group board's New Poll: a question
// and up to six answers) has each on `useSheetField`, which scrolls the one
// being typed in into what the keyboard leaves of the sheet. The sheet gives
// way to the keyboard by itself, but a box low in it stayed where it was,
// under the footer.
//
// A sheet of several steps says which it's on (`stepKey`) and glides up or
// down to each one's height, where it snapped to it (user request, 2026-12-17).
// How is components/SheetSteps.tsx, which lays out everything on the sheet.

import { ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  Animated, Easing, Keyboard, KeyboardAvoidingView, Modal, Platform, StyleSheet, View,
  useWindowDimensions, type ScrollViewInstance, type ViewInstance,
} from "react-native";
import { TouchableOpacity } from "../Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ABOVE_KEYBOARD_TOOLS } from "../../constants/floatingBars";
import { APP_DARK, APP_LIGHT } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { GLASS } from "../GlassButton";
import KeyboardDismissButton from "../KeyboardDismissButton";
import {
  GLASS_SHEET_INSET, SHEET_DIM, SHEET_TOP_GAP, SHEET_TOP_ROW, SheetBackButton, SheetCloseButton, SheetGlass, sheetFootGap, sheetSurface,
} from "../SheetChrome";
import SheetSteps from "../SheetSteps";
import { useSheetDrag } from "../../hooks/useSheetDrag";

/** The room kept round a box scrolled into view. */
const FIELD_ROOM = 12;
/** How long what's in a sheet has held still for it to have stopped growing. */
const SETTLED_MS = 100;

const RevealField = createContext<(field: ViewInstance | null, under: number) => void>(() => {});

/**
 * One of several boxes in a sheet: `ref` goes on the view round it, `onFocus`
 * on the box, and the sheet scrolls it into view once the keyboard is up, with
 * the `under` points below it in view too (New Poll's + Answer and + Program, under its
 * last answer). For anything inside a SimpleSheet's `children`.
 */
export function useSheetField(under = 0) {
  const reveal = useContext(RevealField);
  const ref = useRef<ViewInstance>(null);
  const onFocus = useCallback(() => reveal(ref.current, under), [reveal, under]);
  return { ref, onFocus };
}

interface Props {
  visible: boolean;
  onClose: () => void;
  /** On a step after another (who a program goes to, after which one): a glass
   *  back chevron in the top left corner, facing the X (user request,
   *  2026-10-30), the sheet staying up while its content goes back a step.
   *  Never a Back pill in the footer (user request, 2026-12-03). Handed the
   *  sheet's own close, for a back that leaves it for the pop-up before it
   *  (the reorder sheet's, back to an exercise's ··· pop-up). */
  onStepBack?: (close: () => void) => void;
  /** Which step the content is on, for a sheet of several: the sheet glides
   *  to each one's height, and each starts at its top, however far down the
   *  one before was. Every step that changes what's on the sheet is a key of
   *  its own; one inside something the sheet holds, with no say here, glides
   *  by `useSheetGlide` (components/SheetSteps.tsx). */
  stepKey?: string | null;
  /** Or a function of the sheet's own close, for content that leaves through
   *  it: the sheet slides away, then `onClose` runs. A button that opens
   *  another sheet can so wait for this one to go first (one RN Modal at a
   *  time), where closing from the parent removes the sheet at once. */
  children: ReactNode | ((close: () => void) => ReactNode);
  /** Pinned over the content, under the handle, and dragged down by as that is:
   *  a title that stays while a long list scrolls under it. Most sheets' titles
   *  are in their content. */
  header?: ReactNode;
  /** Pinned under the content, which scrolls above it once the sheet is as
   *  tall as the screen allows. A function of the sheet's own close, like
   *  `children`, for a button that slides it away (the reorder sheet's Done). */
  footer?: ReactNode | ((close: () => void) => ReactNode);
  /** False while something in the content takes the finger's drags itself
   *  (a row being dragged into a new place), so the content holds still. */
  scrollEnabled?: boolean;
  /** Drawn over the sheet and its dim, in the sheet's own Modal: a first-time
   *  guide to it (components/GuideCard.tsx). A pop-up can't open over a
   *  pop-up any other way, one RN Modal at a time. */
  over?: ReactNode;
  /** The floating down key over the keyboard, and the room the sheet leaves
   *  for it. Off only where a button in the sheet's footer, always in reach,
   *  puts the keyboard away. */
  keyboardKey?: boolean;
}

export default function SimpleSheet({
  visible, onClose, onStepBack, stepKey, children, header, footer, scrollEnabled = true, over, keyboardKey = true,
}: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  // Hidden a whole screen down: a sheet can now be nearly that tall, and 600
  // left the top of a tall one showing before it slid up.
  const { height: screenH } = useWindowDimensions();
  // In state, not a ref's `.current`: `dismiss` reads them and goes to
  // `children` and `footer` in render, which the hooks lint takes for reading
  // a ref during render.
  const [slideY] = useState(() => new Animated.Value(screenH));
  const [backdropOpacity] = useState(() => new Animated.Value(0));

  // The home-indicator inset is dead space behind the keyboard — drop it while
  // the keyboard is up so input rows (e.g. the message composer) sit snug above
  // the keys. Sheets without text inputs never raise the keyboard, so unaffected.
  const [kbVisible, setKbVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvt, () => setKbVisible(true));
    const hide = Keyboard.addListener(hideEvt, () => setKbVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // The box being typed in, brought into the part of the sheet the keyboard
  // leaves (useSheetField): measured once the keyboard is up and the sheet has
  // given way to it, or straight away on the next box with it up already, and
  // again whenever the room for it changes (a line coming up in the footer as
  // it's typed) or what's round it has finished changing size (a box over it
  // opening or shutting, its own words taking another line).
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  const typingIn = useRef<{ field: ViewInstance; under: number } | null>(null);
  const bringUp = useCallback(() => {
    const typing = typingIn.current;
    const view = scrollRef.current;
    if (!typing || !view) return;
    view.measureInWindow((_vx, top, _vw, room) => {
      typing.field.measureInWindow((_x, y, _w, h) => {
        // Taken out while it was typed in (an answer's −): nowhere to go.
        if (h === 0) return;
        const over = y - FIELD_ROOM - top;
        const under = y + h + typing.under + FIELD_ROOM - (top + room);
        // Its top first, for a box taller than the room there is.
        const by = over < 0 ? over : under > 0 ? Math.min(under, over) : 0;
        if (by !== 0) view.scrollTo({ y: Math.max(0, scrollY.current + by), animated: true });
      });
    });
  }, []);
  const revealField = useCallback((field: ViewInstance | null, under: number) => {
    typingIn.current = field ? { field, under } : null;
    if (Keyboard.isVisible()) requestAnimationFrame(bringUp);
  }, [bringUp]);
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onContentSizeChange = useCallback(() => {
    clearTimeout(settling.current);
    if (typingIn.current) settling.current = setTimeout(bringUp, SETTLED_MS);
  }, [bringUp]);
  useEffect(() => () => clearTimeout(settling.current), []);
  useEffect(() => {
    const up = Keyboard.addListener("keyboardDidShow", bringUp);
    const down = Keyboard.addListener("keyboardDidHide", () => { typingIn.current = null; });
    return () => { up.remove(); down.remove(); };
  }, [bringUp]);

  // Slides the sheet away, then closes it. On its way it takes no touches
  // (`leaving`): a quick tap on its top sprang one back up after the page had
  // closed it, and a tap on a row picked whichever had slid under the finger
  // (user report, 2026-10-23, on Progress's Compare).
  const [leaving, setLeaving] = useState(false);
  const dismiss = useCallback(() => {
    setLeaving(true);
    Animated.parallel([
      Animated.timing(slideY, { toValue: screenH, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(backdropOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => { slideY.setValue(screenH); backdropOpacity.setValue(0); setLeaving(false); onClose(); });
  }, [screenH, slideY, backdropOpacity, onClose]);

  // Held by its handle and dragged down, it closes (hooks/useSheetDrag.ts).
  const drag = useSheetDrag({ slideY, backdrop: backdropOpacity, onClose: dismiss });

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(slideY, { toValue: 0, duration: 340, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 280, useNativeDriver: true }),
      ]).start();
    } else {
      // Closed by the parent rather than by a swipe or backdrop tap (which
      // reset these at the end of their own animation): the Modal goes at once
      // and leaves the sheet at its open position, so the NEXT open had nothing
      // to slide from and just appeared. Put it back below the screen.
      slideY.setValue(screenH);
      backdropOpacity.setValue(0);
    }
  }, [visible, screenH, slideY, backdropOpacity]);

  // Under the last thing in the sheet. Without a footer it's inside the
  // scrolling part, so the last button's shadow has room before the edge
  // that clips it; with one, it's under the footer.
  const bottomGap = kbVisible ? 12 : sheetFootGap(insets.bottom) + 12;
  // The down key floats over the keyboard on iOS only (Android has its own),
  // so only there does the sheet stand above it.
  const overKeyboardTools = keyboardKey && kbVisible && Platform.OS === "ios";
  // The space the sheet stands in, and how far off its foot, for how tall a
  // step can be (components/SheetSteps.tsx).
  const boxRef = useRef<ViewInstance>(null);
  const restingOff = GLASS ? GLASS_SHEET_INSET : 0;
  const off = overKeyboardTools ? ABOVE_KEYBOARD_TOOLS : restingOff;

  return (
    <Modal visible={visible} animationType="none" transparent onRequestClose={dismiss}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        {/* Always a view of its own (collapsable): one that only became one
            as the touches went off would move the glass to a new parent. */}
        <View ref={boxRef} collapsable={false} pointerEvents={leaving ? "none" : "auto"} style={{ flex: 1, justifyContent: "flex-end" }}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]} />
          {/* The page behind, a tap away from closing the sheet. Never shorter
              than the status bar and SHEET_TOP_GAP: a taller sheet gives way
              instead (it shrinks, `flexShrink`, and its content scrolls). */}
          <TouchableOpacity style={{ flex: 1, minHeight: insets.top + SHEET_TOP_GAP }} activeOpacity={1} onPress={dismiss} />
          <Animated.View style={[styles.sheet, sheetSurface(t.bg), overKeyboardTools ? styles.overKeyboardTools : null, { transform: [{ translateY: slideY }] }]}>
            {/* The glass is the sheet's surface, behind everything on it. It
                slides with the sheet; nothing above it ever fades (glass draws
                wrongly under any opacity), the dim being its own layer. */}
            <SheetGlass />
            {/* As tall as its content until the sheet reaches the top, then
                it shrinks and scrolls. Content that fits doesn't bounce. Taps
                land while a keyboard is up (the message box). */}
            <SheetSteps
              stepKey={stepKey}
              boxRef={boxRef}
              scrollRef={scrollRef}
              off={off}
              restingOff={restingOff}
              top={
                <View {...drag}>
                  <View style={SHEET_TOP_ROW}><View style={styles.handle} /></View>
                  {header}
                </View>
              }
              footer={typeof footer === "function" ? footer(dismiss) : footer}
              gap={footer ? bottomGap : 0}
              onLayout={bringUp}
              onContentSizeChange={onContentSizeChange}
              onScroll={e => { scrollY.current = e.nativeEvent.contentOffset.y; }}
              scrollEventThrottle={16}
              contentContainerStyle={footer ? undefined : { paddingBottom: bottomGap }}
              alwaysBounceVertical={false}
              keyboardShouldPersistTaps="handled"
              scrollEnabled={scrollEnabled}
            >
              <RevealField.Provider value={revealField}>
                {typeof children === "function" ? children(dismiss) : children}
              </RevealField.Provider>
            </SheetSteps>
            {onStepBack ? <SheetBackButton onPress={() => onStepBack(dismiss)} /> : null}
            <SheetCloseButton onPress={dismiss} />
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
      {/* Under the sheet, over the keyboard, where every page has it. */}
      {keyboardKey ? <KeyboardDismissButton /> : null}
      {over}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop:    { backgroundColor: SHEET_DIM },
  sheet:       { borderTopLeftRadius: 28, borderTopRightRadius: 28, flexShrink: 1 },
  // Standing on the keyboard's tools: off the foot, so round there too (the
  // glass sheet is round all over already).
  overKeyboardTools: { marginBottom: ABOVE_KEYBOARD_TOOLS, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  handle:      { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(128,128,128,0.4)" },
});
