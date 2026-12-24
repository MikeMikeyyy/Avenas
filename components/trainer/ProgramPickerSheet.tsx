// Shared sheet: pick one of your programs to send.
//
// Each program is a row on the sheet, its name over its weeks and days, with a
// line between rows as on Reorder Exercises (user pick, 2026-10-30, option A
// of the Send Picker canvas: each was a card with a chip per cycle day, big
// and mostly empty). The list goes straight in the sheet, which scrolls it
// once it's as tall as the screen allows; it was a box of a fixed 380pt.
//
// A tap on a program never sends it (user request, 2026-12-24: "I just pick
// the program and it goes to them. I need a way to go into that and view the
// program to make sure it's the right one I'm sending"). It picks it, a green
// ring round it (user pick B of three tried on the phone, the same day: a
// wash, a ring, round ticks), and the foot's Cancel turns into the green Send
// Program for Review (Send Program on a trainer's send), which slides the
// sheet away and sends it. One line, the program's name never in it: with the
// name it grew into a big button for a long one (user request, the same day:
// "just make the button say send program for review"). Picking another moves
// the ring at once: a pick is a tap in place (`repeat`), where the one-tap
// hold (utils/tapGate.ts) dropped a second pick made inside 0.4s ("when
// picking between programs there is a weird delay"). Each row's View, clear
// glass as a program's View on a Board poll and in a chat (user request, the
// same day), picks it and opens it on View Program (app/program-view.tsx),
// the page a program sent to me opens on, the same Send at its foot (user
// request, the same day: "take us to the proper view program page and if i
// click back take us back to the pop up"). The sheet slides away first and
// its page keeps it open meanwhile (hooks/useSheetReturn.ts useSheetAway):
// back from View Program it comes up again as it was, that program picked;
// that page's Send goes back and sends it from here, the sheet staying shut.
// Every picker that sends a program is this one: Send for Review (the
// Trainer tab and Sent for Review, components/trainer/SendForReviewSheet.tsx;
// a group's Programs page, GroupSendSheet; My Trainers, MyCoachesSection) and
// a trainer's Send a Program (a client's page, a group's, My Trainers).
//
// The list alone (ProgramPickerList) is a step of a sheet that already has one
// open: a chat's (user request, 2026-12-02: the chat's + then Program), where a
// second RN Modal can't present. With `picked` it ticks several, for a group's
// poll of programs (user request, 2026-12-16; components/trainer/BoardSheet.tsx).
// With `chosen` it rings the one to send, a View on each row, for a sheet that
// sends from steps of its own (My Trainers' menu), with ProgramSendFoot and
// View Program as this sheet has them. One that goes on to a step of its own
// after the pick (a chat's, Send a Program's recipients, a Board post) has
// neither: a chevron.

import { Fragment, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { Pressable, TouchableOpacity } from "../Touchables";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated from "react-native-reanimated";
import { useRouter } from "expo-router";
import SimpleSheet from "./SimpleSheet";
import { Tick } from "./PersonRow";
import GlassButton from "../GlassButton";
import SheetPill from "../SheetPill";
import { STEP_FADE } from "../SheetSteps";
import SendIcon from "../icons/SendIcon";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { PILL_H_CHIP, PILL_SHADOW } from "../../constants/buttons";
import { CARD_META, CARD_TITLE } from "../../constants/cards";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { useSheetAway } from "../../hooks/useSheetReturn";
import type { SavedProgram } from "../../constants/programs";
import { unarchivedPrograms } from "../../utils/programArchive";
import { timeLabel, timeThrough } from "../../utils/programCopies";
import { scheduleLine } from "../../utils/programSchedule";

/** The foot's Send on a picker asking for a review: the same words on every
 *  one, the program picked being the one ringed. */
export const SEND_FOR_REVIEW = "Send Program for Review";

/** The foot's Send on a picker sending a program, the sheet's title saying who
 *  to ("Share with Sam", "Send to Block 2"). */
export const SEND_PROGRAM = "Send Program";

/** Its weeks and days, and which time through it is for one done again ("2nd
 *  time"), as its card on My Programs says (app/programs.tsx): one done again
 *  goes by the finished one's name. */
function programLine(program: SavedProgram, all: SavedProgram[], userId: string | null): string {
  const time = timeLabel(timeThrough(program, all, userId));
  return time ? `${scheduleLine(program)} · ${time}` : scheduleLine(program);
}

interface ListProps {
  title: string;
  subtitle?: string;
  programs: SavedProgram[];
  /** A tap picks it; with `picked`, ticks or unticks it. */
  onPick: (program: SavedProgram) => void;
  /** The ids of those ticked, to pick several. */
  picked?: ReadonlySet<string>;
  /** As many are ticked as there's room for: the rest can't be. */
  full?: boolean;
  /** On a picker that sends: the id of the one picked to send, ringed (null
   *  till one is). The tap only picks; the sheet's foot sends. */
  chosen?: string | null;
  /** Each row's View, on a picker that sends: the program on View Program,
   *  the sheet stepping aside for it. */
  onView?: (program: SavedProgram) => void;
}

/** The title and the programs, for a sheet of its own or a step of another. */
export function ProgramPickerList({ title, subtitle, programs: all, onPick, picked, full = false, chosen, onView }: ListProps) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { userId } = useAuth();
  // Archived programs are out of the way everywhere a program is picked, not
  // just on My Programs (utils/programArchive.ts). Here rather than at each of
  // the callers, so none of them can forget.
  const programs = useMemo(() => unarchivedPrograms(all), [all]);
  const choosing = chosen !== undefined;
  // The one picked to send, ringed. The lines either side of it are there but
  // clear, so nothing moves as the pick does.
  const litAt = choosing ? programs.findIndex(p => p.id === chosen) : -1;

  return (
    <>
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: t.ts }]}>{subtitle}</Text> : null}
      </View>
      <View style={styles.list}>
        {programs.length === 0 ? (
          <Text style={[styles.empty, { color: t.ts }]}>{"You don't have any programs yet. Create one first."}</Text>
        ) : (
          programs.map((p, i) => {
            const line = programLine(p, all, userId ?? null);
            const on = choosing ? p.id === chosen : !!picked?.has(p.id);
            const noRoom = full && !on;
            const lit = i === litAt;
            const tap = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPick(p); };
            const words = (
              <View style={[styles.rowText, noRoom && styles.noRoom]}>
                <Text style={[styles.name, { color: t.tp }]}>{p.name}</Text>
                <Text style={[styles.meta, { color: t.ts }]}>{line}</Text>
              </View>
            );
            return (
              <Fragment key={p.id}>
                {i > 0 ? (
                  <View style={[styles.line, { backgroundColor: lit || i - 1 === litAt ? "transparent" : t.sheetLine }]} />
                ) : null}
                {choosing ? (
                  <Pressable
                    onPress={tap}
                    // A pick is a tap in place, so a quick run of them all
                    // land: inside the one-tap hold (utils/tapGate.ts) a second
                    // pick did nothing, and the ring stayed where it was ("when
                    // picking between programs there is a weird delay").
                    repeat
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${p.name}, ${line}`}
                    accessibilityHint="Picks it to send"
                    // The row reads as one thing, so its View is an action of it.
                    accessibilityActions={onView ? [{ name: "view", label: "View the program" }] : undefined}
                    onAccessibilityAction={onView ? e => { if (e.nativeEvent.actionName === "view") onView(p); } : undefined}
                    // Under a finger it gives a little, never dims: its View
                    // is glass, which can't be in anything fading.
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  >
                    {lit ? <View pointerEvents="none" style={styles.ring} /> : null}
                    {words}
                    {onView ? <ViewButton name={p.name} onPress={() => onView(p)} /> : null}
                  </Pressable>
                ) : (
                  <TouchableOpacity
                    onPress={tap}
                    // A tick is a tap in place, as a pick is. The chevron's
                    // tap takes the sheet on, and holds.
                    repeat={!!picked}
                    disabled={noRoom}
                    activeOpacity={0.6}
                    accessibilityRole={picked ? "checkbox" : "button"}
                    accessibilityState={picked ? { checked: on, disabled: noRoom } : undefined}
                    accessibilityLabel={`${p.name}, ${line}`}
                    style={styles.row}
                  >
                    {words}
                    {picked ? <View style={noRoom && styles.noRoom}><Tick on={on} tone="add" /></View>
                      : <Ionicons name="chevron-forward" size={16} color={t.ts} />}
                  </TouchableOpacity>
                )}
              </Fragment>
            );
          })
        )}
      </View>
    </>
  );
}

/** A row's View: clear glass, as a program's View on a Board poll and in a
 *  chat (user request, 2026-12-24); below iOS 26 the sheet's own plain button,
 *  its shadow too. Glass can't be in anything fading, so its row gives a
 *  little under a finger rather than dimming, and the list never fades in as
 *  a step of a sheet (My Trainers' menu), as the exercise sheet's step of
 *  glass circles doesn't (components/ExerciseSheet.tsx). */
function ViewButton({ name, onPress }: { name: string; onPress: () => void }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <GlassButton
      clear
      pill
      size={PILL_H_CHIP}
      onPress={onPress}
      contentStyle={styles.viewContent}
      solidStyle={PILL_SHADOW}
      accessibilityLabel={`View ${name}`}
    >
      <Text style={[styles.viewText, { color: t.tp }]}>View</Text>
    </GlassButton>
  );
}

/**
 * A send picker's foot: Cancel till a program's picked, then the green Send
 * (SEND_FOR_REVIEW or SEND_PROGRAM), which the sheet sends once it has slid
 * away. One line either way, Cancel's height, so the sheet never changes size
 * as it comes. The Send fades in as it takes Cancel's place, its glass held
 * back till that's done, as every green button in a pop-up's (GlassWaits, set
 * by components/SheetSteps.tsx); once there, it stays as another program's
 * picked or a sheet moves between its steps (My Trainers' menu).
 */
export function ProgramSendFoot({ label, picked, onSend, onCancel }: {
  /** The Send's words. */
  label: string;
  /** A program's picked: the Send in Cancel's place. */
  picked: boolean;
  onSend: () => void;
  onCancel: () => void;
}) {
  return (
    <View style={styles.foot}>
      {picked ? (
        <Reanimated.View entering={STEP_FADE}>
          <SheetPill
            label={label}
            variant="primary"
            icon={c => <SendIcon size={16} color={c} />}
            onPress={onSend}
            needsConnection
          />
        </Reanimated.View>
      ) : (
        <SheetPill label="Cancel" variant="cancel" onPress={onCancel} />
      )}
    </View>
  );
}

interface Props {
  visible: boolean;
  title: string;
  subtitle?: string;
  /** My programs to pick from. */
  programs: SavedProgram[];
  /** The foot's Send, once one's picked: SEND_FOR_REVIEW or SEND_PROGRAM. */
  sendLabel: string;
  /** Sends the one picked, once the sheet has slid away and `onClose` has run,
   *  so what's said after comes up over the page. */
  onPick: (program: SavedProgram) => void;
  onClose: () => void;
}

export default function ProgramPickerSheet({ visible, title, subtitle, programs, sendLabel, onPick, onClose }: Props) {
  const router = useRouter();
  // The one picked, none as it opens: set in render as it does, never in an
  // effect after, which drew the last opening's pick for a frame.
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setChosenId(null);
  }
  const live = useMemo(() => unarchivedPrograms(programs), [programs]);
  const chosen = live.find(p => p.id === chosenId) ?? null;
  // What Send picked, sent once the sheet has gone; and what a View opens,
  // once it has. Cancel is the sheet's footer, so it stays in reach however
  // tall the list runs (components/trainer/SimpleSheet.tsx).
  const sending = useRef<SavedProgram | null>(null);
  const viewing = useRef<SavedProgram | null>(null);
  // View Program in front: the sheet drawn shut, its page keeping it open as
  // it was (hooks/useSheetReturn.ts).
  const { away, goAway } = useSheetAway(came => {
    // Came back some other way: nothing to come back to.
    if (!came) {
      onClose();
      return;
    }
    const program = live.find(p => p.id === came.key) ?? null;
    // Its Send: sent from here, as the foot's Send would, the sheet shut.
    if (came.answer === "send" && program) {
      onClose();
      onPick(program);
      return;
    }
    // Its Back: up again, that program picked (none, gone since).
    setChosenId(program?.id ?? null);
  });

  return (
    <SimpleSheet
      visible={visible && !away}
      onClose={() => {
        const view = viewing.current;
        viewing.current = null;
        if (view) {
          // The page a program sent to me opens on, with this sheet's Send.
          router.navigate({ pathname: "/program-view", params: { programId: view.id, send: sendLabel, ...goAway(view.id) } });
          return;
        }
        const program = sending.current;
        sending.current = null;
        onClose();
        if (program) onPick(program);
      }}
      footer={close => (
        <ProgramSendFoot
          label={sendLabel}
          picked={chosen !== null}
          onSend={() => { sending.current = chosen; close(); }}
          onCancel={close}
        />
      )}
    >
      {/* Never fades in, as the sheet comes up or back, its Views being glass. */}
      {close => (
        <ProgramPickerList
          title={title}
          subtitle={subtitle}
          programs={programs}
          chosen={chosenId}
          onPick={p => setChosenId(p.id)}
          // Picked, then the page once the sheet has slid away (one Modal at
          // a time, never over the page it opens).
          onView={p => { setChosenId(p.id); viewing.current = p; close(); }}
        />
      )}
    </SimpleSheet>
  );
}

/** A picked row's round corners. */
const ROW_RADIUS = 14;

const styles = StyleSheet.create({
  header:     { paddingHorizontal: 24, paddingBottom: 12, gap: 4 },
  title:      { fontFamily: FontFamily.bold, fontSize: 20 },
  subtitle:   { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  // The rows' words line up with the header's, 24pt in; their lines run 12pt
  // short of the sheet's sides.
  list:       { paddingHorizontal: 12, paddingBottom: 8 },
  empty:      { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", paddingVertical: 24 },
  line:       { height: 1 },
  row:        { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 12, borderRadius: ROW_RADIUS },
  // The one picked: a green ring round it (user pick B, 2026-12-24), laid
  // over the row so nothing in it moves as it comes and goes.
  ring:       { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: ROW_RADIUS, borderWidth: 1.5, borderColor: ACCT },
  pressed:    { transform: [{ scale: 0.98 }] },
  rowText:    { flex: 1, minWidth: 0 },
  noRoom:     { opacity: 0.45 },
  name:       { ...CARD_TITLE },
  meta:       { ...CARD_META },
  viewContent: { paddingHorizontal: 14 },
  viewText:   { fontFamily: FontFamily.bold, fontSize: 14 },
  foot:       { paddingHorizontal: 20, paddingTop: 8 },
});
