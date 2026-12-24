// components/trainer/ProgramRow.tsx
//
// One program on the Trainer tab's program pages: the trainer's Programs page
// (app/trainer/programs.tsx), a group's (app/trainer/group/[id]/programs.tsx)
// and a gym user's Programs and Sent for Review pages (app/trainer/received.tsx,
// app/trainer/sent-reviews.tsx), so every program on either side of the tab
// shows the same way (user decisions, 2026-10-21, the Trainer Page canvas).
//
// Each program is a card of its own, one under the other (ProgramList; user
// request, 2026-12-24: "each program on a separate card rather than one card";
// they were rows in one card per section, a line between them). Two kinds:
//
//   ProgramCard  a program sent to me, waiting on me or taken (TO ACCEPT,
//                ADDED), and my own back from a review: always open, with no
//                arrow (same request: "leave it as it is expanded"). Its name
//                and who it's from, a red bin at its top right where the small
//                Accept was (RemoveButton), its cycle, then View Program and the
//                big green Accept (Got it, Send) along its foot: Accept took
//                Remove's place so it's the bigger of the two. One still
//                waiting on me says Decline there instead, in words with no
//                bin (`decline`; user request, 2026-12-24: "just Decline and
//                no bin icon"): turning it down is what it does.
//   ProgramRow   the rest (TO REVIEW, REVIEWED, SENT FOR REVIEW, SENT, a
//                group's Group Programs): one line, the program, a line under
//                it, then its one button or where it stands, opening in place
//                on a tap (the shared ExpandReveal motion) on its cycle and the
//                rest of what can be done with it. Its one button (a review's
//                Review) is the small twin of the open row's first, in the same
//                clear glass (user request, 2026-12-24: "the review button ...
//                needs to be glassy"; it was a white pill), so it shrinks away
//                as the row opens and grows back as it shuts: glass can't fade.
//
// No Reanimated layout animation on any ancestor: a layout animation freezes the
// UI-thread height tween inside ExpandReveal, which is the whole animation.

import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "../Touchables";

import NeuCard from "../NeuCard";
import GlassButton, { GLASS } from "../GlassButton";
import PopInOut, { GLASS_OUT_MS } from "../PopInOut";
import ChevronToggle from "../ChevronToggle";
import ExpandReveal, { useReveal } from "../ExpandReveal";
import TrashIcon from "../TrashIcon";
import { DELETE_CIRCLE_SIZE } from "../DeleteCircleButton";
import { ACCT, APP_DARK, APP_LIGHT, DANGER, DANGER_BRIGHT, FontFamily, accentTextColor, dangerTextColor } from "../../constants/theme";
import { cardButton, haloGlow } from "../../constants/buttons";
import { CARD_META, CARD_PILL, CARD_PILL_TEXT, CARD_TITLE, REVEAL_BLEED } from "../../constants/cards";
import { useTheme } from "../../contexts/ThemeContext";
import { fmtAgo } from "../../utils/dates";
import { shareStatus } from "../../utils/trainerLists";
import type { SharedProgram } from "../../utils/trainerStore";

/** A program's cycle, day by day: what a card shows under its name. */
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

/** The cards of one list (a section of a page), one under the other. */
export function ProgramList({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return <View style={[styles.list, style]}>{children}</View>;
}

/** The buttons along a program's foot: View (or the like) in clear glass, then
 *  the green glass `accept` and, on a row that opens, Remove in red glass, the
 *  same width (user request, 2026-12-23; they were the card's pale button and
 *  a solid red one, which they stay below iOS 26). `accept` is Accept on a
 *  program waiting on me, or its `label`: Got it, on my own back reviewed with
 *  no changes; Send, on a trainer's program from someone else, to pass it on.
 *  A card that's always open (ProgramCard) has its Remove as the bin at its top
 *  instead, so it leaves `onRemove` out: View Program and the green button,
 *  or View Program alone. Glass, all three: a row opens by its height alone,
 *  never a fade (ProgramRow).
 *
 *  A review not yet sent back has Decline in Remove's place (`decline`), the
 *  word alone with no bin (user request, 2026-12-24): what it does to the
 *  person who asked is turn it down, and their request says so.
 *
 *  The first button says "View Program" on every page, sent or to accept, a
 *  group's or not (user request, 2026-12-23: some said View, some View
 *  Program), and "View" only where that won't go on one line (three buttons
 *  on a narrow phone, or large text): the words are measured against the
 *  button as it's laid out, which is while a row is still shut, so it never
 *  changes in front of anyone. `label` is for other words (See Changes). */
export function RowActions({ label, onOpen, onRemove, accessibilityLabel, removeLabel, removeNeedsConnection = true, decline = false, accept }: {
  /** Left out: View Program, or View where that doesn't fit. */
  label?: string;
  onOpen: () => void;
  /** Left out on a card that's always open: its bin is its Remove. */
  onRemove?: () => void;
  accessibilityLabel: string;
  removeLabel?: string;
  /** False when Remove only hides it on this phone, which needs no signal. */
  removeNeedsConnection?: boolean;
  /** Remove says Decline, with no bin: a review not yet sent back. */
  decline?: boolean;
  accept?: { onPress: () => void; accessibilityLabel: string; label?: string };
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  // The button's width, and "View Program"'s own at this text size.
  const [room, setRoom] = useState<number | null>(null);
  const [fullWidth, setFullWidth] = useState<number | null>(null);
  const short = room !== null && fullWidth !== null && fullWidth > room - 2 * ACTION_PAD;
  const words = label ?? (short ? VIEW_SHORT : VIEW_FULL);
  return (
    <View style={styles.actionRow}>
      <View style={styles.actionSlot} onLayout={(e: LayoutChangeEvent) => setRoom(e.nativeEvent.layout.width)}>
        {label === undefined ? (
          // Unseen, and only measured: its width is what View Program needs.
          <View pointerEvents="none" style={styles.measure} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.actionText} numberOfLines={1} onLayout={(e: LayoutChangeEvent) => setFullWidth(e.nativeEvent.layout.width)}>
              {VIEW_FULL}
            </Text>
          </View>
        ) : null}
        <GlassButton
          clear
          pill
          grow
          size={ACTION_H}
          contentStyle={styles.actionContent}
          solidStyle={cardButton(t)}
          onPress={onOpen}
          accessibilityLabel={accessibilityLabel}
        >
          <Text style={[styles.actionText, { color: t.tp }]}>{words}</Text>
        </GlassButton>
      </View>
      {accept ? (
        <GlassButton
          brand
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
      {onRemove ? (
        <GlassButton
          tint={DANGER_BRIGHT}
          pill
          grow
          size={ACTION_H}
          style={{ flex: 1 }}
          contentStyle={styles.actionContent}
          solidStyle={haloGlow(DANGER_BRIGHT, 0.5, 6, isDark)}
          onPress={onRemove}
          needsConnection={removeNeedsConnection}
          accessibilityLabel={removeLabel ?? (decline ? "Decline" : "Remove")}
        >
          {ink => decline ? (
            <Text style={[styles.actionText, { color: ink }]}>Decline</Text>
          ) : (
            <>
              <TrashIcon size={16} color={ink} />
              <Text style={[styles.actionText, { color: ink }]}>Remove</Text>
            </>
          )}
        </GlassButton>
      ) : null}
    </View>
  );
}

/** Remove on a card that's always open (ProgramCard): the open row's red
 *  Remove without its word, a red glass circle with the bin (user request,
 *  2026-12-24: "the remove button will just be a bin icon button"), as tall as
 *  the small Accept whose place it took. With `label`, a red pill of that
 *  height with the word and no bin (a program still waiting on me: Decline).
 *  Below iOS 26 the solid red circle or pill with its glow, as
 *  DeleteCircleButton draws one. What it removes, and asking first, are the
 *  page's. */
export function RemoveButton({ onPress, accessibilityLabel, needsConnection = true, label }: {
  onPress: () => void;
  accessibilityLabel: string;
  /** False when it only hides the program on this phone. */
  needsConnection?: boolean;
  /** Words in the bin's place. */
  label?: string;
}) {
  const { isDark } = useTheme();
  return (
    <GlassButton
      tint={DANGER_BRIGHT}
      pill={!!label}
      size={DELETE_CIRCLE_SIZE}
      contentStyle={label ? styles.rowButtonContent : undefined}
      solidStyle={haloGlow(DANGER_BRIGHT, 0.5, 6, isDark)}
      onPress={onPress}
      needsConnection={needsConnection}
      accessibilityLabel={accessibilityLabel}
    >
      {ink => label
        ? <Text style={[styles.rowButtonText, { color: ink }]}>{label}</Text>
        : <TrashIcon size={16} color={ink} />}
    </GlassButton>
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

/** A program's name and the line under it, whole, never "…" (user request,
 *  2026-11-06): one line each while shut and whole once open had a long name
 *  go onto a second line as a row opened, and the avatar, the pill and the
 *  chevron, centred on it, all moved down. */
function NameLines({ title, meta }: { title: string; meta: string }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <>
      <Text style={[styles.rowTitle, { color: t.tp }]}>{title}</Text>
      <Text style={[styles.rowMeta, { color: t.ts }]}>{meta}</Text>
    </>
  );
}

/**
 * A program that's always open, on a card of its own: one sent to me (TO
 * ACCEPT, ADDED) or my own back from a review. Its top line is who it's from
 * (`leading`), its name and the line under it, and the bin (Decline, while
 * it's waiting on me: `decline`); what's under it
 * (`children`) is what the trainer wrote, its cycle and its foot's buttons
 * (RowActions with no `onRemove`). Nothing opens or shuts, so nothing on it
 * fades either: its buttons are glass.
 */
export function ProgramCard({ accessibilityLabel, leading, title, meta, onRemove, removeLabel, removeNeedsConnection = true, decline = false, children }: {
  /** What it is, for VoiceOver, read as one with its name. */
  accessibilityLabel: string;
  /** An avatar, for a program that's from someone. */
  leading?: ReactNode;
  title: string;
  meta: string;
  onRemove: () => void;
  removeLabel: string;
  /** False when Remove only hides it on this phone, which needs no signal. */
  removeNeedsConnection?: boolean;
  /** Decline in words where the bin is: one sent to me I haven't taken. */
  decline?: boolean;
  children: ReactNode;
}) {
  const { isDark } = useTheme();
  return (
    <NeuCard dark={isDark} radius={CARD_RADIUS}>
      <View style={styles.rowInner}>
        <View style={styles.rowTop}>
          {leading}
          <View style={{ flex: 1 }} accessible accessibilityLabel={accessibilityLabel}>
            <NameLines title={title} meta={meta} />
          </View>
          <RemoveButton
            onPress={onRemove}
            accessibilityLabel={removeLabel}
            needsConnection={removeNeedsConnection}
            label={decline ? "Decline" : undefined}
          />
        </View>
        <View style={styles.body}>{children}</View>
      </View>
    </NeuCard>
  );
}

/**
 * A program that opens on a tap, on a card of its own. Its own component so it
 * can hold a `useReveal` (a hook can't live inside the map). The caller plays
 * the tap's haptic, as it holds which rows are open.
 */
export default function ProgramRow({ open, onToggle, accessibilityLabel, leading, title, meta, trailing, button, children }: {
  open: boolean;
  onToggle: () => void;
  /** What the row is, for VoiceOver, before "expand" or "collapse". */
  accessibilityLabel: string;
  /** An avatar, for a row that's from someone. */
  leading?: ReactNode;
  title: string;
  meta: string;
  /** Where it stands (a status pill). */
  trailing?: ReactNode;
  /** Its one button, in trailing's place: the small twin of the one the open
   *  row shows bigger (a review's Review), so it shrinks away as the row opens
   *  and grows back as it shuts. It keeps its place, so the name doesn't move. */
  button?: { label: string; onPress: () => void; accessibilityLabel: string };
  /** What opening it shows. */
  children: ReactNode;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const reveal = useReveal();
  useEffect(() => { reveal.setOpen(open); }, [open, reveal]);

  return (
    <NeuCard dark={isDark} radius={CARD_RADIUS}>
      <Pressable
        onPress={onToggle}
        style={styles.rowInner}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${accessibilityLabel}, ${open ? "collapse" : "expand"}`}
      >
        <View style={styles.rowTop}>
          {leading}
          <View style={{ flex: 1 }}>
            <NameLines title={title} meta={meta} />
          </View>
          {button ? (
            // Gone, a tap where it was falls through to the row and closes it
            // (PopInOut). Its glass dissolves as it shrinks; below iOS 26 the
            // solid pill keeps its fill and fades with PopInOut.
            <PopInOut shown={!open}>
              <GlassButton
                clear
                pill
                size={ROW_BUTTON_H}
                solidStyle={cardButton(t)}
                shown={GLASS ? !open : undefined}
                dissolve={GLASS_OUT_MS}
                contentStyle={styles.rowButtonContent}
                onPress={button.onPress}
                accessibilityLabel={button.accessibilityLabel}
              >
                <Text style={[styles.rowButtonText, { color: t.tp }]}>{button.label}</Text>
              </GlassButton>
            </PopInOut>
          ) : trailing}
          <ChevronToggle expanded={open} color={t.ts} upDown />
        </View>
        {/* bleed: room for the buttons' glow inside the reveal's clip, which
            otherwise cut it off in a straight line (constants/cards.ts). No
            fade: its buttons are glass (RowActions), which draws wrongly under
            one, so it opens by its height alone. */}
        <ExpandReveal progress={reveal.progress} open={open} bleed={REVEAL_BLEED} contentStyle={styles.body}>
          {children}
        </ExpandReveal>
      </Pressable>
    </NeuCard>
  );
}

/** The row's own button (a review's Review): a small pill, as tall as the bin a
 *  card that's always open has in its place (and its Decline: rowButtonText). */
const ROW_BUTTON_H = DELETE_CIRCLE_SIZE;

/** Each card's corners: the sections' one card had these. */
const CARD_RADIUS = 16;
/** Between one program's card and the next: My Programs' cards'. */
const CARD_GAP = 12;
/** The buttons along a card's foot. */
const ACTION_H = 38;
/** Their words' room from each end. */
const ACTION_PAD = 14;
/** The first button's words, and what they come down to where they won't fit. */
const VIEW_FULL = "View Program";
const VIEW_SHORT = "View";

const styles = StyleSheet.create({
  list: { gap: CARD_GAP },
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
  // Under the top line, open or always open. No `gap` on the row itself: a
  // closed ExpandReveal is a zero-height child, and a gap would hold space open
  // around it. The body carries its own top.
  body: { gap: 10, paddingTop: 12 },
  cycleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  cycleChip: { alignItems: "center", paddingVertical: 5, paddingHorizontal: 8, borderRadius: 8, minWidth: 56 },
  cycleChipText: { fontFamily: FontFamily.bold, fontSize: 9, textAlign: "center" },
  actionRow: { flexDirection: "row", gap: 10 },
  // Pills rather than NeuCards: these sit INSIDE a card, and a raised button on
  // a raised card reads as two stacked surfaces. The plain one is the card's
  // button (cardButton); Accept and Remove carry their own glows.
  actionContent: { gap: 7, paddingHorizontal: ACTION_PAD },
  actionSlot: { flex: 1 },
  // Out of the flow, at its natural width (no right edge to stretch to).
  measure: { position: "absolute", top: 0, left: 0, opacity: 0 },
  actionText: { fontFamily: FontFamily.bold, fontSize: 14 },
  rowButtonContent: { paddingHorizontal: 14 },
  rowButtonText: { fontFamily: FontFamily.bold, fontSize: 13 },
});
