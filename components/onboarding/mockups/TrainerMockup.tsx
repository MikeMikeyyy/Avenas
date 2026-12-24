import { useEffect } from "react";
import { View, Text, StyleSheet } from "react-native";
import Reanimated, {
  useSharedValue, useAnimatedStyle, withTiming, interpolate, Extrapolation, Easing,
  type SharedValue,
} from "react-native-reanimated";

import NeuCard from "../../NeuCard";
import Avatar from "../../Avatar";
import { GreenFill } from "../../GlassButton";
import HubTile from "../../trainer/HubTile";
import ChatIcon from "../../icons/ChatIcon";
import ProgramsIcon from "../../icons/ProgramsIcon";
import SendIcon from "../../icons/SendIcon";
import {
  ACCT, APP_DARK, APP_LIGHT, AWAITING_ORANGE, FontFamily, ON_FILL,
  compareBlue, compareBlueText, greenButton, replacedTextColor,
} from "../../../constants/theme";
import { cardButton, pill, pillGlow, PILL_H_SM } from "../../../constants/buttons";
import { useMockupWidth } from "./mockupWidth";

// The last welcome page: a gym user's Trainer tab as it is
// (components/trainer/MyPTHome.tsx): their trainer's card with Message and
// Send for Review, and its two tiles (the real HubTile), Programs with a new
// one and Sent for Review awaiting one. The page's words say you can be the
// trainer instead (user picks, 2026-11-27, option A of the Onboarding Redesign
// canvas's fifth-page row). When the page comes up the card rises in, then the
// tiles. Non-interactive; the trainer is an example, not anyone.

interface MockupProps {
  dark: boolean;
  active: boolean;
}

const NOOP = () => {};

/** Something rising into place from `at` of the page's progress. */
function useRise(progress: SharedValue<number>, at: number) {
  return useAnimatedStyle(() => {
    const c = interpolate(progress.get(), [at, at + 0.35], [0, 1], Extrapolation.CLAMP);
    return { opacity: c, transform: [{ translateY: (1 - c) * 14 }] };
  });
}

export default function TrainerMockup({ dark, active }: MockupProps) {
  const t = dark ? APP_DARK : APP_LIGHT;
  const w = useMockupWidth();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(active ? withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }) : 0);
  }, [active, progress]);

  const cardStyle = useRise(progress, 0);
  const programsStyle = useRise(progress, 0.3);
  const sentStyle = useRise(progress, 0.42);

  return (
    <View style={[styles.wrap, { width: w }]} pointerEvents="none">
      <Reanimated.View style={cardStyle}>
        <NeuCard dark={dark} radius={24}>
          <View style={styles.hero}>
            <Avatar initials="JM" size={64} colorKey="onboarding-trainer" textStyle={styles.heroInitials} />
            <Text style={[styles.heroLabel, { color: t.ts }]}>YOUR TRAINER</Text>
            <Text style={[styles.heroName, { color: t.tp }]}>Jordan Miles</Text>
            <View style={styles.presenceRow}>
              <View style={[styles.presenceDot, { backgroundColor: ACCT }]} />
              <Text style={[styles.presenceText, { color: t.ts }]}>Active now</Text>
            </View>
            <View style={styles.heroActions}>
              <View style={[styles.heroBtn, cardButton(t)]}>
                <ChatIcon size={17} color={t.tp} />
                <Text style={[styles.heroBtnText, { color: t.tp }]}>Message</Text>
              </View>
              <View style={[styles.heroBtn, pillGlow(greenButton(dark).glow, 0.4, dark)]}>
                <GreenFill radius={PILL_H_SM / 2} />
                <SendIcon size={16} color={ON_FILL} />
                <Text style={[styles.heroBtnText, { color: ON_FILL }]}>Send for Review</Text>
              </View>
            </View>
          </View>
        </NeuCard>
      </Reanimated.View>

      <View style={styles.tiles}>
        <Reanimated.View style={[styles.tile, programsStyle]}>
          <HubTile
            icon={<ProgramsIcon size={20} color={compareBlue(dark)} />}
            mark={compareBlue(dark)}
            title="Programs"
            meta="1 new program"
            metaColor={compareBlueText(dark)}
            onPress={NOOP}
            accessibilityLabel="Programs, 1 new program"
            flat
          />
        </Reanimated.View>
        <Reanimated.View style={[styles.tile, sentStyle]}>
          <HubTile
            icon={<SendIcon size={17} color={AWAITING_ORANGE} />}
            mark={AWAITING_ORANGE}
            title="Sent for Review"
            meta="1 awaiting review"
            metaColor={replacedTextColor(dark)}
            onPress={NOOP}
            accessibilityLabel="Sent for Review, 1 awaiting review"
            flat
          />
        </Reanimated.View>
      </View>
    </View>
  );
}

// MyPTHome's own card and tiles.
const styles = StyleSheet.create({
  wrap:         { gap: 12 },
  hero:         { alignItems: "center", paddingTop: 20, paddingHorizontal: 16, paddingBottom: 16 },
  heroInitials: { fontFamily: FontFamily.bold, fontSize: 21 },
  heroLabel:    { fontFamily: FontFamily.bold, fontSize: 11, letterSpacing: 0.8, marginTop: 10 },
  heroName:     { fontFamily: FontFamily.bold, fontSize: 20, lineHeight: 26, marginTop: 2 },
  presenceRow:  { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  presenceDot:  { width: 7, height: 7, borderRadius: 4 },
  presenceText: { fontFamily: FontFamily.semibold, fontSize: 12 },
  heroActions:  { alignSelf: "stretch", flexDirection: "row", gap: 10, marginTop: 16 },
  heroBtn:      { ...pill(PILL_H_SM), flex: 1, gap: 8 },
  heroBtnText:  { fontFamily: FontFamily.bold, fontSize: 14 },
  tiles:        { flexDirection: "row", gap: 12 },
  // A row of its own: HubTile's `flex: 1` is its share of a row's width (as it
  // sits in MyPTHome's row). In a column it shared out height instead, and with
  // no height to share each tile came out 0 high, unseen.
  tile:         { flex: 1, flexDirection: "row" },
});
