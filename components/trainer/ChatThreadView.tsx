// The chat thread shell, shared by the 1:1 thread (app/trainer/chat/[id].tsx)
// and the group thread (app/trainer/group/[id]/chat.tsx) so the two are
// literally the same UI rather than two copies that drift.
//
// Scroll-to-latest is solved structurally with an INVERTED FlatList: `messages`
// is held newest-first and `inverted` renders index 0 at the visual bottom, so
// the list opens pinned to the newest message every time — no scrollToEnd, no
// race (the bug that killed the previous attempt). New sends prepend → appear at
// the bottom automatically. The list + input bar ride the live keyboard frame via
// react-native-keyboard-controller, so they track the interactive drag-to-dismiss
// frame-by-frame instead of snapping the way KeyboardAvoidingView did. It's
// Reanimated's FlatList, for the rows' glide below.
//
// SENDING what's typed (user request, 2026-12-10, after Instagram's): the
// message shows at once (the screen's `onSend`, under the `localId` given it)
// and flies in from the box to its place (SendFlight), the rows over it moving
// up to make room (`glideFor`, a transition on every row that does nothing
// unless a send is landing) and the box folding back to its height in the same
// motion; its row is laid out but not drawn till it lands (`arriving`).
// Scrolled up into older messages, it isn't flown: the thread goes down to it.
// It used to show only once the server had it, and then all at once.
//
// The header is a slot: each screen owns its own (a person vs a group differ in
// avatar, subtitle and menu), but everything below it is common.
//
// The refreshed thread (user decisions, 2026-10-22, the Chat Redesign canvas):
// messages from one person in a row sit close as a run (`runOf`: the same
// sender, the same day, a few minutes apart), so a bubble can say who once at
// the top and the time once at the bottom; the day is plain words, not a
// pill; the composer is the app's faded field (SearchField's look), with no
// line above it; the send button takes the thread's tone, green for a chat
// with one person and orchid for a group's. Beside the field (user ask,
// 2026-12-02, Instagram's way): the mic and a + while it's empty, send alone
// once something's typed, each folding away and back (FoldAway).
//
// The mic records a VOICE MESSAGE (user request and picks, 2026-12-03; 0076):
// tapped, the composer becomes the recording bar (VoiceRecorderBar): stop,
// listen back, then Send or Delete; a minute at most. It used to type what
// was said (voice typing stays the AI chat's alone). Sending it is the
// screen's (`onSendVoice`), as a photo's is.
//
// HOLDING a message (user request, 2026-12-02, after Instagram's; 0072) is
// this view's too, so both chats offer the same: MessageHoldMenu over the
// thread with the message lifted out, its reactions and its rows. Reply and
// Copy are done here (a reply's quote rides over the composer until it's
// sent or dropped); reacting, Delete for you, Delete for everyone and Report
// are the screen's (`actions`), which own the messages and the server. A
// reply shows the message it answers over it, a tap away from scrolling to it.
//
// DELETE FOR YOU ticks messages first (user request, 2026-12-06, after
// Instagram's; 0078): from a held message it starts the ticking, a red circle
// at the left of every message of theirs that can go (SelectableMessageRow;
// never mine, which have Delete for everyone alone: user decision, deleted
// for me they'd still be there for everyone else), that one ticked, and the
// composer's place taken by Cancel and Delete for you (N). Its
// question is the phone's own alert, then the messages stay where they were as
// "Message deleted for you" (ChatBubble), each with Undo, and a banner at the
// top says how many went, Undo at its right (UndoToast). Ticking, the question
// and the banner are this view's; the deleting and undoing are the screen's.

import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, Platform, Alert, Keyboard,
  type FlatList, type NativeSyntheticEvent, type NativeScrollEvent, type TextInputInstance, type ViewInstance,
} from "react-native";
import Animated, {
  useAnimatedStyle, useSharedValue, withTiming, interpolate, Extrapolation, Easing, Keyframe,
  ZoomIn, ZoomOut, FadeIn, FadeOut,
} from "react-native-reanimated";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect } from "expo-router";

import { APP_DARK, APP_LIGHT, DANGER_BRIGHT, FontFamily, ON_FILL } from "../../constants/theme";
import { pillGlow, PILL_RADIUS } from "../../constants/buttons";
import {
  sentGradient, type ChatTone, type MediaAttachment, type MessageAttachment, type QuotedMessage,
} from "../../constants/chat";
import { useTheme } from "../../contexts/ThemeContext";
import { alertOffline, useOffline } from "../../contexts/ConnectivityContext";
import GlassButton from "../GlassButton";
import BounceButton from "../BounceButton";
import FoldAway from "../FoldAway";
import UndoToast from "../UndoToast";
import SelectableMessageRow from "./SelectableMessageRow";
import SendIcon from "../icons/SendIcon";
import FlagIcon from "../icons/FlagIcon";
import MicIcon from "../icons/MicIcon";
import VoiceRecorderBar from "./VoiceRecorderBar";
import { useVoiceRecorder } from "../../hooks/useVoiceRecorder";
import { stopVoice } from "../../lib/voicePlayback";
import type { RecordedVoice } from "../../lib/voiceAudio";
import { isPictureAttachment } from "../../utils/chatMedia";
import { toYMD, relativeDayLabel } from "../../utils/dates";
import {
  canDeleteForMe, deleteForMeQuestion, deletedForMeLine, quoteOf, quoteText, replyLabel, sentLabel,
} from "../../utils/chatMessages";
import MessageHoldMenu, { type HoldMenuItem } from "./MessageHoldMenu";
import AttachMenu, { type AttachOption } from "./AttachMenu";
import MediaViewer from "./MediaViewer";
import { useChatMediaLinks } from "../../hooks/useChatMediaLinks";
import { usePageStatusBar } from "../../hooks/usePageStatusBar";
import { chatMediaLinks } from "../../lib/chatMedia";
import type { BubbleFrame, BubbleQuote } from "./ChatBubble";
import ArrivalFade from "./ArrivalFade";
import SendFlight, { glideFor, moveTo, type Flight } from "./SendFlight";

/** How far apart two messages from one person can be and still sit together
 *  as a run. */
const RUN_GAP_MS = 5 * 60 * 1000;

/** Where a message sits in its run: the first (oldest) shows who wrote it,
 *  the last (newest) its face and time. A message on its own is both. */
export type RunPlace = { first: boolean; last: boolean };

/** The composer's height, and the send button's. Matches the app's search
 *  fields (42), which is what makes the two read as the same control. */
const FIELD_H = 42;

/** The jump-to-latest button over the thread. */
const JUMP_SIZE = 44;

/** How long a message jumped to from a reply's quote stays lit. */
const FLASH_MS = 1400;

/** The composer's room above what it holds. */
const COMPOSER_TOP = 10;

/** How long the ticks take to come in and go. */
const PICK_MS = 240;

/** Cancel and Delete for you rising into the composer's place: a move alone,
 *  never a fade (they're glass). */
const RISE = new Keyframe({
  0: { transform: [{ translateY: 24 }] },
  100: { transform: [{ translateY: 0 }], easing: Easing.out(Easing.cubic) },
}).duration(PICK_MS);

/** Within this of the newest message, a message sent flies in from the box;
 *  scrolled further up, the thread goes down to it instead. */
const AT_LATEST = 2;

/** How long a message sent waits for its row to be laid out before it just
 *  shows (it's always a frame or two). */
const PLACE_WAIT_MS = 500;

/** How long one flying waits to land before it just shows (it always lands). */
const LAND_WAIT_MS = 1500;

/** What can say where it is on screen. */
type Measurable = { measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void };

/** The minimum a message needs to render in the thread. Both ChatMessage and
 *  GroupMessage satisfy it; the screen's renderBubble sees the full type. */
export type ThreadMessage = {
  id: string;
  mine: boolean;
  text: string;
  sentAtISO: string;
  /** Who sent it, in a group. A 1:1 thread's received messages are all the
   *  contact's, so they need none; a group's received ones, and only they,
   *  draw their sender's face beside them (ChatBubble). */
  senderId?: string;
  deleted?: boolean;
  /** Deleted for me (0078): kept in its place as such, with Undo. */
  deletedForMe?: boolean;
  /** The message it answers (0072). */
  replyTo?: QuotedMessage | null;
  /** Who reacted with what (0072): user id → emoji. */
  reactions?: Record<string, string>;
  /** What it carries beside its words (0073): a program sent with it; a photo
   *  or video (0074). */
  attachment?: MessageAttachment;
  /** Still on its way (a photo or video uploading, words not yet on the
   *  server): no menu yet. */
  sending?: boolean;
  /** The id it was drawn under as it was sent from the box: its row keeps
   *  it once it's sent (utils/chatSending.ts). */
  localId?: string;
};

/** What the thread hands each bubble beside the message: ChatBubble's props
 *  for holding it, its reply's quote and its reactions. */
export type BubbleExtras = {
  onHold?: (frame: BubbleFrame) => void;
  held?: boolean;
  lifted?: { width: number };
  quote?: BubbleQuote;
  onQuotePress?: () => void;
  onReactionsPress?: () => void;
  /** A photo's or video's picture, and a tap opening it full screen. */
  mediaUri?: string;
  onOpenMedia?: () => void;
  /** Where the bubble's middle is in its row, for the tick beside it. */
  onBubbleCenter?: (y: number) => void;
  /** Deleted for me: its Undo, and whether that's faded (offline). */
  onUndoDelete?: () => void;
  undoOffline?: boolean;
  /** Sent from the box: flying in (its row laid out, not drawn), or just
   *  landed. Left out on every other message. */
  arriving?: boolean;
  /** Where its bubble is on screen as it's laid out: where it flies to. */
  onPlaced?: (frame: BubbleFrame) => void;
};

/** What holding a message does that's the screen's to do. */
export type MessageActions<T> = {
  /** Reactions are offered (a real conversation's: a mock contact's local
   *  thread has nowhere to keep them). Also whether deleting for me and its
   *  Undo need the server. */
  canReact: boolean;
  /** Mine put on (an emoji) or taken off (null). */
  onReact: (msg: T, emoji: string | null) => void;
  /** A tap on a bubble's reactions: who reacted with what. */
  onReactionsPress: (msg: T) => void;
  /** Delete these for me, the question answered: each shown at once as
   *  deleted for me. Throws when it didn't happen, having put them back and
   *  said so (the banner then goes, with nothing to undo). */
  onDeleteForMe: (ids: string[]) => Promise<void>;
  /** Undo it on these: each back at once as sent. Throws when it didn't
   *  happen, having put "Message deleted for you" back and said so. */
  onUndoDeleteForMe: (ids: string[]) => Promise<void>;
  /** Mine only. */
  onDeleteForEveryone: (msg: T) => void;
  /** Someone else's only. */
  onReport: (msg: T) => void;
};

/** Whether two neighbouring messages belong to one run. */
function sameRun(a: ThreadMessage, b: ThreadMessage): boolean {
  const who = (m: ThreadMessage) => (m.mine ? "me" : m.senderId ?? "them");
  if (who(a) !== who(b)) return false;
  const ta = new Date(a.sentAtISO);
  const tb = new Date(b.sentAtISO);
  if (toYMD(ta) !== toYMD(tb)) return false;
  return Math.abs(ta.getTime() - tb.getTime()) <= RUN_GAP_MS;
}

// Render rows for the inverted thread: a message, or a day divider. The divider
// is emitted right after a day's OLDEST message in this newest-first array, which
// (once inverted) places it visually ABOVE that day's first message.
type Row<T> =
  | { type: "msg"; msg: T; run: RunPlace }
  /** `of`: the row key of the message the day starts with. */
  | { type: "day"; key: string; label: string; of: string };

/** A message's row key: the id it was drawn under as it was sent from the
 *  box, kept once it's sent, so the row isn't remade as it lands. */
function rowKeyOf(m: ThreadMessage): string {
  return m.localId ?? m.id;
}

interface Props<T extends ThreadMessage> {
  /** NEWEST-FIRST, to match the inverted list. */
  messages: T[];
  renderBubble: (msg: T, run: RunPlace, extras: BubbleExtras) => ReactNode;
  /** The send button's colour: green for a person's chat, orchid for a
   *  group's (the thread's own bubbles take the same). */
  tone?: ChatTone;
  /** Send what's typed, with the message it answers when it's a reply: put in
   *  the thread at once, before anything's awaited, under `localId` (sending:
   *  utils/chatSending.ts sendingTextMessage), while the thread flies it in
   *  from the box, then as sent (withTextSent). Throws when it didn't go,
   *  having taken it back out: the draft (and its reply) is restored and the
   *  standard "not sent" alert is shown, so neither screen has to
   *  reimplement it. */
  onSend: (text: string, replyTo: QuotedMessage | null, localId: string) => Promise<void>;
  placeholder: string;
  emptyText?: string;
  /** Pinned above the thread, never lifted by the keyboard. */
  header: ReactNode;
  /** The signed-in account, whose reaction is "mine". */
  myId: string | null;
  /** Who wrote someone else's message (never asked of mine): the contact, or
   *  a group's member by their id. For a reply's line and the composer's. */
  nameOf: (m: { senderId?: string }) => string;
  actions: MessageActions<T>;
  /** What the + beside the box offers (AttachMenu): what this chat may send.
   *  None, and there's no +. */
  attach?: AttachOption[];
  /** The message "Seen" goes under (utils/chatMessages.ts seenMessageId): a
   *  chat with one person's, never a group's. */
  seenId?: string | null;
  /** Send a voice message made with the mic, answering `replyTo` if there is
   *  one. Throws when it didn't go: the recording comes back to look over and
   *  send again, and the standard "not sent" alert shows. None, and no mic. */
  onSendVoice?: (voice: RecordedVoice, replyTo: QuotedMessage | null) => Promise<void>;
  /** Who still sees a message deleted for me, for Delete for you's question:
   *  the person ("Sam"), or "everyone else in the group". */
  othersLabel: string;
}

export default function ChatThreadView<T extends ThreadMessage>({
  messages,
  renderBubble,
  tone = "green",
  onSend,
  placeholder,
  emptyText = "No messages yet. Say hi 👋",
  header,
  myId,
  nameOf,
  actions,
  attach = [],
  seenId = null,
  onSendVoice,
  othersLabel,
}: Props<T>) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const offline = useOffline();

  const [input, setInput] = useState("");
  // A voice message being made with the mic (VoiceRecorderBar).
  const recorder = useVoiceRecorder();
  const voiceOn = !!onSendVoice && recorder.available;
  // Jump-to-latest: on the INVERTED list, offset 0 is the newest message, so
  // "scrolled up into history" is simply a large contentOffset.y. The ref
  // mirrors the state so the scroll handler only re-renders on show/hide flips.
  const listRef = useRef<FlatList<Row<T>>>(null);
  const [showJump, setShowJump] = useState(false);
  const showJumpRef = useRef(false);
  const rootRef = useRef<ViewInstance>(null);
  const inputRef = useRef<TextInputInstance>(null);
  /** The thread's size, which the hold menu fills. */
  const [area, setArea] = useState({ width: 0, height: 0 });
  /** The message held, where it sat, and its run (for the lifted copy). */
  const [held, setHeld] = useState<{ id: string; run: RunPlace; frame: BubbleFrame } | null>(null);
  /** The message the draft answers. */
  const [replyTo, setReplyTo] = useState<T | null>(null);
  /** A message just jumped to from a reply's quote, lit for a moment. */
  const [flashId, setFlashId] = useState<string | null>(null);
  /** The + menu is open. */
  const [attachOpen, setAttachOpen] = useState(false);
  /** What the composer holds (the reply bar and the box row), without its
   *  padding: where the + menu stands above it. */
  const [composerH, setComposerH] = useState(FIELD_H);
  /** A photo or video opened full screen, by its link (or its file while
   *  it's still sending). */
  const [viewing, setViewing] = useState<{ media: MediaAttachment; uri: string } | null>(null);
  usePageStatusBar(viewing !== null);
  /** Ticking messages to delete for me: the ids ticked, in the order ticked;
   *  null while not ticking. */
  const [picked, setPicked] = useState<string[] | null>(null);
  const selecting = picked !== null;
  /** The ticks coming in (1) and going (0), every row on it at once. */
  const pickProgress = useSharedValue(0);
  /** The banner after a delete: the ones it'd bring back, and a key, so the
   *  next delete's is a new banner. */
  const [toast, setToast] = useState<{ key: number; ids: string[]; text: string } | null>(null);
  // The links the thread's photos and videos are drawn through (0074).
  const mediaLinks = useChatMediaLinks(messages);
  /** A message sent from the box on its way to its row (SendFlight), and the
   *  last one to land (its time fading in). */
  const [flight, setFlight] = useState<Flight | null>(null);
  const [landedKey, setLandedKey] = useState<string | null>(null);
  /** The flight under way and its wait, for the handlers alone. */
  const flyingKey = useRef<string | null>(null);
  const flightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 1 while a message sent is landing: the rows over it glide (glideFor). */
  const glide = useSharedValue(0);
  /** The box's height held as it empties on a send, then folding back. */
  const fold = useSharedValue(0);
  const foldStyle = useAnimatedStyle(() => ({ minHeight: fold.get() }));
  /** How far the thread is scrolled up from its newest message. */
  const scrollY = useRef(0);
  const glideLayout = useMemo(() => glideFor(glide), [glide]);

  /** The picture a photo or video message draws: from the files on this
   *  phone while it sends, then through its link. */
  const mediaUriOf = (m: T): string | undefined => {
    const a = m.attachment;
    if (!isPictureAttachment(a)) return undefined;
    if (a.local) return a.kind === "video" ? a.local.thumb : a.local.uri;
    return mediaLinks.get(a.kind === "video" ? a.thumb ?? "" : a.path);
  };

  /** Open a photo or video full screen: a fresh link to the file itself (a
   *  video's isn't drawn in the thread, and a link only lasts an hour). */
  const openMedia = useCallback(async (media: MediaAttachment) => {
    Keyboard.dismiss();
    if (media.local) {
      setViewing({ media, uri: media.local.uri });
      return;
    }
    try {
      const uri = (await chatMediaLinks([media.path])).get(media.path);
      if (uri) setViewing({ media, uri });
      else Alert.alert("Couldn't open it", "It isn't there any more.");
    } catch {
      Alert.alert("Couldn't open it", "Check your connection and try again.");
    }
  }, []);

  // ── Sending what's typed: it flies in from the box (SendFlight) ──────────

  /** Where `view` is in this view's own points, or null when that can't be
   *  told at once (Fabric measures at once; anywhere it didn't, a message
   *  sent would just show in place). */
  const frameOf = useCallback((view: Measurable | null): BubbleFrame | null => {
    const root = rootRef.current;
    if (!root || !view) return null;
    const got: { frame?: BubbleFrame } = {};
    root.measureInWindow((rx, ry) => {
      view.measureInWindow((x, y, width, height) => {
        got.frame = { x: x - rx, y: y - ry, width, height };
      });
    });
    return got.frame && got.frame.width > 0 ? got.frame : null;
  }, []);

  /** The flight under way ends: landed, its row shows (its time fading in),
   *  or dropped (the message didn't go). The rows' glide and the box's fold
   *  go back to rest. One since begun is left alone. */
  const endFlight = useCallback((key: string, landed: boolean) => {
    if (flyingKey.current !== key) return;
    flyingKey.current = null;
    if (flightTimer.current) clearTimeout(flightTimer.current);
    flightTimer.current = null;
    glide.set(0);
    fold.set(0);
    setFlight(null);
    if (landed) setLandedKey(key);
  }, [fold, glide]);

  const landFlight = useCallback((key: string) => endFlight(key, true), [endFlight]);

  /** It's off: the box folds back to its height with it. */
  const takeOff = useCallback((key: string) => {
    if (flyingKey.current === key) fold.set(moveTo(FIELD_H));
  }, [fold]);

  /** Its row laid out: where its bubble lands, once the box has folded back
   *  (the thread's foot moves down as much as the box gets shorter). */
  const place = useCallback((key: string, frame: BubbleFrame) => {
    if (flyingKey.current !== key) return;
    rootRef.current?.measureInWindow((rx, ry) => {
      // In case it never lands (it always does): the message just shows.
      if (flightTimer.current) clearTimeout(flightTimer.current);
      flightTimer.current = setTimeout(() => endFlight(key, true), LAND_WAIT_MS);
      setFlight(f => (f && f.key === key && !f.to ? {
        ...f,
        to: { x: frame.x - rx, y: frame.y - ry + Math.max(0, f.boxH - FIELD_H), width: frame.width, height: frame.height },
      } : f));
    });
  }, [endFlight]);

  const send = useCallback(() => {
    const text = input.trim();
    if (!text) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const answering = replyTo;
    const localId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    // One still flying lands at once: this one takes over.
    if (flyingKey.current) endFlight(flyingKey.current, true);
    // At the thread's foot it flies in from the box, its words' place
    // measured before the box empties; scrolled up into older messages, the
    // thread goes down to it instead.
    const from = scrollY.current <= AT_LATEST ? frameOf(inputRef.current) : null;
    if (from) {
      flyingKey.current = localId;
      // Before it goes in: the rows over it glide up to make room, and the
      // box keeps its height as it empties, so the thread doesn't jump.
      glide.set(1);
      fold.set(composerH);
      setFlight({ key: localId, text, from, boxH: composerH, to: null });
      flightTimer.current = setTimeout(() => endFlight(localId, true), PLACE_WAIT_MS);
    } else {
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
    }
    setInput("");
    setReplyTo(null);
    onSend(text, answering ? quoteOf(answering) : null, localId).catch(err => {
      // It didn't go (offline, connection severed, removed from the group):
      // the screen took it back out, and the draft (and its reply) come back
      // rather than pretending it went through.
      if (__DEV__) console.warn("[avenas] send message", err);
      endFlight(localId, false);
      setInput(text);
      setReplyTo(answering);
      Alert.alert("Message not sent", "Check your connection and try again.");
    });
  }, [composerH, endFlight, fold, frameOf, glide, input, onSend, replyTo]);

  /** Start a voice message: the keyboard goes, the composer becomes the
   *  recording bar. */
  const recordVoice = useCallback(() => {
    Keyboard.dismiss();
    void recorder.start();
  }, [recorder]);

  /** Send the voice message looked over. It shows at once (the screen's), and
   *  if it doesn't go the recording comes back to send again. */
  const sendVoice = useCallback(async () => {
    const voice = recorder.take();
    if (!voice || !onSendVoice) return;
    const answering = replyTo;
    setReplyTo(null);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    try {
      await onSendVoice(voice, answering ? quoteOf(answering) : null);
    } catch (err) {
      if (__DEV__) console.warn("[avenas] send voice message", err);
      recorder.restore(voice);
      setReplyTo(answering);
      Alert.alert("Voice message not sent", "Check your connection and try again.");
    }
  }, [recorder, onSendVoice, replyTo]);

  // Leaving the chat stops a voice message playing.
  useFocusEffect(useCallback(() => () => stopVoice(), []));

  const canSend = input.trim().length > 0;
  const grad = sentGradient(tone);

  const onListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = e.nativeEvent.contentOffset.y;
    const show = e.nativeEvent.contentOffset.y > 300;
    if (show !== showJumpRef.current) {
      showJumpRef.current = show;
      setShowJump(show);
    }
  }, []);

  // The light haptic is the button's (GlassButton).
  const jumpToLatest = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  // Interleave day dividers. messages is newest-first; we append a divider after
  // a message whenever the next (older) message falls on a different calendar day
  // (or there is none), so each day's group gets one "Today / Yesterday / date"
  // header above its first message once the list is inverted.
  const items = useMemo<Row<T>[]>(() => {
    const out: Row<T>[] = [];
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      // Newest-first: the older neighbour is i + 1, the newer i - 1.
      const older = messages[i + 1];
      const newer = messages[i - 1];
      out.push({
        type: "msg",
        msg: m,
        run: { first: !older || !sameRun(older, m), last: !newer || !sameRun(m, newer) },
      });
      const curYMD = toYMD(new Date(m.sentAtISO));
      const olderYMD = older ? toYMD(new Date(older.sentAtISO)) : null;
      if (olderYMD !== curYMD) {
        out.push({ type: "day", key: `day_${curYMD}_${rowKeyOf(m)}`, label: relativeDayLabel(new Date(m.sentAtISO)), of: rowKeyOf(m) });
      }
    }
    return out;
  }, [messages]);

  // ── Holding a message ─────────────────────────────────────────────────────

  /** Lift a message out: where it is in this view's own points, measured from
   *  where the view itself is on screen. */
  const hold = useCallback((msg: T, run: RunPlace, frame: BubbleFrame) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    // Its place is measured with the keyboard where it is now; the menu then
    // finds its own room.
    Keyboard.dismiss();
    rootRef.current?.measureInWindow((rx, ry) => {
      setHeld({ id: msg.id, run, frame: { ...frame, x: frame.x - rx, y: frame.y - ry } });
    });
  }, []);

  const closeHold = useCallback(() => setHeld(null), []);

  // The message held as it now stands (a reaction can arrive while it's
  // open). Deleted or gone from the thread meanwhile, the menu goes with it.
  const heldMsg = held ? messages.find(m => m.id === held.id && !m.deleted && !m.deletedForMe) : undefined;
  if (held && !heldMsg) setHeld(null);

  // ── Delete for you: ticking, the question, the banner and Undo ───────────

  /** Start ticking from the message Delete for you was picked on, it ticked. */
  const startPicking = useCallback((msg: T) => {
    Keyboard.dismiss();
    setAttachOpen(false);
    // A voice message being recorded stops, to listen back to after: the mic
    // isn't left on under Cancel and Delete for you, nothing saying so.
    if (recorder.phase === "recording") void recorder.stop();
    setPicked([msg.id]);
    pickProgress.set(withTiming(1, { duration: PICK_MS }));
  }, [pickProgress, recorder]);

  const stopPicking = useCallback(() => {
    setPicked(null);
    pickProgress.set(withTiming(0, { duration: PICK_MS }));
  }, [pickProgress]);

  const togglePick = useCallback((id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPicked(p => (p ? (p.includes(id) ? p.filter(x => x !== id) : [...p, id]) : p));
  }, []);

  // What's ticked as the thread now stands: one deleted for everyone
  // meanwhile, or gone, drops out.
  const pickedIds = new Set(picked ?? []);
  const pickedNow = picked ? messages.filter(m => pickedIds.has(m.id) && canDeleteForMe(m)).map(m => m.id) : [];

  /** Deleted, the question answered: each at once in its place as deleted
   *  for me, and the banner with its Undo. */
  const deletePicked = (ids: string[]) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    stopPicking();
    if (replyTo && ids.includes(replyTo.id)) setReplyTo(null);
    const key = Date.now();
    setToast({ key, ids, text: deletedForMeLine(ids.length) });
    actions.onDeleteForMe(ids).catch(() => {
      // It didn't happen (the screen put them back and said so): nothing to undo.
      setToast(cur => (cur?.key === key ? null : cur));
    });
  };

  /** Delete for you (N): the phone's own question first (user request: the
   *  glass card Instagram asks with). */
  const askDelete = () => {
    const ids = pickedNow;
    if (ids.length === 0) return;
    const words = deleteForMeQuestion(ids.length, othersLabel);
    Alert.alert(words.title, words.body, [
      { text: words.confirm, style: "destructive", onPress: () => deletePicked(ids) },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  /** Undo on a message deleted for me, whenever. */
  const undoOne = (msg: T) => {
    if (actions.canReact && offline) {
      alertOffline();
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    actions.onUndoDeleteForMe([msg.id]).catch(() => {});
  };

  /** Scroll to a message a reply answers, and light it a moment. */
  const jumpTo = useCallback((id: string) => {
    const index = items.findIndex(r => r.type === "msg" && r.msg.id === id);
    if (index < 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
    setFlashId(id);
    setTimeout(() => setFlashId(cur => (cur === id ? null : cur)), FLASH_MS);
  }, [items]);

  const startReply = useCallback((msg: T) => {
    setReplyTo(msg);
    inputRef.current?.focus();
  }, []);

  /** What Copy copies: a message's words; a program's, the note sent with it
   *  (its card's line isn't something anyone typed). */
  const copyText = (msg: T): string => (msg.attachment ? msg.attachment.note ?? "" : msg.text);

  const copy = useCallback((text: string) => {
    Clipboard.setStringAsync(text).catch(err => {
      if (__DEV__) console.warn("[avenas] copy message", err);
    });
  }, []);

  /** Its menu's rows: Reply, Copy (when there's anything to copy), then on
   *  mine Delete for everyone, and on theirs Delete for you (which starts the
   *  ticking, this one ticked) and Report. Never Delete for you on mine (user
   *  decision, 2026-12-06): it would still be there for everyone else. */
  const holdItems = (msg: T): HoldMenuItem[] => [
    { key: "reply", label: "Reply", icon: c => <Ionicons name="arrow-undo-outline" size={21} color={c} />, onPress: () => startReply(msg) },
    ...(copyText(msg)
      ? [{ key: "copy", label: "Copy", icon: (c: string) => <Ionicons name="copy-outline" size={20} color={c} />, onPress: () => copy(copyText(msg)) }]
      : []),
    ...(canDeleteForMe(msg)
      ? [{
        key: "forMe", label: "Delete for you", icon: (c: string) => <Ionicons name="trash-outline" size={20} color={c} />,
        needsConnection: actions.canReact, onPress: () => startPicking(msg),
      }]
      : []),
    msg.mine
      ? {
        key: "forAll", label: "Delete for everyone", tone: "delete", icon: c => <Ionicons name="trash" size={20} color={c} />,
        needsConnection: actions.canReact, onPress: () => actions.onDeleteForEveryone(msg),
      }
      : { key: "report", label: "Report", tone: "report", icon: c => <FlagIcon size={20} color={c} />, onPress: () => actions.onReport(msg) },
  ];

  /** A reply's quote over it: who answered whom, and the words answered. */
  const quoteFor = (m: T): BubbleQuote | undefined => (m.replyTo ? {
    label: replyLabel(m, m.replyTo, m.mine ? "" : nameOf(m), m.replyTo.mine ? "" : nameOf(m.replyTo)),
    text: quoteText(m.replyTo),
  } : undefined);

  /** A row's message (or the day it starts) sent from the box: flying in
   *  (true), just landed (false), or neither (left out). */
  const arrivalOf = (key: string): boolean | undefined =>
    (flight?.key === key ? true : landedKey === key ? false : undefined);

  // The message flying in, as its row has it (its run's corners), once its
  // row's laid out.
  const flightRow = flight?.to
    ? items.find((r): r is Extract<Row<T>, { type: "msg" }> => r.type === "msg" && rowKeyOf(r.msg) === flight.key)
    : undefined;

  // height.value is 0 closed, -keyboardHeight open — updated frame-by-frame
  // through the interactive drag. -height.value is the live keyboard height we
  // reserve at the bottom, lifting the list + input bar in lock-step with the keys.
  const { height, progress } = useReanimatedKeyboardAnimation();
  const liftStyle = useAnimatedStyle(() => ({ paddingBottom: -height.value }));
  // The home-indicator inset is meaningless behind the keyboard; collapse it as
  // the keyboard rises so the send button sits snug above the keys.
  const barStyle = useAnimatedStyle(() => ({
    paddingBottom: interpolate(progress.value, [0, 1], [insets.bottom + 8, 6], Extrapolation.CLAMP),
  }));

  return (
    <View
      ref={rootRef}
      style={{ flex: 1 }}
      onLayout={e => setArea({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      {header}

      {/* List + input bar ride the live keyboard frame together (interactive drag included) */}
      <Animated.View style={[{ flex: 1 }, liftStyle]}>
        {/* Messages */}
        <View style={{ flex: 1 }}>
          <Animated.FlatList
            ref={listRef}
            data={items}
            extraData={`${held?.id ?? ""}|${flashId ?? ""}|${seenId ?? ""}|${picked ? picked.join(",") : "-"}|${offline}|${flight?.key ?? ""}|${flight?.to ? 1 : 0}|${landedKey ?? ""}`}
            inverted
            // The rows over a message sent glide up to make room for it, in
            // step with its flight; every other change shows at once.
            itemLayoutAnimation={glideLayout}
            onScroll={onListScroll}
            scrollEventThrottle={32}
            // flex:1 makes the scroll surface fill the whole page; without it the
            // list collapses to its content height, so with one message only the
            // bubble area was draggable. alwaysBounceVertical lets the drag (and
            // interactive keyboard dismiss) register even when content doesn't fill.
            style={{ flex: 1 }}
            alwaysBounceVertical
            keyExtractor={(it: Row<T>) => (it.type === "msg" ? rowKeyOf(it.msg) : it.key)}
            renderItem={({ item }: { item: Row<T> }) =>
              item.type === "day" ? (
                // Plain words, quieter than the messages they sit over; a day
                // begun by a message sent comes in as it lands.
                <View style={styles.dayWrap}>
                  {arrivalOf(item.of) === undefined ? (
                    <Text style={[styles.dayText, { color: t.ts }]}>{item.label}</Text>
                  ) : (
                    <ArrivalFade arriving={arrivalOf(item.of) === true}>
                      <Text style={[styles.dayText, { color: t.ts }]}>{item.label}</Text>
                    </ArrivalFade>
                  )}
                </View>
              ) : (
                // Holds belong to the bubble (ChatBubble's onHold), not the row:
                // the row spans the thread, so a row-wide target opened a
                // message from a hold on the empty space beside it. The row
                // itself is a target only while ticking (SelectableMessageRow).
                <SelectableMessageRow
                  progress={pickProgress}
                  selecting={selecting}
                  selectable={canDeleteForMe(item.msg)}
                  selected={pickedIds.has(item.msg.id)}
                  mine={item.msg.mine}
                  onToggle={() => togglePick(item.msg.id)}
                  accessibilityLabel={item.msg.mine ? `You: ${item.msg.text}` : `${nameOf(item.msg)}: ${item.msg.text}`}
                >
                  {onBubbleCenter => (
                    <>
                      {flashId === item.msg.id ? (
                        <Animated.View
                          entering={FadeIn.duration(150)}
                          exiting={FadeOut.duration(450)}
                          pointerEvents="none"
                          style={[styles.flash, { backgroundColor: t.div }]}
                        />
                      ) : null}
                      {renderBubble(item.msg, item.run, {
                        // Nothing to hold yet on one still sending or flying
                        // in, nor while ticking.
                        onHold: selecting || item.msg.deleted || item.msg.deletedForMe || item.msg.sending
                          || flight?.key === rowKeyOf(item.msg)
                          ? undefined
                          : frame => hold(item.msg, item.run, frame),
                        // Sent from the box: drawn once it's flown in.
                        arriving: arrivalOf(rowKeyOf(item.msg)),
                        onPlaced: flight && !flight.to && flight.key === rowKeyOf(item.msg)
                          ? frame => place(flight.key, frame)
                          : undefined,
                        held: held?.id === item.msg.id,
                        quote: quoteFor(item.msg),
                        onQuotePress: item.msg.replyTo && !item.msg.replyTo.hidden
                          ? () => jumpTo(item.msg.replyTo!.id)
                          : undefined,
                        onReactionsPress: () => actions.onReactionsPress(item.msg),
                        mediaUri: mediaUriOf(item.msg),
                        onOpenMedia: isPictureAttachment(item.msg.attachment)
                          ? () => { void openMedia(item.msg.attachment as MediaAttachment); }
                          : undefined,
                        onBubbleCenter,
                        onUndoDelete: item.msg.deletedForMe ? () => undoOne(item.msg) : undefined,
                        undoOffline: actions.canReact && offline,
                      })}
                      {/* They've read up to my last message (a chat with one
                          person): under it, on my side, under its time. */}
                      {seenId === item.msg.id ? (
                        <Animated.Text entering={FadeIn.duration(200)} style={[styles.seen, { color: t.ts }]}>Seen</Animated.Text>
                      ) : null}
                    </>
                  )}
                </SelectableMessageRow>
              )
            }
            onScrollToIndexFailed={info => {
              // Not drawn yet: near it first, then onto it.
              listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true });
              setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, animated: true, viewPosition: 0.5 }), 300);
            }}
            keyboardShouldPersistTaps="handled"
            // Instagram/iMessage-style: drag the list down and the keyboard
            // follows your finger (iOS). Android falls back to dismiss-on-drag.
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}
          />
          {messages.length === 0 && (
            <View style={styles.empty} pointerEvents="none">
              <Text style={[styles.emptyText, { color: t.ts }]}>{emptyText}</Text>
            </View>
          )}
          {/* Jump back to the latest message once scrolled into history. */}
          {showJump && (
            <Animated.View entering={ZoomIn.duration(180)} exiting={ZoomOut.duration(140)} style={styles.jumpWrap}>
              <GlassButton
                onPress={jumpToLatest}
                size={JUMP_SIZE}
                solidStyle={styles.jumpLift}
                accessibilityLabel="Scroll to latest message"
              >
                <Ionicons name="chevron-down" size={22} color={t.tp} />
              </GlassButton>
            </Animated.View>
          )}
        </View>

        {/* Composer — barStyle collapses the bottom inset as the keyboard rises */}
        <Animated.View style={[styles.composer, barStyle]}>
          {selecting ? (
            // Ticking: Cancel, and Delete for you with how many are ticked
            // (faded at none), in the composer's place and at its height. The
            // box comes back as it was after (the draft, its reply and a voice
            // message are this view's state).
            <Animated.View entering={RISE} style={styles.pickBar}>
              <GlassButton pill size={FIELD_H} onPress={stopPicking} accessibilityLabel="Cancel">
                <Text style={[styles.pickText, { color: t.tp }]}>Cancel</Text>
              </GlassButton>
              <GlassButton
                pill
                tint={DANGER_BRIGHT}
                size={FIELD_H}
                style={styles.pickDelete}
                contentStyle={styles.pickDeleteContent}
                onPress={askDelete}
                disabled={pickedNow.length === 0}
                needsConnection={actions.canReact}
                accessibilityLabel={`Delete for you, ${pickedNow.length} ${pickedNow.length === 1 ? "message" : "messages"}`}
              >
                {ink => (
                  <>
                    <Ionicons name="trash-outline" size={18} color={ink} />
                    <Text style={[styles.pickText, { color: ink }]} numberOfLines={1}>
                      {`Delete for you (${pickedNow.length})`}
                    </Text>
                  </>
                )}
              </GlassButton>
            </Animated.View>
          ) : (
          // On a send it keeps its height as it empties and folds back with
          // the message's flight (fold), the field at its foot meanwhile.
          <Animated.View style={[styles.composerFold, foldStyle]}>
          <View style={styles.composerInner} onLayout={e => setComposerH(e.nativeEvent.layout.height)}>
            {replyTo ? (
              // What the draft answers, until it's sent or dropped.
              <View style={[styles.replyBar, { backgroundColor: t.field, borderColor: t.div }]}>
                <View style={[styles.replyMark, { backgroundColor: grad[1] }]} />
                <View style={styles.replyWords}>
                  <Text style={[styles.replyTitle, { color: t.tp }]} numberOfLines={1}>
                    {replyTo.mine ? "Replying to yourself" : `Replying to ${nameOf(replyTo)}`}
                  </Text>
                  <Text style={[styles.replyText, { color: t.ts }]} numberOfLines={1}>{replyTo.text}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setReplyTo(null); }}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel="Don't reply"
                >
                  <Ionicons name="close" size={18} color={t.ts} />
                </TouchableOpacity>
              </View>
            ) : null}
            {recorder.phase !== "idle" ? (
              // A voice message being recorded or looked over, in the box's place.
              <VoiceRecorderBar recorder={recorder} size={FIELD_H} tone={tone} onSend={() => { void sendVoice(); }} />
            ) : (
            <View style={styles.inputBar}>
              <View style={[styles.inputBox, { backgroundColor: t.field, borderColor: t.div }]}>
                <TextInput
                  ref={inputRef}
                  style={[styles.input, { color: t.tp }]}
                  value={input}
                  onChangeText={setInput}
                  placeholder={placeholder}
                  placeholderTextColor={t.ts}
                  multiline
                />
              </View>
              {/* The mic, the + and send take turns (user ask, 2026-12-02,
                  Instagram's way): the mic and the + while the box is empty,
                  send alone once something's typed, each folding away and back
                  (FoldAway). The mic records a voice message. */}
              <FoldAway shown={!canSend && voiceOn} size={FIELD_H} gap={styles.inputBar.gap}>
                <BounceButton onPress={recordVoice} accessibilityRole="button" accessibilityLabel="Record a voice message">
                  <View style={[styles.roundBtn, { backgroundColor: t.ctrl, borderColor: t.div }]}>
                    <MicIcon size={20} color={t.ts} />
                  </View>
                </BounceButton>
              </FoldAway>
              <FoldAway shown={!canSend && attach.length > 0} size={FIELD_H} gap={styles.inputBar.gap}>
                {/* What this chat may send (AttachMenu), the keyboard put away
                    first. Drawn as the idle mic. */}
                <BounceButton
                  onPress={() => { Keyboard.dismiss(); setAttachOpen(true); }}
                  accessibilityRole="button"
                  accessibilityLabel="Send something else"
                >
                  <View style={[styles.roundBtn, { backgroundColor: t.ctrl, borderColor: t.div }]}>
                    <Ionicons name="add" size={24} color={t.ts} />
                  </View>
                </BounceButton>
              </FoldAway>
              <FoldAway shown={canSend} size={FIELD_H} gap={styles.inputBar.gap}>
                <TouchableOpacity onPress={send} disabled={!canSend} activeOpacity={0.8} accessibilityLabel="Send message" accessibilityRole="button">
                  <View style={[styles.sendGlow, pillGlow(grad[1], 0.4, isDark)]}>
                    <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sendBtn}>
                      <SendIcon size={18} color={ON_FILL} />
                    </LinearGradient>
                  </View>
                </TouchableOpacity>
              </FoldAway>
            </View>
            )}
          </View>
          </Animated.View>
          )}
        </Animated.View>
      </Animated.View>

      {/* Over the thread and the box: a message sent, flying in from the box
          to its row. */}
      {flight ? (
        <SendFlight
          key={flight.key}
          flight={flight}
          bubble={flight.to && flightRow
            ? renderBubble(flightRow.msg, flightRow.run, { lifted: { width: flight.to.width } })
            : null}
          color={t.tp}
          onTakeOff={takeOff}
          onLanded={landFlight}
        />
      ) : null}

      {/* Over the thread: what the + offers, standing just over the composer
          as it sits with the keyboard away (its padding, the home indicator's
          room, below what it holds). */}
      {attachOpen && attach.length > 0 ? (
        <AttachMenu
          options={attach}
          bottom={composerH + COMPOSER_TOP + insets.bottom + 8 + 8}
          right={16}
          onClose={() => setAttachOpen(false)}
        />
      ) : null}

      {/* Over the header: how many were just deleted for me, Undo at its
          right, for a few seconds (each one's own Undo stays in the thread). */}
      {toast ? (
        <UndoToast
          key={toast.key}
          message={toast.text}
          needsConnection={actions.canReact}
          onUndo={() => { actions.onUndoDeleteForMe(toast.ids).catch(() => {}); }}
          onHidden={() => setToast(cur => (cur?.key === toast.key ? null : cur))}
        />
      ) : null}

      {/* Over everything, the header included: a held message. */}
      {held && heldMsg && area.height > 0 ? (
        <MessageHoldMenu
          frame={held.frame}
          area={area}
          mine={heldMsg.mine}
          face={!heldMsg.mine && !!heldMsg.senderId}
          bubble={renderBubble(heldMsg, held.run, { lifted: { width: held.frame.width }, mediaUri: mediaUriOf(heldMsg) })}
          sentAt={sentLabel(heldMsg.sentAtISO)}
          canReact={actions.canReact}
          myReaction={myId ? heldMsg.reactions?.[myId] ?? null : null}
          items={holdItems(heldMsg)}
          onReact={emoji => actions.onReact(heldMsg, emoji)}
          onClose={closeHold}
        />
      ) : null}

      {/* Over everything: a photo or video opened full screen. */}
      {viewing ? <MediaViewer media={viewing.media} uri={viewing.uri} onClose={() => setViewing(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty:      { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  emptyText:  { fontFamily: FontFamily.regular, fontSize: 14 },

  dayWrap:    { alignItems: "center", marginTop: 14, marginBottom: 8 },
  dayText:    { fontFamily: FontFamily.semibold, fontSize: 12 },

  // A message jumped to: a soft light behind its row, a little past its edges.
  flash:      { position: "absolute", top: 0, bottom: 0, left: -10, right: -10, borderRadius: 16 },

  jumpWrap:        { position: "absolute", right: 16, bottom: 12 },
  // The solid button's lift; the glass one is lit by the glass.
  jumpLift:        { shadowColor: "#000", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.15, shadowRadius: 6, elevation: 4 },

  // No line above it: the field itself says where typing goes.
  // "Seen" under my last message: the bubble's time's size and inset, on my
  // side, pulled up into the row's bottom gap so it reads as the time's line.
  seen:       { alignSelf: "flex-end", fontFamily: FontFamily.semibold, fontSize: 11, marginTop: -4, marginRight: 4, marginBottom: 4 },

  composer:   { paddingHorizontal: 16, paddingTop: COMPOSER_TOP },
  // Held taller than what it holds as a message sent flies (its minHeight),
  // the field at its foot.
  composerFold: { justifyContent: "flex-end" },
  composerInner: { gap: 8 },
  // Ticking: Cancel at the left, Delete for you taking the rest.
  pickBar:    { flexDirection: "row", alignItems: "center", gap: 10 },
  pickDelete: { flex: 1 },
  pickDeleteContent: { gap: 8 },
  pickText:   { fontFamily: FontFamily.semibold, fontSize: 15 },
  inputBar:   { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  // What a reply answers, over the field in the field's own faded look; its
  // mark in the thread's tone.
  replyBar:   { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 10, paddingRight: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1 },
  replyMark:  { width: 3, alignSelf: "stretch", borderRadius: 2 },
  replyWords: { flex: 1, minWidth: 0, gap: 1 },
  replyTitle: { fontFamily: FontFamily.semibold, fontSize: 13 },
  replyText:  { fontFamily: FontFamily.regular, fontSize: 13 },
  // The app's faded field (components/SearchField.tsx's look): t.field with a
  // t.div hairline, no shadow, fully rounded so it pairs with the round send.
  //
  // minHeight rather than height, because this one grows: a wrapped line takes
  // the padding past 42 while a single line still sits at the search bar's
  // height. maxHeight stops it eating the thread.
  inputBox:   { flex: 1, flexDirection: "row", alignItems: "center", minHeight: FIELD_H, maxHeight: 120, paddingHorizontal: 14, paddingVertical: Platform.OS === "ios" ? 10 : 4, borderRadius: PILL_RADIUS, borderWidth: 1 },
  input:      { flex: 1, fontFamily: FontFamily.regular, fontSize: 15, padding: 0, maxHeight: 100 },
  // The +: the idle mic's circle (t.ctrl, a t.div hairline), the field's height.
  roundBtn:   { width: FIELD_H, height: FIELD_H, borderRadius: FIELD_H / 2, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  // Square to the field's height, so the two read as one control pair rather
  // than a button that outgrew its input. The glow sits on an outer view: a
  // gradient that clips its corners can't cast a shadow of its own.
  sendGlow:   { width: FIELD_H, height: FIELD_H, borderRadius: FIELD_H / 2 },
  sendBtn:    { width: FIELD_H, height: FIELD_H, borderRadius: FIELD_H / 2, alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
