import { useState } from "react";
import { View, Text, StyleSheet, type LayoutChangeEvent } from "react-native";
import Reanimated, {
  useAnimatedStyle, interpolate, Extrapolation, type SharedValue,
} from "react-native-reanimated";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";

// One page of the onboarding deck: an animated visual (the mockup) above a
// headline + subtext. The visual parallaxes and the whole slide fades as it
// scrolls past, driven on the UI thread by the deck's shared scrollX.
//
// The visual keeps a clear gap above the words (user request, 2026-11-27: the
// program page's last card sat on its title), and on a phone too short for it
// (an iPhone SE) it's drawn smaller to fit, never over the words: the mockups
// are the app's own cards, at the app's own size, taller than the old ones.
interface FeatureSlideProps {
  width: number;
  index: number;
  scrollX: SharedValue<number>;
  title: string;
  subtitle: string;
  dark: boolean;
  /** Room left at the top for what the deck lays over its pages (Skip). */
  topInset: number;
  children: React.ReactNode;
}

/** The gap between the visual and the headline. */
const VISUAL_GAP = 24;

export default function FeatureSlide({
  width, index, scrollX, title, subtitle, dark, topInset, children,
}: FeatureSlideProps) {
  const t = dark ? APP_DARK : APP_LIGHT;
  // The room the visual has, and the height it wants: drawn smaller when it
  // wants more. Both from layout, so a phone's own size decides.
  const [room, setRoom] = useState(0);
  const [need, setNeed] = useState(0);
  const fit = room > 0 && need > room ? room / need : 1;

  const onRoom = (e: LayoutChangeEvent) => setRoom(e.nativeEvent.layout.height);
  const onNeed = (e: LayoutChangeEvent) => setNeed(e.nativeEvent.layout.height);

  const visualStyle = useAnimatedStyle(() => {
    const page = scrollX.value / width;
    const dist = index - page;
    return {
      opacity: interpolate(Math.abs(dist), [0, 1], [1, 0.2], Extrapolation.CLAMP),
      transform: [
        { translateX: dist * width * 0.16 },
        { scale: interpolate(Math.abs(dist), [0, 1], [1, 0.86], Extrapolation.CLAMP) },
      ],
    };
  });

  const textStyle = useAnimatedStyle(() => {
    const page = scrollX.value / width;
    const dist = index - page;
    return {
      opacity: interpolate(Math.abs(dist), [0, 0.7], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateY: Math.abs(dist) * 16 }],
    };
  });

  return (
    <View style={[styles.slide, { width, paddingTop: topInset }]}>
      <View style={styles.visual} onLayout={onRoom}>
        <Reanimated.View style={visualStyle}>
          <View style={{ transform: [{ scale: fit }] }} onLayout={onNeed}>{children}</View>
        </Reanimated.View>
      </View>
      <Reanimated.View style={[styles.textBlock, textStyle]}>
        <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: t.ts }]}>{subtitle}</Text>
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  slide:     { flex: 1, alignItems: "center" },
  // Not clipped: the parallax slides the visual past its page's edge mid-swipe.
  visual:    { flex: 1, alignSelf: "stretch", alignItems: "center", justifyContent: "center", marginBottom: VISUAL_GAP },
  textBlock: { paddingHorizontal: 32, alignItems: "center", minHeight: 150, marginBottom: 20 },
  title:     { fontFamily: FontFamily.bold, fontSize: 26, lineHeight: 32, textAlign: "center" },
  subtitle:  { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 12 },
});
