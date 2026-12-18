// 1:1 chat thread.
//
// The thread itself (inverted list, day dividers, jump-to-latest, keyboard-frame
// input bar, and what holding a message opens) lives in
// components/trainer/ChatThreadView so this screen and the group thread render
// the same UI. What stays here is what's specific to a conversation with ONE
// person: the header, the realtime subscription filtered to that peer, the
// Report / Block / Remove-connection menu, and the server side of holding a
// message (reacting, Delete for you, Delete for everyone on my own, Report on
// theirs; 0072).
//
// All of it is ONE sheet with steps, not a sheet per job: two RN Modals mounted
// on a screen at once is the bug where the second never presents again. The
// hold menu isn't a Modal: it's drawn over the thread.

import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Alert } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import FadeScreen from "../../../components/FadeScreen";
import GlassButton from "../../../components/GlassButton";
import Avatar from "../../../components/Avatar";
import ChatBubble from "../../../components/trainer/ChatBubble";
import ChatThreadView from "../../../components/trainer/ChatThreadView";
import SimpleSheet from "../../../components/trainer/SimpleSheet";
import { ReportReasonList } from "../../../components/trainer/ReportReasonSheet";
import { ReactionsList, type Reactor } from "../../../components/trainer/ReactionsList";
import { ProgramPickerList } from "../../../components/trainer/ProgramPickerSheet";
import { ProgramSendStep } from "../../../components/trainer/ProgramSendStep";
import type { AttachOption } from "../../../components/trainer/AttachMenu";
import ProgramsIcon from "../../../components/icons/ProgramsIcon";
import SendIcon from "../../../components/icons/SendIcon";
import SheetPill from "../../../components/SheetPill";
import UserRoundMinusIcon from "../../../components/icons/UserRoundMinusIcon";
import FlagIcon from "../../../components/icons/FlagIcon";
import { APP_DARK, APP_LIGHT, FontFamily, ACCT } from "../../../constants/theme";
import { useTheme } from "../../../contexts/ThemeContext";
import { useAccountType } from "../../../contexts/AccountTypeContext";
import { loadThread, appendMessage, markThreadRead, deleteMessage, reactToMessage, canReactIn } from "../../../utils/chatStore";
import { fetchPeerRead, getMyUid, isCloudContactId, subscribeToInbound, subscribeToPeerRead } from "../../../lib/chat";
import { getMyConnections } from "../../../lib/connections";
import { makeInitials } from "../../../utils/trainerStore";
import {
  loadMessageHides, syncHiddenMessages, deleteForMe, undoDeleteForMe, loadBlockedIds, blockContact, unaddContact, reportPerson, reportMessage,
} from "../../../utils/moderation";
import {
  markDeletedForMe, seenMessageId, unmarkDeletedForMe, withHiddenQuotes, withQuotesShown, withReaction,
} from "../../../utils/chatMessages";
import { programOptionsWith } from "../../../utils/chatPrograms";
import { sendProgramToPerson } from "../../../utils/chatProgramSend";
import { filesOf, pickChatMedia, sendMediaToPerson, sendingMessage } from "../../../utils/chatMediaSend";
import { keepSending, sendingTextMessage, withSent, withTextSent } from "../../../utils/chatSending";
import { removeChatFiles, type ReadyMedia } from "../../../lib/chatMedia";
import { MediaSendStep } from "../../../components/trainer/MediaSendStep";
import { reportTextOf } from "../../../utils/chatMedia";
import { useChatPrograms } from "../../../hooks/useChatPrograms";
import { sendingVoiceMessage, sendVoiceToPerson } from "../../../utils/voiceSend";
import type { RecordedVoice } from "../../../lib/voiceAudio";
import { loadConnectionRoles } from "../../../lib/connectionRoles";
import { getJSON } from "../../../utils/storage";
import { PROGRAMS_KEY, type SavedProgram } from "../../../constants/programs";
import type { ChatMessage, QuotedMessage, ReportReason } from "../../../constants/chat";
import BackButton, { BACK_TOP, BACK_LEFT, BACK_SIZE } from "../../../components/BackButton";
import MutedBell from "../../../components/MutedBell";
import { useAuth } from "../../../contexts/AuthContext";
import { useConnectionPresence } from "../../../hooks/useConnectionPresence";
import { useNotificationMutes } from "../../../hooks/useNotificationMutes";
import { setMuted } from "../../../utils/notificationMutes";
import { alertMessage } from "../../../utils/errors";
import { isActiveNow, presenceLabel } from "../../../utils/presence";

export default function ChatThreadScreen() {
  const router = useRouter();
  const { id, name, initials, photo } = useLocalSearchParams<{ id: string; name?: string; initials?: string; photo?: string }>();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const { accountType } = useAccountType();

  const contactId = id ?? "";
  // When they were last on the app, for the header (null when hidden or never
  // active; absent for someone not connected), kept fresh while focused.
  const { presenceById } = useConnectionPresence();
  // Whether I've muted them (0068, kept by the server): a real account only.
  const { userId } = useAuth();
  const owner = userId ?? "";
  const mutes = useNotificationMutes(owner);
  const canMute = isCloudContactId(contactId);
  const contactMuted = canMute && mutes.people.has(contactId);
  // A notification opens this with the id alone (the url the database puts on
  // a message's push carries no name), and the header read "Chat". Then who
  // they are comes from the connection list.
  const [found, setFound] = useState<{ name: string; initials: string; photo?: string } | null>(null);
  useEffect(() => {
    if (name || !contactId) return;
    let cancelled = false;
    getMyConnections()
      .then(conns => {
        const c = conns.find(x => x.otherId === contactId);
        if (!cancelled && c?.name) setFound({ name: c.name, initials: makeInitials(c.name), photo: c.photoUri });
      })
      .catch(err => { if (__DEV__) console.warn("[avenas] chat contact", err); });
    return () => { cancelled = true; };
  }, [name, contactId]);
  const displayName = name || found?.name || "Chat";
  const displayInitials = initials || found?.initials || (displayName.slice(0, 2).toUpperCase());
  const avatarUri = photo || found?.photo;
  const contact = { id: contactId, name: displayName, initials: displayInitials };

  const [messages, setMessages] = useState<ChatMessage[]>([]); // newest-first
  /** How far they've read our thread (0075): "Seen" under my last message
   *  once it reaches it. A real connection's only. */
  const [peerRead, setPeerRead] = useState<string | null>(null);
  const seenId = seenMessageId(messages, peerRead);
  /** The one sheet, and which step it's on. null = closed. */
  const [sheet, setSheet] = useState<
    | { step: "menu" }
    | { step: "reasons"; target: { kind: "user" } | { kind: "message"; msg: ChatMessage } }
    | { step: "reactions"; id: string }
    | { step: "programs"; mode: "share" | "review" }
    | { step: "sendProgram"; mode: "share" | "review"; program: SavedProgram }
    | { step: "sendMedia"; media: ReadyMedia }
    | null
  >(null);
  const closeSheet = useCallback(() => setSheet(null), []);

  // What the + offers here (0073; user decision, 2026-12-02): their trainer
  // sends them programs to use, and they send their trainer programs for
  // review. From how we're connected, read each time the chat comes into view.
  const [programOptions, setProgramOptions] = useState({ send: false, review: false });
  useFocusEffect(useCallback(() => {
    if (!isCloudContactId(contactId)) return;
    let cancelled = false;
    Promise.all([getMyConnections(), loadConnectionRoles()])
      .then(([conns, roles]) => {
        const c = conns.find(x => x.otherId === contactId && x.status === "accepted");
        if (!cancelled) {
          setProgramOptions(programOptionsWith(accountType, c ? { accountType: c.accountType, role: roles.get(contactId) } : null));
        }
      })
      .catch(err => { if (__DEV__) console.warn("[avenas] chat program options", err); });
    return () => { cancelled = true; };
  }, [accountType, contactId]));
  /** My programs, for the picker: read as it opens, so a program made a
   *  moment ago is there. */
  const [myPrograms, setMyPrograms] = useState<SavedProgram[]>([]);
  /** The message going with a program. */
  const [programNote, setProgramNote] = useState("");
  const sendingProgram = useRef(false);

  // The programs sent here, for their cards (hooks/useChatPrograms.ts).
  const programs = useChatPrograms({
    scope: isCloudContactId(contactId) ? { peerId: contactId } : null,
    messages,
    myId: owner || null,
    otherName: () => displayName,
  });

  const openPrograms = useCallback((mode: "share" | "review") => {
    void getJSON<SavedProgram[]>(PROGRAMS_KEY, []).then(list => {
      setMyPrograms(Array.isArray(list) ? list : []);
      setSheet({ step: "programs", mode });
    });
  }, []);

  /** Send the program picked, with its message: one go, one notification
   *  (utils/chatProgramSend.ts). */
  const sendProgram = async () => {
    if (sheet?.step !== "sendProgram" || sendingProgram.current) return;
    const { program, mode } = sheet;
    sendingProgram.current = true;
    closeSheet();
    try {
      const msg = await sendProgramToPerson(contactId, program, mode, programNote);
      setMessages(prev => [msg, ...prev]);
      setProgramNote("");
    } catch (e) {
      Alert.alert(mode === "review" ? "Couldn't send it for review" : "Couldn't send program", alertMessage(e, "Check your connection and try again."));
    } finally {
      sendingProgram.current = false;
    }
  };

  /** The message going with a photo or video. */
  const [mediaNote, setMediaNote] = useState("");

  /** Pick a photo or video, and look at it before it goes (user decision:
   *  it's sent on Send, never on the pick). */
  const pickMedia = useCallback(async () => {
    const media = await pickChatMedia();
    if (!media) return;
    setMediaNote("");
    setSheet({ step: "sendMedia", media });
  }, []);

  /** Send the photo or video: drawn at once from this phone while it
   *  uploads, then the message as sent; gone again, and said so, if it
   *  didn't go (utils/chatMediaSend.ts). */
  const sendMedia = async () => {
    if (sheet?.step !== "sendMedia") return;
    const { media } = sheet;
    const note = mediaNote;
    closeSheet();
    setMediaNote("");
    const pending = sendingMessage(media, note);
    setMessages(prev => [pending, ...prev]);
    try {
      const msg = await sendMediaToPerson(contactId, media, note);
      setMessages(prev => withSent(prev, pending.id, msg));
    } catch (e) {
      setMessages(prev => prev.filter(m => m.id !== pending.id));
      Alert.alert(media.kind === "video" ? "Couldn't send video" : "Couldn't send photo", alertMessage(e, "Check your connection and try again."));
    }
  };

  const attach: AttachOption[] = [
    ...(isCloudContactId(contactId)
      ? [{ key: "media", label: "Send a Photo or Video", icon: (c: string) => <Ionicons name="images-outline" size={21} color={c} />, onPress: () => { void pickMedia(); } }]
      : []),
    ...(programOptions.send
      ? [{ key: "program", label: "Send a Program", icon: (c: string) => <ProgramsIcon size={22} color={c} />, onPress: () => openPrograms("share") }]
      : []),
    ...(programOptions.review
      ? [{ key: "review", label: "Send for Review", icon: (c: string) => <ProgramsIcon size={22} color={c} />, onPress: () => openPrograms("review") }]
      : []),
  ];

  // Re-fetch the thread (merged local + cloud) and mark it read. Used by the
  // focus effect and by the realtime subscription when a message arrives live.
  const refresh = useCallback(async () => {
    const thread = contactId ? await loadThread(contactId) : [];
    const { hidden, deletedForMe } = await loadMessageHides();
    // newest-first for the inverted list; a reported message filtered out,
    // one deleted for me kept in its place as such (0078), and a reply to
    // either says it's unavailable
    setMessages(prev => keepSending(prev, withHiddenQuotes(
      markDeletedForMe([...thread].reverse().filter(m => !hidden.has(m.id)), deletedForMe),
      q => hidden.has(q.id) || deletedForMe.has(q.id),
    )));
    // Viewing clears the unread badge: seen up to the newest message loaded,
    // which every badge kept from before hears at once (utils/readMarks.ts).
    if (contactId) void markThreadRead(contactId, thread[thread.length - 1]?.sentAtISO);
  }, [contactId]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      let unsubscribe: (() => void) | null = null;
      (async () => {
        // Defence-in-depth: every UI path filters blocked users out of the lists
        // that link here, but a stale router history or a deep-link could still
        // land on a blocked contact's thread. Bail out before we read their
        // messages so a block can't be bypassed by navigation.
        if (contactId) {
          const blocked = await loadBlockedIds();
          if (cancelled) return;
          if (blocked.has(contactId)) {
            router.back();
            return;
          }
        }
        // What this account deleted for itself on its other phones, before
        // the thread is drawn without it (0072).
        await syncHiddenMessages();
        if (cancelled) return;
        await refresh();
        // Real connections get live delivery while the thread is open; without
        // realtime (offline, Expo Go hiccup) the focus-effect reload still
        // catches up on the next visit.
        const uid = await getMyUid();
        if (cancelled || !uid || !isCloudContactId(contactId)) return;
        const unsub = subscribeToInbound(uid, peerId => {
          if (peerId === contactId) refresh();
        });
        // How far they've read, for "Seen" under my last message (0075),
        // and live while the chat is open.
        const unsubRead = subscribeToPeerRead(uid, contactId, iso => setPeerRead(iso));
        void fetchPeerRead(uid, contactId).then(iso => { if (!cancelled) setPeerRead(iso); });
        if (cancelled) { unsub(); unsubRead(); }
        else unsubscribe = () => { unsub(); unsubRead(); };
      })();
      return () => {
        cancelled = true;
        unsubscribe?.();
      };
    }, [contactId, refresh]),
  );

  const onReportUser = () => setSheet({ step: "reasons", target: { kind: "user" } });

  /** Nothing from them (their messages, here or in a group, and the programs
   *  and reviews they send) reaches me while muted. */
  const onToggleMute = async () => {
    closeSheet();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await setMuted(owner, { person: contactId }, !contactMuted);
    } catch (e) {
      Alert.alert(contactMuted ? `Couldn't unmute ${displayName}` : `Couldn't mute ${displayName}`, alertMessage(e, "Check your connection and try again."));
    }
  };

  const onBlock = () => {
    closeSheet();
    Alert.alert(
      `Block ${displayName}?`,
      "They'll be removed from your connections and from any group you created, and can no longer message you. You can unblock them later in Settings.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: async () => {
          const { severed } = await blockContact(contact, accountType);
          router.back();
          if (!severed) Alert.alert(`${displayName} is blocked`, "We couldn't reach the server to sever the connection. It will finish when you're back online.");
        } },
      ],
    );
  };

  const onUnadd = () => {
    closeSheet();
    Alert.alert(
      `Remove ${displayName}?`,
      "This removes your connection. Any programs already shared stay in your library.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: async () => {
          const { severed } = await unaddContact(contactId, accountType);
          if (severed) {
            router.back();
          } else {
            // Unlike block, nothing filters an un-added person out while
            // offline — the connection is genuinely still up, so say so.
            Alert.alert("Couldn't remove connection", "We couldn't reach the server, so the connection wasn't removed. Check your internet and try again.");
          }
        } },
      ],
    );
  };

  /**
   * React to a message (0072), or take mine off (null). Shown at once with the
   * server's answer laid over it when it comes, and put back if the server
   * refuses, so a reaction that didn't happen never looks like it did.
   */
  const onReact = useCallback((msg: ChatMessage, emoji: string | null) => {
    if (!owner) return;
    const before = msg.reactions;
    const setReactions = (reactions: Record<string, string> | undefined) =>
      setMessages(prev => prev.map(m => (m.id === msg.id ? { ...m, reactions } : m)));
    setReactions(withReaction(before, owner, emoji));
    reactToMessage(contactId, msg.id, emoji).then(setReactions, err => {
      if (__DEV__) console.warn("[avenas] react to message", err);
      setReactions(before);
      Alert.alert(emoji ? "Couldn't react" : "Couldn't take your reaction off", "Check your connection and try again.");
    });
  }, [contactId, owner]);

  /**
   * Delete for you (0072; ticked, and undoable, since 0078): the messages stay
   * in this chat as "Message deleted for you" on this account's phones, and
   * as they were for them. Shown at once, and put back if the server refuses
   * (ChatThreadView asked first, and takes its banner's Undo away).
   */
  const onDeleteForMe = useCallback(async (ids: string[]) => {
    const gone = new Set(ids);
    // A reply to one now says it's unavailable.
    setMessages(prev => withHiddenQuotes(markDeletedForMe(prev, gone), q => gone.has(q.id)));
    try {
      const done = await deleteForMe(ids);
      // One the server wouldn't take (removed meanwhile): the thread as it is.
      if (done.length < gone.size) void refresh();
    } catch (err) {
      if (__DEV__) console.warn("[avenas] delete for me", err);
      void refresh();
      Alert.alert(ids.length === 1 ? "Couldn't delete message" : "Couldn't delete messages", "Check your connection and try again.");
      throw err;
    }
  }, [refresh]);

  /** Undo it (0078): back at once as sent, a reply's quote of one with its
   *  words again, and deleted again if the server refuses. */
  const onUndoDeleteForMe = useCallback(async (ids: string[]) => {
    const back = new Set(ids);
    setMessages(prev => withQuotesShown(unmarkDeletedForMe(prev, back), back));
    try {
      const shown = await undoDeleteForMe(ids);
      if (shown.length < back.size) void refresh();
    } catch (err) {
      if (__DEV__) console.warn("[avenas] undo delete for me", err);
      void refresh();
      Alert.alert("Couldn't undo", "Check your connection and try again.");
      throw err;
    }
  }, [refresh]);

  /**
   * Delete a message I sent, for everyone. It stays in the thread as "You
   * deleted this message", and as "Message deleted by …" on their side, with
   * the words gone from the server. Shown at once and put back if the server
   * refuses, so a deletion that didn't happen never looks like it did.
   */
  const onDeleteMessage = useCallback((msg: ChatMessage) => {
    closeSheet();
    Alert.alert(
      "Delete for everyone?",
      `It will show as deleted for ${displayName} too.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            // Its words, reactions and card go; a reply to it says it was
            // deleted.
            setMessages(prev => prev.map(m => (m.id === msg.id
              ? { ...m, text: "", deleted: true, reactions: {}, attachment: undefined }
              : m.replyTo?.id === msg.id ? { ...m, replyTo: { ...m.replyTo, text: "", deleted: true } } : m)));
            try {
              await deleteMessage(contactId, msg.id);
            } catch (err) {
              if (__DEV__) console.warn("[avenas] delete message", err);
              void refresh();
              Alert.alert("Couldn't delete message", "Check your connection and try again.");
              return;
            }
            // A photo or video goes from the bucket with it (0074).
            if (msg.attachment && msg.attachment.kind !== "program") {
              removeChatFiles(filesOf(msg.attachment)).catch(err => {
                if (__DEV__) console.warn("[avenas] remove chat files", err);
              });
            }
          },
        },
      ],
    );
  }, [closeSheet, contactId, displayName, refresh]);

  const submitReport = async (reason: ReportReason) => {
    const target = sheet?.step === "reasons" ? sheet.target : null;
    closeSheet();
    if (!target) return;
    if (target.kind === "message") {
      await reportMessage(contact, { id: target.msg.id, text: reportTextOf(target.msg) }, reason);
      // Hidden for me now; a reply to it says it's unavailable.
      setMessages(prev => withHiddenQuotes(prev.filter(m => m.id !== target.msg.id), q => q.id === target.msg.id));
      Alert.alert("Report received", "Thanks, we review reports within 24 hours and remove content (and the people who post it) that breaks our guidelines.");
    } else {
      // reportPerson routes an "inappropriate name or photo" report to the
      // profile kind, which snapshots both before they can be changed.
      await reportPerson({ ...contact, photoUri: avatarUri || undefined }, reason);
      Alert.alert(
        "Report received",
        `Thanks, we review reports within 24 hours. Would you also like to block ${displayName}?`,
        [
          { text: "Not now", style: "cancel" },
          { text: "Block", style: "destructive", onPress: async () => {
            const { severed } = await blockContact(contact, accountType);
            router.back();
            if (!severed) Alert.alert(`${displayName} is blocked`, "We couldn't reach the server to sever the connection. It will finish when you're back online.");
          } },
        ],
      );
    }
  };

  /** What's typed: shown at once under the thread's id for it (it flies in
   *  from the box), then as sent; gone again if it didn't go, and then this
   *  throws (ChatThreadView restores the draft and alerts). */
  const send = useCallback(async (text: string, replyTo: QuotedMessage | null, localId: string) => {
    if (!contactId) throw new Error("no conversation");
    setMessages(prev => [sendingTextMessage(localId, text, replyTo), ...prev]); // bottom of the inverted list
    try {
      const msg = await appendMessage(contactId, text, replyTo ?? undefined);
      setMessages(prev => withTextSent(prev, localId, msg));
    } catch (e) {
      setMessages(prev => prev.filter(m => m.id !== localId));
      throw e;
    }
  }, [contactId]);

  /** A voice message (0076): shown at once, played from this phone while it
   *  uploads, then the message as sent; gone again if it didn't go, and the
   *  thread hands the recording back to send again. */
  const sendVoice = useCallback(async (voice: RecordedVoice, replyTo: QuotedMessage | null) => {
    const pending = sendingVoiceMessage(voice, replyTo);
    setMessages(prev => [pending, ...prev]);
    try {
      const msg = await sendVoiceToPerson(contactId, voice, replyTo);
      setMessages(prev => withSent(prev, pending.id, msg));
    } catch (e) {
      setMessages(prev => prev.filter(m => m.id !== pending.id));
      throw e;
    }
  }, [contactId]);

  // Who reacted with what to the message whose reactions were tapped.
  const reactionsMsg = sheet?.step === "reactions" ? messages.find(m => m.id === sheet.id) : undefined;
  const reactors: Reactor[] = Object.entries(reactionsMsg?.reactions ?? {}).map(([uid, emoji]) => (uid === owner
    ? { id: uid, name: "You", emoji, mine: true }
    : { id: uid, name: displayName, initials: displayInitials, photoUri: avatarUri || undefined, emoji, mine: false }));

  // Who it is, centred between back and ⋯, with when they were last on the
  // app under the name (hidden, as everywhere, when they've turned Activity
  // Status off; nothing says so). No line under the header (user decision,
  // 2026-10-22, the Chat Redesign canvas).
  const lastActive = presenceById.get(contactId);
  const header = (
    <View style={[styles.header, { paddingTop: insets.top + BACK_TOP }]}>
      <BackButton inline />
      <View style={styles.headerTitle} accessible accessibilityRole="header"
        accessibilityLabel={lastActive ? `${displayName}, ${presenceLabel(lastActive)}` : displayName}>
        <Avatar
          uri={avatarUri || undefined}
          initials={displayInitials}
          size={38}
          colorKey={id}
          textStyle={styles.avatarText}
        />
        <View style={styles.headerText}>
          <View style={styles.headerNameRow}>
            <Text style={[styles.headerName, { color: t.tp }]} numberOfLines={1}>{displayName}</Text>
            {contactMuted ? <MutedBell size={15} /> : null}
          </View>
          {lastActive ? (
            <View style={styles.presenceRow}>
              <View style={[styles.presenceDot, { backgroundColor: isActiveNow(lastActive) ? ACCT : t.ts }]} />
              <Text style={[styles.headerSub, { color: t.ts }]} numberOfLines={1}>{presenceLabel(lastActive)}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <GlassButton onPress={() => setSheet({ step: "menu" })} size={BACK_SIZE} accessibilityLabel="Conversation options">
        <Ionicons name="ellipsis-horizontal" size={20} color={t.tp} />
      </GlassButton>
    </View>
  );

  return (
    <FadeScreen style={{ backgroundColor: t.bg }}>
      <ChatThreadView
        messages={messages}
        renderBubble={(msg, run, extras) => (
          <ChatBubble
            msg={msg}
            run={run}
            tone="green"
            authorName={displayName}
            // A program sent here: its card, and a tap opening it (0073).
            program={msg.attachment?.kind === "program" ? programs.statusFor(msg) : undefined}
            onOpen={msg.attachment?.kind === "program" ? () => { void programs.open(msg); } : undefined}
            {...extras}
          />
        )}
        tone="green"
        onSend={send}
        placeholder={`Message ${displayName}…`}
        header={header}
        myId={owner || null}
        nameOf={() => displayName}
        actions={{
          canReact: canReactIn(contactId),
          onReact,
          onReactionsPress: msg => setSheet({ step: "reactions", id: msg.id }),
          onDeleteForMe,
          onUndoDeleteForMe,
          onDeleteForEveryone: onDeleteMessage,
          onReport: msg => setSheet({ step: "reasons", target: { kind: "message", msg } }),
        }}
        attach={attach}
        seenId={seenId}
        // A real connection's chat: a mock contact's has nowhere to keep one.
        onSendVoice={isCloudContactId(contactId) ? sendVoice : undefined}
        othersLabel={displayName}
      />

      <SimpleSheet
        visible={sheet !== null}
        onClose={closeSheet}
        stepKey={sheet?.step}
        // Back to the programs from the one picked: the glass chevron, top
        // left, never a pill under Send (user request, 2026-12-03).
        onStepBack={sheet?.step === "sendProgram" ? () => setSheet({ step: "programs", mode: sheet.mode }) : undefined}
        footer={sheet?.step === "sendProgram" ? (
          <View style={styles.footer}>
            <SheetPill
              label={sheet.mode === "review" ? "Send for Review" : "Send"}
              variant="primary"
              icon={c => <SendIcon size={16} color={c} />}
              onPress={() => { void sendProgram(); }}
              needsConnection
            />
          </View>
        ) : sheet?.step === "sendMedia" ? (
          <View style={styles.footer}>
            <SheetPill
              label="Send"
              variant="primary"
              icon={c => <SendIcon size={16} color={c} />}
              onPress={() => { void sendMedia(); }}
              needsConnection
            />
            <SheetPill label="Cancel" variant="cancel" onPress={closeSheet} />
          </View>
        ) : sheet?.step === "programs" ? (
          <View style={styles.footer}>
            <SheetPill label="Cancel" variant="cancel" onPress={closeSheet} />
          </View>
        ) : undefined}
      >
        {sheet?.step === "sendMedia" ? (
          <MediaSendStep media={sheet.media} to={`To ${displayName}`} note={mediaNote} onNoteChange={setMediaNote} />
        ) : sheet?.step === "programs" ? (
          <ProgramPickerList
            title={sheet.mode === "review" ? "Send for Review" : "Send a Program"}
            subtitle={sheet.mode === "review"
              ? `Pick a program to send to ${displayName} for review.`
              : `Pick a program to send to ${displayName}.`}
            programs={myPrograms}
            onPick={program => setSheet({ step: "sendProgram", mode: sheet.mode, program })}
          />
        ) : sheet?.step === "sendProgram" ? (
          <ProgramSendStep
            title={sheet.mode === "review" ? "Send for Review" : "Send a Program"}
            to={`To ${displayName}`}
            program={sheet.program}
            note={programNote}
            onNoteChange={setProgramNote}
          />
        ) : sheet?.step === "reactions" ? (
          <ReactionsList
            reactors={reactors}
            onRemoveMine={() => {
              closeSheet();
              if (reactionsMsg) onReact(reactionsMsg, null);
            }}
          />
        ) : sheet?.step === "reasons" ? (
          <ReportReasonList
            title={sheet.target.kind === "message" ? "Report message" : `Report ${displayName}`}
            onSubmit={submitReport}
            onCancel={closeSheet}
          />
        ) : (
          // Conversation options — Mute, then Report / Block / Remove (Apple
          // Guideline 1.2)
          <>
            <Text style={[styles.menuName, { color: t.tp }]} numberOfLines={1}>{displayName}</Text>
            <View style={styles.menu}>
              {canMute && (
                <SheetPill
                  label={contactMuted ? "Unmute notifications" : "Mute notifications"}
                  icon={c => <Ionicons name={contactMuted ? "notifications-outline" : "notifications-off-outline"} size={18} color={c} />}
                  onPress={() => { void onToggleMute(); }}
                  accessibilityState={{ selected: contactMuted }}
                  needsConnection
                />
              )}
              <SheetPill label="Report" icon={c => <FlagIcon size={18} color={c} />} onPress={onReportUser} />
              <SheetPill label="Block" variant="danger" icon={c => <Ionicons name="ban-outline" size={18} color={c} />} onPress={onBlock} />
              <SheetPill label="Remove connection" icon={c => <UserRoundMinusIcon size={18} color={c} />} onPress={onUnadd} />
            </View>
            <Text style={[styles.menuHint, { color: t.ts }]}>
              Hold any message to react, reply, copy, delete or report it.
            </Text>
          </>
        )}
      </SimpleSheet>
    </FadeScreen>
  );
}

const styles = StyleSheet.create({
  header:     { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: BACK_LEFT, paddingBottom: 12 },
  // Centred between the two round buttons, which are the same width.
  headerTitle: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  headerText: { flexShrink: 1, minWidth: 0 },
  // The name, and the muted bell after it when they're muted.
  headerNameRow: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  avatarText: { fontFamily: FontFamily.bold, fontSize: 13 },
  headerName: { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 17, lineHeight: 22 },
  presenceRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  presenceDot: { width: 7, height: 7, borderRadius: 4 },
  headerSub:  { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 16 },

  menuName:   { fontFamily: FontFamily.bold, fontSize: 18, textAlign: "center", paddingHorizontal: 24, paddingBottom: 6 },
  // Send a Program's buttons, in the sheet's footer.
  footer:     { paddingHorizontal: 20, paddingTop: 8, gap: 10 },
  menu:       { paddingHorizontal: 20, paddingTop: 10, gap: 12 },
  // The group chat's menu hint, value for value.
  menuHint:   { fontFamily: FontFamily.regular, fontSize: 12, textAlign: "center", paddingHorizontal: 24, paddingTop: 10 },
});
