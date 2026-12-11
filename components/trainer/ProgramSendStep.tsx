// A chat's Send a Program (or Send for Review), once the program's picked
// (user request, 2026-12-02): who it's going to, the program, and a box for
// a message to go with it, which may stay empty. Send is the sheet's footer
// and back to the programs its glass chevron, top left (SimpleSheet
// onStepBack), the screen's (one sheet per chat, its steps).
//
// Content only, not a sheet: a step of the chat's one SimpleSheet, after
// ProgramPickerList.

import { StyleSheet, Text, TextInput, View } from "react-native";

import ProgramsIcon from "../icons/ProgramsIcon";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import type { SavedProgram } from "../../constants/programs";
import { useTheme } from "../../contexts/ThemeContext";
import { scheduleLine } from "../../utils/programSchedule";
import { PROGRAM_NOTE_MAX } from "../../utils/chatPrograms";

export function ProgramSendStep({ title, to, program, note, onNoteChange }: {
  title: string;
  /** Who it goes to, in words: "To Sam", "To everyone in Block 2". */
  to: string;
  program: SavedProgram;
  note: string;
  onNoteChange: (note: string) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <>
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
        <Text style={[styles.to, { color: t.ts }]}>{to}</Text>
      </View>
      <View style={[styles.program, { borderColor: t.sheetLine }]}>
        {/* Grey, the sheet's quiet ink, never the chat's colour (user
            request, 2026-12-03: the group's orchid one stood out). */}
        <ProgramsIcon size={22} color={t.ts} />
        <View style={styles.programWords}>
          {/* A program's name wraps, never cut short (CLAUDE.md). */}
          <Text style={[styles.name, { color: t.tp }]}>{program.name}</Text>
          <Text style={[styles.meta, { color: t.ts }]}>{scheduleLine(program)}</Text>
        </View>
      </View>
      <View style={[styles.field, { backgroundColor: t.field, borderColor: t.div }]}>
        <TextInput
          style={[styles.input, { color: t.tp }]}
          value={note}
          onChangeText={onNoteChange}
          placeholder="Add a message (optional)"
          placeholderTextColor={t.ts}
          maxLength={PROGRAM_NOTE_MAX}
          multiline
          accessibilityLabel="A message to go with it"
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  header:       { paddingHorizontal: 24, paddingBottom: 12, gap: 4 },
  title:        { fontFamily: FontFamily.bold, fontSize: 20 },
  to:           { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  // The program as it'll go, between the sheet's lines.
  program:      { flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 24, paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1 },
  programWords: { flex: 1, minWidth: 0 },
  name:         { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 21 },
  meta:         { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  // The app's faded field, as the chat's own box.
  field:        { marginHorizontal: 20, marginTop: 14, marginBottom: 8, minHeight: 44, maxHeight: 120, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 22, borderWidth: 1 },
  input:        { fontFamily: FontFamily.regular, fontSize: 15, padding: 0, maxHeight: 96 },
});
