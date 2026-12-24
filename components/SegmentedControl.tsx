import { useEffect, useState } from "react";
import { View, Text, StyleSheet, LayoutChangeEvent, StyleProp, ViewStyle } from "react-native";
import { Pressable } from "./Touchables";
import Reanimated, { useSharedValue, useAnimatedStyle, withTiming, Easing, interpolate, Extrapolation, type SharedValue } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { APP_DARK, APP_LIGHT, BUBBLE_LIGHT, FontFamily } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { GLASS, GlassSurface } from "./GlassButton";

export type SegmentOption<K extends string> = { key: K; label: string };

interface Props<K extends string> {
  options: readonly SegmentOption<K>[];
  value: K;
  onChange: (k: K) => void;
  style?: StyleProp<ViewStyle>;
  /** Segments that can't be picked just now: dimmed, and a tap does nothing. */
  disabled?: readonly K[];
  /** What VoiceOver reads for a segment: "Show <label>" unless given (the
   *  Progress charts' metric). */
  segmentLabel?: (label: string) => string;
  /** The picked segment in Liquid Glass, sliding as the white one does: the
   *  Progress page's charts (user request, 2026-12-23) and the client page's
   *  Progress / Journal / Programs (2026-12-24). Never inside anything that
   *  fades. Below iOS 26 it's the white thumb. */
  glass?: boolean;
  /** The track's height, the thumb's going with it. Left out, a card's
   *  switch (TRACK_HEIGHT); a page's own is taller (the client page's). */
  height?: number;
}

// iOS-native segmented-control track: a translucent gray wash (reads correctly
// over both NEU_BG and NEU_BG_DARK cards — solid hexes would need a
// per-surface variant). The sliding thumb uses the shared bubble-pill colors.
const TRACK_LIGHT = "rgba(118, 118, 128, 0.12)";
// A touch quieter than APP_DARK.div (0.14), which is tuned for hairlines: this
// is a filled track sitting under a white thumb, so it wants less weight.
const TRACK_DARK = "rgba(255, 255, 255, 0.10)";

const TRACK_PAD = 3;
const TRACK_HEIGHT = 38;
const DIVIDER_HEIGHT = 16;

// A thin separator between adjacent segments, like a native iOS segmented
// control. `gap` is the boundary index (between segment gap and gap+1); it fades
// out whenever the sliding thumb sits on (or passes over) either adjacent
// segment, so a divider never shows next to the selected pill.
function SegDivider({ gap, animIdx, segW, top, color }: {
  gap: number; animIdx: SharedValue<number>; segW: number; top: number; color: string;
}) {
  const style = useAnimatedStyle(
    () => ({
      opacity: interpolate(
        animIdx.value,
        [gap - 0.15, gap, gap + 1, gap + 1.15],
        [1, 0, 0, 1],
        Extrapolation.CLAMP,
      ),
      transform: [{ translateX: (gap + 1) * segW }],
    }),
    [gap, segW],
  );
  return <Reanimated.View pointerEvents="none" style={[styles.divider, { top, backgroundColor: color }, style]} />;
}

/**
 * iOS-style segmented control: gray pill track, white (light) / lifted-navy
 * (dark) thumb that slides to the selected segment on the UI thread, with hairline
 * dividers between segments. Used below the Progress charts to switch the metric,
 * on each set in the exercise sheet (warm-up or working), and as the client
 * page's Progress / Journal / Programs.
 */
export default function SegmentedControl<K extends string>({ options, value, onChange, style, disabled, segmentLabel, glass = false, height = TRACK_HEIGHT }: Props<K>) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const onGlass = glass && GLASS;
  const [trackW, setTrackW] = useState(0);
  // The thumb fills the track but for its padding, round-ended at any height.
  const thumbH = height - TRACK_PAD * 2;

  const segW = trackW > 0 ? (trackW - TRACK_PAD * 2) / options.length : 0;
  const idx = Math.max(0, options.findIndex(o => o.key === value));

  // Animate the thumb by segment index; translateX = idx × segment width.
  const animIdx = useSharedValue(idx);
  useEffect(() => {
    animIdx.value = withTiming(idx, { duration: 220, easing: Easing.out(Easing.cubic) });
  }, [idx, animIdx]);

  const thumbStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: animIdx.value * segW }] }),
    [segW],
  );

  const onTrackLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - trackW) > 0.5) setTrackW(w);
  };

  return (
    <View
      onLayout={onTrackLayout}
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: isDark ? TRACK_DARK : TRACK_LIGHT }, style]}
      accessibilityRole="tablist"
    >
      {segW > 0 && options.slice(1).map((_, g) => (
        <SegDivider
          key={g}
          gap={g}
          animIdx={animIdx}
          segW={segW}
          top={(height - DIVIDER_HEIGHT) / 2}
          color={isDark ? "rgba(255,255,255,0.22)" : "rgba(60,60,67,0.29)"}
        />
      ))}
      {segW > 0 && onGlass ? (
        // Moved by a transform alone (never faded), the glass iOS's own: no
        // fill or shadow of ours under it.
        <Reanimated.View pointerEvents="none" style={[styles.thumbSlot, { width: segW, height: thumbH }, thumbStyle]}>
          <GlassSurface style={[styles.glassThumb, { borderRadius: thumbH / 2 }]}>{null}</GlassSurface>
        </Reanimated.View>
      ) : null}
      {segW > 0 && !onGlass && (
        <Reanimated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: segW,
              height: thumbH,
              borderRadius: thumbH / 2,
              // White thumb in both modes (dark mode sits on the t.div track),
              // matching the Settings unit toggle.
              backgroundColor: BUBBLE_LIGHT,
              shadowOpacity: isDark ? 0.3 : 0.12,
            },
            thumbStyle,
          ]}
        />
      )}
      {options.map(opt => {
        const active = opt.key === value;
        const off = !!disabled?.includes(opt.key);
        return (
          <Pressable
            key={opt.key}
            style={styles.segment}
            disabled={off}
            onPress={() => {
              if (active) return;
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onChange(opt.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active, disabled: off }}
            accessibilityLabel={segmentLabel ? segmentLabel(opt.label) : `Show ${opt.label}`}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                active
                  // Dark text on the white thumb (both modes); the page's ink
                  // on glass, which is dark in dark mode.
                  ? { color: onGlass ? t.tp : APP_LIGHT.tp, fontFamily: FontFamily.bold }
                  : { color: t.ts, fontFamily: FontFamily.semibold },
                off && styles.labelOff,
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // No overflow:"hidden" — the thumb's travel is bounded by the track's
  // padding, and clipping would flatten its soft drop shadow.
  // Its height and round ends, and the thumb's, are the `height` given.
  track: {
    flexDirection: "row",
    padding: TRACK_PAD,
  },
  thumb: {
    position: "absolute",
    top: TRACK_PAD,
    left: TRACK_PAD,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 3,
  },
  thumbSlot: {
    position: "absolute",
    top: TRACK_PAD,
    left: TRACK_PAD,
  },
  glassThumb: {
    flex: 1,
  },
  // Hairline separator, centered on a segment boundary (translateX positions it)
  // and vertically within the track (its `top`, from the height). Rendered
  // under the thumb so the pill covers any it passes over.
  divider: {
    position: "absolute",
    left: TRACK_PAD - 0.5,
    width: 1,
    height: DIVIDER_HEIGHT,
    borderRadius: 0.5,
  },
  segment: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 13,
  },
  labelOff: {
    opacity: 0.35,
  },
});
