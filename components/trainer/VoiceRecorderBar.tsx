// components/trainer/VoiceRecorderBar.tsx
//
// A voice message being made, in the composer's place (user picks,
// 2026-12-03: tap the mic to start, tap stop, listen back, then Send or
// Delete; a minute at most). hooks/useVoiceRecorder.ts runs it.
//
//   recording   ✕ to throw it away | a red dot swelling with your voice,
//               "Recording" and the time | stop
//   review      Delete (red) | play/pause, how far through, the time | send
//
// The middle is the text box's own faded field, so the row reads as the
// composer it stands in for; send is the composer's send.

import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";

import BounceButton from "../BounceButton";
import SendIcon from "../icons/SendIcon";
import { APP_DARK, APP_LIGHT, DANGER_BRIGHT, FontFamily, ON_FILL } from "../../constants/theme";
import { pillGlow, PILL_RADIUS } from "../../constants/buttons";
import { sentGradient, type ChatTone } from "../../constants/chat";
import { useTheme } from "../../contexts/ThemeContext";
import { DRAFT_VOICE_KEY, type VoiceRecorder } from "../../hooks/useVoiceRecorder";
import { useVoicePlayback } from "../../hooks/useVoicePlayback";
import { toggleVoice } from "../../lib/voicePlayback";
import { durationLabel, VOICE_MAX_SECONDS } from "../../utils/chatMedia";

export default function VoiceRecorderBar({ recorder, size, tone, onSend, sendLabel = "Send voice message" }: {
  recorder: VoiceRecorder;
  /** The composer's field height: its buttons are circles of it. */
  size: number;
  tone: ChatTone;
  onSend: () => void;
  sendLabel?: string;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const grad = sentGradient(tone);
  const { phase, durationMs, recorded, level } = recorder;
  const playback = useVoicePlayback(DRAFT_VOICE_KEY);

  const dotStyle = useAnimatedStyle(() => {
    const l = level.get();
    return { transform: [{ scale: 1 + 0.6 * l }], opacity: 0.7 + 0.3 * l };
  });

  const round = { width: size, height: size, borderRadius: size / 2 };
  const plainRound = [styles.round, round, { backgroundColor: t.ctrl, borderColor: t.div }];

  if (phase === "recording") {
    const leftMs = VOICE_MAX_SECONDS * 1000 - durationMs;
    return (
      <View style={styles.row}>
        <BounceButton onPress={recorder.discard} accessibilityRole="button" accessibilityLabel="Cancel voice message">
          <View style={plainRound}><Ionicons name="close" size={22} color={t.ts} /></View>
        </BounceButton>
        <View style={[styles.field, { height: size, backgroundColor: t.field, borderColor: t.div }]}>
          <Animated.View style={[styles.dot, { backgroundColor: DANGER_BRIGHT }, dotStyle]} />
          <Text style={[styles.label, { color: t.ts }]} numberOfLines={1}>
            {leftMs <= 10_000 ? `${Math.max(0, Math.ceil(leftMs / 1000))}s left` : "Recording"}
          </Text>
          <Text style={[styles.time, { color: t.tp }]} accessibilityLabel={`Recording, ${durationLabel(durationMs)}`}>
            {durationLabel(durationMs)}
          </Text>
        </View>
        <BounceButton onPress={() => { void recorder.stop(); }} accessibilityRole="button" accessibilityLabel="Stop recording">
          <View style={[styles.round, round, { backgroundColor: DANGER_BRIGHT, borderColor: DANGER_BRIGHT }]}>
            <View style={[styles.stopMark, { backgroundColor: ON_FILL }]} />
          </View>
        </BounceButton>
      </View>
    );
  }

  if (phase !== "review" || !recorded) return null;

  const total = playback?.durationMs || recorded.durationMs;
  const position = playback?.positionMs ?? 0;
  const progress = total > 0 ? Math.min(1, Math.max(0, position / total)) : 0;
  const playing = !!playback?.playing;
  const play = () => {
    void toggleVoice(DRAFT_VOICE_KEY, { localUri: recorded.uri }, recorded.durationMs).catch(() => {});
  };

  return (
    <View style={styles.row}>
      <BounceButton onPress={recorder.discard} accessibilityRole="button" accessibilityLabel="Delete voice message">
        <View style={plainRound}><Ionicons name="trash-outline" size={20} color={DANGER_BRIGHT} /></View>
      </BounceButton>
      <View style={[styles.field, { height: size, backgroundColor: t.field, borderColor: t.div }]}>
        <BounceButton onPress={play} accessibilityRole="button" accessibilityLabel={playing ? "Pause" : "Play voice message"}>
          <Ionicons name={playing ? "pause" : "play"} size={20} color={t.tp} />
        </BounceButton>
        <View style={[styles.track, { backgroundColor: t.div }]}>
          <View style={[styles.fill, { flex: progress, backgroundColor: grad[1] }]} />
          <View style={{ flex: 1 - progress }} />
        </View>
        <Text style={[styles.time, { color: t.tp }]}>{durationLabel(playing || position > 0 ? position : total)}</Text>
      </View>
      <BounceButton onPress={onSend} accessibilityRole="button" accessibilityLabel={sendLabel}>
        <View style={[round, pillGlow(grad[1], 0.4, isDark)]}>
          <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.send, round]}>
            <SendIcon size={18} color={ON_FILL} />
          </LinearGradient>
        </View>
      </BounceButton>
    </View>
  );
}

const styles = StyleSheet.create({
  row:      { flexDirection: "row", alignItems: "center", gap: 10 },
  round:    { borderWidth: 1, alignItems: "center", justifyContent: "center" },
  // The text box's faded field (ChatThreadView's inputBox).
  field:    { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: PILL_RADIUS, borderWidth: 1 },
  dot:      { width: 10, height: 10, borderRadius: 5 },
  label:    { flex: 1, fontFamily: FontFamily.semibold, fontSize: 14 },
  time:     { fontFamily: FontFamily.semibold, fontSize: 13, fontVariant: ["tabular-nums"] },
  stopMark: { width: 14, height: 14, borderRadius: 3 },
  track:    { flex: 1, flexDirection: "row", height: 4, borderRadius: 2, overflow: "hidden" },
  fill:     { borderRadius: 2 },
  send:     { alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
