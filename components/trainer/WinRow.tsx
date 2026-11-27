// components/trainer/WinRow.tsx
//
// One of a group's Recent Wins (utils/groupWins.ts; canvas pick A): the
// member's face, what they did and the numbers, and on the right the win's
// badge (Home's achievement badges: the trophy, the medal, the dumbbell, the
// finished program's clipboard, the flame in its tier's colour) over when. A
// line in one card, as the member rows under it. A session that set several
// PRs opens to name each, on a gold rail, as Home's achievement card does.
// Names wrap, never cut short (a program's included).

import { memo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Reanimated from "react-native-reanimated";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import Avatar from "../Avatar";
import DumbbellIcon from "../DumbbellIcon";
import FlameIcon from "../FlameIcon";
import MedalIcon from "../icons/MedalIcon";
import ExpandReveal, { useReveal, useRevealChevron } from "../ExpandReveal";
import { ACCT, APP_DARK, APP_LIGHT, AURORA, FontFamily, GOLD, GOLD_DARK } from "../../constants/theme";
import { CARD_META, CARD_TITLE, SUMMARY_ROW } from "../../constants/cards";
import { getTier } from "../../constants/streakTiers";
import { PROGRAM_DONE_ICON, TROPHY_ICON } from "../../constants/icons";
import type { GroupMember } from "../../constants/groups";
import { winWhen, winWords, type SharedWin } from "../../utils/groupWins";

const AVATAR = 38;
const BADGE = 30;
const ROW_PAD_X = 14;
const ROW_GAP = 12;
/** Where the text starts, which an opened row's lines line up with. */
const TEXT_INSET = ROW_PAD_X + AVATAR + ROW_GAP;

function badgeOf(win: SharedWin, isDark: boolean): { color: string; icon: (c: string) => React.ReactNode } {
  switch (win.kind) {
    case "pr":
      return { color: isDark ? GOLD_DARK : GOLD, icon: () => <Image source={TROPHY_ICON} style={styles.art} contentFit="contain" /> };
    case "reps":
      return { color: isDark ? GOLD_DARK : GOLD, icon: () => <MedalIcon size={18} tight /> };
    case "workouts":
      return { color: ACCT, icon: c => <DumbbellIcon size={17} color={c} /> };
    case "program":
      return { color: AURORA.aqua, icon: () => <Image source={PROGRAM_DONE_ICON} style={styles.art} contentFit="contain" /> };
    case "streak":
      return { color: getTier(win.days).color, icon: c => <FlameIcon size={24} color={c} /> };
  }
}

function WinRow({ win, member, isMe, isKg, isDark, now, first }: {
  win: SharedWin;
  member: GroupMember;
  isMe: boolean;
  isKg: boolean;
  isDark: boolean;
  now: Date;
  /** The card's first row: no line above it. */
  first: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const words = winWords(win, { name: member.name, isMe }, isKg);
  const when = winWhen(win.earnedAt, now);
  const badge = badgeOf(win, isDark);
  const opens = words.lines.length > 0;

  const [open, setOpen] = useState(false);
  const reveal = useReveal();
  const chevron = useRevealChevron(reveal.progress);
  const toggle = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = !open;
    setOpen(next);
    reveal.setOpen(next);
  };

  const row = (
    <View style={styles.row}>
      <Avatar uri={member.photoUri} initials={member.initials} size={AVATAR} colorKey={member.id} textStyle={styles.avatarText} />
      <View style={styles.text}>
        <Text style={[styles.title, { color: t.tp }]}>{words.title}</Text>
        <Text style={[styles.detail, { color: t.ts }]}>{words.detail}</Text>
      </View>
      <View style={styles.side}>
        <View style={[styles.badge, { backgroundColor: `${badge.color}26` }]}>{badge.icon(badge.color)}</View>
        <Text style={[styles.when, { color: t.ts }]}>{when}</Text>
      </View>
      {opens ? (
        <Reanimated.View style={chevron}><Ionicons name="chevron-down" size={14} color={t.ts} /></Reanimated.View>
      ) : null}
    </View>
  );

  return (
    <View style={!first && { borderTopWidth: 1, borderTopColor: t.div }}>
      {opens ? (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={toggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${words.title}: ${words.detail}. ${when}. Tap for each`}
        >
          {row}
        </TouchableOpacity>
      ) : (
        <View accessible accessibilityLabel={`${words.title}. ${words.detail}. ${when}.`}>{row}</View>
      )}
      {opens ? (
        <ExpandReveal progress={reveal.progress} fade={reveal.fade} open={open} contentStyle={styles.lines}>
          {words.lines.map((l, i) => (
            <View key={`${l.name}-${i}`} style={[styles.line, { borderLeftColor: badge.color }]}>
              <Text style={[styles.lineName, { color: t.tp }]}>{l.name}</Text>
              <Text style={[styles.lineValue, { color: t.ts }]}>{l.line}</Text>
            </View>
          ))}
        </ExpandReveal>
      ) : null}
    </View>
  );
}

export default memo(WinRow);

const styles = StyleSheet.create({
  row: { ...SUMMARY_ROW, gap: ROW_GAP, paddingHorizontal: ROW_PAD_X, paddingVertical: 12 },
  avatarText: { fontFamily: FontFamily.bold, fontSize: 13 },
  text: { flex: 1, minWidth: 0 },
  title: { ...CARD_TITLE, fontSize: 14, lineHeight: 19 },
  detail: { ...CARD_META, fontSize: 12.5, lineHeight: 17, marginTop: 1 },
  side: { alignItems: "center", gap: 3 },
  badge: { width: BADGE, height: BADGE, borderRadius: BADGE / 2, alignItems: "center", justifyContent: "center" },
  art: { width: 18, height: 18 },
  when: { fontFamily: FontFamily.semibold, fontSize: 11 },
  lines: { paddingLeft: TEXT_INSET, paddingRight: ROW_PAD_X, paddingBottom: 12, gap: 6 },
  line: { borderLeftWidth: 2, paddingLeft: 10 },
  lineName: { fontFamily: FontFamily.semibold, fontSize: 13 },
  lineValue: { fontFamily: FontFamily.regular, fontSize: 12.5 },
});
