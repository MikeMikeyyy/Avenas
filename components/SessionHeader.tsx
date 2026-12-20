// The top of a workout's page in the Journal: its name, the day it was for in
// words, and when it ran with how long it took, in the green section the
// Workout tab has them in (components/LoggedSection.tsx). Log Workout draws it
// while a workout's being put in (app/log-workout.tsx), and so does the
// workout's own page once it's logged (app/workout-detail.tsx), so the two read
// the same. The logged page had the day, the times and the length in grey
// pills, each with its icon (user request, 2026-12-20: "I also dont like how
// the time and date after being logged is different to when we are adding the
// journal entry. I like the date in text rather than a circle").
//
// With no time given, a small glass Add Time stands beside the day, and scrolls
// with the page. Log Workout's was a round clock fixed at the top right, over
// the page as it scrolled (the same request). Once there's a time it goes, and
// the section glides open under the day with the time's glass Edit Time at its
// right, the page under it moving along; cleared, the other way round. A logged
// workout has either button only while it's edited, and a client's never does.

import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { RevealWhen } from "./ExpandReveal";
import GlassButton, { GLASS } from "./GlassButton";
import LoggedSection from "./LoggedSection";
import PopInOut, { GLASS_OUT_MS } from "./PopInOut";
import SquarePenIcon from "./SquarePenIcon";
import { PILL_SHADOW } from "../constants/buttons";
import { APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { fmtDayDate, type SessionTimes } from "../utils/dates";

/** A button's height: its words' line (18) and 6 above and below. */
const TIME_BTN_H = 30;
/** Room for a button's glass, its shadow and its swell under a finger, in what
 *  clips it (RevealWhen): the page's side padding. */
const GLASS_ROOM = 20;

export default function SessionHeader({ name, date, when, editable, onEditTime, isDark, children }: {
  name: string;
  /** The day it was for, "YYYY-MM-DD": never the day it finished, which for a
   *  late one is the day after. */
  date: string;
  /** When it ran (utils/dates.ts sessionTimes), null with no time given.
   *  Undefined while that isn't known yet (Log Workout reading its draft): the
   *  day stands alone, so a time never shows as Add Time first. */
  when: SessionTimes | null | undefined;
  /** Its time can be given or changed here. */
  editable: boolean;
  /** Opens the page's time sheet. */
  onEditTime: () => void;
  isDark: boolean;
  /** Whatever else it says, under the times (the unit a client logs in). */
  children?: ReactNode;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const timed = !!when;
  // The times as last given, still there as the section glides shut.
  const [said, setSaid] = useState<SessionTimes | null>(when ?? null);
  if (when && (when.times !== said?.times || when.length !== said.length)) setSaid(when);

  return (
    <View style={styles.wrap}>
      <Text style={[styles.name, { color: t.tp }]}>{name}</Text>
      {/* Beside the day, or under it where they don't fit on one line (a narrow
          phone, large text): the row glides to the second line it then takes. */}
      <RevealWhen bleed={GLASS_ROOM}>
        <View style={styles.dayRow}>
          <View style={styles.dayBox}>
            <Text style={[styles.day, { color: t.ts }]}>{fmtDayDate(date) ?? ""}</Text>
          </View>
          {when === undefined ? null : <TimeButton shown={editable && !timed} onPress={onEditTime} isDark={isDark} />}
        </View>
      </RevealWhen>
      {when === undefined ? null : (
        <RevealWhen open={timed} fade={false} bleed={GLASS_ROOM}>
          <View style={styles.times}>
            <LoggedSection
              title={said?.times ?? ""}
              sub={said?.length}
              shown={timed}
              onPress={editable ? onEditTime : undefined}
              isDark={isDark}
            >
              <TimeButton edits shown={editable && timed} onPress={onEditTime} isDark={isDark} />
            </LoggedSection>
          </View>
        </RevealWhen>
      )}
      {children}
    </View>
  );
}

/** Add Time, or with `edits` Edit Time: it grows in where it stands and shrinks
 *  away. Edit Time keeps its room in the section, there or not, so nothing in
 *  it moves as the button comes and goes: times on one line (no length) are
 *  shorter than the button, and on a narrow phone they take two beside it. */
function TimeButton({ edits = false, shown, onPress, isDark }: {
  edits?: boolean;
  shown: boolean;
  onPress: () => void;
  isDark: boolean;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <PopInOut shown={shown} leave={!edits}>
      <GlassButton
        pill
        grow
        size={TIME_BTN_H}
        onPress={onPress}
        shown={GLASS ? shown : undefined}
        dissolve={GLASS_OUT_MS}
        solidStyle={PILL_SHADOW}
        contentStyle={styles.btnContent}
        accessibilityLabel={edits ? "Edit start and end time" : "Add start and end time"}
      >
        {edits ? <SquarePenIcon size={13} color={t.tp} /> : <Ionicons name="time-outline" size={14} color={t.tp} />}
        <Text style={[styles.btnText, { color: t.tp }]}>{edits ? "Edit Time" : "Add Time"}</Text>
      </GlassButton>
    </PopInOut>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 20 },
  name: { fontFamily: FontFamily.bold, fontSize: 28, letterSpacing: 0.2 },
  dayRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 10, rowGap: 4 },
  // As tall as the button, there or not, so the button comes and goes without
  // moving the day. The box and not the row: a row that wraps keeps its line at
  // its top, so the day alone in a tall one would drop as the button came.
  dayBox: { minHeight: TIME_BTN_H, justifyContent: "center" },
  day:    { fontFamily: FontFamily.regular, fontSize: 15 },
  times:  { paddingTop: 8 },
  btnContent: { gap: 5, paddingHorizontal: 11 },
  btnText:    { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18 },
});
