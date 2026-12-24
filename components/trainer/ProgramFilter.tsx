// components/trainer/ProgramFilter.tsx
//
// The trainer's Programs page's filter (app/trainer/programs.tsx; user request
// and picks, 2026-12-24: "a filter button which lets me search by what client
// I sent it to and then the program name if I choose to do that as well"; the
// panel with a client list, showing everything with them). It stands in the
// search's place on that page alone: a group's Programs page and a gym user's
// pages keep the plain search (components/PageSearch.tsx), whose hook and
// round button this is built on.
//
// The funnel at the top right, left of the archive, opens it: it glides open
// under the title as the search does, with no keyboard, since its first part
// is a pick. The funnel is ✕ while it's open, which shuts it and clears all of
// it, so nothing is ever filtered out of sight (the Journal's session filter's
// way). In it: Client, in the search field's faded look, which opens the
// client list, and under it the program name field. A client picked keeps
// everything between me and them, either way (utils/trainerLists.ts
// filterTrainerPage), and the ✕ on Client puts every client back.
//
// The list is a sheet: Anyone, then every client as Send a Program's sheet
// lists them, each saying how many programs the page holds with them, with a
// search over it for when there are heaps. A tap picks one, and the sheet goes.

import { useCallback, useMemo, useState, type RefObject } from "react";
import { StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { Pressable, TouchableOpacity } from "../Touchables";
import Avatar from "../Avatar";
import SearchField from "../SearchField";
import { RevealWhen } from "../ExpandReveal";
import { usePageSearch, type PageSearch } from "../PageSearch";
import SimpleSheet from "./SimpleSheet";
import PersonRow, { PERSON_AVATAR, Tick, type RowTag } from "./PersonRow";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, roleColor, roleTextColor } from "../../constants/theme";
import { CARD_META } from "../../constants/cards";
import { useTheme } from "../../contexts/ThemeContext";
import { nameMatches } from "../../utils/trainerLists";
import type { Client } from "../../utils/trainerStore";

/** A picked client's face on the Client button, inside the field's 44. */
const FACE = 24;

export type ProgramFilter = PageSearch & {
  /** The client picked, while they're still a client; null for anyone. */
  client: Client | null;
  pickClient: (clientId: string | null) => void;
};

/** The filter's state, for the page that holds the scroll view it filters. */
export function useProgramFilter(
  scrollRef: RefObject<ScrollViewInstance | null>,
  clients: readonly Client[],
): ProgramFilter {
  const [pickedId, setPickedId] = useState<string | null>(null);
  // Someone no longer a client stops counting, rather than leaving the page
  // filtered to a person nothing on it names.
  const client = useMemo(
    () => (pickedId === null ? null : clients.find(c => c.id === pickedId) ?? null),
    [pickedId, clients],
  );
  const clearClient = useCallback(() => setPickedId(null), []);
  const search = usePageSearch(scrollRef, { focusOnOpen: false, picked: client !== null, onClear: clearClient });
  return { ...search, client, pickClient: setPickedId };
}

/** What the funnel opens, under the page's title. */
export function ProgramFilterPanel({ filter, onPickClient }: {
  filter: ProgramFilter;
  /** Client's tap: the page opens the list (ClientFilterSheet). */
  onPickClient: () => void;
}) {
  return (
    <RevealWhen open={filter.open}>
      <View style={styles.panel}>
        <ClientButton client={filter.client} onPress={onPickClient} onClear={() => filter.pickClient(null)} />
        <SearchField
          inputRef={filter.inputRef}
          value={filter.query}
          onChangeText={filter.setQuery}
          placeholder="Search program names"
        />
      </View>
    </RevealWhen>
  );
}

/** Client, in the search field's look so the two read as one filter: who's
 *  picked (Anyone, or their face and name), the chevron while it's anyone,
 *  and a clear on a client picked, as the search field's own. */
function ClientButton({ client, onPress, onClear }: {
  client: Client | null;
  onPress: () => void;
  onClear: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={[styles.box, { backgroundColor: t.field, borderColor: t.div }]}>
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPress();
        }}
        style={styles.pick}
        accessibilityRole="button"
        accessibilityLabel={client ? `Client: ${client.name}. Pick another client` : "Client: anyone. Pick a client"}
      >
        {({ pressed }) => (
          <View style={[styles.pickRow, pressed && styles.pressed]}>
            {client
              ? <Avatar uri={client.photoUri} initials={client.initials} size={FACE} colorKey={client.id} textStyle={styles.faceText} />
              : <Ionicons name="person-outline" size={16} color={t.ts} />}
            <Text style={[styles.label, { color: t.ts }]} numberOfLines={1}>
              {"Client: "}
              <Text style={[styles.value, { color: t.tp }]}>{client ? client.name : "Anyone"}</Text>
            </Text>
            {client ? null : <Ionicons name="chevron-down" size={15} color={t.ts} />}
          </View>
        )}
      </Pressable>
      {client ? (
        <TouchableOpacity onPress={onClear} hitSlop={8} style={styles.clear} accessibilityRole="button" accessibilityLabel="Show every client's programs">
          <Ionicons name="close-circle" size={18} color={t.ts} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** The client list Client opens: Anyone, then each client, ticked green on the
 *  one picked. */
export function ClientFilterSheet({ visible, clients, picked, countFor, onPick, onClose }: {
  visible: boolean;
  /** In the roster's order, as Send a Program's sheet lists them. */
  clients: readonly Client[];
  picked: string | null;
  /** How many programs the page holds with them (programsWithCount). */
  countFor: (clientId: string) => number;
  onPick: (clientId: string | null) => void;
  onClose: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const [query, setQuery] = useState("");
  // Opened again, it's the whole list again.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setQuery("");
  }
  const searching = query.trim() !== "";
  const shown = clients.filter(c => nameMatches(c.name, query));
  const trainerTag: RowTag = { label: "TRAINER", fill: `${roleColor("trainer")}22`, ink: roleTextColor("trainer", isDark) };
  const countLine = (n: number) => (n === 0 ? "No programs yet" : n === 1 ? "1 program" : `${n} programs`);

  return (
    <SimpleSheet visible={visible} onClose={onClose}>
      {close => {
        // The page changes under the sheet as it slides away.
        const pick = (clientId: string | null) => {
          onPick(clientId);
          close();
        };
        return (
          <>
            <View style={styles.header}>
              <Text style={[styles.title, { color: t.tp }]}>Filter by client</Text>
              <Text style={[styles.subtitle, { color: t.ts }]}>{"Programs you've sent them, and theirs sent to you for review."}</Text>
            </View>
            <SearchField value={query} onChangeText={setQuery} placeholder="Search clients" style={styles.search} />
            <View style={styles.list}>
              {/* Not a name, so gone while one's typed. */}
              {searching ? null : (
                <PersonRow
                  person={{ id: "anyone", name: "Anyone" }}
                  leading={(
                    <View style={[styles.anyIcon, { backgroundColor: isDark ? `${ACCT}1F` : `${ACCT}2E` }]}>
                      <Ionicons name="people-outline" size={18} color={ACCT} />
                    </View>
                  )}
                  first
                  onSheet
                  tags={[]}
                  below={<Text style={[styles.rowMeta, { color: t.ts }]}>Every program</Text>}
                  end={<Tick on={picked === null} tone="add" />}
                  onPress={() => pick(null)}
                  accessibilityLabel="Anyone, every program"
                  accessibilityState={{ checked: picked === null }}
                />
              )}
              {shown.map((c, i) => {
                const n = countFor(c.id);
                return (
                  <PersonRow
                    key={c.id}
                    person={c}
                    first={searching && i === 0}
                    onSheet
                    tags={c.isTrainer ? [trainerTag] : []}
                    below={<Text style={[styles.rowMeta, { color: t.ts }]}>{countLine(n)}</Text>}
                    end={<Tick on={picked === c.id} tone="add" />}
                    onPress={() => pick(c.id)}
                    accessibilityLabel={`${c.name}, ${countLine(n).toLowerCase()}`}
                    accessibilityState={{ checked: picked === c.id }}
                  />
                );
              })}
              {shown.length === 0 ? (
                <Text style={[styles.empty, { color: t.ts }]}>
                  {clients.length === 0 ? "You don't have any clients yet." : `No clients match “${query.trim()}”.`}
                </Text>
              ) : null}
            </View>
          </>
        );
      }}
    </SimpleSheet>
  );
}

const styles = StyleSheet.create({
  panel:    { gap: 10, marginBottom: 16 },
  // SearchField's box (components/SearchField.tsx), the button filling it so
  // all of it takes the tap.
  box:      { flexDirection: "row", alignItems: "center", height: 44, borderWidth: 1, borderRadius: 12 },
  pick:     { flex: 1, alignSelf: "stretch" },
  pickRow:  { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  pressed:  { opacity: 0.6 },
  faceText: { fontFamily: FontFamily.bold, fontSize: 10 },
  label:    { flex: 1, fontFamily: FontFamily.regular, fontSize: 15 },
  value:    { fontFamily: FontFamily.semibold },
  clear:    { paddingRight: 12 },
  // Send a Program's sheet's (RecipientPickerSheet): the words 24pt in, the
  // rows 12 in with 12 of their own.
  header:   { paddingHorizontal: 24, paddingBottom: 14, gap: 4 },
  title:    { fontFamily: FontFamily.bold, fontSize: 20 },
  subtitle: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  search:   { marginHorizontal: 12, marginBottom: 4 },
  list:     { paddingHorizontal: 12, paddingBottom: 12 },
  anyIcon:  { width: PERSON_AVATAR, height: PERSON_AVATAR, borderRadius: PERSON_AVATAR / 2, alignItems: "center", justifyContent: "center" },
  rowMeta:  { ...CARD_META },
  empty:    { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", paddingVertical: 24 },
});
