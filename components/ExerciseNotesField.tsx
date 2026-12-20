// An exercise's notes box, with last time's note offered over it, and the
// parts the session notes use for last session's.
//
// Shared by the Workout tab and log-workout, which had drawn the same hint and
// chip twice and would otherwise drift.
//
// The note from the last session of this exercise (utils/workout.ts
// buildPrevNoteLookup) stands in a card of its own over the box (LastNoteCard):
// a pale wash of the sky, a dot and "Previous Note" in it (user request,
// 2026-12-20), the note in the page's
// own ink (prevNoteColors; user pick, 2026-12-20, B of four looks tried on the
// phone). It had been the empty box's greyed placeholder, "Previous:" beside
// the heading, and at the foot of the card under the sets it blended in and
// was forgotten ("I always forget if I had a note").
//
// It's reference only: nothing in the card is the box's value, so leaving it
// alone carries nothing into this session. Its two buttons are glass (user
// request, the same day):
//
//   REUSE  in the card, while the box is empty: puts the note in the box, to
//          keep or edit, and the card goes, its note being in the box now.
//   UNDO   beside the box, where the chip used to be, while the box holds
//          exactly that reused note: empties it again, and the card comes
//          back. Typing makes the text yours and the Undo goes, since undoing
//          would throw your edits away too; the card stays away (its note is
//          in the box, edited) until the box is emptied.
//
// The card stays while you write a note of your own, last time's still there
// to go by, and Reuse leaves it (the box isn't empty). So nothing moves while
// you type: the card comes and goes on a tap, or when the box is emptied.
// Which of them shows is useLastNote's, the session's card using it too.
//
// What shows is worked out from the text, so a draft restored after the app
// was killed shows the right card and button. The one thing kept is that the
// box's words came from Reuse, once they're edited, for as long as the field
// is drawn: a restored edit reads as a note of your own, the card over it.
//
// Both come and go in motion, never at once (user request): the card opens
// and closes to its height, its words and wash fading; the buttons grow in
// with a little pop and shrink away (PopInOut). Never by fading anything the
// glass is on, which draws wrongly under any opacity (components/GlassButton).
//
// LAST SESSION'S note (the session notes, buildPrevSessionNote) is the same
// card at the top of the Workout tab, "Previous Legs Session Notes" (the
// day's name; user request, the same day), its Reuse putting it in
// the Session Notes card, which is out of sight (user request, 2026-12-20:
// "add that somewhere at the top"; app/(tabs)/workout.tsx). The Session Notes
// card itself keeps last session's note as its empty box's placeholder,
// "Previous:" beside its title (PrevNoteTag, prevNotePlaceholder), with
// Reuse and Undo in one glass button at its top right (ReuseNoteChip).
//
// A note borrowed from another day (the exercise never noted on this one;
// utils/workout.ts buildPrevNoteLookup) says where in the card, "Previous
// Note from Upper Lower", unless the card's own line already names the same session
// (user request, 2026-11-25).

import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from "react-native";
import Reanimated, {
  Easing, Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withTiming,
} from "react-native-reanimated";

import GlassButton, { GLASS } from "./GlassButton";
import PopInOut, { GLASS_OUT_MS } from "./PopInOut";
import ReuseIcon from "./icons/ReuseIcon";
import UndoIcon from "./icons/UndoIcon";
import { APP_DARK, APP_LIGHT, FontFamily, prevNoteColors } from "../constants/theme";
import { cardButton } from "../constants/buttons";

/** Both icons, one size: the pair are mirror images in the same 16×16 box, so
 *  flipping between them can't change a button's height or width. */
const CHIP_ICON = 12;

/** Reuse and Undo: a small glass pill, its words' line and 7 above and below. */
const NOTE_BTN_H = 30;
/** The card's title's line: its first one sits level with Reuse. */
const LABEL_LINE = 16;
/** Under an exercise's card, over its box's heading. Closes with the card. */
const CARD_GAP = 10;
/** The card opening and closing to its height. */
const CARD_MOTION = { duration: 300, easing: Easing.inOut(Easing.cubic) };

/** The empty box's placeholder: last time's note when there is one, else the
 *  box's own prompt. What it is ("Previous") is said by PrevNoteTag beside the
 *  box's heading, not inside the box. The Session Notes card's. */
export function prevNotePlaceholder(prevNote: string | undefined, prompt: string, editable = true): string {
  return editable && prevNote ? prevNote : prompt;
}

/** "Previous:", in grey beside a notes box's heading, while the box's
 *  placeholder is last time's note: exactly when it's empty and there is one.
 *  Gone once there's text in the box, reused or typed, because then the grey
 *  words it labelled are gone too. Sits on the heading's baseline, so the
 *  heading row can be `alignItems: "baseline"` at any heading size. `from`
 *  names where a borrowed note came from (utils/workout.ts prevFromName); a
 *  program's name wraps, never cut short. The Session Notes card's. */
export function PrevNoteTag({ value, prevNote, from, editable = true, isDark }: {
  value: string;
  prevNote?: string;
  from?: string;
  editable?: boolean;
  isDark: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  if (!editable || !prevNote || value !== "") return null;
  return <Text style={[styles.prevTag, { color: t.ts }]}>{from ? `Previous from ${from}:` : "Previous:"}</Text>;
}

/** Which of last time's note's parts a notes box shows (the file's header):
 *  the card while the note isn't in the box, Reuse while the box is empty,
 *  Undo while it holds exactly the note. `reuse` puts it in, remembering it
 *  came from Reuse, so an edit to it keeps the card away; `undo` empties the
 *  box. `cardNote` is what the card says, kept as it closes, so a note that's
 *  gone (a swap's) still shows on its way out; empty, there's no card. */
export function useLastNote(value: string, onChange: (next: string) => void, prevNote: string | undefined, editable = true) {
  const offered = editable && !!prevNote;
  const empty = value.trim() === "";
  // The note put in the box by Reuse, kept while the box has words. Emptied,
  // the note's offered again.
  const [reused, setReused] = useState<string | null>(null);
  if (reused !== null && empty) setReused(null);
  const inBox = offered && !empty && (value === prevNote || reused === prevNote);
  const [cardNote, setCardNote] = useState(prevNote ?? "");
  if (prevNote && prevNote !== cardNote) setCardNote(prevNote);
  return {
    cardNote,
    cardShown: offered && !inBox,
    canReuse: offered && empty,
    canUndo: offered && value === prevNote,
    reuse: () => {
      if (!prevNote) return;
      setReused(prevNote);
      onChange(prevNote);
    },
    undo: () => onChange(""),
  };
}

/** Reuse or Undo itself: a small glass pill on the card's pale button colour
 *  (as the Message button on a trainer's card), cardButton's fill and
 *  hairline below iOS 26. What's on it is in t.tp. */
function NoteButton({ shown, label, onPress, isDark, children }: {
  /** False as it goes: its glass dissolves (PopInOut shrinks it). */
  shown: boolean;
  label: string;
  onPress: () => void;
  isDark: boolean;
  children: ReactNode;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <GlassButton
      pill
      size={NOTE_BTN_H}
      under={t.cardCtrl}
      solidStyle={cardButton(t)}
      // Below iOS 26 the solid button keeps its fill, and fades with PopInOut.
      shown={GLASS ? shown : undefined}
      dissolve={GLASS_OUT_MS}
      contentStyle={styles.btnContent}
      onPress={onPress}
      accessibilityLabel={label}
    >
      {children}
    </GlassButton>
  );
}

/** The Session Notes card's Reuse while its box is empty and Undo while it
 *  holds exactly last session's note, one glass button that flips between the
 *  two and grows in and shrinks away when there's neither. */
export function ReuseNoteChip({ value, onChange, prevNote, editable = true, onReuse, shown = true, isDark }: {
  value: string;
  onChange: (next: string) => void;
  prevNote?: string;
  editable?: boolean;
  /** Reuse, tapped. Left out, the note goes in by `onChange`; the Workout tab
   *  passes useLastNote's, so its Previous Session Notes card knows it was reused. */
  onReuse?: () => void;
  /** False while what it's on is going (the Session Notes card closing, which
   *  fades): its glass dissolves first, as glass can't be faded. */
  shown?: boolean;
  isDark: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const offer = editable && !!prevNote;
  const now = !offer ? null : value.trim() === "" ? "reuse" : value === prevNote ? "undo" : null;
  // What it says, kept as it shrinks away.
  const [says, setSays] = useState<"reuse" | "undo">(now ?? "reuse");
  if (now && now !== says) setSays(now);
  const reusing = says === "reuse";

  return (
    <PopInOut shown={now !== null} leave>
      <NoteButton
        shown={shown && now !== null}
        label={reusing ? "Reuse last time's note" : "Undo reusing last time's note"}
        onPress={reusing ? (onReuse ?? (() => { if (prevNote) onChange(prevNote); })) : () => onChange("")}
        isDark={isDark}
      >
        {reusing ? <ReuseIcon size={CHIP_ICON} color={t.tp} /> : <UndoIcon size={CHIP_ICON} color={t.tp} />}
        {/* The same width saying either, so it doesn't shrink under the thumb
            as it flips to Undo: "Reuse", the longer word, is always laid out,
            and hidden under "Undo" laid over it at its right. */}
        <View>
          <Text style={[styles.btnText, { color: t.tp, opacity: reusing ? 1 : 0 }]}>Reuse</Text>
          {!reusing ? <Text style={[styles.btnText, styles.btnTextOver, { color: t.tp }]}>Undo</Text> : null}
        </View>
      </NoteButton>
    </PopInOut>
  );
}

/** Last time's note in its card: open while `shown`, closing to nothing when
 *  it isn't (CARD_MOTION), its words and wash fading as it goes. The card
 *  isn't faded itself, the glass Reuse being on it. Over an exercise's box,
 *  and at the top of the Workout tab for last session's. */
export function LastNoteCard({ shown, note, label, canReuse, onReuse, gap = CARD_GAP, radius = 16, isDark }: {
  shown: boolean;
  note: string;
  /** "Previous Note", "Previous Note from Upper Lower", "Previous Legs
   *  Session Notes". Wraps, never cut short. */
  label: string;
  /** The box is empty, so there's room for the note in it. */
  canReuse: boolean;
  onReuse: () => void;
  /** The room under it, closing with it. */
  gap?: number;
  radius?: number;
  isDark: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { wash, mark, ink } = prevNoteColors(isDark);

  // 1 open, 0 shut, turning from wherever it's got to.
  const open = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    open.set(withTiming(shown ? 1 : 0, CARD_MOTION));
  }, [shown, open]);

  // Its height as laid out, which it opens to. The first time it's drawn open
  // it's laid out in place, so its first frame is its height; after that, and
  // whenever it's shut, it's laid out on its own (absolute), so it can be
  // measured at its full height while it's 0 high (CLAUDE.md).
  const natural = useSharedValue(0);
  const [measured, setMeasured] = useState(false);
  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h <= 0) return;
    natural.set(h);
    if (!measured) setMeasured(true);
  };

  const clipStyle = useAnimatedStyle(() => {
    const o = open.get();
    const h = natural.get();
    return h > 0 ? { height: h * o, marginBottom: gap * o } : { marginBottom: gap * o };
  });
  // The wash stays while it closes and goes at the end; the words go first,
  // and come back last as it opens.
  const washStyle = useAnimatedStyle(() => ({
    opacity: interpolate(open.get(), [0, 0.6], [0, 1], Extrapolation.CLAMP),
  }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(open.get(), [0.5, 1], [0, 1], Extrapolation.CLAMP),
  }));
  const noteStyle = useAnimatedStyle(() => ({
    opacity: interpolate(open.get(), [0.5, 1], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <Reanimated.View
      style={[styles.cardClip, { borderRadius: radius }, clipStyle]}
      pointerEvents={shown ? "box-none" : "none"}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
    >
      <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: wash }, washStyle]} />
      <View style={[styles.card, measured || !shown ? styles.cardAlone : null]} onLayout={onLayout}>
        <View style={styles.cardTop}>
          <Reanimated.View style={[styles.cardTitle, titleStyle]}>
            <View style={[styles.dot, { backgroundColor: mark }]} />
            <Text style={[styles.cardLabel, { color: ink }]}>{label}</Text>
          </Reanimated.View>
          <PopInOut shown={shown && canReuse}>
            <NoteButton shown={shown && canReuse} label="Reuse last time's note" onPress={onReuse} isDark={isDark}>
              <ReuseIcon size={CHIP_ICON} color={t.tp} />
              <Text style={[styles.btnText, { color: t.tp }]}>Reuse</Text>
            </NoteButton>
          </PopInOut>
        </View>
        <Reanimated.Text style={[styles.cardNote, { color: t.tp }, noteStyle]}>{note}</Reanimated.Text>
      </View>
    </Reanimated.View>
  );
}

export default function ExerciseNotesField({ value, onChange, prevNote, prevFrom, editable = true, onFocus, isDark }: {
  value: string;
  onChange: (next: string) => void;
  /** Last session's note for this exercise, or undefined when there isn't one. */
  prevNote?: string;
  /** Where that note came from when it's another day's and the card's line
   *  doesn't already say. */
  prevFrom?: string;
  /** False on a finished, locked workout: no card, no Reuse or Undo. */
  editable?: boolean;
  onFocus?: () => void;
  isDark: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const last = useLastNote(value, onChange, prevNote, editable);

  return (
    <>
      {last.cardNote ? (
        <LastNoteCard
          shown={last.cardShown}
          note={last.cardNote}
          label={prevFrom ? `Previous Note from ${prevFrom}` : "Previous Note"}
          canReuse={last.canReuse}
          onReuse={last.reuse}
          isDark={isDark}
        />
      ) : null}
      <Text style={[styles.label, { color: t.tp }]}>Notes</Text>
      <View style={styles.row}>
        <TextInput
          style={[styles.input, { color: t.tp }]}
          placeholder="Add exercise notes..."
          placeholderTextColor={t.ts}
          value={value}
          editable={editable}
          onChangeText={onChange}
          onFocus={onFocus}
          multiline
          textAlignVertical="top"
        />
        <PopInOut shown={last.canUndo} leave>
          <NoteButton shown={last.canUndo} label="Undo reusing last time's note" onPress={last.undo} isDark={isDark}>
            <UndoIcon size={CHIP_ICON} color={t.tp} />
            <Text style={[styles.btnText, { color: t.tp }]}>Undo</Text>
          </NoteButton>
        </PopInOut>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: FontFamily.semibold, fontSize: 13, marginBottom: 6 },
  prevTag: { flexShrink: 1, fontFamily: FontFamily.regular, fontSize: 12 },
  // Undo sits at the right of the box, pinned to its first line, so a long
  // note wraps beneath the start of the text rather than squeezing the button.
  row:   { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  input: { flex: 1, fontFamily: FontFamily.regular, fontSize: 13, minHeight: 36, lineHeight: 20 },
  // Reuse and Undo.
  btnContent: { gap: 4, paddingHorizontal: 12 },
  btnText: { fontFamily: FontFamily.semibold, fontSize: 12 },
  // "Undo" laid over the hidden "Reuse", pinned right within its width.
  btnTextOver: { position: "absolute", top: 0, right: 0 },
  // Last time's card: its wash and corners, clipping what's in it as it
  // closes. Reuse sits 8 in from its top right corner, the words 12 in.
  cardClip: { overflow: "hidden" },
  card: { paddingLeft: 12, paddingRight: 8, paddingTop: 8, paddingBottom: 12 },
  // Laid out on its own, at its own height, whatever the card's is now.
  cardAlone: { position: "absolute", top: 0, left: 0, right: 0 },
  // A title that wraps (a long day's name) goes onto a second line beside
  // Reuse, never under it: the title takes the room the button leaves. Its
  // first line, the dot and Reuse stay level, the rest of it below.
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 8, minHeight: NOTE_BTN_H },
  cardTitle: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: 6, paddingTop: (NOTE_BTN_H - LABEL_LINE) / 2 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: (LABEL_LINE - 8) / 2 },
  // A program's or day's name wraps, never cut short.
  cardLabel: { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 12, lineHeight: LABEL_LINE },
  cardNote: { marginTop: 2, paddingRight: 4, fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 19 },
});
