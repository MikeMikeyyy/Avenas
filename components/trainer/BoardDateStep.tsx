// components/trainer/BoardDateStep.tsx
//
// Picking a day for something on a group's board, a step of BoardSheet: when
// the group starts a program together, and when a poll ends. A few days to tap,
// each with its date, Pick a Date (iOS's calendar) and no day at all. The
// step a program's own start is picked on is ProgramStartStep, drawn the same.

import { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Reanimated, { FadeIn } from "react-native-reanimated";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";

import SheetPill from "../SheetPill";
import { useSheetGlide } from "../SheetSteps";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { fromYMD, toYMD } from "../../utils/dates";
import { startDay } from "../../utils/programStart";

export type DayChoice = { label: string; ymd: string };

export default function BoardDateStep({ title, message, choices, picked, earliest, latest, opensOn, none, pickLabel, onPick }: {
  title: string;
  message: string;
  choices: readonly DayChoice[];
  /** What it is now, "YYYY-MM-DD", or null for no day. */
  picked: string | null;
  earliest: string;
  latest: string;
  /** The day the calendar opens on when none is picked. */
  opensOn: string;
  /** The choice of no day. */
  none: { label: string; sub: string };
  /** What the calendar's button says for the day on it. */
  pickLabel: (ymd: string) => string;
  onPick: (ymd: string | null) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const [calendar, setCalendar] = useState(false);
  // The calendar is another step of the sheet this is on, which glides to it.
  const glide = useSheetGlide();
  const showCalendar = (on: boolean) => { glide(); setCalendar(on); };
  const [day, setDay] = useState<Date>(() => fromYMD(picked && picked >= earliest ? picked : opensOn) ?? new Date());

  if (calendar) {
    const onChange = (e: DateTimePickerEvent, d?: Date) => {
      // Android's is a dialog: picked or dismissed, it's done.
      if (Platform.OS === "android") {
        if (e.type === "set" && d) onPick(toYMD(d));
        else showCalendar(false);
        return;
      }
      if (d) setDay(d);
    };
    return (
      <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
        <Text style={[styles.title, { color: t.tp }]}>Pick a Date</Text>
        <DateTimePicker
          value={day}
          mode="date"
          display={Platform.OS === "ios" ? "inline" : "default"}
          minimumDate={fromYMD(earliest) ?? undefined}
          maximumDate={fromYMD(latest) ?? undefined}
          onChange={onChange}
          themeVariant={isDark ? "dark" : "light"}
          accentColor={ACCT}
        />
        {Platform.OS === "ios" ? (
          <SheetPill label={pickLabel(toYMD(day))} variant="primary" onPress={() => onPick(toYMD(day))} />
        ) : null}
        <SheetPill label="Cancel" variant="cancel" onPress={() => showCalendar(false)} />
      </Reanimated.View>
    );
  }

  const other = picked !== null && !choices.some(c => c.ymd === picked);
  return (
    <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
        <Text style={[styles.message, { color: t.ts }]}>{message}</Text>
      </View>
      {choices.map(c => (
        <SheetPill
          key={c.label}
          label={c.label}
          sub={startDay(c.ymd)}
          selected={c.ymd === picked}
          icon={color => <Ionicons name="calendar-outline" size={18} color={color} />}
          onPress={() => onPick(c.ymd)}
        />
      ))}
      <SheetPill
        label="Pick a Date"
        sub={other ? startDay(picked) : undefined}
        selected={other}
        icon={color => <Ionicons name="calendar-number-outline" size={18} color={color} />}
        onPress={() => showCalendar(true)}
      />
      <SheetPill
        label={none.label}
        sub={none.sub}
        selected={picked === null}
        icon={color => <Ionicons name="infinite-outline" size={18} color={color} />}
        onPress={() => onPick(null)}
      />
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  // As ProgramStartStep's.
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 12 },
  head: { alignItems: "center", gap: 6, paddingHorizontal: 4, paddingBottom: 4 },
  title: { fontFamily: FontFamily.bold, fontSize: 20, textAlign: "center" },
  message: { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21, textAlign: "center", paddingHorizontal: 8 },
});
