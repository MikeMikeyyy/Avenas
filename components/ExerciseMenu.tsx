// The pieces of an exercise's ··· menu, the Workout tab's, Log Workout's and a
// logged workout's (components/ExerciseSheet.tsx) and the builder's
// (components/ProgramExerciseSheet.tsx), so the two read as one (user pick A,
// 2026-12-23, the Exercise menu canvas, from four ways to make it simpler:
// "It feels really overwhelming", every action a full-width button, the
// Workout tab's running past the top of the screen).
//
// Its actions are one row of coloured glass circles under its name, as Home's
// quick actions are (components/QuickActionOrb.tsx), each named under it, and
// its settings a short list straight on the sheet, each with Settings' own
// coloured tile (components/SettingsTile.tsx), t.sheetLine between them: a
// switch (MenuSwitchRow) or a value that opens a step (MenuValueRow).
//
// A circle is a GlassButton with its colour behind clear glass, the icon white,
// on iOS 26 swelling under a finger, with Home's soft glow round it; below iOS
// 26 the same colours with no glass. Its name under it takes a tap too, the
// circle never fading as it does (the column is a Pressable, the name alone
// fading; never opacity on glass or its parents).

import { useEffect, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import { Pressable } from "./Touchables";
import GlassButton, { GLASS } from "./GlassButton";
import SettingsTile from "./SettingsTile";
import AppSwitch from "./AppSwitch";
import FailureTag from "./FailureTag";
import { REVEAL_HEIGHT_MS, RevealWhen } from "./ExpandReveal";
import {
  APP_DARK, APP_LIGHT, FontFamily, ON_FILL, ORB_GLASS_GLOW, ORB_PASTEL_GLOW, SETTINGS_TILES, SETTINGS_TILE, WARMUP_ORANGE,
  dropTextColor, type SettingsTileColor,
} from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";

// ─── The actions ─────────────────────────────────────────────────────────────

/** A circle's size, and its icon's. */
const ORB = 52;
export const ACTION_ICON = 24;

export type MenuAction = {
  key: string;
  /** Its name under the circle: one short word (five fit across a phone). */
  label: string;
  color: SettingsTileColor;
  /** Drawn in the colour it's handed (white). */
  icon: (color: string) => ReactNode;
  onPress: () => void;
  /** Said for it: its whole name ("Change Exercise"). */
  accessibilityLabel?: string;
};

/** The menu's actions, one row of circles, each the same share of the row. */
export function MenuActions({ actions }: { actions: readonly MenuAction[] }) {
  return (
    <View style={styles.actions}>
      {actions.map(a => <ActionButton key={a.key} action={a} />)}
    </View>
  );
}

function ActionButton({ action: { label, color, icon, onPress, accessibilityLabel } }: { action: MenuAction }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const mode = isDark ? "dark" : "light";
  const tile = SETTINGS_TILES[color];
  const colors = [tile[0], tile[2]] as const;
  const circle = (
    <GlassButton
      colors={colors}
      size={ORB}
      onPress={onPress}
      // Home's glow below iOS 26 too, in place of a coloured button's own
      // (which is a green button's, too strong five to a row).
      solidStyle={GLASS ? undefined : [styles.glow, { shadowOpacity: ORB_PASTEL_GLOW[mode] }]}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {icon(ON_FILL)}
    </GlassButton>
  );
  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={styles.action}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {({ pressed }) => (
        <>
          {/* Home's glow round its glass (components/QuickActionOrb.tsx): a
              view of the circle's shape, filled so iOS draws the glow from
              its outline, behind the glass. */}
          {GLASS ? (
            <View style={[styles.glow, { backgroundColor: colors[0], shadowColor: colors[1], shadowOpacity: ORB_GLASS_GLOW[mode] }]}>
              {circle}
            </View>
          ) : circle}
          <Text style={[styles.actionLabel, { color: t.tp }, pressed && styles.pressed]} numberOfLines={1}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

// ─── The settings ────────────────────────────────────────────────────────────

/** A setting's tile and name, the start of each row. Pressed, its name fades,
 *  never the tile: on iOS 26 it's glass, which can't fade. */
function RowStart({ tile, icon, label, faded }: { tile: SettingsTileColor; icon: (color: string) => ReactNode; label: string; faded?: boolean }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={styles.rowStart}>
      <SettingsTile color={tile} glow>{icon(ON_FILL)}</SettingsTile>
      <Text style={[styles.rowLabel, { color: t.tp }, faded && styles.pressed]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** The line over a row: every one but the list's first. */
function useRowLine(line: boolean) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return line ? { borderTopWidth: 1, borderTopColor: t.sheetLine } : null;
}

/** An icon of a tile's size, white, by its Ionicons name. */
export function tileIcon(name: keyof typeof Ionicons.glyphMap) {
  return function TileIcon(color: string) {
    return <Ionicons name={name} size={SETTINGS_TILE.icon} color={color} />;
  };
}

type RowProps = {
  tile: SettingsTileColor;
  icon: (color: string) => ReactNode;
  label: string;
  /** The line over it: off on the list's first row. */
  line?: boolean;
};

/** A setting that's on or off: the switch at its end, and a tap anywhere on
 *  the row flips it, as a SheetToggle's does. */
export function MenuSwitchRow({ tile, icon, label, line = true, value, onChange }: RowProps & {
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  const lineStyle = useRowLine(line);
  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onChange(!value);
      }}
      style={[styles.row, lineStyle]}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
    >
      {({ pressed }) => (
        <>
          <RowStart tile={tile} icon={icon} label={label} faded={pressed} />
          {/* It takes its own taps, so iOS's knob swells under the finger as
              on Settings; claiming them keeps the row's press from firing
              too, which would flip it straight back (SheetToggle's). Never
              faded with the row: on iOS 26 its knob is glass. */}
          <View onStartShouldSetResponder={() => true} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <AppSwitch
              value={value}
              onValueChange={next => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onChange(next);
              }}
            />
          </View>
        </>
      )}
    </Pressable>
  );
}

/** A setting with a value that opens a step of the sheet to change it (Rest
 *  Timer, Target Effort): its value and a chevron at its end. */
export function MenuValueRow({ tile, icon, label, line = true, value, onPress, accessibilityLabel }: RowProps & {
  value: string;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const lineStyle = useRowLine(line);
  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={[styles.row, lineStyle]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${label}, ${value}`}
    >
      {({ pressed }) => (
        <>
          <RowStart tile={tile} icon={icon} label={label} faded={pressed} />
          <View style={[styles.rowEnd, pressed && styles.pressed]}>
            <Text style={[styles.rowValue, { color: t.ts }]} numberOfLines={1}>{value}</Text>
            <Ionicons name="chevron-forward" size={16} color={t.ts} />
          </View>
        </>
      )}
    </Pressable>
  );
}


// ─── The builder's set numbers ───────────────────────────────────────────────

/** The hint's boxes: a box, a chevron, the room either side of a chevron, and
 *  one step after the first box, all of them together. */
const HINT_BOX = 24;
const HINT_CHEVRON = 12;
const HINT_GAP = 6;
const HINT_STEP = HINT_GAP + HINT_CHEVRON + HINT_GAP + HINT_BOX;
/** RevealWhen's own glide, so the D and the words move as one. */
const HINT_GLIDE = { duration: REVEAL_HEIGHT_MS, easing: Easing.out(Easing.cubic) };

/**
 * Under the builder menu's settings: a warm-up, a set to failure or a drop set
 * is a set's number tapped on the card, as many times as it takes, which puts
 * one anywhere (set 1, a drop set, set 2, a second drop set), the menu adding
 * none (user requests, 2026-12-23: "we need to make it clear users can click
 * the sets on the page", then "remove that ability to add warmup and drop sets
 * there and leave that message to filter through by tapping the set boxes").
 * Over the words, what each tap makes a set, in the card's own boxes: 1 → W →
 * F → D (utils/setMarks.ts badgeAfterTap), the D only where a drop set fits.
 * The words are the card's first-time tip's (app/new-program.tsx WarmupTip).
 *
 * Timed Hold switched on in the menu takes the D away (a hold has no drop
 * set), and switched off brings it back: the D narrows away or back, the boxes
 * before it sliding to the middle, and the words glide to their new height
 * (RevealWhen), alongside Target Effort's own glide, where they all jumped.
 */
export function SetTapHint({ drops }: { drops: boolean }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const drop = dropTextColor(isDark);
  const dropShown = useSharedValue(drops ? 1 : 0);
  useEffect(() => {
    dropShown.set(withTiming(drops ? 1 : 0, HINT_GLIDE));
  }, [drops, dropShown]);
  const dropStyle = useAnimatedStyle(() => {
    const shown = dropShown.get();
    return { width: shown * HINT_STEP, opacity: shown };
  });
  const box = (label: string, color: string, ring: string, failure = false) => (
    <View style={[styles.hintBox, { borderColor: ring }]}>
      <Text style={[styles.hintBoxText, { color }]}>{label}</Text>
      <FailureTag show={failure} on="badge" spoken={false} />
    </View>
  );
  const chevron = <Ionicons name="chevron-forward" size={HINT_CHEVRON} color={t.ts} />;
  return (
    <View style={styles.hint}>
      <View style={styles.hintBoxes} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {box("1", t.tp, t.sheetLine)}
        <View style={styles.hintStep}>{chevron}{box("W", WARMUP_ORANGE, WARMUP_ORANGE)}</View>
        <View style={styles.hintStep}>{chevron}{box("1", t.tp, t.sheetLine, true)}</View>
        <Reanimated.View style={[styles.hintDrop, dropStyle]}>
          <View style={styles.hintStep}>{chevron}{box("D", drop, drop)}</View>
        </Reanimated.View>
      </View>
      {/* One view round both, so the hint's gap is kept once. */}
      <View>
        <RevealWhen open={drops}>
          <Text style={[styles.hintText, { color: t.ts }]}>
            {"Tap a set's number on the card to switch it between a working set, a warm-up, a set to failure and a drop set."}
          </Text>
        </RevealWhen>
        <RevealWhen open={!drops}>
          <Text style={[styles.hintText, { color: t.ts }]}>
            {"Tap a set's number on the card to make it a warm-up. Tap it again for a set to failure, and once more for a working set."}
          </Text>
        </RevealWhen>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions:     { flexDirection: "row", paddingTop: 2, paddingBottom: 4 },
  action:      { flex: 1, alignItems: "center", gap: 7 },
  // Home's: 6pt round, 3pt down (components/QuickActionOrb.tsx).
  glow:        { width: ORB, height: ORB, borderRadius: ORB / 2, shadowOffset: { width: 0, height: 3 }, shadowRadius: 6 },
  actionLabel: { fontFamily: FontFamily.semibold, fontSize: 12 },
  pressed:     { opacity: 0.6 },
  row:         { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 6, paddingHorizontal: 4 },
  rowStart:    { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  rowLabel:    { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 16 },
  rowEnd:      { flexDirection: "row", alignItems: "center", gap: 4 },
  rowValue:    { fontFamily: FontFamily.semibold, fontSize: 15 },
  // Its words stretch across it (RevealWhen lays them out on their own, so a
  // view sized by what's in it would be 0 wide), the boxes in the middle.
  hint:        { gap: 8, paddingHorizontal: 8, paddingTop: 2 },
  hintBoxes:   { alignSelf: "center", flexDirection: "row", alignItems: "center" },
  // A box after the first: the room before it, its chevron and the box, at a
  // set width, so the D's narrows by exactly as much as it takes.
  hintStep:    { width: HINT_STEP, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: HINT_GAP },
  hintDrop:    { overflow: "hidden" },
  hintBox:     { width: HINT_BOX, height: HINT_BOX, borderRadius: 5, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  hintBoxText: { fontFamily: FontFamily.semibold, fontSize: 13 },
  hintText:    { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, textAlign: "center" },
});
