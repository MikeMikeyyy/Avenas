// Shared sheet: pick one of the PT's saved programs to share.
//
// Each program is a row on the sheet, its name over its weeks and days, with a
// line between rows as on Reorder Exercises (user pick, 2026-10-30, option A
// of the Send Picker canvas: each was a card with a chip per cycle day, big
// and mostly empty). The list goes straight in the sheet, which scrolls it
// once it's as tall as the screen allows; it was a box of a fixed 380pt.
//
// The list alone (ProgramPickerList) is a step of a sheet that already has one
// open: a chat's (user request, 2026-12-02: the chat's + then Program), where a
// second RN Modal can't present. With `picked` it ticks several, for a group's
// poll of programs (user request, 2026-12-16; components/trainer/BoardSheet.tsx).

import { useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import SimpleSheet from "./SimpleSheet";
import { Tick } from "./PersonRow";
import SheetPill from "../SheetPill";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { CARD_META, CARD_TITLE } from "../../constants/cards";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import type { SavedProgram } from "../../constants/programs";
import { unarchivedPrograms } from "../../utils/programArchive";
import { timeLabel, timeThrough } from "../../utils/programCopies";
import { scheduleLine } from "../../utils/programSchedule";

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
}

/** The title and the programs, for a sheet of its own or a step of another. */
export function ProgramPickerList({ title, subtitle, programs: all, onPick, picked, full = false }: ListProps) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { userId } = useAuth();
  // Archived programs are out of the way everywhere a program is picked, not
  // just on My Programs (utils/programArchive.ts). Here rather than at each of
  // the callers, so none of them can forget.
  const programs = useMemo(() => unarchivedPrograms(all), [all]);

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
            // One done again goes by the finished one's name, so it says which
            // time through it is, as its card does (app/programs.tsx).
            const time = timeLabel(timeThrough(p, all, userId ?? null));
            const line = time ? `${scheduleLine(p)} · ${time}` : scheduleLine(p);
            const on = !!picked?.has(p.id);
            const noRoom = full && !on;
            return (
              <TouchableOpacity
                key={p.id}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPick(p); }}
                disabled={noRoom}
                activeOpacity={0.6}
                accessibilityRole={picked ? "checkbox" : "button"}
                accessibilityState={picked ? { checked: on, disabled: noRoom } : undefined}
                accessibilityLabel={`${p.name}, ${line}`}
                style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: t.sheetLine }]}
              >
                <View style={[styles.rowText, noRoom && styles.noRoom]}>
                  <Text style={[styles.name, { color: t.tp }]}>{p.name}</Text>
                  <Text style={[styles.meta, { color: t.ts }]}>{line}</Text>
                </View>
                {picked ? <View style={noRoom && styles.noRoom}><Tick on={on} tone="add" /></View>
                  : <Ionicons name="chevron-forward" size={16} color={t.ts} />}
              </TouchableOpacity>
            );
          })
        )}
      </View>
    </>
  );
}

interface Props extends ListProps {
  visible: boolean;
  onClose: () => void;
}

export default function ProgramPickerSheet({ visible, title, subtitle, programs, onPick, onClose }: Props) {
  // Cancel is the sheet's footer, so it stays in reach should the sheet ever
  // be as tall as the screen allows (components/trainer/SimpleSheet.tsx).
  return (
    <SimpleSheet
      visible={visible}
      onClose={onClose}
      footer={
        <View style={{ paddingHorizontal: 20, paddingTop: 8 }}>
          <SheetPill label="Cancel" variant="cancel" onPress={onClose} />
        </View>
      }
    >
      <ProgramPickerList
        title={title}
        subtitle={subtitle}
        programs={programs}
        onPick={p => { onPick(p); onClose(); }}
      />
    </SimpleSheet>
  );
}

const styles = StyleSheet.create({
  header:     { paddingHorizontal: 24, paddingBottom: 12, gap: 4 },
  title:      { fontFamily: FontFamily.bold, fontSize: 20 },
  subtitle:   { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  // The rows' words line up with the header's, 24pt in; their lines run 12pt
  // short of the sheet's sides.
  list:       { paddingHorizontal: 12, paddingBottom: 8 },
  empty:      { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", paddingVertical: 24 },
  row:        { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 12 },
  rowText:    { flex: 1, minWidth: 0 },
  noRoom:     { opacity: 0.45 },
  name:       { ...CARD_TITLE },
  meta:       { ...CARD_META },
});
