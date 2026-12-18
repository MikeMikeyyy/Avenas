// Reason picker for a report — used for both "report this person" and "report
// this message". Pick a reason → onSubmit(reason); the caller logs it and shows
// the confirmation.
//
// Always a step of the sheet Report was tapped on, never a sheet of its own:
// one RN Modal per screen, because two mounted at once is the bug where the
// second never presents again, and a sheet glides on to its next step
// (components/SheetSteps.tsx) where a second one came up in its place at
// another height.

import { View, Text, StyleSheet } from "react-native";

import SheetPill from "../SheetPill";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { REPORT_REASONS, type ReportReason } from "../../constants/chat";

interface Props {
  title: string;
  subtitle?: string;
  onSubmit: (reason: ReportReason) => void;
  /** The Cancel row at the foot. */
  onCancel: () => void;
}

export function ReportReasonList({ title, subtitle, onSubmit, onCancel }: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  return (
    <>
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: t.ts }]}>{subtitle ?? "Why are you reporting this?"}</Text>
      </View>

      <View style={styles.list}>
        {REPORT_REASONS.map(reason => (
          <SheetPill key={reason} label={reason} onPress={() => onSubmit(reason)} />
        ))}
        <SheetPill label="Cancel" variant="cancel" onPress={onCancel} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  header:     { paddingHorizontal: 24, paddingBottom: 8, gap: 4 },
  title:      { fontFamily: FontFamily.bold, fontSize: 19 },
  subtitle:   { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  list:       { paddingHorizontal: 20, paddingTop: 10, gap: 12 },
});
