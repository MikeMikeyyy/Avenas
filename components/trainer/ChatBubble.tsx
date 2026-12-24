// A single chat bubble.
//   - mine: right-aligned, the thread's gradient (green in a chat with one
//     person, orchid in a group's: user decision, 2026-10-22, the Chat Redesign
//     canvas), white text, a soft glow in its own colour.
//   - theirs: left-aligned neutral surface, primary text, a faint shadow on a
//     light page.
//
// Messages from one person in a row are a RUN (ChatThreadView's RunPlace):
// they sit close, with the corners on the sender's side tucked in after the
// first; a group's sender name shows on the first only, and the face and the
// time on the last only. A message on its own is a run of one, and reads as
// every bubble did before.
// The gradient is the bubble background (not masked text), so it reads as a
// solid Instagram-style blend behind the message.
//
// In a GROUP thread a received bubble also carries its author (`senderName` +
// optional photo), because the thread has many senders. 1:1 threads pass
// neither and render exactly as before.
//
// A DELETED message (migration 0031) keeps its place and its side, but drops
// its fill: a quiet outlined bubble that says who deleted it, so it can't be
// mistaken for something that was said. It takes no hold: there's nothing
// left in it to react to, answer, copy or report. One DELETED FOR ME (0078;
// user request, 2026-12-06, after Instagram's) is drawn the same way, saying
// so, with Undo in it: a tap brings it back, whenever.
//
// While the thread is ticking messages to delete for me
// (components/trainer/SelectableMessageRow.tsx), the bubble says where its
// middle is in its row (`onBubbleCenter`), so the tick beside it lines up.
//
// HOLDING a message (user request, 2026-12-02, after Instagram's) opens what
// can be done with it over the page (components/trainer/MessageHoldMenu.tsx):
// `onHold` hands over where the bubble is on screen, and the menu draws a copy
// of it there (`lifted`: the bubble alone, beside its face in a group, at the
// width it has here) while this one is `held`, kept in place but not drawn. A
// tap does nothing; VoiceOver's activate opens the menu, as a hold does. The
// bubble is the target, never the row: the row spans the thread, and a
// row-wide target opened a message from the empty space beside a short one.
//
// A REPLY (0072) carries the message it answers over it (`quote`: who answered
// whom, and the words answered, a tap away from scrolling to them), and
// REACTIONS sit in a pill on the bubble's foot, its most used emoji and how
// many; a tap on it says who reacted with what.
//
// A message SENT FROM THE BOX (user request, 2026-12-10, after Instagram's)
// flies in from the box to its place: the thread draws a copy of the bubble
// flying (ChatThreadView) while this one is `arriving`, laid out where it'll
// be but not drawn, and says where it is on screen as it's laid out
// (`onPlaced`); its time and a reply's quote fade in once it lands
// (ArrivalFade). Still on its way, its time says "Sending…".

import { type ReactNode, useRef } from "react";
import { View, Text, StyleSheet, type ViewInstance } from "react-native";
import { Pressable } from "../Touchables";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";

import Avatar from "../Avatar";
import { APP_DARK, APP_LIGHT, FontFamily, ON_FILL } from "../../constants/theme";
import { sentGradient, type ChatMessage, type ChatTone } from "../../constants/chat";
import { useTheme } from "../../contexts/ThemeContext";
import { clockTime, reactionSummary } from "../../utils/chatMessages";
import ProgramMessageCard, { type ProgramCardStatus } from "./ProgramMessageCard";
import MediaMessageBubble from "./MediaMessageBubble";
import VoiceMessageBubble from "./VoiceMessageBubble";
import ArrivalFade from "./ArrivalFade";
import type { RunPlace } from "./ChatThreadView";

/** A bubble's corners: round, but tucked in on the sender's side, below the
 *  first of a run and at the tail. */
const BIG = 20;
const SMALL = 6;
/** The room round a bubble's words: where they start in it, for the copy
 *  flying in from the box, whose words start where the box's were. */
export const BUBBLE_PAD_X = 14;
export const BUBBLE_PAD_Y = 10;
/** A group's face beside a received bubble, and the gap to it. */
export const BUBBLE_FACE = 28;
export const BUBBLE_FACE_GAP = 8;
/** How far the reactions pill comes up over the bubble's foot. */
const PILL_OVERLAP = 8;

/** Where a bubble is on screen, as the hold menu needs it. */
export type BubbleFrame = { x: number; y: number; width: number; height: number };

/** Over a reply: who answered whom, and the words answered. */
export type BubbleQuote = { label: string; text: string };

interface Props {
  msg: ChatMessage;
  /** Group threads only: the author of a RECEIVED message. Omitted in 1:1. */
  senderName?: string;
  /** Their user id: their face takes their own colour, as everywhere else. */
  senderId?: string;
  senderPhotoUri?: string;
  senderInitials?: string;
  /** Who wrote a received message, for "Message deleted by …" in a 1:1 thread,
   *  where there's no senderName. A group's senderName wins when present. */
  authorName?: string;
  /** The thread's colour for my own messages. */
  tone?: ChatTone;
  /** Its place in a run of one person's messages; alone by default. */
  run?: RunPlace;
  /** Holding the bubble: where it is on screen. Ignored for a deleted message. */
  onHold?: (frame: BubbleFrame) => void;
  /** Lifted out over the page by the hold menu: kept in place, not drawn. */
  held?: boolean;
  /** The hold menu's copy: the bubble alone (and a group's face beside it),
   *  at the width it has in the thread, so its words wrap the same. */
  lifted?: { width: number };
  /** A reply's: the message it answers. */
  quote?: BubbleQuote;
  onQuotePress?: () => void;
  /** A tap on the reactions pill. */
  onReactionsPress?: () => void;
  /** A program's message (0073): where it stands for me and what it can do,
   *  drawn as its card (ProgramMessageCard) in place of the words. */
  program?: ProgramCardStatus;
  /** A tap on the bubble: a program's opens the program. */
  onOpen?: () => void;
  /** A photo's or video's picture (0074): the photo, or the video's first
   *  frame, through its signed link. */
  mediaUri?: string;
  /** A tap on a photo or video: it opens full screen (the thread's). */
  onOpenMedia?: () => void;
  /** Where the bubble's middle is, down from the top of its row (its margin
   *  included), as it's laid out: for the tick beside it while ticking. */
  onBubbleCenter?: (y: number) => void;
  /** Deleted for me: Undo, a tap on it. */
  onUndoDelete?: () => void;
  /** Undo needs the server, which isn't there: it fades. */
  undoOffline?: boolean;
  /** Sent from the box: flying in (true; the thread's copy stands in for it,
   *  so it's laid out but not drawn), or just landed (false: its time and a
   *  reply's quote fade in). Every other message: left out. */
  arriving?: boolean;
  /** Where the bubble is on screen, as it's laid out: where the copy flying
   *  in from the box lands. */
  onPlaced?: (frame: BubbleFrame) => void;
}

export default function ChatBubble({
  msg, senderName, senderId, senderPhotoUri, senderInitials, authorName, tone = "green", run,
  onHold, held, lifted, quote, onQuotePress, onReactionsPress, program, onOpen, mediaUri, onOpenMedia,
  onBubbleCenter, onUndoDelete, undoOffline, arriving, onPlaced,
}: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const bubbleRef = useRef<ViewInstance>(null);
  const first = run?.first ?? true;
  const last = run?.last ?? true;
  const grad = sentGradient(tone);
  // Close inside a run, apart between runs.
  const rowGap = { marginTop: first ? 6 : 1, marginBottom: last ? 6 : 1 };
  const corners = msg.mine
    ? { borderTopLeftRadius: BIG, borderTopRightRadius: first ? BIG : SMALL, borderBottomRightRadius: SMALL, borderBottomLeftRadius: BIG }
    : { borderTopLeftRadius: first ? BIG : SMALL, borderTopRightRadius: BIG, borderBottomRightRadius: BIG, borderBottomLeftRadius: SMALL };
  const avatar = (
    <Avatar
      uri={senderPhotoUri}
      initials={senderInitials || (senderName ?? "").slice(0, 2).toUpperCase()}
      size={BUBBLE_FACE}
      colorKey={senderId}
      textStyle={styles.senderInitials}
    />
  );
  // A group's received bubble keeps the face's column on every message of a
  // run, so they line up, with the face itself on the last.
  const face = senderName ? (last ? avatar : <View style={styles.faceSpace} />) : null;

  if (msg.deleted) {
    const who = senderName ?? authorName;
    const label = msg.mine ? "You deleted this message" : who ? `Message deleted by ${who}` : "This message was deleted";
    return (
      <View style={[styles.row, rowGap, { justifyContent: msg.mine ? "flex-end" : "flex-start" }]}>
        {!msg.mine ? face : null}
        <View style={[styles.wrap, !msg.mine && senderName ? styles.wrapWithAvatar : null]}>
          {!msg.mine && senderName && first ? (
            <Text style={[styles.senderName, { color: t.ts }]} numberOfLines={1}>{senderName}</Text>
          ) : null}
          <View
            style={[styles.bubble, corners, styles.deleted, { borderColor: t.div }]}
            accessibilityLabel={label}
          >
            <Ionicons name="ban-outline" size={14} color={t.ts} />
            <Text style={[styles.deletedText, { color: t.ts }]}>{label}</Text>
          </View>
          {last ? (
            <Text style={[styles.time, { color: t.ts, textAlign: msg.mine ? "right" : "left" }]}>{clockTime(msg.sentAtISO)}</Text>
          ) : null}
        </View>
      </View>
    );
  }

  if (msg.deletedForMe) {
    // Deleted for me: in its place on its sender's side, as quiet as a
    // deleted message, and Undo in it, there whenever it's wanted back.
    return (
      <View style={[styles.row, rowGap, { justifyContent: msg.mine ? "flex-end" : "flex-start" }]}>
        {!msg.mine ? face : null}
        <View style={[styles.wrap, !msg.mine && senderName ? styles.wrapWithAvatar : null]}>
          {!msg.mine && senderName && first ? (
            <Text style={[styles.senderName, { color: t.ts }]} numberOfLines={1}>{senderName}</Text>
          ) : null}
          <Pressable
            onPress={onUndoDelete}
            disabled={!onUndoDelete}
            style={({ pressed }) => [styles.bubble, corners, styles.deleted, { borderColor: t.div }, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Message deleted for you. Undo"
            accessibilityHint="Brings the message back"
          >
            <Ionicons name="trash-outline" size={14} color={t.ts} />
            <Text style={[styles.deletedText, styles.deletedForMeText, { color: t.ts }]}>Message deleted for you</Text>
            <Text style={[styles.undo, { color: t.tp }, undoOffline && styles.undoOffline]}>Undo</Text>
          </Pressable>
          {last ? (
            <Text style={[styles.time, { color: t.ts, textAlign: msg.mine ? "right" : "left" }]}>{clockTime(msg.sentAtISO)}</Text>
          ) : null}
        </View>
      </View>
    );
  }

  /** Words in the bubble: mine on the thread's gradient, theirs on the
   *  neutral surface. */
  const words = (text: string) => (msg.mine ? (
    // The glow on an outer view: the gradient clips its corners, and a view
    // that clips casts no shadow.
    <View style={[corners, styles.glow, { shadowColor: grad[1] }]}>
      <LinearGradient
        colors={grad}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.bubble, corners, styles.clip]}
      >
        <Text style={styles.mineText}>{text}</Text>
      </LinearGradient>
    </View>
  ) : (
    <View style={[
      styles.bubble,
      corners,
      { backgroundColor: isDark ? t.ctrl : APP_LIGHT.ctrl },
      !isDark && styles.theirsShadow,
    ]}>
      <Text style={[styles.theirsText, { color: t.tp }]}>{text}</Text>
    </View>
  ));

  const attachment = msg.attachment;
  const bubble = attachment?.kind === "program" ? (
    // A program sent in the chat: its card, both sides alike, on the bubble's
    // corners (0073).
    <ProgramMessageCard
      attachment={attachment}
      tone={tone}
      style={corners}
      otherName={program?.otherName ?? authorName ?? senderName ?? ""}
      {...program}
    />
  ) : attachment?.kind === "voice" ? (
    // A voice message (0076): play, how far through, its length.
    <VoiceMessageBubble id={msg.id} attachment={attachment} mine={msg.mine} tone={tone} sending={msg.sending} style={corners} />
  ) : attachment ? (
    // A photo or video (0074), the note sent with it in words under it.
    <View style={[styles.mediaStack, { alignItems: msg.mine ? "flex-end" : "flex-start" }]}>
      <MediaMessageBubble
        attachment={attachment}
        uri={mediaUri ?? (attachment.kind === "video" ? attachment.local?.thumb : attachment.local?.uri)}
        sending={msg.sending}
        style={corners}
      />
      {attachment.note ? words(attachment.note) : null}
    </View>
  ) : words(msg.text);

  // The hold menu's copy: no name, quote, pill or time, which the menu's own
  // rows stand in for.
  if (lifted) {
    return (
      <View style={styles.liftRow}>
        {!msg.mine && senderName ? avatar : null}
        <View style={{ width: lifted.width }}>{bubble}</View>
      </View>
    );
  }

  const hold = () => {
    if (!onHold) return;
    bubbleRef.current?.measureInWindow((x, y, width, height) => onHold({ x, y, width, height }));
  };
  /** Where it is on screen, for the copy flying in from the box. */
  const place = () => {
    if (!onPlaced) return;
    bubbleRef.current?.measureInWindow((x, y, width, height) => onPlaced({ x, y, width, height }));
  };
  /** Its time and a reply's quote: as ever, or, sent from the box, hidden
   *  while it flies in and faded in as it lands. */
  const landing = (node: ReactNode) => (arriving === undefined ? node : <ArrivalFade arriving={arriving}>{node}</ArrivalFade>);
  /** A tap: a program opens, a photo or video opens full screen; words do
   *  nothing (a hold is their menu). */
  const tap = onOpen ?? onOpenMedia;

  const summary = reactionSummary(msg.reactions);
  const reactionWords = `${summary.total} ${summary.total === 1 ? "reaction" : "reactions"}, ${summary.emoji.join(" ")}`;

  return (
    <View style={[styles.row, rowGap, { justifyContent: msg.mine ? "flex-end" : "flex-start" }, held && styles.held]}>
      {!msg.mine ? face : null}
      <View style={[styles.wrap, !msg.mine && senderName ? styles.wrapWithAvatar : null]}>
        {/* The quote's line names the sender already. */}
        {!msg.mine && senderName && first && !quote ? (
          <Text style={[styles.senderName, { color: t.ts }]} numberOfLines={1}>{senderName}</Text>
        ) : null}
        {quote ? landing(
          <Pressable
            onPress={onQuotePress}
            style={[styles.quoteWrap, { alignItems: msg.mine ? "flex-end" : "flex-start" }]}
            accessibilityRole="button"
            accessibilityLabel={`${quote.label}: ${quote.text}`}
            accessibilityHint="Shows the message answered"
          >
            <View style={styles.quoteLabelRow}>
              <Ionicons name="arrow-undo" size={11} color={t.ts} />
              <Text style={[styles.quoteLabel, { color: t.ts }]} numberOfLines={1}>{quote.label}</Text>
            </View>
            <View style={[styles.quoteBox, corners, { backgroundColor: t.field, borderColor: t.div }]}>
              <Text style={[styles.quoteText, { color: t.ts }]} numberOfLines={2}>{quote.text}</Text>
            </View>
          </Pressable>,
        ) : null}
        <Pressable
          onPress={tap}
          onLongPress={hold}
          delayLongPress={300}
          disabled={!onHold && !tap}
          // A program's card isn't dimmed: its buttons are glass, which can't
          // be in anything fading. Its tap opens it, which is answer enough.
          style={({ pressed }) => (pressed && msg.attachment?.kind !== "program" ? styles.pressed : null)}
          accessibilityRole="button"
          accessibilityLabel={msg.text}
          accessibilityHint="Opens reactions, reply, copy, delete and report"
          accessibilityActions={[{ name: "activate" }, { name: "longpress" }]}
          // A program's or a photo's activate opens it; any other, the
          // message's menu.
          onAccessibilityAction={e => (e.nativeEvent.actionName === "activate" && tap ? tap() : hold())}
          // Its middle, in its row: the wrap is the row's tallest child, so
          // it starts at the row's top, under the row's own margin.
          onLayout={onBubbleCenter
            ? e => onBubbleCenter(rowGap.marginTop + e.nativeEvent.layout.y + e.nativeEvent.layout.height / 2)
            : undefined}
        >
          {/* Flying in from the box, the thread's copy is what's drawn. */}
          <View
            ref={bubbleRef}
            collapsable={false}
            style={arriving ? styles.held : undefined}
            onLayout={onPlaced ? place : undefined}
          >
            {bubble}
          </View>
        </Pressable>
        {summary.total > 0 ? (
          <Pressable
            onPress={onReactionsPress}
            disabled={!onReactionsPress}
            hitSlop={6}
            style={[styles.pillWrap, msg.mine ? styles.pillMine : styles.pillTheirs]}
            accessibilityRole="button"
            accessibilityLabel={reactionWords}
            accessibilityHint="Shows who reacted"
          >
            {/* A ring in the page's colour cuts the pill out of the bubble. */}
            <View style={[styles.pill, { backgroundColor: t.nav, borderColor: t.bg }]}>
              <Text style={styles.pillEmoji}>{summary.emoji.join("")}</Text>
              {summary.total > 1 ? <Text style={[styles.pillCount, { color: t.ts }]}>{summary.total}</Text> : null}
            </View>
          </Pressable>
        ) : null}
        {last ? landing(
          <Text style={[styles.time, { color: t.ts, textAlign: msg.mine ? "right" : "left" }]}>
            {msg.sending ? "Sending…" : clockTime(msg.sentAtISO)}
          </Text>,
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row:        { width: "100%", flexDirection: "row", alignItems: "flex-end", gap: BUBBLE_FACE_GAP },
  // In the thread while its copy is lifted over the page.
  held:       { opacity: 0 },
  // The face's column, kept on a run's earlier messages so they line up.
  faceSpace:  { width: BUBBLE_FACE },
  wrap:       { maxWidth: "78%" },
  // The avatar eats horizontal room, so a group bubble gets a slightly
  // narrower ceiling to keep the right-hand gutter consistent with 1:1.
  wrapWithAvatar: { maxWidth: "72%" },
  liftRow:    { flexDirection: "row", alignItems: "flex-end", gap: BUBBLE_FACE_GAP },
  senderName:     { fontFamily: FontFamily.semibold, fontSize: 11, marginBottom: 3, marginHorizontal: 4 },
  senderInitials: { fontFamily: FontFamily.bold, fontSize: 10 },
  bubble:     { paddingHorizontal: BUBBLE_PAD_X, paddingVertical: BUBBLE_PAD_Y },
  clip:       { overflow: "hidden" },
  // A fade, never a scale: the hold measures the bubble while it's pressed,
  // and a scaled one measured narrower, so the lifted copy's words wrapped
  // differently.
  pressed:    { opacity: 0.8 },
  // A photo or video and the note under it.
  mediaStack: { gap: 2 },
  // My bubble's soft glow, in its own colour (shadowColor, per tone).
  glow:       { shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.35, shadowRadius: 8 },
  // Theirs on a light page: just enough to lift white off the background.
  theirsShadow: { shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3 },
  mineText:   { color: ON_FILL, fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 21 },
  theirsText: { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21 },
  time:       { fontFamily: FontFamily.regular, fontSize: 10, marginTop: 3, marginHorizontal: 4 },

  // A reply's quote: its line, then the words answered in a faded bubble, a
  // little apart from the reply under it (user request, 2026-12-03: it used
  // to tuck under the reply's top, the two reading as one).
  quoteWrap:     { marginBottom: 4 },
  quoteLabelRow: { flexDirection: "row", alignItems: "center", gap: 4, marginHorizontal: 4, marginBottom: 3 },
  quoteLabel:    { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 11 },
  quoteBox:      { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 7 },
  quoteText:     { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },

  // The reactions pill, over the bubble's foot on its inner side.
  pillWrap:   { marginTop: -PILL_OVERLAP },
  pillMine:   { alignSelf: "flex-end", marginRight: 10 },
  pillTheirs: { alignSelf: "flex-start", marginLeft: 10 },
  pill:       { flexDirection: "row", alignItems: "center", gap: 3, height: 26, paddingHorizontal: 6, borderRadius: 13, borderWidth: 2 },
  pillEmoji:  { fontSize: 13, lineHeight: 17 },
  pillCount:  { fontFamily: FontFamily.semibold, fontSize: 11 },

  // No fill, a t.div outline (the app's line colour in both themes): present,
  // but plainly not a message any more.
  deleted:     { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, backgroundColor: "transparent" },
  deletedText: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 19 },
  // Deleted for me: its words give way (a group's narrower bubble) before Undo does.
  deletedForMeText: { flexShrink: 1 },
  undo:        { fontFamily: FontFamily.bold, fontSize: 14, lineHeight: 19, marginLeft: 4 },
  // Undo needs the server, which isn't there.
  undoOffline: { opacity: 0.4 },
});
