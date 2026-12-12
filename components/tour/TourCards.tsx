// What the app tour's pop-up says: a step of it and the end of it, and a step's
// row along the foot (how far through, Back and Next). The glass they're on is
// components/tour/TourPane.tsx.

import { StyleSheet, Text, View } from "react-native";
import Reanimated, { FadeIn, ZoomIn } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";

import BounceButton from "../BounceButton";
import GlassButton from "../GlassButton";
import TourOrb from "./TourOrb";
import TourPicture from "./TourPicture";
import { TourPill } from "./TourPractice";
import { TOUR_CHAPTERS, TOUR_DONE, TOUR_DONE_TITLE, type TourAccount, type TourStepId } from "../../constants/appTour";
import { PILL_H_SM, PILL_SHADOW, haloGlow } from "../../constants/buttons";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL, TOUR_TICK, tourInk } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { tourStage, tourWords, type TourPractice } from "../../utils/appTour";

/** How far the words grow with the phone's text size. A pop-up that's too
 *  tall for the screen scrolls. */
const GROWS = 1.35;

/** A pop-up's sides, and a step's row along its foot: 44 tall, with as much
 *  room under it as there is over it. The room over it goes with what the step
 *  says, which is cut off at its own foot, so a button down there keeps its
 *  glow. */
const PAD = 17;
const FOOT = 16;
export const TOUR_FOOTER_H = PILL_H_SM + FOOT;

/** The words change as what there is to try is done. */
const WORDS_IN = FadeIn.duration(220);

// ─── A step ──────────────────────────────────────────────────────────────────

export function TourStep({ step, account, practice, setPractice, onPage, begun, cramped }: {
  step: TourStepId;
  account: TourAccount;
  practice: TourPractice;
  setPractice: (change: (was: TourPractice) => TourPractice) => void;
  /** What the step's about is there on the page, lit. */
  onPage: boolean;
  /** They've a program (a trainer, a client) already. */
  begun: boolean;
  /** A small phone. */
  cramped: boolean;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = tourInk(isDark);
  const chapter = TOUR_CHAPTERS[step];
  const stage = tourStage(step, practice);
  const { title, body, tip } = tourWords(step, account, stage);
  return (
    <View style={styles.step}>
      <View style={styles.head}>
        <TourOrb tone={chapter.tone} icon={chapter.icon} />
        <View style={styles.fills}>
          <Reanimated.Text key={stage} entering={WORDS_IN} style={[styles.title, { color: t.tp }]} accessibilityRole="header" maxFontSizeMultiplier={GROWS}>{title}</Reanimated.Text>
          <Text style={[styles.chapter, { color: t.ts }]} maxFontSizeMultiplier={GROWS}>{chapter.label}</Text>
        </View>
      </View>
      <Reanimated.Text key={stage} entering={WORDS_IN} style={[styles.body, { color: ink.body }]} maxFontSizeMultiplier={GROWS}>{body}</Reanimated.Text>
      <TourPicture step={step} practice={practice} setPractice={setPractice} onPage={onPage} begun={begun} cramped={cramped} />
      {tip ? (
        <View style={[styles.tip, { backgroundColor: ink.tip, borderColor: ink.tipEdge }]}>
          <Ionicons name="bulb" size={19} color={ink.bulb} />
          <Text style={[styles.tipText, { color: t.tp }]} maxFontSizeMultiplier={GROWS}>{tip}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Along a step's foot, on the glass itself: Back and Next are glass, the two
 *  alike (user request, 2026-12-11: "make the next button glass like the back
 *  button"), and glass is never in anything that fades. */
export function TourFooter({ index, count, onBack, onNext }: {
  index: number;
  count: number;
  /** None on the first step, with nothing before it. */
  onBack?: () => void;
  onNext: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = tourInk(isDark);
  const next = index === count - 1 ? "Finish" : "Next";
  return (
    <View style={styles.footer}>
      <View style={styles.segments} accessible accessibilityLabel={`Step ${index + 1} of ${count}`}>
        {Array.from({ length: count }, (_, i) => (
          <View
            key={i}
            style={[styles.segment, i <= index ? [styles.segmentOn, haloGlow(ACCT, 0.5, 3, isDark)] : { backgroundColor: ink.segment }]}
          />
        ))}
      </View>
      {onBack ? (
        <GlassButton onPress={onBack} size={PILL_H_SM} solidStyle={PILL_SHADOW} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={20} color={t.tp} />
        </GlassButton>
      ) : null}
      <GlassButton pill onPress={onNext} size={PILL_H_SM} contentStyle={styles.next} solidStyle={PILL_SHADOW} accessibilityLabel={next}>
        <Text style={[styles.nextText, { color: t.tp }]} maxFontSizeMultiplier={1.2}>{next}</Text>
      </GlassButton>
    </View>
  );
}

// ─── The end ─────────────────────────────────────────────────────────────────

export function TourDone({ account, begun, onGo, onDone }: {
  account: TourAccount;
  /** They've a program (a trainer, a client) already. */
  begun: boolean;
  onGo: (route?: "/programs" | "/connect") => void;
  onDone: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { first, again } = TOUR_DONE[account];
  const { body, go } = begun ? again : first;
  return (
    <View style={styles.end}>
      <Reanimated.View entering={ZoomIn.springify().damping(13).stiffness(190).delay(160)} style={[styles.tick, haloGlow(ACCT, 0.6, 15, isDark)]}>
        <LinearGradient colors={TOUR_TICK} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={styles.tickFill}>
          <Ionicons name="checkmark" size={46} color={ON_FILL} />
        </LinearGradient>
      </Reanimated.View>
      <Text style={[styles.endTitle, { color: t.tp }]} accessibilityRole="header" maxFontSizeMultiplier={GROWS}>{TOUR_DONE_TITLE}</Text>
      <Text style={[styles.endBody, { color: tourInk(isDark).body }]} maxFontSizeMultiplier={GROWS}>{body}</Text>
      <View style={styles.go}>
        <TourPill label={go} onPress={() => onGo(begun ? undefined : first.route)} />
      </View>
      {/* With somewhere to go there's a way not to; without, the one button
          is the way out. */}
      {begun ? <View style={styles.goAlone} /> : (
        <BounceButton style={styles.quietPlace} onPress={onDone} accessibilityRole="button" accessibilityLabel="Done">
          <View style={styles.quiet}>
            <Text style={[styles.quietText, { color: t.tp }]} maxFontSizeMultiplier={GROWS}>Done</Text>
          </View>
        </BounceButton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fills: { flex: 1, minWidth: 0 },

  // The words, the picture and what's under it, all as far apart.
  step: { paddingTop: PAD, paddingHorizontal: PAD, paddingBottom: FOOT, gap: 13 },
  // Clear of the X in the corner.
  head: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingRight: 44 },
  title: { fontFamily: FontFamily.bold, fontSize: 20, lineHeight: 24, letterSpacing: -0.2 },
  chapter: { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 17 },
  body: { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21 },
  tip: { flexDirection: "row", alignItems: "flex-start", gap: 9, borderRadius: 16, borderWidth: 1, paddingVertical: 10, paddingLeft: 11, paddingRight: 13 },
  tipText: { flex: 1, fontFamily: FontFamily.semibold, fontSize: 13.5, lineHeight: 19 },

  footer: { position: "absolute", left: PAD, right: PAD, bottom: FOOT, height: PILL_H_SM, flexDirection: "row", alignItems: "center", gap: 9 },
  segments: { flex: 1, flexDirection: "row", gap: 4, paddingRight: 8 },
  segment: { flex: 1, height: 6, borderRadius: 3 },
  segmentOn: { backgroundColor: ACCT },
  next: { paddingHorizontal: 24 },
  nextText: { fontFamily: FontFamily.bold, fontSize: 16 },

  end: { alignItems: "center", paddingTop: 30, paddingBottom: 10, paddingHorizontal: 18 },
  tick: { width: 76, height: 76, borderRadius: 38, backgroundColor: ACCT },
  tickFill: { width: 76, height: 76, borderRadius: 38, alignItems: "center", justifyContent: "center" },
  endTitle: { marginTop: 18, fontFamily: FontFamily.bold, fontSize: 25, lineHeight: 31, letterSpacing: -0.3, textAlign: "center" },
  endBody: { marginTop: 6, marginBottom: 20, marginHorizontal: 8, fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21, textAlign: "center" },
  go: { alignSelf: "stretch" },
  goAlone: { height: 8 },
  quietPlace: { marginTop: 5 },
  quiet: { minHeight: 44, justifyContent: "center", paddingHorizontal: 20 },
  quietText: { fontFamily: FontFamily.bold, fontSize: 15 },
});
