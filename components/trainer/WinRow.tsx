// components/trainer/WinRow.tsx
//
// One of a group's Group Activity (Recent Wins until 2026-12-10;
// utils/groupWins.ts): the member's face and one line in key words, who and
// what it was standing out ("Sam hit a Bench Press PR · 100 kg"), and when at
// its right (user request, 2026-12-10: "less info and more of the key words";
// each row's badge, and a shared workout's tick with when stacked under it,
// were clutter). A line in one card, as the member rows under it. A session
// that set several PRs opens to name each, on a gold rail, as Home's
// achievement card does; a shared workout opens its story (`onOpen`,
// app/trainer/group/[id]/workout.tsx). Words wrap, never cut short (a
// program's name included). On the group page under the week's numbers
// (WeekRecap), and on See all.

import { memo, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";
import { TouchableOpacity } from "../Touchables";
import Reanimated from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import Avatar from "../Avatar";
import ExpandReveal, { useReveal, useRevealChevron } from "../ExpandReveal";
import { APP_DARK, APP_LIGHT, FontFamily, GOLD, GOLD_DARK } from "../../constants/theme";
import { SUMMARY_ROW } from "../../constants/cards";
import type { GroupMember } from "../../constants/groups";
import { headlineText, winHeadline, winWhen, type SharedWin, type WinHeadline } from "../../utils/groupWins";

const AVATAR = 32;
const ROW_PAD_X = 14;
const ROW_GAP = 12;
/** Where the words start, which an opened row's lines line up with. */
const TEXT_INSET = ROW_PAD_X + AVATAR + ROW_GAP;

/** A win's line: who and its key words standing out, the rest quieter. */
function HeadlineText({ headline, isDark, style }: { headline: WinHeadline; isDark: boolean; style?: StyleProp<TextStyle> }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const key = [styles.key, { color: t.tp }];
  return (
    <Text style={[styles.line, { color: t.ts }, style]}>
      <Text style={key}>{headline.who}</Text>
      {` ${headline.verb} `}
      {headline.what.map((p, i) => <Text key={i} style={p.key ? key : null}>{p.text}</Text>)}
    </Text>
  );
}

/** A session's PRs, each on the gold rail, as the row opens to them. */
function PrLines({ lines, isDark }: { lines: WinHeadline["lines"]; isDark: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const rail = isDark ? GOLD_DARK : GOLD;
  return (
    <>
      {lines.map((l, i) => (
        <View key={`${l.name}-${i}`} style={[styles.prLine, { borderLeftColor: rail }]}>
          <Text style={[styles.prName, { color: t.tp }]}>{l.name}</Text>
          <Text style={[styles.prValue, { color: t.ts }]}>{l.line}</Text>
        </View>
      ))}
    </>
  );
}

function WinRow({ win, member, isMe, isKg, isDark, now, first, onOpen }: {
  win: SharedWin;
  member: GroupMember;
  isMe: boolean;
  isKg: boolean;
  isDark: boolean;
  now: Date;
  /** The card's first row: no line above it. */
  first: boolean;
  /** A shared workout's row opens its story. */
  onOpen?: (win: SharedWin) => void;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const headline = winHeadline(win, { name: member.name, isMe }, isKg);
  const said = headlineText(headline);
  const when = winWhen(win.earnedAt, now);
  const opens = headline.lines.length > 0;
  const story = win.kind === "session" && !!onOpen;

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
      <HeadlineText headline={headline} isDark={isDark} style={styles.text} />
      <Text style={[styles.when, { color: t.ts }]}>{when}</Text>
      {opens ? (
        <Reanimated.View style={chevron}><Ionicons name="chevron-down" size={14} color={t.ts} /></Reanimated.View>
      ) : story ? (
        <Ionicons name="chevron-forward" size={14} color={t.ts} />
      ) : null}
    </View>
  );

  return (
    <View style={!first && { borderTopWidth: 1, borderTopColor: t.div }}>
      {story ? (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onOpen?.(win);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${said}. ${when}. Opens the workout`}
        >
          {row}
        </TouchableOpacity>
      ) : opens ? (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={toggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${said}. ${when}. Tap for each`}
        >
          {row}
        </TouchableOpacity>
      ) : (
        <View accessible accessibilityLabel={`${said}. ${when}.`}>{row}</View>
      )}
      {opens ? (
        <ExpandReveal progress={reveal.progress} fade={reveal.fade} open={open} contentStyle={styles.lines}>
          <PrLines lines={headline.lines} isDark={isDark} />
        </ExpandReveal>
      ) : null}
    </View>
  );
}

export default memo(WinRow);

const styles = StyleSheet.create({
  row: { ...SUMMARY_ROW, gap: ROW_GAP, paddingHorizontal: ROW_PAD_X, paddingVertical: 12 },
  avatarText: { fontFamily: FontFamily.bold, fontSize: 12 },
  text: { flex: 1, minWidth: 0 },
  line: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 19 },
  key: { fontFamily: FontFamily.semibold },
  when: { fontFamily: FontFamily.semibold, fontSize: 12 },
  lines: { paddingLeft: TEXT_INSET, paddingRight: ROW_PAD_X, paddingBottom: 12, gap: 6 },
  prLine: { borderLeftWidth: 2, paddingLeft: 10 },
  prName: { fontFamily: FontFamily.semibold, fontSize: 13 },
  prValue: { fontFamily: FontFamily.regular, fontSize: 12.5 },
});
