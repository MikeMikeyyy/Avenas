// Invite People: a group trainer's way to put people in the group (user
// request and decisions, 2026-11-30; migration 0071), from the + beside
// Members on the group's page. The owner's + still opens Manage Group, where
// people are taken out as well as added.
//
// The people offered are my own connections, clients and trainers alike, who
// aren't in the group or invited to it yet (utils/groupInvites.ts), lines
// straight on the sheet with the green tick, as the send sheets' people are;
// Invite and Cancel are its pinned footer. An invite holds a place in the
// group (0042), so a tick past its size says so before anything is sent.
//
// The server (invite_to_group) asks the same and answers with who it invited:
// anyone it skipped (just joined or invited, no longer connected, across a
// block with the owner) is named afterwards, without a reason, so a block
// stays silent.

import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";

import SimpleSheet from "./SimpleSheet";
import BounceButton from "../BounceButton";
import SheetPill from "../SheetPill";
import PersonRow, { Tick, type RowTag } from "./PersonRow";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL, roleColor, roleTextColor } from "../../constants/theme";
import { darkGlow, pill, pillGlow, PILL_H_SM } from "../../constants/buttons";
import { useTheme } from "../../contexts/ThemeContext";
import { inviteToGroup, isGroupFullError, isNotGroupTrainerError } from "../../lib/groups";
import { isCloudContactId } from "../../lib/chat";
import { resolveTrainerRoster } from "../../utils/roster";
import { loadBlockedIds } from "../../utils/moderation";
import { groupConnections, inviteOutcome, invitableConnections } from "../../utils/groupInvites";
import { alertMessage } from "../../utils/errors";
import type { Client } from "../../utils/trainerStore";
import {
  GROUP_FULL_FOR_TRAINER, GROUP_FULL_MESSAGE, GROUP_FULL_TITLE, MAX_GROUP_MEMBERS, type GroupMember,
} from "../../constants/groups";

interface Props {
  visible: boolean;
  onClose: () => void;
  groupId: string;
  groupName: string;
  /** The group's roster as the page has it, invites included: who's already
   *  in it, and how many places are taken. */
  members: GroupMember[];
  /** After an invite went (some of it, at least), so the page reads its
   *  roster again and the new rows say INVITED; and after the server said I
   *  can't invite here any more (the owner changed my role). */
  onChanged: () => void;
}

export default function GroupInviteSheet({ visible, onClose, groupId, groupName, members, onChanged }: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  /** Everyone I'm connected with who could be in a group, null while read. */
  const [connections, setConnections] = useState<Map<string, Client> | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  // Each opening starts afresh: nobody ticked, my connections read again.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setConnections(null);
      setPicked(new Set());
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!visible) return;
    let live = true;
    void (async () => {
      try {
        const [roster, blocked] = await Promise.all([resolveTrainerRoster(), loadBlockedIds()]);
        if (live) setConnections(groupConnections(roster, blocked, isCloudContactId));
      } catch (err) {
        if (__DEV__) console.warn("[avenas] load invite candidates", err);
        if (live) setConnections(new Map());
      }
    })();
    return () => { live = false; };
  }, [visible]);

  /** Those not in the group or invited to it, as the page's roster has it. */
  const people = useMemo(() => (connections ? invitableConnections(connections, members) : null), [connections, members]);
  const hasConnections = (connections?.size ?? 0) > 0;

  const toggle = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Room for one more: everyone in the group counts, invites included, and
    // everyone ticked (0042). Unticking always goes.
    if (!picked.has(id) && members.length + picked.size + 1 > MAX_GROUP_MEMBERS) {
      Alert.alert(GROUP_FULL_TITLE, picked.size > 0 ? GROUP_FULL_MESSAGE : GROUP_FULL_FOR_TRAINER);
      return;
    }
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const invite = async (close: () => void) => {
    if (busy || picked.size === 0) return;
    const chosen = (people ?? []).filter(p => picked.has(p.id));
    setBusy(true);
    try {
      const invited = await inviteToGroup(groupId, chosen.map(p => p.id));
      close();
      onChanged();
      const outcome = inviteOutcome(chosen, invited, groupName);
      if (outcome) Alert.alert(outcome.title, outcome.body);
    } catch (e) {
      setBusy(false);
      if (isGroupFullError(e)) {
        Alert.alert(GROUP_FULL_TITLE, GROUP_FULL_FOR_TRAINER);
      } else if (isNotGroupTrainerError(e)) {
        close();
        onChanged();
        Alert.alert("Couldn't invite them", `Only ${groupName}'s owner and its trainers can invite people to it.`);
      } else {
        Alert.alert("Couldn't send the invites", alertMessage(e, "Check your connection and try again."));
      }
    }
  };

  const trainerTag: RowTag = { label: "TRAINER", fill: `${roleColor("trainer")}22`, ink: roleTextColor("trainer", isDark) };
  const count = picked.size;

  return (
    <SimpleSheet
      visible={visible}
      onClose={onClose}
      footer={close => (
        <View style={styles.actions}>
          <BounceButton
            onPress={count > 0 && !busy ? () => void invite(close) : undefined}
            needsConnection
            accessibilityLabel={count > 0 ? `Invite ${count === 1 ? "1 person" : `${count} people`}` : "Invite"}
            accessibilityState={{ disabled: count === 0 }}
          >
            <View style={[styles.send, darkGlow(styles.send, isDark), { opacity: count > 0 ? 1 : 0.4 }]}>
              {busy
                ? <ActivityIndicator color={ON_FILL} />
                : <Text style={styles.sendText}>{count > 1 ? `Invite ${count} People` : "Invite"}</Text>}
            </View>
          </BounceButton>
          <SheetPill label="Cancel" variant="cancel" onPress={onClose} style={{ marginTop: 8 }} />
        </View>
      )}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.tp }]}>Invite People</Text>
        <Text style={[styles.subtitle, { color: t.ts }]}>
          {`Your connections who aren't in ${groupName} yet. They join once they accept.`}
        </Text>
      </View>

      <View style={styles.list}>
        {people === null ? (
          <View style={styles.loading}>
            <ActivityIndicator color={ACCT} />
          </View>
        ) : people.length === 0 ? (
          <Text style={[styles.empty, { color: t.ts }]}>
            {hasConnections
              ? "Everyone you're connected with is in this group or invited to it."
              : "Connect with someone by code or QR to invite them."}
          </Text>
        ) : people.map((p, i) => {
          const on = picked.has(p.id);
          return (
            <PersonRow
              key={p.id}
              person={p}
              first={i === 0}
              onSheet
              tags={p.isTrainer ? [trainerTag] : []}
              end={<Tick on={on} tone="add" />}
              onPress={() => toggle(p.id)}
              accessibilityLabel={`${on ? "Don't invite" : "Invite"} ${p.name}`}
              accessibilityState={{ checked: on }}
            />
          );
        })}
      </View>
    </SimpleSheet>
  );
}

// The send sheets' (RecipientPickerSheet): the title and its line 24pt in,
// the rows straight on the sheet 12pt in, their words lined up with it.
const styles = StyleSheet.create({
  header:   { paddingHorizontal: 24, paddingBottom: 14, gap: 4 },
  title:    { fontFamily: FontFamily.bold, fontSize: 20 },
  subtitle: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  list:     { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 12 },
  loading:  { paddingVertical: 32, alignItems: "center" },
  empty:    { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", lineHeight: 20, paddingVertical: 24, paddingHorizontal: 12 },
  actions:  { paddingHorizontal: 20, paddingTop: 12 },
  send:     { ...pill(PILL_H_SM), backgroundColor: ACCT, ...pillGlow(ACCT, 0.4) },
  sendText: { fontFamily: FontFamily.bold, fontSize: 15, color: ON_FILL },
});
