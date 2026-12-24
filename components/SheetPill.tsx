// One button in a bottom sheet: the app's pill (constants/buttons.ts) in the
// same four treatments the Trainer page's buttons use, so every sheet reads as
// one stack of buttons rather than a column of cards with a pill under it.
//
//   default  control surface + soft shadow (a choice: a day, "Edit", "Custom Workout");
//            `compact`, a list of them inside a card, the card's button
//            (cardButton: a pale fill and a hairline, since white on the white
//            card didn't show)
//   primary  the app's green button (the sheet's main action): GlassButton's
//            `brand`, the app icon's green and light blue behind glass
//   danger   red fill + centred halo (Delete)
//   cancel   the app's slate button, near-black in light mode and off-white in
//            dark, like Complete Workout (Cancel). It was a translucent grey
//            the sheet nearly swallowed (user decision, 2026-10-02).
//
// Off (nothing to confirm yet, or no signal), a pill's colour fades and its
// words don't, so they can still be read (constants/theme.ts, "A button that's
// off"): dark on light and white on dark, or grey on the default one.
//
// An on/off SETTING in a sheet is a SheetToggle (below), not one of these.

import type { ReactNode } from "react";
import { View, Text, StyleSheet, type StyleProp, type ViewStyle, type AccessibilityRole, type AccessibilityState } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import BounceButton from "./BounceButton";
import { APP_DARK, APP_LIGHT, ACCT, ACCT_DEEP, BTN_SLATE, BTN_SLATE_DARK, DANGER_BRIGHT, FontFamily, fillInk } from "../constants/theme";
import { cardButton, filledSurface, haloGlow, pill, PILL_H_SM, PILL_H_XS, PILL_SHADOW } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import AppSwitch from "./AppSwitch";
import GlassButton from "./GlassButton";

export type SheetPillVariant = "default" | "primary" | "danger" | "cancel";

interface Props {
  label: string;
  onPress?: () => void;
  variant?: SheetPillVariant;
  /** Drawn in the label's colour, so it follows the variant, `tint` and
   *  `selected` without the caller working that out. */
  icon?: (color: string) => ReactNode;
  /** A second line under the label (a program's days). Makes the pill taller. */
  sub?: string;
  /** The second line's colour, a warning's in dangerTextColor (the Workout
   *  tab's Choose a Program over a custom workout under way). Grey without it,
   *  or the label's own on a pill with a colour. */
  subTint?: string;
  /** Label + icon colour on a default pill (Mark Complete in accent, etc.). */
  tint?: string;
  /** The current choice: accent label, accent ring and a tick right after the
   *  label, on its line (never centred against `sub` as well). */
  selected?: boolean;
  /** Off (a confirm with nothing to confirm yet): faded, its words still to be
   *  read, and it takes no taps. */
  disabled?: boolean;
  /** The action needs the server: dims while offline, and a tap says so
   *  (BounceButton's). */
  needsConnection?: boolean;
  /** Shorter pill, smaller label: a list of them inside a card (the Progress
   *  page's exercises) rather than a sheet's stack of actions, drawn as the
   *  card's button (cardButton) when it's a default one. */
  compact?: boolean;
  /** Three to a row on a sheet (the exercise menu's Warm-up, Set and Drop
   *  Set; user pick A, 2026-12-23): the sheet's own button, 40 tall, its
   *  words smaller and little room round them, so none is cut short (on a
   *  375pt phone under glass, Warm-up came a point short of its room: its
   *  words shrink a little before they would be). */
  small?: boolean;
  /** Drawn after the label, e.g. the Progress page's "Swapped out" tag. */
  badge?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** A pill that picks in place, tapped several in a row (a week ticked): a
   *  run of them all land (one tap at a time, utils/tapGate.ts). Never on one
   *  that moves on, closes or asks, or whose tap moves what's under the
   *  finger (an add that makes the list longer). */
  repeat?: boolean;
  /** Defaults to the label (plus `sub`). */
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
}

export default function SheetPill({
  label, onPress, variant = "default", icon, sub, subTint, tint, selected, disabled, needsConnection, compact, small, badge, style, repeat,
  accessibilityLabel, accessibilityRole = "button", accessibilityState,
}: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const words = (color: string) => (
    <View style={s.label}>
      {/* The icon, badge and tick ride on the label's own line, the line
          under it centred beneath. Beside the whole column, a pill with a
          `sub` had its tick centred between the two lines, past the end of
          the longer one (user request, 2026-10-23: the Progress page's
          program picker), and its icon floating between them, pushed out
          by a longer line under it (user request, 2026-11-21: Save
          Workout's bookmark, Choose a Program's). Without a `sub` it's the
          same pill as before: icon, gap, label. */}
      <View style={[s.line, small ? s.smallLine : null]}>
        {icon?.(color)}
        <Text style={[s.text, s.lineText, compact || small ? s.compactText : null, { color }]} numberOfLines={1} adjustsFontSizeToFit={small} minimumFontScale={0.85}>{label}</Text>
        {badge}
        {selected ? <Ionicons name="checkmark-circle" size={compact ? 16 : 18} color={ACCT} /> : null}
      </View>
      {sub ? <Text style={[s.sub, { color: subTint ?? (variant === "default" ? t.ts : color) }]} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );

  if (variant === "primary") {
    return (
      <GlassButton
        brand
        pill
        grow
        size={sub ? TALL_H : compact ? PILL_H_XS : PILL_H_SM}
        onPress={() => onPress?.()}
        disabled={disabled}
        needsConnection={needsConnection}
        repeat={repeat}
        style={style}
        contentStyle={compact ? s.compactFace : s.face}
        accessibilityLabel={accessibilityLabel ?? (sub ? `${label}, ${sub}` : label)}
        accessibilityRole={accessibilityRole}
        accessibilityState={accessibilityState}
      >
        {words}
      </GlassButton>
    );
  }

  // The colour it's filled with and what goes with it, a shadow or a card
  // button's hairline. The primary's are GlassButton's own.
  const plain = variant === "default";
  const fill = variant === "danger" ? DANGER_BRIGHT : variant === "cancel" ? (isDark ? BTN_SLATE_DARK : BTN_SLATE) : compact ? t.cardCtrl : t.ctrl;
  const cast = variant === "danger" ? haloGlow(DANGER_BRIGHT, 0.5, 6, isDark) : plain && compact ? cardButton(t) : PILL_SHADOW;

  return (
    <BounceButton
      style={style}
      needsConnection={needsConnection}
      repeat={repeat}
      onPress={disabled ? undefined : onPress}
      accessibilityLabel={accessibilityLabel ?? (sub ? `${label}, ${sub}` : label)}
      accessibilityRole={accessibilityRole}
      accessibilityState={disabled ? { ...accessibilityState, disabled: true } : accessibilityState}
    >
      {blocked => {
        const off = blocked || !!disabled;
        return (
          <View style={[s.pill, filledSurface(fill, cast, off), compact ? s.compact : null, small ? s.small : null, sub ? s.tall : null, selected ? s.selected : null]}>
            {words(!plain ? fillInk(fill, isDark, off) : off ? t.ts : selected ? ACCT : (tint ?? t.tp))}
          </View>
        );
      }}
    </BounceButton>
  );
}

/**
 * An on/off setting inside a sheet (the Workout tab's Focus Mode).
 *
 * Not a plain SheetPill: a setting isn't an action, and drawn as one it passed
 * for another button beside Change Workout Day. It carries an OUTLINE (grey off,
 * accent on) and a tinted fill when on, with icon, label and switch centred as
 * one group like the pills around it. The whole pill is the toggle.
 *
 * Light mode is what shaped it. The pill keeps the solid control fill and shadow
 * when off (an outline alone on the pale sheet was fainter than the white
 * buttons it sat under). The switch is the Settings page's (AppSwitch): iOS's
 * own at full size, off track SWITCH_TRACK_LIGHT in light mode, and live, so
 * touching it gets the same glass knob.
 */
export function SheetToggle({ label, icon, value, onChange, outline = true }: {
  label: string;
  icon?: (color: string) => ReactNode;
  value: boolean;
  onChange: (next: boolean) => void;
  /** The grey / accent ring. Without it, off, it's a sheet button with a
   *  switch in it: the exercise sheet's Timed Hold, among plain pills, where
   *  the ring read as too thick (user request, 2026-10-29). */
  outline?: boolean;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  // ACCT washes out as text on the light sheet; ACCT_DEEP is its light-mode ink.
  const color = value ? (isDark ? ACCT : ACCT_DEEP) : t.tp;

  return (
    <BounceButton
      onPress={() => onChange(!value)}
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
    >
      <View style={[
        s.pill, s.toggle,
        outline ? s.outline : null,
        value
          ? { backgroundColor: `${ACCT}24`, borderColor: ACCT }
          : { backgroundColor: t.ctrl, borderColor: t.ts, ...PILL_SHADOW },
      ]}>
        {icon?.(color)}
        <Text style={[s.text, { color }]} numberOfLines={1}>{label}</Text>
        {/* Exactly the Settings page's switch, colours and all, and it takes
            its OWN taps: iOS's glassy knob only appears while the switch
            itself is touched or dragged, so as display-only (the pill toggling
            it) it just slid, unlike Settings. Claiming the responder here keeps
            the pill's press from also firing, which would flip it straight
            back. A tap anywhere else on the pill still toggles it. */}
        <View
          onStartShouldSetResponder={() => true}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <AppSwitch
            value={value}
            onValueChange={next => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onChange(next);
            }}
          />
        </View>
      </View>
    </BounceButton>
  );
}

/** With a second line. */
const TALL_H = 56;

const s = StyleSheet.create({
  pill:         { ...pill(PILL_H_SM), gap: 8, paddingHorizontal: 20 },
  face:         { gap: 8, paddingHorizontal: 20 },
  compactFace:  { gap: 8, paddingHorizontal: 16 },
  tall:         { minHeight: TALL_H, paddingVertical: 8 },
  compact:      { minHeight: PILL_H_XS, paddingHorizontal: 16 },
  compactText:  { fontSize: 14 },
  small:        { minHeight: PILL_H_XS, paddingHorizontal: 6 },
  smallLine:    { gap: 4 },
  selected:     { borderWidth: 1.5, borderColor: ACCT },
  label:        { flexShrink: 1, alignItems: "center" },
  // The pill's own gap, so a pill without a `sub` looks just as it did.
  line:         { flexDirection: "row", alignItems: "center", gap: 8 },
  lineText:     { flexShrink: 1 },
  text:      { fontFamily: FontFamily.bold, fontSize: 16, letterSpacing: 0.2 },
  sub:          { fontFamily: FontFamily.regular, fontSize: 12, marginTop: 2 },
  toggle:       { gap: 10 },
  outline:      { borderWidth: 1.5 },
});
