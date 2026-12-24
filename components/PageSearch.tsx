// A page's search over its lists of programs, from a round glass button at its
// top right (user request, 2026-12-24: "a search button at the top right which
// opens a search bar ... in case we have heaps saved"): the trainer's Programs
// page, a group's (its trainers' and its members'), and a gym user's.
//
// The button floats opposite Back, as the Journal's Programs page's does, just
// left of the archive where a page has one (`beside`), and is ✕ while the
// search is open. Opening it takes the page back to its top, where the field
// glides open under the title (RevealWhen), and the keyboard comes up in it.
// Shutting it clears what's typed and takes the keyboard down, so it never
// reopens on an old filter. The keyboard's own down key shuts it too while
// nothing's typed, and leaves the matches up when something is (My Programs'
// way). One component so the three pages can't drift apart.
//
// The page keeps a plain ScrollView in a KeyboardAvoidingView, never a
// KeyboardAwareScrollView, as its cards open in place (ExpandReveal), which a
// Reanimated.ScrollView doesn't reflow for; the field is at the top, clear of
// the keyboard, and the scroll view ending at the keyboard keeps every card in
// reach.
//
// The trainer's own Programs page has a filter in the search's place (user
// request, 2026-12-24): the funnel, the same hook and field with a client to
// pick over the field (components/trainer/ProgramFilter.tsx).

import { useCallback, useRef, useState, type RefObject } from "react";
import { Keyboard, StyleSheet, type ScrollViewInstance, type StyleProp, type TextInputInstance, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import GlassButton from "./GlassButton";
import SearchField from "./SearchField";
import { RevealWhen } from "./ExpandReveal";
import { BACK_LEFT, BACK_SIZE, BACK_TOP } from "./BackButton";
import FunnelIcon from "./icons/FunnelIcon";
import { APP_DARK, APP_LIGHT } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";

/** Between the two round buttons at a page's top right: the search and the archive. */
export const CORNER_GAP = 10;

/** How wide a title's sides are, for `buttons` round buttons at its right, so
 *  it stays centred and clear of them (Back's side as wide). */
export function cornerRoom(buttons: 1 | 2): number {
  return buttons * BACK_SIZE + (buttons - 1) * CORNER_GAP + 4;
}

export type PageSearch = {
  open: boolean;
  query: string;
  setQuery: (text: string) => void;
  inputRef: RefObject<TextInputInstance | null>;
  /** The button's tap: open it, or shut it. */
  toggle: () => void;
  /** For the keyboard's down key (KeyboardDismissButton's onPress). */
  onKeyboardDown: () => void;
};

/** The search's state, for the page that holds the scroll view it searches. */
export function usePageSearch(
  scrollRef: RefObject<ScrollViewInstance | null>,
  { focusOnOpen = true, picked = false, onClear }: {
    /** The keyboard comes up in the field as it opens. Off for a filter,
     *  whose first part is something to pick (the trainer's client). */
    focusOnOpen?: boolean;
    /** Something besides the words is filtering: the keyboard's down key
     *  leaves it open, as it does once something's typed. */
    picked?: boolean;
    /** What else shutting it clears. */
    onClear?: () => void;
  } = {},
): PageSearch {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<TextInputInstance>(null);
  const close = useCallback(() => {
    setQuery("");
    onClear?.();
    Keyboard.dismiss();
    setOpen(false);
  }, [onClear]);
  // The light haptic is the button's (GlassButton).
  const toggle = useCallback(() => {
    if (open) {
      close();
      return;
    }
    setOpen(true);
    // The field is at the page's top, so a page scrolled down goes back to it.
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    // Mounted while shut (RevealWhen), so it takes the keyboard at once.
    if (focusOnOpen) inputRef.current?.focus();
  }, [open, close, scrollRef, focusOnOpen]);
  // Asked before anything is dismissed: once the keyboard drops, nothing is
  // focused any more.
  const onKeyboardDown = useCallback(() => {
    if (inputRef.current?.isFocused() && !query.trim() && !picked) close();
    else Keyboard.dismiss();
  }, [close, query, picked]);
  return { open, query, setQuery, inputRef, toggle, onKeyboardDown };
}

/** The round button, floating at the page's top right. */
export function PageSearchButton({ search, beside = false, disabled = false, filter = false }: {
  search: PageSearch;
  /** Another round button holds the corner (the archive): this one stands just
   *  left of it. */
  beside?: boolean;
  /** Nothing to search yet (the page still loading). */
  disabled?: boolean;
  /** The trainer's filter: the funnel, the app's one filter icon (the
   *  Journal's and a program's weeks'). */
  filter?: boolean;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const label = filter
    ? (search.open ? "Close filter" : "Filter programs")
    : (search.open ? "Close search" : "Search programs");
  return (
    <GlassButton
      onPress={search.toggle}
      size={BACK_SIZE}
      disabled={disabled}
      style={[styles.float, { top: insets.top + BACK_TOP, right: BACK_LEFT + (beside ? BACK_SIZE + CORNER_GAP : 0) }]}
      accessibilityLabel={label}
      accessibilityState={{ expanded: search.open }}
    >
      {search.open
        ? <Ionicons name="close" size={22} color={t.tp} />
        : filter
          ? <FunnelIcon size={18} color={t.tp} />
          : <Ionicons name="search" size={19} color={t.tp} />}
    </GlassButton>
  );
}

/** The field, under the page's title, gliding open and shut. */
export function PageSearchField({ search, style }: { search: PageSearch; style?: StyleProp<ViewStyle> }) {
  return (
    <RevealWhen open={search.open}>
      <SearchField
        inputRef={search.inputRef}
        value={search.query}
        onChangeText={search.setQuery}
        placeholder="Search program names"
        style={[styles.field, style]}
      />
    </RevealWhen>
  );
}

const styles = StyleSheet.create({
  float: { position: "absolute", zIndex: 10 },
  field: { marginBottom: 16 },
});
