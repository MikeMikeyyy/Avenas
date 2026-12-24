import { useState } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { TouchableOpacity } from "../components/Touchables";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scrollEndPadding } from "../constants/floatingBars";
import { useFloatingBarsReach } from "../hooks/useFloatingBars";
import { Ionicons } from "@expo/vector-icons";
import Reanimated from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import NeuCard from "../components/NeuCard";
import ExpandReveal, { useReveal, useRevealChevron } from "../components/ExpandReveal";
import { useTheme } from "../contexts/ThemeContext";
import { APP_LIGHT, APP_DARK, FontFamily } from "../constants/theme";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";
import { HELP_FAQ_SECTIONS } from "../constants/helpFaq";

type ThemeColors = { bg: string; tp: string; ts: string; icon: string; div: string };

const TP = APP_LIGHT.tp;


// Open and close is components/ExpandReveal.tsx, shared with the achievement
// cards on Home: height over 280ms with a 200ms fade, on the UI thread, and a
// second tap reverses from wherever it got to.
//
// How much closer an open answer sits to its question than the row's padding.
const ANSWER_PULL = 6;

function FAQItem({ q, a, isFirst, t, divider }: { q: string; a: string; isFirst: boolean; t: ThemeColors; divider: string }) {
  const [open, setOpen] = useState(false);
  const reveal = useReveal();
  const chevronStyle = useRevealChevron(reveal.progress);

  const toggle = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = !open;
    setOpen(next);
    reveal.setOpen(next);
  };

  return (
    <View>
      {!isFirst && <View style={[styles.divider, { backgroundColor: divider }]} />}
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={toggle}
        style={styles.row}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={[styles.question, { color: t.tp }]}>{q}</Text>
        <Reanimated.View style={chevronStyle}>
          <Ionicons name="chevron-down" size={18} color={t.ts} />
        </Reanimated.View>
      </TouchableOpacity>
      <ExpandReveal
        progress={reveal.progress}
        fade={reveal.fade}
        open={open}
        pullTop={ANSWER_PULL}
        contentStyle={styles.answerWrap}
      >
        <Text style={[styles.answer, { color: t.tp }]}>{a}</Text>
      </ExpandReveal>
    </View>
  );
}

export default function HelpFaqScreen() {
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <BackButton />

      <View pointerEvents="none" style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}>
        <MaskedView style={StyleSheet.absoluteFill} maskElement={
          <LinearGradient
            colors={["black", "rgba(0, 0, 0, 0.8)", "rgba(0, 0, 0, 0.65)", "rgba(0, 0, 0, 0.5)", "rgba(0, 0, 0, 0.4)", "rgba(0, 0, 0, 0.3)", "rgba(0, 0, 0, 0.25)", "rgba(0, 0, 0, 0.1)", "transparent"]}
            locations={[0, 0.5, 0.6, 0.7, 0.75, 0.85, 0.9, 0.95, 1]}
            style={StyleSheet.absoluteFill}
          />
        }>
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>

      {/* A plain ScrollView, not Reanimated's: on Fabric a Reanimated-owned
          scroller doesn't reflow for children growing on the UI thread. */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 40, barsReach) }]}
      >
        <View style={styles.header}>
          <View style={{ width: 40 }} />
          <Text style={[styles.title, { color: t.tp }]}>Help & FAQ</Text>
          <View style={{ width: 40 }} />
        </View>

        <Text style={[styles.subtitle, { color: t.ts }]}>Answers to common questions</Text>

        {HELP_FAQ_SECTIONS.map(section => (
          <View key={section.title}>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>{section.title}</Text>
            <NeuCard dark={isDark} style={styles.card}>
              {section.items.map((item, i) => (
                <FAQItem key={item.q} q={item.q} a={item.a} isFirst={i === 0} t={t} divider={t.div} />
              ))}
            </NeuCard>
          </View>
        ))}

        <Text style={[styles.footer, { color: t.ts }]}>
          Still need help? Use Report a Bug or Request a Feature in Settings to get in touch.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root:         { flex: 1 },
  topGradient:  { position: "absolute", left: 0, right: 0, zIndex: 5 },
  scroll:       { paddingHorizontal: 20 },
  header:       { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, height: BACK_SIZE },
  title:        { fontFamily: FontFamily.bold, fontSize: 18, color: TP },
  subtitle:     { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", marginBottom: 20 },
  // Same section label as Settings, so the two pages read as one family.
  sectionLabel: { fontFamily: FontFamily.semibold, fontSize: 13, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10, marginLeft: 4 },
  card:         { borderRadius: 18, marginBottom: 24 },
  row:          { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingVertical: 18, gap: 12 },
  question:     { fontFamily: FontFamily.semibold, fontSize: 15, flex: 1 },
  answerWrap:   { paddingHorizontal: 18, paddingBottom: 18 },
  answer:       { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 21 },
  divider:      { height: 1, marginHorizontal: 16 },
  footer:       { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", marginTop: 0, marginBottom: 16, paddingHorizontal: 24, lineHeight: 19 },
});
