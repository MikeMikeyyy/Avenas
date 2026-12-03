// "New message" composer — broadcast one message to several people at once.
// Mirrors RecipientPickerSheet's multi-select UX (Set<string> + "Send to all"
// toggle + checkmark rows), with a message field. Sending delivers the same
// text to each chosen contact's own 1:1 thread (not a group), matching the
// "send a program to multiple people" pattern.
//
// Its people are lines straight on the sheet, the send sheet's rows
// (PersonRow `onSheet`, its green Tick), and they scroll in the sheet's own
// scroll with the message box pinned as its footer (user request, 2026-11-25:
// a white card each, in a box of a fixed 160pt, unlike every other pop-up).
//
// The mic beside the box records a voice message (0076; user pick,
// 2026-12-03), sent to each person picked in their own chat; it used to type
// what was said.

import { useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import SimpleSheet from "./SimpleSheet";
import PersonRow, { PERSON_AVATAR, Tick } from "./PersonRow";
import VoiceRecorderBar from "./VoiceRecorderBar";
import BounceButton from "../BounceButton";
import FoldAway from "../FoldAway";
import SendIcon from "../icons/SendIcon";
import MicIcon from "../icons/MicIcon";
import { useVoiceRecorder } from "../../hooks/useVoiceRecorder";
import type { RecordedVoice } from "../../lib/voiceAudio";
import { APP_DARK, APP_LIGHT, FontFamily, ACCT } from "../../constants/theme";
import { darkGlow } from "../../constants/buttons";
import { CARD_META } from "../../constants/cards";
import { useTheme } from "../../contexts/ThemeContext";
import type { ChatContact } from "../../constants/chat";

// Message box max height (~4 rows) before the input scrolls internally.
const MSG_INPUT_MAX_H = 80;

interface Props {
  visible: boolean;
  contacts: ChatContact[];
  /** Called with the chosen recipient ids + the message text. */
  onSend: (contactIds: string[], text: string) => void;
  /** Called with the chosen recipient ids + a voice message made with the
   *  mic (0076; user pick, 2026-12-03: New message sends them too, one to
   *  each). None, and no mic. */
  onSendVoice?: (contactIds: string[], voice: RecordedVoice) => void;
  onClose: () => void;
}

export default function MessageComposeSheet({ visible, contacts, onSend, onSendVoice, onClose }: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sendToAll, setSendToAll] = useState(false);
  const [text, setText] = useState("");
  // A voice message made with the mic (VoiceRecorderBar), in the box's place.
  const recorder = useVoiceRecorder();
  const { discard: discardVoice } = recorder;

  // Each opening starts empty, set as it opens rather than in an effect after.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setSelected(new Set());
      setSendToAll(false);
      setText("");
    }
  }
  // The sheet stays mounted when it closes: a voice message goes with it.
  useEffect(() => {
    if (!visible) discardVoice();
  }, [visible, discardVoice]);

  const toggleContact = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSendToAll(false);
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSendToAll(prev => {
      const next = !prev;
      if (next) setSelected(new Set());
      return next;
    });
  };

  const recipientCount = sendToAll ? contacts.length : selected.size;
  const canSend = recipientCount > 0 && text.trim().length > 0;

  const ctaLabel = useMemo(() => {
    if (recipientCount === 0) return "Choose recipients";
    if (!text.trim()) return "Write a message";
    return `Send to ${recipientCount} ${recipientCount === 1 ? "person" : "people"}`;
  }, [recipientCount, text]);

  const handleSend = () => {
    if (!canSend) return;
    const ids = sendToAll ? contacts.map(c => c.id) : Array.from(selected);
    onSend(ids, text.trim());
  };

  /** Send the voice message looked over to everyone picked. Nobody picked
   *  yet: it stays, to pick them and send. */
  const handleSendVoice = () => {
    if (!onSendVoice) return;
    if (recipientCount === 0) {
      Alert.alert("Choose who to send it to", "Pick the people above, then send your voice message.");
      return;
    }
    const voice = recorder.take();
    if (!voice) return;
    onSendVoice(sendToAll ? contacts.map(c => c.id) : Array.from(selected), voice);
  };
  const voiceOn = !!onSendVoice && recorder.available;

  return (
    <SimpleSheet
      visible={visible}
      onClose={onClose}
      // The input bar is the sheet's pinned footer, so it stays just above the
      // keyboard however much the rest has to shrink to fit over it (on a
      // small phone, the people above scroll), and the drag handle stays on
      // the screen (slide-down to dismiss still works). Send sits inline.
      footer={recorder.phase !== "idle" ? (
        <View style={styles.voiceBar}>
          <VoiceRecorderBar
            recorder={recorder}
            size={44}
            tone="green"
            onSend={handleSendVoice}
            sendLabel={recipientCount > 0
              ? `Send voice message to ${recipientCount} ${recipientCount === 1 ? "person" : "people"}`
              : "Send voice message"}
          />
        </View>
      ) : (
        <View style={styles.inputBar}>
          <View style={[styles.composeBox, { backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "#ffffff", borderColor: t.div }]}>
            <TextInput
              style={[styles.composeInput, { color: t.tp }]}
              value={text}
              onChangeText={setText}
              placeholder="Write a message…"
              placeholderTextColor={t.ts}
              multiline
            />
          </View>
          {/* The mic records a voice message, there while the box is empty. */}
          <FoldAway shown={voiceOn && !text.trim()} size={44} gap={styles.inputBar.gap}>
            <BounceButton onPress={() => { void recorder.start(); }} accessibilityRole="button" accessibilityLabel="Record a voice message">
              <View style={[styles.micBtn, { backgroundColor: t.ctrl, borderColor: t.div }]}>
                <MicIcon size={20} color={t.ts} />
              </View>
            </BounceButton>
          </FoldAway>
          <TouchableOpacity onPress={handleSend} disabled={!canSend} activeOpacity={0.8} accessibilityLabel={ctaLabel} accessibilityRole="button">
            <View style={[styles.sendBtn, { backgroundColor: ACCT, opacity: canSend ? 1 : 0.4 }, darkGlow(styles.sendBtn, isDark)]}>
              <SendIcon size={18} color="#fff" />
            </View>
          </TouchableOpacity>
        </View>
      )}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.tp }]}>New message</Text>
      </View>

      <View style={[styles.list, styles.firstList]}>
        <PersonRow
          person={{ id: "all", name: "Send to everyone" }}
          leading={(
            <View style={[styles.allIcon, { backgroundColor: isDark ? `${ACCT}1F` : `${ACCT}2E` }]}>
              <Ionicons name="people-outline" size={18} color={ACCT} />
            </View>
          )}
          first
          onSheet
          tags={[]}
          below={<Text style={[styles.rowMeta, { color: t.ts }]}>{contacts.length} {contacts.length === 1 ? "person" : "people"}</Text>}
          end={<Tick on={sendToAll} tone="add" />}
          onPress={toggleAll}
          accessibilityLabel={`Send to all ${contacts.length} ${contacts.length === 1 ? "person" : "people"}`}
          accessibilityState={{ checked: sendToAll }}
        />
      </View>

      <Text style={[styles.section, { color: t.ts }]}>OR PICK INDIVIDUALLY</Text>

      <View style={styles.list}>
        {contacts.length === 0 ? (
          <Text style={[styles.empty, { color: t.ts }]}>You haven’t added anyone yet.</Text>
        ) : (
          contacts.map((c, i) => {
            const checked = !sendToAll && selected.has(c.id);
            return (
              <PersonRow
                key={c.id}
                person={c}
                first={i === 0}
                onSheet
                tags={[]}
                dimmed={sendToAll}
                below={c.subtitle ? <Text style={[styles.rowMeta, { color: t.ts }]} numberOfLines={1}>{c.subtitle}</Text> : undefined}
                end={<Tick on={checked} tone="add" />}
                onPress={() => toggleContact(c.id)}
                accessibilityLabel={`${checked ? "Deselect" : "Select"} ${c.name}`}
                accessibilityState={{ checked }}
              />
            );
          })
        )}
      </View>
    </SimpleSheet>
  );
}

const styles = StyleSheet.create({
  header:       { paddingHorizontal: 24, paddingBottom: 14 },
  title:        { fontFamily: FontFamily.bold, fontSize: 20 },
  // The send sheet's labels and lists (RecipientPickerSheet): 12pt in, the
  // rows 12 more, so their words line up with the title, 24pt in.
  section:      { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1.2, paddingHorizontal: 24, marginBottom: 8 },
  list:         { paddingHorizontal: 12, paddingBottom: 12 },
  firstList:    { paddingTop: 4 },
  empty:        { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", paddingVertical: 24 },
  rowMeta:      { ...CARD_META },
  allIcon:      { width: PERSON_AVATAR, height: PERSON_AVATAR, borderRadius: PERSON_AVATAR / 2, alignItems: "center", justifyContent: "center" },
  inputBar:     { flexDirection: "row", alignItems: "flex-end", gap: 10, paddingHorizontal: 20, paddingTop: 10 },
  voiceBar:     { paddingHorizontal: 20, paddingTop: 10 },
  // The mic: the composer's quiet circle (ChatThreadView's roundBtn).
  micBtn:       { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  composeBox:   { flex: 1, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10, minHeight: 48, maxHeight: MSG_INPUT_MAX_H + 20, justifyContent: "center" },
  composeInput: { fontFamily: FontFamily.regular, fontSize: 15, maxHeight: MSG_INPUT_MAX_H },
  sendBtn:      { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", shadowColor: ACCT, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.4, shadowRadius: 6 },
});
