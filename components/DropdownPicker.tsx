import { useState, useEffect, ReactNode } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Animated,
  Easing,
} from "react-native";
import { TouchableWithoutFeedback } from "./Touchables";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import GlassButton from "./GlassButton";
import SheetPill from "./SheetPill";
import { SHEET_DIM, SHEET_TOP_ROW, SheetCloseButton, SheetGlass, sheetFootGap, sheetSurface } from "./SheetChrome";
import { APP_DARK, APP_LIGHT, FontFamily } from "../constants/theme";
import { cardButton, PILL_H_CHIP, PILL_H_XS, PILL_SHADOW } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import { useSheetDrag } from "../hooks/useSheetDrag";

interface Option<T extends string> {
  key: T;
  /** Shown as the row label inside the bottom sheet. */
  label: string;
  /** Shown on the trigger button (falls back to `label` if omitted). */
  shortLabel?: string;
}

interface Props<T extends string> {
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  /** Title shown at the top of the sheet (e.g. "Time range"). */
  sheetTitle?: string;
  /**
   * When set, the trigger renders as an icon-only round button using this
   * Ionicons name (no current-value text). Used by the Strength card's compact
   * top-right toggle.
   */
  triggerIcon?: keyof typeof Ionicons.glyphMap;
  /**
   * "chip" (default) is the compact pill tucked into a card's header beside
   * its title. "bar" is the page-level pill (PILL_H_XS), for a control that
   * sits beside ProgramScopePicker (the Progress page's time range, next to
   * its program picker).
   */
  size?: "chip" | "bar";
  /** Ionicons name drawn before the current value on a text trigger. */
  leadingIcon?: keyof typeof Ionicons.glyphMap;
  /**
   * Optional leading icon for each sheet row. Takes the option key so the
   * caller can mirror whatever icon it shows elsewhere for that value (the
   * Strength card reuses its header's per-metric icons here).
   */
  renderOptionIcon?: (key: T) => ReactNode;
  /** Its sheet, opened from outside (the Progress page's filter dock draws
   *  the time range's button, components/progress/FilterDock.tsx). Left out,
   *  the button opens it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The button unseen, holding its place, for the dock to draw over
   *  (GlassButton's `ghost`). */
  ghost?: boolean;
}

/**
 * Trigger button + slide-up bottom sheet for picking one of N options.
 * Matches the visual / motion language of ProgramScopePicker.
 */
export default function DropdownPicker<T extends string>({
  value,
  options,
  onChange,
  sheetTitle = "Select",
  triggerIcon,
  size = "chip",
  leadingIcon,
  renderOptionIcon,
  open: openProp,
  onOpenChange,
  ghost = false,
}: Props<T>) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (next: boolean) => (onOpenChange ? onOpenChange(next) : setOwnOpen(next));
  const [mounted, setMounted] = useState(false);
  const [slideY] = useState(() => new Animated.Value(600));
  const [backdropOpacity] = useState(() => new Animated.Value(0));

  // Up as soon as it opens, set as it renders rather than in the effect
  // below; the slide-out takes it away.
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open) {
      slideY.setValue(600);
      backdropOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(slideY, {
          toValue: 0,
          duration: 380,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 320,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(slideY, {
          toValue: 600,
          duration: 260,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 220,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [open, mounted, slideY, backdropOpacity]);

  // Held by its top and dragged down, it closes the way a tap outside does.
  const drag = useSheetDrag({ slideY, backdrop: backdropOpacity, onClose: () => setOpen(false) });

  const current = options.find(o => o.key === value) ?? options[0];
  const bar = size === "bar";

  return (
    <>
      {/* The app's pill button (constants/buttons.ts), glass on iOS 26
          (components/GlassButton.tsx; user request, 2026-10-23). Below that,
          in a card's header it's the card's button (cardButton), and on the
          page the white control pill, as the buttons in its sheet (SheetPill)
          are. The icon-only trigger is that pill at equal width and height: a
          round button. */}
      <GlassButton
        pill={!triggerIcon}
        size={bar && !triggerIcon ? PILL_H_XS : PILL_H_CHIP}
        ghost={ghost}
        onPress={() => setOpen(true)}
        contentStyle={triggerIcon ? undefined : bar ? styles.btnBar : styles.btn}
        solidStyle={bar ? PILL_SHADOW : cardButton(t)}
        accessibilityLabel={`${sheetTitle}: ${current.label}. Tap to change.`}
      >
        {triggerIcon ? (
          <Ionicons name={triggerIcon} size={16} color={t.tp} />
        ) : bar ? (
          <DropdownBarFace label={current.shortLabel ?? current.label} leadingIcon={leadingIcon} />
        ) : (
          <>
            {leadingIcon ? <Ionicons name={leadingIcon} size={14} color={t.ts} /> : null}
            <Text style={[styles.btnText, { color: t.tp }]} numberOfLines={1}>
              {current.shortLabel ?? current.label}
            </Text>
            <Ionicons name="chevron-down" size={13} color={t.ts} />
          </>
        )}
      </GlassButton>

      <Modal visible={mounted} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1 }}>
          <TouchableWithoutFeedback onPress={() => setOpen(false)}>
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: SHEET_DIM, opacity: backdropOpacity },
              ]}
            />
          </TouchableWithoutFeedback>

          <View style={styles.sheetWrap} pointerEvents="box-none">
            <Animated.View
              style={[
                styles.sheet,
                sheetSurface(t.bg),
                {
                  paddingBottom: sheetFootGap(insets.bottom) + 16,
                  transform: [{ translateY: slideY }],
                },
              ]}
            >
              <SheetGlass />
              <View {...drag}>
                <View style={styles.handleWrap}>
                  <View style={styles.handle} />
                </View>
                <Text style={[styles.sheetTitle, { color: t.tp }]}>{sheetTitle}</Text>
              </View>

              <View style={styles.list}>
                {options.map(opt => {
                  const selected = opt.key === value;
                  return (
                    <SheetPill
                      key={opt.key}
                      label={opt.label}
                      selected={selected}
                      // The caller's own icon for this value (the Strength card's
                      // per-metric icons), in its own colours.
                      icon={renderOptionIcon ? () => renderOptionIcon(opt.key) : undefined}
                      onPress={() => {
                        setOpen(false);
                        if (opt.key !== value) onChange(opt.key);
                      }}
                      accessibilityState={{ selected }}
                    />
                  );
                })}
              </View>
              <SheetCloseButton onPress={() => setOpen(false)} />
            </Animated.View>
          </View>
        </View>
      </Modal>
    </>
  );
}

/**
 * What's on a "bar" button: its icon, the choice and the chevron. Its own, so
 * the filter dock (components/progress/FilterDock.tsx) draws the very same
 * face on the time range's big button, laid out with DROPDOWN_BAR_FACE inside
 * the pill's content (glassContentStyle).
 */
export function DropdownBarFace({ label, leadingIcon }: { label: string; leadingIcon?: keyof typeof Ionicons.glyphMap }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <>
      {leadingIcon ? <Ionicons name={leadingIcon} size={17} color={t.ts} /> : null}
      <Text style={[styles.btnTextBar, { color: t.tp }]} numberOfLines={1}>{label}</Text>
      <Ionicons name="chevron-down" size={15} color={t.ts} />
    </>
  );
}

const styles = StyleSheet.create({
  // What's on the trigger: "chip" is PILL_H_CHIP tall, "bar" PILL_H_XS.
  btn: {
    gap: 5,
    paddingHorizontal: 13,
  },
  btnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    letterSpacing: 0.2,
  },
  // ProgramScopePicker's pill (constants/buttons.ts's PILL_H_XS), so the two
  // sit level in one row. The text is a size down from the program name's 17:
  // the range is the secondary control and has to leave the name its width.
  btnBar: {
    gap: 7,
    paddingHorizontal: 16,
  },
  btnTextBar: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
  },

  sheetWrap: {
    ...StyleSheet.absoluteFill,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  // The grabber row, with the X beside it (SheetChrome).
  handleWrap: {
    ...SHEET_TOP_ROW,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(128,128,128,0.4)",
  },
  sheetTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    marginTop: 4,
    marginBottom: 16,
    marginLeft: 4,
  },
  list: {
    gap: 12,
  },
});

/** A bar button's face's place inside the pill: its padding and gap. */
export const DROPDOWN_BAR_FACE = styles.btnBar;
