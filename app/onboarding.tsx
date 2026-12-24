import { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, useWindowDimensions, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import { TouchableOpacity } from "../components/Touchables";
import Animated, { useSharedValue, useAnimatedScrollHandler, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { useTheme } from "../contexts/ThemeContext";
import { APP_DARK, APP_LIGHT, BTN_SLATE, BTN_SLATE_DARK, FontFamily, ON_FILL, accentTextColor } from "../constants/theme";
import { pill, PILL_H, PILL_SHADOW } from "../constants/buttons";
import { WELCOME, FEATURE_SLIDES, type FeatureSlideId } from "../constants/onboarding";
import BounceButton from "../components/BounceButton";
import GlassButton from "../components/GlassButton";
import { BACK_LEFT, BACK_SIZE, BACK_TOP } from "../components/BackButton";
import FeatureSlide from "../components/onboarding/FeatureSlide";
import PagerDots from "../components/onboarding/PagerDots";
import WelcomeMockup from "../components/onboarding/mockups/WelcomeMockup";
import WorkoutMockup from "../components/onboarding/mockups/WorkoutMockup";
import ProgramMockup from "../components/onboarding/mockups/ProgramMockup";
import ProgressMockup from "../components/onboarding/mockups/ProgressMockup";
import TrainerMockup from "../components/onboarding/mockups/TrainerMockup";

// The first-launch deck: the welcome page, then four of what the app does,
// drawn as the app draws them (user picks, 2026-11-27, the Onboarding Redesign
// canvas). Skip, over them all, goes straight to sign-up. The page is plain:
// Home's glow lay behind it for a day, and its green in the top left was
// unwanted (user request, 2026-11-27).

function renderMockup(id: FeatureSlideId, dark: boolean, active: boolean) {
  switch (id) {
    case "workout":  return <WorkoutMockup dark={dark} active={active} />;
    case "program":  return <ProgramMockup dark={dark} active={active} />;
    case "progress": return <ProgressMockup dark={dark} active={active} />;
    case "trainer":  return <TrainerMockup dark={dark} active={active} />;
  }
}

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  // The slate CTA: grey slate on light, off-white on dark (Home's Start
  // Workout button is the grey slate in both).
  const btnBg = isDark ? BTN_SLATE_DARK : BTN_SLATE;
  const btnContent = isDark ? APP_DARK.bg : ON_FILL;
  const btnShadow = isDark ? "rgba(0,0,0,0.2)" : "rgba(0,0,0,0.45)";

  const { width } = useWindowDimensions();
  const scrollX = useSharedValue(0);
  const scrollRef = useRef<Animated.ScrollView>(null);
  const [page, setPage] = useState(0);

  const totalPages = 1 + FEATURE_SLIDES.length;
  const isLast = page === totalPages - 1;
  // Each page's room at the top, below Skip.
  const topInset = insets.top + BACK_TOP + BACK_SIZE;

  // The CTA label only swaps after the page fully settles (page is committed in
  // onMomentumScrollEnd), so fade the new label in to keep that change smooth.
  const labelOpacity = useSharedValue(1);
  useEffect(() => {
    labelOpacity.set(0);
    labelOpacity.set(withTiming(1, { duration: 240 }));
  }, [isLast, labelOpacity]);
  const labelStyle = useAnimatedStyle(() => ({ opacity: labelOpacity.get() }));

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => { scrollX.set(e.contentOffset.x); },
  });

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== page) {
      setPage(next);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const onPrimary = () => {
    if (!isLast) {
      const next = page + 1;
      setPage(next);
      scrollRef.current?.scrollTo({ x: next * width, animated: true });
    } else {
      router.navigate("/signup");
    }
  };

  const onSkip = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.navigate("/signup");
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onScroll={scrollHandler}
        onMomentumScrollEnd={onMomentumEnd}
        scrollEventThrottle={16}
        style={styles.scroll}
      >
        <FeatureSlide
          width={width}
          index={0}
          scrollX={scrollX}
          title={WELCOME.title}
          subtitle={WELCOME.subtitle}
          dark={isDark}
          topInset={topInset}
        >
          <WelcomeMockup dark={isDark} active={page === 0} />
        </FeatureSlide>

        {FEATURE_SLIDES.map((s, i) => (
          <FeatureSlide
            key={s.id}
            width={width}
            index={i + 1}
            scrollX={scrollX}
            title={s.title}
            subtitle={s.subtitle}
            dark={isDark}
            topInset={topInset}
          >
            {renderMockup(s.id, isDark, page === i + 1)}
          </FeatureSlide>
        ))}
      </Animated.ScrollView>

      <GlassButton
        pill
        size={BACK_SIZE}
        onPress={onSkip}
        style={[styles.skip, { top: insets.top + BACK_TOP }]}
        contentStyle={styles.skipContent}
        solidStyle={PILL_SHADOW}
        accessibilityLabel="Skip to sign up"
      >
        <Text style={[styles.skipText, { color: t.tp }]}>Skip</Text>
      </GlassButton>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 20 }]}>
        <PagerDots count={totalPages} width={width} scrollX={scrollX} dark={isDark} />

        <BounceButton
          onPress={onPrimary}
          accessibilityRole="button"
          accessibilityLabel={isLast ? "Get started" : "Next"}
        >
          <View style={[styles.ctaWrap, { backgroundColor: btnBg, shadowColor: btnShadow }]}>
            <View style={[styles.cta, { backgroundColor: btnBg }]}>
              <Animated.Text style={[styles.ctaText, { color: btnContent }, labelStyle]}>{isLast ? "Get Started" : "Next"}</Animated.Text>
            </View>
          </View>
        </BounceButton>

        <TouchableOpacity onPress={() => router.navigate("/login")} accessibilityRole="button" accessibilityLabel="Log in">
          <Text style={[styles.loginText, { color: t.ts }]}>
            Already have an account? <Text style={{ color: accentTextColor(isDark), fontFamily: FontFamily.bold }}>Log in</Text>
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root:        { flex: 1 },
  scroll:      { flex: 1 },
  skip:        { position: "absolute", right: BACK_LEFT },
  skipContent: { paddingHorizontal: 16 },
  skipText:    { fontFamily: FontFamily.semibold, fontSize: 15 },
  footer:      { paddingHorizontal: 28, paddingTop: 8, gap: 24 },
  ctaWrap:     { borderRadius: 28, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 0.5, shadowRadius: 8 },
  cta:         { ...pill(PILL_H) },
  ctaText:     { fontFamily: FontFamily.bold, fontSize: 17, letterSpacing: 0.3 },
  loginText:   { fontFamily: FontFamily.semibold, fontSize: 14, textAlign: "center" },
});
