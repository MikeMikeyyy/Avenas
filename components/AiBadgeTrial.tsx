// THROWAWAY (2026-12-18): brighter looks for the AI's badge (components/
// AiBadge.tsx: Insights' and the Program Builder's green-to-blue icon), picked
// on the phone in a development build only, light and dark each on its own.
// The user found it "really dark mainly in light mode". Once picked, put the
// colours in ICON_GRADIENT (constants/theme.ts), and remove this file, its
// switch in components/AiEntryCard.tsx and its read in AiBadge.

import { useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import { TouchableOpacity } from "./Touchables";
import * as Haptics from "expo-haptics";

import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ICON_GRADIENT, ON_FILL } from "../constants/theme";
import { cardButton } from "../constants/buttons";

type Look = { key: string; label: string; words: string; colors: readonly [string, string]; glow: string; glowShare: number; sheen: boolean };

// The light ones are the icon's colours pushed out (#00E487 into #00AAE9) and
// taken some way to white, as ICON_GRADIENT.light is (38%).
const LIGHT: Look[] = [
  { key: "now", label: "Now", words: "Light's pick, A: 50% of the way to white (in ICON_GRADIENT now).", ...ICON_GRADIENT.light, sheen: false },
  { key: "B", label: "B", words: "More vivid: 20% of the way to white, nearer the icon's own.", colors: ["#33E99F", "#33BBED"], glow: "#33D2C6", glowShare: 0.75, sheen: false },
  { key: "C", label: "C", words: "As it is, with a soft white shine from the top, as glass has.", ...ICON_GRADIENT.light, sheen: true },
  { key: "D", label: "D", words: "B's vivid colours with C's shine.", colors: ["#33E99F", "#33BBED"], glow: "#33D2C6", glowShare: 0.75, sheen: true },
];
const DARK: Look[] = [
  { key: "now", label: "Now", words: "As it is: the icon's own numbers.", ...ICON_GRADIENT.dark, sheen: false },
  { key: "A", label: "A", words: "Lighter: 15% of the way to white.", colors: ["#76E5A0", "#58B4E7"], glow: "#67CEC4", glowShare: 1, sheen: false },
  { key: "B", label: "B", words: "More vivid: the icon's colours pushed out.", colors: ["#00E487", "#00AAE9"], glow: "#00C7B8", glowShare: 1, sheen: false },
  { key: "C", label: "C", words: "As it is, with a soft white shine from the top.", ...ICON_GRADIENT.dark, sheen: true },
];

// The pick is what the store hands back, never read off the module beside it:
// the React Compiler takes a module's variables as never changing, so a look
// worked out from one was kept from the first draw and a tap changed nothing.
const picked = { light: "now", dark: "now" };
const subs = new Set<() => void>();
const subscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
const readLight = () => picked.light;
const readDark = () => picked.dark;

function looksFor(isDark: boolean) { return isDark ? DARK : LIGHT; }

/** The badge's colours for the theme, as picked. */
export function useBadgeLook(isDark: boolean): Look {
  const light = useSyncExternalStore(subscribe, readLight, readLight);
  const dark = useSyncExternalStore(subscribe, readDark, readDark);
  const looks = looksFor(isDark);
  const key = isDark ? dark : light;
  return looks.find(l => l.key === key) ?? looks[0];
}

export function BadgeLookPicker({ isDark }: { isDark: boolean }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const plain = cardButton(t);
  const now = useBadgeLook(isDark);
  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: t.ts }]}>{`TRIAL · AI BADGE · ${isDark ? "DARK" : "LIGHT"}`}</Text>
      <View style={styles.row}>
        {looksFor(isDark).map(l => {
          const on = l.key === now.key;
          return (
            <TouchableOpacity
              key={l.key}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                if (isDark) picked.dark = l.key; else picked.light = l.key;
                subs.forEach(fn => fn());
              }}
              activeOpacity={0.7}
              style={[styles.chip, on ? { backgroundColor: ACCT, borderColor: ACCT, borderWidth: plain.borderWidth } : plain]}
            >
              <Text style={[styles.chipText, { color: on ? ON_FILL : t.tp }]}>{l.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={[styles.words, { color: t.ts }]}>{now.words}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap:     { paddingTop: 10, paddingHorizontal: 4, gap: 8 },
  title:    { fontFamily: FontFamily.semibold, fontSize: 11, letterSpacing: 0.4 },
  row:      { flexDirection: "row", gap: 6 },
  chip:     { height: 32, minWidth: 44, borderRadius: 16, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  chipText: { fontFamily: FontFamily.bold, fontSize: 14 },
  words:    { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 17 },
});
