// Conversations list — the chat hub for the trainer section.
//
// Lists everyone you've added (clients/coaches for a trainer; trainers for a
// gym user) with a last-message preview, newest first. The "+" opens the
// broadcast composer (message several people at once). Tapping a row opens that
// 1:1 thread. Real connections message through the backend; mock-roster people
// stay local (utils/chatStore routes per contact).

import { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, Alert,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ABOVE_KEYBOARD_TOOLS } from "../../constants/floatingBars";
import { useRouter, useFocusEffect } from "expo-router";
import { BlurView } from "expo-blur";
import MaskedView from "../../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import FadeScreen from "../../components/FadeScreen";
import NeuCard from "../../components/NeuCard";
import BounceButton from "../../components/BounceButton";
import GlassButton from "../../components/GlassButton";
import ChatIcon from "../../components/icons/ChatIcon";
import GroupAvatar from "../../components/trainer/GroupAvatar";
import MessageComposeSheet from "../../components/trainer/MessageComposeSheet";
import Avatar from "../../components/Avatar";
import KeyboardDismissButton from "../../components/KeyboardDismissButton";
import SearchField from "../../components/SearchField";
import { APP_DARK, APP_LIGHT, FontFamily, ACCT } from "../../constants/theme";
import { PILL_SHADOW } from "../../constants/buttons";
import { useTheme } from "../../contexts/ThemeContext";
import { useAccountType } from "../../contexts/AccountTypeContext";
import { useAuth } from "../../contexts/AuthContext";
import { useReadMarks } from "../../hooks/useReadMarks";
import { groupMark, lastInAt, personMark, unreadNow } from "../../utils/readMarks";
import { loadChatContacts, loadAllThreads, broadcastMessage, loadReads, countUnreadInThread, previewText } from "../../utils/chatStore";
import { loadGroupRows, type GroupChatRow } from "../../utils/groupStore";
import { makeInitials } from "../../utils/trainerStore";
import { getMyConnections } from "../../lib/connections";
import { isCloudContactId } from "../../lib/chat";
import type { RecordedVoice } from "../../lib/voiceAudio";
import { sendVoiceToMany } from "../../utils/voiceSend";
import UnreadBadge from "../../components/UnreadBadge";
import { loadBlockedIds, syncHiddenMessages } from "../../utils/moderation";
import { groupIdFromKey, toGroupKey } from "../../constants/groups";
import type { ChatContact, ChatThreads, ChatReads } from "../../constants/chat";
import BackButton, { BACK_LEFT, BACK_TOP, BACK_SIZE } from "../../components/BackButton";

function fmtAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

// One list row, person or group. Groups are threads too, so they sort into the
// same recency order rather than living in a separate section.
type Row = ChatContact & {
  lastText: string;
  lastAtISO: string;
  unreadCount: number;
  /** When its newest message from someone else came, so its count clears the
   *  moment the chat is read, before the list reloads (utils/readMarks.ts). */
  lastInAtISO: string;
  sortKey: number;
  kind: "person" | "group";
};

export default function MessagesScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const { accountType } = useAccountType();
  const { userId } = useAuth();
  // A chat read clears its row's count at once, before the list reloads.
  const marks = useReadMarks(userId ?? "");

  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [composeOpen, setComposeOpen] = useState(false);
  const [search, setSearch] = useState("");

  const buildRows = useCallback((
    people: ChatContact[],
    threads: ChatThreads,
    reads: ChatReads,
    hidden: Set<string>,
    groups: GroupChatRow[],
  ): Row[] => {
    const personRows: Row[] = people.map(c => {
      const msgs = (threads[c.id] ?? []).filter(m => !hidden.has(m.id)); // drop reported messages
      const last = msgs[msgs.length - 1];
      return {
        ...c,
        lastText: previewText(last),
        lastAtISO: last?.sentAtISO ?? "",
        unreadCount: countUnreadInThread(msgs, reads[c.id]),
        lastInAtISO: lastInAt(msgs),
        sortKey: last ? new Date(last.sentAtISO).getTime() : 0,
        kind: "person" as const,
      };
    });
    // Group ids and account ids are both uuids, so the row id is namespaced to
    // keep the two apart in one list (see constants/groups.ts).
    const groupRows: Row[] = groups.map(g => ({
      id: toGroupKey(g.group.id),
      name: g.group.name,
      initials: makeInitials(g.group.name),
      photoUri: g.group.photoUri,
      subtitle: `${g.group.memberCount} member${g.group.memberCount === 1 ? "" : "s"}`,
      lastText: g.lastText,
      lastAtISO: g.lastAtISO,
      unreadCount: g.unreadCount,
      lastInAtISO: g.lastInAtISO ?? "",
      sortKey: g.lastAtISO ? new Date(g.lastAtISO).getTime() : 0,
      kind: "group" as const,
    }));
    return [...personRows, ...groupRows].sort((a, b) => b.sortKey - a.sortKey);
  }, []);

  // Contacts to list = the local roster (mock clients/coaches/trainers) merged
  // with every real accepted connection, so people you're connected to but have
  // no local entry for (e.g. a gym user's connected trainers) still get a thread.
  // Real connections win on an id clash; offline / signed out → local only.
  const gatherContacts = useCallback(async (): Promise<ChatContact[]> => {
    const local = await loadChatContacts(accountType);
    try {
      const conns = await getMyConnections();
      const real: ChatContact[] = conns
        .filter(c => c.status === "accepted")
        .map(c => ({
          id: c.otherId,
          name: c.name || "User",
          initials: makeInitials(c.name || "User"),
          subtitle: accountType === "pt" ? (c.accountType === "pt" ? "Trainer" : "Client") : "Trainer",
          photoUri: c.photoUri,
        }));
      const realIds = new Set(real.map(c => c.id));
      return [...real, ...local.filter(l => !realIds.has(l.id))];
    } catch {
      return local;
    }
  }, [accountType]);

  const load = useCallback(async () => {
    const all = await gatherContacts();
    const [threads, reads, blocked, hidden, groups] = await Promise.all([
      loadAllThreads(), loadReads(), loadBlockedIds(), syncHiddenMessages(), loadGroupRows(),
    ]);
    const people = all.filter(p => !blocked.has(p.id)); // blocked users disappear from chat
    setContacts(people);
    setRows(buildRows(people, threads, reads, hidden, groups));
  }, [gatherContacts, buildRows]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const all = await gatherContacts();
        const [threads, reads, blocked, hidden, groups] = await Promise.all([
          loadAllThreads(), loadReads(), loadBlockedIds(), syncHiddenMessages(), loadGroupRows(),
        ]);
        if (cancelled) return;
        const people = all.filter(p => !blocked.has(p.id));
        setContacts(people);
        setRows(buildRows(people, threads, reads, hidden, groups));
      })();
      return () => { cancelled = true; };
    }, [gatherContacts, buildRows]),
  );

  const openThread = (r: Row) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (r.kind === "group") {
      // Straight to the conversation, not the group page — this screen is a
      // list of threads, so a row is a thread.
      router.navigate({ pathname: "/trainer/group/[id]/chat", params: { id: groupIdFromKey(r.id), name: r.name } });
      return;
    }
    router.navigate({ pathname: "/trainer/chat/[id]", params: { id: r.id, name: r.name, initials: r.initials, photo: r.photoUri ?? "" } });
  };

  const handleSend = async (ids: string[], text: string) => {
    setComposeOpen(false);
    try {
      await broadcastMessage(ids, text);
    } catch (err) {
      // Backend send failed (offline / connection severed) — say so instead of
      // showing a message the recipients will never receive.
      if (__DEV__) console.warn("[avenas] broadcast message", err);
      Alert.alert("Message not sent", "Check your connection and try again.");
      return;
    }
    await load();
    if (ids.length === 1) {
      const c = contacts.find(x => x.id === ids[0]);
      if (c) router.navigate({ pathname: "/trainer/chat/[id]", params: { id: c.id, name: c.name, initials: c.initials, photo: c.photoUri ?? "" } });
    }
  };

  /** New message's voice message (0076): one to each person picked, in their
   *  own chat. Only to people connected in the app: a contact kept on this
   *  phone alone has nowhere to keep one. */
  const handleSendVoice = async (ids: string[], voice: RecordedVoice) => {
    const real = ids.filter(isCloudContactId);
    if (real.length === 0) {
      Alert.alert("Voice message not sent", "Voice messages go to people you're connected with in the app.");
      return;
    }
    setComposeOpen(false);
    const { sent, failed } = await sendVoiceToMany(real, voice);
    await load();
    if (failed.length > 0) {
      Alert.alert(
        sent.length === 0 ? "Voice message not sent" : "Voice message not sent to everyone",
        sent.length === 0
          ? "Check your connection and try again."
          : `It didn't reach ${failed.length} of ${real.length}. Check your connection and try again.`,
      );
      return;
    }
    if (sent.length === 1) {
      const c = contacts.find(x => x.id === sent[0]);
      if (c) router.navigate({ pathname: "/trainer/chat/[id]", params: { id: c.id, name: c.name, initials: c.initials, photo: c.photoUri ?? "" } });
    }
  };

  const q = search.trim().toLowerCase();
  const visibleRows = q ? rows.filter(r => r.name.toLowerCase().includes(q)) : rows;

  return (
    <FadeScreen style={{ backgroundColor: t.bg }}>
      {/* Top gradient blur */}
      <View pointerEvents="none" style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}>
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <LinearGradient
              colors={["black", "rgba(0,0,0,0.8)", "rgba(0,0,0,0.6)", "rgba(0,0,0,0.4)", "rgba(0,0,0,0.2)", "transparent"]}
              locations={[0, 0.45, 0.65, 0.8, 0.9, 1]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>

      {/* Back button */}
      <BackButton />

      {/* New message (broadcast to many) is a trainer feature — gym users only
          message their trainers 1:1, so they don't get the plus button. */}
      {accountType === "pt" && (
        // The back button's size and top, mirrored on the right. The Trainer
        // tab's white + (Connect), not an accent circle: the same control
        // surface and dark plus as the round buttons beside it there.
        <GlassButton
          onPress={() => setComposeOpen(true)}
          size={BACK_SIZE}
          style={[styles.newFloat, { top: insets.top + BACK_TOP }]}
          solidStyle={PILL_SHADOW}
          accessibilityLabel="New message"
        >
          <Ionicons name="add" size={24} color={t.tp} />
        </GlassButton>
      )}

      {/* Searching, the keyboard's height goes under the page, so every
          conversation scrolls clear of it (user request, 2026-10-30). */}
      <KeyboardAwareScrollView
        bottomOffset={ABOVE_KEYBOARD_TOOLS}
        showsVerticalScrollIndicator={false}
        // Lets a tap on a result row fire on the first touch while the search
        // field is focused, instead of being swallowed to dismiss the keyboard.
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + BACK_TOP, paddingBottom: insets.bottom + 40 }}
      >
        <View style={styles.titleRow}>
          <View style={{ width: 44 }} />
          <Text style={[styles.title, { color: t.tp }]} numberOfLines={1}>Messages</Text>
          <View style={{ width: 44 }} />
        </View>

        {/* The Journal's Programs search, faded (components/SearchField.tsx).
            This screen is shared by the trainer and gym views. */}
        {rows.length > 0 && (
          <SearchField value={search} onChangeText={setSearch} placeholder="Search by name" style={styles.searchBox} />
        )}

        {rows.length === 0 ? (
          <NeuCard dark={isDark} radius={20} style={{ marginTop: 16 }}>
            <View style={styles.emptyInner}>
              <View style={[styles.emptyIcon, { backgroundColor: isDark ? "rgba(29,236,160,0.1)" : "rgba(29,236,160,0.14)" }]}>
                <ChatIcon size={26} color={ACCT} />
              </View>
              <Text style={[styles.emptyTitle, { color: t.tp }]}>No one to message yet</Text>
              <Text style={[styles.emptyBody, { color: t.ts }]}>
                {accountType === "pt"
                  ? "Add clients or coaches to start a conversation."
                  : "Connect a trainer to start a conversation."}
              </Text>
            </View>
          </NeuCard>
        ) : visibleRows.length === 0 ? (
          <Text style={[styles.noMatch, { color: t.ts }]}>No people match “{search.trim()}”.</Text>
        ) : (
          visibleRows.map(r => {
            const unreadCount = unreadNow(
              r.unreadCount,
              r.lastInAtISO,
              marks[r.kind === "group" ? groupMark(groupIdFromKey(r.id)) : personMark(r.id)],
            );
            const unread = unreadCount > 0;
            return (
              <BounceButton key={r.id} style={{ marginBottom: 10 }} onPress={() => openThread(r)} accessibilityLabel={r.kind === "group" ? `Open group ${r.name}` : `Open chat with ${r.name}`}>
                <NeuCard dark={isDark} radius={16}>
                  <View style={styles.row}>
                    {r.kind === "group" ? (
                      <GroupAvatar uri={r.photoUri} size={48} isDark={isDark} colorKey={groupIdFromKey(r.id)} />
                    ) : (
                      <Avatar
                        uri={r.photoUri}
                        initials={r.initials}
                        size={48}
                        colorKey={r.id}
                        textStyle={styles.avatarText}
                      />
                    )}
                    <View style={{ flex: 1 }}>
                      <View style={styles.rowTop}>
                        <Text style={[styles.name, { color: t.tp }]} numberOfLines={1}>{r.name}</Text>
                        {r.lastAtISO ? <Text style={[styles.time, { color: t.ts }]}>{fmtAgo(r.lastAtISO)}</Text> : null}
                      </View>
                      <View style={styles.rowBottom}>
                        <Text style={[styles.preview, { color: unread ? t.tp : t.ts, fontFamily: unread ? FontFamily.semibold : FontFamily.regular }]} numberOfLines={1}>
                          {r.lastText}
                        </Text>
                        <UnreadBadge count={unreadCount} />
                      </View>
                    </View>
                  </View>
                </NeuCard>
              </BounceButton>
            );
          })
        )}
      </KeyboardAwareScrollView>

      {/* The keyboard's down button, for the name search. It only lowers the
          keyboard: the search stays, with what you typed still filtering. */}
      <KeyboardDismissButton />

      <MessageComposeSheet
        visible={composeOpen}
        contacts={contacts}
        onSend={handleSend}
        onSendVoice={(ids, voice) => { void handleSendVoice(ids, voice); }}
        onClose={() => setComposeOpen(false)}
      />
    </FadeScreen>
  );
}

const styles = StyleSheet.create({
  topGradient: { position: "absolute", left: 0, right: 0, zIndex: 5 },

  // BACK_SIZE tall from insets.top + BACK_TOP puts the title on the back/plus
  // buttons' centre line; marginBottom is the gap to the list.
  titleRow:    { flexDirection: "row", alignItems: "center", height: BACK_SIZE, marginBottom: 30 },
  title:       { flex: 1, fontFamily: FontFamily.bold, fontSize: 22, textAlign: "center" },
  newFloat:    { position: "absolute", right: BACK_LEFT, zIndex: 10 },

  searchBox:   { marginBottom: 16 },
  noMatch:     { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", paddingVertical: 24 },

  row:         { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  avatarText:  { fontFamily: FontFamily.bold, fontSize: 16 },
  // The group's circle is GroupAvatar's own, at the 48pt this list used.
  rowTop:      { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name:        { flex: 1, fontFamily: FontFamily.bold, fontSize: 16 },
  time:        { fontFamily: FontFamily.regular, fontSize: 12 },
  rowBottom:   { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 },
  preview:     { flex: 1, fontSize: 13 },

  emptyInner:  { padding: 24, alignItems: "center", gap: 8 },
  emptyIcon:   { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyTitle:  { fontFamily: FontFamily.bold, fontSize: 17 },
  emptyBody:   { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", lineHeight: 19 },
});
