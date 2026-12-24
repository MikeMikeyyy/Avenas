// components/trainer/SectionSearch.tsx
//
// A search of one section's programs from its heading (user request,
// 2026-12-24: "add a search button on the right side of the 'To review'
// heading (but right aligned on that row) to search by again the person and or
// the name"): TO REVIEW on the trainer's Programs page (app/trainer/
// programs.tsx) and on a group's, for its trainers (app/trainer/group/[id]/
// programs.tsx). One field for both (user decision, 2026-12-24): each word
// typed is in the name of the person who asked, or the group it came through,
// or in the program's (utils/trainerLists.ts textsMatch), so "sam comeback"
// finds Sam's Comeback Plan from Sam.
//
// A small round glass button at the right end of the heading's row, ✕ while
// it's open. The field glides open under the heading (RevealWhen) with the
// keyboard in it, and shutting it clears what's typed and takes the keyboard
// down. The keyboard's own down key shuts it while nothing's typed and leaves
// the matches up when something is, as the page's own search does
// (components/PageSearch.tsx). It works inside that one: the page's search or
// filter picks what every list shows, and this narrows the section's.
//
// The section can be low on the page, where the keyboard comes up over it:
// the page scrolls just far enough to keep the field, and room for a couple
// of its matches, clear of the keyboard and its tools
// (hooks/useFieldAboveKeyboard.ts), as these pages are a plain ScrollView in a
// KeyboardAvoidingView, their cards opening in place.

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  Keyboard, StyleSheet, Text, View, type ScrollViewInstance, type StyleProp, type TextInputInstance, type TextStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

import GlassButton from "../GlassButton";
import SearchField from "../SearchField";
import { RevealWhen } from "../ExpandReveal";
import { DELETE_CIRCLE_SIZE } from "../DeleteCircleButton";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { PILL_SHADOW } from "../../constants/buttons";
import { ABOVE_KEYBOARD_TOOLS } from "../../constants/floatingBars";
import { useTheme } from "../../contexts/ThemeContext";
import { useFieldAboveKeyboard } from "../../hooks/useFieldAboveKeyboard";

/** The button: as tall as the buttons on a card's top line (Review, the bin). */
const BUTTON = DELETE_CIRCLE_SIZE;
/** A section heading's line (12pt), which the row centres on the button. */
const LABEL_LINE = 16;
/** Above every section heading on these pages. */
const HEADING_ABOVE = 24;
/** Under the field, above the keyboard and its tools: room for a couple of its
 *  matches (two shut cards and the gap between). */
const MATCHES_ROOM = 160;

export type SectionSearch = {
  open: boolean;
  query: string;
  setQuery: (text: string) => void;
  inputRef: RefObject<TextInputInstance | null>;
  /** The button's tap: open it, or shut it. */
  toggle: () => void;
  /** For the keyboard's down key while the field has it. */
  onKeyboardDown: () => void;
  /** The field's, so it's kept clear of the keyboard. */
  onFocus: () => void;
};

/** The search's state, for the page that holds the scroll view it's in. */
export function useSectionSearch(scrollRef: RefObject<ScrollViewInstance | null>): SectionSearch {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<TextInputInstance>(null);
  const close = useCallback(() => {
    setQuery("");
    Keyboard.dismiss();
    setOpen(false);
  }, []);
  // The light haptic is the button's (GlassButton).
  const toggle = useCallback(() => {
    if (open) {
      close();
      return;
    }
    setOpen(true);
    // Mounted while shut (RevealWhen), so it takes the keyboard at once.
    inputRef.current?.focus();
  }, [open, close]);
  // Asked before anything is dismissed: once the keyboard drops, nothing is
  // focused any more.
  const onKeyboardDown = useCallback(() => {
    if (inputRef.current?.isFocused() && !query.trim()) close();
    else Keyboard.dismiss();
  }, [close, query]);

  const [kbHeight, setKbHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", e => setKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardWillHide", () => setKbHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const onFocus = useFieldAboveKeyboard(scrollRef, kbHeight, ABOVE_KEYBOARD_TOOLS + MATCHES_ROOM);

  return { open, query, setQuery, inputRef, toggle, onKeyboardDown, onFocus };
}

/** The section's heading, its search button at the right end of its row. The
 *  row is as tall as the button, the heading centred in it at the height every
 *  other heading on the page sits; its cards start a little lower, under the
 *  button. */
export function SectionHeading({ label, search, searchLabel, labelStyle }: {
  label: string;
  search: SectionSearch;
  /** What the button does, for VoiceOver ("Search programs to review"). */
  searchLabel: string;
  /** The page's own heading style, so it reads as every other heading on it. */
  labelStyle: StyleProp<TextStyle>;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={styles.row}>
      <Text style={[labelStyle, { color: t.ts }, styles.label]}>{label}</Text>
      <GlassButton
        onPress={search.toggle}
        size={BUTTON}
        solidStyle={PILL_SHADOW}
        accessibilityLabel={search.open ? "Close search" : searchLabel}
        accessibilityState={{ expanded: search.open }}
      >
        <Ionicons name={search.open ? "close" : "search"} size={search.open ? 18 : 16} color={t.tp} />
      </GlassButton>
    </View>
  );
}

/** The field, under the heading, gliding open and shut, and a line under it
 *  when nothing in the section matches what's typed (`noMatch`). */
export function SectionSearchField({ search, placeholder, noMatch }: {
  search: SectionSearch;
  placeholder: string;
  noMatch?: string | null;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <RevealWhen open={search.open}>
      <SearchField
        inputRef={search.inputRef}
        value={search.query}
        onChangeText={search.setQuery}
        onFocus={search.onFocus}
        placeholder={placeholder}
        style={styles.field}
      />
      {noMatch ? <Text style={[styles.noMatch, { color: t.ts }]}>{noMatch}</Text> : null}
    </RevealWhen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: BUTTON,
    marginTop: HEADING_ABOVE - (BUTTON - LABEL_LINE) / 2,
    // The button clear of the first card under it.
    marginBottom: 6,
  },
  // The row carries the heading's place.
  label: { marginTop: 0, marginBottom: 0 },
  field: { marginTop: 4, marginBottom: 12 },
  noMatch: { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", marginTop: 4, marginBottom: 8 },
});
