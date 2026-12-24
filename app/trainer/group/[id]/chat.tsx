// Group chat thread.
//
// Same UI as the 1:1 thread — both render components/trainer/ChatThreadView, so
// the inverted list, day dividers, jump-to-latest and keyboard-frame input bar
// are literally the same code. What differs is here:
//   - received bubbles carry their author (a group has many senders),
//   - the header shows the group name + member count and opens the group page,
//   - the menu is about the PEOPLE in the thread: report someone, or block
//     them. A group has many senders, so each is a two-step sheet (what, then
//     who) rather than the 1:1 menu's single named target. Everything about the
//     group itself lives on the group's page, which the header links to,
//   - holding a message offers what the 1:1 thread does (ChatThreadView's hold
//     menu: react, reply, copy, Delete for you, and Delete for everyone on my
//     own or Report on someone else's; 0072), the server side of it here. A
//     reaction tells its author alone, never the group. Who reacted, and the
//     report reasons, are steps of the SAME sheet — one RN Modal per screen,
//   - blocked members' messages are filtered client-side. Blocking severs a
//     CONNECTION (0006) and group membership is independent of that, so in a
//     group the blocker doesn't own the blocked person stays a member and the
//     server still delivers their rows; hiding them here keeps a block
//     meaningful inside a group (Apple Guideline 1.2). Their reactions go with
//     them, and a reply to one of theirs says it's unavailable. The owner's
//     block takes them out of the group instead (0040, see onPickBlock).

import { useCallback, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Alert } from "react-native";
import { Pressable, TouchableOpacity } from "../../../../components/Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import FadeScreen from "../../../../components/FadeScreen";
import GlassButton from "../../../../components/GlassButton";
import Avatar from "../../../../components/Avatar";
import ChatBubble from "../../../../components/trainer/ChatBubble";
import ChatThreadView from "../../../../components/trainer/ChatThreadView";
import SimpleSheet from "../../../../components/trainer/SimpleSheet";
import { ReportReasonList } from "../../../../components/trainer/ReportReasonSheet";
import { ReactionsList, type Reactor } from "../../../../components/trainer/ReactionsList";
import { ProgramPickerList } from "../../../../components/trainer/ProgramPickerSheet";
import { ProgramSendStep } from "../../../../components/trainer/ProgramSendStep";
import type { AttachOption } from "../../../../components/trainer/AttachMenu";
import ProgramsIcon from "../../../../components/icons/ProgramsIcon";
import SendIcon from "../../../../components/icons/SendIcon";
import GroupAvatar from "../../../../components/trainer/GroupAvatar";
import SheetPill from "../../../../components/SheetPill";
import FlagIcon from "../../../../components/icons/FlagIcon";
import { APP_DARK, APP_LIGHT, FontFamily, DANGER } from "../../../../constants/theme";
import { useTheme } from "../../../../contexts/ThemeContext";
import { useAccountType } from "../../../../contexts/AccountTypeContext";
import {
  deleteGroupMessage,
  deleteMyGroupMessage,
  fetchGroup,
  fetchGroupMembers,
  fetchGroupThread,
  reactToGroupMessage,
  sendGroupMessage,
  subscribeToGroup,
} from "../../../../lib/groups";
import { getMyUid } from "../../../../lib/chat";
import {
  loadMessageHides, syncHiddenMessages, deleteForMe, undoDeleteForMe, loadBlockedIds, blockContact, reportPerson, reportMessage,
} from "../../../../utils/moderation";
import {
  markDeletedForMe, reactionsWithout, unmarkDeletedForMe, withHiddenQuotes, withQuotesShown, withReaction,
} from "../../../../utils/chatMessages";
import { sendProgramToGroup } from "../../../../utils/chatProgramSend";
import { filesOf, pickChatMedia, sendMediaToGroup, sendingMessage } from "../../../../utils/chatMediaSend";
import { keepSending, sendingTextMessage, withSent, withTextSent } from "../../../../utils/chatSending";
import { removeChatFiles, type ReadyMedia } from "../../../../lib/chatMedia";
import { MediaSendStep } from "../../../../components/trainer/MediaSendStep";
import { reportTextOf } from "../../../../utils/chatMedia";
import { useChatPrograms } from "../../../../hooks/useChatPrograms";
import { markGroupThreadRead } from "../../../../utils/groupStore";
import { sendingVoiceMessage, sendVoiceToGroup } from "../../../../utils/voiceSend";
import type { RecordedVoice } from "../../../../lib/voiceAudio";
import { getJSON } from "../../../../utils/storage";
import { alertMessage } from "../../../../utils/errors";
import { PROGRAMS_KEY, type SavedProgram } from "../../../../constants/programs";
import { canCoachGroup, type Group, type GroupMember, type GroupMessage } from "../../../../constants/groups";
import type { QuotedMessage, ReportReason } from "../../../../constants/chat";
import BackButton, { BACK_TOP, BACK_LEFT, BACK_SIZE } from "../../../../components/BackButton";

export default function GroupThreadScreen() {
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  // Blocking cleans up the local roster, which differs by account type.
  const { accountType } = useAccountType();

  const groupId = id ?? "";

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [messages, setMessages] = useState<GroupMessage[]>([]); // newest-first
  /** Mine, so the people list can leave me out of it. */
  const [myUid, setMyUid] = useState<string | null>(null);
  /**
   * The one sheet, and which step it's on (null = closed):
   *   menu → report | block   the header menu, then "who?"
   *   reasons                 why you're reporting a person or a message
   *   reactions               who reacted to a message with what
   *   programs → sendProgram  the +'s Send a Program: which, then with what
   * All steps of ONE sheet, never a second modal — two RN Modals mounted at
   * once is the bug where the second never presents again.
   */
  const [sheet, setSheet] = useState<
    | { step: "menu" | "report" | "block" }
    | { step: "reasons"; target: { kind: "message"; msg: GroupMessage } | { kind: "person"; member: GroupMember } }
    | { step: "reactions"; id: string }
    | { step: "programs" }
    | { step: "sendProgram"; program: SavedProgram }
    | { step: "sendMedia"; media: ReadyMedia }
    | null
  >(null);

  const displayName = group?.name || name || "Group";

  // Send a Program, for the group's owner and trainers alone, as on the
  // group's own page (user decision, 2026-12-02; 0073).
  const me = members.find(m => m.id === myUid);
  const iCoach = !!me && (me.isOwner || canCoachGroup(me.role));
  /** My programs, for the picker: read as it opens. */
  const [myPrograms, setMyPrograms] = useState<SavedProgram[]>([]);
  /** The message going with a program. */
  const [programNote, setProgramNote] = useState("");
  const sendingProgram = useRef(false);

  // The programs sent here, for their cards (hooks/useChatPrograms.ts): a
  // member's says who sent it, the sender's how many have added it.
  const programs = useChatPrograms({
    scope: groupId ? { groupId } : null,
    messages,
    myId: myUid,
    otherName: m => (m.mine ? "the group" : m.senderName),
  });

  const refresh = useCallback(async () => {
    if (!groupId) return;
    const uid = await getMyUid();
    if (!uid) return;
    setMyUid(uid);
    const [g, roster] = await Promise.all([fetchGroup(uid, groupId), fetchGroupMembers(groupId)]);
    if (!g) {
      // Deleted, or we were removed from it.
      Alert.alert("Group unavailable", "This group no longer exists, or you're no longer a member.");
      router.back();
      return;
    }
    const [thread, { hidden, deletedForMe }, blocked] = await Promise.all([
      fetchGroupThread(uid, groupId, roster),
      loadMessageHides(),
      loadBlockedIds(),
    ]);
    setGroup(g);
    setMembers(roster);
    // A reported message filtered out, one deleted for me kept in its place as
    // such (0078), and a reply to either says it's unavailable.
    const fresh = withHiddenQuotes(
      markDeletedForMe(
        [...thread]
          .reverse() // newest-first for the inverted list
          .filter(m => !hidden.has(m.id) && !blocked.has(m.senderId))
          .map(m => ({ ...m, reactions: reactionsWithout(m.reactions, blocked) })),
        deletedForMe,
      ),
      q => hidden.has(q.id) || deletedForMe.has(q.id) || (!!q.senderId && blocked.has(q.senderId)),
    );
    // A photo or video still uploading stays on top (it isn't on the server yet).
    setMessages(prev => keepSending(prev, fresh));
    // Read up to the newest message loaded, in server time (see markGroupRead):
    // the unfiltered thread, so a hidden message can't hold the stamp back.
    // This phone's mark first, so every badge kept from before clears at once
    // (utils/readMarks.ts).
    markGroupThreadRead(uid, groupId, thread[thread.length - 1]?.sentAtISO).catch(err => {
      if (__DEV__) console.warn("[avenas] mark group read", groupId, err);
    });
  }, [groupId, router]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      let unsubscribe: (() => void) | null = null;
      (async () => {
        // What this account deleted for itself on its other phones, before
        // the thread is drawn without it (0072).
        await syncHiddenMessages();
        if (cancelled) return;
        try {
          await refresh();
        } catch (err) {
          if (__DEV__) console.warn("[avenas] load group thread", groupId, err);
        }
        if (cancelled || !groupId) return;
        // Live delivery while the thread is open. My own inserts echo back here
        // too — skip them, since send() already put the message in state. Never
        // an UPDATE: a reaction on my message is someone else's change.
        const uid = await getMyUid();
        if (cancelled) return;
        const unsub = subscribeToGroup(groupId, (senderId, change) => {
          if (change === "UPDATE" || senderId !== uid) void refresh();
        });
        if (cancelled) unsub();
        else unsubscribe = unsub;
      })();
      return () => {
        cancelled = true;
        unsubscribe?.();
      };
    }, [groupId, refresh]),
  );

  /** What's typed: shown at once under the thread's id for it (it flies in
   *  from the box), then as sent; gone again if it didn't go, and then this
   *  throws (ChatThreadView restores the draft and alerts). */
  const send = useCallback(async (text: string, replyTo: QuotedMessage | null, localId: string) => {
    if (!groupId) throw new Error("no group");
    // Mine, so only my side of a run needs it: who I am comes with the sent one.
    const pending: GroupMessage = {
      ...sendingTextMessage(localId, text, replyTo),
      senderId: myUid ?? "",
      senderName: me?.name ?? "",
      senderPhotoUri: me?.photoUri,
    };
    setMessages(prev => [pending, ...prev]);
    try {
      const uid = myUid ?? (await getMyUid());
      if (!uid) throw new Error("not signed in");
      const msg = await sendGroupMessage(uid, groupId, text, members, replyTo ?? undefined);
      // A refresh may have brought it in already (withTextSent keeps one).
      setMessages(prev => withTextSent(prev, localId, msg));
    } catch (e) {
      setMessages(prev => prev.filter(m => m.id !== localId));
      throw e;
    }
  }, [groupId, members, me, myUid]);

  /** A voice message (0076): shown at once, played from this phone while it
   *  uploads, then the message as sent; gone again if it didn't go, and the
   *  thread hands the recording back to send again. */
  const sendVoice = useCallback(async (voice: RecordedVoice, replyTo: QuotedMessage | null) => {
    if (!groupId || !myUid) throw new Error("not signed in");
    const pending: GroupMessage = {
      ...sendingVoiceMessage(voice, replyTo),
      senderId: myUid,
      senderName: me?.name ?? "",
      senderPhotoUri: me?.photoUri,
    };
    setMessages(prev => [pending, ...prev]);
    try {
      const msg = await sendVoiceToGroup(groupId, members, voice, replyTo);
      setMessages(prev => withSent(prev, pending.id, msg));
    } catch (e) {
      setMessages(prev => prev.filter(m => m.id !== pending.id));
      throw e;
    }
  }, [groupId, myUid, me, members]);

  const closeSheet = useCallback(() => setSheet(null), []);

  const openPrograms = useCallback(() => {
    void getJSON<SavedProgram[]>(PROGRAMS_KEY, []).then(list => {
      setMyPrograms(Array.isArray(list) ? list : []);
      setSheet({ step: "programs" });
    });
  }, []);

  /** Send the program picked to the group, with its message: one go, one
   *  notification each (utils/chatProgramSend.ts). */
  const sendProgram = async () => {
    if (sheet?.step !== "sendProgram" || sendingProgram.current) return;
    const { program } = sheet;
    sendingProgram.current = true;
    closeSheet();
    try {
      const msg = await sendProgramToGroup(groupId, members, program, programNote);
      setMessages(prev => (prev.some(m => m.id === msg.id) ? prev : [msg, ...prev]));
      setProgramNote("");
    } catch (e) {
      Alert.alert("Couldn't send program", alertMessage(e, "Check your connection and try again."));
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

  /** Send the photo or video to the group: drawn at once from this phone
   *  while it uploads, then the message as sent; gone again, and said so, if
   *  it didn't go (utils/chatMediaSend.ts). */
  const sendMedia = async () => {
    if (sheet?.step !== "sendMedia" || !myUid) return;
    const { media } = sheet;
    const note = mediaNote;
    closeSheet();
    setMediaNote("");
    const pending: GroupMessage = {
      ...sendingMessage(media, note),
      senderId: myUid,
      senderName: me?.name ?? "",
      senderPhotoUri: me?.photoUri,
    };
    setMessages(prev => [pending, ...prev]);
    try {
      const msg = await sendMediaToGroup(groupId, members, media, note);
      setMessages(prev => withSent(prev, pending.id, msg));
    } catch (e) {
      setMessages(prev => prev.filter(m => m.id !== pending.id));
      Alert.alert(media.kind === "video" ? "Couldn't send video" : "Couldn't send photo", alertMessage(e, "Check your connection and try again."));
    }
  };

  // Everyone may send the group a photo or video; Send a Program is its
  // owner's and trainers'.
  const attach: AttachOption[] = [
    { key: "media", label: "Send a Photo or Video", icon: c => <Ionicons name="images-outline" size={21} color={c} />, onPress: () => { void pickMedia(); } },
    ...(iCoach
      ? [{ key: "program", label: "Send a Program", icon: (c: string) => <ProgramsIcon size={22} color={c} />, onPress: openPrograms }]
      : []),
  ];

  /** Who wrote a message: a member by their id, "Someone" once they've left. */
  const nameOf = useCallback((m: { senderId?: string }) =>
    members.find(x => x.id === m.senderId)?.name ?? "Someone", [members]);

  /**
   * React to a message (0072), or take mine off (null). Its author is told,
   * nobody else. Shown at once with the server's answer laid over it when it
   * comes, and put back if the server refuses.
   */
  const onReact = useCallback((msg: GroupMessage, emoji: string | null) => {
    if (!myUid) return;
    const before = msg.reactions;
    const setReactions = (reactions: Record<string, string> | undefined) =>
      setMessages(prev => prev.map(m => (m.id === msg.id ? { ...m, reactions } : m)));
    setReactions(withReaction(before, myUid, emoji));
    reactToGroupMessage(msg.id, emoji).then(setReactions, err => {
      if (__DEV__) console.warn("[avenas] react to group message", err);
      setReactions(before);
      Alert.alert(emoji ? "Couldn't react" : "Couldn't take your reaction off", "Check your connection and try again.");
    });
  }, [myUid]);

  /**
   * Delete for you (0072; ticked, and undoable, since 0078): the messages stay
   * in this group's chat as "Message deleted for you" on this account's
   * phones, and as they were for everyone else. Shown at once, and put back
   * if the server refuses (ChatThreadView asked first, and takes its banner's
   * Undo away).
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
      if (__DEV__) console.warn("[avenas] delete group messages for me", err);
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
      if (__DEV__) console.warn("[avenas] undo delete group messages for me", err);
      void refresh();
      Alert.alert("Couldn't undo", "Check your connection and try again.");
      throw err;
    }
  }, [refresh]);

  /**
   * Delete a message I sent, for everyone. Everyone in the group sees "Message
   * deleted by …" where it was, with the words (and its reactions) gone from
   * the server. Shown at once and put back if the server refuses, so a
   * deletion that didn't happen never looks like it did. (The owner's
   * reported-message removal below is separate: that takes someone else's
   * message out entirely.)
   */
  const onDeleteMessage = useCallback((msg: GroupMessage) => {
    closeSheet();
    Alert.alert(
      "Delete for everyone?",
      "It will show as deleted for everyone in the group.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setMessages(prev => prev.map(m => (m.id === msg.id
              ? { ...m, text: "", deleted: true, reactions: {}, attachment: undefined }
              : m.replyTo?.id === msg.id ? { ...m, replyTo: { ...m.replyTo, text: "", deleted: true } } : m)));
            try {
              await deleteMyGroupMessage(msg.id);
            } catch (err) {
              if (__DEV__) console.warn("[avenas] delete group message", err);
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
  }, [closeSheet, refresh]);

  const submitReport = async (reason: ReportReason) => {
    const target = sheet?.step === "reasons" ? sheet.target : null;
    closeSheet();
    if (!target) return;

    // A person reported from the menu: no message to take down, so this is
    // purely "look at this account".
    if (target.kind === "person") {
      const { id, name: personName, photoUri } = target.member;
      await reportPerson({ id, name: personName, photoUri }, reason);
      Alert.alert(
        "Report received",
        `Thanks, we review reports within 24 hours and remove content, and the people who post it, that breaks our guidelines. You can also block ${personName} from the menu.`,
      );
      return;
    }

    const author = { id: target.msg.senderId, name: target.msg.senderName, photoUri: target.msg.senderPhotoUri };
    await reportMessage(author, { id: target.msg.id, text: reportTextOf(target.msg) }, reason);
    await reportPerson(author, reason);
    // Hidden for me now; a reply to it says it's unavailable.
    setMessages(prev => withHiddenQuotes(prev.filter(m => m.id !== target.msg.id), q => q.id === target.msg.id));
    // The group owner can actually remove the content for everyone; anyone else
    // has hidden it for themselves (utils/moderation.ts:hideMessage).
    if (group?.isOwner) {
      try {
        await deleteGroupMessage(target.msg.id);
        // A photo or video goes from the bucket with it (0074: the owner may
        // remove a group's files).
        const a = target.msg.attachment;
        if (a && a.kind !== "program") await removeChatFiles(filesOf(a));
      } catch (err) {
        if (__DEV__) console.warn("[avenas] delete reported group message", err);
      }
    }
    Alert.alert(
      "Report received",
      group?.isOwner
        ? "Thanks, we review reports within 24 hours. The message has been removed from the group."
        : "Thanks, we review reports within 24 hours. The message is hidden for you.",
    );
  };

  /** Everyone but me — the only people there is anything to do about. */
  const others = useMemo(() => members.filter(m => m.id !== myUid), [members, myUid]);

  const onPickReport = useCallback((member: GroupMember) => {
    setSheet({ step: "reasons", target: { kind: "person", member } });
  }, []);

  /**
   * Block someone in the group. What it does depends on whose group it is
   * (migration 0040):
   *
   *   - the OWNER's block takes them out of the group, as it does from every
   *     group the owner created;
   *   - anyone else's leaves them in, since it isn't their group to change, and
   *     the blocker stops seeing them here instead: this screen filters their
   *     messages out on load, the program lists leave out what they send, and
   *     the server stops their notifications.
   *
   * Their messages leave the thread on the spot either way, rather than at the
   * next open.
   */
  const onPickBlock = useCallback((member: GroupMember) => {
    closeSheet();
    const owner = !!group?.isOwner;
    Alert.alert(
      `Block ${member.name}?`,
      owner
        ? "They'll be removed from this group and any other group you created, and you won't see them anywhere else in the app."
        : "You won't see their messages or programs in this group or anywhere else in the app. They stay in the group and aren't told.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: async () => {
            const { recorded } = await blockContact({ id: member.id, name: member.name, initials: member.initials }, accountType);
            // Their messages go, their reactions with them, and a reply to
            // one of theirs says it's unavailable.
            const gone = new Set([member.id]);
            setMessages(prev => withHiddenQuotes(
              prev.filter(m => m.senderId !== member.id).map(m => ({ ...m, reactions: reactionsWithout(m.reactions, gone) })),
              q => q.senderId === member.id,
            ));
            if (!owner) {
              Alert.alert("Blocked", `You won't see ${member.name}'s messages or programs any more.`);
            } else if (recorded) {
              setMembers(prev => prev.filter(m => m.id !== member.id));
              setGroup(g => g && { ...g, memberCount: Math.max(0, g.memberCount - 1) });
              Alert.alert("Blocked", `${member.name} has been removed from ${displayName}.`);
            } else {
              Alert.alert(
                `${member.name} is blocked`,
                "We couldn't reach the server, so they're still in the group. They'll be removed when you're back online.",
              );
            }
          },
        },
      ],
    );
  }, [accountType, closeSheet, group, displayName]);

  // Who reacted with what to the message whose reactions were tapped.
  const reactionsMsg = sheet?.step === "reactions" ? messages.find(m => m.id === sheet.id) : undefined;
  const reactors: Reactor[] = Object.entries(reactionsMsg?.reactions ?? {}).map(([uid, emoji]) => {
    const member = members.find(m => m.id === uid);
    return {
      id: uid, name: member?.name ?? "Someone", initials: member?.initials, photoUri: member?.photoUri,
      emoji, mine: uid === myUid,
    };
  });

  const memberLabel = useMemo(() => {
    const n = group?.memberCount ?? members.length;
    return `${n} member${n === 1 ? "" : "s"}`;
  }, [group, members]);

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + BACK_TOP }]}>
      <BackButton inline />
      {/* The photo and name open the group, the way tapping a thread's title
          does everywhere else. The menu used to be the only route there, and
          it's moderation-only now — without this, arriving from Messages (where
          Back returns to the conversation list) would leave no way through. */}
      <Pressable
        style={styles.headerTitle}
        onPress={() => router.navigate({ pathname: "/trainer/group/[id]", params: { id: groupId, name: displayName } })}
        accessibilityRole="button"
        accessibilityLabel={`Open ${displayName} group page`}
      >
        {/* The words fade as it's pressed, never the photo's circle: glass. */}
        {({ pressed }) => (<>
          <GroupAvatar uri={group?.photoUri} size={38} isDark={isDark} colorKey={groupId} />
          <View style={[styles.headerText, pressed && styles.pressed]}>
            <Text style={[styles.headerName, { color: t.tp }]} numberOfLines={1}>{displayName}</Text>
            <Text style={[styles.headerSub, { color: t.ts }]} numberOfLines={1}>{memberLabel}</Text>
          </View>
        </>)}
      </Pressable>
      <GlassButton onPress={() => setSheet({ step: "menu" })} size={BACK_SIZE} accessibilityLabel="Group options">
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
            // A group's own colour: the Group Chat tile's orchid (user
            // decision, 2026-10-22, the Chat Redesign canvas).
            tone="orchid"
            senderName={msg.mine ? undefined : msg.senderName}
            senderId={msg.senderId}
            senderPhotoUri={msg.senderPhotoUri}
            // A program sent here: its card, and a tap opening it (0073).
            program={msg.attachment?.kind === "program" ? programs.statusFor(msg) : undefined}
            onOpen={msg.attachment?.kind === "program" ? () => { void programs.open(msg); } : undefined}
            {...extras}
          />
        )}
        tone="orchid"
        onSend={send}
        placeholder={`Message ${displayName}…`}
        emptyText="No messages yet. Start the conversation 👋"
        header={header}
        myId={myUid}
        nameOf={nameOf}
        actions={{
          canReact: true,
          onReact,
          onReactionsPress: msg => setSheet({ step: "reactions", id: msg.id }),
          onDeleteForMe,
          onUndoDeleteForMe,
          onDeleteForEveryone: onDeleteMessage,
          onReport: msg => setSheet({ step: "reasons", target: { kind: "message", msg } }),
        }}
        attach={attach}
        onSendVoice={sendVoice}
        othersLabel="everyone else in the group"
      />

      <SimpleSheet
        visible={sheet !== null}
        onClose={closeSheet}
        stepKey={sheet?.step}
        // Back to the programs from the one picked: the glass chevron, top
        // left, never a pill under Send (user request, 2026-12-03).
        onStepBack={sheet?.step === "sendProgram" ? () => setSheet({ step: "programs" }) : undefined}
        footer={sheet?.step === "sendProgram" ? (
          <View style={styles.footer}>
            <SheetPill
              label="Send"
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
        {/* The header menu is step 1: what to do, then step 2: who to do it
            to. Everything about the group itself (members, leaving, deleting)
            lives on the group's page, so this menu is only about the people in
            the thread. Who reacted to a message, the report reasons and the
            +'s Send a Program and Send a Photo or Video are steps of this same
            sheet. */}
        {sheet?.step === "sendMedia" ? (
          <MediaSendStep media={sheet.media} to={`To everyone in ${displayName}`} note={mediaNote} onNoteChange={setMediaNote} />
        ) : sheet?.step === "programs" ? (
          <ProgramPickerList
            title="Send a Program"
            subtitle={`Pick a program to send to everyone in ${displayName}.`}
            programs={myPrograms}
            onPick={program => setSheet({ step: "sendProgram", program })}
          />
        ) : sheet?.step === "sendProgram" ? (
          <ProgramSendStep
            title="Send a Program"
            to={`To everyone in ${displayName}`}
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
            title={sheet.target.kind === "person" ? `Report ${sheet.target.member.name}` : "Report message"}
            onSubmit={submitReport}
            onCancel={closeSheet}
          />
        ) : !sheet || sheet.step === "menu" ? (
          <>
            <Text style={[styles.menuName, { color: t.tp }]} numberOfLines={1}>{displayName}</Text>
            <View style={styles.menu}>
              <SheetPill label="Report someone" icon={c => <FlagIcon size={18} color={c} />} onPress={() => setSheet({ step: "report" })} />
              <SheetPill label="Block someone" variant="danger" icon={c => <Ionicons name="ban-outline" size={18} color={c} />} onPress={() => setSheet({ step: "block" })} />
            </View>
            <Text style={[styles.menuHint, { color: t.ts }]}>
              Hold any message to react, reply, copy, delete or report it.
            </Text>
          </>
        ) : (
          <>
            <View style={styles.pickHeader}>
              <TouchableOpacity
                onPress={() => setSheet({ step: "menu" })}
                style={styles.pickBack}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Back"
              >
                <Ionicons name="chevron-back" size={20} color={t.tp} />
              </TouchableOpacity>
              <Text style={[styles.menuName, { color: t.tp, flex: 1, paddingBottom: 0 }]} numberOfLines={1}>
                {sheet.step === "report" ? "Report someone" : "Block someone"}
              </Text>
              <View style={styles.pickBack} />
            </View>
            {others.length === 0 ? (
              <Text style={[styles.menuHint, { color: t.ts, paddingBottom: 12 }]}>
                {"There's no one else in this group yet."}
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
                <View style={styles.menu}>
                  {/* One pill per person. Block names stay red, the colour the
                      step's own button was, without a wall of red fills. */}
                  {others.map(m => (
                    <SheetPill
                      key={m.id}
                      label={m.name}
                      tint={sheet.step === "block" ? DANGER : undefined}
                      icon={() => (
                        <Avatar
                          uri={m.photoUri}
                          initials={m.initials}
                          size={30}
                          colorKey={m.id}
                          textStyle={styles.pickInitials}
                        />
                      )}
                      onPress={() => (sheet.step === "report" ? onPickReport(m) : onPickBlock(m))}
                    />
                  ))}
                </View>
              </ScrollView>
            )}
          </>
        )}
      </SimpleSheet>
    </FadeScreen>
  );
}

const styles = StyleSheet.create({
  // No line under it (user decision, 2026-10-22, the Chat Redesign canvas).
  header:      { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: BACK_LEFT, paddingBottom: 12 },
  // Centred between the two round buttons, which are the same width.
  headerTitle: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  headerText:  { flexShrink: 1, minWidth: 0 },
  pressed:     { opacity: 0.7 },
  // The group's circle is GroupAvatar's own, at the 38pt this header used.
  headerName:  { fontFamily: FontFamily.bold, fontSize: 17, lineHeight: 22 },
  headerSub:   { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 16 },

  menuName:    { fontFamily: FontFamily.bold, fontSize: 18, textAlign: "center", paddingHorizontal: 24, paddingBottom: 6 },
  // Send a Program's buttons, in the sheet's footer.
  footer:      { paddingHorizontal: 20, paddingTop: 8, gap: 10 },
  // Room for the pills' shadows inside the person list's ScrollView too.
  menu:        { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6, gap: 12 },
  menuHint:    { fontFamily: FontFamily.regular, fontSize: 12, textAlign: "center", paddingHorizontal: 24, paddingTop: 10 },

  // Step 2 — pick a person. The back chevron and the spacer opposite it are the
  // same width so the title stays centred.
  pickHeader:  { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 6 },
  pickBack:    { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  pickInitials:{ fontFamily: FontFamily.bold, fontSize: 13 },
});
