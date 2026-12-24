// A program sent in a chat (user request, 2026-12-02; migration 0073), as its
// message shows it: a card in place of the bubble's words, in a chat with one
// person and a group's alike (ChatBubble draws it for a message carrying a
// program). What it is (a program to use, or one sent for review), its name
// (wrapping, never cut short) and its weeks and days, the note sent with it,
// and at its foot where it stands for me:
//
//   sent to me, to use       View and Accept while it's waiting; View opens
//                            it, where it's declined if it's not wanted (the
//                            bin at its top right; user request, 2026-12-23,
//                            it was Decline here); then Added or Declined
//   sent by me               waiting for them, or that they added or declined
//                            it; in a group, how many have added it
//   mine, for review         waiting for their review, then what came of it
//   sent to me, for review   Review, which opens it as my Programs page does
//   gone                     taken back or archived by whoever sent it
//
// A tap anywhere else on it opens the program (the screen's, ChatBubble's
// onOpen); a hold opens the message's menu, as on any message. Its state is
// utils/trainerStore.ts loadChatPrograms, read by the screen.
//
// Its buttons are glass, round (user request, 2026-12-23): View clear, Accept
// and Review the green. Nothing round a program's card fades: ChatBubble
// doesn't dim it under a finger, and a held message's row is hidden whole
// (opacity 0, which glass takes: it's only between that it draws wrongly).

import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import GlassButton from "../GlassButton";
import ProgramsIcon from "../icons/ProgramsIcon";
import {
  APP_DARK, APP_LIGHT, FontFamily, ON_FILL, accentTextColor, chatOrchidText,
} from "../../constants/theme";
import { cardButton } from "../../constants/buttons";
import type { ChatTone, ProgramAttachment } from "../../constants/chat";
import { useTheme } from "../../contexts/ThemeContext";
import { scheduleLine } from "../../utils/programSchedule";
import type { ChatProgramState } from "../../utils/trainerStore";

/** The card's width: a program's name and its buttons side by side. */
export const PROGRAM_CARD_W = 264;

/** What the screen hands a program's card besides the program itself. */
export type ProgramCardStatus = {
  /** Where it stands for me; absent while it's loading, or offline. */
  state?: ChatProgramState;
  /** Whoever's on the other end, for its words: the person, in a chat with
   *  one; "the group" for a send to a group. */
  otherName: string;
  /** An accept or decline on its way. */
  busy?: boolean;
  onAccept?: () => void;
  /** Opens it, as a tap on the card does: where it's declined. */
  onView?: () => void;
  onReview?: () => void;
};

interface Props extends ProgramCardStatus {
  attachment: ProgramAttachment;
  tone: ChatTone;
  /** The bubble's corners, so it reads as one of the thread's bubbles. */
  style?: StyleProp<ViewStyle>;
}

export default function ProgramMessageCard({
  attachment, tone, style, state, otherName, busy, onAccept, onView, onReview,
}: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const accent = tone === "orchid" ? chatOrchidText(isDark) : accentTextColor(isDark);
  const review = attachment.mode === "review";
  const schedule = attachment.weeks > 0 && attachment.days > 0
    ? scheduleLine({ totalWeeks: attachment.weeks, trainingDays: attachment.days, cycleDays: attachment.cycleDays })
    : null;

  /** A line at its foot, plain or marked done. */
  const line = (words: string, done = false) => (
    <View style={styles.statusRow}>
      {done ? <Ionicons name="checkmark-circle" size={16} color={accent} /> : null}
      <Text style={[styles.status, { color: done ? accent : t.ts }]}>{words}</Text>
    </View>
  );

  const foot = (() => {
    if (!state) return null;
    if (busy) return <ActivityIndicator color={t.ts} style={styles.busy} />;
    switch (state.side) {
      case "received":
        if (state.state === "added") return line("Added to your programs", true);
        if (state.state === "declined") return line("You declined it");
        return (
          <View style={styles.buttons}>
            <GlassButton
              clear
              pill
              size={BUTTON_H}
              solidStyle={cardButton(t)}
              onPress={() => onView?.()}
              style={styles.grow}
              accessibilityLabel={`View ${attachment.name}`}
            >
              <Text style={[styles.buttonText, { color: t.tp }]}>View</Text>
            </GlassButton>
            <GlassButton {...GREEN} onPress={() => onAccept?.()} needsConnection style={styles.grow} accessibilityLabel={`Accept ${attachment.name}`}>
              {ink => <Text style={[styles.buttonText, { color: ink }]}>Accept</Text>}
            </GlassButton>
          </View>
        );
      case "sent":
        if (state.of === 1) {
          if (state.added) return line(`${otherName} added it`, true);
          if (state.declined) return line(`${otherName} declined it`);
          return line(`Waiting for ${otherName}`);
        }
        return line(
          `${state.added} of ${state.of} added it${state.declined ? `, ${state.declined} declined` : ""}`,
          state.added === state.of,
        );
      case "asked":
        if (state.stage === "awaiting") return line(`Waiting for ${otherName}'s review`);
        // Taken off their list without a review: who declined it, as on Sent
        // for Review (user decision, 2026-12-24).
        if (state.stage === "removed") return line(`${otherName} declined it`);
        if (state.stage === "accepted") return line(state.request.noChanges ? "Reviewed, no changes" : "You took the changes", true);
        return line(state.request.noChanges ? `${otherName} reviewed it, no changes` : `${otherName} sent it back with changes`, true);
      case "toReview":
        if (state.stage === "awaiting") {
          return (
            <GlassButton {...GREEN} onPress={() => onReview?.()} accessibilityLabel={`Review ${attachment.name}`}>
              <Text style={[styles.buttonText, { color: ON_FILL }]}>Review</Text>
            </GlassButton>
          );
        }
        if (state.stage === "removed") return line("You declined it");
        if (state.stage === "accepted") return line(`${otherName} took your changes`, true);
        return line("You sent it back", true);
      case "gone":
        return line("No longer available");
    }
  })();

  return (
    <View style={[styles.card, { backgroundColor: isDark ? t.ctrl : APP_LIGHT.ctrl }, !isDark && styles.lift, style]}>
      <View style={styles.kindRow}>
        <ProgramsIcon size={16} color={accent} />
        <Text style={[styles.kind, { color: accent }]}>{review ? "FOR REVIEW" : "PROGRAM"}</Text>
      </View>
      {/* A program's name wraps, never cut short (CLAUDE.md). */}
      <Text style={[styles.name, { color: t.tp }]}>{attachment.name}</Text>
      {schedule ? <Text style={[styles.meta, { color: t.ts }]}>{schedule}</Text> : null}
      {attachment.note ? <Text style={[styles.note, { color: t.tp }]}>{attachment.note}</Text> : null}
      {foot ? <View style={[styles.foot, { borderTopColor: t.div }]}>{foot}</View> : null}
    </View>
  );
}

const BUTTON_H = 36;
/** Its green button, the green glass; below iOS 26 with no glow, as its
 *  bubbles carry none. */
const GREEN = {
  brand: true, pill: true, size: BUTTON_H, solidStyle: { shadowOpacity: 0 },
} as const;

const styles = StyleSheet.create({
  card:      { width: PROGRAM_CARD_W, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12 },
  // Theirs on a light page: just enough to lift white off the background, as
  // a received bubble's.
  lift:      { shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3 },
  kindRow:   { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  kind:      { fontFamily: FontFamily.bold, fontSize: 11, letterSpacing: 0.6 },
  name:      { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 21 },
  meta:      { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, marginTop: 2 },
  note:      { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21, marginTop: 10 },
  foot:      { marginTop: 12, paddingTop: 10, borderTopWidth: 1 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  status:    { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 13 },
  buttons:   { flexDirection: "row", gap: 8 },
  grow:      { flex: 1 },
  buttonText: { fontFamily: FontFamily.bold, fontSize: 14 },
  busy:      { alignSelf: "flex-start", height: BUTTON_H },
});
