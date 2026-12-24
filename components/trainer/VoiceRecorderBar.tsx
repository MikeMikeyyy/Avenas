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
// composer it stands in for; send is the composer's send. Its buttons are
// glass as the composer's are (user request, 2026-12-23): ✕ and Delete plain
// glass, stop red glass, send the thread's colours behind clear glass.

import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

import BounceButton from "../BounceButton";
import GlassButton from "../GlassButton";
import SendIcon from "../icons/SendIcon";
import { APP_DARK, APP_LIGHT, DANGER_BRIGHT, FontFamily, ON_FILL } from "../../constants/theme";
import { haloGlow, PILL_RADIUS } from "../../constants/buttons";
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

  // A plain round button's hairline below iOS 26 (the composer's mic and +).
  const plainEdge = [styles.edge, { borderColor: t.div }];
  const send = (
    <GlassButton colors={grad} size={size} onPress={onSend} accessibilityLabel={sendLabel}>
      <SendIcon size={18} color={ON_FILL} />
    </GlassButton>
  );

  if (phase === "recording") {
    const leftMs = VOICE_MAX_SECONDS * 1000 - durationMs;
    return (
      <View style={styles.row}>
        <GlassButton size={size} solidStyle={plainEdge} onPress={recorder.discard} accessibilityLabel="Cancel voice message">
          <Ionicons name="close" size={22} color={t.ts} />
        </GlassButton>
        <View style={[styles.field, { height: size, backgroundColor: t.field, borderColor: t.div }]}>
          <Animated.View style={[styles.dot, { backgroundColor: DANGER_BRIGHT }, dotStyle]} />
          <Text style={[styles.label, { color: t.ts }]} numberOfLines={1}>
            {leftMs <= 10_000 ? `${Math.max(0, Math.ceil(leftMs / 1000))}s left` : "Recording"}
          </Text>
          <Text style={[styles.time, { color: t.tp }]} accessibilityLabel={`Recording, ${durationLabel(durationMs)}`}>
            {durationLabel(durationMs)}
          </Text>
        </View>
        <GlassButton
          tint={DANGER_BRIGHT}
          size={size}
          solidStyle={haloGlow(DANGER_BRIGHT, 0.5, 6, isDark)}
          onPress={() => { void recorder.stop(); }}
          accessibilityLabel="Stop recording"
        >
          <View style={[styles.stopMark, { backgroundColor: ON_FILL }]} />
        </GlassButton>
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
      <GlassButton size={size} solidStyle={plainEdge} onPress={recorder.discard} accessibilityLabel="Delete voice message">
        <Ionicons name="trash-outline" size={20} color={DANGER_BRIGHT} />
      </GlassButton>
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
      {send}
    </View>
  );
}

const styles = StyleSheet.create({
  row:      { flexDirection: "row", alignItems: "center", gap: 10 },
  edge:     { borderWidth: 1 },
  // The text box's faded field (ChatThreadView's inputBox).
  field:    { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: PILL_RADIUS, borderWidth: 1 },
  dot:      { width: 10, height: 10, borderRadius: 5 },
  label:    { flex: 1, fontFamily: FontFamily.semibold, fontSize: 14 },
  time:     { fontFamily: FontFamily.semibold, fontSize: 13, fontVariant: ["tabular-nums"] },
  stopMark: { width: 14, height: 14, borderRadius: 3 },
  track:    { flex: 1, flexDirection: "row", height: 4, borderRadius: 2, overflow: "hidden" },
  fill:     { borderRadius: 2 },
});
