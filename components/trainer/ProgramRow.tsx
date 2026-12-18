// components/trainer/ProgramRow.tsx
//
// One program on the Trainer tab's program pages: the trainer's Programs page
// (app/trainer/programs.tsx) and a gym user's "From [trainer]" and "Sent for
// Review" pages (app/trainer/received.tsx, app/trainer/sent-reviews.tsx), so
// every program on either side of the tab opens the same way (user decisions,
// 2026-10-21, the Trainer Page canvas).
//
// A row is one line: the program, a line under it, then its one button or where
// it stands. Tapping it opens it in place (the shared ExpandReveal motion) on
// its cycle and the rest of what can be done with it. Rows sit one under the
// other in a single card, with a line between them.
//
// No Reanimated layout animation on any ancestor: a layout animation freezes the
// UI-thread height tween inside ExpandReveal, which is the whole animation.

import { useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Reanimated, { useAnimatedStyle } from "react-native-reanimated";

import BounceButton from "../BounceButton";
import GlassButton from "../GlassButton";
import ChevronToggle from "../ChevronToggle";
import ExpandReveal, { useReveal } from "../ExpandReveal";
import TrashIcon from "../TrashIcon";
import { ACCT, APP_DARK, APP_LIGHT, DANGER, DANGER_BRIGHT, FontFamily, accentTextColor, dangerTextColor, fillInk } from "../../constants/theme";
import { cardButton, filledSurface, haloGlow, PILL_RADIUS } from "../../constants/buttons";
import { CARD_META, CARD_PILL, CARD_PILL_TEXT, CARD_TITLE, REVEAL_BLEED } from "../../constants/cards";
import { useTheme } from "../../contexts/ThemeContext";
import { fmtAgo } from "../../utils/dates";
import { shareStatus } from "../../utils/trainerLists";
import type { SharedProgram } from "../../utils/trainerStore";

/** A program's cycle, day by day: what a row shows once it's open. */
export function CycleStrip({ cycle }: { cycle: string[] }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  if (cycle.length === 0) return null;
  return (
    <View style={styles.cycleGrid}>
      {cycle.map((day, i) => {
        const isTraining = day !== "Rest" && day !== "";
        return (
          <View
            key={i}
            style={[
              styles.cycleChip,
              isTraining
                ? { backgroundColor: `${ACCT}22`, borderColor: ACCT, borderWidth: 1 }
                : { backgroundColor: t.div },
            ]}
          >
            <Text style={[styles.cycleChipText, { color: isTraining ? t.tp : t.ts }]} numberOfLines={1}>
              {day || "Rest"}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** The green Accept on a row that's waiting on me, its own button: white
 *  words, as the app's other green buttons (user decision, 2026-10-21). On a
 *  gym user's Programs page and a trainer's. `label` for another word in the
 *  same place: Got it, on a review sent back with no changes. */
export function AcceptButton({ onPress, accessibilityLabel, label = "Accept" }: { onPress: () => void; accessibilityLabel: string; label?: string }) {
  return (
    <GlassButton brand pill size={ROW_BUTTON_H} contentStyle={rowButtonStyles.content} onPress={onPress} needsConnection accessibilityLabel={accessibilityLabel}>
      {ink => <Text style={[rowButtonStyles.text, { color: ink }]}>{label}</Text>}
    </GlassButton>
  );
}

/** The pair a row shows once it's open: a white button and the red Remove,
 *  the same width, as the cards before them had. `accept` puts a green button
 *  between them: Accept, for a row whose own button isn't Accept (a group's
 *  program sent to a trainer of it, opened from its Programs page), or its
 *  `label` (Send, on a trainer's program from someone else, to pass it on).
 *  With no glass: the row opens with a fade. */
export function RowActions({ label, onOpen, onRemove, accessibilityLabel, removeLabel, removeNeedsConnection = true, accept }: {
  label: string;
  onOpen: () => void;
  onRemove: () => void;
  accessibilityLabel: string;
  removeLabel: string;
  /** False when Remove only hides it on this phone, which needs no signal. */
  removeNeedsConnection?: boolean;
  accept?: { onPress: () => void; accessibilityLabel: string; label?: string };
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={styles.actionRow}>
      <BounceButton style={{ flex: 1 }} onPress={onOpen} accessibilityLabel={accessibilityLabel}>
        <View style={[styles.actionBtn, cardButton(t)]}>
          <Text style={[styles.actionText, { color: t.tp }]}>{label}</Text>
        </View>
      </BounceButton>
      {accept ? (
        <GlassButton
          brand
          flat
          pill
          grow
          size={ACTION_H}
          style={{ flex: 1 }}
          contentStyle={styles.actionContent}
          onPress={accept.onPress}
          needsConnection
          accessibilityLabel={accept.accessibilityLabel}
        >
          {ink => <Text style={[styles.actionText, { color: ink }]}>{accept.label ?? "Accept"}</Text>}
        </GlassButton>
      ) : null}
      <BounceButton style={{ flex: 1 }} onPress={onRemove} needsConnection={removeNeedsConnection} accessibilityLabel={removeLabel}>
        {off => (
          <View style={[styles.actionBtn, filledSurface(DANGER_BRIGHT, haloGlow(DANGER_BRIGHT, 0.5, 6, isDark), off)]}>
            <TrashIcon size={16} color={fillInk(DANGER_BRIGHT, isDark, off)} />
            <Text style={[styles.actionText, { color: fillInk(DANGER_BRIGHT, isDark, off) }]}>Remove</Text>
          </View>
        )}
      </BounceButton>
    </View>
  );
}

/** Where a program stands, as a small tinted pill: green once it's done (sent
 *  back, accepted), quiet while it waits, red when it's been turned down
 *  (`alert`: Rejected). */
export function StatusPill({ label, done, alert = false }: { label: string; done: boolean; alert?: boolean }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={[styles.statusPill, { backgroundColor: alert ? `${DANGER}22` : done ? `${ACCT}22` : t.div }]}>
      <Text style={[styles.statusText, { color: alert ? dangerTextColor(isDark) : done ? ACCT : t.ts }]}>{label}</Text>
    </View>
  );
}

/** Who a program went to, a line each, in a hairline box: the sender's open
 *  row on their Programs page and a group's. The circle by each name is green
 *  once they've accepted it, red when they've turned it down (removed it
 *  without accepting, or deleted the copy they'd accepted: user request,
 *  2026-11-06, when it read Pending for good), empty while it waits. */
export function RecipientList({ entries, nameFor }: { entries: SharedProgram[]; nameFor: (clientId: string) => string }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={[styles.recipientList, { borderColor: t.div }]}>
      {entries.map((e, i) => {
        const status = shareStatus(e);
        const mark = status === "accepted" ? ACCT : status === "rejected" ? DANGER : null;
        const words = status === "accepted" ? `Accepted · ${fmtAgo(e.acceptedAtISO!)}`
          : status === "rejected" ? `Rejected · ${fmtAgo(e.deletedByRecipientAtISO!)}`
          : "Pending";
        // Words on the light card: the card's ink for green and red.
        const ink = status === "accepted" ? accentTextColor(isDark) : status === "rejected" ? dangerTextColor(isDark) : t.ts;
        return (
          <View
            key={e.id}
            style={[styles.recipientRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.div }]}
          >
            <View style={[styles.recipientDot, mark ? { backgroundColor: mark, borderColor: mark } : { borderColor: t.ts }]} />
            <Text style={[styles.recipientName, { color: t.tp }]} numberOfLines={1}>{nameFor(e.clientId)}</Text>
            <Text style={[styles.recipientStatus, { color: ink }]}>{words}</Text>
          </View>
        );
      })}
    </View>
  );
}

/**
 * One row. Its own component so it can hold a `useReveal` (a hook can't live
 * inside the map). The caller plays the tap's haptic, as it holds which rows
 * are open.
 */
export default function ProgramRow({ first, open, onToggle, accessibilityLabel, leading, title, meta, trailing, hideTrailingWhenOpen = false, children }: {
  /** The first row in its card has no line above it. */
  first: boolean;
  open: boolean;
  onToggle: () => void;
  /** What the row is, for VoiceOver, before "expand" or "collapse". */
  accessibilityLabel: string;
  /** An avatar, for a row that's from someone. */
  leading?: ReactNode;
  title: string;
  meta: string;
  /** Its one button, or where it stands. */
  trailing?: ReactNode;
  /** The button is the same one the open row shows bigger: fade it out as the
   *  row opens. It keeps its space, so the title doesn't jump. */
  hideTrailingWhenOpen?: boolean;
  /** What opening it shows. */
  children: ReactNode;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const reveal = useReveal();
  useEffect(() => { reveal.setOpen(open); }, [open, reveal]);
  const fade = reveal.fade;
  const trailingStyle = useAnimatedStyle(() => ({ opacity: hideTrailingWhenOpen ? 1 - fade.value : 1 }));
  const trailingHidden = hideTrailingWhenOpen && open;

  return (
    <View style={!first && { borderTopWidth: 1, borderTopColor: t.div }}>
      <Pressable
        onPress={onToggle}
        style={styles.rowInner}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${accessibilityLabel}, ${open ? "collapse" : "expand"}`}
      >
        <View style={styles.rowTop}>
          {leading}
          {/* The whole of each, open or shut, never "…" (user request,
              2026-11-06). They were one line each while shut and whole once
              open, so a long name went onto a second line as the row opened
              and the avatar, the pill and the chevron, centred on it, all
              moved down. */}
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: t.tp }]}>{title}</Text>
            <Text style={[styles.rowMeta, { color: t.ts }]}>{meta}</Text>
          </View>
          {trailing != null && (
            // Hidden, a tap where it was falls through to the row and closes it.
            <Reanimated.View
              style={trailingStyle}
              pointerEvents={trailingHidden ? "none" : "auto"}
              accessibilityElementsHidden={trailingHidden}
              importantForAccessibility={trailingHidden ? "no-hide-descendants" : "auto"}
            >
              {trailing}
            </Reanimated.View>
          )}
          <ChevronToggle expanded={open} color={t.ts} upDown />
        </View>
        {/* bleed: room for the buttons' glow inside the reveal's clip, which
            otherwise cut it off in a straight line (constants/cards.ts). */}
        <ExpandReveal progress={reveal.progress} fade={reveal.fade} open={open} bleed={REVEAL_BLEED} contentStyle={styles.revealBody}>
          {children}
        </ExpandReveal>
      </Pressable>
    </View>
  );
}

/** The row's own button (the trainer's white Review, a gym user's green
 *  Accept): a small pill. The green one is AcceptButton's; each gives its
 *  words its own colour. */
const ROW_BUTTON_H = 32;
export const rowButtonStyles = StyleSheet.create({
  pill: { height: ROW_BUTTON_H, borderRadius: PILL_RADIUS, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 14 },
  text: { fontFamily: FontFamily.bold, fontSize: 13 },
});

/** The buttons of a row that's open. */
const ACTION_H = 38;

const styles = StyleSheet.create({
  rowInner: { paddingHorizontal: 14, paddingVertical: 12 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  rowTitle: { ...CARD_TITLE },
  rowMeta: { ...CARD_META },
  statusPill: { ...CARD_PILL },
  statusText: { ...CARD_PILL_TEXT },
  recipientList: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10 },
  recipientRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  recipientDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
  recipientName: { flex: 1, fontFamily: FontFamily.semibold, fontSize: 13 },
  recipientStatus: { fontFamily: FontFamily.regular, fontSize: 11 },
  // No `gap` on the row: a closed ExpandReveal is a zero-height child, and a gap
  // would hold space open around it. The reveal's content carries its own top.
  revealBody: { gap: 10, paddingTop: 12 },
  cycleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  cycleChip: { alignItems: "center", paddingVertical: 5, paddingHorizontal: 8, borderRadius: 8, minWidth: 56 },
  cycleChipText: { fontFamily: FontFamily.bold, fontSize: 9, textAlign: "center" },
  actionRow: { flexDirection: "row", gap: 10 },
  // Pills rather than NeuCards: these sit INSIDE a card, and a raised button on
  // a raised card reads as two stacked surfaces. The plain one is the card's
  // button (cardButton); Accept and Remove carry their own glows.
  actionBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 14, minHeight: ACTION_H, borderRadius: PILL_RADIUS },
  actionContent: { paddingHorizontal: 14 },
  actionText: { fontFamily: FontFamily.bold, fontSize: 14 },
});
