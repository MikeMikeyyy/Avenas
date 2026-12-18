// An invitation to join a group, with the two answers to it.
//
// Shared by both hubs because both can receive one: a trainer can be added to
// another trainer's group exactly as a gym user can.
//
// Everything rendered here comes from get_my_group_invites() (migration 0027) —
// the name, who sent it (the owner, or since 0071 one of its trainers), how
// many people are already in. That is the whole of
// what someone may know about a group they haven't joined, so there is
// deliberately nothing here to tap into: no roster, no thread, no preview.

import { Text, View, StyleSheet } from "react-native";
import * as Haptics from "expo-haptics";

import NeuCard from "../NeuCard";
import BounceButton from "../BounceButton";
import GlassButton from "../GlassButton";
import Avatar from "../Avatar";
import GroupAvatar from "./GroupAvatar";
import { APP_DARK, APP_LIGHT, FontFamily, ON_FILL } from "../../constants/theme";
import { cardButton, PILL_RADIUS } from "../../constants/buttons";
import { CARD_INNER, CARD_META, CARD_TITLE, CARD_TOP } from "../../constants/cards";
import { useTheme } from "../../contexts/ThemeContext";
import { inviteFrom } from "../../utils/groupInvites";
import type { GroupInvite } from "../../constants/groups";

export default function GroupInviteCard({ invite, onAccept, onDecline }: {
  invite: GroupInvite;
  onAccept: (invite: GroupInvite) => void;
  onDecline: (invite: GroupInvite) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  // Whoever sent it: the owner, or one of the group's trainers (0071).
  const from = inviteFrom(invite);

  const tap =(fn: (i: GroupInvite) => void) => () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    fn(invite);
  };

  return (
    <NeuCard dark={isDark} radius={16} style={{ marginBottom: 10 }}>
      <View style={styles.inner}>
        <View style={styles.top}>
          <GroupAvatar uri={invite.photoUri} size={34} isDark={isDark} colorKey={invite.groupId} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: t.tp }]} numberOfLines={1}>{invite.name}</Text>
            <Text style={[styles.meta, { color: t.ts }]} numberOfLines={1}>
              {invite.memberCount} member{invite.memberCount === 1 ? "" : "s"}
            </Text>
          </View>
        </View>

        <View style={styles.fromRow}>
          <Avatar
            uri={from.photoUri}
            initials={from.initials}
            size={24}
            colorKey={from.id}
            textStyle={styles.fromInitials}
          />
          <Text style={[styles.fromText, { color: t.ts }]} numberOfLines={1}>
            {from.name} added you
          </Text>
        </View>

        <View style={styles.actions}>
          <BounceButton style={{ flex: 1 }} onPress={tap(onDecline)} accessibilityLabel={`Decline ${invite.name}`}>
            <View style={[styles.btn, cardButton(t)]}>
              <Text style={[styles.btnText, { color: t.tp }]}>Decline</Text>
            </View>
          </BounceButton>
          <GlassButton brand pill grow size={BTN_H} style={{ flex: 1 }} contentStyle={styles.joinContent} onPress={() => onAccept(invite)} accessibilityLabel={`Join ${invite.name}`}>
            <Text style={[styles.btnText, { color: ON_FILL }]}>Join group</Text>
          </GlassButton>
        </View>
      </View>
    </NeuCard>
  );
}

/** Decline and Join. */
const BTN_H = 38;

const styles = StyleSheet.create({
  inner:    { ...CARD_INNER, gap: 10 },
  top:      { ...CARD_TOP },
  // The group's circle is GroupAvatar's own, at the 34pt this card used.
  name:     { ...CARD_TITLE },
  meta:     { ...CARD_META },
  fromRow:  { flexDirection: "row", alignItems: "center", gap: 8 },
  fromInitials: { fontFamily: FontFamily.bold, fontSize: 10 },
  fromText: { fontFamily: FontFamily.regular, fontSize: 12, flex: 1 },
  actions:  { flexDirection: "row", gap: 10 },
  // Join is the app's green button; Decline is the card's (cardButton).
  btn:      { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 14, minHeight: BTN_H, borderRadius: PILL_RADIUS },
  joinContent: { paddingHorizontal: 14 },
  btnText:  { fontFamily: FontFamily.bold, fontSize: 14 },
});
