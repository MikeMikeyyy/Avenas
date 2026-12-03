// components/trainer/VoiceMessageBubble.tsx
//
// A voice message in a chat's thread (user request, 2026-12-03; migration
// 0076), in the bubble's own colours, mine on the thread's gradient and theirs
// on the neutral surface: a play button, how far through, and its length (the
// time played so far while it plays). One plays at a time, out loud even on
// silent (lib/voicePlayback.ts). While it's still on its way it plays from
// this phone, a spinner in its button's place until it's sent.

import { ActivityIndicator, Alert, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";

import BounceButton from "../BounceButton";
import { APP_DARK, APP_LIGHT, FontFamily, ON_FILL } from "../../constants/theme";
import { sentGradient, type ChatTone, type VoiceAttachment } from "../../constants/chat";
import { useTheme } from "../../contexts/ThemeContext";
import { useVoicePlayback } from "../../hooks/useVoicePlayback";
import { toggleVoice } from "../../lib/voicePlayback";
import { alertMessage } from "../../utils/errors";
import { durationLabel } from "../../utils/chatMedia";

/** Its width in the thread: room to see it play. */
export const VOICE_BUBBLE_W = 220;
const PLAY = 34;

export default function VoiceMessageBubble({ id, attachment, mine, tone, sending, style }: {
  /** The message's id: what it plays under. */
  id: string;
  attachment: VoiceAttachment;
  mine: boolean;
  tone: ChatTone;
  sending?: boolean;
  /** The bubble's corners. */
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const grad = sentGradient(tone);
  const playback = useVoicePlayback(id);
  const total = playback?.durationMs || attachment.durationMs;
  const position = playback?.positionMs ?? 0;
  const progress = total > 0 ? Math.min(1, Math.max(0, position / total)) : 0;
  const playing = !!playback?.playing;

  const play = () => {
    toggleVoice(id, { localUri: attachment.local?.uri, path: attachment.path || undefined }, attachment.durationMs)
      .catch(e => Alert.alert("Couldn't play it", alertMessage(e, "Check your connection and try again.")));
  };

  const ink = mine ? ON_FILL : t.tp;
  const content = (
    <View style={styles.row}>
      {sending ? (
        <View style={[styles.play, { backgroundColor: mine ? ON_FILL : t.tp }]}>
          <ActivityIndicator size="small" color={mine ? grad[1] : t.bg} />
        </View>
      ) : (
        <BounceButton onPress={play} accessibilityRole="button" accessibilityLabel={playing ? "Pause voice message" : `Play voice message, ${durationLabel(total)}`}>
          <View style={[styles.play, { backgroundColor: mine ? ON_FILL : t.tp }]}>
            <Ionicons name={playing ? "pause" : "play"} size={16} color={mine ? grad[1] : t.bg} style={playing ? null : styles.playGlyph} />
          </View>
        </BounceButton>
      )}
      <View style={styles.track}>
        {/* The track in the words' own ink, faded; the part played in full. */}
        <View style={[StyleSheet.absoluteFill, styles.trackBack, { backgroundColor: ink }]} />
        <View style={[styles.fill, { flex: progress, backgroundColor: ink }]} />
        <View style={{ flex: 1 - progress }} />
      </View>
      <Text style={[styles.time, { color: ink }]}>{durationLabel(playing || position > 0 ? position : total)}</Text>
    </View>
  );

  return mine ? (
    // The glow on an outer view: the gradient clips its corners (ChatBubble's words).
    <View style={[style, styles.glow, { shadowColor: grad[1] }]}>
      <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.bubble, style, styles.clip]}>
        {content}
      </LinearGradient>
    </View>
  ) : (
    <View style={[styles.bubble, style, { backgroundColor: isDark ? t.ctrl : APP_LIGHT.ctrl }, !isDark && styles.theirsShadow]}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble:       { width: VOICE_BUBBLE_W, paddingHorizontal: 10, paddingVertical: 8 },
  clip:         { overflow: "hidden" },
  glow:         { shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.35, shadowRadius: 8 },
  theirsShadow: { shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3 },
  row:          { flexDirection: "row", alignItems: "center", gap: 10 },
  play:         { width: PLAY, height: PLAY, borderRadius: PLAY / 2, alignItems: "center", justifyContent: "center" },
  // The triangle's weight sits left of its box: a nudge centres it by eye.
  playGlyph:    { marginLeft: 2 },
  track:        { flex: 1, flexDirection: "row", height: 4, borderRadius: 2, overflow: "hidden" },
  trackBack:    { opacity: 0.3 },
  fill:         { borderRadius: 2 },
  time:         { minWidth: 32, textAlign: "right", fontFamily: FontFamily.semibold, fontSize: 12, fontVariant: ["tabular-nums"] },
});
