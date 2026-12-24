import { useState, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, Modal, Animated, Easing } from "react-native";
import { TouchableOpacity } from "./Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import SheetPill from "./SheetPill";
import SessionDurationLine from "./SessionDurationLine";
import { TimeRow, timeValFromDate, type TimeVal } from "./TimeWheelPicker";
import { APP_LIGHT, APP_DARK, FontFamily, ACCT, ON_FILL, accentTextColor } from "../constants/theme";
import { useSheetDrag } from "../hooks/useSheetDrag";
import { darkGlow } from "../constants/buttons";
import { SHEET_DIM, SHEET_TOP_ROW, SheetCloseButton, SheetGlass, sheetFootGap, sheetSurface } from "./SheetChrome";

// ─── TimeEditSheet ───────────────────────────────────────────────────────────────
// Shared bottom sheet for editing a workout's start/end time. Uses the same wheel
// picker as the journal "Workout Time" sheet (per-minute precision). Returns the
// chosen start/end as TimeVal; the caller maps those back to its own data model.
// Used by the workout-complete popup and the journal workout-detail editor.

export default function TimeEditSheet({
  visible, isDark, title, subtitle, confirmLabel = "Save", withCheck = false,
  startDate, endDate, onConfirm, onClose,
}: {
  visible: boolean;
  isDark: boolean;
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  withCheck?: boolean;
  startDate: Date;
  endDate: Date;
  onConfirm: (start: TimeVal, end: TimeVal) => void;
  onClose: () => void;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  // In state, not a ref's `.current`: read during render, a ref keeps the
  // React Compiler off the whole sheet (hooks/useSheetDrag.ts).
  const [slideY] = useState(() => new Animated.Value(600));
  const [backdropOpacity] = useState(() => new Animated.Value(0));
  const [start, setStart] = useState<TimeVal>(() => timeValFromDate(startDate));
  const [end, setEnd] = useState<TimeVal>(() => timeValFromDate(endDate));

  // Each opening starts from the times it's given, set as it opens rather
  // than in an effect after (which drew the last times for a frame first).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setStart(timeValFromDate(startDate));
      setEnd(timeValFromDate(endDate));
    }
  }

  useEffect(() => {
    if (visible) {
      slideY.setValue(600);
      backdropOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(slideY, { toValue: 0, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 320, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      ]).start();
    }
  }, [visible, slideY, backdropOpacity]);

  const animateClose = useCallback((cb: () => void) => {
    Animated.parallel([
      Animated.timing(slideY, { toValue: 600, duration: 220, useNativeDriver: true }),
      Animated.timing(backdropOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => { slideY.setValue(600); backdropOpacity.setValue(0); cb(); });
  }, [slideY, backdropOpacity]);

  // Held by its handle and dragged down, it closes (hooks/useSheetDrag.ts).
  const drag = useSheetDrag({ slideY, backdrop: backdropOpacity, onClose: () => animateClose(onClose) });

  // A line between rows on a sheet is the sheet's own (t.sheetLine): t.div
  // and hand-picked greys vanish on the glass.
  const divider = t.sheetLine;

  return (
    <Modal visible={visible} transparent presentationStyle="overFullScreen" statusBarTranslucent animationType="none" onRequestClose={() => animateClose(onClose)}>
      <View style={styles.backdrop}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.overlay, { opacity: backdropOpacity }]} />
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => animateClose(onClose)} />
        <Animated.View style={[styles.sheet, sheetSurface(t.bg), { paddingBottom: sheetFootGap(insets.bottom) + 16, transform: [{ translateY: slideY }] }]}>
          <SheetGlass />
          <View {...drag} style={styles.handleArea}>
            <View style={styles.handle} />
          </View>

          <View style={[styles.header, { borderBottomColor: divider }]}>
            {withCheck && (
              <View style={[styles.checkCircle, darkGlow(styles.checkCircle, isDark)]}>
                <Ionicons name="checkmark" size={20} color={ON_FILL} />
              </View>
            )}
            <Text style={[styles.title, { color: t.tp }]} numberOfLines={1}>{title}</Text>
            {/* Green words read in accentTextColor, held to contrast on a
                light sheet; ACCT itself is for marks. */}
            {subtitle ? <Text style={[styles.subtitle, { color: accentTextColor(isDark) }]}>{subtitle}</Text> : null}
          </View>

          <View style={[styles.body, { borderBottomColor: divider }]}>
            <TimeRow label="Start" val={start} isDark={isDark} minuteStep={1} onChange={setStart} />
            <View style={[styles.rowDivider, { backgroundColor: divider }]} />
            <TimeRow label="End" val={end} isDark={isDark} minuteStep={1} onChange={setEnd} />
          </View>

          <SessionDurationLine start={start} end={end} isDark={isDark} />

          <View style={styles.doneRow}>
            <SheetPill
              label={confirmLabel}
              variant="primary"
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); animateClose(() => onConfirm(start, end)); }}
            />
          </View>
          <SheetCloseButton onPress={() => animateClose(onClose)} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop:    { flex: 1, justifyContent: "flex-end" },
  // The dim and the grabber row with the X beside it: SheetChrome.
  overlay:     { backgroundColor: SHEET_DIM },
  sheet:       { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  handleArea:  { ...SHEET_TOP_ROW },
  handle:      { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(128,128,128,0.4)" },
  header:      { alignItems: "center", paddingHorizontal: 20, paddingBottom: 16, paddingTop: 2, borderBottomWidth: 1, gap: 4 },
  checkCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: ACCT, alignItems: "center", justifyContent: "center", marginBottom: 6, shadowColor: ACCT, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 8 },
  title:       { fontFamily: FontFamily.bold, fontSize: 20, maxWidth: "85%", textAlign: "center" },
  subtitle:    { fontFamily: FontFamily.semibold, fontSize: 14, letterSpacing: 0.5 },
  body:        { paddingHorizontal: 20, paddingVertical: 8, borderBottomWidth: 1 },
  rowDivider:  { height: 1, marginVertical: 4 },
  doneRow:     { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4 },
});
