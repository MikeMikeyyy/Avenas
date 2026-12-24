// A logged workout's session notes (app/workout-detail.tsx): read in a card,
// and written in that same card.
//
// It was two cards swapped on a tap. The one read had a pencil in a header as
// tall as its title; the one written had a 32pt tick in its header, a text box
// with iOS's own 5pt over its words, and room for three lines. So the title
// dropped 5pt, the words 15, and the card and everything under it was taller
// at once (user report, 2026-12-20: "the session notes header moves and the
// card instantly snaps bigger"). Now there's one:
//
//   - its header is as tall as its corner button, read or written, and the
//     edit button turns into the green tick where it stands (PopInOut)
//   - its words are the text box's all along, in the one colour, and taps go
//     through the box while it's read, so starting to write can't move them
//   - the room under them glides open and shut (GLIDE), and so does each line
//     typed past it, what's under the card moving with it
//
// With no notes it's the Add session notes row, and the card opens out of it.
//
// It's being written while its box has the keyboard, and only then: the tick,
// the keyboard's down key, a tap elsewhere or another field each take the
// keyboard off it, and losing it is what saves it and shuts it (`onDone`), the
// one way for all of them, with what autocorrect did to the last word as the
// keyboard went (`typed`). A tap elsewhere used to leave it open with its tick
// and no keyboard.
//
// Both its buttons are glass, so nothing they're in fades (components/
// GlassButton.tsx): as the card comes and goes over the row, its surface and
// its words fade on their own.
//
// A client's notes, on a trainer's view of their session, are read alone.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, TextInput, View, type TextInputInstance } from "react-native";
import { Pressable } from "./Touchables";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated, {
  Easing, Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withTiming,
} from "react-native-reanimated";

import BounceButton from "./BounceButton";
import GlassButton, { GLASS, GlassSurface } from "./GlassButton";
import NeuCard from "./NeuCard";
import PopInOut, { GLASS_OUT_MS } from "./PopInOut";
import SquarePenIcon from "./SquarePenIcon";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL } from "../constants/theme";
import { cardButton, PILL_SHADOW } from "../constants/buttons";

/** The edit button and the tick that takes its place. The header is as tall,
 *  whichever is there. */
const CORNER_BTN = 32;
/** The Add row's button. */
const ADD_BTN = 40;
/** A line of the notes, and the room there is to write in: three of them. */
const LINE = 22;
const ROOM = LINE * 3;
const RADIUS = 16;
/** The card going to a new height. Fast at first, so a new line typed is never
 *  cut off at the card's foot. */
const GLIDE = { duration: 280, easing: Easing.out(Easing.cubic) };
/** The card coming and going over the Add row. */
const FADE = { duration: 220, easing: Easing.inOut(Easing.quad) };

export default function SessionNotesCard({ value, onChange, onDone, onFocus, readOnly = false, isDark }: {
  value: string;
  onChange: (next: string) => void;
  /** Written: save it, as it's handed here. Called as the card shuts. */
  onDone: (notes: string) => void;
  /** The box has the keyboard (the page scrolls it clear). */
  onFocus: () => void;
  readOnly?: boolean;
  isDark: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const inputRef = useRef<TextInputInstance | null>(null);
  const [writing, setWriting] = useState(false);
  // The card, or the Add row.
  const card = writing || value.trim() !== "";

  // Its height is always set, to the card's or the row's as each is laid out,
  // so nothing that changes in it shows till the glide gets there. Till the
  // first is known it's as tall as what it shows, so it's there at its height
  // from its first frame; after that what's in it is laid out on its own
  // (absolute): in a view of a set height it would measure as that height, not
  // its own (CLAUDE.md).
  const [cardH, setCardH] = useState(0);
  const [rowH, setRowH] = useState(0);
  const wanted = card ? cardH : rowH;
  const [placed, setPlaced] = useState(false);
  if (wanted > 0 && !placed) setPlaced(true);
  const height = useSharedValue(-1);
  useEffect(() => {
    if (wanted <= 0) return;
    height.set(height.get() < 0 ? wanted : withTiming(wanted, GLIDE));
  }, [wanted, height]);
  const heightStyle = useAnimatedStyle(() => {
    const h = height.get();
    return h < 0 ? {} : { height: h };
  });

  // How much of the card there is over the row: the row's words are gone
  // before the card's come.
  const there = useSharedValue(card ? 1 : 0);
  useEffect(() => {
    there.set(withTiming(card ? 1 : 0, FADE));
  }, [card, there]);
  const surfaceStyle = useAnimatedStyle(() => ({ opacity: there.get() }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(there.get(), [0.4, 1], [0, 1], Extrapolation.CLAMP),
  }));
  const wordsStyle = useAnimatedStyle(() => ({
    opacity: interpolate(there.get(), [0.4, 1], [0, 1], Extrapolation.CLAMP),
  }));
  const addStyle = useAnimatedStyle(() => ({
    opacity: interpolate(there.get(), [0, 0.5], [1, 0], Extrapolation.CLAMP),
  }));

  // The words as they were last typed, for the save: autocorrect's change and
  // the box losing the keyboard come together, the second handled before the
  // render the first one makes, so `value` there is the word as mistyped.
  const typed = useRef(value);
  useLayoutEffect(() => { typed.current = value; }, [value]);

  // Whatever was tapped makes the tap's haptic (both buttons do; the card
  // itself, below).
  const write = () => {
    setWriting(true);
    // Once the box takes touches, which this tap's render does.
    setTimeout(() => inputRef.current?.focus(), 0);
  };
  const shut = () => {
    setWriting(false);
    onDone(typed.current);
  };

  if (readOnly) {
    return (
      <NeuCard dark={isDark} radius={RADIUS}>
        <View style={styles.read}>
          <Text style={[styles.title, { color: t.tp }]}>Session Notes</Text>
          <Text style={[styles.note, { color: t.tp }]}>{value.trim()}</Text>
        </View>
      </NeuCard>
    );
  }

  return (
    <Reanimated.View style={[placed ? { height: wanted } : null, heightStyle]}>
      <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, surfaceStyle]}>
        <NeuCard dark={isDark} radius={RADIUS} fill />
      </Reanimated.View>

      <View
        style={[styles.clip, placed || !card ? StyleSheet.absoluteFill : null]}
        pointerEvents={card ? "auto" : "none"}
        accessibilityElementsHidden={!card}
        importantForAccessibility={card ? "auto" : "no-hide-descendants"}
      >
        {/* A tap anywhere on it starts writing. Read, it's one button; written,
            what's in it is each its own. */}
        <Pressable
          style={[styles.card, placed || !card ? styles.alone : null]}
          onLayout={e => setCardH(e.nativeEvent.layout.height)}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            write();
          }}
          disabled={writing}
          accessible={!writing}
          accessibilityRole="button"
          accessibilityLabel={`Session notes: ${value.trim()}`}
          accessibilityHint="Opens them to edit"
        >
          <View style={styles.header}>
            <Reanimated.Text style={[styles.title, { color: t.tp }, titleStyle]}>Session Notes</Reanimated.Text>
            <View style={styles.corner}>
              <View style={styles.alone}>
                <PopInOut shown={card && !writing} leave>
                  <GlassButton
                    size={CORNER_BTN}
                    under={t.cardCtrl}
                    solidStyle={cardButton(t)}
                    shown={GLASS ? card && !writing : undefined}
                    dissolve={GLASS_OUT_MS}
                    onPress={write}
                    accessibilityLabel="Edit session notes"
                  >
                    <SquarePenIcon size={16} color={t.tp} />
                  </GlassButton>
                </PopInOut>
              </View>
              <View style={styles.alone} pointerEvents="box-none">
                <PopInOut shown={writing} leave>
                  <GlassButton
                    brand
                    size={CORNER_BTN}
                    shown={GLASS ? writing : undefined}
                    dissolve={GLASS_OUT_MS}
                    onPress={() => {
                      if (inputRef.current?.isFocused()) Keyboard.dismiss();
                      else shut();
                    }}
                    accessibilityLabel="Save session notes"
                  >
                    <Ionicons name="checkmark" size={18} color={ON_FILL} />
                  </GlassButton>
                </PopInOut>
              </View>
            </View>
          </View>

          <Reanimated.View style={wordsStyle} pointerEvents={writing ? "auto" : "none"}>
            <TextInput
              ref={r => { inputRef.current = r; }}
              style={[styles.note, { color: t.tp }, writing ? styles.room : styles.alone]}
              placeholder="How did the session go? Anything to note..."
              placeholderTextColor={t.ts}
              multiline
              // It grows with its words, so it never scrolls within itself.
              scrollEnabled={false}
              value={value}
              onChangeText={next => {
                typed.current = next;
                onChange(next);
              }}
              onFocus={() => {
                setWriting(true);
                onFocus();
              }}
              onBlur={shut}
              textAlignVertical="top"
            />
            {/* Read, the card is as tall as the words, not the box, which
                keeps a line for each Return left at their end. */}
            {writing ? null : <Text style={[styles.note, styles.unseen]}>{value.trimEnd()}</Text>}
          </Reanimated.View>
        </Pressable>
      </View>

      <View
        style={placed || card ? styles.alone : null}
        onLayout={e => setRowH(e.nativeEvent.layout.height)}
        pointerEvents={card ? "none" : "auto"}
        accessibilityElementsHidden={card}
        importantForAccessibility={card ? "no-hide-descendants" : "auto"}
      >
        <BounceButton onPress={write} accessibilityLabel="Add session notes" accessibilityRole="button">
          <View style={styles.addRow}>
            <View style={styles.addSlot}>
              <PopInOut shown={!card} leave>
                {/* The row bounces as one with its words, so the glass takes
                    no press of its own. */}
                <GlassSurface style={styles.addBtn} solidStyle={PILL_SHADOW} shown={GLASS ? !card : undefined} dissolve={GLASS_OUT_MS}>
                  <Ionicons name="document-text-outline" size={20} color={t.tp} />
                </GlassSurface>
                <View style={styles.addPlus}>
                  <Text style={styles.addPlusText}>+</Text>
                </View>
              </PopInOut>
            </View>
            <Reanimated.Text style={[styles.addLabel, { color: t.ts }, addStyle]}>Add session notes</Reanimated.Text>
          </View>
        </BounceButton>
      </View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  // Laid out on its own, in the corner of what it's in, at its own height.
  alone: { position: "absolute", top: 0, left: 0, right: 0 },
  clip: { borderRadius: RADIUS, overflow: "hidden" },
  // 16 in from NeuCard's 1pt edge, which is drawn behind it here.
  card: { padding: 17 },
  read: { padding: 16, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: CORNER_BTN, marginBottom: 6 },
  title: { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 16 },
  corner: { width: CORNER_BTN, height: CORNER_BTN },
  // No padding: iOS gives a box of several lines 5pt over its words otherwise.
  note: { padding: 0, fontFamily: FontFamily.regular, fontSize: 14, lineHeight: LINE },
  room: { minHeight: ROOM },
  unseen: { opacity: 0 },

  addRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  addSlot: { width: ADD_BTN, height: ADD_BTN },
  addBtn: { width: ADD_BTN, height: ADD_BTN, borderRadius: ADD_BTN / 2, alignItems: "center", justifyContent: "center" },
  addPlus: { position: "absolute", top: -4, right: -6, backgroundColor: ACCT, borderRadius: 7, width: 14, height: 14, alignItems: "center", justifyContent: "center" },
  addPlusText: { color: ON_FILL, fontSize: 10, fontFamily: FontFamily.bold, lineHeight: 14 },
  addLabel: { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 14 },
});
