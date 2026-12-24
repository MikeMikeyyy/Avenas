// components/story/ShareToGroupSheet.tsx
//
// Share to Group, from a finished workout's story (components/
// WorkoutSummarySheet.tsx; 0079): the groups the account is in, each ticked
// to share to, and Share (user request, 2026-12-10: "dont show a what they'll
// see ... just let us select the group"). One group is ticked already; with
// several, none is.
//
// A sheet over the story drawn in the summary's own Modal, never a Modal of
// its own (one RN Modal at a time): the glass sheet and its X, dim and drag
// every pop-up has (components/SheetChrome.tsx, hooks/useSheetDrag.ts), as
// SimpleSheet draws them. It slides away before it's let go; shared, the
// summary goes with it, as long as it takes (SHARE_SHEET_OUT_MS).

import { useCallback, useEffect, useState } from "react";
import { Animated, Easing, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { TouchableOpacity } from "../Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import GlassButton from "../GlassButton";
import SheetPill from "../SheetPill";
import GroupAvatar from "../trainer/GroupAvatar";
import PersonRow, { PERSON_AVATAR, Tick } from "../trainer/PersonRow";
import { SHEET_DIM, SHEET_TOP_GAP, SHEET_TOP_ROW, SheetCloseButton, SheetGlass, sheetFootGap, sheetSurface } from "../SheetChrome";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { PILL_H_SM } from "../../constants/buttons";
import { CARD_META } from "../../constants/cards";
import { useTheme } from "../../contexts/ThemeContext";
import { useSheetDrag } from "../../hooks/useSheetDrag";
import type { Group } from "../../constants/groups";

/** How long it takes to slide away (glass never fades: it moves). */
export const SHARE_SHEET_OUT_MS = 220;

export default function ShareToGroupSheet({ visible, groups, sharing, onShare, onClose }: {
  visible: boolean;
  groups: Group[];
  /** Sharing now: Share waits. */
  sharing: boolean;
  onShare: (picked: Group[]) => void;
  onClose: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const [slideY] = useState(() => new Animated.Value(screenH));
  const [dim] = useState(() => new Animated.Value(0));

  // Drawn while open and while it slides away, read off `visible` on every
  // render, never only as it opens: set just then, a setDrawn(false) React still
  // had waiting was played after it and took the sheet away with the summary
  // still holding it open, so Share to Group did nothing from then on (user
  // report, 2026-12-16).
  const [drawn, setDrawn] = useState(visible);
  if (visible && !drawn) setDrawn(true);
  // Ticks start afresh each time.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setPicked(new Set(groups.length === 1 ? [groups[0].id] : []));
  }

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(slideY, { toValue: 0, duration: 340, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(dim, { toValue: 1, duration: 280, useNativeDriver: true }),
      ]).start();
    } else if (drawn) {
      // Never as it mounts shut: there's nothing to slide away.
      Animated.parallel([
        Animated.timing(slideY, { toValue: screenH, duration: SHARE_SHEET_OUT_MS, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(dim, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start(({ finished }) => {
        // Opened again on its way out, it stays.
        if (finished) setDrawn(false);
      });
    }
  }, [visible, drawn, screenH, slideY, dim]);

  const close = useCallback(() => onClose(), [onClose]);
  const drag = useSheetDrag({ slideY, backdrop: dim, onClose: close });

  if (!drawn) return null;

  const chosen = groups.filter(g => picked.has(g.id));
  const label = chosen.length === 0 ? "Share" : chosen.length === 1 ? `Share to ${chosen[0].name}` : `Share to ${chosen.length} groups`;
  const canShare = chosen.length > 0 && !sharing;
  const toggle = (id: string) => setPicked(p => {
    const next = new Set(p);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? "auto" : "none"}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim, { opacity: dim }]} />
      <View style={styles.column}>
        <TouchableOpacity style={{ flex: 1, minHeight: insets.top + SHEET_TOP_GAP }} activeOpacity={1} onPress={close} accessibilityLabel="Close" />
        <Animated.View style={[styles.sheet, sheetSurface(t.bg), { paddingBottom: sheetFootGap(insets.bottom) + 12, transform: [{ translateY: slideY }] }]}>
          <SheetGlass />
          <View {...drag}>
            <View style={SHEET_TOP_ROW}><View style={styles.handle} /></View>
          </View>
          <Text style={[styles.title, { color: t.tp }]}>Share to Group</Text>
          <ScrollView style={styles.body} alwaysBounceVertical={false}>
            <View style={styles.list}>
              {groups.map((g, i) => {
                const on = picked.has(g.id);
                const count = `${g.memberCount} ${g.memberCount === 1 ? "member" : "members"}`;
                return (
                  <PersonRow repeat
                    key={g.id}
                    person={{ id: g.id, name: g.name }}
                    leading={<GroupAvatar uri={g.photoUri} size={PERSON_AVATAR} isDark={isDark} colorKey={g.id} />}
                    leadingGlass
                    first={i === 0}
                    onSheet
                    tags={[]}
                    below={<Text style={[styles.meta, { color: t.ts }]}>{count}</Text>}
                    end={<Tick on={on} tone="add" />}
                    onPress={() => toggle(g.id)}
                    accessibilityLabel={`${on ? "Deselect" : "Select"} ${g.name}, ${count}`}
                    accessibilityState={{ checked: on }}
                  />
                );
              })}
            </View>
          </ScrollView>
          <View style={styles.actions}>
            <GlassButton
              brand
              pill
              grow
              size={PILL_H_SM}
              contentStyle={styles.shareContent}
              onPress={() => onShare(chosen)}
              disabled={!canShare}
              needsConnection
              accessibilityLabel={label}
            >
              {ink => <Text style={[styles.shareText, { color: ink }]}>{label}</Text>}
            </GlassButton>
            <SheetPill label="Cancel" variant="cancel" onPress={close} style={{ marginTop: 8 }} />
          </View>
          <SheetCloseButton onPress={close} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: SHEET_DIM },
  column: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, flexShrink: 1 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(128,128,128,0.4)" },
  title: { fontFamily: FontFamily.bold, fontSize: 20, paddingHorizontal: 24, paddingBottom: 10 },
  body: { flexGrow: 0 },
  // The rows straight on the sheet, 12pt in, their words 24pt in with the title.
  list: { paddingHorizontal: 12, paddingBottom: 4 },
  meta: { ...CARD_META },
  actions: { paddingHorizontal: 20, paddingTop: 12 },
  // A group's name wraps on it rather than being cut short.
  shareContent: { paddingVertical: 10 },
  shareText: { fontFamily: FontFamily.bold, fontSize: 15, textAlign: "center", flexShrink: 1 },
});
