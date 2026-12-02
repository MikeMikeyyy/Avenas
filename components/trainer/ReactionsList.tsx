// Who reacted to a message with what (0072): a step of a chat's one sheet,
// opened by a tap on a bubble's reactions, in a chat with one person and a
// group's alike. One line each, straight on the sheet (PersonRow onSheet),
// mine first, and a tap on mine takes it off.
//
// Content only, not a sheet: each chat already has one sheet open for its
// menu, and this is a step inside it (one RN Modal per screen).

import { View, Text, StyleSheet } from "react-native";

import PersonRow from "./PersonRow";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";

/** One person's reaction, as a line shows it. */
export type Reactor = {
  id: string;
  name: string;
  initials?: string;
  photoUri?: string;
  emoji: string;
  mine: boolean;
};

interface Props {
  reactors: Reactor[];
  /** A tap on my own line. */
  onRemoveMine: () => void;
}

export function ReactionsList({ reactors, onRemoveMine }: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const sorted = [...reactors].sort((a, b) => Number(b.mine) - Number(a.mine));

  return (
    <>
      <Text style={[styles.title, { color: t.tp }]}>Reactions</Text>
      <View style={styles.list}>
        {sorted.map((r, i) => (
          <PersonRow
            key={r.id}
            person={{ id: r.id, name: r.mine ? "You" : r.name, initials: r.initials, photoUri: r.photoUri }}
            first={i === 0}
            onSheet
            tags={[]}
            below={r.mine ? <Text style={[styles.hint, { color: t.ts }]}>Tap to take it off</Text> : undefined}
            end={<Text style={styles.emoji}>{r.emoji}</Text>}
            onPress={r.mine ? onRemoveMine : undefined}
            accessibilityLabel={r.mine ? `Your reaction, ${r.emoji}. Tap to take it off` : `${r.name}, ${r.emoji}`}
          />
        ))}
      </View>
    </>
  );
}

// The chat menus' own geometry (menuName in both chat screens), so this step
// reads as part of the same sheet.
const styles = StyleSheet.create({
  title: { fontFamily: FontFamily.bold, fontSize: 18, textAlign: "center", paddingHorizontal: 24, paddingBottom: 6 },
  list:  { paddingHorizontal: 12, paddingTop: 6 },
  hint:  { fontFamily: FontFamily.regular, fontSize: 12, marginTop: 1 },
  emoji: { fontSize: 24, lineHeight: 30 },
});
